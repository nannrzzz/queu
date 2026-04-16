import { useState, useEffect, useRef } from 'react';
import { Calendar, Users, Plus, ChevronRight, ChevronDown, ChevronUp, Clock, User, AlertCircle, Repeat, X, Star } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Badge } from './ui/badge';
import { Checkbox } from './ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useWorkspaceVisibility } from '@/hooks/useWorkspaceVisibility';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { useEventLabel } from '@/hooks/useEventLabel';
import { supabase } from '@/lib/supabase';
import { HorizonPicker } from './HorizonPicker';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import type { Task } from '@/store/types';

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
        <AvatarFallback className="text-[9px]">{attendee.name[0]}</AvatarFallback>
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
import type { Task } from '@/store/types';

interface HomeFeedProps {
  onMeetingSelect: (meetingId: string) => void;
  calendarError?: string | null;
  hasGoogleToken?: boolean;
  onGoToSettings?: () => void;
}

interface Category {
  id: string;
  name: string;
  color: string;
}

function getGreeting(name: string): string {
  const hour = new Date().getHours();
  const first = name.split(' ')[0];
  if (hour < 12) return `Good morning, ${first}! 👋`;
  if (hour < 17) return `Good afternoon, ${first}! 👋`;
  return `Good evening, ${first}! 👋`;
}

function getProminentDate(): string {
  const now = new Date();
  return now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export function HomeFeed({ onMeetingSelect, calendarError, hasGoogleToken, onGoToSettings }: HomeFeedProps) {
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

  const { meetings: allStoreMeetings, getUpcoming, getPast, getMeeting } = useMeetingStore();
  const { tasks, addTask, toggleTaskStatus, updateTask } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const { canSeeAll } = useWorkspaceVisibility(activeWorkspace?.id);
  const { confettiOnComplete, pinnedTaskIds, pinTask, unpinTask } = usePreferencesStore();
  const { singular: eventSingular, plural: eventPlural } = useEventLabel();
  const [inlineDateTaskId, setInlineDateTaskId] = useState<string | null>(null);
  const [inlineDateDraft, setInlineDateDraft] = useState<string>('');
  const [showCompletedSection, setShowCompletedSection] = useState(false);
  const [completedPulse, setCompletedPulse] = useState<string | null>(null);

  // ─── Pre-meeting nudge ──────────────────────────────────────────────────────
  const [nudgeMeetingId, setNudgeMeetingId] = useState<string | null>(null);
  const [nudgeMinutes, setNudgeMinutes] = useState(0);
  const dismissedRef = useRef<Set<string>>(new Set());

  const checkNudge = () => {
    const now = Date.now();
    const soonest = allStoreMeetings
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

  useEffect(() => {
    checkNudge();
    const interval = setInterval(checkNudge, 60_000);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allStoreMeetings]);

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

  const todayStr = new Date().toISOString().slice(0, 10);
  // For members (not admin/owner): only show meetings they attend, tasks assigned to them
  const rawMeetings = viewMode === 'upcoming' ? getUpcoming() : getPast();
  const allMeetings = canSeeAll
    ? rawMeetings
    : rawMeetings.filter((m) =>
        m.attendees.some((a) => a.name.toLowerCase() === user.name.toLowerCase())
      );

  const meetings = (() => {
    switch (filterMode) {
      case 'today':
        return allMeetings.filter((m) => {
          const d = m.rawStart ? m.rawStart.slice(0, 10) : '';
          return d === todayStr;
        });
      case 'project':
        return filterProjectId
          ? allMeetings.filter((m) => m.projectId === filterProjectId)
          : allMeetings;
      case 'custom':
        return allMeetings.filter((m) => {
          const d = m.rawStart ? m.rawStart.slice(0, 10) : '';
          if (!d) return false;
          return (!customFrom || d >= customFrom) && (!customTo || d <= customTo);
        });
      default:
        return allMeetings;
    }
  })();

  // Base task list — members only see tasks assigned to them
  const memberVisibleTasks = canSeeAll
    ? tasks
    : tasks.filter((t) =>
        t.assignee?.name?.toLowerCase() === user.name.toLowerCase() ||
        t.assignedBy?.name?.toLowerCase() === user.name.toLowerCase()
      );

  const visibleTasks = (() => {
    switch (filterMode) {
      case 'today':
        return memberVisibleTasks.filter((t) => {
          if (!t.dueDate) return false;
          return t.dueDate.slice(0, 10) <= todayStr;
        });
      case 'project': {
        if (!filterProjectId) return memberVisibleTasks;
        const projName = projects.find((p) => p.id === filterProjectId)?.name ?? '';
        return memberVisibleTasks.filter((t) => t.project === projName);
      }
      case 'custom':
        return memberVisibleTasks.filter((t) => {
          if (!t.dueDate) return false;
          const d = t.dueDate.slice(0, 10);
          return (!customFrom || d >= customFrom) && (!customTo || d <= customTo);
        });
      default:
        return memberVisibleTasks;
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

  const overdueTasks = tasks.filter((t) => {
    if (t.status === 'completed') return false;
    if (!t.dueDate || t.dueDate === 'No due date') return false;
    if (!/^\d{4}-\d{2}-\d{2}/.test(t.dueDate)) return false;
    return t.dueDate.slice(0, 10) < todayStr;
  });

  const snoozeAllOverdue = () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const newDate = tomorrow.toISOString().slice(0, 10);
    overdueTasks.forEach((t) => void updateTask(t.id, { dueDate: newDate }, user.id));
  };

  const handleToggleTask = (taskId: string) => {
    void toggleTaskStatus(taskId, user.id);
    if (confettiOnComplete) {
      setCompletedPulse(taskId);
      setTimeout(() => setCompletedPulse(null), 600);
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return 'border-l-red-500';
      case 'medium': return 'border-l-yellow-500';
      default: return 'border-l-green-500';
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

  return (
    <div className="p-4 md:p-6 max-w-screen-2xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-xl md:text-3xl font-bold text-foreground mb-1">{getGreeting(user.name)}</h1>
        <p className="text-sm md:text-base font-semibold text-primary/80 tracking-wide mb-3 md:mb-4">{getProminentDate()}</p>

        {/* Google Calendar connect nudge — shown when calendar not connected */}
        {!hasGoogleToken && (
          <div className="flex items-center justify-between gap-3 mb-4 px-4 py-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-base flex-shrink-0">📅</span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-blue-600 dark:text-blue-400">Connect Google Calendar</p>
                <p className="text-xs text-muted-foreground">Sync your meetings automatically — takes 10 seconds.</p>
              </div>
            </div>
            <button
              onClick={() => onGoToSettings?.()}
              className="flex-shrink-0 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-500/15 hover:bg-blue-500/25 px-3 py-1.5 rounded-lg transition-colors"
            >
              Connect →
            </button>
          </div>
        )}

        {/* Calendar error nudge */}
        {hasGoogleToken && calendarError && (
          <div className="flex items-center justify-between gap-3 mb-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-base flex-shrink-0">⚠️</span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">Calendar sync issue</p>
                <p className="text-xs text-muted-foreground truncate">{calendarError}</p>
              </div>
            </div>
            <button
              onClick={() => onGoToSettings?.()}
              className="flex-shrink-0 text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 rounded-lg transition-colors"
            >
              Fix →
            </button>
          </div>
        )}

        {/* Pre-meeting nudge */}
        {nudgeMeeting && (
          <div className="flex items-center justify-between gap-3 mb-4 px-4 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400">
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
        )}

        {/* Filter bar */}
        <div className="overflow-x-auto -mx-6 px-6">
          <div className="flex gap-2 pb-1">
            {(['today', 'project', 'all', 'custom'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setFilterMode(mode)}
                className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors flex-shrink-0 ${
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
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6">
        {/* Meetings */}
        <div className="lg:col-span-2 xl:col-span-3 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-foreground">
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

          <div className="space-y-4">
            {meetings.length === 0 && (
              <div className="py-4 space-y-2">
                <p className="text-muted-foreground text-sm">
                  {filterMode === 'today' ? `No ${eventPlural.toLowerCase()} today.` :
                   filterMode === 'project' ? `No ${eventPlural.toLowerCase()} for this project.` :
                   filterMode === 'custom' ? `No ${eventPlural.toLowerCase()} in this date range.` :
                   `No ${viewMode} ${eventPlural.toLowerCase()}.`}
                </p>
                <button
                  onClick={() => window.dispatchEvent(new CustomEvent('open-create-meeting'))}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  + Add {eventSingular}
                </button>
              </div>
            )}
            {meetings.map((meeting) => (
              <Card
                key={meeting.id}
                className="p-4 md:p-6 cursor-pointer hover:shadow-md transition-shadow active:opacity-80"
                onClick={() => onMeetingSelect(meeting.id)}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <h3 className="font-medium text-foreground">{meeting.title}</h3>
                      {meeting.isPast
                        ? <Badge className="text-xs bg-purple-100 text-purple-700 border-0">Debrief</Badge>
                        : <Badge className="text-xs bg-blue-100 text-blue-700 border-0">Prep</Badge>
                      }
                      {meeting.recurrence && meeting.recurrence !== 'none' && (
                        <Badge className="text-xs bg-muted text-muted-foreground border-0 flex items-center gap-1">
                          <Repeat className="w-3 h-3" />
                          {meeting.recurrence.charAt(0).toUpperCase() + meeting.recurrence.slice(1)}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground mb-3">
                      <div className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        <span>{meeting.date} • {meeting.time}</span>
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
                            allTasks={tasks}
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
                        className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 transition-colors border border-blue-500/20"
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
        </div>

        {/* Tasks */}
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-foreground">
              {filterMode === 'today' ? 'Due Today' : filterMode === 'all' ? 'All Tasks' : 'Tasks'}
            </h2>
            <div className="flex items-center gap-2">
              {overdueTasks.length > 0 && (
                <button
                  onClick={snoozeAllOverdue}
                  title="Push all overdue tasks to tomorrow"
                  className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline"
                >
                  Snooze overdue +1d
                </button>
              )}
              <Button size="sm" onClick={() => setShowCreateTaskDialog(true)}>
                <Plus className="w-4 h-4 mr-2" />Add Task
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {(() => {
              const activeTasks = visibleTasks.filter((t) => t.status !== 'completed');
              if (activeTasks.length === 0) return (
                <div className="text-center py-6 space-y-2">
                  <p className="text-muted-foreground/60 text-sm">
                    {filterMode === 'today' ? 'No tasks due today.' :
                     filterMode === 'project' ? 'No tasks for this project.' :
                     filterMode === 'custom' ? 'No tasks in this date range.' :
                     'No tasks yet.'}
                  </p>
                  <button onClick={() => setShowCreateTaskDialog(true)} className="text-xs font-semibold text-primary hover:underline">+ Add Task</button>
                </div>
              );
              return null;
            })()}
            {[...visibleTasks].filter((t) => t.status !== 'completed').sort((a, b) => {
              const aP = pinnedTaskIds.includes(a.id) ? 0 : 1;
              const bP = pinnedTaskIds.includes(b.id) ? 0 : 1;
              return aP - bP;
            }).slice(0, 8).map((task) => {
              const isPinnedTask = pinnedTaskIds.includes(task.id);
              return (
              <Card
                key={task.id}
                className={`p-4 border-l-4 ${getPriorityColor(task.priority)} transition-all duration-200 hover:shadow-sm group ${
                  isPinnedTask ? 'ring-1 ring-primary/20' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="relative mt-1">
                    <Checkbox
                      checked={task.status === 'completed'}
                      onCheckedChange={() => handleToggleTask(task.id)}
                      className={completedPulse === task.id ? 'scale-125 transition-transform duration-150' : 'transition-transform duration-150'}
                    />
                    {completedPulse === task.id && (
                      <span className="absolute inset-0 rounded-sm animate-ping bg-green-400/40 pointer-events-none" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start gap-1 mb-1">
                      <h4
                        className={`font-medium flex items-center gap-1 cursor-pointer flex-1 min-w-0 ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}
                        onClick={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)}
                      >
                        {isPinnedTask && <Star className="w-3 h-3 text-amber-400 flex-shrink-0 fill-amber-400" />}
                        <span className="truncate">{task.title}</span>
                        {task.description && (
                          expandedTaskId === task.id
                            ? <ChevronUp className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                            : <ChevronDown className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                        )}
                      </h4>
                      {/* Pin button — visible on hover */}
                      <button
                        onClick={() => isPinnedTask ? unpinTask(task.id) : pinTask(task.id)}
                        className={`p-0.5 rounded flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity ${
                          isPinnedTask ? 'text-amber-400' : 'text-muted-foreground/30 hover:text-amber-400'
                        }`}
                        title={isPinnedTask ? 'Unpin' : 'Pin to top'}
                      >
                        <Star className={`w-3.5 h-3.5 ${isPinnedTask ? 'fill-amber-400' : ''}`} />
                      </button>
                    </div>
                    {expandedTaskId === task.id && task.description && (
                      <p className="text-sm text-muted-foreground mb-2 whitespace-pre-wrap">{task.description}</p>
                    )}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <div className="flex items-center gap-1">
                        <User className="w-3 h-3" />
                        <span>{task.assignedBy.name}</span>
                      </div>
                      {/* Inline date edit */}
                      {inlineDateTaskId === task.id ? (
                        <div className="flex-1 w-full" onClick={(e) => e.stopPropagation()}>
                          <HorizonPicker
                            value={inlineDateDraft}
                            onChange={setInlineDateDraft}
                          />
                          <div className="flex gap-2 mt-2">
                            <button
                              onClick={() => {
                                void updateTask(task.id, { dueDate: inlineDateDraft }, user.id);
                                setInlineDateTaskId(null);
                              }}
                              className="text-xs font-semibold text-primary hover:underline"
                            >Save</button>
                            <button
                              onClick={() => setInlineDateTaskId(null)}
                              className="text-xs text-muted-foreground hover:underline"
                            >Cancel</button>
                          </div>
                        </div>
                      ) : (
                        <button
                          className={`flex items-center gap-1 hover:text-primary transition-colors ${
                            isOverdue(task.dueDate) && task.status !== 'completed' ? 'text-red-500' : ''
                          }`}
                          onClick={() => { setInlineDateTaskId(task.id); setInlineDateDraft(task.dueDate); }}
                          title="Click to change due date"
                        >
                          {isOverdue(task.dueDate) && task.status !== 'completed'
                            ? <AlertCircle className="w-3 h-3" />
                            : <Clock className="w-3 h-3" />}
                          <span>{isoToDisplayLabel(task.dueDate)}</span>
                        </button>
                      )}
                      {task.category && (
                        <Badge variant="outline" className="text-xs">{task.category}</Badge>
                      )}
                    </div>
                    {task.meetingId && getMeeting(task.meetingId) && (
                      <button
                        className="text-xs text-muted-foreground/60 hover:text-primary flex items-center gap-1 cursor-pointer mt-1"
                        onClick={(e) => { e.stopPropagation(); onMeetingSelect(task.meetingId!); }}
                      >
                        <Calendar className="w-3 h-3" />
                        From: {getMeeting(task.meetingId)?.title}
                      </button>
                    )}
                  </div>
                </div>
              </Card>
            );})}
            {visibleTasks.filter((t) => t.status !== 'completed').length > 8 && (
              <p className="text-xs text-muted-foreground/60 text-center">
                +{visibleTasks.filter((t) => t.status !== 'completed').length - 8} more — go to All Tasks
              </p>
            )}

            {/* Completed tasks section */}
            {(() => {
              const completedTasks = visibleTasks.filter((t) => t.status === 'completed');
              if (completedTasks.length === 0) return null;
              return (
                <div className="pt-2">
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
                        <Card key={task.id} className="p-3 border-l-4 border-l-muted opacity-60">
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
            })()}
          </div>
        </div>
      </div>

      {/* Create Task Dialog */}
      <Dialog open={showCreateTaskDialog} onOpenChange={setShowCreateTaskDialog}>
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
