import { Router, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";

const router = Router();

// Lazy getters — read env at call time, not at module load time (ESM hoisting)
const getZoomClientId = () => process.env.ZOOM_CLIENT_ID;
const getZoomClientSecret = () => process.env.ZOOM_CLIENT_SECRET;
const getZoomRedirectUri = () =>
  process.env.ZOOM_REDIRECT_URI ?? "http://localhost:3001/api/zoom/callback";

function getSupabase() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ""
  );
}

// GET /api/zoom/connect — redirects to Zoom OAuth consent
router.get("/connect", (req: Request, res: Response) => {
  if (!getZoomClientId()) {
    res.status(503).json({
      error: "Zoom integration not configured. Add ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET to .env.local",
    });
    return;
  }
  const { state } = req.query as { state?: string };
  const params = new URLSearchParams({
    response_type: "code",
    client_id: getZoomClientId()!,
    redirect_uri: getZoomRedirectUri(),
    ...(state ? { state } : {}),
  });
  res.redirect(`https://zoom.us/oauth/authorize?${params.toString()}`);
});

// GET /api/zoom/callback — exchanges code for tokens
router.get("/callback", async (req: Request, res: Response) => {
  const { code, state } = req.query as { code?: string; state?: string };
  const userId = state;

  if (!code || !userId) {
    res.status(400).json({ error: "Missing code or state" });
    return;
  }
  if (!getZoomClientId() || !getZoomClientSecret()) {
    res.status(503).json({ error: "Zoom not configured" });
    return;
  }

  try {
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
      user_id: userId,
      provider: "zoom",
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: expiresAt,
      metadata: { zoom_user_id: zoomUser.id, display_name: zoomUser.display_name, email: zoomUser.email },
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,provider" });

    const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
    res.redirect(`${frontendUrl}/settings?tab=integrations&zoom=connected`);
  } catch (err) {
    console.error("[zoom/callback]", err);
    const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:3000";
    res.redirect(`${frontendUrl}/settings?tab=integrations&zoom=error`);
  }
});

// GET /api/zoom/status — returns connection status for a user
router.get("/status", async (req: Request, res: Response) => {
  const { userId } = req.query as { userId?: string };
  if (!userId) { res.json({ connected: false }); return; }

  const { data } = await getSupabase()
    .from("user_integrations")
    .select("metadata, expires_at")
    .eq("user_id", userId)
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
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "Missing userId" }); return; }

  await getSupabase()
    .from("user_integrations")
    .delete()
    .eq("user_id", userId)
    .eq("provider", "zoom");

  res.json({ success: true });
});

// GET /api/zoom/transcript/:meetingId — fetches transcript (stubbed until credentials available)
router.get("/transcript/:meetingId", async (req: Request, res: Response) => {
  if (!getZoomClientId()) {
    res.status(503).json({
      error: "Zoom not configured",
      stub: true,
      message: "Add ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET to .env.local to enable live transcript fetching.",
    });
    return;
  }
  // TODO: implement live transcript fetch once credentials are available
  // 1. Get user token from user_integrations (refresh if expired)
  // 2. GET https://api.zoom.us/v2/meetings/{meetingId}/recordings
  // 3. Find file with file_type === "TRANSCRIPT"
  // 4. Download the VTT file, strip VTT formatting, return plain text
  res.status(501).json({ error: "Not yet implemented — waiting on Zoom credentials" });
});

export default router;
