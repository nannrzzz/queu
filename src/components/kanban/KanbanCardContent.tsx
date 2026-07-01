import { Clock, AlertCircle, ChevronLeft, ChevronRight, User, Trash2, CheckSquare, Square, FolderOpen } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { TaskProgressCard } from '../TaskProgressCard';
import type { Task } from '@/store/types';
import type { DisplayColumn } from './kanbanCollision';

export interface KanbanCardContentProps {
  task: Task;
  projectLabel?: string | null;
  columnIndex: number;
  totalColumns: number;
  columns: DisplayColumn[];
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
  onDelete: (task: Task) => void;
  onPriorityChange: (taskId: string, priority: Task['priority']) => void;
  currentUserId: string;
  bulkMode: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  isDragging?: boolean;
}

export function KanbanCardContent({
  task,
  projectLabel,
  columnIndex,
  totalColumns,
  columns,
  onStatusChange,
  onTaskClick,
  onDelete,
  onPriorityChange,
  currentUserId,
  bulkMode,
  selected,
  onToggleSelect,
  isDragging = false,
}: KanbanCardContentProps) {
  const displayDate = isoToDisplayLabel(task.dueDate);
  const overdue = isOverdue(task.dueDate);

  const movePrev = (e: MouseEvent) => {
    e.stopPropagation();
    if (columnIndex === 0) return;
    onStatusChange(task.id, columns[columnIndex - 1].id);
  };

  const moveNext = (e: MouseEvent) => {
    e.stopPropagation();
    if (columnIndex === totalColumns - 1) return;
    onStatusChange(task.id, columns[columnIndex + 1].id);
  };

  const cyclePriority = (e: MouseEvent) => {
    e.stopPropagation();
    const next: Task['priority'] = task.priority === 'low' ? 'medium' : task.priority === 'medium' ? 'high' : 'low';
    onPriorityChange(task.id, next);
  };

  const priorityDot = { high: 'bg-red-400', medium: 'bg-yellow-400', low: 'bg-green-400' }[task.priority];
  const priorityLabel = { high: 'High', medium: 'Medium', low: 'Low' }[task.priority];

  const handleCardClick = () => {
    if (bulkMode) onToggleSelect(task.id);
    else onTaskClick?.(task);
  };

  return (
    <Card
      className={`p-3 bg-card shadow-sm transition-all cursor-pointer group border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)} ${
        isDragging ? 'opacity-50 rotate-1 shadow-xl' : 'hover:shadow-md'
      } ${selected ? 'ring-2 ring-primary' : ''}`}
      onClick={handleCardClick}
    >
      <div className="flex items-start gap-2 mb-2">
        {bulkMode ? (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleSelect(task.id); }}
            className="mt-0.5 flex-shrink-0 text-primary"
          >
            {selected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-muted-foreground/40" />}
          </button>
        ) : (
          <button
            onClick={cyclePriority}
            title={`Priority: ${priorityLabel} — click to change`}
            className={`w-2.5 h-2.5 ${priorityDot} rounded-full flex-shrink-0 mt-1.5 hover:opacity-70 transition-opacity`}
          />
        )}
        <p className={`text-sm font-medium leading-snug flex-1 ${task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'}`}>
          {task.title}
        </p>
      </div>

      {projectLabel && (
        <div className="flex items-center gap-1 mb-1.5">
          <FolderOpen className="w-3 h-3 text-primary/60" />
          <span className="text-[10px] font-medium text-primary/70 truncate max-w-[140px]">{projectLabel}</span>
        </div>
      )}

      {task.category && (
        <Badge variant="outline" className="text-xs mb-2">{task.category}</Badge>
      )}

      {task.dueDate && task.dueDate !== 'No due date' && displayDate !== 'No due date' && (
        <div className={`flex items-center gap-1 text-xs mb-2 ${overdue && task.status !== 'completed' ? 'text-red-500' : 'text-muted-foreground/60'}`}>
          {overdue && task.status !== 'completed' ? <AlertCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
          {displayDate}
        </div>
      )}

      {task.taskAssignees && task.taskAssignees.length > 0 && task.assignmentMode && (
        <TaskProgressCard
          assignees={task.taskAssignees}
          mode={task.assignmentMode}
          isCreator={task.user_id === currentUserId}
        />
      )}

      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-1">
          {(!task.taskAssignees || task.taskAssignees.length === 0) && task.assignee ? (
            <>
              <Avatar className="w-5 h-5">
                <AvatarImage src={task.assignee.avatar} alt={task.assignee.name} />
                <AvatarFallback className="text-[9px]">{task.assignee.name?.[0] ?? '?'}</AvatarFallback>
              </Avatar>
              <span className="text-xs text-muted-foreground/60">{task.assignee.name}</span>
            </>
          ) : (!task.taskAssignees || task.taskAssignees.length === 0) ? (
            <User className="w-3.5 h-3.5 text-muted-foreground/40" />
          ) : null}
        </div>

        {!bulkMode && (
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
            {columnIndex > 0 && (
              <button
                onClick={movePrev}
                className="p-0.5 rounded hover:bg-muted text-muted-foreground/60 hover:text-foreground/80"
                title={`Move to ${columns[columnIndex - 1].label}`}
                aria-label={`Move to ${columns[columnIndex - 1].label}`}
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {columnIndex < totalColumns - 1 && (
              <button
                onClick={moveNext}
                className="p-0.5 rounded hover:bg-muted text-muted-foreground/60 hover:text-foreground/80"
                title={`Move to ${columns[columnIndex + 1].label}`}
                aria-label={`Move to ${columns[columnIndex + 1].label}`}
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(task); }}
              className="p-0.5 rounded hover:bg-destructive/10 text-muted-foreground/40 hover:text-destructive transition-colors"
              title="Delete task"
              aria-label="Delete task"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}
