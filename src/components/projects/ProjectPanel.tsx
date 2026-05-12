import { useEffect, useState } from 'react';
import {
  ChevronDown, ChevronRight, FolderOpen, Calendar,
  CheckSquare, Clock, History, ChevronRight as NavArrow, LayoutGrid, LayoutList,
} from 'lucide-react';
import { ProjectMembersPanel } from '../ProjectMembersPanel';
import { Card } from '../ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { EmptyState } from '../ui/EmptyState';
import { KanbanBoard } from '../KanbanBoard';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { isoToDisplayLabel } from '@/lib/horizons';
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';
import { DbProject, formatMeetingWhen } from './projectUtils';
import { relativeLong } from '@/lib/relativeTime';

interface ProjectsPanelProps {
  project: DbProject;
  onMeetingSelect: (id: string) => void;
  defaultOpen?: boolean;
  workspaceId: string;
  isOwner: boolean;
  onProjectChanged?: () => void;
}

const TASK_VIEW_STORAGE_PREFIX = 'queu-project-';

function getTaskViewKey(projectId: string) {
  return `${TASK_VIEW_STORAGE_PREFIX}${projectId}-task-view`;
}

function getTasksExpandedKey(projectId: string) {
  return `${TASK_VIEW_STORAGE_PREFIX}${projectId}-tasks-expanded`;
}

export function ProjectPanel({ project, onMeetingSelect, defaultOpen = false, workspaceId, isOwner, onProjectChanged }: ProjectsPanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [taskView, setTaskView] = useState<'list' | 'kanban'>('list');
  const [taskViewHydrated, setTaskViewHydrated] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [tasksExpandedHydrated, setTasksExpandedHydrated] = useState(false);
  const { meetings } = useMeetingStore();
  const { tasks, toggleTaskStatus, updateTask } = useTaskStore();
  const { user } = useUserStore();

  useEffect(() => {
    const viewKey = getTaskViewKey(project.id);
    try {
      const stored = window.localStorage.getItem(viewKey);
      if (stored === 'list' || stored === 'kanban') {
        setTaskView(stored);
      }
    } catch {
      // ignore storage failures
    } finally {
      setTaskViewHydrated(true);
    }

    const expandedKey = getTasksExpandedKey(project.id);
    try {
      const stored = window.localStorage.getItem(expandedKey);
      setShowAllTasks(stored === 'true');
    } catch {
      // ignore storage failures
    } finally {
      setTasksExpandedHydrated(true);
    }
  }, [project.id]);

  useEffect(() => {
    if (!taskViewHydrated) return;
    try {
      window.localStorage.setItem(getTaskViewKey(project.id), taskView);
    } catch {
      // ignore storage failures
    }
  }, [project.id, taskView, taskViewHydrated]);

  useEffect(() => {
    if (!tasksExpandedHydrated) return;
    try {
      window.localStorage.setItem(getTasksExpandedKey(project.id), String(showAllTasks));
    } catch {
      // ignore storage failures
    }
  }, [project.id, showAllTasks, tasksExpandedHydrated]);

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

  const handleStatusChange = async (newStatus: DbProject['status']) => {
    if (newStatus === project.status) return;
    const { error } = await supabase
      .from('projects')
      .update({ status: newStatus })
      .eq('id', project.id);

    if (error) {
      toast.error('Failed to update status');
      return;
    }

    toast.success(`Marked as ${newStatus.replace('-', ' ')}`);
    onProjectChanged?.();
  };

  const visibleTasks = showAllTasks || projectTasks.length <= 6 ? projectTasks : projectTasks.slice(0, 6);

  return (
    <Card className="overflow-hidden relative pl-1">
      <div className={`absolute left-0 top-0 bottom-0 w-1 pointer-events-none ${project.color}`} />
      <div
        role="button"
        tabIndex={0}
        className="w-full flex items-center gap-4 p-5 hover:bg-muted/30 transition-colors text-left cursor-pointer"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
      >
        <div className={`w-10 h-10 ${project.color} rounded-lg flex items-center justify-center flex-shrink-0`}>
          <FolderOpen className="w-5 h-5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-foreground">{project.name}</span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="inline-flex"
                >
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
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" onClick={(e) => e.stopPropagation()}>
                <DropdownMenuItem onClick={() => void handleStatusChange('active')}>Active</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleStatusChange('on-hold')}>On Hold</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleStatusChange('completed')}>Completed</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {project.description && (
            <p className={`text-sm text-muted-foreground mt-0.5 ${open ? '' : 'line-clamp-2'}`}>{project.description}</p>
          )}
          <div className="flex items-center gap-3 mt-1 text-xs flex-wrap">
            <span className={`flex items-center gap-1 text-xs ${projectMeetings.length > 0 ? 'text-muted-foreground/60' : 'text-muted-foreground/40'}`}>
              <Calendar className="w-3 h-3" />
              {projectMeetings.length} meeting{projectMeetings.length !== 1 ? 's' : ''}
            </span>
            <span className={`flex items-center gap-1 text-xs ${projectTasks.length > 0 ? 'text-muted-foreground/60' : 'text-muted-foreground/40'}`}>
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
            <span className={`flex items-center gap-1 text-xs ${lastPastMeeting?.rawStart ? 'text-muted-foreground/60' : 'text-muted-foreground/40'}`}>
              <History className="w-3 h-3" />
              {lastPastMeeting?.rawStart ? `Last met: ${relativeLong(lastPastMeeting.rawStart)}` : 'Not met yet'}
            </span>
            <span className={`flex items-center gap-1 text-xs ${completedThisWeek > 0 ? 'text-green-500' : 'text-muted-foreground/40'}`}>
              <span>✓</span>
              {completedThisWeek} this week
            </span>
            <span className={`flex items-center gap-1 text-xs ${openBlockers > 0 ? 'text-amber-500' : 'text-muted-foreground/40'}`}>
              <span>⚠</span>
              {openBlockers} blocker{openBlockers !== 1 ? 's' : ''}
            </span>
          </div>
        </div>
        {open
          ? <ChevronDown className="w-5 h-5 text-muted-foreground/60 flex-shrink-0" />
          : <ChevronRight className="w-5 h-5 text-muted-foreground/60 flex-shrink-0" />}
      </div>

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
                            <Clock className="w-3 h-3" />{formatMeetingWhen(m.date, m.time)}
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
                        <p className="text-xs text-muted-foreground/60">{formatMeetingWhen(m.date, m.time)}</p>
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
                  {visibleTasks.map((task) => (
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
                    <button
                      onClick={() => setShowAllTasks((value) => !value)}
                      className="w-full text-center py-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showAllTasks ? 'Show less' : `Show all (${projectTasks.length})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="mt-6 pt-6 border-t border-border/40">
            <ProjectMembersPanel
              projectId={project.id}
              workspaceId={workspaceId}
              isOwner={isOwner}
            />
          </div>
        </div>
      )}
    </Card>
  );
}
