import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { ADMIN_USER_IDS } from '../lib/admins.ts';
import { verifyClerkJwt } from '../lib/auth.ts';
import type { Database } from '../../src/lib/database';

export const betaInviteRouter = Router();

// ─── Admin guard ───────────────────────────────────────────────────────────────────────────
// Verifies the caller's Clerk JWT and confirms the verified Clerk user id is
// in the admin allowlist. Replaces the pre-Pass-64 pattern of reading the
// admin id from request body (`requestingUserId`) or `x-user-id` header,
// which was trivially spoofable — the admin Clerk ids are baked into the
// client bundle. Returns the verified userId on success, or null on any
// failure (the caller has already 401/403'd the response by then).
async function requireAdmin(req: Request, res: Response): Promise<string | null> {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  if (!ADMIN_USER_IDS.has(auth.userId)) {
    res.status(403).json({ error: 'Forbidden' });
    return null;
  }
  return auth.userId;
}

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

function getResendApiKey() {
  return process.env.RESEND_API_KEY;
}

function betaInviteEmail({
  toName,
  toEmail,
  inviterName,
  appUrl,
}: {
  toName: string;
  toEmail: string;
  inviterName: string;
  appUrl: string;
}) {
  const firstName = toName.split(' ')[0] || toName;
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#0f0f0f;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#0f0f0f;padding:40px 20px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">

        <!-- Logo -->
        <tr><td align="center" style="padding-bottom:32px;">
          <div style="width:52px;height:52px;background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:14px;display:inline-flex;align-items:center;justify-content:center;">
            <span style="color:#fff;font-size:22px;font-weight:800;line-height:52px;display:block;text-align:center;">Q</span>
          </div>
        </td></tr>

        <!-- Card -->
        <tr><td style="background:#1a1a1a;border-radius:16px;border:1px solid #2a2a2a;padding:40px 36px;">

          <p style="margin:0 0 8px;font-size:13px;font-weight:600;color:#6366f1;text-transform:uppercase;letter-spacing:0.08em;">Private Beta Invite</p>
          <h1 style="margin:0 0 16px;font-size:26px;font-weight:700;color:#f5f5f5;line-height:1.2;">
            You're in, ${firstName}. 🎉
          </h1>
          <p style="margin:0 0 24px;font-size:15px;color:#a0a0a0;line-height:1.6;">
            ${inviterName} has invited you to try <strong style="color:#f5f5f5;">Queu</strong> — a mobile-first meeting prep and debrief app built for people who run too many meetings and want to actually remember what happened in them.
          </p>

          <!-- CTA -->
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
            <tr>
              <td align="center" style="padding:4px 0;">
                <table cellpadding="0" cellspacing="0">
                  <tr>
                    <td align="center" bgcolor="#6366f1" style="border-radius:10px;">
                      <a href="${appUrl}" target="_blank" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 36px;border-radius:10px;mso-padding-alt:0;border:none;">Open Queu &rarr;</a>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <p style="margin:0 0 28px;font-size:12px;color:#666;text-align:center;">Sign in or create an account using <strong style="color:#a0a0a0;">${toEmail}</strong> to get access.</p>

          <!-- What to expect -->
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#111;border-radius:10px;border:1px solid #2a2a2a;padding:20px;margin-bottom:28px;">
            <tr><td>
              <p style="margin:0 0 12px;font-size:12px;font-weight:600;color:#6366f1;text-transform:uppercase;letter-spacing:0.06em;">What you get in beta</p>
              <p style="margin:0 0 8px;font-size:13px;color:#a0a0a0;">✓ &nbsp;Google Calendar sync</p>
              <p style="margin:0 0 8px;font-size:13px;color:#a0a0a0;">✓ &nbsp;AI-powered meeting prep &amp; debrief</p>
              <p style="margin:0 0 8px;font-size:13px;color:#a0a0a0;">✓ &nbsp;Shared workspaces &amp; tasks</p>
              <p style="margin:0;font-size:13px;color:#a0a0a0;">✓ &nbsp;Free during the beta period</p>
            </td></tr>
          </table>

          <p style="margin:0;font-size:13px;color:#555;line-height:1.6;">
            Questions? Reply to this email or reach out to ${inviterName} directly.<br>
            We're a small team and we actually read these.
          </p>
        </td></tr>

        <!-- Footer -->
        <tr><td align="center" style="padding-top:24px;">
          <p style="margin:0;font-size:11px;color:#444;">
            Queu · Made with ❤️ · You're receiving this because ${inviterName} personally invited you.
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

// ─── POST /api/beta-invite/send ───────────────────────────────────────────────
// Body: { email, name?, inviterName }
// Auth: admin Clerk JWT in Authorization: Bearer header.
betaInviteRouter.post('/send', async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const { email, name, inviterName } = req.body as {
    email: string;
    name?: string;
    inviterName: string;
  };

  if (!email) {
    res.status(400).json({ error: 'email is required' });
    return;
  }

  const supabase = getSupabase();
  const resendKey = getResendApiKey();

  // Upsert into beta_invites
  const { error: dbError } = await supabase
    .from('beta_invites')
    .upsert(
      { email: email.toLowerCase().trim(), invited_by: inviterName, accepted: false },
      { onConflict: 'email' }
    );

  if (dbError) {
    console.error('[beta-invite/send] DB error:', dbError);
    res.status(500).json({ error: 'Failed to save invite' });
    return;
  }

  // Mark waitlist entry as invited if it exists
  await supabase
    .from('waitlist')
    .update({ invited: true, invited_at: new Date().toISOString() })
    .ilike('email', email.trim());

  // Send email via Resend
  if (resendKey) {
    const appUrl = process.env.ALLOWED_ORIGIN || 'https://queu.app';
    const toName = name || email.split('@')[0];

    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Queu <hello@queu.app>',
        to: [email],
        subject: `${inviterName} invited you to Queu`,
        html: betaInviteEmail({ toName, toEmail: email, inviterName, appUrl }),
      }),
    });

    if (!emailRes.ok) {
      const errText = await emailRes.text();
      console.error('[beta-invite/send] Resend error:', errText);
      // Don't fail the request — invite is saved in DB, email is best-effort
    }
  }

  res.json({ ok: true });
});

// ─── GET /api/beta-invite/waitlist ────────────────────────────────────────────
// Auth: admin Clerk JWT in Authorization: Bearer header.
betaInviteRouter.get('/waitlist', async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('waitlist')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: 'Failed to fetch waitlist' });
    return;
  }

  res.json({ waitlist: data });
});

// ─── GET /api/beta-invite/list ────────────────────────────────────────────────
// Auth: admin Clerk JWT in Authorization: Bearer header.
betaInviteRouter.get('/list', async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('beta_invites')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    res.status(500).json({ error: 'Failed to fetch invites' });
    return;
  }

  res.json({ invites: data });
});
