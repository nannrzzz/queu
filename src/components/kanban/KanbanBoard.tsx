import { useState, useEffect, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CheckSquare, Filter } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { TaskFormDialog } from '../TaskFormDialog';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { useKanbanColumnsStore, useKanbanColumns } from '@/store/useKanbanColumnsStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { useTaskStore } from '@/store/useTaskStore';
import { useUserStore } from '@/store/useUserStore';
import { useIsWorkspaceOwner } from '@/hooks/useWorkspaceRole';
import { TaskDetailDrawer } from '../TaskDetailDrawer';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import type { Task } from '@/store/types';
import { sortTasksBy, type TaskSort } from '@/lib/taskSort';
import { kanbanCollision, toDisplayColumn, type DisplayColumn } from './kanbanCollision';
import { KanbanColumn } from './KanbanColumn';
import { BulkActionBar } from './BulkActionBar';
import { KanbanCardContent } from './KanbanCardContent';
import { toast } from 'sonner';

interface KanbanBoardProps {
  workspaceId?: string;
  tasks: Task[];
  onStatusChange: (taskId: string, newStatus: Task['status']) => void;
  onTaskClick?: (task: Task) => void;
  onMeetingSelect?: (meetingId: string) => void;
  projects?: { id: string; name: string }[];
  sortBy?: TaskSort;
}

function loadOrder(wsId: string, statusKey: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`queu:kanban-order:${wsId}:${statusKey}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveOrder(wsId: string, statusKey: string, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`queu:kanban-order:${wsId}:${statusKey}`, JSON.stringify(ids));
  } catch {
    // ignore storage failures
  }
}

export function KanbanBoard({ workspaceId: workspaceIdProp, tasks, onStatusChange, onTaskClick, onMeetingSelect, projects = [], sortBy = 'default' }: KanbanBoardProps) {
  const activeWorkspaceId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId);
    return ws?.id ?? s.workspaces[0]?.id ?? '';
  });
  const workspaceId = workspaceIdProp ?? activeWorkspaceId;
  const { loadColumns, addColumn } = useKanbanColumnsStore();
  const { deleteTask, updateTask } = useTaskStore();
  const { user } = useUserStore();
  const isOwner = useIsWorkspaceOwner(workspaceId);

  const [addingStatus, setAddingStatus] = useState<Task['status'] | null>(null);
  const [addColumnOpen, setAddColumnOpen] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [addingColumn, setAddingColumn] = useState(false);
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [filterProject, setFilterProject] = useState('__all__');
  const [filterGroup, setFilterGroup] = useState('__all__');
  const [filterCategory, setFilterCategory] = useState('__all__');
  const { groups, memberGroups, categories } = useWorkspaceReferenceData(workspaceId);
  const [confirmDelete, setConfirmDelete] = useState<Task | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);
  const [kanbanOrderTick, setKanbanOrderTick] = useState(0);

  useEffect(() => {
    if (workspaceId) void loadColumns(workspaceId);
  }, [workspaceId, loadColumns]);

  const rawColumns = useKanbanColumns(workspaceId);
  const columns: DisplayColumn[] = rawColumns.length > 0 ? rawColumns.map(toDisplayColumn) : [
    { id: 'backlog', label: 'Backlog', color: 'border-border', headerColor: 'bg-muted text-muted-foreground' },
    { id: 'not-started', label: 'To Do', color: 'border-blue-400/40', headerColor: 'bg-blue-500/10 text-blue-400' },
    { id: 'in-progress', label: 'In Progress', color: 'border-yellow-400/40', headerColor: 'bg-yellow-500/10 text-yellow-400' },
    { id: 'completed', label: 'Done', color: 'border-green-400/40', headerColor: 'bg-green-500/10 text-green-400' },
  ];

  const projectOptions = projects.length > 0
    ? projects
    : Array.from(new Set(tasks.map((t) => t.project).filter(Boolean) as string[])).map((name) => ({ id: name, name }));

  const groupMemberIds = filterGroup === '__all__' ? null : new Set(
    memberGroups.filter((mg) => mg.group_id === filterGroup).map((mg) => mg.member_id)
  );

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

    if (filterCategory !== '__all__') {
      if (filterCategory === '__uncategorized__') {
        if (t.category) return false;
      } else if (t.category !== filterCategory) {
        return false;
      }
    }

    return matchesProject && matchesGroup;
  });

  const showFilteredEmptyState = filteredTasks.length === 0 && tasks.length > 0;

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
    await Promise.all([...selectedIds].map((id) => updateTask(id, { status }, user.id)));
    clearBulk();
  };

  const handleBulkDelete = async () => {
    await Promise.all([...selectedIds].map((id) => deleteTask(id, user.id)));
    clearBulk();
    setConfirmBulkDelete(false);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const resolveTargetStatus = (overId: string): Task['status'] | null => {
    if (overId.startsWith('col:')) return overId.slice(4) as Task['status'];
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
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    const overId = over.id as string;
    const overTask = tasks.find((t) => t.id === overId);

    if (overTask && overTask.status === task.status) {
      const currentTasks = [...tasks.filter((t) => t.status === task.status)];
      const order = loadOrder(workspaceId, task.status);
      const validIds = new Set(currentTasks.map((t) => t.id));
      const indexed = new Map(order.filter((id) => validIds.has(id)).map((id, index) => [id, index]));
      currentTasks.sort((a, b) => {
        const ai = indexed.has(a.id) ? indexed.get(a.id)! : -1;
        const bi = indexed.has(b.id) ? indexed.get(b.id)! : -1;
        if (ai === -1 && bi === -1) return 0;
        if (ai === -1) return -1;
        if (bi === -1) return 1;
        return ai - bi;
      });

      const activeIndex = currentTasks.findIndex((t) => t.id === taskId);
      const overIndex = currentTasks.findIndex((t) => t.id === overId);
      if (activeIndex !== -1 && overIndex !== -1 && activeIndex !== overIndex) {
        const nextIds = arrayMove(currentTasks.map((t) => t.id), activeIndex, overIndex);
        saveOrder(workspaceId, task.status, nextIds);
        setKanbanOrderTick((tick) => tick + 1);
      }
      return;
    }

    const targetStatus = resolveTargetStatus(overId);
    if (!targetStatus || task.status === targetStatus) return;
    onStatusChange(taskId, targetStatus);
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    await deleteTask(confirmDelete.id, user.id);
    setConfirmDelete(null);
  };

  const handleAddColumn = async () => {
    if (!isOwner || !workspaceId) return;
    const nextName = newColumnName.trim();
    if (!nextName) return;

    setAddingColumn(true);
    try {
      await addColumn(workspaceId, user.id, nextName, 'bg-blue-400');
      setNewColumnName('');
      setAddColumnOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add column');
    } finally {
      setAddingColumn(false);
    }
  };

  const columnsByStatus = new Map(rawColumns.map((col) => [col.status_key, col]));

  return (
    <>
      <div className="flex items-center gap-3 mb-3 px-1 flex-wrap">
        {projectOptions.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Project:</span>
            <Select value={filterProject} onValueChange={setFilterProject}>
              <SelectTrigger className="h-7 text-xs w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Projects</SelectItem>
                {projectOptions.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}

        {groups.length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Group:</span>
            <Select value={filterGroup} onValueChange={setFilterGroup}>
              <SelectTrigger className="h-7 text-xs w-40"><SelectValue /></SelectTrigger>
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
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground font-medium">Category:</span>
          <Select value={filterCategory} onValueChange={setFilterCategory}>
            <SelectTrigger className="h-7 text-xs w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.name}>
                  <div className="flex items-center gap-2"><div className={`h-3 w-3 rounded-full ${c.color}`} />{c.name}</div>
                </SelectItem>
              ))}
              <SelectItem value="__uncategorized__">Uncategorized</SelectItem>
            </SelectContent>
          </Select>
        </div>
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

      {bulkMode && selectedIds.size > 0 && (
        <BulkActionBar
          count={selectedIds.size}
          columns={columns}
          onMove={handleBulkMove}
          onDelete={() => setConfirmBulkDelete(true)}
          onClear={clearBulk}
        />
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={kanbanCollision}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="space-y-3">
          {showFilteredEmptyState && (
            <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
              <Filter className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/70" />
              <div>
                <div className="font-medium text-foreground">No tasks match your filters.</div>
                <div className="text-xs text-muted-foreground">Clear filters to see everything.</div>
              </div>
            </div>
          )}
          <div className="flex gap-2 overflow-x-auto pb-4 min-h-64 snap-x snap-mandatory md:snap-none px-1 md:gap-3">
            {columns.map((col, colIndex) => {
              void kanbanOrderTick;
              const colTasks = (() => {
                const raw = filteredTasks.filter((t) => t.status === col.id);
                if (sortBy !== 'default') return sortTasksBy(raw, sortBy);
                const order = loadOrder(workspaceId, col.id);
                const validIds = new Set(raw.map((t) => t.id));
                const indexed = new Map(order.filter((id) => validIds.has(id)).map((id, index) => [id, index]));
                return [...raw].sort((a, b) => {
                  const ai = indexed.has(a.id) ? indexed.get(a.id)! : -1;
                  const bi = indexed.has(b.id) ? indexed.get(b.id)! : -1;
                  if (ai === -1 && bi === -1) return 0;
                  if (ai === -1) return -1;
                  if (bi === -1) return 1;
                  return ai - bi;
                });
              })();
              return (
                <KanbanColumn
                  key={col.id}
                  workspaceId={workspaceId}
                  col={col}
                  colIndex={colIndex}
                  totalColumns={columns.length}
                  columnConfig={columnsByStatus.get(col.id)}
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
            {isOwner && (
              <div className="flex-shrink-0 min-w-[240px]">
                {addColumnOpen ? (
                  <div className="rounded-lg border border-dashed border-border bg-card/80 p-2 space-y-2">
                    <Input
                      value={newColumnName}
                      onChange={(event) => setNewColumnName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void handleAddColumn();
                        } else if (event.key === 'Escape') {
                          setAddColumnOpen(false);
                          setNewColumnName('');
                        }
                      }}
                      onPointerDown={(event) => event.stopPropagation()}
                      onMouseDown={(event) => event.stopPropagation()}
                      placeholder="Column name..."
                      className="h-8 text-sm"
                      autoFocus
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => void handleAddColumn()}
                        disabled={!newColumnName.trim() || addingColumn}
                      >
                        Add
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setAddColumnOpen(false);
                          setNewColumnName('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-10 border-dashed"
                    onClick={() => setAddColumnOpen(true)}
                  >
                    + Add column
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>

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
        onOpenMeeting={onMeetingSelect}
      />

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
