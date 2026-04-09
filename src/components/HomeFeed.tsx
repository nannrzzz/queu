import { useState, useEffect, useRef } from 'react';
import { Calendar, Users, Plus, ChevronRight, ChevronDown, ChevronUp, Clock, User, AlertCircle, Repeat, X } from 'lucide-react';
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
import { supabase } from '@/lib/supabase';
import { HorizonPicker } from './HorizonPicker';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import type { Task } from '@/store/types';

interface HomeFeedProps {
  onMeetingSelect: (meetingId: string) => void;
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

export function HomeFeed({ onMeetingSelect }: HomeFeedProps) {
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
  const { tasks, addTask, toggleTaskStatus } = useTaskStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();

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
    async function loadCategoriesAndProjects() {
      const wsId = activeWorkspace?.id ?? 'default';
      const [catRes, projRes] = await Promise.all([
        supabase.from('categories').select('id, name, color').eq('workspace_id', wsId).order('name'),
        supabase.from('projects').select('id, name').eq('workspace_id', wsId).order('name'),
      ]);
      if (!catRes.error) setCategories((catRes.data ?? []) as Category[]);
      if (!projRes.error) setProjects((projRes.data ?? []) as {id: string, name: string}[]);
    }
    void loadCategoriesAndProjects();
  }, [activeWorkspace?.id]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const allMeetings = viewMode === 'upcoming' ? getUpcoming() : getPast();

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

  const visibleTasks = (() => {
    switch (filterMode) {
      case 'today':
        return tasks.filter((t) => {
          if (!t.dueDate) return false;
          return t.dueDate.slice(0, 10) <= todayStr;
        });
      case 'project': {
        if (!filterProjectId) return tasks;
        const projName = projects.find((p) => p.id === filterProjectId)?.name ?? '';
        return tasks.filter((t) => t.project === projName);
      }
      case 'custom':
        return tasks.filter((t) => {
          if (!t.dueDate) return false;
          const d = t.dueDate.slice(0, 10);
          return (!customFrom || d >= customFrom) && (!customTo || d <= customTo);
        });
      default:
        return tasks;
    }
  })();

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
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-xl md:text-3xl font-bold text-foreground mb-3 md:mb-4">{getGreeting(user.name)}</h1>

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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-8">
        {/* Meetings */}
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-foreground">
              {viewMode === 'upcoming' ? 'Upcoming Meetings' : 'Past Meetings'}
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
              <p className="text-muted-foreground text-sm py-4">
                {filterMode === 'today' ? 'No meetings today.' :
                 filterMode === 'project' ? 'No meetings for this project.' :
                 filterMode === 'custom' ? 'No meetings in this date range.' :
                 `No ${viewMode} meetings.`}
              </p>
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
                      </div>
                      <Badge
                        variant="secondary"
                        className={`${meeting.projectColor} text-white border-0`}
                      >
                        {meeting.project}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-muted-foreground" />
                      <div className="flex -space-x-2">
                        {meeting.attendees.map((a) => (
                          <Avatar key={a.id} className="w-6 h-6 border-2 border-card">
                            <AvatarImage src={a.avatar} alt={a.name} />
                            <AvatarFallback>{a.name[0]}</AvatarFallback>
                          </Avatar>
                        ))}
                        {meeting.additionalAttendees && (
                          <div className="w-6 h-6 bg-muted/70 border-2 border-card rounded-full flex items-center justify-center text-xs font-medium text-muted-foreground">
                            +{meeting.additionalAttendees}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted-foreground/60" />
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
            <Button size="sm" onClick={() => setShowCreateTaskDialog(true)}>
              <Plus className="w-4 h-4 mr-2" />Add Task
            </Button>
          </div>

          <div className="space-y-3">
            {visibleTasks.length === 0 && (
              <p className="text-muted-foreground/60 text-sm text-center py-6">
                {filterMode === 'today' ? 'No tasks due today.' :
                 filterMode === 'project' ? 'No tasks for this project.' :
                 filterMode === 'custom' ? 'No tasks in this date range.' :
                 'No tasks yet.'}
              </p>
            )}
            {visibleTasks.slice(0, 8).map((task) => (
              <Card
                key={task.id}
                className={`p-4 border-l-4 ${getPriorityColor(task.priority)} transition-all duration-200 hover:shadow-sm`}
              >
                <div className="flex items-start gap-3">
                  <Checkbox
                    checked={task.status === 'completed'}
                    onCheckedChange={() => void toggleTaskStatus(task.id, user.id)}
                    className="mt-1"
                  />
                  <div className="flex-1">
                    <h4
                      className={`font-medium mb-1 flex items-center gap-1 cursor-pointer ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}
                      onClick={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)}
                    >
                      {task.title}
                      {task.description && (
                        expandedTaskId === task.id
                          ? <ChevronUp className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                          : <ChevronDown className="w-3 h-3 text-muted-foreground/60 flex-shrink-0" />
                      )}
                    </h4>
                    {expandedTaskId === task.id && task.description && (
                      <p className="text-sm text-muted-foreground mb-2 whitespace-pre-wrap">{task.description}</p>
                    )}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <div className="flex items-center gap-1">
                        <User className="w-3 h-3" />
                        <span>{task.assignedBy.name}</span>
                      </div>
                      <div className={`flex items-center gap-1 ${isOverdue(task.dueDate) && task.status !== 'completed' ? 'text-red-500' : ''}`}>
                        {isOverdue(task.dueDate) && task.status !== 'completed'
                          ? <AlertCircle className="w-3 h-3" />
                          : <Clock className="w-3 h-3" />}
                        <span>{isoToDisplayLabel(task.dueDate)}</span>
                      </div>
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
            ))}
            {visibleTasks.length > 8 && (
              <p className="text-xs text-muted-foreground/60 text-center">
                +{visibleTasks.length - 8} more — go to All Tasks
              </p>
            )}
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
