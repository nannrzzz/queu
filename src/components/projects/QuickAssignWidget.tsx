import { useEffect, useMemo, useState } from 'react';
import { Clock, Repeat } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { supabase } from '@/lib/supabase';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { toast } from 'sonner';
import { DbProject, formatMeetingWhen } from './projectUtils';

interface QuickAssignProps {
  projects: DbProject[];
  workspaceId: string;
  onRuleCreated: () => void;
}

interface ProjectOption extends DbProject {
  workspace_id: string;
}

const PERSISTENT_DISMISS_KEY = 'queu-quick-assign-dismissed';

function loadPersistentDismissed(): Set<string> {
  try {
    if (typeof window === 'undefined') return new Set();
    const raw = localStorage.getItem(PERSISTENT_DISMISS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(arr);
  } catch {
    return new Set();
  }
}

function savePersistentDismissed(set: Set<string>) {
  try {
    localStorage.setItem(PERSISTENT_DISMISS_KEY, JSON.stringify([...set]));
  } catch {
    // ignore storage failures
  }
}

export function QuickAssignWidget({ projects, workspaceId, onRuleCreated }: QuickAssignProps) {
  const { meetings, assignProject } = useMeetingStore();
  const { user } = useUserStore();
  const { workspaces, currentWorkspaceId } = useWorkspaceStore();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [persistentDismissed, setPersistentDismissed] = useState<Set<string>>(() => loadPersistentDismissed());
  const [showRuleDialog, setShowRuleDialog] = useState(false);
  const [ruleProjectId, setRuleProjectId] = useState('');
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(workspaceId || currentWorkspaceId || workspaces[0]?.id || '');
  const [selectedWorkspaceProjects, setSelectedWorkspaceProjects] = useState<ProjectOption[]>([]);

  const queue = meetings.filter((m) => !m.projectId && !m.isPast && !dismissed.includes(m.id) && !persistentDismissed.has(m.id));

  const activeProjects = useMemo(() => {
    if (!selectedWorkspaceId) return [];
    if (selectedWorkspaceId === workspaceId) {
      return projects.map((p) => ({ ...p, workspace_id: selectedWorkspaceId }));
    }
    return selectedWorkspaceProjects;
  }, [projects, selectedWorkspaceId, selectedWorkspaceProjects, workspaceId]);

  useEffect(() => {
    setSelectedWorkspaceId(workspaceId || currentWorkspaceId || workspaces[0]?.id || '');
  }, [currentWorkspaceId, workspaces, workspaceId]);

  useEffect(() => {
    const loadProjects = async () => {
      setRuleProjectId('');
      if (!selectedWorkspaceId || selectedWorkspaceId === workspaceId) {
        setSelectedWorkspaceProjects([]);
        return;
      }
      const { data, error } = await supabase
        .from('projects')
        .select('id, name, color, description, status, workspace_id')
        .eq('workspace_id', selectedWorkspaceId)
        .eq('status', 'active')
        .order('name');
      if (error) {
        console.error('[QuickAssignWidget] loadProjects:', error);
        setSelectedWorkspaceProjects([]);
        return;
      }
      setSelectedWorkspaceProjects((data ?? []) as ProjectOption[]);
    };
    void loadProjects();
  }, [selectedWorkspaceId, workspaceId]);

  if (queue.length === 0) return null;

  const current = queue[0];
  const stackPeek = queue.slice(1, 3);

  const handleAssign = async (projectId: string, projectWorkspaceId: string) => {
    await assignProject(current.id, projectId, user.id, projectWorkspaceId);
    toast.success('Meeting assigned');
  };

  const handleAssignWorkspace = async () => {
    if (!selectedWorkspaceId) return;
    await assignProject(current.id, null, user.id, selectedWorkspaceId);
    toast.success('Workspace assigned');
  };

  const handleSkipForNow = () => setDismissed((d) => [...d, current.id]);
  const handleDontAskAgain = () => {
    setPersistentDismissed((prev) => {
      const next = new Set(prev);
      next.add(current.id);
      savePersistentDismissed(next);
      return next;
    });
  };

  const handleCreateRule = async () => {
    if (!ruleProjectId || !selectedWorkspaceId) return;
    const project = activeProjects.find((p) => p.id === ruleProjectId);
    if (!project) return;
    const ruleScopeWorkspaceId = workspaceId || currentWorkspaceId || selectedWorkspaceId;
    if (!ruleScopeWorkspaceId) return;
    const { data, error } = await supabase
      .from('meeting_rules')
      .upsert({
        user_id: user.id,
        workspace_id: ruleScopeWorkspaceId,
        name_pattern: current.title,
        project_id: ruleProjectId,
        target_workspace_id: selectedWorkspaceId,
      }, { onConflict: 'user_id,workspace_id,name_pattern' })
      .select()
      .single();

    if (error || !data) {
      toast.error(error?.message ? `Rule save failed: ${error.message}` : 'Rule save failed (no row returned - possibly an RLS denial).');
      return;
    }

    await assignProject(current.id, ruleProjectId, user.id, selectedWorkspaceId);
    toast.success(`Rule created — "${current.title}" will auto-assign from now on`);
    setShowRuleDialog(false);
    setRuleProjectId('');
    onRuleCreated();
  };

  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Quick Assign</h2>
          <p className="text-sm text-muted-foreground">
            {queue.length} meeting{queue.length !== 1 ? 's' : ''} need a project or workspace
          </p>
        </div>
      </div>

      <div className="relative">
        {stackPeek.map((m, i) => (
          <div
            key={m.id}
            className="absolute inset-x-0 bg-card rounded-xl border border-border"
            style={{
              top: `${(i + 1) * 6}px`,
              left: `${(i + 1) * 4}px`,
              right: `${(i + 1) * 4}px`,
              zIndex: 10 - i,
              opacity: 0.6 - i * 0.15,
            }}
          />
        ))}

        <Card className="relative z-20 p-5 bg-card">
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="font-semibold text-foreground">{current.title}</p>
              <p className="text-sm text-muted-foreground flex items-center gap-1 mt-1">
                <Clock className="w-3.5 h-3.5" />
                {formatMeetingWhen(current.date, current.time)}
              </p>
            </div>
            {current.attendees.length > 0 && (
              <div className="flex -space-x-2 flex-shrink-0">
                {current.attendees.slice(0, 4).map((a) => (
                  <Avatar key={a.id} className="w-7 h-7 border-2 border-card">
                    <AvatarImage src={a.avatar} alt={a.name} />
                    <AvatarFallback className="text-xs">{a.name?.[0] ?? '?'}</AvatarFallback>
                  </Avatar>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="grid gap-2 md:grid-cols-[1.2fr_1fr_auto] md:items-end">
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Workspace</label>
                <Select value={selectedWorkspaceId} onValueChange={setSelectedWorkspaceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pick a workspace" />
                  </SelectTrigger>
                  <SelectContent>
                    {workspaces.map((ws) => (
                      <SelectItem key={ws.id} value={ws.id}>
                        <div className="flex items-center gap-2">
                          <div className={`w-2.5 h-2.5 ${ws.color} rounded-full`} />
                          {ws.name}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Project</label>
                <Select value={ruleProjectId} onValueChange={setRuleProjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder={activeProjects.length ? 'Pick a project' : 'Choose workspace first'} />
                  </SelectTrigger>
                  <SelectContent>
                    {activeProjects.length === 0 ? (
                      <SelectItem value="_empty" disabled>No projects yet</SelectItem>
                    ) : (
                      activeProjects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          <div className="flex items-center gap-2">
                            <div className={`w-2.5 h-2.5 ${p.color} rounded-full`} />
                            {p.name}
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-2 md:justify-end">
                <Button variant="outline" onClick={() => void handleAssignWorkspace()} disabled={!selectedWorkspaceId}>
                  Set workspace
                </Button>
                <Button onClick={() => void handleAssign(ruleProjectId, activeProjects.find((p) => p.id === ruleProjectId)?.workspace_id ?? selectedWorkspaceId)} disabled={!ruleProjectId}>
                  Assign project
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  setShowRuleDialog(true);
                  if (!ruleProjectId || !activeProjects.some((p) => p.id === ruleProjectId)) {
                    setRuleProjectId(activeProjects[0]?.id ?? '');
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm text-purple-400 hover:bg-purple-400/10 border-2 border-transparent hover:border-purple-400/30 transition-colors"
                title="Create an auto-assign rule for this meeting title"
              >
                <Repeat className="w-3.5 h-3.5" />
                Create Rule
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-full text-sm text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted transition-colors"
                onClick={handleSkipForNow}
              >
                Skip for now
              </button>
              <button
                type="button"
                className="px-3 py-1.5 rounded-full text-sm text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted transition-colors"
                onClick={handleDontAskAgain}
              >
                Don't ask again
              </button>
            </div>
          </div>
        </Card>
      </div>

      <Dialog open={showRuleDialog} onOpenChange={setShowRuleDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Repeat className="w-4 h-4 text-purple-500" />
              Create Auto-Assign Rule
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="p-3 bg-muted/30 rounded-lg">
              <p className="text-xs text-muted-foreground mb-1">Meetings with this exact title</p>
              <p className="font-medium text-foreground">"{current.title}"</p>
            </div>
            <p className="text-sm text-muted-foreground">will be automatically assigned to:</p>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Target workspace</label>
              <Select value={selectedWorkspaceId} onValueChange={setSelectedWorkspaceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a workspace" />
                </SelectTrigger>
                <SelectContent>
                  {workspaces.map((ws) => (
                    <SelectItem key={ws.id} value={ws.id}>
                      <div className="flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 ${ws.color} rounded-full`} />
                        {ws.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              {activeProjects.map((p) => (
                <label
                  key={p.id}
                  className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                    ruleProjectId === p.id ? 'border-primary bg-primary/5' : 'border-border hover:border-border/70'
                  }`}
                >
                  <input
                    type="radio"
                    name="rule-project"
                    value={p.id}
                    checked={ruleProjectId === p.id}
                    onChange={() => setRuleProjectId(p.id)}
                    className="sr-only"
                  />
                  <div className={`w-4 h-4 ${p.color} rounded-full flex-shrink-0`} />
                  <span className="font-medium text-foreground">{p.name}</span>
                  {ruleProjectId === p.id && <span className="ml-auto text-primary text-xs font-medium">Selected</span>}
                </label>
              ))}
              {activeProjects.length === 0 && (
                <p className="text-xs text-muted-foreground">No projects yet — pick a workspace first.</p>
              )}
            </div>
            <p className="text-xs text-muted-foreground/60">
              This rule applies to your account only. It will run automatically every time you sync your calendar.
            </p>
            <div className="flex gap-2 pt-1">
              <Button onClick={() => void handleCreateRule()} disabled={!ruleProjectId} className="flex-1">
                <Repeat className="w-4 h-4 mr-2" />
                Create Rule & Assign
              </Button>
              <Button variant="outline" onClick={() => setShowRuleDialog(false)}>Cancel</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
