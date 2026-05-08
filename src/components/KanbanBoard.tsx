import { useState, useEffect, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  useDroppable,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
  type CollisionDetection,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Clock, AlertCircle, ChevronLeft, ChevronRight, User,
  Plus, Trash2, FolderOpen, CheckSquare, Square, X, MoveRight,
} from 'lucide-react';
import { Card } from './ui/card';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Button } from './ui/button';
import { TaskFormDialog } from './TaskFormDialog';
import { ConfirmDialog } from './ui/confirm-dialog';
import { getTaskStatusStripe, getTaskPriorityBorder } from '@/lib/cardClassNames';
import { KANBAN_COLUMNS, isoToDisplayLabel, isOverdue } from '@/lib/horizons';
import { supabase } from '@/lib/supabase';
import { useKanbanColumnsStore, useKanbanColumns, type KanbanColumn } from '@/store/useKanbanColumnsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { TaskProgressCard } from './TaskProgressCard';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import type { Task } from '@/store/types';

// ─── Types ────────────────────────────────────────────────────────────────────

interface KanbanBoardProps {
  tasks: Task[];
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
  projects?: { id: string; name: string }[];
}

type DisplayColumn = { id: Task['status']; label: string; color: string; headerColor: string };

// ─── Kanban collision detection ─────────────────────────────────────────────
// Prefer column droppables (col:*) over sortable task items.
// 1. Run pointerWithin — if a col: droppable is hit, use it immediately.
// 2. Otherwise fall back to rectIntersection to find nearest droppable.
// 3. If that nearest is a task UUID, walk up to find its column.
const kanbanCollision: CollisionDetection = (args) => {
  // First: check if pointer is directly within a column droppable
  const pointerCollisions = pointerWithin(args);
  const colHit = pointerCollisions.find((c) =>
    (c.id as string).startsWith('col:')
  );
  if (colHit) return [colHit];

  // Second: any pointer collision at all (task sortable)
  if (pointerCollisions.length > 0) return pointerCollisions;

  // Fallback: rect intersection (handles fast drags / touch)
  const rectCollisions = rectIntersection(args);
  const colRectHit = rectCollisions.find((c) =>
    (c.id as string).startsWith('col:')
  );
  if (colRectHit) return [colRectHit];
  return rectCollisions;
};

// ─── Color map ────────────────────────────────────────────────────────────────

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

function toDisplayColumn(col: KanbanColumn): DisplayColumn {
  const colors = COLOR_MAP[col.color] ?? { border: 'border-border', header: 'bg-muted text-muted-foreground' };
  return {
    id: col.status_key as Task['status'],
    label: col.name,
    color: colors.border,
    headerColor: colors.header,
  };
}

// ─── Card content (shared between sortable + drag overlay) ───────────────────

function KanbanCardContent({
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
  // Bulk select
  bulkMode,
  selected,
  onToggleSelect,
  isDragging = false,
}: {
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

  const cyclePriority = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next: Task['priority'] =
      task.priority === 'low' ? 'medium' : task.priority === 'medium' ? 'high' : 'low';
    onPriorityChange(task.id, next);
  };

  const priorityDot = { high: 'bg-red-400', medium: 'bg-yellow-400', low: 'bg-green-400' }[task.priority];
  const priorityLabel = { high: 'High', medium: 'Medium', low: 'Low' }[task.priority];

  const handleCardClick = () => {
    if (bulkMode) {
      onToggleSelect(task.id);
    } else {
      onTaskClick?.(task);
    }
  };

  return (
    <Card
      className={`p-3 bg-card shadow-sm transition-all cursor-pointer group border-l-4 ${getTaskStatusStripe(task)} ${getTaskPriorityBorder(task.priority)} ${
        isDragging ? 'opacity-50 rotate-1 shadow-xl' : 'hover:shadow-md'
      } ${selected ? 'ring-2 ring-primary' : ''}`}
      onClick={handleCardClick}
    >
      <div className="flex items-start gap-2 mb-2">
        {/* Bulk checkbox or priority dot */}
        {bulkMode ? (
          <button
            onClick={(e) => { e.stopPropagation(); onToggleSelect(task.id); }}
            className="mt-0.5 flex-shrink-0 text-primary"
          >
            {selected
              ? <CheckSquare className="w-4 h-4" />
              : <Square className="w-4 h-4 text-muted-foreground/40" />}
          </button>
        ) : (
          <button
            onClick={cyclePriority}
            title={`Priority: ${priorityLabel} — click to change`}
            className={`w-2.5 h-2.5 ${priorityDot} rounded-full flex-shrink-0 mt-1.5 hover:opacity-70 transition-opacity`}
          />
        )}
        <p className={`text-sm font-medium leading-snug flex-1 ${
          task.status === 'completed' ? 'line-through text-muted-foreground/60' : 'text-foreground'
        }`}>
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
        <div className={`flex items-center gap-1 text-xs mb-2 ${
          overdue && task.status !== 'completed' ? 'text-red-500' : 'text-muted-foreground/60'
        }`}>
          {overdue && task.status !== 'completed'
            ? <AlertCircle className="w-3 h-3" />
            : <Clock className="w-3 h-3" />}
          {displayDate}
        </div>
      )}

      {/* Multi-assignee progress card — creator view */}
      {task.taskAssignees && task.taskAssignees.length > 0 && task.assignmentMode && (
        <TaskProgressCard
          assignees={task.taskAssignees}
          mode={task.assignmentMode}
          isCreator={task.user_id === currentUserId}
        />
      )}

      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-1">
          {/* Legacy single assignee — show only if no multi-assignee data */}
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

        {/* Arrow controls + delete — hide in bulk mode */}
        {!bulkMode && (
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
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(task); }}
              className="p-0.5 rounded hover:bg-destructive/10 text-muted-foreground/40 hover:text-destructive transition-colors"
              title="Delete task"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}

// ─── Sortable card wrapper ────────────────────────────────────────────────────

function SortableKanbanCard(props: Parameters<typeof KanbanCardContent>[0]) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.task.id,
    disabled: props.bulkMode, // disable drag when in bulk mode
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <KanbanCardContent {...props} isDragging={isDragging} />
    </div>
  );
}

// ─── Droppable column ─────────────────────────────────────────────────────────

/** Thin wrapper so the entire column area is a valid drop target.
 *  We prefix the droppable id with "col:" so it never collides with task UUIDs
 *  inside the same DndContext. Resolved back to status_key in drag handlers.
 */
function DroppableColumnZone({ statusKey, children, isOver }: { statusKey: string; children: React.ReactNode; isOver: boolean }) {
  const { setNodeRef } = useDroppable({ id: `col:${statusKey}` });
  return (
    <div
      ref={setNodeRef}
      className={`min-h-24 flex-1 transition-colors ${
        isOver ? 'bg-primary/5' : ''
      }`}
    >
      {children}
    </div>
  );
}

function KanbanColumn({
  col,
  colIndex,
  totalColumns,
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
  col: DisplayColumn;
  colIndex: number;
  totalColumns: number;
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
  return (
    <div className="flex flex-col flex-1 min-w-[240px]">
      {/* Header */}
      <div className={`flex items-center justify-between px-3 py-2 rounded-t-lg mb-2 ${col.headerColor}`}>
        <span className="text-xs font-semibold uppercase tracking-wide">{col.label}</span>
        <div className="flex items-center gap-1.5">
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

      {/* Drop zone — useDroppable on the column itself so empty columns accept drops */}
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

// ─── Bulk action bar ──────────────────────────────────────────────────────────

function BulkActionBar({
  count,
  columns,
  onMove,
  onDelete,
  onClear,
}: {
  count: number;
  columns: DisplayColumn[];
  onMove: (status: Task['status']) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-primary/10 border border-primary/20 rounded-lg mb-3">
      {/* Left: count */}
      <span className="text-sm font-medium text-primary whitespace-nowrap w-24 flex-shrink-0">
        {count} selected
      </span>

      {/* Center: move + delete actions */}
      <div className="flex-1 flex items-center justify-center gap-1.5 flex-wrap">
        <span className="text-xs text-muted-foreground flex items-center gap-1 mr-1">
          <MoveRight className="w-3.5 h-3.5" /> Move to:
        </span>
        {columns.map((col) => (
          <button
            key={col.id}
            onClick={() => onMove(col.id)}
            className="px-2.5 py-1 text-xs rounded-full bg-muted hover:bg-muted/70 border border-border transition-colors"
          >
            {col.label}
          </button>
        ))}
        <button
          onClick={onDelete}
          className="px-2.5 py-1 text-xs rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20 transition-colors ml-2"
        >
          Delete
        </button>
      </div>

      {/* Right: clear */}
      <button
        onClick={onClear}
        className="p-1 text-muted-foreground/60 hover:text-muted-foreground transition-colors flex-shrink-0 w-24 flex justify-end"
        title="Clear selection"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

// ─── Main KanbanBoard ─────────────────────────────────────────────────────────

export function KanbanBoard({ tasks, onStatusChange, onTaskClick, projects = [] }: KanbanBoardProps) {
  const workspaceId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId);
    return ws?.id ?? s.workspaces[0]?.id ?? '';
  });
  const { loadColumns } = useKanbanColumnsStore();
  const { deleteTask, updateTask } = useTaskStore();
  const { user } = useUserStore();

  const [addingStatus, setAddingStatus] = useState<Task['status'] | null>(null);
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [filterProject, setFilterProject] = useState('__all__');
  const [filterGroup, setFilterGroup] = useState('__all__');
  const [groups, setGroups] = useState<{ id: string; name: string; color: string }[]>([]);
  const [memberGroups, setMemberGroups] = useState<{ member_id: string; group_id: string }[]>([]);
  const [wsMembers, setWsMembers] = useState<{ id: string; name: string }[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<Task | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);

  // Bulk select state
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // DnD state
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);

  useEffect(() => {
    if (workspaceId) void loadColumns(workspaceId);
  }, [workspaceId]);

  // Load groups + member-group mappings for group filter
  useEffect(() => {
    if (!workspaceId) return;
    async function loadGroups() {
      const [gRes, mgRes, mRes] = await Promise.all([
        supabase.from('workspace_groups').select('id, name, color').eq('workspace_id', workspaceId).order('name'),
        supabase.from('workspace_member_groups').select('member_id, group_id'),
        supabase.from('workspace_members').select('id, name').eq('workspace_id', workspaceId).eq('status', 'active'),
      ]);
      if (!gRes.error) setGroups((gRes.data ?? []) as { id: string; name: string; color: string }[]);
      if (!mgRes.error) setMemberGroups((mgRes.data ?? []) as { member_id: string; group_id: string }[]);
      if (!mRes.error) setWsMembers((mRes.data ?? []) as { id: string; name: string }[]);
    }
    void loadGroups();
  }, [workspaceId]);

  const rawColumns = useKanbanColumns(workspaceId);
  const columns: DisplayColumn[] = rawColumns.length > 0
    ? rawColumns.map(toDisplayColumn)
    : KANBAN_COLUMNS;

  // [DEBUG] temporary
  if (typeof window !== 'undefined' && filterProject !== '__all__') {
    // eslint-disable-next-line no-console
    console.log('[KanbanBoard.debug] projectOptions branch', {
      using_real_projects: projects.length > 0,
      projects_length: projects.length,
    });
  }

  const projectOptions = projects.length > 0
    ? projects
    : Array.from(new Set(tasks.map((t) => t.project).filter(Boolean) as string[]))
        .map((name) => ({ id: name, name }));

  // Resolve member IDs in selected group
  const groupMemberIds = filterGroup === '__all__' ? null : new Set(
    memberGroups.filter((mg) => mg.group_id === filterGroup).map((mg) => mg.member_id)
  );

  // [DEBUG] temporary diagnostic logging — remove once project filter bug is solved
  if (filterProject !== '__all__' && typeof window !== 'undefined') {
    const sample = tasks.slice(0, 3).map((t) => ({
      title: t.title,
      projectId: t.projectId,
      project: t.project,
    }));
    // eslint-disable-next-line no-console
    console.log('[KanbanBoard.debug] project filter active', {
      filterProject,
      filterProject_type: typeof filterProject,
      projects_count: projects.length,
      projects_sample: projects.slice(0, 3),
      tasks_count: tasks.length,
      tasks_sample: sample,
    });
  }

  const filteredTasks = tasks.filter((t) => {
    const matchesProject = (() => {
      if (filterProject === '__all__') return true;
      if (t.projectId === filterProject) return true;
      if (!t.projectId) {
        const projName = projects.find((p) => p.id === filterProject)?.name;
        if (projName && t.project === projName) return true;
      }
      return false;
    })();

    const matchesGroup = !groupMemberIds || (() => {
      if (t.taskAssignees && t.taskAssignees.length > 0) {
        return t.taskAssignees.some((a) => a.memberId && groupMemberIds.has(a.memberId));
      }
      if (t.assignedToMemberId) return groupMemberIds.has(t.assignedToMemberId);
      return false;
    })();

    return matchesProject && matchesGroup;
  });

  // ── Bulk helpers ──
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const clearBulk = () => {
    setSelectedIds(new Set());
    setBulkMode(false);
  };

  const handleBulkMove = async (status: Task['status']) => {
    await Promise.all(
      [...selectedIds].map((id) => updateTask(id, { status }, user.id))
    );
    clearBulk();
  };

  const handleBulkDelete = async () => {
    await Promise.all([...selectedIds].map((id) => deleteTask(id, user.id)));
    clearBulk();
    setConfirmBulkDelete(false);
  };

  // ── DnD sensors ──
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /** Resolve any over-id to a status_key string, or null if unresolvable. */
  const resolveTargetStatus = (overId: string): Task['status'] | null => {
    // Column droppable — prefixed with "col:"
    if (overId.startsWith('col:')) return overId.slice(4) as Task['status'];
    // Sortable task — find its current column
    const overTask = tasks.find((t) => t.id === overId);
    return overTask ? overTask.status : null;
  };

  const handleDragStart = (event: DragStartEvent) => {
    const task = tasks.find((t) => t.id === event.active.id);
    setActiveTask(task ?? null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    if (!over) { setOverColumnId(null); return; }
    setOverColumnId(resolveTargetStatus(over.id as string));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    setOverColumnId(null);
    if (!over) return;

    const taskId = active.id as string;
    const targetStatus = resolveTargetStatus(over.id as string);
    if (!targetStatus) return;

    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === targetStatus) return;
    onStatusChange(taskId, targetStatus);
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    await deleteTask(confirmDelete.id, user.id);
    setConfirmDelete(null);
  };

  return (
    <>
      {/* Toolbar row */}
      <div className="flex items-center gap-3 mb-3 px-1 flex-wrap">
        {projectOptions.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Project:</span>
            <Select value={filterProject} onValueChange={setFilterProject}>
              <SelectTrigger className="h-7 text-xs w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Projects</SelectItem>
                {projectOptions.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Group filter — only show when workspace has groups */}
        {groups.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Group:</span>
            <Select value={filterGroup} onValueChange={setFilterGroup}>
              <SelectTrigger className="h-7 text-xs w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Groups</SelectItem>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    <div className="flex items-center gap-2">
                      <div className={`w-2.5 h-2.5 rounded-full ${g.color} flex-shrink-0`} />
                      {g.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="ml-auto">
          <Button
            variant={bulkMode ? 'default' : 'outline'}
            size="sm"
            className="h-7 text-xs gap-1.5"
            onClick={() => {
              if (bulkMode) clearBulk();
              else setBulkMode(true);
            }}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            {bulkMode ? 'Cancel' : 'Select'}
          </Button>
        </div>
      </div>

      {/* Bulk action bar */}
      {bulkMode && selectedIds.size > 0 && (
        <BulkActionBar
          count={selectedIds.size}
          columns={columns}
          onMove={handleBulkMove}
          onDelete={() => setConfirmBulkDelete(true)}
          onClear={clearBulk}
        />
      )}

      {/* Board */}
      <DndContext
        sensors={sensors}
        collisionDetection={kanbanCollision}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        {/* Full-width: flex row, each column takes equal space */}
        <div className="flex gap-2 overflow-x-auto pb-4 min-h-64 snap-x snap-mandatory md:snap-none px-1 md:gap-3">
          {columns.map((col, colIndex) => {
            const colTasks = filteredTasks.filter((t) => t.status === col.id);
            return (
              <KanbanColumn
                key={col.id}
                col={col}
                colIndex={colIndex}
                totalColumns={columns.length}
                columns={columns}
                projects={projects}
                tasks={colTasks}
                onStatusChange={onStatusChange}
                onTaskClick={(task) => setDetailTask({ ...task })}
                onDeleteRequest={(t) => setConfirmDelete(t)}
                onPriorityChange={(id, priority) => void updateTask(id, { priority }, user.id)}
                onAddTask={(status) => setAddingStatus(status)}
                currentUserId={user.id}
                bulkMode={bulkMode}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                isOver={overColumnId === col.id}
              />
            );
          })}
        </div>

        {/* Drag overlay — renders the card being dragged */}
        <DragOverlay>
          {activeTask ? (
            <div className="rotate-2 opacity-95">
              <KanbanCardContent
                task={activeTask}
                projectLabel={projects.find((p) => p.id === activeTask.projectId)?.name ?? activeTask.project ?? null}
                columnIndex={columns.findIndex((c) => c.id === activeTask.status)}
                totalColumns={columns.length}
                columns={columns}
                onStatusChange={() => {}}
                onDelete={() => {}}
                onPriorityChange={() => {}}
                currentUserId={user.id}
                bulkMode={false}
                selected={false}
                onToggleSelect={() => {}}
                isDragging={true}
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Task Detail Drawer */}
      <TaskDetailDrawer
        task={detailTask}
        currentUserId={user.id}
        onClose={() => setDetailTask(null)}
        onEdit={(task) => { setDetailTask(null); onTaskClick?.(task); }}
        onDelete={(task) => { setDetailTask(null); setConfirmDelete(task); }}
        onToggleComplete={(task) => {
          const next = task.status === 'completed' ? 'not-started' : 'completed';
          void updateTask(task.id, { status: next }, user.id);
          setDetailTask(null);
        }}
      />

      {/* Full-width wrapper for desktop: override px-4 in parent */}
      <TaskFormDialog
        open={addingStatus !== null}
        onClose={() => setAddingStatus(null)}
        defaultStatus={addingStatus ?? undefined}
      />

      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete task?"
        description={confirmDelete ? `"${confirmDelete.title}" will be permanently deleted.` : ''}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleDeleteConfirmed()}
        onCancel={() => setConfirmDelete(null)}
      />

      <ConfirmDialog
        open={confirmBulkDelete}
        title={`Delete ${selectedIds.size} task${selectedIds.size !== 1 ? 's' : ''}?`}
        description="This cannot be undone."
        confirmLabel="Delete All"
        destructive
        onConfirm={() => void handleBulkDelete()}
        onCancel={() => setConfirmBulkDelete(false)}
      />
    </>
  );
}
