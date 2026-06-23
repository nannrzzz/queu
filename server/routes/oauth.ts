import express, { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import { verifyToken } from '@clerk/backend';
import { supabaseAdmin } from '../lib/supabase.ts';

export const oauthRouter = Router();

oauthRouter.use(express.urlencoded({ extended: false }));
oauthRouter.use(express.json());

const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'https://queu.app').replace(/\/$/, '');
const ALLOWED_SCOPES = new Set(['read', 'write', 'admin']);
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;

const rateLimitWindow = new Map<string, number[]>();

function getIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function hashToStore(raw: string): string {
  return sha256Hex(raw);
}

function generateToken(prefix: string, bytes = 24): { raw: string; hash: string } {
  const raw = `${prefix}_${crypto.randomBytes(bytes).toString('hex')}`;
  return { raw, hash: hashToStore(raw) };
}

function parseScopeList(input: unknown, fallback: string[] = []): string[] {
  const raw = Array.isArray(input)
    ? input.flatMap((item) => String(item).split(/\s+/g))
    : String(input ?? '').split(/\s+/g);
  const scopes = raw.map((s) => s.trim()).filter(Boolean);
  const unique = new Set<string>();
  for (const scope of scopes.length ? scopes : fallback) {
    if (ALLOWED_SCOPES.has(scope)) unique.add(scope);
  }
  return Array.from(unique);
}

function scopeString(scopes: string[]): string {
  return scopes.filter((s) => ALLOWED_SCOPES.has(s)).join(' ');
}

function applyNoStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
}

function rateLimitOrThrow(req: Request, bucket: string): { ok: true } | { ok: false; retryAfter: number } {
  const ip = `${getIp(req)}:${bucket}`;
  const now = Date.now();
  const times = rateLimitWindow.get(ip) ?? [];
  const recent = times.filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    const oldest = recent[0];
    rateLimitWindow.set(ip, recent);
    return { ok: false, retryAfter: Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000) };
  }
  recent.push(now);
  rateLimitWindow.set(ip, recent);
  return { ok: true };
}

function jsonError(res: Response, status: number, error: string, description?: string) {
  applyNoStore(res);
  res.status(status).json(description ? { error, error_description: description } : { error });
}

function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function baseUrl() {
  return PUBLIC_BASE_URL;
}

function buildSignInRedirect(req: Request): string {
  const authorizeUrl = new URL(req.originalUrl, baseUrl()).toString();
  return `https://queu.app/sign-in?redirect_url=${encodeURIComponent(authorizeUrl)}`;
}

async function getSessionUserId(req: Request): Promise<string | null> {
  const cookies = parseCookieHeader(req.headers.cookie);
  const sessionToken = cookies.__session;
  if (!sessionToken || !process.env.CLERK_SECRET_KEY) return null;
  try {
    const verified = await verifyToken(sessionToken, { secretKey: process.env.CLERK_SECRET_KEY });
    return verified.sub ?? null;
  } catch {
    return null;
  }
}

interface WorkspaceRow {
  id: string;
  name: string;
  color?: string | null;
}

async function loadUserWorkspaces(userId: string): Promise<WorkspaceRow[]> {
  const [ownedRes, memberRes] = await Promise.all([
    supabaseAdmin
      .from('workspaces')
      .select('id, name, color')
      .eq('owner_id', userId)
      .order('created_at', { ascending: true }),
    supabaseAdmin
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', userId)
      .eq('status', 'active'),
  ]);

  if (ownedRes.error) throw new Error(ownedRes.error.message);
  if (memberRes.error) throw new Error(memberRes.error.message);

  const memberIds = (memberRes.data ?? []).map((row) => (row as { workspace_id: string }).workspace_id).filter(Boolean);
  let memberWorkspaces: WorkspaceRow[] = [];
  if (memberIds.length) {
    const { data, error } = await supabaseAdmin.from('workspaces').select('id, name, color').in('id', memberIds);
    if (error) throw new Error(error.message);
    memberWorkspaces = (data ?? []) as WorkspaceRow[];
  }

  const seen = new Set<string>();
  const merged: WorkspaceRow[] = [];
  for (const row of ownedRes.data ?? []) {
    const ws = row as WorkspaceRow;
    if (!seen.has(ws.id)) {
      seen.add(ws.id);
      merged.push(ws);
    }
  }
  for (const row of memberWorkspaces) {
    if (!seen.has(row.id)) {
      seen.add(row.id);
      merged.push(row);
    }
  }
  return merged;
}

function renderConsentPage(params: {
  clientName: string;
  logoUri?: string | null;
  workspaceRows: WorkspaceRow[];
  requestedScopes: string[];
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  csrfToken: string;
}): string {
  const scopes = ['read', 'write', 'admin'] as const;
  const requested = new Set(params.requestedScopes);
  const workspaceOptions = params.workspaceRows
    .map((ws) => `<option value="${escapeHtml(ws.id)}">${escapeHtml(ws.name)}</option>`)
    .join('');

  const scopeRows = scopes
    .map((scope) => {
      const checked = scope === 'admin' ? requested.has(scope) : (requested.size === 0 || requested.has(scope));
      const detail =
        scope === 'read'
          ? 'Read tasks, meetings, projects, and notes'
          : scope === 'write'
            ? 'Create and update tasks, meetings, projects, and brain dumps'
            : 'Administrative access (explicit opt-in)';
      return `
        <label style="display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-top:1px solid #e5e7eb;">
          <input type="checkbox" name="scopes" value="${scope}" ${checked ? 'checked' : ''} style="margin-top:4px;transform:scale(1.1);" />
          <span>
            <strong style="display:block;margin-bottom:4px;">${scope}</strong>
            <span style="color:#4b5563;">${detail}</span>
          </span>
        </label>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Authorize ${escapeHtml(params.clientName)} · Queu</title>
</head>
<body style="margin:0;background:#f8fafc;color:#111827;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <main style="max-width:760px;margin:40px auto;padding:24px;">
    <div style="background:#fff;border:1px solid #e5e7eb;border-radius:20px;padding:24px 24px 20px;box-shadow:0 10px 30px rgba(15,23,42,.06);">
      <div style="display:flex;gap:16px;align-items:center;margin-bottom:16px;">
        ${params.logoUri ? `<img src="${escapeHtml(params.logoUri)}" alt="" style="width:56px;height:56px;border-radius:14px;object-fit:cover;border:1px solid #e5e7eb;" />` : `<div style="width:56px;height:56px;border-radius:14px;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-weight:700;">Q</div>`}
        <div>
          <div style="font-size:14px;color:#6b7280;letter-spacing:.04em;text-transform:uppercase;">Connect app</div>
          <h1 style="margin:4px 0 0;font-size:28px;line-height:1.15;">${escapeHtml(params.clientName)}</h1>
        </div>
      </div>

      <form method="post" action="/oauth/authorize/decision" style="display:grid;gap:18px;">
        <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}" />
        <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}" />
        <input type="hidden" name="state" value="${escapeHtml(params.state)}" />
        <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}" />
        <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}" />
        <input type="hidden" name="requested_scope" value="${escapeHtml(params.requestedScopes.join(' '))}" />
        <input type="hidden" name="csrf_token" value="${escapeHtml(params.csrfToken)}" />

        <section>
          <label for="workspace_id" style="display:block;font-weight:600;margin-bottom:8px;">Workspace</label>
          <select id="workspace_id" name="workspace_id" required style="width:100%;padding:12px 14px;border:1px solid #d1d5db;border-radius:12px;background:#fff;font-size:15px;">
            ${workspaceOptions}
          </select>
        </section>

        <section>
          <div style="font-weight:600;margin-bottom:8px;">Scopes</div>
          <div style="border:1px solid #e5e7eb;border-radius:14px;padding:0 16px;background:#fafafa;">
            ${scopeRows}
          </div>
        </section>

        <p style="margin:0;padding:14px 16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:14px;color:#9a3412;font-size:14px;line-height:1.5;">
          By authorizing this app, you accept responsibility for actions it takes on your behalf. Review the audit log regularly at Settings → API. This app's data handling is governed by its own terms and privacy policy.
        </p>

        <div style="display:flex;gap:12px;justify-content:flex-end;flex-wrap:wrap;">
          <button type="submit" name="action" value="deny" style="padding:12px 18px;border-radius:12px;border:1px solid #d1d5db;background:#fff;color:#111827;font-weight:600;cursor:pointer;">Deny</button>
          <button type="submit" name="action" value="allow" style="padding:12px 18px;border-radius:12px;border:0;background:#111827;color:#fff;font-weight:700;cursor:pointer;">Allow</button>
        </div>
      </form>
    </div>
  </main>
</body>
</html>`;
}

function validateRedirectUri(redirectUri: string): boolean {
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && parsed.hostname === 'localhost') return true;
    return false;
  } catch {
    return false;
  }
}

function getQueryStringScopes(req: Request): string[] {
  return parseScopeList(req.query.scope ?? '', ['read', 'write']);
}

function compareExact(a: string, b: string): boolean {
  return timingSafeEqualStr(a, b);
}

async function revokeTokenByHash(tokenHash: string): Promise<void> {
  const [{ data: access }, { data: refresh }] = await Promise.all([
    supabaseAdmin
      .from('oauth_access_tokens')
      .select('id, token_hash')
      .eq('token_hash', tokenHash)
      .maybeSingle(),
    supabaseAdmin
      .from('oauth_refresh_tokens')
      .select('id, token_hash')
      .eq('token_hash', tokenHash)
      .maybeSingle(),
  ]);

  if (access?.id) {
    await supabaseAdmin.from('oauth_access_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', access.id);
    return;
  }
  if (refresh?.id) {
    await revokeRefreshTokenChain(refresh.id);
  }
}

async function revokeRefreshTokenChain(startTokenId: string): Promise<void> {
  const queue = [startTokenId];
  const seen = new Set<string>();
  const ids = new Set<string>();

  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);

    const { data } = await supabaseAdmin
      .from('oauth_refresh_tokens')
      .select('id, parent_token_id, rotated_to')
      .eq('id', id)
      .maybeSingle();

    if (!data) continue;
    ids.add(data.id);
    if (data.parent_token_id) queue.push(data.parent_token_id);
    if (data.rotated_to) queue.push(data.rotated_to);
  }

  if (ids.size) {
    await supabaseAdmin
      .from('oauth_refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .in('id', Array.from(ids));
  }
}

async function revokeTokensIssuedFromCode(codeRow: { access_token_id: string | null; refresh_token_id: string | null }): Promise<void> {
  if (codeRow.access_token_id) {
    await supabaseAdmin.from('oauth_access_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', codeRow.access_token_id);
  }
  if (codeRow.refresh_token_id) {
    await revokeRefreshTokenChain(codeRow.refresh_token_id);
  }
}

function setAuthRedirect(res: Response, url: string) {
  res.redirect(302, url);
}

// Discovery
oauthRouter.get('/.well-known/oauth-authorization-server', (_req, res) => {
  res.json({
    issuer: PUBLIC_BASE_URL,
    authorization_endpoint: `${PUBLIC_BASE_URL}/oauth/authorize`,
    token_endpoint: `${PUBLIC_BASE_URL}/oauth/token`,
    registration_endpoint: `${PUBLIC_BASE_URL}/oauth/register`,
    revocation_endpoint: `${PUBLIC_BASE_URL}/oauth/revoke`,
    scopes_supported: ['read', 'write', 'admin'],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_basic'],
  });
});

// Dynamic Client Registration
oauthRouter.post('/oauth/register', async (req, res) => {
  const rl = rateLimitOrThrow(req, 'register');
  if (!rl.ok) {
    res.setHeader('Retry-After', String(rl.retryAfter));
    return jsonError(res, 429, 'rate_limited', `Retry in ${rl.retryAfter} seconds.`);
  }

  const body = req.body as Record<string, unknown>;
  const clientName = String(body.client_name ?? '').trim();
  const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
  const grantTypes = Array.isArray(body.grant_types) ? body.grant_types.map(String) : ['authorization_code', 'refresh_token'];
  const responseTypes = Array.isArray(body.response_types) ? body.response_types.map(String) : ['code'];
  const tokenEndpointAuthMethod = String(body.token_endpoint_auth_method ?? 'none');
  const requestedScopes = parseScopeList(body.scope, ['read', 'write']);
  const softwareId = body.software_id ? String(body.software_id) : null;
  const softwareVersion = body.software_version ? String(body.software_version) : null;
  const logoUri = body.logo_uri ? String(body.logo_uri) : null;
  const clientUri = body.client_uri ? String(body.client_uri) : null;

  if (!clientName) return jsonError(res, 400, 'invalid_client_metadata', 'client_name required');
  if (!redirectUris.length) return jsonError(res, 400, 'invalid_redirect_uri', 'redirect_uris must be a non-empty array');
  if (!redirectUris.every(validateRedirectUri)) {
    return jsonError(res, 400, 'invalid_redirect_uri', 'redirect_uris must be HTTPS or http://localhost');
  }
  if (!grantTypes.includes('authorization_code') || !grantTypes.includes('refresh_token')) {
    return jsonError(res, 400, 'invalid_client_metadata', 'grant_types must include authorization_code and refresh_token');
  }
  if (!responseTypes.includes('code')) {
    return jsonError(res, 400, 'invalid_client_metadata', 'response_types must include code');
  }
  if (!['none', 'client_secret_basic'].includes(tokenEndpointAuthMethod)) {
    return jsonError(res, 400, 'invalid_client_metadata', 'unsupported token_endpoint_auth_method');
  }
  if (requestedScopes.length === 0) {
    return jsonError(res, 400, 'invalid_scope', 'scope must include at least one supported scope');
  }

  const clientId = `queu_oc_${crypto.randomBytes(16).toString('hex')}`;
  const clientSecret = tokenEndpointAuthMethod === 'none' ? null : `queu_cs_${crypto.randomBytes(24).toString('hex')}`;
  const registrationAccessToken = `queu_rat_${crypto.randomBytes(24).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const insert = {
    client_id: clientId,
    client_secret_hash: clientSecret ? hashToStore(clientSecret) : null,
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: grantTypes,
    response_types: responseTypes,
    token_endpoint_auth_method: tokenEndpointAuthMethod,
    scope: scopeString(requestedScopes),
    software_id: softwareId,
    software_version: softwareVersion,
    logo_uri: logoUri,
    client_uri: clientUri,
    registration_access_token_hash: hashToStore(registrationAccessToken),
    created_at: createdAt,
  };

  const { error } = await supabaseAdmin.from('oauth_clients').insert(insert);
  if (error) return jsonError(res, 500, 'server_error', error.message);

  applyNoStore(res);
  res.json({
    client_id: clientId,
    client_id_issued_at: Math.floor(Date.parse(createdAt) / 1000),
    client_secret: clientSecret ?? undefined,
    client_secret_expires_at: 0,
    client_name: clientName,
    redirect_uris: redirectUris,
    grant_types: grantTypes,
    response_types: responseTypes,
    token_endpoint_auth_method: tokenEndpointAuthMethod,
    scope: scopeString(requestedScopes),
    software_id: softwareId ?? undefined,
    software_version: softwareVersion ?? undefined,
    logo_uri: logoUri ?? undefined,
    client_uri: clientUri ?? undefined,
    registration_access_token: registrationAccessToken,
    registration_client_uri: `${PUBLIC_BASE_URL}/oauth/register`,
  });
});

// Authorization page
oauthRouter.get('/oauth/authorize', async (req, res) => {
  const responseType = String(req.query.response_type ?? '');
  const clientId = String(req.query.client_id ?? '');
  const redirectUri = String(req.query.redirect_uri ?? '');
  const state = String(req.query.state ?? '');
  const codeChallenge = String(req.query.code_challenge ?? '');
  const codeChallengeMethod = String(req.query.code_challenge_method ?? '');
  const requestedScopes = getQueryStringScopes(req);

  if (responseType !== 'code') return jsonError(res, 400, 'unsupported_response_type');
  if (!clientId || !redirectUri) return jsonError(res, 400, 'invalid_request', 'client_id and redirect_uri required');
  if (!codeChallenge || codeChallengeMethod !== 'S256') {
    return jsonError(res, 400, 'invalid_request', 'PKCE code_challenge and S256 are required');
  }

  const { data: clientRow, error } = await supabaseAdmin
    .from('oauth_clients')
    .select('client_id, client_name, redirect_uris, logo_uri')
    .eq('client_id', clientId)
    .maybeSingle();

  if (error) return jsonError(res, 500, 'server_error', error.message);
  if (!clientRow) return jsonError(res, 400, 'invalid_client');

  const registeredUris = (clientRow.redirect_uris as string[]) ?? [];
  if (!registeredUris.some((uri) => compareExact(uri, redirectUri))) {
    return jsonError(res, 400, 'invalid_request', 'redirect_uri must exactly match a registered URI');
  }

  const userId = await getSessionUserId(req);
  if (!userId) {
    return setAuthRedirect(res, buildSignInRedirect(req));
  }

  let workspaces: WorkspaceRow[] = [];
  try {
    workspaces = await loadUserWorkspaces(userId);
  } catch (err) {
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'oauth/authorize' }, extra: { userId, clientId } });
    return jsonError(res, 500, 'server_error', err instanceof Error ? err.message : String(err));
  }

  if (!workspaces.length) return jsonError(res, 403, 'access_denied', 'No accessible workspaces found');

  const csrfToken = crypto.randomBytes(32).toString('base64url');
  const secureCookie = PUBLIC_BASE_URL.startsWith('https://') ? '; Secure' : '';
  const cookie = `queu_oauth_csrf=${encodeURIComponent(csrfToken)}; Path=/oauth/authorize; SameSite=Lax${secureCookie}; HttpOnly; Max-Age=600`;
  res.setHeader('Set-Cookie', cookie);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(
    renderConsentPage({
      clientName: String(clientRow.client_name ?? 'Application'),
      logoUri: (clientRow.logo_uri as string | null) ?? null,
      workspaceRows: workspaces,
      requestedScopes,
      clientId,
      redirectUri,
      state,
      codeChallenge,
      codeChallengeMethod,
      csrfToken,
    })
  );
});

async function finishAuthorizationDecision(req: Request, res: Response) {
  const userId = await getSessionUserId(req);
  if (!userId) return setAuthRedirect(res, buildSignInRedirect(req));

  const body = req.body as Record<string, unknown>;
  const action = String(body.action ?? '');
  const workspaceId = String(body.workspace_id ?? '');
  const clientId = String(body.client_id ?? '');
  const redirectUri = String(body.redirect_uri ?? '');
  const state = String(body.state ?? '');
  const codeChallenge = String(body.code_challenge ?? '');
  const codeChallengeMethod = String(body.code_challenge_method ?? '');
  const requestedScopes = parseScopeList(body.requested_scope, ['read', 'write']);
  const selectedScopes = parseScopeList(body.scopes, []);
  const csrfToken = String(body.csrf_token ?? '');
  const cookies = parseCookieHeader(req.headers.cookie);

  if (!csrfToken || !cookies.queu_oauth_csrf || !compareExact(csrfToken, cookies.queu_oauth_csrf)) {
    return jsonError(res, 403, 'access_denied', 'CSRF check failed');
  }

  if (!workspaceId || !clientId || !redirectUri || !codeChallenge || codeChallengeMethod !== 'S256') {
    return jsonError(res, 400, 'invalid_request');
  }

  const { data: clientRow, error: clientErr } = await supabaseAdmin
    .from('oauth_clients')
    .select('client_id, redirect_uris')
    .eq('client_id', clientId)
    .maybeSingle();
  if (clientErr) return jsonError(res, 500, 'server_error', clientErr.message);
  if (!clientRow) return jsonError(res, 400, 'invalid_client');
  const registeredUris = (clientRow.redirect_uris as string[]) ?? [];
  if (!registeredUris.some((uri) => compareExact(uri, redirectUri))) {
    return jsonError(res, 400, 'invalid_request', 'redirect_uri mismatch');
  }

  if (action === 'deny') {
    const url = new URL(redirectUri);
    url.searchParams.set('error', 'access_denied');
    if (state) url.searchParams.set('state', state);
    return setAuthRedirect(res, url.toString());
  }

  const { data: wsOwned } = await supabaseAdmin.from('workspaces').select('id').eq('id', workspaceId).eq('owner_id', userId).maybeSingle();
  const { data: wsMember } = await supabaseAdmin
    .from('workspace_members')
    .select('id')
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (!wsOwned && !wsMember) {
    return jsonError(res, 403, 'access_denied', 'Workspace access denied');
  }

  const finalScopes = selectedScopes.filter((scope) => requestedScopes.includes(scope));
  const code = `queu_ac_${crypto.randomBytes(16).toString('hex')}`;
  const codeHash = hashToStore(code);
  const usedAt = new Date().toISOString();

  const { error: insertError } = await supabaseAdmin.from('oauth_authorization_codes').insert({
    code: codeHash,
    client_id: clientId,
    user_id: userId,
    workspace_id: workspaceId,
    redirect_uri: redirectUri,
    scope: scopeString(finalScopes),
    code_challenge: codeChallenge,
    code_challenge_method: codeChallengeMethod,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    used_at: null,
    created_at: usedAt,
  });
  if (insertError) return jsonError(res, 500, 'server_error', insertError.message);

  const url = new URL(redirectUri);
  url.searchParams.set('code', code);
  if (state) url.searchParams.set('state', state);
  return setAuthRedirect(res, url.toString());
}

oauthRouter.post('/oauth/authorize/decision', finishAuthorizationDecision);

async function compareStoredHash(storedHash: string, candidateRaw: string): Promise<boolean> {
  const candidateHash = sha256Hex(candidateRaw);
  return timingSafeEqualStr(storedHash, candidateHash);
}

function parseBasicAuth(header: string | undefined): { clientId: string; clientSecret: string } | null {
  if (!header?.startsWith('Basic ')) return null;
  try {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const idx = decoded.indexOf(':');
    if (idx < 0) return null;
    return { clientId: decoded.slice(0, idx), clientSecret: decoded.slice(idx + 1) };
  } catch {
    return null;
  }
}

async function verifyClientSecret(authHeader: string | undefined, clientId: string, clientSecretHash: string | null): Promise<boolean> {
  if (!clientSecretHash) return true;
  const basic = parseBasicAuth(authHeader);
  if (!basic || basic.clientId !== clientId) return false;
  return compareStoredHash(clientSecretHash, basic.clientSecret);
}

async function issueTokensForCode(params: {
  codeId: string;
  clientId: string;
  userId: string;
  workspaceId: string;
  scope: string;
}) {
  const accessToken = generateToken('queu_at', 24);
  const refreshToken = generateToken('queu_rt', 24);
  const now = new Date().toISOString();
  const accessExpires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const refreshExpires = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

  const { data: accessRow, error: accessErr } = await supabaseAdmin
    .from('oauth_access_tokens')
    .insert({
      token_hash: accessToken.hash,
      client_id: params.clientId,
      user_id: params.userId,
      workspace_id: params.workspaceId,
      scope: params.scope,
      expires_at: accessExpires,
      revoked_at: null,
      created_at: now,
    })
    .select('id')
    .single();
  if (accessErr) throw new Error(accessErr.message);

  const { data: refreshRow, error: refreshErr } = await supabaseAdmin
    .from('oauth_refresh_tokens')
    .insert({
      token_hash: refreshToken.hash,
      client_id: params.clientId,
      user_id: params.userId,
      workspace_id: params.workspaceId,
      scope: params.scope,
      expires_at: refreshExpires,
      revoked_at: null,
      rotated_to: null,
      parent_token_id: null,
      created_at: now,
    })
    .select('id')
    .single();
  if (refreshErr) throw new Error(refreshErr.message);

  const { error: codeUpdateError } = await supabaseAdmin
    .from('oauth_authorization_codes')
    .update({ access_token_id: accessRow.id, refresh_token_id: refreshRow.id })
    .eq('code', params.codeId);
  if (codeUpdateError) throw new Error(codeUpdateError.message);

  return {
    access_token: accessToken.raw,
    refresh_token: refreshToken.raw,
    token_type: 'Bearer' as const,
    expires_in: 3600,
    scope: params.scope,
    refreshTokenId: refreshRow.id,
  };
}

async function handleAuthorizationCodeGrant(req: Request, res: Response, body: Record<string, unknown>) {
  const code = String(body.code ?? '');
  const clientId = String(body.client_id ?? '');
  const redirectUri = String(body.redirect_uri ?? '');
  const codeVerifier = String(body.code_verifier ?? '');
  if (!code || !clientId || !redirectUri || !codeVerifier) return jsonError(res, 400, 'invalid_request', 'code, client_id, redirect_uri, and code_verifier required');

  const codeHash = hashToStore(code);
  const { data: codeRow, error } = await supabaseAdmin
    .from('oauth_authorization_codes')
    .select('code, client_id, user_id, workspace_id, redirect_uri, scope, code_challenge, code_challenge_method, expires_at, used_at, access_token_id, refresh_token_id')
    .eq('code', codeHash)
    .maybeSingle();

  if (error) return jsonError(res, 500, 'server_error', error.message);
  if (!codeRow) return jsonError(res, 400, 'invalid_grant', 'authorization code not found');
  if (!(await compareStoredHash(String(codeRow.code), code))) return jsonError(res, 400, 'invalid_grant', 'authorization code mismatch');
  if (codeRow.client_id !== clientId) return jsonError(res, 400, 'invalid_grant', 'client mismatch');
  if (!compareExact(String(codeRow.redirect_uri), redirectUri)) return jsonError(res, 400, 'invalid_grant', 'redirect_uri mismatch');
  if (codeRow.code_challenge_method !== 'S256') return jsonError(res, 400, 'invalid_grant', 'PKCE required');
  if (new Date(codeRow.expires_at) < new Date()) return jsonError(res, 400, 'invalid_grant', 'authorization code expired');

  const expectedChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  if (!compareExact(String(codeRow.code_challenge), expectedChallenge)) {
    return jsonError(res, 400, 'invalid_grant', 'PKCE verification failed');
  }

  const { data: clientAuth, error: clientAuthError } = await supabaseAdmin
    .from('oauth_clients')
    .select('client_id, client_secret_hash, token_endpoint_auth_method')
    .eq('client_id', clientId)
    .maybeSingle();
  if (clientAuthError) return jsonError(res, 500, 'server_error', clientAuthError.message);
  if (!clientAuth) return jsonError(res, 400, 'invalid_client');
  if (String(clientAuth.token_endpoint_auth_method) === 'client_secret_basic') {
    const ok = await verifyClientSecret(req.headers.authorization, clientId, clientAuth.client_secret_hash ?? null);
    if (!ok) return jsonError(res, 401, 'invalid_client');
  }

  const { data: claimed, error: claimError } = await supabaseAdmin
    .from('oauth_authorization_codes')
    .update({ used_at: new Date().toISOString() })
    .eq('code', codeHash)
    .is('used_at', null)
    .select('code, client_id, user_id, workspace_id, scope')
    .maybeSingle();

  if (claimError) return jsonError(res, 500, 'server_error', claimError.message);
  if (!claimed) {
    const { data: current } = await supabaseAdmin
      .from('oauth_authorization_codes')
      .select('used_at, access_token_id, refresh_token_id')
      .eq('code', codeHash)
      .maybeSingle();
    if (current?.used_at) {
      await revokeTokensIssuedFromCode({ access_token_id: current.access_token_id, refresh_token_id: current.refresh_token_id });
    }
    return jsonError(res, 400, 'invalid_grant', 'authorization code already used');
  }

  try {
    const tokenSet = await issueTokensForCode({
      codeId: codeHash,
      clientId,
      userId: String(claimed.user_id),
      workspaceId: String(claimed.workspace_id),
      scope: String(claimed.scope ?? ''),
    });

    applyNoStore(res);
    res.json({
      access_token: tokenSet.access_token,
      token_type: tokenSet.token_type,
      expires_in: tokenSet.expires_in,
      refresh_token: tokenSet.refresh_token,
      scope: tokenSet.scope,
    });
  } catch (err) {
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'oauth/token' }, extra: { clientId } });
    return jsonError(res, 500, 'server_error', err instanceof Error ? err.message : String(err));
  }
}

async function handleRefreshTokenGrant(req: Request, res: Response, body: Record<string, unknown>) {
  const refreshToken = String(body.refresh_token ?? '');
  const clientId = String(body.client_id ?? '');
  if (!refreshToken || !clientId) return jsonError(res, 400, 'invalid_request', 'refresh_token and client_id required');

  const refreshHash = hashToStore(refreshToken);
  const { data: row, error } = await supabaseAdmin
    .from('oauth_refresh_tokens')
    .select('id, token_hash, client_id, user_id, workspace_id, scope, expires_at, revoked_at, rotated_to, parent_token_id')
    .eq('token_hash', refreshHash)
    .maybeSingle();
  if (error) return jsonError(res, 500, 'server_error', error.message);
  if (!row) return jsonError(res, 400, 'invalid_grant', 'refresh token not found');
  if (!(await compareStoredHash(String(row.token_hash), refreshToken))) return jsonError(res, 400, 'invalid_grant', 'refresh token mismatch');
  if (row.client_id !== clientId) return jsonError(res, 400, 'invalid_grant', 'client mismatch');
  if (new Date(row.expires_at) < new Date()) return jsonError(res, 400, 'invalid_grant', 'refresh token expired');

  const { data: clientAuth, error: clientAuthError } = await supabaseAdmin
    .from('oauth_clients')
    .select('client_id, client_secret_hash, token_endpoint_auth_method')
    .eq('client_id', clientId)
    .maybeSingle();
  if (clientAuthError) return jsonError(res, 500, 'server_error', clientAuthError.message);
  if (!clientAuth) return jsonError(res, 400, 'invalid_client');
  if (String(clientAuth.token_endpoint_auth_method) === 'client_secret_basic') {
    const ok = await verifyClientSecret(req.headers.authorization, clientId, clientAuth.client_secret_hash ?? null);
    if (!ok) return jsonError(res, 401, 'invalid_client');
  }

  if (row.revoked_at || row.rotated_to) {
    await revokeRefreshTokenChain(String(row.id));
    return jsonError(res, 400, 'invalid_grant', 'refresh token reuse detected');
  }

  const now = new Date().toISOString();
  const claim = await supabaseAdmin
    .from('oauth_refresh_tokens')
    .update({ revoked_at: now })
    .eq('id', row.id)
    .is('revoked_at', null)
    .is('rotated_to', null)
    .select('id')
    .maybeSingle();
  if (claim.error) return jsonError(res, 500, 'server_error', claim.error.message);
  if (!claim.data) {
    await revokeRefreshTokenChain(String(row.id));
    return jsonError(res, 400, 'invalid_grant', 'refresh token reuse detected');
  }

  const accessToken = generateToken('queu_at', 24);
  const nextRefreshToken = generateToken('queu_rt', 24);
  const accessExpires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const refreshExpires = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

  const { data: accessRow, error: accessErr } = await supabaseAdmin
    .from('oauth_access_tokens')
    .insert({
      token_hash: accessToken.hash,
      client_id: clientId,
      user_id: row.user_id,
      workspace_id: row.workspace_id,
      scope: row.scope,
      expires_at: accessExpires,
      revoked_at: null,
      created_at: now,
    })
    .select('id')
    .single();
  if (accessErr) return jsonError(res, 500, 'server_error', accessErr.message);

  const { data: nextRefreshRow, error: refreshErr } = await supabaseAdmin
    .from('oauth_refresh_tokens')
    .insert({
      token_hash: nextRefreshToken.hash,
      client_id: clientId,
      user_id: row.user_id,
      workspace_id: row.workspace_id,
      scope: row.scope,
      expires_at: refreshExpires,
      revoked_at: null,
      rotated_to: null,
      parent_token_id: row.id,
      created_at: now,
    })
    .select('id')
    .single();
  if (refreshErr) return jsonError(res, 500, 'server_error', refreshErr.message);

  await supabaseAdmin
    .from('oauth_refresh_tokens')
    .update({ rotated_to: nextRefreshRow.id })
    .eq('id', row.id);

  applyNoStore(res);
  res.json({
    access_token: accessToken.raw,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: nextRefreshToken.raw,
    scope: row.scope,
  });
}

// Token endpoint
oauthRouter.post('/oauth/token', async (req, res) => {
  const rl = rateLimitOrThrow(req, 'token');
  if (!rl.ok) {
    res.setHeader('Retry-After', String(rl.retryAfter));
    return jsonError(res, 429, 'rate_limited', `Retry in ${rl.retryAfter} seconds.`);
  }

  const body = req.body as Record<string, unknown>;
  const grantType = String(body.grant_type ?? '');
  if (grantType === 'authorization_code') return handleAuthorizationCodeGrant(req, res, body);
  if (grantType === 'refresh_token') return handleRefreshTokenGrant(req, res, body);
  return jsonError(res, 400, 'unsupported_grant_type');
});

// Revocation
oauthRouter.post('/oauth/revoke', async (req, res) => {
  const body = req.body as Record<string, unknown>;
  const token = String(body.token ?? '');
  if (token) {
    await revokeTokenByHash(hashToStore(token));
  }
  applyNoStore(res);
  res.status(200).json({});
});
