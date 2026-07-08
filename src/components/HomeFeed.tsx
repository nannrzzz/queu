import { useState, useEffect, useRef, useMemo, Fragment, type ReactNode } from 'react';
import { Calendar, Users, Plus, ChevronRight, ChevronDown, ChevronUp, Clock, User, AlertCircle, Repeat, X, Star, ArrowRight, Flame, Brain, LayoutGrid } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { EmptyState } from './ui/EmptyState';
import { DataState } from './ui/DataState';
import { Checkbox } from './ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useBrainDumpStore } from '@/store/useBrainDumpStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useWorkspaceVisibility } from '@/hooks/useWorkspaceVisibility';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { useUIStore } from '@/store/useUIStore';
import { useEventLabel } from '@/hooks/useEventLabel';
import { supabase } from '@/lib/supabase';
import { getTaskStatusStripe, getTaskPriorityBorder, getMeetingStripe } from '@/lib/cardClassNames';
import { DailyBriefCard } from './DailyBriefCard';
import { WeeklyDigestWidget } from './WeeklyDigestWidget';
import { FathomInboxSection } from '@/components/fathom/FathomInboxSection';
import { HomeQueue } from '@/components/HomeQueue';
import { HorizonPicker } from './HorizonPicker';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { formatMeetingWhen } from '@/lib/meetingFormat';
import { toast } from 'sonner';
import type { Task } from '@/store/types';
import { mergeLayout, type HomeWidgetId } from '@/lib/homeWidgets';

// ─── Attendee Avatar with popover ─────────────────────────────────────────────
function AttendeeAvatar({ attendee, allTasks }: { attendee: { id: string; name: string; avatar: string }; allTasks: Task[] }) {
  const [open, setOpen] = useState(false);
  const openTasks = allTasks.filter(
    (t) => t.status !== 'completed' &&
      (t.assignee?.name?.toLowerCase() === attendee.name.toLowerCase() ||
       t.assignedBy?.name?.toLowerCase() === attendee.name.toLowerCase())
  ).slice(0, 4);

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <Avatar className="w-6 h-6 border-2 border-card cursor-pointer">
        <AvatarImage src={attendee.avatar} alt={attendee.name} />
        <AvatarFallback className="text-[9px]">{attendee.name?.[0] ?? '?'}</AvatarFallback>
      </Avatar>
      {open && (
        <div className="absolute bottom-8 left-0 z-50 w-48 bg-popover border border-border rounded-lg shadow-lg p-3 pointer-events-none">
          <p className="text-xs font-semibold text-foreground mb-1">{attendee.name}</p>
          {openTasks.length === 0 ? (
            <p className="text-[10px] text-muted-foreground/60">No open tasks</p>
          ) : (
            <div className="space-y-1">
              <p className="text-[10px] font-medium text-muted-foreground uppercase">Open tasks</p>
              {openTasks.map((t) => (
                <p key={t.id} className="text-[10px] text-foreground/80 truncate">• {t.title}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface HomeFeedProps {
  onMeetingSelect: (meetingId: string) => void;
  calendarError?: string | null;
  hasGoogleToken?: boolean;
  onGoToSettings?: () => void;
  onTaskBurn?: () => void;
  onNavigate?: (screen: string) => void;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

// ─── End-of-week helper ──────────────────────────────────────────────────────
function getEndOfWeek(todayStr: string): string {
  const d = new Date(todayStr);
  const day = d.getDay(); // 0=Sun
  const daysUntilSunday = day === 0 ? 6 : 7 - day;
  d.setDate(d.getDate() + daysUntilSunday);
  return d.toISOString().slice(0, 10);
}

// ─── TaskColumn ───────────────────────────────────────────────────────────────
interface TaskColumnProps {
  title: string;
  tasks: Task[];
  isLoaded: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  bucket: 'today' | 'week';
  todayStr: string;
  pinnedTaskIds: string[];
  completedPulse: string | null;
  expandedTaskId: string | null;
  inlineDateTaskId: string | null;
  inlineDateDraft: string;
  onInlineDateDraftChange: (value: string) => void;
  onToggle: (id: string) => void;
  onExpand: (id: string) => void;
  onInlineDate: (id: string, date: string) => void;
  onInlineSave: (id: string) => void;
  onInlineCancel: () => void;
  onPin: (id: string) => void;
  onMeetingSelect: (id: string) => void;
  getMeeting: (id: string) => { title: string } | undefined;
  onAddTask: () => void;
  onViewAll: () => void;
}

function TaskColumn({
  title, tasks, isLoaded, loadError, onRetry, bucket, todayStr, pinnedTaskIds, completedPulse,
  expandedTaskId, inlineDateTaskId, inlineDateDraft,
  onToggle, onExpand, onInlineDate, onInlineSave, onInlineCancel, onInlineDateDraftChange,
  onPin, onMeetingSelect, getMeeting, onAddTask, onViewAll,
}: TaskColumnProps) {
  const endOfWeek = getEndOfWeek(todayStr);

  const filtered = [...tasks]
    .filter((t) => t.status !== 'completed')
    .filter((t) => {
      if (!t.dueDate || t.dueDate === 'No due date') return false;
      const d = t.dueDate.slice(0, 10);
      if (bucket === 'today') return d <= todayStr;
      // week: tomorrow through end of week (exclude today — already in Due Today)
      const tomorrow = new Date(todayStr);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowStr = tomorrow.toISOString().slice(0, 10);
      return d >= tomorrowStr && d <= endOfWeek;
    })
    .sort((a, b) => {
      const aPin = pinnedTaskIds.includes(a.id) ? 0 : 1;
      const bPin = pinnedTaskIds.includes(b.id) ? 0 : 1;
      if (aPin !== bPin) return aPin - bPin;
      const pa = { high: 0, medium: 1, low: 2 }[a.priority] ?? 1;
      const pb = { high: 0, medium: 1, low: 2 }[b.priority] ?? 1;
      return pa - pb;
    });

  const shown = filtered.slice(0, 6);
  const overflow = filtered.length - shown.length;

  return (
    <div className="flex flex-col">
      {/* Column header */}
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-foreground/80">{title}</h3>
        <button
          onClick={onViewAll}
          className="text-xs text-muted-foreground/60 hover:text-primary flex items-center gap-0.5 transition-colors"
        >
          All <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {/* Task list */}
      <div className="flex-1">
        <DataState
          isLoaded={isLoaded}
          error={loadError}
          onRetry={onRetry}
          isEmpty={shown.length === 0}
          empty={(
            <div className="flex flex-col items-center justify-center py-4 rounded-xl border border-dashed border-border/50 text-center gap-2">
              <p className="text-xs text-muted-foreground/50">
                {bucket === 'today' ? 'Nothing due today 🎉' : 'Nothing due this week'}
              </p>
              <button onClick={onAddTask} className="text-xs font-semibold text-primary hover:underline">+ Add task</button>
            </div>
          )}
        >
          <div className="space-y-2">
            {shown.map((task) => {
              const isPinned = pinnedTaskIds.includes(task.id);
              return (
                <Card
                  key={task.id}
                  className={`p-3 border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)} hover:shadow-sm transition-all group ${
                    isPinned ? 'ring-1 ring-primary/20' : ''
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <div className="relative mt-0.5 flex-shrink-0">
                      <Checkbox
                        checked={task.status === 'completed'}
                        onCheckedChange={() => onToggle(task.id)}
                        className={completedPulse === task.id ? 'scale-125 transition-transform duration-150' : 'transition-transform duration-150'}
                      />
                      {completedPulse === task.id && (
                        <span className="absolute inset-0 rounded-sm animate-ping bg-success/40 pointer-events-none" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-1">
                        <h4
                          className="text-sm font-medium flex items-center gap-1 cursor-pointer flex-1 min-w-0 text-foreground"
                          onClick={() => onExpand(task.id)}
                        >
                          {isPinned && <Star className="w-3 h-3 text-amber-400 flex-shrink-0 fill-amber-400" />}
                          <span className="truncate">{task.title}</span>
                          {task.description && (
                            expandedTaskId === task.id
                              ? <ChevronUp className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                              : <ChevronDown className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                          )}
                        </h4>
                        <button
                          onClick={() => onPin(task.id)}
                          className={`p-0.5 rounded flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity ${
                            isPinned ? 'text-amber-400' : 'text-muted-foreground/30 hover:text-amber-400'
                          }`}
                          title={isPinned ? 'Unpin' : 'Pin to top'}
                        >
                          <Star className={`w-3 h-3 ${isPinned ? 'fill-amber-400' : ''}`} />
                        </button>
                      </div>
                      {expandedTaskId === task.id && task.description && (
                        <p className="text-xs text-muted-foreground mt-1 mb-1.5 whitespace-pre-wrap">{task.description}</p>
                      )}
                      <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground flex-wrap">
                        {inlineDateTaskId === task.id ? (
                          <div className="w-full" onClick={(e) => e.stopPropagation()}>
                            <HorizonPicker value={inlineDateDraft} onChange={onInlineDateDraftChange} />
                            <div className="flex gap-2 mt-1">
                              <button onClick={() => onInlineSave(task.id)} className="text-xs font-semibold text-primary hover:underline">Save</button>
                              <button onClick={onInlineCancel} className="text-xs text-muted-foreground hover:underline">Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <button
                            className={`flex items-center gap-1 hover:text-primary transition-colors ${
                              isOverdue(task.dueDate) && task.status !== 'completed' ? 'text-destructive' : ''
                            }`}
                            onClick={() => onInlineDate(task.id, task.dueDate)}
                          >
                            {isOverdue(task.dueDate) && task.status !== 'completed'
                              ? <AlertCircle className="w-3 h-3" />
                              : <Clock className="w-3 h-3" />}
                            {isoToDisplayLabel(task.dueDate)}
                          </button>
                        )}
                        {task.category && <Badge variant="outline" className="text-[10px] py-0">{task.category}</Badge>}
                        {task.meetingId && getMeeting(task.meetingId) && (
                          <button
                            className="flex items-center gap-1 text-muted-foreground/50 hover:text-primary"
                            onClick={() => onMeetingSelect(task.meetingId!)}
                          >
                            <Calendar className="w-3 h-3" />
                            <span className="truncate max-w-[80px]">{getMeeting(task.meetingId!)?.title}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
            {overflow > 0 && (
              <button
                onClick={onViewAll}
                className="w-full text-xs text-muted-foreground/60 hover:text-primary py-1.5 flex items-center justify-center gap-1 transition-colors"
              >
                +{overflow} more <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </DataState>
      </div>
    </div>
  );
}

function getGreeting(name: string): string {
  const hour = new Date().getHours();
  const first = name.split(' ')[0];
  const suffix = first ? `, ${first}` : '';
  if (hour < 12) return `Good morning${suffix}! 👋`;
  if (hour < 17) return `Good afternoon${suffix}! 👋`;
  return `Good evening${suffix}! 👋`;
}

function getProminentDate(): string {
  const now = new Date();
  return now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export function HomeFeed({ onMeetingSelect, calendarError, hasGoogleToken, onGoToSettings, onTaskBurn, onNavigate }: HomeFeedProps) {
  type FilterMode = 'today' | 'project' | 'all' | 'custom';
  const [viewMode, setViewMode] = useState<'upcoming' | 'past'>('upcoming');
  const [filterMode, setFilterMode] = useState<FilterMode>('today');
  const [filterProjectId, setFilterProjectId] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [showCreateTaskDialog, setShowCreateTaskDialog] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDescription, setNewTaskDescription] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<Task['priority']>('medium');
  const [newTaskCategory, setNewTaskCategory] = useState('');
  const [newTaskProject, setNewTaskProject] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [projects, setProjects] = useState<{id: string, name: string}[]>([]);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  const { meetings: allStoreMeetings, isLoaded: isMeetingsLoaded, loadError: meetingsLoadError, loadFromSupabase: reloadMeetings, getUpcoming, getPast, getMeeting } = useMeetingStore();
  const { tasks, isLoaded: isTasksLoaded, loadError: tasksLoadError, loadFromSupabase: reloadTasks, addTask, toggleTaskStatus, updateTask } = useTaskStore();
  const { pendingCount, loadPending } = useBrainDumpStore();
  const { user } = useUserStore();
  const { currentWorkspace, currentWorkspaceId } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const layout = useMemo(
    () => mergeLayout(activeWorkspace?.homeWidgetLayout, activeWorkspace?.type ?? 'work'),
    [activeWorkspace?.homeWidgetLayout, activeWorkspace?.type]
  );
  const { canSeeAll } = useWorkspaceVisibility(activeWorkspace?.id);
  const { members, projectMembers } = useWorkspaceReferenceData(currentWorkspaceId);
  const { confettiOnComplete, pinnedTaskIds, pinTask, unpinTask } = usePreferencesStore();
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const { singular: eventSingular, plural: eventPlural } = useEventLabel();
  const [inlineDateTaskId, setInlineDateTaskId] = useState<string | null>(null);
  const [inlineDateDraft, setInlineDateDraft] = useState<string>('');
  const [showCompletedSection, setShowCompletedSection] = useState(false);
  const [completedPulse, setCompletedPulse] = useState<string | null>(null);
  const [workspaceScope, setWorkspaceScope] = useState<'current' | 'all'>(() => {
    if (typeof window === 'undefined') return 'current';
    return (window.localStorage.getItem('queu-homefeed-workspace-scope') as 'current' | 'all' | null) ?? 'current';
  });
  const myMemberId = members.find((m) => m.user_id === user.id)?.id ?? null;
  const myProjectIds = useMemo(
    () => new Set(myMemberId ? projectMembers.filter((pm) => pm.member_id === myMemberId).map((pm) => pm.project_id) : []),
    [members, projectMembers, user.id],
  );

  // ─── Pre-meeting nudge ──────────────────────────────────────────────────────
  const [nudgeMeetingId, setNudgeMeetingId] = useState<string | null>(null);
  const [nudgeMinutes, setNudgeMinutes] = useState(0);
  const dismissedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const checkNudge = () => {
      const now = Date.now();
      const visibleMeetings = workspaceScope === 'all'
        ? allStoreMeetings
        : allStoreMeetings.filter((m) => m.workspaceId === currentWorkspaceId || m.workspaceId == null);
      const soonest = visibleMeetings
        .filter((m) => {
          if (!m.rawStart || m.isPast) return false;
          if (dismissedRef.current.has(m.id)) return false;
          const diff = new Date(m.rawStart).getTime() - now;
          return diff > 0 && diff <= 30 * 60 * 1000;
        })
        .sort((a, b) => new Date(a.rawStart!).getTime() - new Date(b.rawStart!).getTime())[0];

      if (soonest) {
        const mins = Math.round((new Date(soonest.rawStart!).getTime() - now) / 60000);
        setNudgeMeetingId(soonest.id);
        setNudgeMinutes(mins);
      } else {
        setNudgeMeetingId(null);
      }
    };

    checkNudge();
    const interval = setInterval(checkNudge, 60_000);
    return () => clearInterval(interval);
  }, [allStoreMeetings, currentWorkspaceId, workspaceScope]);

  const nudgeMeeting = nudgeMeetingId ? getMeeting(nudgeMeetingId) : null;

  // Load categories and projects for the active workspace
  useEffect(() => {
    if (!wsId) return;
    async function loadCategoriesAndProjects() {
      const [catRes, projRes] = await Promise.all([
        supabase.from('categories').select('id, name, color').eq('workspace_id', wsId).order('name'),
        supabase.from('projects').select('id, name').eq('workspace_id', wsId).order('name'),
      ]);
      if (!catRes.error) setCategories((catRes.data ?? []) as Category[]);
      if (!projRes.error) setProjects((projRes.data ?? []) as {id: string, name: string}[]);
    }
    void loadCategoriesAndProjects();
  }, [wsId]);

  useEffect(() => {
    if (user.id) void loadPending(user.id);
  }, [user.id, loadPending]);

  useEffect(() => {
    try {
      window.localStorage.setItem('queu-homefeed-workspace-scope', workspaceScope);
    } catch {
      // ignore storage failures
    }
  }, [workspaceScope]);

  const todayStr = new Date().toISOString().slice(0, 10);
  // For members (not admin/owner): only show meetings they attend, tasks assigned to them
  const rawMeetings = viewMode === 'upcoming' ? getUpcoming() : getPast();
  const scopedMeetings = workspaceScope === 'all'
    ? rawMeetings
    : rawMeetings.filter((m) => m.workspaceId === currentWorkspaceId || m.workspaceId == null);
  const allMeetings = canSeeAll
    ? scopedMeetings
    : scopedMeetings.filter((m) =>
        m.attendees.some((a) => a.name.toLowerCase() === user.name.toLowerCase())
      );
  const projectScopedMeetings = selectedProjectId === null
    ? allMeetings
    : allMeetings.filter((meeting) => selectedProjectId === 'unassigned' ? !meeting.projectId : meeting.projectId === selectedProjectId);

  const meetings = (() => {
    switch (filterMode) {
      case 'today':
        return projectScopedMeetings.filter((m) => {
          const d = m.rawStart ? m.rawStart.slice(0, 10) : '';
          return d === todayStr;
        });
      case 'project':
        return filterProjectId
          ? projectScopedMeetings.filter((m) => m.projectId === filterProjectId)
          : projectScopedMeetings;
      case 'custom':
        return projectScopedMeetings.filter((m) => {
          const d = m.rawStart ? m.rawStart.slice(0, 10) : '';
          if (!d) return false;
          return (!customFrom || d >= customFrom) && (!customTo || d <= customTo);
        });
      default:
        return projectScopedMeetings;
    }
  })();

  // Workspace scope first: 'all' shows every workspace's tasks; 'current' restricts
  // to the active workspace (legacy/unscoped tasks with no workspaceId stay visible).
  const scopedTasks = workspaceScope === 'all'
    ? tasks
    : tasks.filter((t) => t.workspaceId === currentWorkspaceId || t.workspaceId == null);
  // Base task list — members only see tasks assigned to them
  const memberVisibleTasks = canSeeAll
    ? scopedTasks
    : scopedTasks.filter((t) =>
        t.assignee?.name?.toLowerCase() === user.name.toLowerCase() ||
        t.assignedBy?.name?.toLowerCase() === user.name.toLowerCase() ||
        (!!t.projectId && myProjectIds.has(t.projectId))
      );
  const projectScopedTasks = selectedProjectId === null
    ? memberVisibleTasks
    : memberVisibleTasks.filter((task) => selectedProjectId === 'unassigned' ? !task.projectId : task.projectId === selectedProjectId);

  const visibleTasks = (() => {
    switch (filterMode) {
      case 'today':
        return projectScopedTasks.filter((t) => {
          if (!t.dueDate) return false;
          return t.dueDate.slice(0, 10) <= todayStr;
        });
      case 'project': {
        if (!filterProjectId) return projectScopedTasks;
        const projName = projects.find((p) => p.id === filterProjectId)?.name ?? '';
        return projectScopedTasks.filter((t) =>
          t.projectId === filterProjectId || (!t.projectId && t.project === projName)
        );
      }
      case 'custom':
        return projectScopedTasks.filter((t) => {
          if (!t.dueDate) return false;
          const d = t.dueDate.slice(0, 10);
          return (!customFrom || d >= customFrom) && (!customTo || d <= customTo);
        });
      default:
        return projectScopedTasks;
    }
  })();

  // Relative time label for meetings within 24 hours
  const getRelativeTime = (rawStart?: string): string | null => {
    if (!rawStart) return null;
    const diff = new Date(rawStart).getTime() - Date.now();
    const absDiff = Math.abs(diff);
    if (absDiff > 24 * 60 * 60 * 1000) return null;
    const mins = Math.round(absDiff / 60000);
    if (diff > 0) {
      if (mins < 60) return `in ${mins} min`;
      return `in ${Math.round(mins / 60)} hr`;
    } else {
      if (mins < 60) return `${mins} min ago`;
      return `${Math.round(mins / 60)} hr ago`;
    }
  };

  const overdueTasks = projectScopedTasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (!t.dueDate || t.dueDate === 'No due date') return false;
    if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
    return t.dueDate.slice(0, 10) < todayStr;
  });

  const snoozeAllOverdue = () => {
    if (!window.confirm(`Push all ${overdueTasks.length} overdue task${overdueTasks.length !== 1 ? 's' : ''} to tomorrow?`)) return;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const newDate = tomorrow.toISOString().slice(0, 10);
    overdueTasks.forEach((t) => void updateTask(t.id, { dueDate: newDate }, user.id));
    toast.success(`${overdueTasks.length} task${overdueTasks.length !== 1 ? 's' : ''} snoozed to tomorrow`);
  };

  const handleToggleTask = (taskId: string) => {
    void toggleTaskStatus(taskId, user.id);
    if (confettiOnComplete) {
      setCompletedPulse(taskId);
      setTimeout(() => setCompletedPulse(null), 600);
    }
  };

  const createTask = () => {
    if (!newTaskTitle.trim()) return;
    void addTask(
      {
        title: newTaskTitle,
        description: newTaskDescription,
        assignedBy: { name: 'You', avatar: user.avatar },
        dueDate: newTaskDueDate || '',
        priority: newTaskPriority,
        status: 'not-started',
        category: newTaskCategory || undefined,
        project: newTaskProject || undefined,
        workspaceId: activeWorkspace?.id,
      },
      user.id,
      activeWorkspace?.id
    );
    setNewTaskTitle('');
    setNewTaskDescription('');
    setNewTaskDueDate('');
    setNewTaskPriority('medium');
    setNewTaskCategory('');
    setNewTaskProject('');
    setShowCreateTaskDialog(false);
  };

  const enabledWidgetIds = layout.filter((w) => w.enabled).map((w) => w.id);
  const CONTENT_WIDGET_IDS: HomeWidgetId[] = ['meetings-list', 'tasks-due-today', 'tasks-due-this-week', 'completed-tasks'];
  const hasContentWidget = enabledWidgetIds.some((id) => (CONTENT_WIDGET_IDS as string[]).includes(id));
  const firstTasksWidgetId = enabledWidgetIds.find(
    (id) => id === 'tasks-due-today' || id === 'tasks-due-this-week' || id === 'completed-tasks'
  );

  const tasksSectionHeader: ReactNode = firstTasksWidgetId ? (
    <div className="flex items-center justify-between">
      <h2 className="text-lg font-semibold text-foreground">Tasks</h2>
      <div className="flex items-center gap-2">
        {overdueTasks.length > 0 && (
          <button
            onClick={snoozeAllOverdue}
            title="Push all overdue tasks to tomorrow"
            className="text-xs font-medium text-warning hover:underline"
          >
            Snooze overdue +1d
          </button>
        )}
        <button
          onClick={onTaskBurn}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/20 hover:border-orange-500/40 transition-all"
        >
          <Flame className="w-3.5 h-3.5 text-orange-500" />
          <span className="text-xs font-semibold text-orange-500">Task Burn</span>
        </button>
        <Button size="sm" variant="outline" onClick={() => setShowCreateTaskDialog(true)}>
          <Plus className="w-4 h-4 mr-1" />Add
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-xs text-muted-foreground gap-1"
          onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'tasks' }))}
        >
          All Tasks <ArrowRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  ) : null;

  const dailyBriefWidget: ReactNode = <DailyBriefCard userName={user.name} />;
  const weeklyDigestWidget: ReactNode = <WeeklyDigestWidget onOpen={() => onNavigate?.('weekly-digest')} />;

  const unreconciledInboxWidget: ReactNode = pendingCount > 0 ? (
    <Card
      className="mt-3 p-4 border-l-[6px] border-l-violet-500 hover:bg-muted/40 transition-colors cursor-pointer"
      onClick={() => onNavigate?.('brain-dump')}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-violet-500/10 flex items-center justify-center">
            <Brain className="w-5 h-5 text-violet-500" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              {pendingCount} unreconciled brain {pendingCount === 1 ? 'dump' : 'dumps'}
            </p>
            <p className="text-xs text-muted-foreground">
              Review and turn them into tasks or notes
            </p>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-muted-foreground" />
      </div>
    </Card>
  ) : null;

  const calendarNudgesWidget: ReactNode = (!hasGoogleToken || calendarError) ? (
    <>
      {/* Google Calendar connect nudge — shown when calendar not connected */}
      {!hasGoogleToken && (
        <div className="flex items-center justify-between gap-3 mb-3 px-3 py-2.5 rounded-xl bg-info/10 border border-info/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-base flex-shrink-0">📅</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-info">Connect Google Calendar</p>
              <p className="text-xs text-muted-foreground">Sync your meetings automatically — takes 10 seconds.</p>
            </div>
          </div>
          <button
            onClick={() => onGoToSettings?.()}
            className="flex-shrink-0 text-xs font-semibold text-info bg-info/15 hover:bg-info/25 px-3 py-1.5 rounded-lg transition-colors"
          >
            Connect →
          </button>
        </div>
      )}

      {/* Calendar error nudge */}
      {hasGoogleToken && calendarError && (
        <div className="flex items-center justify-between gap-3 mb-3 px-3 py-2.5 rounded-xl bg-warning/10 border border-warning/20">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-base flex-shrink-0">⚠️</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-warning">Calendar sync issue</p>
              <p className="text-xs text-muted-foreground truncate">{calendarError}</p>
            </div>
          </div>
          <button
            onClick={() => onGoToSettings?.()}
            className="flex-shrink-0 text-xs font-semibold text-warning bg-warning/15 hover:bg-warning/25 px-3 py-1.5 rounded-lg transition-colors"
          >
            Fix →
          </button>
        </div>
      )}
    </>
  ) : null;

  const preMeetingNudgeWidget: ReactNode = nudgeMeeting ? (
    <div className="flex items-center justify-between gap-3 mb-3 px-3 py-2.5 rounded-xl bg-warning/10 border border-warning/20 text-warning">
      <span className="text-sm font-medium">
        ⏰ <span className="font-semibold">{nudgeMeeting.title}</span> starts in ~{nudgeMinutes} min
      </span>
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          className="text-xs font-semibold underline underline-offset-2 hover:opacity-80"
          onClick={() => onMeetingSelect(nudgeMeeting.id)}
        >
          Prep →
        </button>
        <button
          aria-label="Dismiss"
          onClick={() => {
            dismissedRef.current.add(nudgeMeeting.id);
            setNudgeMeetingId(null);
          }}
          className="hover:opacity-80"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  ) : null;

  const filterBarWidget: ReactNode = (
    <>
      <div className="flex items-center gap-2 mb-3">
        <button
          onClick={() => setWorkspaceScope('current')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${workspaceScope === 'current' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
        >
          Current workspace
        </button>
        <button
          onClick={() => setWorkspaceScope('all')}
          className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${workspaceScope === 'all' ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}
        >
          All workspaces
        </button>
      </div>
      {/* Filter bar */}
      <div className="overflow-x-auto -mx-6 px-6">
        <div className="flex gap-2 pb-1">
          {(['today', 'project', 'all', 'custom'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setFilterMode(mode)}
              className={`px-3 py-1 rounded-full text-sm font-medium whitespace-nowrap transition-colors flex-shrink-0 ${
                filterMode === mode
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/70'
              }`}
            >
              {mode === 'today' ? 'Today' : mode === 'project' ? 'Project' : mode === 'all' ? 'All' : 'Custom'}
            </button>
          ))}
        </div>
      </div>
      {filterMode === 'project' && (
        <div className="mt-3">
          <Select value={filterProjectId} onValueChange={setFilterProjectId}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Pick a project…" />
            </SelectTrigger>
            <SelectContent>
              {projects.length === 0 && (
                <SelectItem value="_none" disabled>No projects yet</SelectItem>
              )}
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {filterMode === 'custom' && (
        <div className="mt-3 flex items-center gap-2 flex-wrap">
          <input
            type="date"
            value={customFrom}
            onChange={(e) => setCustomFrom(e.target.value)}
            className="border border-border rounded-lg px-3 py-1.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <span className="text-muted-foreground text-sm">to</span>
          <input
            type="date"
            value={customTo}
            onChange={(e) => setCustomTo(e.target.value)}
            className="border border-border rounded-lg px-3 py-1.5 text-sm bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
      )}
    </>
  );

  const meetingsListWidget: ReactNode = (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          {viewMode === 'upcoming' ? `Upcoming ${eventPlural}` : `Past ${eventPlural}`}
        </h2>
        <div className="flex gap-2">
          <Button
            variant={viewMode === 'upcoming' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setViewMode('upcoming')}
          >
            Upcoming
          </Button>
          <Button
            variant={viewMode === 'past' ? 'default' : 'ghost'}
            size="sm"
            onClick={() => setViewMode('past')}
          >
            Past
          </Button>
        </div>
      </div>

      <DataState
        isLoaded={isMeetingsLoaded}
        error={meetingsLoadError}
        onRetry={() => { if (user.id) void reloadMeetings(user.id); }}
        isEmpty={meetings.length === 0}
        empty={(
          <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-muted/40 border border-border/50">
            <p className="text-sm text-muted-foreground">
              {filterMode === 'today' ? `No ${eventPlural.toLowerCase()} today` :
               filterMode === 'project' ? `No ${eventPlural.toLowerCase()} for this project` :
               filterMode === 'custom' ? `No ${eventPlural.toLowerCase()} in range` :
               `No ${viewMode} ${eventPlural.toLowerCase()}`}
            </p>
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('open-create-meeting'))}
              className="text-xs font-semibold text-primary hover:underline flex-shrink-0"
            >
              + Add {eventSingular}
            </button>
          </div>
        )}
      >
        <div className="space-y-3">
          {meetings.map((meeting) => (
            <Card
              key={meeting.id}
              className={`p-3 md:p-4 cursor-pointer hover:shadow-md transition-shadow active:opacity-80 border-l-4 ${getMeetingStripe(meeting)}`}
              onClick={() => onMeetingSelect(meeting.id)}
            >
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <h3 className="font-medium text-foreground">{meeting.title}</h3>
                    {meeting.isPast
                      ? <Badge className="text-xs bg-primary/15 text-primary border-0">Debrief</Badge>
                      : <Badge className="text-xs bg-info/15 text-info border-0">Prep</Badge>
                    }
                    {meeting.recurrence && meeting.recurrence !== 'none' && (
                      <Badge className="text-xs bg-muted text-muted-foreground border-0 flex items-center gap-1">
                        <Repeat className="w-3 h-3" />
                        {meeting.recurrence.charAt(0).toUpperCase() + meeting.recurrence.slice(1)}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-sm text-muted-foreground mb-2">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-4 h-4" />
                      <span>{formatMeetingWhen(meeting.date, meeting.time)}</span>
                      {getRelativeTime(meeting.rawStart) && (
                        <span className="ml-1 text-xs font-semibold text-primary/70">({getRelativeTime(meeting.rawStart)})</span>
                      )}
                    </div>
                    <Badge
                      variant="secondary"
                      className={`${meeting.projectColor} text-white border-0`}
                    >
                      {meeting.project}
                    </Badge>
                    {meeting.durationMinutes && (
                      <Badge variant="outline" className="text-xs text-muted-foreground border-muted-foreground/30">
                        {meeting.durationMinutes < 60
                          ? `${meeting.durationMinutes} min`
                          : meeting.durationMinutes % 60 === 0
                          ? `${meeting.durationMinutes / 60} hr`
                          : `${Math.floor(meeting.durationMinutes / 60)}h ${meeting.durationMinutes % 60}m`}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-muted-foreground" />
                    <div className="flex -space-x-2">
                      {meeting.attendees.map((a) => (
                        <AttendeeAvatar
                          key={a.id}
                          attendee={a}
                          allTasks={projectScopedTasks}
                        />
                      ))}
                      {meeting.additionalAttendees && (
                        <div className="w-6 h-6 bg-muted/70 border-2 border-card rounded-full flex items-center justify-center text-xs font-medium text-muted-foreground">
                          +{meeting.additionalAttendees}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {meeting.zoomJoinUrl && !meeting.isPast && (
                    <a
                      href={meeting.zoomJoinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs font-semibold px-2.5 py-1 rounded-full bg-info/10 text-info hover:bg-info/20 transition-colors border border-info/20"
                    >
                      Join
                    </a>
                  )}
                  <ChevronRight className="w-5 h-5 text-muted-foreground/60" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      </DataState>
    </div>
  );

  const tasksDueTodayWidget: ReactNode = firstTasksWidgetId === 'tasks-due-today' ? (
    <>
      {tasksSectionHeader}
      <TaskColumn
        title="Due Today"
        tasks={projectScopedTasks}
        isLoaded={isTasksLoaded}
        loadError={tasksLoadError}
        onRetry={() => { if (user.id) void reloadTasks(); }}
        bucket="today"
        todayStr={todayStr}
        pinnedTaskIds={pinnedTaskIds}
        completedPulse={completedPulse}
        expandedTaskId={expandedTaskId}
        inlineDateTaskId={inlineDateTaskId}
        inlineDateDraft={inlineDateDraft}
        onInlineDateDraftChange={setInlineDateDraft}
        onToggle={handleToggleTask}
        onExpand={(id) => setExpandedTaskId(expandedTaskId === id ? null : id)}
        onInlineDate={(id, date) => { setInlineDateTaskId(id); setInlineDateDraft(date); }}
        onInlineSave={(id) => { void updateTask(id, { dueDate: inlineDateDraft }, user.id); setInlineDateTaskId(null); }}
        onInlineCancel={() => setInlineDateTaskId(null)}
        onPin={(id) => pinnedTaskIds.includes(id) ? unpinTask(id) : pinTask(id)}
        onMeetingSelect={onMeetingSelect}
        getMeeting={getMeeting}
        onAddTask={() => setShowCreateTaskDialog(true)}
        onViewAll={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'tasks' }))}
      />
    </>
  ) : (
    <TaskColumn
      title="Due Today"
      tasks={projectScopedTasks}
      isLoaded={isTasksLoaded}
      loadError={tasksLoadError}
      onRetry={() => { if (user.id) void reloadTasks(); }}
      bucket="today"
      todayStr={todayStr}
      pinnedTaskIds={pinnedTaskIds}
      completedPulse={completedPulse}
      expandedTaskId={expandedTaskId}
      inlineDateTaskId={inlineDateTaskId}
      inlineDateDraft={inlineDateDraft}
      onInlineDateDraftChange={setInlineDateDraft}
      onToggle={handleToggleTask}
      onExpand={(id) => setExpandedTaskId(expandedTaskId === id ? null : id)}
      onInlineDate={(id, date) => { setInlineDateTaskId(id); setInlineDateDraft(date); }}
      onInlineSave={(id) => { void updateTask(id, { dueDate: inlineDateDraft }, user.id); setInlineDateTaskId(null); }}
      onInlineCancel={() => setInlineDateTaskId(null)}
      onPin={(id) => pinnedTaskIds.includes(id) ? unpinTask(id) : pinTask(id)}
      onMeetingSelect={onMeetingSelect}
      getMeeting={getMeeting}
      onAddTask={() => setShowCreateTaskDialog(true)}
      onViewAll={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'tasks' }))}
    />
  );

  const tasksDueThisWeekWidget: ReactNode = firstTasksWidgetId === 'tasks-due-this-week' ? (
    <>
      {tasksSectionHeader}
      <TaskColumn
        title="Due This Week"
        tasks={projectScopedTasks}
        isLoaded={isTasksLoaded}
        loadError={tasksLoadError}
        onRetry={() => { if (user.id) void reloadTasks(); }}
        bucket="week"
        todayStr={todayStr}
        pinnedTaskIds={pinnedTaskIds}
        completedPulse={completedPulse}
        expandedTaskId={expandedTaskId}
        inlineDateTaskId={inlineDateTaskId}
        inlineDateDraft={inlineDateDraft}
        onInlineDateDraftChange={setInlineDateDraft}
        onToggle={handleToggleTask}
        onExpand={(id) => setExpandedTaskId(expandedTaskId === id ? null : id)}
        onInlineDate={(id, date) => { setInlineDateTaskId(id); setInlineDateDraft(date); }}
        onInlineSave={(id) => { void updateTask(id, { dueDate: inlineDateDraft }, user.id); setInlineDateTaskId(null); }}
        onInlineCancel={() => setInlineDateTaskId(null)}
        onPin={(id) => pinnedTaskIds.includes(id) ? unpinTask(id) : pinTask(id)}
        onMeetingSelect={onMeetingSelect}
        getMeeting={getMeeting}
        onAddTask={() => setShowCreateTaskDialog(true)}
        onViewAll={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'tasks' }))}
      />
    </>
  ) : (
    <TaskColumn
      title="Due This Week"
      tasks={projectScopedTasks}
      isLoaded={isTasksLoaded}
      loadError={tasksLoadError}
      onRetry={() => { if (user.id) void reloadTasks(); }}
      bucket="week"
      todayStr={todayStr}
      pinnedTaskIds={pinnedTaskIds}
      completedPulse={completedPulse}
      expandedTaskId={expandedTaskId}
      inlineDateTaskId={inlineDateTaskId}
      inlineDateDraft={inlineDateDraft}
      onInlineDateDraftChange={setInlineDateDraft}
      onToggle={handleToggleTask}
      onExpand={(id) => setExpandedTaskId(expandedTaskId === id ? null : id)}
      onInlineDate={(id, date) => { setInlineDateTaskId(id); setInlineDateDraft(date); }}
      onInlineSave={(id) => { void updateTask(id, { dueDate: inlineDateDraft }, user.id); setInlineDateTaskId(null); }}
      onInlineCancel={() => setInlineDateTaskId(null)}
      onPin={(id) => pinnedTaskIds.includes(id) ? unpinTask(id) : pinTask(id)}
      onMeetingSelect={onMeetingSelect}
      getMeeting={getMeeting}
      onAddTask={() => setShowCreateTaskDialog(true)}
      onViewAll={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'tasks' }))}
    />
  );

  const completedTasksWidget: ReactNode = (() => {
    const completedTasks = projectScopedTasks.filter((t) => t.status === 'completed');
    if (completedTasks.length === 0) return null;
    return (
      <div className="pt-1">
        {firstTasksWidgetId === 'completed-tasks' && tasksSectionHeader}
        <button
          onClick={() => setShowCompletedSection((v) => !v)}
          className="flex items-center gap-2 text-xs font-medium text-muted-foreground/60 hover:text-muted-foreground transition-colors w-full py-1"
        >
          <ChevronDown className={`w-3 h-3 transition-transform ${showCompletedSection ? 'rotate-180' : ''}`} />
          Completed ({completedTasks.length})
        </button>
        {showCompletedSection && (
          <div className="space-y-2 mt-2">
            {completedTasks.slice(0, 5).map((task) => (
              <Card key={task.id} className={`p-3 border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)} opacity-60`}>
                <div className="flex items-center gap-2">
                  <Checkbox checked disabled className="mt-0" />
                  <span className="text-sm line-through text-muted-foreground truncate">{task.title}</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  })();

  const widgetMap: Record<HomeWidgetId, ReactNode> = {
    'daily-brief': dailyBriefWidget,
    'weekly-digest': weeklyDigestWidget,
    'unreconciled-inbox': unreconciledInboxWidget,
    'calendar-nudges': calendarNudgesWidget,
    'pre-meeting-nudge': preMeetingNudgeWidget,
    'filter-bar': filterBarWidget,
    'meetings-list': meetingsListWidget,
    'tasks-due-today': tasksDueTodayWidget,
    'tasks-due-this-week': tasksDueThisWeekWidget,
    'completed-tasks': completedTasksWidget,
  };

  return (
    <div className="p-3 md:p-5 max-w-screen-2xl mx-auto">
      {/* Header always renders — greeting + date */}
      <div className="mb-6">
        <h1 className="text-xl md:text-3xl font-bold text-foreground mb-1">{getGreeting(user.name)}</h1>
        <p className="text-sm md:text-base font-semibold text-primary/80 tracking-wide mb-3 md:mb-4">{getProminentDate()}</p>
        <FathomInboxSection />

        <div className="mb-6">
          <HomeQueue
            tasks={projectScopedTasks}
            onViewAll={() => window.dispatchEvent(new CustomEvent('navigate', { detail: 'tasks' }))}
          />
        </div>

        {/* Widgets render in user-configured order. When tasks-due-today and tasks-due-this-week
             are both enabled and adjacent, pair them into a 2-column grid. */}
        <div className="space-y-4">
          {(() => {
            const enabled = layout.filter((w) => w.enabled);
            const out: ReactNode[] = [];
            for (let i = 0; i < enabled.length; i++) {
              const w = enabled[i];
              const next = enabled[i + 1];
              const isPair =
                (w.id === 'tasks-due-today' && next?.id === 'tasks-due-this-week') ||
                (w.id === 'tasks-due-this-week' && next?.id === 'tasks-due-today');
              if (isPair) {
                out.push(
                  <div key={`${w.id}+${next!.id}`} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>{widgetMap[w.id]}</div>
                    <div>{widgetMap[next!.id]}</div>
                  </div>
                );
                i++; // skip the next, we just consumed it
              } else {
                out.push(<Fragment key={w.id}>{widgetMap[w.id]}</Fragment>);
              }
            }
            return out;
          })()}
        </div>

        {!hasContentWidget && (
          <EmptyState
            icon={LayoutGrid}
            title="Your home page is empty"
            description="Add at least one list widget (Meetings, Tasks Due Today, etc.) in Settings → Personalize → Home Layout to see your content."
            primaryAction={{
              label: 'Open Home Layout settings',
              onClick: () => {
                if (onGoToSettings) onGoToSettings();
                else window.dispatchEvent(new CustomEvent('navigate', { detail: 'settings' }));
              },
            }}
          />
        )}
      </div>

      {/* Create Task Dialog */}
      <Dialog open={showCreateTaskDialog} onOpenChange={(open) => {
        if (!open) {
          setNewTaskTitle('');
          setNewTaskDescription('');
          setNewTaskDueDate('');
          setNewTaskPriority('medium');
          setNewTaskCategory('');
          setNewTaskProject('');
        }
        setShowCreateTaskDialog(open);
      }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create New Task</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Task Name *</label>
              <Input
                placeholder="Enter task title..."
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && createTask()}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Description</label>
              <Textarea
                placeholder="Provide details..."
                value={newTaskDescription}
                onChange={(e) => setNewTaskDescription(e.target.value)}
                rows={3}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">When</label>
              <HorizonPicker value={newTaskDueDate} onChange={setNewTaskDueDate} />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Priority</label>
              <Select
                value={newTaskPriority}
                onValueChange={(v: Task['priority']) => setNewTaskPriority(v)}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Category</label>
              <Select value={newTaskCategory} onValueChange={setNewTaskCategory}>
                <SelectTrigger>
                  <SelectValue placeholder="Select category (optional)" />
                </SelectTrigger>
                <SelectContent>
                  {categories.length === 0 && (
                    <SelectItem value="_none" disabled>
                      No categories yet — add some in Settings
                    </SelectItem>
                  )}
                  {categories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.name}>
                      <div className="flex items-center gap-2">
                        <div className={`w-3 h-3 ${cat.color} rounded-full`} />
                        {cat.name}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Project</label>
              <Select value={newTaskProject} onValueChange={setNewTaskProject}>
                <SelectTrigger>
                  <SelectValue placeholder="Assign to project (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No project</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-3 pt-2">
              <Button onClick={createTask} className="flex-1" disabled={!newTaskTitle.trim()}>
                Create Task
              </Button>
              <Button variant="outline" onClick={() => setShowCreateTaskDialog(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
