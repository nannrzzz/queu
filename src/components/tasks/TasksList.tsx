import { useEffect, useState } from 'react';
import { Calendar, MoreVertical, Edit, Trash2, ChevronDown, ChevronRight, CheckSquare, AlertCircle, Plus } from 'lucide-react';
import { Card } from '../ui/card';
import { Checkbox } from '../ui/checkbox';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { EmptyState } from '../ui/EmptyState';
import { DataState } from '../ui/DataState';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { horizonToIsoDate, isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { TaskProgressCard } from '../TaskProgressCard';
import type { Task } from '@/store/types';

const SECTION_KEYS = ['overdue', 'today', 'this-week', 'later', 'no-date', 'completed'] as const;
type SectionKey = typeof SECTION_KEYS[number];

function emptyCollapsedState(): Record<SectionKey, boolean> {
  return {
    overdue: false,
    today: false,
    'this-week': false,
    later: false,
    'no-date': false,
    completed: false,
  };
}

function formatCompletedLabel(iso: string): string {
  const completedDate = new Date(iso);
  if (Number.isNaN(completedDate.getTime())) return '';

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const completedDay = new Date(completedDate);
  completedDay.setHours(0, 0, 0, 0);

  const dayDiff = Math.round((today.getTime() - completedDay.getTime()) / 86400000);
  if (dayDiff === 0) return 'today';
  if (dayDiff === 1) return 'yesterday';

  return completedDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function TasksList({
  allTasks,
  filteredTasks,
  isLoaded = true,
  loadError = null,
  onRetry,
  isPersonal,
  workspaceId,
  bulkMode,
  selectedIds,
  onToggleSelect,
  onNewTask,
  onOpenDetail,
  onEdit,
  onDelete,
  onToggleComplete,
  expandedTaskId,
  onToggleExpanded,
  getTaskProjectLabel,
  getMeeting,
  userId,
  onMeetingSelect,
  getStatusColor,
  onStatusChange,
}: {
  allTasks: Task[];
  filteredTasks: Task[];
  isLoaded?: boolean;
  loadError?: string | null;
  onRetry?: () => void;
  isPersonal: boolean;
  workspaceId: string;
  bulkMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onNewTask: () => void;
  onOpenDetail: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleComplete: (task: Task) => void;
  expandedTaskId: string | null;
  onToggleExpanded: (taskId: string | null) => void;
  getTaskProjectLabel: (task: Task) => string | null;
  getMeeting: (meetingId: string) => { title: string } | undefined;
  userId: string;
  onMeetingSelect?: (meetingId: string) => void;
  getStatusColor: (status: string) => string;
  onStatusChange?: (taskId: string, status: Task['status']) => void;
}) {
  const [collapsedSections, setCollapsedSections] = useState<Record<SectionKey, boolean>>(emptyCollapsedState());

  useEffect(() => {
    if (!workspaceId) {
      setCollapsedSections(emptyCollapsedState());
      return;
    }
    try {
      const raw = window.localStorage.getItem(`queu:tasks-list-collapse:${workspaceId}`);
      if (!raw) {
        setCollapsedSections(emptyCollapsedState());
        return;
      }
      const parsed = JSON.parse(raw) as Partial<Record<SectionKey, boolean>>;
      setCollapsedSections({ ...emptyCollapsedState(), ...parsed });
    } catch {
      setCollapsedSections(emptyCollapsedState());
    }
  }, [workspaceId]);

  useEffect(() => {
    if (!workspaceId) return;
    try {
      window.localStorage.setItem(`queu:tasks-list-collapse:${workspaceId}`, JSON.stringify(collapsedSections));
    } catch {
      // ignore storage failures
    }
  }, [workspaceId, collapsedSections]);

  const todayIso = horizonToIsoDate('today');
  const weekEndIso = horizonToIsoDate('this-week');
  const openTasks = filteredTasks.filter((task) => task.status !== 'completed');
  const completedTasks = filteredTasks
    .filter((task) => task.status === 'completed')
    .sort((a, b) => {
      if (!a.completedAt && !b.completedAt) return 0;
      if (!a.completedAt) return 1;
      if (!b.completedAt) return -1;
      return new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime();
    });

  const buckets: Record<Exclude<SectionKey, 'completed'>, Task[]> = {
    overdue: [],
    today: [],
    'this-week': [],
    later: [],
    'no-date': [],
  };

  for (const task of openTasks) {
    const dueDate = task.dueDate;
    const isNoDate = !dueDate || dueDate === 'No due date' || !/^\d{4}-\d{2}-\d{2}/.test(dueDate);
    if (isNoDate) {
      buckets['no-date'].push(task);
      continue;
    }
    if (isOverdue(dueDate)) {
      buckets.overdue.push(task);
      continue;
    }
    if (todayIso && dueDate === todayIso) {
      buckets.today.push(task);
      continue;
    }
    if (weekEndIso && dueDate <= weekEndIso) {
      buckets['this-week'].push(task);
      continue;
    }
    buckets.later.push(task);
  }

  const sections: Array<{ key: SectionKey; label: string; tasks: Task[] }> = [
    { key: 'overdue', label: 'Overdue', tasks: buckets.overdue },
    { key: 'today', label: 'Today', tasks: buckets.today },
    { key: 'this-week', label: 'This Week', tasks: buckets['this-week'] },
    { key: 'later', label: 'Later', tasks: buckets.later },
    { key: 'no-date', label: 'No Date', tasks: buckets['no-date'] },
    { key: 'completed', label: 'Completed', tasks: completedTasks },
  ];

  const visibleSections = sections.filter((section) => section.tasks.length > 0);

  const renderTaskCard = (task: Task) => {
    const displayDate = isoToDisplayLabel(task.dueDate);
    const overdue = isOverdue(task.dueDate) && task.status !== 'completed';
    const selected = selectedIds.has(task.id);
    const completedLabel = task.completedAt ? formatCompletedLabel(task.completedAt) : '';

    return (
      <Card
        key={task.id}
        className={`bg-card rounded-xl p-4 shadow-sm border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)} transition-all duration-200 hover:shadow-md ${selected ? 'ring-2 ring-primary/50 bg-primary/5' : ''}`}
        onClick={() => {
          if (bulkMode) onToggleSelect(task.id);
          else onOpenDetail(task);
        }}
      >
        <div className="flex items-start gap-3">
          {bulkMode ? (
            <Checkbox
              checked={selected}
              onCheckedChange={() => onToggleSelect(task.id)}
              onClick={(e) => e.stopPropagation()}
              className="mt-1"
            />
          ) : (
            <Checkbox
              checked={task.status === 'completed'}
              onCheckedChange={() => onToggleComplete(task)}
              onClick={(e) => e.stopPropagation()}
              className="mt-1"
            />
          )}
          <div className="flex-1">
            <div className="flex items-start justify-between mb-2 gap-2">
              <h3
                className={`font-medium flex items-center gap-1 cursor-pointer ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (bulkMode) onToggleSelect(task.id);
                  else onOpenDetail(task);
                }}
              >
                {task.title}
                {task.description && (
                  expandedTaskId === task.id
                    ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                    : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/60 flex-shrink-0" />
                )}
              </h3>
              {!bulkMode && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="w-8 h-8 p-0 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onEdit(task)}>
                      <Edit className="w-4 h-4 mr-2" />
                      Edit Task
                    </DropdownMenuItem>
                    <DropdownMenuItem className="text-red-600" onClick={() => onDelete(task)}>
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete Task
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <div className="flex items-center gap-4 mb-2 flex-wrap">
              {task.taskAssignees && task.taskAssignees.length > 0 ? (
                <TaskProgressCard
                  assignees={task.taskAssignees}
                  mode={task.assignmentMode ?? 'shared'}
                  isCreator={task.user_id === userId}
                />
              ) : task.assignee ? (
                <div className="flex items-center gap-2">
                  <Avatar className="w-6 h-6">
                    <AvatarImage src={task.assignee.avatar} alt={task.assignee.name} />
                    <AvatarFallback>{task.assignee.name?.[0] ?? '?'}</AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-muted-foreground">{task.assignee.name}</span>
                </div>
              ) : null}
              <div className={`flex items-center gap-1 text-sm ${overdue ? 'text-red-500' : 'text-muted-foreground'}`}>
                {overdue ? <AlertCircle className="w-4 h-4" /> : <Calendar className="w-4 h-4" />}
                <span>{displayDate || 'No due date'}</span>
              </div>
              {onStatusChange ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => e.stopPropagation()}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors ${getStatusColor(task.status)}`}
                    >
                      <span>{task.status.replace('-', ' ')}</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatusChange(task.id, 'backlog');
                      }}
                    >
                      Backlog
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatusChange(task.id, 'not-started');
                      }}
                    >
                      To Do
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatusChange(task.id, 'in-progress');
                      }}
                    >
                      In Progress
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        onStatusChange(task.id, 'completed');
                      }}
                    >
                      Done
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <Badge variant="secondary" className={`text-xs ${getStatusColor(task.status)}`}>
                  {task.status.replace('-', ' ')}
                </Badge>
              )}
              {task.category && (
                <Badge variant="outline" className="text-xs">{task.category}</Badge>
              )}
              {getTaskProjectLabel(task) && (
                <Badge variant="outline" className="text-xs text-blue-600 border-blue-200">{getTaskProjectLabel(task)}</Badge>
              )}
            </div>
            {expandedTaskId === task.id && task.description && (
              <div className="mt-2 pt-2 border-t border-border/50 text-sm text-muted-foreground whitespace-pre-wrap">
                {task.description}
              </div>
            )}
            {task.status === 'completed' && completedLabel && (
              <p className="mt-1 text-xs text-muted-foreground">
                Completed {completedLabel}
              </p>
            )}
            {task.meetingId && getMeeting(task.meetingId) && (
              <button
                className="text-xs text-muted-foreground/60 hover:text-primary flex items-center gap-1 cursor-pointer mt-1"
                onClick={(e) => { e.stopPropagation(); onMeetingSelect?.(task.meetingId!); }}
              >
                <Calendar className="w-3 h-3" />
                From: {getMeeting(task.meetingId)?.title}
              </button>
            )}
          </div>
        </div>
      </Card>
    );
  };

  const renderSection = (key: SectionKey, label: string, tasks: Task[]) => {
    const collapsed = collapsedSections[key];
    return (
      <section key={key} className="space-y-2">
        <button
          type="button"
          onClick={() => setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }))}
          className="w-full flex items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:bg-muted/40 transition-colors"
        >
          <span className="flex items-center gap-1.5">
            {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            {label}
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] normal-case tracking-normal text-muted-foreground">
            {tasks.length}
          </span>
        </button>
        {!collapsed && <div className="space-y-3">{tasks.map(renderTaskCard)}</div>}
      </section>
    );
  };

  return (
    <DataState
      isLoaded={isLoaded}
      error={loadError}
      onRetry={onRetry}
      isEmpty={allTasks.length === 0}
      empty={(
        <div className="px-4 py-4 space-y-3">
          <EmptyState
            icon={CheckSquare}
            title="No tasks yet"
            description={isPersonal
              ? 'Keep your personal backlog moving. Try the / command palette and type "new task" to create one fast.'
              : 'Keep the team moving. Try the / command palette and type "new task" to create one fast.'}
            primaryAction={{ label: 'New Task', onClick: onNewTask, icon: Plus }}
            className="py-10"
          />
        </div>
      )}
    >
      <div className="px-4 py-4 space-y-3">
        {visibleSections.length === 0 ? (
          <p className="text-muted-foreground/60 text-sm text-center py-10">
            No tasks match your filters.
          </p>
        ) : (
          <>{visibleSections.map((section) => renderSection(section.key, section.label, section.tasks))}</>
        )}
      </div>
    </DataState>
  );
}
