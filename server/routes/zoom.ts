import { Router, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { verifyClerkJwt } from '../lib/auth.ts';
import type { Database } from '../../src/lib/database';

const router = Router();

// Lazy getters — read env at call time, not at module load time (ESM hoisting)
const getZoomClientId = () => process.env.ZOOM_CLIENT_ID;
const getZoomClientSecret = () => process.env.ZOOM_CLIENT_SECRET;
const getZoomRedirectUri = () =>
  process.env.ZOOM_REDIRECT_URI ?? "http://localhost:3001/api/zoom/callback";

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ""
  );
}

function getZoomStateSecret() {
  return process.env.ZOOM_OAUTH_STATE_SECRET || process.env.SUPABASE_SERVICE_KEY || process.env.CLERK_SECRET_KEY || '';
}

function signZoomState(userId: string): string {
  const secret = getZoomStateSecret();
  const nonce = randomBytes(16).toString('hex');
  const sig = createHmac('sha256', secret).update(`${userId}.${nonce}`).digest('hex');
  return `${nonce}.${sig}`;
}

function verifyZoomState(state: string, userId: string): boolean {
  const secret = getZoomStateSecret();
  const [nonce, sig] = state.split('.');
  if (!nonce || !sig) return false;
  const expected = createHmac('sha256', secret).update(`${userId}.${nonce}`).digest('hex');
  try {
    return timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

async function storeZoomState(userId: string): Promise<string> {
  const state = signZoomState(userId);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { error } = await getSupabase().from('oauth_state').upsert({
    state,
    user_id: userId,
    expires_at: expiresAt,
    created_at: new Date().toISOString(),
  }, { onConflict: 'state' });
  if (error) throw error;
  return state;
}

// ─── Token refresh helper ─────────────────────────────────────────────────────
// Returns a valid access token for userId, refreshing if expired.
export async function getValidToken(userId: string): Promise<string | null> {
  const supabase = getSupabase();
  const { data } = await supabase
    .from("user_integrations")
    .select("access_token, refresh_token, expires_at")
    .eq("user_id", userId)
    .eq("provider", "zoom")
    .single();

  if (!data) return null;

  const expiresAt = new Date(data.expires_at as string).getTime();
  const isExpired = Date.now() >= expiresAt - 60_000; // 1 min buffer

  if (!isExpired) return data.access_token as string;

  // Refresh
  const credentials = Buffer.from(`${getZoomClientId()}:${getZoomClientSecret()}`).toString("base64");
  const tokenRes = await fetch("https://zoom.us/oauth/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: data.refresh_token as string,
    }),
  });

  if (!tokenRes.ok) {
    console.error("[zoom] Token refresh failed:", tokenRes.status);
    return null;
  }

  const tokens = await tokenRes.json() as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const newExpiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
  await supabase.from("user_integrations").update({
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_at: newExpiresAt,
    updated_at: new Date().toISOString(),
  }).eq("user_id", userId).eq("provider", "zoom");

  return tokens.access_token;
}

interface ZoomTranscriptFetchError extends Error {
  status: number;
}

function makeTranscriptError(status: number, message: string): ZoomTranscriptFetchError {
  const err = new Error(message) as ZoomTranscriptFetchError;
  err.status = status;
  return err;
}

function stripVttToPlainText(vtt: string): string {
  const lines = vtt.split('\n');
  const spoken: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed === 'WEBVTT' ||
      /^\d{2}:\d{2}/.test(trimmed) ||
      /^\d+$/.test(trimmed)
    ) {
      continue;
    }
    spoken.push(trimmed);
  }
  return spoken.join(' ').replace(/\s+/g, ' ').trim();
}

export async function fetchZoomTranscript(zoomMeetingId: string, userId: string): Promise<string | null> {
  const token = await getValidToken(userId);
  if (!token) {
    throw makeTranscriptError(401, 'Zoom not connected or token expired. Please reconnect Zoom in Settings.');
  }

  const recRes = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(zoomMeetingId)}/recordings`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (recRes.status === 404) {
    throw makeTranscriptError(404, 'No recording found for this meeting. Cloud recordings must be enabled in Zoom.');
  }
  if (!recRes.ok) {
    const body = await recRes.json().catch(() => ({})) as Record<string, unknown>;
    throw makeTranscriptError(recRes.status, String(body.message ?? 'Failed to fetch recordings'));
  }

  const recordings = await recRes.json() as {
    recording_files?: Array<{
      file_type: string;
      download_url: string;
      status: string;
    }>;
  };

  const transcriptFile = recordings.recording_files?.find(
    (f) => f.file_type === 'TRANSCRIPT' && f.status === 'completed'
  );

  if (!transcriptFile) return null;

  const vttRes = await fetch(`${transcriptFile.download_url}?access_token=${token}`);
  if (!vttRes.ok) {
    throw makeTranscriptError(502, 'Failed to download transcript file');
  }

  const vtt = await vttRes.text();
  return stripVttToPlainText(vtt);
}

// GET /api/zoom/connect — redirects to Zoom OAuth consent
router.get(["/connect", "/auth-url"], async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!getZoomClientId()) {
    res.status(503).json({
      error: "Zoom integration not configured. Add ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET to .env.local",
    });
    return;
  }

  let state: string;
  try {
    state = await storeZoomState(auth.userId);
  } catch (err: unknown) {
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'zoom/connect' }, extra: { userId: auth.userId } });
    res.status(500).json({ error: 'Failed to prepare Zoom authorization' });
    return;
  }

  const params = new URLSearchParams({
    response_type: "code",
    client_id: getZoomClientId()!,
    redirect_uri: getZoomRedirectUri(),
    state,
  });
  res.redirect(`https://zoom.us/oauth/authorize?${params.toString()}`);
});

// GET /api/zoom/callback — exchanges code for tokens
router.get("/callback", async (req: Request, res: Response) => {
  const { code, state } = req.query as { code?: string; state?: string };

  if (!code || !state) {
    res.status(400).json({ error: "Missing code or state" });
    return;
  }
  if (!getZoomClientId() || !getZoomClientSecret()) {
    res.status(503).json({ error: "Zoom not configured" });
    return;
  }

  try {
    const { data: oauthState, error: stateErr } = await getSupabase()
      .from('oauth_state')
      .select('state, user_id, expires_at')
      .eq('state', state)
      .maybeSingle();
    if (stateErr || !oauthState) {
      res.status(400).json({ error: 'Invalid or expired OAuth state' });
      return;
    }

    const row = oauthState as { state: string; user_id: string; expires_at: string };
    if (new Date(row.expires_at).getTime() < Date.now() || !verifyZoomState(state, row.user_id)) {
      await getSupabase().from('oauth_state').delete().eq('state', state);
      res.status(400).json({ error: 'Invalid or expired OAuth state' });
      return;
    }

    const credentials = Buffer.from(`${getZoomClientId()}:${getZoomClientSecret()}`).toString("base64");
    const tokenRes = await fetch("https://zoom.us/oauth/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: getZoomRedirectUri(),
      }),
    });

    if (!tokenRes.ok) {
      throw new Error(`Token exchange failed: ${tokenRes.status}`);
    }

    const tokens = await tokenRes.json() as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };

    // Fetch user info
    const userRes = await fetch("https://api.zoom.us/v2/users/me", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const zoomUser = await userRes.json() as { id: string; display_name: string; email: string };

    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();

    await getSupabase().from("user_integrations").upsert({
      user_id: row.user_id,
      provider: "zoom",
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: expiresAt,
      metadata: { zoom_user_id: zoomUser.id, display_name: zoomUser.display_name, email: zoomUser.email },
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,provider" });

    await getSupabase().from('oauth_state').delete().eq('state', state);

    const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
    res.redirect(`${frontendUrl}/settings?tab=integrations&zoom=connected`);
  } catch (err) {
    console.error("[zoom/callback]", err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'zoom/callback' } });
    const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
    res.redirect(`${frontendUrl}/settings?tab=integrations&zoom=error`);
  }
});

// GET /api/zoom/status — returns connection status for a user
router.get("/status", async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }

  const { data } = await getSupabase()
    .from("user_integrations")
    .select("metadata, expires_at")
    .eq("user_id", auth.userId)
    .eq("provider", "zoom")
    .single();

  if (!data) { res.json({ connected: false }); return; }

  res.json({
    connected: true,
    displayName: (data.metadata as Record<string, string>)?.display_name,
    email: (data.metadata as Record<string, string>)?.email,
  });
});

// DELETE /api/zoom/disconnect — removes Zoom integration
router.delete("/disconnect", async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }

  await getSupabase()
    .from("user_integrations")
    .delete()
    .eq("user_id", auth.userId)
    .eq("provider", "zoom");

  res.json({ success: true });
});

// GET /api/zoom/transcript/:meetingId?userId=...
// Fetches the cloud recording transcript for a Zoom meeting.
router.get("/transcript/:meetingId", async (req: Request, res: Response) => {
  const { meetingId } = req.params;
  const auth = await verifyClerkJwt(req);

  if (!auth) { res.status(401).json({ error: 'Unauthorized' }); return; }
  if (!getZoomClientId()) { res.status(503).json({ error: "Zoom not configured" }); return; }

  try {
    const transcript = await fetchZoomTranscript(meetingId, auth.userId);
    if (!transcript) {
      res.status(404).json({ error: "No transcript found. Make sure cloud transcription is enabled in your Zoom account settings." });
      return;
    }
    res.json({ transcript, meetingId });
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && 'message' in err) {
      const typed = err as ZoomTranscriptFetchError;
      if (typed.status >= 500) {
        const { captureException } = await import('@sentry/node');
        captureException(err, { tags: { route: 'zoom/transcript' }, extra: { meetingId, userId: auth.userId, status: typed.status } });
      }
      res.status(typed.status).json({ error: typed.message });
      return;
    }
    console.error("[zoom/transcript]", err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'zoom/transcript' }, extra: { meetingId, userId: auth.userId } });
    res.status(500).json({ error: "Internal error fetching transcript" });
  }
});

export default router;
