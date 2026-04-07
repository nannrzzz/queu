import { useState } from 'react';
import { Clock, AlertCircle, ChevronLeft, ChevronRight, User, Plus, X } from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Input } from './ui/input';
import { KANBAN_COLUMNS, isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import type { Task } from '@/store/types';

interface KanbanBoardProps {
  tasks: Task[];
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
  onQuickAdd?: (title: string, status: Task['status']) => void;
}

function KanbanCard({
  task,
  columnIndex,
  totalColumns,
  onStatusChange,
  onTaskClick,
}: {
  task: Task;
  columnIndex: number;
  totalColumns: number;
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
}) {
  const displayDate = isoToDisplayLabel(task.dueDate);
  const overdue = isOverdue(task.dueDate);
  const columns = KANBAN_COLUMNS;

  const movePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (columnIndex === 0) return;
    onStatusChange(task.id, columns[columnIndex - 1].id);
  };

  const moveNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (columnIndex === totalColumns - 1) return;
    onStatusChange(task.id, columns[columnIndex + 1].id);
  };

  const priorityDot = {
    high: 'bg-red-400',
    medium: 'bg-yellow-400',
    low: 'bg-green-400',
  }[task.priority];

  return (
    <Card
      className="p-3 bg-card shadow-sm hover:shadow-md transition-shadow cursor-pointer group"
      onClick={() => onTaskClick?.(task)}
    >
      {/* Priority dot + title */}
      <div className="flex items-start gap-2 mb-2">
        <div className={`w-2 h-2 ${priorityDot} rounded-full flex-shrink-0 mt-1.5`} />
        <p className={`text-sm font-medium leading-snug flex-1 ${
          task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'
        }`}>
          {task.title}
        </p>
      </div>

      {/* Category */}
      {task.category && (
        <Badge variant="outline" className="text-xs mb-2">{task.category}</Badge>
      )}

      {/* Due date */}
      {task.dueDate && task.dueDate !== 'No due date' && displayDate !== 'No due date' && (
        <div className={`flex items-center gap-1 text-xs mb-2 ${
          overdue && task.status !== 'completed' ? 'text-red-500' : 'text-muted-foreground/60'
        }`}>
          {overdue && task.status !== 'completed'
            ? <AlertCircle className="w-3 h-3" />
            : <Clock className="w-3 h-3" />}
          {displayDate}
        </div>
      )}

      {/* Assignee + move controls */}
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-1">
          {task.assignee ? (
            <Avatar className="w-5 h-5">
              <AvatarImage src={task.assignee.avatar} alt={task.assignee.name} />
              <AvatarFallback className="text-[9px]">{task.assignee.name[0]}</AvatarFallback>
            </Avatar>
          ) : (
            <User className="w-3.5 h-3.5 text-muted-foreground/40" />
          )}
          {task.assignee && (
            <span className="text-xs text-muted-foreground/60">{task.assignee.name}</span>
          )}
        </div>

        {/* Move arrows — visible on hover */}
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          {columnIndex > 0 && (
            <button
              onClick={movePrev}
              className="p-0.5 rounded hover:bg-muted text-muted-foreground/60 hover:text-foreground/80"
              title={`Move to ${columns[columnIndex - 1].label}`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          )}
          {columnIndex < totalColumns - 1 && (
            <button
              onClick={moveNext}
              className="p-0.5 rounded hover:bg-muted text-muted-foreground/60 hover:text-foreground/80"
              title={`Move to ${columns[columnIndex + 1].label}`}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}

export function KanbanBoard({ tasks, onStatusChange, onTaskClick, onQuickAdd }: KanbanBoardProps) {
  const columns = KANBAN_COLUMNS;
  const [addingToCol, setAddingToCol] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const handleQuickAdd = (colId: string) => {
    if (!newTaskTitle.trim()) { setAddingToCol(null); return; }
    onQuickAdd?.(newTaskTitle.trim(), colId as Task['status']);
    setNewTaskTitle('');
    setAddingToCol(null);
  };

  return (
    <div className="flex gap-4 overflow-x-auto pb-4 min-h-64">
      {columns.map((col, colIndex) => {
        const colTasks = tasks.filter((t) => t.status === col.id);
        return (
          <div key={col.id} className="flex-shrink-0 w-64">
            {/* Column header */}
            <div className={`flex items-center justify-between px-3 py-2 rounded-t-lg mb-2 ${col.headerColor}`}>
              <span className="text-xs font-semibold uppercase tracking-wide">
                {col.label}
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold opacity-60">{colTasks.length}</span>
                {onQuickAdd && (
                  <button
                    onClick={() => { setAddingToCol(col.id); setNewTaskTitle(''); }}
                    className="w-4 h-4 rounded-full flex items-center justify-center opacity-60 hover:opacity-100 hover:bg-black/10 transition-all"
                    title={`Add task to ${col.label}`}
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Inline quick-add input */}
            {addingToCol === col.id && (
              <div className="flex items-center gap-1 mb-2">
                <Input
                  autoFocus
                  placeholder="Task title…"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleQuickAdd(col.id);
                    if (e.key === 'Escape') { setAddingToCol(null); setNewTaskTitle(''); }
                  }}
                  className="h-8 text-sm"
                />
                <button onClick={() => handleQuickAdd(col.id)} className="p-1 rounded hover:bg-muted text-primary">
                  <Plus className="w-4 h-4" />
                </button>
                <button onClick={() => { setAddingToCol(null); setNewTaskTitle(''); }} className="p-1 rounded hover:bg-muted text-muted-foreground">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Cards */}
            <div className={`space-y-2 min-h-20 p-2 rounded-b-lg border-2 border-dashed ${col.color} bg-muted/20`}>
              {colTasks.length === 0 && (
                <p className="text-xs text-muted-foreground/40 text-center pt-4">Empty</p>
              )}
              {colTasks.map((task) => (
                <KanbanCard
                  key={task.id}
                  task={task}
                  columnIndex={colIndex}
                  totalColumns={columns.length}
                  onStatusChange={onStatusChange}
                  onTaskClick={onTaskClick}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
