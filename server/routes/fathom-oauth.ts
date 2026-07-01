import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { verifyClerkJwt } from '../lib/auth.ts';
import type { Database } from '../../src/lib/database';

const router = Router();

const FATHOM_AUTHORIZE_URL = 'https://fathom.video/external/v1/oauth2/authorize';
const FATHOM_TOKEN_URL = 'https://fathom.video/external/v1/oauth2/token';
const FATHOM_API_BASE = 'https://api.fathom.ai/external/v1';
const FATHOM_SCOPE = 'public_api';
const getFathomClientId = () => process.env.FATHOM_CLIENT_ID;
const getFathomClientSecret = () => process.env.FATHOM_CLIENT_SECRET;
const getFathomRedirectUri = () =>
  process.env.FATHOM_REDIRECT_URI ?? 'http://localhost:3001/api/fathom/callback';
function getWebhookPublicBase(): string {
  try {
    return new URL(getFathomRedirectUri()).origin;
  } catch {
    return 'https://queu.app';
  }
}

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

function getFathomStateSecret() {
  return process.env.FATHOM_OAUTH_STATE_SECRET || process.env.SUPABASE_SERVICE_KEY || process.env.CLERK_SECRET_KEY || '';
}

function signFathomState(userId: string): string {
  const secret = getFathomStateSecret();
  const nonce = randomBytes(16).toString('hex');
  const sig = createHmac('sha256', secret).update(`${userId}.${nonce}`).digest('hex');
  return `${nonce}.${sig}`;
}

function verifyFathomState(state: string, userId: string): boolean {
  const secret = getFathomStateSecret();
  const [nonce, sig] = state.split('.');
  if (!nonce || !sig) return false;
  const expected = createHmac('sha256', secret).update(`${userId}.${nonce}`).digest('hex');
  try {
    return timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
  } catch {
    return false;
  }
}

async function storeFathomState(userId: string): Promise<string> {
  const state = signFathomState(userId);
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

interface FathomTokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  token_type?: string;
  scope?: string;
}

function isFathomTokenResponse(value: unknown): value is FathomTokenResponse {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.access_token === 'string' &&
    typeof row.expires_in === 'number' &&
    typeof row.refresh_token === 'string' &&
    (row.token_type === undefined || typeof row.token_type === 'string') &&
    (row.scope === undefined || typeof row.scope === 'string')
  );
}

async function postToken(body: Record<string, string>): Promise<FathomTokenResponse> {
  const res = await fetch(FATHOM_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });

  if (!res.ok) {
    const message = await res.text().catch(() => '');
    throw new Error(`Fathom token request failed (${res.status})${message ? `: ${message}` : ''}`);
  }

  const json: unknown = await res.json();
  if (!isFathomTokenResponse(json)) {
    throw new Error('Invalid Fathom token response');
  }
  return json;
}

export async function getValidFathomToken(userId: string): Promise<string | null> {
  try {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('user_integrations')
      .select('access_token, refresh_token, expires_at')
      .eq('user_id', userId)
      .eq('provider', 'fathom')
      .maybeSingle();

    if (!data) return null;

    const expiresAt = new Date(data.expires_at as string).getTime();
    const isExpired = Date.now() >= expiresAt - 60_000;

    if (!isExpired) return data.access_token as string;

    const clientId = getFathomClientId();
    const clientSecret = getFathomClientSecret();
    if (!clientId || !clientSecret || !data.refresh_token) return null;

    const tokens = await postToken({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: data.refresh_token as string,
      grant_type: 'refresh_token',
    });

    const newExpiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    await supabase.from('user_integrations').update({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: newExpiresAt,
      updated_at: new Date().toISOString(),
    }).eq('user_id', userId).eq('provider', 'fathom');

    return tokens.access_token;
  } catch (err) {
    console.error('[fathom] token refresh failed', err);
    return null;
  }
}

router.get(['/connect', '/auth-url'], async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!getFathomClientId() || !getFathomClientSecret()) {
    res.status(503).json({ error: 'Fathom integration not configured. Add FATHOM_CLIENT_ID and FATHOM_CLIENT_SECRET.' });
    return;
  }

  let state: string;
  try {
    state = await storeFathomState(auth.userId);
  } catch (err: unknown) {
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'fathom/connect' }, extra: { userId: auth.userId } });
    res.status(500).json({ error: 'Failed to prepare Fathom authorization' });
    return;
  }

  const params = new URLSearchParams({
    client_id: getFathomClientId()!,
    redirect_uri: getFathomRedirectUri(),
    scope: FATHOM_SCOPE,
    state,
    response_type: 'code',
  });
  res.json({ url: `${FATHOM_AUTHORIZE_URL}?${params.toString()}` });
});

router.get('/callback', async (req: Request, res: Response) => {
  const { code, state } = req.query as { code?: string; state?: string };
  const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:3000';
  const redirectError = () => res.redirect(`${frontendUrl}/settings?tab=integrations&fathom=error`);

  if (!code || !state) {
    redirectError();
    return;
  }

  if (!getFathomClientId() || !getFathomClientSecret()) {
    console.error('[fathom] callback: not configured');
    redirectError();
    return;
  }

  try {
    const supabase = getSupabase();
    const { data: oauthState, error: stateErr } = await supabase
      .from('oauth_state')
      .select('state, user_id, expires_at')
      .eq('state', state)
      .maybeSingle();

    if (stateErr || !oauthState) {
      redirectError();
      return;
    }

    const row = oauthState as { state: string; user_id: string; expires_at: string };
    if (new Date(row.expires_at).getTime() < Date.now() || !verifyFathomState(state, row.user_id)) {
      await supabase.from('oauth_state').delete().eq('state', state);
      redirectError();
      return;
    }

    const tokens = await postToken({
      client_id: getFathomClientId()!,
      client_secret: getFathomClientSecret()!,
      code,
      redirect_uri: getFathomRedirectUri(),
      grant_type: 'authorization_code',
    });

    const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
    await supabase.from('user_integrations').upsert({
      user_id: row.user_id,
      provider: 'fathom',
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: expiresAt,
      metadata: { connected_at: new Date().toISOString(), scope: tokens.scope ?? FATHOM_SCOPE },
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,provider' });

    // Register a per-connection Fathom webhook so finished meetings push to us.
    try {
      const webhookToken = randomBytes(24).toString('hex');
      const destinationUrl = `${getWebhookPublicBase()}/api/webhooks/fathom/${webhookToken}`;
      const whRes = await fetch(`${FATHOM_API_BASE}/webhooks`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destination_url: destinationUrl,
          triggered_for: ['my_recordings'],
          include_summary: true,
          include_transcript: true,
          include_action_items: true,
        }),
      });
      if (whRes.ok) {
        const wh = await whRes.json() as { id?: string; secret?: string };
        await supabase.from('user_integrations').update({
          metadata: {
            connected_at: new Date().toISOString(),
            scope: tokens.scope ?? FATHOM_SCOPE,
            webhook_id: wh.id ?? null,
            webhook_secret: wh.secret ?? null,
            webhook_token: webhookToken,
          },
          updated_at: new Date().toISOString(),
        }).eq('user_id', row.user_id).eq('provider', 'fathom');
      } else {
        console.error('[fathom] webhook registration failed', whRes.status);
      }
    } catch (err) {
      console.error('[fathom] webhook registration error', err);
    }

    await supabase.from('oauth_state').delete().eq('state', state);
    res.redirect(`${frontendUrl}/settings?tab=integrations&fathom=connected`);
  } catch (err) {
    console.error('[fathom/callback]', err);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'fathom/callback' } });
    redirectError();
  }
});

router.get('/status', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { data } = await getSupabase()
    .from('user_integrations')
    .select('metadata, expires_at')
    .eq('user_id', auth.userId)
    .eq('provider', 'fathom')
    .maybeSingle();

  if (!data) {
    res.json({ connected: false });
    return;
  }

  res.json({
    connected: true,
    connectedAt: (data.metadata as Record<string, string>)?.connected_at,
  });
});

router.delete('/disconnect', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const supabase = getSupabase();
  const { data: integration } = await supabase
    .from('user_integrations')
    .select('metadata')
    .eq('user_id', auth.userId)
    .eq('provider', 'fathom')
    .maybeSingle();

  const webhookId = (integration?.metadata as Record<string, unknown> | null)?.webhook_id;
  if (typeof webhookId === 'string' && webhookId) {
    try {
      const token = await getValidFathomToken(auth.userId);
      if (token) {
        const deleteRes = await fetch(`${FATHOM_API_BASE}/webhooks/${webhookId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!deleteRes.ok) {
          console.error('[fathom] webhook delete failed', deleteRes.status);
        }
      }
    } catch (err) {
      console.error('[fathom] webhook delete error', err);
    }
  }

  await supabase
    .from('user_integrations')
    .delete()
    .eq('user_id', auth.userId)
    .eq('provider', 'fathom');

  res.json({ success: true });
});

export default router;
