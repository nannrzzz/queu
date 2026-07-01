import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DisplayColumn } from './kanbanCollision';
import type { Task } from '@/store/types';
import type { KanbanColumn as KanbanColumnConfig } from '@/store/useKanbanColumnsStore';
import { useIsWorkspaceOwner } from '@/hooks/useWorkspaceRole';
import { SortableKanbanCard } from './SortableKanbanCard';
import { ColumnHeaderMenu } from './ColumnHeaderMenu';

function DroppableColumnZone({ statusKey, children, isOver }: { statusKey: string; children: ReactNode; isOver: boolean }) {
  const { setNodeRef } = useDroppable({ id: `col:${statusKey}` });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-24 flex-1 transition-colors ${isOver ? 'bg-primary/5' : ''}`}
    >
      {children}
    </div>
  );
}

export function KanbanColumn({
  workspaceId,
  col,
  colIndex,
  totalColumns,
  columnConfig,
  columns,
  projects,
  tasks,
  onStatusChange,
  onTaskClick,
  onDeleteRequest,
  onPriorityChange,
  onAddTask,
  currentUserId,
  bulkMode,
  selectedIds,
  onToggleSelect,
  isOver,
}: {
  workspaceId: string;
  col: DisplayColumn;
  colIndex: number;
  totalColumns: number;
  columnConfig?: KanbanColumnConfig;
  columns: DisplayColumn[];
  projects: { id: string; name: string }[];
  tasks: Task[];
  onStatusChange: (id: string, status: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
  onDeleteRequest: (task: Task) => void;
  onPriorityChange: (id: string, priority: Task['priority']) => void;
  onAddTask: (status: Task['status']) => void;
  currentUserId: string;
  bulkMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  isOver: boolean;
}) {
  const isOwner = useIsWorkspaceOwner(workspaceId);

  return (
    <div className="flex flex-col flex-1 min-w-[240px]">
      <div className={`flex items-center justify-between px-3 py-2 rounded-t-lg mb-2 ${col.headerColor}`}>
        <span className="text-xs font-semibold uppercase tracking-wide">{col.label}</span>
        <div className="flex items-center gap-1.5">
          {isOwner && columnConfig && (
            <ColumnHeaderMenu
              workspaceId={workspaceId}
              column={columnConfig}
              index={colIndex}
              total={totalColumns}
            />
          )}
          <span className="text-xs font-bold bg-black/10 dark:bg-white/10 px-1.5 py-0.5 rounded-full min-w-[20px] text-center">
            {tasks.length}
          </span>
          <button
            onClick={() => onAddTask(col.id)}
            className="w-4 h-4 rounded-full flex items-center justify-center opacity-60 hover:opacity-100 hover:bg-black/10 transition-all"
            title={`Add task to ${col.label}`}
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <DroppableColumnZone statusKey={col.id} isOver={isOver}>
          <div className={`space-y-2 min-h-20 rounded-lg border-2 border-dashed p-1 transition-colors ${col.color} bg-muted/20`}>
            {tasks.length === 0 && (
              <p className="text-xs text-muted-foreground/40 text-center pt-4">Empty</p>
            )}
            {tasks.map((task) => (
              <SortableKanbanCard
                key={task.id}
                task={task}
                projectLabel={projects.find((p) => p.id === task.projectId)?.name ?? task.project ?? null}
                columnIndex={colIndex}
                totalColumns={totalColumns}
                columns={columns}
                onStatusChange={onStatusChange}
                onTaskClick={onTaskClick}
                onDelete={onDeleteRequest}
                onPriorityChange={onPriorityChange}
                currentUserId={currentUserId}
                bulkMode={bulkMode}
                selected={selectedIds.has(task.id)}
                onToggleSelect={onToggleSelect}
              />
            ))}
          </div>
        </DroppableColumnZone>
      </SortableContext>
    </div>
  );
}
