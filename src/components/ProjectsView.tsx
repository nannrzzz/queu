import { useState, useEffect } from 'react';
import {
  ChevronDown, ChevronRight, FolderOpen, Plus, Calendar,
  CheckSquare, Clock, ChevronRight as NavArrow, Repeat, Trash2, LayoutGrid, LayoutList,
} from 'lucide-react';
import { ProjectMembersPanel } from './ProjectMembersPanel';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { Checkbox } from './ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { supabase } from '@/lib/supabase';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceVisibility } from '@/hooks/useWorkspaceVisibility';
import { toast } from 'sonner';
import { ConfirmDialog } from './ui/confirm-dialog';
import { EmptyState } from './ui/EmptyState';
import { KanbanBoard } from './KanbanBoard';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { isoToDisplayLabel } from '@/lib/horizons';

interface DbProject {
  id: string;
  name: string;
  color: string;
  description: string | null;
  status: 'active' | 'completed' | 'on-hold';
}

interface MeetingRule {
  id: string;
  name_pattern: string;
  project_id: string;
  project_name?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function relativeDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 14) return '1 week ago';
  const weeks = Math.floor(diffDays / 7);
  return `${weeks} weeks ago`;
}

// ─── Project panel ────────────────────────────────────────────────────────────

interface ProjectsPanelProps {
  project: DbProject;
  onMeetingSelect: (id: string) => void;
  defaultOpen?: boolean;
  workspaceId: string;
  isOwner: boolean;
}

function ProjectPanel({ project, onMeetingSelect, defaultOpen = false, workspaceId, isOwner }: ProjectsPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [taskView, setTaskView] = useState<'list' | 'kanban'>('list');
  const { meetings } = useMeetingStore();
  const { tasks, addTask, toggleTaskStatus, updateTask } = useTaskStore();
  const { user } = useUserStore();

  const projectMeetings = meetings.filter((m) => m.projectId === project.id);
  const upcoming = projectMeetings.filter((m) => !m.isPast);
  const past = projectMeetings.filter((m) => m.isPast);
  const projectTasks = tasks.filter(
    (t) =>
      t.projectId === project.id ||
      (!t.projectId && t.project === project.name) ||   // legacy text match for tasks without projectId
      (t.meetingId !== undefined && projectMeetings.some((m) => m.id === t.meetingId))
  );
  const completedCount = projectTasks.filter((t) => t.status === 'completed').length;

  // Health indicators
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const completedThisWeek = projectTasks.filter(
    (t) => t.status === 'completed' && t.updatedAt && t.updatedAt >= sevenDaysAgo
  ).length;
  const openBlockers = projectTasks.filter(
    (t) => t.priority === 'high' && t.status !== 'completed'
  ).length;
  const lastPastMeeting = past
    .filter((m) => m.rawStart)
    .sort((a, b) => (b.rawStart ?? '').localeCompare(a.rawStart ?? ''))[0];

  return (
    <Card className="overflow-hidden">
      <button
        className="w-full flex items-center gap-4 p-5 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen((o) => !o)}
      >
        <div className={`w-10 h-10 ${project.color} rounded-lg flex items-center justify-center flex-shrink-0`}>
          <FolderOpen className="w-5 h-5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-foreground">{project.name}</span>
            <Badge
              variant="secondary"
              className={
                project.status === 'active' ? 'bg-green-500/15 text-green-400' :
                project.status === 'on-hold' ? 'bg-yellow-500/15 text-yellow-400' :
                'bg-muted text-muted-foreground'
              }
            >
              {project.status.replace('-', ' ')}
            </Badge>
          </div>
          {project.description && (
            <p className="text-sm text-muted-foreground mt-0.5 truncate">{project.description}</p>
          )}
          <div className="flex items-center gap-3 mt-1 text-xs flex-wrap">
            <span className="flex items-center gap-1 text-muted-foreground/60">
              <Calendar className="w-3 h-3" />
              {projectMeetings.length} meeting{projectMeetings.length !== 1 ? 's' : ''}
            </span>
            <span className="flex items-center gap-2 text-muted-foreground/60">
              <CheckSquare className="w-3 h-3" />
              {completedCount}/{projectTasks.length} tasks
              {projectTasks.length > 0 && (
                <span className="inline-flex w-16 h-1.5 rounded-full bg-muted overflow-hidden">
                  <span
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${Math.round((completedCount / projectTasks.length) * 100)}%` }}
                  />
                </span>
              )}
            </span>
            {completedThisWeek > 0 && (
              <span className="text-green-500 font-medium">✓ {completedThisWeek} this week</span>
            )}
            {lastPastMeeting?.rawStart && (
              <span className="text-muted-foreground/60">
                Last met: {relativeDate(lastPastMeeting.rawStart)}
              </span>
            )}
            {openBlockers > 0 && (
              <span className="text-amber-500 font-medium">⚠ {openBlockers} blocker{openBlockers !== 1 ? 's' : ''}</span>
            )}
          </div>
        </div>
        {open
          ? <ChevronDown className="w-5 h-5 text-muted-foreground/60 flex-shrink-0" />
          : <ChevronRight className="w-5 h-5 text-muted-foreground/60 flex-shrink-0" />}
      </button>

      {open && (
        <div className="border-t border-border/50 p-5 bg-muted/20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Meetings */}
            <div>
              <h3 className="text-sm font-semibold text-foreground/80 mb-3 flex items-center gap-2">
                <Calendar className="w-4 h-4" />Upcoming Meetings
              </h3>
              {upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground/60 italic">No upcoming meetings</p>
              ) : (
                <div className="space-y-2">
                  {upcoming.map((m) => (
                    <Card
                      key={m.id}
                      className="p-3 bg-card cursor-pointer hover:shadow-sm transition-shadow"
                      onClick={() => onMeetingSelect(m.id)}
                    >
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-foreground truncate">{m.title}</p>
                          <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3" />{m.date} • {m.time}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 ml-2">
                          <div className="flex -space-x-1">
                            {m.attendees.slice(0, 3).map((a) => (
                              <Avatar key={a.id} className="w-5 h-5 border border-card">
                                <AvatarImage src={a.avatar} alt={a.name} />
                                <AvatarFallback className="text-[9px]">{a.name?.[0] ?? '?'}</AvatarFallback>
                              </Avatar>
                            ))}
                          </div>
                          <NavArrow className="w-4 h-4 text-muted-foreground/60" />
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
              {past.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-muted-foreground/60 uppercase tracking-wide mb-2">Past</p>
                  <div className="space-y-2">
                    {past.slice(0, 3).map((m) => (
                      <Card
                        key={m.id}
                        className="p-3 bg-card cursor-pointer hover:shadow-sm opacity-70 hover:opacity-100 transition-all"
                        onClick={() => onMeetingSelect(m.id)}
                      >
                        <p className="font-medium text-sm text-foreground/80 truncate">{m.title}</p>
                        <p className="text-xs text-muted-foreground/60">{m.date} • {m.time}</p>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Tasks */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-foreground/80 flex items-center gap-2">
                  <CheckSquare className="w-4 h-4" />Tasks
                </h3>
                <div className="flex items-center gap-0.5 bg-muted p-0.5 rounded">
                  <button
                    onClick={() => setTaskView('list')}
                    className={`p-1 rounded text-xs ${taskView === 'list' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground/60 hover:text-muted-foreground'}`}
                    title="List"
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setTaskView('kanban')}
                    className={`p-1 rounded text-xs ${taskView === 'kanban' ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground/60 hover:text-muted-foreground'}`}
                    title="Kanban"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {projectTasks.length === 0 ? (
                <EmptyState
                  icon={CheckSquare}
                  title="No tasks yet"
                  description="Add a task to start tracking the work tied to this project."
                  className="py-8"
                />
              ) : taskView === 'kanban' ? (
                <div className="-mx-5 overflow-x-auto px-5">
                  <div className="min-w-max">
                    <KanbanBoard
                      tasks={projectTasks}
                      onStatusChange={(id, status) => void updateTask(id, { status }, user.id)}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {completedThisWeek > 0 && (
                    <p className="text-xs text-green-500 font-medium flex items-center gap-1 pb-0.5">
                      ✓ {completedThisWeek} completed this week
                    </p>
                  )}
                  {projectTasks.slice(0, 6).map((task) => (
                    <div
                      key={task.id}
                      className={`flex items-start gap-3 p-3 bg-card rounded-lg border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)}`}
                    >
                      <Checkbox
                        checked={task.status === 'completed'}
                        onCheckedChange={() => void toggleTaskStatus(task.id, user.id)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <p className={`text-sm font-medium truncate ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}>
                          {task.title}
                        </p>
                        <div className="flex items-center gap-2 mt-0.5 text-xs text-muted-foreground/60">
                          {task.assignee && <span>{task.assignee.name}</span>}
                          {task.dueDate && (
                            <span className="flex items-center gap-0.5">
                              <Clock className="w-3 h-3" />{isoToDisplayLabel(task.dueDate)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {projectTasks.length > 6 && (
                    <p className="text-xs text-muted-foreground/60 text-center">+{projectTasks.length - 6} more</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Team access — always rendered in card footer, not inside the open toggle */}
      <div className="px-5 pb-4">
        <ProjectMembersPanel
          projectId={project.id}
          workspaceId={workspaceId}
          isOwner={isOwner}
        />
      </div>
    </Card>
  );
}

// ─── Unassigned panel ─────────────────────────────────────────────────────────

function UnassignedPanel({ projects, onMeetingSelect }: { projects: DbProject[]; onMeetingSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const { meetings, assignProject } = useMeetingStore();
  const { tasks } = useTaskStore();
  const { user } = useUserStore();

  const unassignedMeetings = meetings.filter((m) => !m.projectId);
  const unassignedTasks = tasks.filter((t) => !t.projectId && !t.project && !t.meetingId);

  if (unassignedMeetings.length === 0 && unassignedTasks.length === 0) return null;

  return (
    <Card className="overflow-hidden border-dashed border-border/70">
      <button
        className="w-full flex items-center gap-4 p-5 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen((o) => !o)}
      >
        <div className="w-10 h-10 bg-muted rounded-lg flex items-center justify-center flex-shrink-0">
          <FolderOpen className="w-5 h-5 text-muted-foreground/60" />
        </div>
        <div className="flex-1">
          <span className="font-semibold text-muted-foreground">Unassigned</span>
          <div className="flex items-center gap-4 mt-0.5 text-xs text-muted-foreground/60">
            <span>{unassignedMeetings.length} meeting{unassignedMeetings.length !== 1 ? 's' : ''}</span>
            <span>{unassignedTasks.length} task{unassignedTasks.length !== 1 ? 's' : ''}</span>
          </div>
        </div>
        {open ? <ChevronDown className="w-5 h-5 text-muted-foreground/60" /> : <ChevronRight className="w-5 h-5 text-muted-foreground/60" />}
      </button>

      {open && (
        <div className="border-t border-border/50 p-5 space-y-3">
          {unassignedMeetings.map((m) => (
            <div key={m.id} className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50">
              <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onMeetingSelect(m.id)}>
                <p className="font-medium text-sm text-foreground truncate">{m.title}</p>
                <p className="text-xs text-muted-foreground">{m.date} • {m.time}</p>
              </div>
              {projects.length > 0 && (
                <select
                  className="text-xs border border-border rounded px-2 py-1 text-muted-foreground bg-card flex-shrink-0"
                  defaultValue=""
                  onChange={async (e) => {
                    const pid = e.target.value;
                    if (!pid) return;
                    await assignProject(m.id, pid, user.id);
                    toast.success('Meeting assigned');
                  }}
                >
                  <option value="" disabled>Assign project…</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
          {unassignedTasks.map((t) => (
            <div key={t.id} className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50">
              <CheckSquare className="w-4 h-4 text-muted-foreground/60 flex-shrink-0" />
              <p className="text-sm text-foreground/80 truncate">{t.title}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ─── Quick-Assign card stack ──────────────────────────────────────────────────

interface QuickAssignProps {
  projects: DbProject[];
  workspaceId: string;
  onRuleCreated: () => void;
}

function QuickAssignWidget({ projects, workspaceId, onRuleCreated }: QuickAssignProps) {
  const { meetings, assignProject } = useMeetingStore();
  const { user } = useUserStore();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [showRuleDialog, setShowRuleDialog] = useState(false);
  const [ruleProjectId, setRuleProjectId] = useState('');

  const queue = meetings.filter((m) => !m.projectId && !m.isPast && !dismissed.includes(m.id));

  if (queue.length === 0 || projects.length === 0) return null;

  const current = queue[0];
  const stackPeek = queue.slice(1, 3);

  const handleAssign = async (projectId: string) => {
    await assignProject(current.id, projectId, user.id);
    toast.success('Meeting assigned');
  };

  const handleSkip = () => setDismissed((d) => [...d, current.id]);

  const handleCreateRule = async () => {
    if (!ruleProjectId) return;
    const { error } = await supabase
      .from('meeting_rules')
      .upsert({
        user_id: user.id,
        workspace_id: workspaceId,
        name_pattern: current.title,
        project_id: ruleProjectId,
      }, { onConflict: 'user_id,workspace_id,name_pattern' });

    if (error) {
      toast.error('Failed to create rule');
      return;
    }

    // Also assign this meeting immediately
    await assignProject(current.id, ruleProjectId, user.id);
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
            {queue.length} meeting{queue.length !== 1 ? 's' : ''} need a project
          </p>
        </div>
      </div>

      <div className="relative">
        {/* Shadow cards */}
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

        {/* Front card */}
        <Card className="relative z-20 p-5 bg-card">
          <div className="flex items-start justify-between mb-4">
            <div>
              <p className="font-semibold text-foreground">{current.title}</p>
              <p className="text-sm text-muted-foreground flex items-center gap-1 mt-1">
                <Clock className="w-3.5 h-3.5" />
                {current.date} • {current.time}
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

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-muted-foreground mr-1">Assign to:</span>
            {projects.map((p) => (
              <button
                key={p.id}
                onClick={() => void handleAssign(p.id)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium bg-muted hover:bg-muted/70 border-2 border-transparent hover:border-border/70 transition-colors"
              >
                <div className={`w-2.5 h-2.5 ${p.color} rounded-full`} />
                {p.name}
              </button>
            ))}
            <button
              onClick={() => { setShowRuleDialog(true); setRuleProjectId(projects[0]?.id ?? ''); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm text-purple-400 hover:bg-purple-400/10 border-2 border-transparent hover:border-purple-400/30 transition-colors"
              title="Create an auto-assign rule for this meeting title"
            >
              <Repeat className="w-3.5 h-3.5" />
              Create Rule
            </button>
            <button
              onClick={handleSkip}
              className="px-3 py-1.5 rounded-full text-sm text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted transition-colors"
            >
              Skip
            </button>
          </div>
        </Card>
      </div>

      {/* Create Rule Dialog */}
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
            <p className="text-sm text-muted-foreground">
              will be automatically assigned to:
            </p>
            <div className="space-y-2">
              {projects.map((p) => (
                <label
                  key={p.id}
                  className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                    ruleProjectId === p.id
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-border/70'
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
                  {ruleProjectId === p.id && (
                    <span className="ml-auto text-primary text-xs font-medium">Selected</span>
                  )}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground/60">
              This rule applies to your account only. It will run automatically every time you sync your calendar.
            </p>
            <div className="flex gap-2 pt-1">
              <Button onClick={handleCreateRule} disabled={!ruleProjectId} className="flex-1">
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

// ─── Rules list (shown in Projects view footer) ───────────────────────────────

function RulesList({ rules, onDelete }: { rules: MeetingRule[]; onDelete: (id: string) => void }) {
  if (rules.length === 0) return null;

  return (
    <div className="mt-6 pt-6 border-t border-border">
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-2">
        <Repeat className="w-3.5 h-3.5" />
        Auto-Assign Rules ({rules.length})
      </h3>
      <div className="space-y-2">
        {rules.map((rule) => (
          <div
            key={rule.id}
            className="flex items-center gap-3 p-3 bg-card rounded-lg border border-border/50"
          >
            <Repeat className="w-4 h-4 text-purple-400 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <span className="text-sm text-foreground/80">
                <span className="font-medium">"{rule.name_pattern}"</span>
                <span className="text-muted-foreground/60 mx-2">→</span>
                <span>{rule.project_name ?? 'Unknown project'}</span>
              </span>
            </div>
            <button
              onClick={() => onDelete(rule.id)}
              className="p-1 text-muted-foreground/40 hover:text-red-500 transition-colors flex-shrink-0"
              title="Delete rule"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main ProjectsView ────────────────────────────────────────────────────────

interface ProjectsViewProps {
  onMeetingSelect: (id: string) => void;
}

export function ProjectsView({ onMeetingSelect }: ProjectsViewProps) {
  // Reactive selector — re-renders when workspace changes or store loads
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const activeWorkspace = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0]);
  const { user } = useUserStore();
  const { canSeeAll } = useWorkspaceVisibility(wsId || undefined);
  const isPersonal = activeWorkspace?.type === 'personal';

  const [projects, setProjects] = useState<DbProject[]>([]);
  const [rules, setRules] = useState<MeetingRule[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [confirmDeleteRuleId, setConfirmDeleteRuleId] = useState<string | null>(null);

  // Derive display name for header
  const workspaceName = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.name ?? 'Workspace';
  });

  const { meetings } = useMeetingStore();
  const { tasks } = useTaskStore();

  const loadProjects = async () => {
    if (!wsId) { setProjects([]); return; }
    const { data } = await supabase
      .from('projects')
      .select('id, name, color, description, status')
      .eq('workspace_id', wsId)
      .order('created_at', { ascending: true });
    const allProjects = (data ?? []) as DbProject[];

    // Check ownership directly against DB — don't rely on async role hook timing
    const { data: wsRow } = await supabase
      .from('workspaces')
      .select('owner_id')
      .eq('id', wsId)
      .maybeSingle();
    const ownerCheck = (wsRow as { owner_id: string } | null)?.owner_id === user.id;
    setIsOwner(ownerCheck);

    if (ownerCheck || canSeeAll) {
      setProjects(allProjects);
    } else {
      // Members only see projects they are explicitly added to via project_members
      const { data: memberRow } = await supabase
        .from('workspace_members')
        .select('id')
        .eq('workspace_id', wsId)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!memberRow) {
        setProjects([]);
        return;
      }

      const memberId = (memberRow as { id: string }).id;
      const { data: projectMemberRows } = await supabase
        .from('project_members')
        .select('project_id')
        .eq('member_id', memberId);

      const visibleIds = new Set(
        (projectMemberRows ?? []).map((r) => (r as { project_id: string }).project_id)
      );
      setProjects(allProjects.filter((p) => visibleIds.has(p.id)));
    }
  };

  const loadRules = async () => {
    if (!wsId) { setRules([]); return; }
    const { data } = await supabase
      .from('meeting_rules')
      .select('id, name_pattern, project_id, projects(name)')
      .eq('user_id', user.id)
      .eq('workspace_id', wsId)
      .order('created_at', { ascending: true });

    if (!data) return;

    setRules(
      data.map((r) => ({
        id: r.id as string,
        name_pattern: r.name_pattern as string,
        project_id: r.project_id as string,
        project_name: (r.projects as { name: string } | null)?.name,
      }))
    );
  };

  useEffect(() => {
    async function load() {
      setIsLoading(true);
      await Promise.all([loadProjects(), loadRules()]);
      setIsLoading(false);
    }
    void load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId]);

  const handleDeleteRule = async (id: string) => {
    const { error } = await supabase.from('meeting_rules').delete().eq('id', id);
    if (error) { toast.error('Failed to delete rule'); return; }
    toast.success('Rule deleted');
    await loadRules();
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-screen-xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Projects</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {workspaceName} · {projects.length} project{projects.length !== 1 ? 's' : ''}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'settings' }))}
        >
          <Plus className="w-4 h-4 mr-2" />
          New Project
        </Button>
      </div>

      <QuickAssignWidget
        projects={projects}
        workspaceId={wsId}
        onRuleCreated={loadRules}
      />

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="No projects yet"
          description={
            isPersonal
              ? 'Group personal goals — like "Q3 Reading List" or "Home Renovation" — to keep related tasks together.'
              : 'Group meetings and tasks under a single initiative. Examples: "Q3 Launch", "Hiring Plan", "Website Redesign".'
          }
          primaryAction={{
            label: 'Go to Settings → Projects',
            onClick: () => window.dispatchEvent(new CustomEvent('navigate', { detail: 'settings' })),
          }}
        />
      ) : (
        <div className="space-y-4">
          {projects.map((project, i) => (
            <ProjectPanel
              key={project.id}
              project={project}
              onMeetingSelect={onMeetingSelect}
              defaultOpen={i === 0}
              workspaceId={wsId}
              isOwner={isOwner}
            />
          ))}
          <UnassignedPanel projects={projects} onMeetingSelect={onMeetingSelect} />
          <RulesList rules={rules} onDelete={(id) => setConfirmDeleteRuleId(id)} />
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDeleteRuleId}
        title="Delete auto-assign rule?"
        description="Future meetings with this title won't be auto-assigned."
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (confirmDeleteRuleId) void handleDeleteRule(confirmDeleteRuleId); setConfirmDeleteRuleId(null); }}
        onCancel={() => setConfirmDeleteRuleId(null)}
      />
    </div>
  );
}
