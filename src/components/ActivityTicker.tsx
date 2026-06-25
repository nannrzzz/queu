import { useState, useEffect, useRef } from 'react';
import { Activity, X, Clock, ChevronDown } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUserStore } from '@/store/useUserStore';

const TICKER_HIDDEN_KEY = 'queu_ticker_hidden';

export interface ActivityEvent {
  id: string;
  workspace_id: string;
  actor_user_id: string;
  actor_name: string;
  actor_avatar: string | null;
  event_type: string;
  entity_id: string | null;
  project_id: string | null;
  entity_title: string | null;
  detail: string | null;
  created_at: string;
}

export function eventLabel(e: ActivityEvent): string {
  const viaKey = e.detail ? ` via MCP key "${e.detail}"` : ' via MCP';
  switch (e.event_type) {
    case 'task_completed': return `completed "${e.entity_title}"`;
    case 'task_created':   return `added a task "${e.entity_title}"`;
    case 'task_assigned':  return `assigned "${e.entity_title}"`;
    case 'task_declined':  return `declined "${e.entity_title}"`;
    case 'meeting_added':  return `added meeting "${e.entity_title}"`;
    case 'meeting_updated':return `updated meeting "${e.entity_title}"`;
    case 'meeting_debriefed': return `debriefed "${e.entity_title}"`;
    case 'member_joined':  return `joined the workspace`;
    case 'project_member_added':   return `added ${e.entity_title} to a project`;
    case 'project_member_removed': return `removed ${e.entity_title} from a project`;
    case 'project_created':return `created project "${e.entity_title}"`;
    case 'note_created':   return `added a note "${e.entity_title}"`;
    case 'mcp_task_created':     return `added task "${e.entity_title}"${viaKey}`;
    case 'mcp_tasks_created':    return `added ${e.entity_title}${viaKey}`;
    case 'mcp_task_updated':     return `updated task "${e.entity_title}"${viaKey}`;
    case 'mcp_task_completed':   return `completed task "${e.entity_title}"${viaKey}`;
    case 'mcp_task_backlogged':  return `moved "${e.entity_title}" to backlog${viaKey}`;
    case 'mcp_task_started':     return `started "${e.entity_title}"${viaKey}`;
    case 'mcp_task_reopened':    return `reopened "${e.entity_title}"${viaKey}`;
    case 'mcp_meeting_created':  return `scheduled meeting "${e.entity_title}"${viaKey}`;
    case 'mcp_project_created':  return `created project "${e.entity_title}"${viaKey}`;
    case 'mcp_category_created': return `created category "${e.entity_title}"${viaKey}`;
    case 'mcp_template_created': return `created template "${e.entity_title}"${viaKey}`;
    case 'mcp_brain_dump':       return `processed a brain dump${viaKey}`;
    case 'mcp_workspace_updated':return `updated workspace settings${viaKey}`;
    default:               return e.detail ?? 'did something';
  }
}

export function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// ─── Log drawer ───────────────────────────────────────────────────────────────

interface ActivityLogDrawerProps {
  events: ActivityEvent[];
  onClose: () => void;
}

function ActivityLogDrawer({ events, onClose }: ActivityLogDrawerProps) {
  return (
    <div className="absolute top-full right-0 mt-2 w-80 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground">Activity</span>
        </div>
        <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="max-h-80 overflow-y-auto">
        {events.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-sm text-muted-foreground/60">No activity yet</p>
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {events.map((e) => (
              <div key={e.id} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/20 transition-colors">
                <Avatar className="w-7 h-7 flex-shrink-0 mt-0.5">
                  <AvatarImage src={e.actor_avatar ?? undefined} />
                  <AvatarFallback className="text-xs">{e.actor_name?.[0] ?? '?'}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-foreground leading-snug">
                    <span className="font-medium">{e.actor_name}</span>{' '}
                    <span className="text-muted-foreground">{eventLabel(e)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground/50 flex items-center gap-1 mt-0.5">
                    <Clock className="w-2.5 h-2.5" />
                    {timeAgo(e.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main ticker ──────────────────────────────────────────────────────────────

export function ActivityTicker() {
  const { user } = useUserStore();
  const wsId = useWorkspaceStore((s) => s.currentWorkspaceId);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [tickerIndex, setTickerIndex] = useState(0);
  const [showLog, setShowLog] = useState(false);
  const [hidden, setHidden] = useState(
    () => localStorage.getItem(TICKER_HIDDEN_KEY) === 'true'
  );
  const containerRef = useRef<HTMLDivElement>(null);

  // Load recent activity for current workspace
  useEffect(() => {
    if (!wsId || hidden) return;

    const load = async () => {
      const { data } = await supabase
        .from('workspace_activity')
        .select('*')
        .eq('workspace_id', wsId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (data) setEvents(data as ActivityEvent[]);
    };

    void load();

    // Realtime subscription — new events push to top
    const channel = supabase
      .channel(`activity:${wsId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'workspace_activity', filter: `workspace_id=eq.${wsId}` },
        (payload) => {
          setEvents((prev) => [payload.new as ActivityEvent, ...prev].slice(0, 30));
          setTickerIndex(0); // jump to newest on new event
        }
      )
      .subscribe();

    return () => { void supabase.removeChannel(channel); };
  }, [wsId, hidden]);

  // Rotate ticker every 5 seconds
  useEffect(() => {
    if (events.length <= 1) return;
    const id = setInterval(() => {
      setTickerIndex((i) => (i + 1) % Math.min(events.length, 10));
    }, 5000);
    return () => clearInterval(id);
  }, [events.length]);

  // Close log on outside click
  useEffect(() => {
    if (!showLog) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowLog(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showLog]);

  const handleHide = () => {
    setHidden(true);
    setShowLog(false);
    localStorage.setItem(TICKER_HIDDEN_KEY, 'true');
  };

  // Don't show if hidden or no events, or only 1 member (no point showing solo activity)
  if (hidden || events.length === 0) return null;

  const current = events[tickerIndex];

  return (
    <div ref={containerRef} className="relative hidden md:flex items-center">
      <button
        onClick={() => setShowLog((s) => !s)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-muted border border-border hover:border-primary/30 hover:bg-muted/80 transition-all max-w-xs group"
        title="Activity log"
      >
        {/* Actor avatar */}
        <Avatar className="w-4 h-4 flex-shrink-0">
          <AvatarImage src={current.actor_avatar ?? undefined} />
          <AvatarFallback className="text-[8px]">{current.actor_name?.[0] ?? '?'}</AvatarFallback>
        </Avatar>

        {/* Ticker text */}
        <span className="text-xs text-muted-foreground truncate max-w-[160px]">
          <span className="font-medium text-foreground">{current.actor_name}</span>{' '}
          {eventLabel(current)}
        </span>

        {/* Time */}
        <span className="text-xs text-muted-foreground/50 flex-shrink-0 hidden lg:block">
          {timeAgo(current.created_at)}
        </span>

        <ChevronDown className="w-3 h-3 text-muted-foreground/50 flex-shrink-0 group-hover:text-muted-foreground transition-colors" />
      </button>

      {/* Hide button */}
      <button
        onClick={handleHide}
        title="Hide activity ticker"
        className="ml-1 text-muted-foreground/30 hover:text-muted-foreground/70 transition-colors"
      >
        <X className="w-3 h-3" />
      </button>

      {/* Log drawer */}
      {showLog && (
        <ActivityLogDrawer events={events} onClose={() => setShowLog(false)} />
      )}
    </div>
  );
}

/**
 * Helper: write an activity event from server routes.
 * Import and call this from any route that should surface in the ticker.
 *
 * Usage (server-side, service key):
 *   await logActivity(supabase, {
 *     workspaceId, actorUserId, actorName, actorAvatar,
 *     eventType: 'task_completed', entityId: task.id, entityTitle: task.title,
 *   });
 */
export interface ActivityLogEntry {
  workspaceId: string;
  actorUserId: string;
  actorName: string;
  actorAvatar?: string | null;
  eventType: string;
  entityId?: string;
  entityTitle?: string;
  detail?: string;
}
