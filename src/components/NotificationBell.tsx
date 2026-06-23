import { useState, useEffect, useRef } from 'react';
import { Bell, Check } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { supabase } from '@/lib/supabase';
import { useGetFreshClerkToken } from '@/lib/getFreshClerkToken';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { toast } from 'sonner';

interface WorkspaceInviteMetadata {
  inviteToken?: string;
  workspaceId?: string;
  workspaceName?: string;
  inviterName?: string;
  workspaceColor?: string;
}

interface MeetingAssignmentMetadata {
  meetingId?: string;
  meetingTitle?: string;
  activityId?: string;
  type?: 'question' | 'note' | 'file' | 'action_item';
  excerpt?: string;
}

interface Notification {
  id: string;
  actor_name: string;
  actor_avatar: string | null;
  type: string;
  meeting_title?: string | null;
  meeting_id?: string | null;
  content: string;
  is_read: boolean;
  created_at: string;
  metadata?: (WorkspaceInviteMetadata & MeetingAssignmentMetadata) | null;
}

function typeLabel(type: string): string {
  switch (type) {
    case 'prep_question': return 'added a question to';
    case 'prep_note': return 'added a note to';
    case 'prep_file': return 'uploaded a file to';
    case 'meeting_assignment': return 'assigned you in';
    case 'workspace_invite': return 'invited you to';
    case 'project_added': return 'added you to project';
    default: return 'updated';
  }
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

interface NotificationBellProps {
  onMeetingSelect: (meetingId: string) => void;
}

export function NotificationBell({ onMeetingSelect }: NotificationBellProps) {
  const { user } = useUserStore();
  const { loadFromSupabase: loadWorkspacesFromSupabase, setCurrentWorkspace } = useWorkspaceStore();
  const getFreshToken = useGetFreshClerkToken();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const load = async () => {
    if (!user.id) return;
    // Inbox behavior: only show unread/actionable notifications. Reading one
    // (or "Mark all read") removes it from the bell. Rows stay in the DB for
    // the future per-project activity log. Pending workspace invites are only
    // flagged is_read after accept/decline, so they correctly persist here.
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_read', false)
      .order('created_at', { ascending: false })
      .limit(20);
    setNotifications((data ?? []) as Notification[]);
  };

  useEffect(() => {
    void load();
    // Real-time subscription for new notifications
    const channel = supabase
      .channel(`notifications-${user.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, () => void load())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  // Close on outside click — mark all read when panel closes
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen((wasOpen) => {
          if (wasOpen) void markAllRead();
          return false;
        });
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications]);

  const markAllRead = async () => {
    const unreadIds = notifications
      .filter((n) => !n.is_read && n.type !== 'workspace_invite')
      .map((n) => n.id);
    if (!unreadIds.length) return;
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
    // Inbox behavior: drop read items from the bell immediately (pending
    // workspace invites are excluded above, so they stay visible).
    setNotifications((prev) => prev.filter((n) => !unreadIds.includes(n.id)));
  };

  const markOneRead = async (notificationId: string) => {
    const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', notificationId);
    if (error) {
      console.error('[NotificationBell] mark read error:', error);
      return;
    }
    // Inbox behavior: reading a notification removes it from the bell.
    setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
  };

  const handleNotificationClick = async (n: Notification) => {
    if (n.type === 'workspace_invite') {
      return;
    }

    if (!n.is_read) {
      await markOneRead(n.id);
    }
    setOpen(false);
    const meetingId = n.type === 'meeting_assignment' ? n.metadata?.meetingId : n.meeting_id;
    if (meetingId) onMeetingSelect(meetingId);
  };

  const handleInviteAction = async (n: Notification, action: 'accept' | 'decline') => {
    const token = n.metadata?.inviteToken;
    if (!token) {
      toast.error('Missing invite token');
      return;
    }

    const clerkToken = (await getFreshToken()) ?? '';
    const authHeaders = new Headers({ 'Content-Type': 'application/json' });
    if (clerkToken) {
      authHeaders.set('Authorization', `Bearer ${clerkToken}`);
    }

    if (action === 'accept') {
      const res = await fetch('/api/workspace/accept-invite', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          token,
          name: user.name || user.email.split('@')[0],
        }),
      });
      const data = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) {
        toast.error(data.error ?? 'Failed to accept invite');
        console.error('[NotificationBell] accept invite error:', data.error ?? res.statusText);
        return;
      }

      await markOneRead(n.id);
      if (n.metadata?.workspaceId) {
        await loadWorkspacesFromSupabase(user.id);
        setCurrentWorkspace(n.metadata.workspaceId);
      }
      return;
    }

    const res = await fetch('/api/workspace/decline-invite', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ token }),
    });
    const data = await res.json().catch(() => ({} as { error?: string }));
    if (!res.ok) {
      toast.error(data.error ?? 'Failed to decline invite');
      console.error('[NotificationBell] decline invite error:', data.error ?? res.statusText);
      return;
    }

    await markOneRead(n.id);
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="relative w-9 h-9 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
        title="Notifications"
      >
        <Bell className="w-4 h-4 text-muted-foreground" />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-sm font-semibold text-foreground">Notifications</span>
            {unreadCount > 0 && (
              <button
                onClick={() => void markAllRead()}
                className="text-xs text-primary hover:text-primary/80"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell className="w-6 h-6 text-muted-foreground/30 mx-auto mb-2" />
                <p className="text-xs text-muted-foreground/60">You're all caught up</p>
              </div>
            ) : (
              notifications.map((n) => (
                n.type === 'workspace_invite' ? (
                  <div
                    key={n.id}
                    onClick={() => void handleNotificationClick(n)}
                    className={`w-full flex gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors border-b border-border/50 last:border-0 ${
                      !n.is_read ? 'bg-primary/5' : ''
                    }`}
                  >
                    <Avatar className="w-8 h-8 flex-shrink-0 mt-0.5">
                      <AvatarImage src={n.actor_avatar ?? undefined} />
                      <AvatarFallback className="text-xs">{n.actor_name?.[0] ?? '?'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-xs text-foreground leading-snug">
                        <span className="font-semibold">{n.actor_name}</span>
                        {' '}invited you to{' '}
                        <span className="font-medium">{n.metadata?.workspaceName ?? n.meeting_title ?? 'a workspace'}</span>
                      </p>
                      <p className="text-xs text-muted-foreground/70 truncate">{n.content}</p>
                      {n.is_read ? (
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Check className="w-3.5 h-3.5" />
                          <span>You've responded to this invite</span>
                          <p className="text-[10px] text-muted-foreground/40 ml-auto">{relativeTime(n.created_at)}</p>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            className="h-7 px-3 text-xs"
                            onClick={(e) => { e.stopPropagation(); void handleInviteAction(n, 'accept'); }}
                          >
                            Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-3 text-xs"
                            onClick={(e) => { e.stopPropagation(); void handleInviteAction(n, 'decline'); }}
                          >
                            Decline
                          </Button>
                          <p className="text-[10px] text-muted-foreground/40 ml-auto">{relativeTime(n.created_at)}</p>
                        </div>
                      )}
                    </div>
                    {!n.is_read && (
                      <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-1.5" />
                    )}
                  </div>
                ) : (
                  <button
                    key={n.id}
                    onClick={() => void handleNotificationClick(n)}
                    className={`w-full flex gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors border-b border-border/50 last:border-0 ${
                      !n.is_read ? 'bg-primary/5' : ''
                    }`}
                  >
                    <Avatar className="w-8 h-8 flex-shrink-0 mt-0.5">
                      <AvatarImage src={n.actor_avatar ?? undefined} />
                      <AvatarFallback className="text-xs">{n.actor_name?.[0] ?? '?'}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-foreground leading-snug">
                        <span className="font-semibold">{n.actor_name}</span>
                        {' '}{typeLabel(n.type)}{' '}
                        <span className="font-medium">{n.type === 'meeting_assignment' ? n.metadata?.meetingTitle ?? n.meeting_title ?? '' : n.meeting_title ?? ''}</span>
                      </p>
                      <p className="text-xs text-muted-foreground/70 mt-0.5 truncate">
                        {n.type === 'meeting_assignment' ? n.metadata?.excerpt ?? n.content : n.content}
                      </p>
                      <p className="text-[10px] text-muted-foreground/40 mt-0.5">{relativeTime(n.created_at)}</p>
                    </div>
                    {!n.is_read && (
                      <div className="w-2 h-2 rounded-full bg-primary flex-shrink-0 mt-1.5" />
                    )}
                  </button>
                )
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
