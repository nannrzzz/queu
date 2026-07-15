/**
 * TaskDetailDrawer
 *
 * Slide-in view of a task that now supports a few inline edits.
 * Bigger edits still go through the full TaskFormDialog.
 */

import { useEffect, useRef, useState } from 'react';
import {
  X, Edit2, Trash2, Calendar, Flag, Tag, FolderOpen,
  User, Clock, Link, MessageSquare, Users, CheckCircle2, Circle, ArrowUpRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { TaskProgressCard } from './TaskProgressCard';
import { HorizonPicker } from './HorizonPicker';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import type { Task } from '@/store/types';

interface TaskDetailDrawerProps {
  task: Task | null;
  currentUserId: string;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleComplete?: (task: Task) => void;
  onOpenMeeting?: (meetingId: string) => void;
  onOpenInAllTasks?: () => void;
}

const PRIORITY_COLORS = {
  high: 'bg-destructive/15 text-destructive border-destructive/30',
  medium: 'bg-warning/15 text-warning border-warning/30',
  low: 'bg-success/15 text-success border-success/30',
};

const STATUS_COLORS: Record<Task['status'], string> = {
  requested: 'bg-warning/15 text-warning',
  backlog: 'bg-muted text-muted-foreground',
  'not-started': 'bg-muted text-muted-foreground',
  'in-progress': 'bg-info/15 text-info',
  completed: 'bg-success/15 text-success',
};

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-border/50 last:border-0">
      <div className="flex items-center gap-2 w-28 flex-shrink-0 text-muted-foreground/70">
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

export function TaskDetailDrawer({
  task,
  currentUserId,
  onClose,
  onEdit,
  onDelete,
  onToggleComplete,
  onOpenMeeting,
  onOpenInAllTasks,
}: TaskDetailDrawerProps) {
  const { updateTask } = useTaskStore();
  const { getMeeting } = useMeetingStore();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dueOpen, setDueOpen] = useState(false);
  const duePickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!dueOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (duePickerRef.current && !duePickerRef.current.contains(event.target as Node)) {
        setDueOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    return () => document.removeEventListener('mousedown', handleMouseDown);
  }, [dueOpen]);

  if (!task) return null;

  const overdue = task.dueDate ? isOverdue(task.dueDate) && task.status !== 'completed' : false;
  const displayDate = task.dueDate ? isoToDisplayLabel(task.dueDate) : null;
  const isCompleted = task.status === 'completed';
  const isCreator = task.user_id === currentUserId;
  const sourceMeeting = task.sourceMeetingId ? getMeeting(task.sourceMeetingId) : null;
  const legacyMeeting = !sourceMeeting && task.meetingId ? getMeeting(task.meetingId) : null;
  const linkedMeeting = sourceMeeting ?? legacyMeeting;
  const linkedMeetingId = linkedMeeting?.id ?? null;

  const handleOpenMeeting = () => {
    if (!linkedMeetingId || !onOpenMeeting) return;
    onClose();
    onOpenMeeting(linkedMeetingId);
  };

  const handleStatusChange = async (status: Task['status']) => {
    if (status === task.status) return;
    await updateTask(task.id, { status }, currentUserId);
    toast.success('Status updated');
  };

  const handlePriorityChange = async (priority: Task['priority']) => {
    if (priority === task.priority) return;
    await updateTask(task.id, { priority }, currentUserId);
    toast.success('Priority updated');
  };

  const handleDueDateChange = async (newIso: string) => {
    await updateTask(task.id, { dueDate: newIso }, currentUserId);
    toast.success('Due date updated');
    setDueOpen(false);
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm" onClick={onClose} />

      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md bg-card border-l border-border shadow-2xl flex flex-col">
        <div className="flex items-start justify-between p-5 border-b border-border/70">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            {onToggleComplete && (
              <button
                onClick={() => onToggleComplete(task)}
                className="mt-0.5 flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                title={isCompleted ? 'Mark incomplete' : 'Mark complete'}
              >
                {isCompleted
                  ? <CheckCircle2 className="w-5 h-5 text-success" />
                  : <Circle className="w-5 h-5" />
                }
              </button>
            )}
            <div className="flex-1 min-w-0">
              <h2 className={`text-base font-semibold leading-snug ${isCompleted ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                {task.title}
              </h2>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <Select value={task.priority} onValueChange={(value) => void handlePriorityChange(value as Task['priority'])}>
                  <SelectTrigger className={`h-7 w-auto rounded-full border-0 px-2.5 text-xs shadow-none focus:ring-0 ${PRIORITY_COLORS[task.priority]}`}>
                    <Flag className="w-2.5 h-2.5 mr-1" />
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={task.status} onValueChange={(value) => void handleStatusChange(value as Task['status'])}>
                  <SelectTrigger className={`h-7 w-auto rounded-full border-0 px-2.5 text-xs shadow-none focus:ring-0 ${STATUS_COLORS[task.status]}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="requested">Requested</SelectItem>
                    <SelectItem value="backlog">Backlog</SelectItem>
                    <SelectItem value="not-started">To Do</SelectItem>
                    <SelectItem value="in-progress">In Progress</SelectItem>
                    <SelectItem value="completed">Done</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="ml-2 p-1 rounded hover:bg-muted transition-colors flex-shrink-0">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-0">
          {task.description && (
            <div className="mb-4 p-3 bg-muted/40 rounded-lg">
              <p className="text-sm text-foreground/80 leading-relaxed">{task.description}</p>
            </div>
          )}

          {task.contextNote && (
            <div className="mb-4 p-3 bg-warning/10 border border-warning/20 rounded-lg">
              <p className="text-xs font-medium text-warning mb-1 flex items-center gap-1">
                <MessageSquare className="w-3 h-3" /> Context from {task.assignedBy?.name}
              </p>
              <p className="text-sm text-foreground/80">{task.contextNote}</p>
            </div>
          )}

          <div className="rounded-lg border border-border/50 overflow-hidden">
            <Row icon={<Calendar className="w-3.5 h-3.5" />} label="Due">
              <div className="relative inline-block" ref={duePickerRef}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDueOpen((open) => !open)}
                  className={`h-7 rounded-full px-2.5 text-xs border-border/70 ${overdue ? 'text-destructive font-medium' : 'text-foreground'}`}
                >
                  {task.dueDate
                    ? `${overdue ? '⚠ ' : ''}${displayDate ?? task.dueDate}`
                    : <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> Add due date</span>
                  }
                </Button>
                {dueOpen && (
                  <div className="absolute left-0 top-full mt-2 z-50 w-72 rounded-xl border border-border bg-card shadow-xl p-3">
                    <HorizonPicker value={task.dueDate} onChange={(value) => void handleDueDateChange(value)} />
                  </div>
                )}
              </div>
            </Row>

            {task.project && (
              <Row icon={<FolderOpen className="w-3.5 h-3.5" />} label="Project">
                <span className="text-sm text-foreground">{task.project}</span>
              </Row>
            )}

            {task.category && (
              <Row icon={<Tag className="w-3.5 h-3.5" />} label="Category">
                <Badge variant="outline" className="text-xs">{task.category}</Badge>
              </Row>
            )}

            {task.assignedBy?.name && (
              <Row icon={<User className="w-3.5 h-3.5" />} label="Created by">
                <div className="flex items-center gap-2">
                  <Avatar className="w-5 h-5">
                    <AvatarImage src={task.assignedBy.avatar} />
                    <AvatarFallback className="text-[9px]">{task.assignedBy.name?.[0]}</AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-foreground">{task.assignedBy.name}</span>
                </div>
              </Row>
            )}

            {task.taskAssignees && task.taskAssignees.length > 0 && task.assignmentMode && (
              <Row icon={<Users className="w-3.5 h-3.5" />} label="Assignees">
                <TaskProgressCard
                  assignees={task.taskAssignees}
                  mode={task.assignmentMode}
                  isCreator={isCreator}
                />
              </Row>
            )}

            {(!task.taskAssignees || task.taskAssignees.length === 0) && task.assignee && (
              <Row icon={<Users className="w-3.5 h-3.5" />} label="Assigned to">
                <div className="flex items-center gap-2">
                  <Avatar className="w-5 h-5">
                    <AvatarImage src={task.assignee.avatar} />
                    <AvatarFallback className="text-[9px]">{task.assignee.name?.[0]}</AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-foreground">{task.assignee.name}</span>
                </div>
              </Row>
            )}

            {(task.sourceMeetingId || task.meetingId) && (
              <Row icon={<Link className="w-3.5 h-3.5" />} label="From meeting">
                {linkedMeeting ? (
                  onOpenMeeting ? (
                    <button
                      type="button"
                      onClick={handleOpenMeeting}
                      className="inline-flex items-center gap-1 text-sm text-primary hover:underline hover:underline-offset-2 transition-colors"
                    >
                      <span>{linkedMeeting.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="text-sm text-muted-foreground">{linkedMeeting.title}</span>
                  )
                ) : (
                  <span className="text-sm text-muted-foreground">Linked meeting</span>
                )}
              </Row>
            )}

            {task.completedAt && (
              <Row icon={<CheckCircle2 className="w-3.5 h-3.5" />} label="Completed">
                <span className="text-sm text-muted-foreground">
                  {new Date(task.completedAt).toLocaleString()}
                </span>
              </Row>
            )}

            {task.updatedAt && (
              <Row icon={<Clock className="w-3.5 h-3.5" />} label="Updated">
                <span className="text-sm text-muted-foreground">
                  {new Date(task.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </span>
              </Row>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-border/70 space-y-2">
          {onOpenInAllTasks && (
            <Button
              variant="outline"
              className="w-full"
              onClick={onOpenInAllTasks}
            >
              <ArrowUpRight className="w-4 h-4 mr-2" />
              Open in All Tasks
            </Button>
          )}
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => onEdit(task)}>
              <Edit2 className="w-4 h-4 mr-2" />
              Edit Task
            </Button>

            {!confirmingDelete ? (
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive hover:bg-destructive/10 border-border"
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            ) : (
              <div className="flex gap-1">
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => { onDelete(task); setConfirmingDelete(false); }}
                >
                  Delete
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancel
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
