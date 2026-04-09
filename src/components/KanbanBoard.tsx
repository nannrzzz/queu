import { useState, useEffect } from 'react';
import { Clock, AlertCircle, ChevronLeft, ChevronRight, User, Plus } from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { TaskFormDialog } from './TaskFormDialog';
import { KANBAN_COLUMNS, isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { useKanbanColumnsStore, useKanbanColumns, type KanbanColumn } from '@/store/useKanbanColumnsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import type { Task } from '@/store/types';

interface KanbanBoardProps {
  tasks: Task[];
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
}

// Map a KanbanColumn to the shape KanbanCard expects.
// We can't interpolate arbitrary Tailwind classes at runtime (purging), so we
// use a fixed border/header color palette keyed on the stored bg- class.
const COLOR_MAP: Record<string, { border: string; header: string }> = {
  'bg-gray-400':   { border: 'border-gray-400/40',   header: 'bg-gray-500/10 text-gray-400' },
  'bg-blue-400':   { border: 'border-blue-400/40',   header: 'bg-blue-500/10 text-blue-400' },
  'bg-indigo-400': { border: 'border-indigo-400/40', header: 'bg-indigo-500/10 text-indigo-400' },
  'bg-purple-400': { border: 'border-purple-400/40', header: 'bg-purple-500/10 text-purple-400' },
  'bg-pink-400':   { border: 'border-pink-400/40',   header: 'bg-pink-500/10 text-pink-400' },
  'bg-red-400':    { border: 'border-red-400/40',    header: 'bg-red-500/10 text-red-400' },
  'bg-orange-400': { border: 'border-orange-400/40', header: 'bg-orange-500/10 text-orange-400' },
  'bg-yellow-400': { border: 'border-yellow-400/40', header: 'bg-yellow-500/10 text-yellow-400' },
  'bg-green-400':  { border: 'border-green-400/40',  header: 'bg-green-500/10 text-green-400' },
  'bg-teal-400':   { border: 'border-teal-400/40',   header: 'bg-teal-500/10 text-teal-400' },
};

function toDisplayColumn(col: KanbanColumn) {
  const colors = COLOR_MAP[col.color] ?? { border: 'border-border', header: 'bg-muted text-muted-foreground' };
  return {
    id: col.status_key as Task['status'],
    label: col.name,
    color: colors.border,
    headerColor: colors.header,
  };
}

type DisplayColumn = { id: Task['status']; label: string; color: string; headerColor: string };

function KanbanCard({
  task,
  columnIndex,
  totalColumns,
  columns,
  onStatusChange,
  onTaskClick,
}: {
  task: Task;
  columnIndex: number;
  totalColumns: number;
  columns: DisplayColumn[];
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
}) {
  const displayDate = isoToDisplayLabel(task.dueDate);
  const overdue = isOverdue(task.dueDate);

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

export function KanbanBoard({ tasks, onStatusChange, onTaskClick }: KanbanBoardProps) {
  // Use a selector so this re-renders if currentWorkspaceId changes
  const workspaceId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId);
    return ws?.id ?? s.workspaces[0]?.id ?? '';
  });
  const { loadColumns } = useKanbanColumnsStore();
  const [addingStatus, setAddingStatus] = useState<Task['status'] | null>(null);

  useEffect(() => {
    if (workspaceId) void loadColumns(workspaceId);
  }, [workspaceId]);

  // Reactive — re-renders whenever columns change in the store
  const rawColumns = useKanbanColumns(workspaceId);
  // Deduplicate by status_key — guard against any legacy collisions
  const seenKeys = new Set<string>();
  const uniqueColumns = rawColumns.filter((c) => {
    if (seenKeys.has(c.status_key)) return false;
    seenKeys.add(c.status_key);
    return true;
  });
  // Only fall back to static defaults while the fetch is genuinely in-flight
  // (rawColumns is EMPTY_COLUMNS constant). Once loaded, always use DB columns.
  const columns = uniqueColumns.length > 0
    ? uniqueColumns.map(toDisplayColumn)
    : KANBAN_COLUMNS;

  return (
    <>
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
                <button
                  onClick={() => setAddingStatus(col.id as Task['status'])}
                  className="w-4 h-4 rounded-full flex items-center justify-center opacity-60 hover:opacity-100 hover:bg-black/10 transition-all"
                  title={`Add task to ${col.label}`}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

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
                  columns={columns}
                  onStatusChange={onStatusChange}
                  onTaskClick={onTaskClick}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
    <TaskFormDialog
      open={addingStatus !== null}
      onClose={() => setAddingStatus(null)}
      defaultStatus={addingStatus ?? undefined}
    />
    </>
  );
}
