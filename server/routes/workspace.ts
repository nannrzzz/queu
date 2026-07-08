import { Router, type Request, type Response } from 'express';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { assertWorkspaceMember, assertWorkspaceAdmin, verifyClerkJwt, getClerkUser, resolveActorIdentity } from '../lib/auth.ts';
import { findClerkUserByEmail } from '../lib/clerk.ts';
import { canCreateWorkspaceForOwner, getAccountBilling } from '../lib/accountBilling.ts';
import { PALETTES } from '../../src/lib/theme/palettes';
import type { Database } from '../../src/lib/database';

export const workspaceRouter = Router();
type TaskStatus = Database['public']['Tables']['tasks']['Row']['status'];
const PRESET_PALETTE_IDS = new Set(PALETTES.map((palette) => palette.id));
const PREMIUM_PALETTE_IDS = new Set(PALETTES.filter((palette) => palette.premium).map((palette) => palette.id));
const ALLOWED_PALETTE_IDS = new Set([...PRESET_PALETTE_IDS, 'custom']);

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

function getResendApiKey() {
  return process.env.RESEND_API_KEY;
}

async function markInviteNotificationRead(supabase: ReturnType<typeof getSupabase>, userId: string, token: string) {
  const { data } = await supabase
    .from('notifications')
    .select('id')
    .eq('user_id', userId)
    .eq('type', 'workspace_invite')
    .contains('metadata', { inviteToken: token });

  const ids = (data ?? []).map((row) => (row as { id: string }).id);
  if (!ids.length) return;

  await supabase
    .from('notifications')
    .update({ is_read: true })
    .in('id', ids);
}

async function getWorkspaceInvitePreview(supabase: ReturnType<typeof getSupabase>, token: string) {
  const { data: invite, error } = await supabase
    .from('workspace_invites')
    .select('workspace_id, status, invited_by')
    .eq('invite_token', token)
    .maybeSingle();

  if (error || !invite) return { error: 'Invite not found' as const };

  const inv = invite as { workspace_id: string; status: string; invited_by: string };
  if (inv.status === 'expired') return { error: 'expired' as const };

  const { data: workspace } = await supabase
    .from('workspaces')
    .select('id, name, type, color')
    .eq('id', inv.workspace_id)
    .maybeSingle();

  if (!workspace) return { error: 'Workspace no longer exists' as const };

  const ws = workspace as { id: string; name: string; type: string; color: string };
  const inviter = await getClerkUser(inv.invited_by);
  const inviterName = inviter
    ? [inviter.firstName, inviter.lastName].filter(Boolean).join(' ').trim() || undefined
    : undefined;

  return {
    workspaceId: ws.id,
    workspaceName: ws.name,
    workspaceType: ws.type,
    workspaceColor: ws.color,
    status: inv.status,
    inviterName,
  } as const;
}

function isCustomPaletteMode(value: unknown): value is { primary: string; accent1: string; accent2: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const mode = value as { primary?: unknown; accent1?: unknown; accent2?: unknown };
  return typeof mode.primary === 'string' && typeof mode.accent1 === 'string' && typeof mode.accent2 === 'string';
}

function isCustomPaletteShape(value: unknown): value is { light: { primary: string; accent1: string; accent2: string }; dark: { primary: string; accent1: string; accent2: string } } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const palette = value as { light?: unknown; dark?: unknown };
  return isCustomPaletteMode(palette.light) && isCustomPaletteMode(palette.dark);
}

interface CreateWorkspaceBody {
  name?: string;
  type?: 'work' | 'personal';
  color?: string;
  memberCount?: number;
}

workspaceRouter.post('/create', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const { name, type, color, memberCount } = req.body as CreateWorkspaceBody;
  const trimmedName = name?.trim() ?? '';
  if (!trimmedName) {
    res.status(400).json({ error: 'name is required' });
    return;
  }

  const quota = await canCreateWorkspaceForOwner(auth.userId);
  if (!quota.ok) {
    res.status(402).json({
      error: 'Workspace quota reached. Upgrade to Pro to create more workspaces.',
      code: 'feature_locked_workspace_quota',
      feature: 'workspace_quota',
      owned: quota.owned,
      quota: quota.quota,
    });
    return;
  }

  const supabase = getSupabase();
  const safeType: 'work' | 'personal' = type === 'personal' ? 'personal' : 'work';
  const safeColor = typeof color === 'string' && color.trim() ? color.trim() : 'bg-blue-500';
  const safeMemberCount = Number.isFinite(memberCount) && (memberCount as number) > 0
    ? Math.floor(memberCount as number)
    : 1;

  const { data: workspace, error: createError } = await supabase
    .from('workspaces')
    .insert({
      owner_id: auth.userId,
      name: trimmedName,
      type: safeType,
      color: safeColor,
      member_count: safeMemberCount,
    })
    .select('*')
    .single();

  if (createError || !workspace) {
    res.status(500).json({ error: createError?.message ?? 'Failed to create workspace' });
    return;
  }

  // Quinn Q-20260610-008: if the owner-member insert fails for any
  // non-duplicate reason, the workspace exists with no owner row in
  // workspace_members — a silent half-create. Downstream code that expects
  // every workspace to have at least the owner's active member row will
  // misbehave (invites use Clerk fallback for inviter name instead of the
  // workspace alias). Today's behavior was a 201 with a `console.warn` that
  // nothing actioned. Now: delete the workspace and return 500 so the user
  // can retry cleanly.
  const workspaceId = (workspace as { id: string }).id;
  const { error: memberErr } = await supabase
    .from('workspace_members')
    .insert({
      workspace_id: workspaceId,
      user_id: auth.userId,
      name: '',
      email: '',
      role: 'owner',
      status: 'active',
      joined_at: new Date().toISOString(),
    });

  if (memberErr) {
    const isDuplicate =
      memberErr.code === '23505' || memberErr.message.toLowerCase().includes('duplicate');
    if (!isDuplicate) {
      console.error('[workspace/create] owner member insert failed, rolling back workspace', {
        workspaceId,
        userId: auth.userId,
        error: memberErr.message,
      });
      const { error: rollbackErr } = await supabase
        .from('workspaces')
        .delete()
        .eq('id', workspaceId)
        .eq('owner_id', auth.userId);
      if (rollbackErr) {
        console.error('[workspace/create] rollback ALSO failed', {
          workspaceId,
          error: rollbackErr.message,
        });
      }
      res.status(500).json({
        error: 'Failed to provision workspace ownership. Please try again.',
        code: 'workspace_member_provisioning_failed',
      });
      return;
    }
  }

  res.status(201).json({ workspace });
});

workspaceRouter.get('/invite/:token', async (req: Request, res: Response) => {
  const supabase = getSupabase();
  const preview = await getWorkspaceInvitePreview(supabase, req.params.token);

  if ('error' in preview) {
    res.status(preview.error === 'expired' ? 410 : 404).json({ error: preview.error });
    return;
  }

  res.json(preview);
});

// ─── POST /api/workspace/invite ───────────────────────────────────────────────
// Replaces the old /api/meetings/workspace-invite.
// Now stores a token and puts it in the email link.
// Body: { workspaceId, email, toName?, inviterName, workspaceName, frontendUrl? }

interface WorkspaceInviteBody {
  workspaceId: string;
  email: string;
  toName?: string;
  projectIds?: string[];
  /**
   * @deprecated Pass Q4 — server now resolves the inviter's name from
   * workspace_members → Clerk and ignores this body value. Clients may
   * keep sending it for backward compat.
   */
  inviterName?: string;
  workspaceName: string;
  frontendUrl?: string;
}

workspaceRouter.post('/invite', async (req: Request, res: Response) => {
  const { workspaceId, email, toName, projectIds, workspaceName, frontendUrl } =
    req.body as WorkspaceInviteBody;

  if (!workspaceId || !email || !workspaceName) {
    res.status(400).json({ error: 'workspaceId, email, and workspaceName are required' });
    return;
  }

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!(await assertWorkspaceAdmin(supabase, auth.userId, workspaceId))) {
    res.status(403).json({ error: 'Only workspace admins can invite members.' });
    return;
  }

  // Pass Q4 — Quinn Q-20260528-005. Never trust `inviterName` from the body.
  // Resolve from workspace_members → Clerk so the value cannot be spoofed.
  const actor = await resolveActorIdentity(supabase, auth.userId, workspaceId);
  const inviterName = actor.name;
  const inviterAvatar = actor.avatar;

  const normalizedEmail = email.trim().toLowerCase();

  const { data: workspace } = await supabase
    .from('workspaces')
    .select('id, color')
    .eq('id', workspaceId)
    .maybeSingle();

  const workspaceColor = (workspace as { color?: string } | null)?.color ?? 'bg-blue-500';
  let validProjectIds: string[] = [];
  if (Array.isArray(projectIds) && projectIds.length > 0) {
    const { data: projRows } = await supabase
      .from('projects')
      .select('id')
      .eq('workspace_id', workspaceId)
      .in('id', projectIds);
    validProjectIds = (projRows ?? []).map((r) => (r as { id: string }).id);
  }

  // Upsert invite — if one already exists for this email+workspace, reuse it
  const { data: existing } = await supabase
    .from('workspace_invites')
    .select('invite_token')
    .eq('workspace_id', workspaceId)
    .eq('email', normalizedEmail)
    .eq('status', 'pending')
    .maybeSingle();

  let inviteToken: string;

  if (existing) {
    inviteToken = (existing as { invite_token: string }).invite_token;
    const { error: updateInviteErr } = await supabase
      .from('workspace_invites')
      .update({ project_ids: validProjectIds.length ? validProjectIds : null })
      .eq('invite_token', inviteToken);
    if (updateInviteErr) {
      res.status(500).json({ error: 'Failed to update invite' });
      return;
    }
  } else {
    const { data: newInvite, error } = await supabase
      .from('workspace_invites')
      .insert({
        workspace_id: workspaceId,
        invited_by: auth.userId,
        email: normalizedEmail,
        name: toName ?? null,
        project_ids: validProjectIds.length ? validProjectIds : null,
      })
      .select('invite_token')
      .single();

    if (error || !newInvite) {
      res.status(500).json({ error: 'Failed to create invite' });
      return;
    }
    inviteToken = (newInvite as { invite_token: string }).invite_token;
  }

  const baseUrl = frontendUrl || process.env.FRONTEND_URL || 'http://localhost:3000';
  // New users → sign-up with token; existing users → root with token (App.tsx handles both)
  const signupLink = `${baseUrl}/sign-up?workspace_invite_token=${inviteToken}`;
  const existingUserLink = `${baseUrl}/?workspace_invite_token=${inviteToken}`;

  let notifiedExistingUser = false;
  const clerkUser = await findClerkUserByEmail(normalizedEmail);
  if (clerkUser) {
    notifiedExistingUser = true;
    const { data: existingNotification } = await supabase
      .from('notifications')
      .select('id')
      .eq('user_id', clerkUser.id)
      .eq('type', 'workspace_invite')
      .contains('metadata', { inviteToken })
      .maybeSingle();

    if (!existingNotification) {
      const { error: notificationError } = await supabase.from('notifications').insert({
        user_id: clerkUser.id,
        actor_name: inviterName,
        actor_avatar: inviterAvatar,
        type: 'workspace_invite',
        meeting_id: null,
        meeting_title: null,
        content: `${workspaceName} invite from ${inviterName}`,
        is_read: false,
        metadata: {
          inviteToken,
          workspaceId,
          workspaceName,
          inviterName,
          workspaceColor,
        },
      });

      if (notificationError) {
        console.error('[workspace/invite] notification insert error:', notificationError);
      }
    }
  }

  const apiKey = getResendApiKey();
  if (!apiKey) {
    res.status(503).json({
      error: 'Email service unavailable',
      inviteToken,
      signupLink,
      existingUserLink,
      emailSent: false,
      notifiedExistingUser,
    });
    return;
  }

  const subject = `${inviterName} invited you to join ${workspaceName} on Queu`;
  const htmlBody = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
        <tr>
          <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:32px 40px;text-align:center;">
            <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;background:rgba(255,255,255,0.2);border-radius:12px;margin-bottom:12px;">
              <span style="color:#ffffff;font-weight:800;font-size:22px;">Q</span>
            </div>
            <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px;">You're Invited</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;">
            <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">Hi${toName ? ` ${toName}` : ''},</p>
            <p style="margin:0 0 28px;color:#111827;font-size:16px;line-height:1.6;">
              <strong>${inviterName}</strong> has invited you to join the <strong>${workspaceName}</strong> workspace on Queu.
            </p>
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:20px 24px;margin-bottom:28px;">
              <p style="margin:0 0 4px;font-size:18px;font-weight:700;color:#111827;">${workspaceName}</p>
              <p style="margin:0;font-size:14px;color:#6b7280;">Queu Workspace</p>
            </div>
            <div style="text-align:center;margin-bottom:16px;">
              <a href="${signupLink}" style="display:inline-block;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;">
                Join ${workspaceName}
              </a>
            </div>
            <p style="margin:0 0 28px;font-size:13px;color:#9ca3af;text-align:center;">
              Already have a Queu account?
              <a href="${existingUserLink}" style="color:#6366f1;text-decoration:none;">Click here instead</a>
            </p>
            <p style="margin:0;font-size:13px;color:#9ca3af;text-align:center;">Sent via <a href="https://www.queu.app" style="color:#6366f1;text-decoration:none;">Queu</a> — AI-powered meeting prep &amp; debrief</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Queu <invites@queu.app>', to: [normalizedEmail], subject, html: htmlBody }),
    });
    if (!emailRes.ok) {
      const err = await emailRes.text();
      console.error('[workspace/invite] resend error response:', { status: emailRes.status, body: err });
      throw new Error(err);
    }
    res.json({ ok: true, emailSent: true, notifiedExistingUser });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[workspace/invite]', message);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'workspace/invite' }, extra: { workspaceId, inviterId: auth.userId, email: normalizedEmail } });
    res.status(500).json({ error: 'Invite email failed' });
  }
});

// ─── POST /api/workspace/accept-invite ───────────────────────────────────────
// Body: { token, name? }
// Returns: { workspaceId, workspaceName }

interface AcceptInviteBody {
  token: string;
  /**
   * @deprecated Pass Q4 — ignored. Server now resolves the member display
   * name from Clerk so it cannot be spoofed. Clients may keep sending it
   * for backward compat; this server will not honour it.
   */
  name?: string;
}

workspaceRouter.post('/accept-invite', async (req: Request, res: Response) => {
  // Pass Q4 — Quinn Q-20260528-005. Stop reading `name` from the request body.
  // Server resolves it from Clerk so a bad actor accepting their own invite
  // can't spoof another user's name (e.g. impersonate the workspace owner).
  const { token } = req.body as AcceptInviteBody;

  if (!token) {
    res.status(400).json({ error: 'token is required' });
    return;
  }

  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const supabase = getSupabase();
  const clerkUser = await getClerkUser(auth.userId);
  const primaryEmailAddressId = clerkUser?.primaryEmailAddressId;
  const email =
    clerkUser?.emailAddresses?.find((addr) => addr.id === primaryEmailAddressId)?.emailAddress?.trim().toLowerCase() ??
    clerkUser?.emailAddresses?.[0]?.emailAddress?.trim().toLowerCase() ??
    '';

  if (!email) {
    res.status(403).json({ error: 'Unable to verify email address' });
    return;
  }

  // Look up the invite
  const { data: invite, error: fetchErr } = await supabase
    .from('workspace_invites')
    .select('id, workspace_id, status, name, email, project_ids')
    .eq('invite_token', token)
    .maybeSingle();

  if (fetchErr || !invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }

  const inv = invite as {
    id: string;
    workspace_id: string;
    status: string;
    name: string | null;
    email: string;
    project_ids: string[] | null;
  };

  if (inv.email.trim().toLowerCase() !== email) {
    res.status(403).json({ error: 'This invite was sent to a different email address.' });
    return;
  }

  if (inv.status === 'accepted') {
    // Idempotent — already accepted, just return the workspace info
    const { data: ws } = await supabase
      .from('workspaces')
      .select('id, name, type, color')
      .eq('id', inv.workspace_id)
      .maybeSingle();
    const w = ws as { id: string; name: string; type: string; color: string } | null;
    res.json({ workspaceId: inv.workspace_id, workspaceName: w?.name ?? '', alreadyAccepted: true });
    return;
  }

  if (inv.status === 'expired') {
    res.status(410).json({ error: 'This invite has expired. Ask the workspace owner to resend.' });
    return;
  }

  // Fetch workspace details
  const { data: workspace } = await supabase
    .from('workspaces')
    .select('id, name, type, color')
    .eq('id', inv.workspace_id)
    .maybeSingle();

  const ws = workspace as { id: string; name: string; type: string; color: string } | null;
  if (!ws) {
    res.status(404).json({ error: 'Workspace no longer exists' });
    return;
  }

  // Add to workspace_members if not already there
  const { data: existingMember } = await supabase
    .from('workspace_members')
    .select('id')
    .eq('workspace_id', inv.workspace_id)
    .eq('user_id', auth.userId)
    .maybeSingle();

  let newMember: { id: string } | null = null;
  if (!existingMember) {
    // Resolve display name from Clerk (verified identity), falling back to the
    // invite's preset name (set by the inviter, also trusted), then the email
    // localpart. Never reads `name` from the body of THIS request.
    const first = clerkUser?.firstName?.trim() ?? '';
    const last = clerkUser?.lastName?.trim() ?? '';
    const clerkFull = `${first} ${last}`.trim();
    const resolvedName =
      clerkFull ||
      clerkUser?.username ||
      inv.name ||
      email.split('@')[0];
    const { data: insertedMember, error: memberErr } = await supabase
      .from('workspace_members')
      .insert({
        workspace_id: inv.workspace_id,
        user_id: auth.userId,
        email,
        name: resolvedName,
        status: 'active',
        role: 'member',
      })
      .select('id')
      .single();
    if (memberErr || !insertedMember) {
      console.error('[workspace/accept-invite] member insert error:', memberErr);
      res.status(500).json({ error: 'Failed to join workspace' });
      return;
    }
    newMember = insertedMember as { id: string };
    await logActivity({
      workspaceId: inv.workspace_id,
      actorUserId: auth.userId,
      actorName: resolvedName,
      actorAvatar: clerkUser?.imageUrl ?? null,
      eventType: 'member_joined',
      entityTitle: resolvedName,
    });
  }

  const memberId = (existingMember as { id: string } | null)?.id ?? newMember?.id;
  if (memberId && inv.project_ids && inv.project_ids.length > 0) {
    const rows = inv.project_ids.map((pid) => ({ project_id: pid, member_id: memberId }));
    const { error: pmErr } = await (supabase as any)
      .from('project_members')
      .upsert(rows, { onConflict: 'project_id,member_id', ignoreDuplicates: true });
    if (pmErr) {
      console.error('[workspace/accept-invite] project_members upsert error:', pmErr.message);
    }
  }

  // Mark invite accepted
  await supabase
    .from('workspace_invites')
    .update({ status: 'accepted', accepted_at: new Date().toISOString() })
    .eq('invite_token', token);

  await markInviteNotificationRead(supabase, auth.userId, token);

  res.json({
    workspaceId: ws.id,
    workspaceName: ws.name,
    workspaceType: ws.type,
    workspaceColor: ws.color,
  });
});

// ─── POST /api/workspace/decline-invite ─────────────────────────────────────
// Body: { token }

workspaceRouter.post('/decline-invite', async (req: Request, res: Response) => {
  const { token } = req.body as { token?: string };
  if (!token) {
    res.status(400).json({ error: 'token is required' });
    return;
  }

  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const clerkUser = await getClerkUser(auth.userId);
  const primaryEmailAddressId = clerkUser?.primaryEmailAddressId;
  const email =
    clerkUser?.emailAddresses?.find((addr) => addr.id === primaryEmailAddressId)?.emailAddress?.trim().toLowerCase() ??
    clerkUser?.emailAddresses?.[0]?.emailAddress?.trim().toLowerCase() ??
    '';
  if (!email) {
    res.status(403).json({ error: 'Unable to verify email address' });
    return;
  }

  const supabase = getSupabase();
  const { data: invite, error: fetchErr } = await supabase
    .from('workspace_invites')
    .select('email, status')
    .eq('invite_token', token)
    .maybeSingle();

  if (fetchErr || !invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }

  const inv = invite as { email: string; status: string };
  if (inv.email.trim().toLowerCase() !== email) {
    res.status(403).json({ error: 'Invite email does not match your account' });
    return;
  }

  if (inv.status === 'pending') {
    const { error } = await supabase
      .from('workspace_invites')
      .update({ status: 'expired' })
      .eq('invite_token', token);
    if (error) {
      res.status(500).json({ error: 'Failed to decline invite' });
      return;
    }
  }

  await markInviteNotificationRead(supabase, auth.userId, token);

  res.json({ ok: true });
});

interface UpdateWorkspacePaletteBody {
  paletteId?: string | null;
  customPalette?: unknown;
}

// ─── POST /api/workspace/:workspaceId/palette ─────────────────────────────────
// Owner-only palette update with server-side palette-id + tier validation.
// Body: { paletteId, customPalette? }

workspaceRouter.post('/:workspaceId/palette', async (req: Request, res: Response) => {
  const { workspaceId } = req.params;
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const supabase = getSupabase();
  const { data: workspace } = await supabase
    .from('workspaces')
    .select('owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (!workspace || (workspace as { owner_id?: string }).owner_id !== auth.userId) {
    res.status(403).json({ error: 'Only the workspace owner can change the theme' });
    return;
  }

  const { paletteId, customPalette } = req.body as UpdateWorkspacePaletteBody;

  // paletteId === null means "reset to the default theme" (the Default swatch in
  // Settings sends null). Clear both palette_id and any saved custom palette.
  if (paletteId === null) {
    const { error } = await supabase
      .from('workspaces')
      .update({ palette_id: null, custom_palette: null })
      .eq('id', workspaceId)
      .eq('owner_id', auth.userId);

    if (error) {
      res.status(500).json({ error: 'Failed to update palette' });
      return;
    }

    res.json({ ok: true });
    return;
  }

  if (typeof paletteId !== 'string' || !ALLOWED_PALETTE_IDS.has(paletteId)) {
    res.status(400).json({ error: 'Unknown palette' });
    return;
  }

  const isPremiumPalette = paletteId === 'custom' || PREMIUM_PALETTE_IDS.has(paletteId);
  if (isPremiumPalette) {
    const accountBilling = await getAccountBilling(auth.userId);
    const isPaid = !!accountBilling.tier && accountBilling.tier !== 'free';
    if (!isPaid) {
      res.status(402).json({
        error: 'Upgrade to Pro to use premium themes',
        code: 'feature_locked_palette',
        feature: 'palette',
      });
      return;
    }
  }

  if (paletteId === 'custom') {
    if (!isCustomPaletteShape(customPalette)) {
      res.status(400).json({ error: 'Invalid custom palette' });
      return;
    }

    const { error } = await supabase
      .from('workspaces')
      .update({ palette_id: 'custom', custom_palette: customPalette })
      .eq('id', workspaceId)
      .eq('owner_id', auth.userId);

    if (error) {
      res.status(500).json({ error: 'Failed to update palette' });
      return;
    }

    res.json({ ok: true });
    return;
  }

  const { error } = await supabase
    .from('workspaces')
    .update({ palette_id: paletteId })
    .eq('id', workspaceId)
    .eq('owner_id', auth.userId);

  if (error) {
    res.status(500).json({ error: 'Failed to update palette' });
    return;
  }

  res.json({ ok: true });
});

// ─── GET /api/workspace/:workspaceId/columns ─────────────────────────────────
// Returns ordered kanban columns for a workspace.
// Seeds defaults if none exist yet.

const DEFAULT_COLUMNS = [
  { name: 'Backlog',      status_key: 'backlog',      color: 'bg-gray-400',   position: 0, is_default: true  },
  { name: 'To Do',        status_key: 'not-started',  color: 'bg-blue-400',   position: 1, is_default: false },
  { name: 'In Progress',  status_key: 'in-progress',  color: 'bg-yellow-400', position: 2, is_default: false },
  { name: 'Done',         status_key: 'completed',    color: 'bg-green-400',  position: 3, is_default: true  },
];

const ALLOWED_ACTIVITY_EVENT_TYPES = new Set([
  'task_created',
  'task_completed',
  'task_assigned',
  'task_declined',
  'meeting_added',
  'meeting_updated',
  'meeting_debriefed',
  'member_joined',
  'project_member_added',
  'project_member_removed',
  'project_created',
  'note_created',
]);

interface WorkspaceActivityBody {
  workspaceId?: string;
  eventType?: string;
  entityId?: string;
  entityTitle?: string;
  projectId?: string | null;
  detail?: string;
}

workspaceRouter.get('/:workspaceId/columns', async (req: Request, res: Response) => {
  const { workspaceId } = req.params;

  // Pass 73 — Quinn Q-20260526-002. Was unauthenticated, leaked kanban layout
  // for any guessed workspace_id and silently seeded default rows via the
  // service-role client. Now requires a valid Clerk JWT + active membership.
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const supabase = getSupabase();

  if (!(await assertWorkspaceMember(supabase, auth.userId, workspaceId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  let { data: columns, error } = await supabase
    .from('kanban_columns')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('position', { ascending: true });

  if (error) {
    res.status(500).json({ error: 'Failed to load columns' });
    return;
  }

  // Seed defaults if empty
  if (!columns || columns.length === 0) {
    const rows = DEFAULT_COLUMNS.map((c) => ({ ...c, workspace_id: workspaceId }));
    const { data: seeded, error: seedErr } = await supabase
      .from('kanban_columns')
      .insert(rows)
      .select('*')
      .order('position', { ascending: true });

    if (seedErr) {
      res.status(500).json({ error: 'Failed to seed columns' });
      return;
    }
    columns = seeded;
  }

  res.json({ columns: columns ?? [] });
});

// ─── POST /api/workspace/:workspaceId/columns ─────────────────────────────────
// Add a new column. Owner-only (validated via userId in body).
// Body: { userId, name, color?, position? }

interface AddColumnBody {
  userId: string;
  name: string;
  color?: string;
  position?: number;
}

workspaceRouter.post('/:workspaceId/columns', async (req: Request, res: Response) => {
  const { workspaceId } = req.params;
  const { userId, name, color, position } = req.body as AddColumnBody;

  if (!name?.trim()) {
    res.status(400).json({ error: 'name is required' });
    return;
  }

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Verify owner
  const { data: ws } = await supabase
    .from('workspaces')
    .select('id, owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (!ws || (ws as { owner_id?: string }).owner_id !== auth.userId) {
    res.status(403).json({ error: 'Only the workspace owner can manage columns' });
    return;
  }

  // Get current max position if not provided
  let pos = position;
  if (pos === undefined) {
    const { data: last } = await supabase
      .from('kanban_columns')
      .select('position')
      .eq('workspace_id', workspaceId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle();
    pos = ((last as { position: number } | null)?.position ?? -1) + 1;
  }

  // Use a UUID-based status_key so it can never collide with existing columns,
  // regardless of what the user names the column.
  const statusKey = `col-${randomUUID()}`;

  const { data, error } = await supabase
    .from('kanban_columns')
    .insert({
      workspace_id: workspaceId,
      name: name.trim(),
      color: color ?? 'bg-gray-400',
      position: pos,
      status_key: statusKey,
      is_default: false,
    })
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: 'Failed to create column' });
    return;
  }

  res.json({ column: data });
});

// ─── PATCH /api/workspace/:workspaceId/columns/:columnId ─────────────────────
// Update name, color, or position. Owner-only.
// Body: { userId, name?, color?, position? }

interface UpdateColumnBody {
  userId: string;
  name?: string;
  color?: string;
  position?: number;
}

workspaceRouter.patch('/:workspaceId/columns/:columnId', async (req: Request, res: Response) => {
  const { workspaceId, columnId } = req.params;
  const { userId, name, color, position } = req.body as UpdateColumnBody;

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Verify owner
  const { data: ws } = await supabase
    .from('workspaces')
    .select('id, owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (!ws || (ws as { owner_id?: string }).owner_id !== auth.userId) {
    res.status(403).json({ error: 'Only the workspace owner can manage columns' });
    return;
  }

  const updates: Record<string, unknown> = {};
  if (name !== undefined) updates.name = name.trim();
  if (color !== undefined) updates.color = color;
  if (position !== undefined) updates.position = position;

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: 'No fields to update' });
    return;
  }

  const { data, error } = await supabase
    .from('kanban_columns')
    .update(updates)
    .eq('id', columnId)
    .eq('workspace_id', workspaceId)
    .select('*')
    .single();

  if (error) {
    res.status(500).json({ error: 'Failed to update column' });
    return;
  }

  res.json({ column: data });
});

// ─── DELETE /api/workspace/:workspaceId/columns/:columnId ────────────────────
// Delete a column. Owner-only. Blocked if it's the last remaining column
// or if it has tasks in it (to prevent data loss).
// Body: { userId }

workspaceRouter.delete('/:workspaceId/columns/:columnId', async (req: Request, res: Response) => {
  const { workspaceId, columnId } = req.params;
  const { userId } = req.body as { userId: string };

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Verify owner
  const { data: ws } = await supabase
    .from('workspaces')
    .select('id, owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (!ws || (ws as { owner_id?: string }).owner_id !== auth.userId) {
    res.status(403).json({ error: 'Only the workspace owner can manage columns' });
    return;
  }

  // Fetch the column
  const { data: col } = await supabase
    .from('kanban_columns')
    .select('id, status_key, is_default')
    .eq('id', columnId)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  const column = col as { id: string; status_key: string; is_default: boolean } | null;
  if (!column) {
    res.status(404).json({ error: 'Column not found' });
    return;
  }

  // Block deletion if it would leave zero columns
  const { count } = await supabase
    .from('kanban_columns')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId);

  if ((count ?? 0) <= 1) {
    res.status(400).json({ error: 'Cannot delete the last column' });
    return;
  }

  // Block if tasks exist in this column (prevent silent data loss)
  const { count: taskCount } = await supabase
    .from('tasks')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId)
    .eq('status', column.status_key as TaskStatus);

  if ((taskCount ?? 0) > 0) {
    res.status(400).json({
      error: `Move or reassign the ${taskCount} task(s) in this column before deleting it`,
    });
    return;
  }

  const { error } = await supabase
    .from('kanban_columns')
    .delete()
    .eq('id', columnId)
    .eq('workspace_id', workspaceId);

  if (error) {
    res.status(500).json({ error: 'Failed to delete column' });
    return;
  }

  res.json({ ok: true });
});

// ─── POST /api/workspace/:workspaceId/columns/reorder ────────────────────────
// Bulk-update positions. Owner-only.
// Body: { userId, order: string[] }  — array of column IDs in new order

workspaceRouter.post('/:workspaceId/columns/reorder', async (req: Request, res: Response) => {
  const { workspaceId } = req.params;
  const { userId, order } = req.body as { userId: string; order: string[] };

  if (!Array.isArray(order)) {
    res.status(400).json({ error: 'order[] is required' });
    return;
  }

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  // Verify owner
  const { data: ws } = await supabase
    .from('workspaces')
    .select('id, owner_id')
    .eq('id', workspaceId)
    .maybeSingle();

  if (!ws || (ws as { owner_id?: string }).owner_id !== auth.userId) {
    res.status(403).json({ error: 'Only the workspace owner can manage columns' });
    return;
  }

  // Update each column's position
  const updates = order.map((id, index) =>
    supabase
      .from('kanban_columns')
      .update({ position: index })
      .eq('id', id)
      .eq('workspace_id', workspaceId)
  );

  await Promise.all(updates);

  res.json({ ok: true });
});

workspaceRouter.post('/activity', async (req: Request, res: Response) => {
  try {
    const auth = await verifyClerkJwt(req);
    if (!auth) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const { workspaceId, eventType, entityId, entityTitle, projectId, detail } = req.body as WorkspaceActivityBody;
    if (!workspaceId || !eventType) {
      res.status(400).json({ error: 'workspaceId and eventType are required' });
      return;
    }

    if (!ALLOWED_ACTIVITY_EVENT_TYPES.has(eventType)) {
      res.status(400).json({ error: 'Unsupported eventType' });
      return;
    }

    const supabase = getSupabase();
    if (!(await assertWorkspaceMember(supabase, auth.userId, workspaceId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const actor = await resolveActorIdentity(supabase, auth.userId, workspaceId);
    await logActivity({
      workspaceId,
      actorUserId: auth.userId,
      actorName: actor.name,
      actorAvatar: actor.avatar,
      eventType,
      entityId,
      entityTitle,
      projectId: projectId ?? null,
      detail,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('[workspace/activity] error:', error);
    res.status(500).json({ error: 'Failed to log activity' });
  }
});

// ─── Shared helper: write activity event ─────────────────────────────────────
// Call this from any server route to log an event to workspace_activity.
// Uses the service-key supabase client so the service_role insert policy passes.

export interface ActivityLogEntry {
  workspaceId: string;
  actorUserId: string;
  actorName: string;
  actorAvatar?: string | null;
  eventType: string;
  entityId?: string;
  projectId?: string | null;
  entityTitle?: string;
  detail?: string;
}

export async function logActivity(entry: ActivityLogEntry): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from('workspace_activity').insert({
    workspace_id: entry.workspaceId,
    actor_user_id: entry.actorUserId,
    actor_name: entry.actorName,
    actor_avatar: entry.actorAvatar ?? null,
    event_type: entry.eventType,
    entity_id: entry.entityId ?? null,
    project_id: entry.projectId ?? null,
    entity_title: entry.entityTitle ?? null,
    detail: entry.detail ?? null,
  });
  if (error) {
    console.error('[logActivity] error:', error);
  }
}
