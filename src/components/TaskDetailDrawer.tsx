/**
 * TaskDetailDrawer
 *
 * Read-only view of a task that slides in from the right.
 * Shows all task info. Edit button opens the existing edit dialog.
 * Used by GroupTodoList (list + kanban) and KanbanBoard standalone.
 */

import { useState } from 'react';
import {
  X, Edit2, Trash2, Calendar, Flag, Tag, FolderOpen,
  User, Clock, Link, MessageSquare, Users, CheckCircle2, Circle,
} from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { TaskProgressCard } from './TaskProgressCard';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import type { Task } from '@/store/types';

interface TaskDetailDrawerProps {
  task: Task | null;
  currentUserId: string;
  onClose: () => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
  onToggleComplete?: (task: Task) => void;
}

const PRIORITY_COLORS = {
  high:   'bg-red-500/15 text-red-500 border-red-500/30',
  medium: 'bg-yellow-500/15 text-yellow-600 dark:text-yellow-400 border-yellow-500/30',
  low:    'bg-green-500/15 text-green-600 dark:text-green-400 border-green-500/30',
};

const STATUS_LABELS: Record<string, string> = {
  'requested':   'Requested',
  'backlog':     'Backlog',
  'not-started': 'To Do',
  'in-progress': 'In Progress',
  'completed':   'Done',
};

const STATUS_COLORS: Record<string, string> = {
  'requested':   'bg-yellow-500/15 text-yellow-600',
  'backlog':     'bg-muted text-muted-foreground',
  'not-started': 'bg-muted text-muted-foreground',
  'in-progress': 'bg-blue-500/15 text-blue-500',
  'completed':   'bg-green-500/15 text-green-600',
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
}: TaskDetailDrawerProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (!task) return null;

  const overdue = task.dueDate ? isOverdue(task.dueDate) && task.status !== 'completed' : false;
  const displayDate = task.dueDate ? isoToDisplayLabel(task.dueDate) : null;
  const isCompleted = task.status === 'completed';
  const isCreator = task.user_id === currentUserId;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md bg-card border-l border-border shadow-2xl flex flex-col">

        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-border/70">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            {/* Completion toggle */}
            {onToggleComplete && (
              <button
                onClick={() => onToggleComplete(task)}
                className="mt-0.5 flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                title={isCompleted ? 'Mark incomplete' : 'Mark complete'}
              >
                {isCompleted
                  ? <CheckCircle2 className="w-5 h-5 text-green-500" />
                  : <Circle className="w-5 h-5" />
                }
              </button>
            )}
            <div className="flex-1 min-w-0">
              <h2 className={`text-base font-semibold leading-snug ${isCompleted ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
                {task.title}
              </h2>
              <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                <Badge className={`text-xs border ${PRIORITY_COLORS[task.priority]}`}>
                  <Flag className="w-2.5 h-2.5 mr-1" />
                  {task.priority}
                </Badge>
                <Badge className={`text-xs border-0 ${STATUS_COLORS[task.status]}`}>
                  {STATUS_LABELS[task.status] ?? task.status}
                </Badge>
              </div>
            </div>
          </div>
          <button onClick={onClose} className="ml-2 p-1 rounded hover:bg-muted transition-colors flex-shrink-0">
            <X className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-0">

          {/* Description */}
          {task.description && (
            <div className="mb-4 p-3 bg-muted/40 rounded-lg">
              <p className="text-sm text-foreground/80 leading-relaxed">{task.description}</p>
            </div>
          )}

          {/* Context note — shown to assignees */}
          {task.contextNote && (
            <div className="mb-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mb-1 flex items-center gap-1">
                <MessageSquare className="w-3 h-3" /> Context from {task.assignedBy?.name}
              </p>
              <p className="text-sm text-foreground/80">{task.contextNote}</p>
            </div>
          )}

          {/* Details rows */}
          <div className="rounded-lg border border-border/50 overflow-hidden">

            {displayDate && (
              <Row icon={<Calendar className="w-3.5 h-3.5" />} label="Due">
                <span className={`text-sm ${overdue ? 'text-red-500 font-medium' : 'text-foreground'}`}>
                  {overdue && '⚠ '}{displayDate}
                </span>
              </Row>
            )}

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

            {/* Multi-assignee progress */}
            {task.taskAssignees && task.taskAssignees.length > 0 && task.assignmentMode && (
              <Row icon={<Users className="w-3.5 h-3.5" />} label="Assignees">
                <TaskProgressCard
                  assignees={task.taskAssignees}
                  mode={task.assignmentMode}
                  isCreator={isCreator}
                />
              </Row>
            )}

            {/* Legacy single assignee */}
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

            {task.sourceMeetingId && (
              <Row icon={<Link className="w-3.5 h-3.5" />} label="From meeting">
                <span className="text-sm text-muted-foreground">Linked meeting</span>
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

        {/* Footer actions */}
        <div className="p-4 border-t border-border/70 flex gap-2">
          <Button
            className="flex-1"
            onClick={() => onEdit(task)}
          >
            <Edit2 className="w-4 h-4 mr-2" />
            Edit Task
          </Button>

          {!confirmingDelete ? (
            <Button
              variant="outline"
              size="sm"
              className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 border-border"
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
    </>
  );
}
