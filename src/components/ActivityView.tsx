import { useEffect, useState } from 'react';
import { Activity as ActivityIcon, X } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useUIStore } from '@/store/useUIStore';
import { type ActivityEvent, eventLabel, timeAgo } from './ActivityTicker';

function matchesProjectFilter(row: ActivityEvent, selectedProjectId: string | null): boolean {
  if (!selectedProjectId) return true;
  if (selectedProjectId === 'unassigned') return row.project_id == null;
  return row.project_id === selectedProjectId;
}

export function ActivityView() {
  const wsId = useWorkspaceStore((s) => s.currentWorkspaceId);
  const selectedProjectId = useUIStore((s) => s.selectedProjectId);
  const clearProjectFilter = useUIStore((s) => s.clearProjectFilter);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [projectName, setProjectName] = useState<string | null>(null);

  // Resolve the filtered project's name for the indicator bar.
  useEffect(() => {
    if (!selectedProjectId || selectedProjectId === 'unassigned') {
      setProjectName(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const { data } = await supabase
        .from('projects')
        .select('name')
        .eq('id', selectedProjectId)
        .maybeSingle();
      if (!cancelled) setProjectName((data as { name?: string } | null)?.name ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedProjectId]);

  useEffect(() => {
    if (!wsId) return;
    let cancelled = false;
    setLoaded(false);

    const load = async () => {
      let query = supabase.from('workspace_activity').select('*').eq('workspace_id', wsId);
      if (selectedProjectId === 'unassigned') {
        query = query.is('project_id', null);
      } else if (selectedProjectId) {
        query = query.eq('project_id', selectedProjectId);
      }
      const { data } = await query.order('created_at', { ascending: false }).limit(50);
      if (!cancelled) {
        setEvents((data ?? []) as ActivityEvent[]);
        setLoaded(true);
      }
    };
    void load();

    const channel = supabase
      .channel(`activity-page:${wsId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'workspace_activity', filter: `workspace_id=eq.${wsId}` },
        (payload) => {
          const row = payload.new as ActivityEvent;
          if (!matchesProjectFilter(row, selectedProjectId)) return;
          setEvents((prev) => [row, ...prev].slice(0, 50));
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [wsId, selectedProjectId]);

  const filterLabel =
    selectedProjectId === 'unassigned'
      ? 'Unassigned'
      : selectedProjectId
        ? projectName ?? 'Selected project'
        : null;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
          <ActivityIcon className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Activity</h1>
          <p className="text-sm text-muted-foreground">Recent activity across this workspace</p>
        </div>
      </div>

      {filterLabel && (
        <div className="flex items-center justify-between gap-2 mb-4 rounded-lg border border-border/60 bg-muted/40 px-3 py-2">
          <p className="text-sm text-muted-foreground">
            Filtered to <span className="font-medium text-foreground">{filterLabel}</span>
          </p>
          <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => clearProjectFilter()}>
            <X className="w-3.5 h-3.5" /> Clear
          </Button>
        </div>
      )}

      {loaded && events.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm text-muted-foreground/70">
            {filterLabel
              ? 'No activity for this project yet.'
              : "No activity yet. As your team creates tasks, completes work, and adds meetings, it'll show up here."}
          </p>
        </Card>
      ) : (
        <Card className="divide-y divide-border/50">
          {events.map((e) => (
            <div key={e.id} className="flex items-start gap-3 px-4 py-3">
              <Avatar className="w-8 h-8 flex-shrink-0 mt-0.5">
                <AvatarImage src={e.actor_avatar ?? undefined} />
                <AvatarFallback className="text-xs">{e.actor_name?.[0] ?? '?'}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-foreground leading-snug">
                  <span className="font-medium">{e.actor_name}</span>{' '}
                  <span className="text-muted-foreground">{eventLabel(e)}</span>
                </p>
                <p className="text-xs text-muted-foreground/50 mt-0.5">{timeAgo(e.created_at)}</p>
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
