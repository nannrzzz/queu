import { Router, type Request, type Response } from 'express';
import { requireMember, getSupabase, resolveActorIdentity } from '../lib/auth.ts';
import type { Json } from '../../src/lib/database';

export const notificationsRouter = Router();

type NotificationInput = {
  user_id: string;
  type: string;
  meeting_id?: string | null;
  meeting_title?: string | null;
  content?: string | null;
  is_read?: boolean;
  metadata?: Json | null;
};

// POST /api/notifications
// Body: { workspaceId: string, notifications: NotificationInput[] }
// requireMember() verifies caller is active member/owner of workspaceId,
// stashes req.authUserId + req.workspaceId, returns 401/400/403.
// actor_name/actor_avatar are DERIVED server-side (never trusted from client).
notificationsRouter.post('/', requireMember(), async (req: Request, res: Response) => {
  const userId = (req as Request & { authUserId?: string }).authUserId!;
  const workspaceId = (req as Request & { workspaceId?: string }).workspaceId!;
  const items = (req.body as { notifications?: unknown }).notifications;
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: 'notifications[] required' });
    return;
  }
  if (items.length > 50) {
    res.status(400).json({ error: 'too many notifications (max 50)' });
    return;
  }
  const supabase = getSupabase();
  const actor = await resolveActorIdentity(supabase, userId, workspaceId);
  const rows = (items as NotificationInput[]).map((n) => ({
    user_id: String(n.user_id ?? ''),
    actor_name: actor.name,
    actor_avatar: actor.avatar,
    type: String(n.type ?? ''),
    meeting_id: n.meeting_id ?? null,
    meeting_title: n.meeting_title ?? null,
    content: String(n.content ?? ''),
    is_read: n.is_read === true,
    metadata: n.metadata ?? null,
  }));
  if (rows.some((r) => !r.user_id || !r.type)) {
    res.status(400).json({ error: 'each notification needs user_id and type' });
    return;
  }
  const { error } = await (supabase as any).from('notifications').insert(rows);
  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }
  res.json({ inserted: rows.length });
});
