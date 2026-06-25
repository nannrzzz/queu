import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/lib/supabase';
import { useTaskStore } from '@/store/useTaskStore';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { usePreferencesStore } from '@/store/usePreferencesStore';
import { useUIStore } from '@/store/useUIStore';
import { useWorkspaceVisibility } from '@/hooks/useWorkspaceVisibility';
import { useWorkspaceReferenceData } from '@/hooks/useWorkspaceReferenceData';
import { RequestedTasksWidget } from './RequestedTasksWidget';
import { TaskDetailDrawer } from './TaskDetailDrawer';
import { EmptyState } from './ui/EmptyState';
import { DataState } from './ui/DataState';
import { ConfirmDialog } from './ui/confirm-dialog';
import { CheckSquare, Plus } from 'lucide-react';
import { KanbanBoard } from './kanban/KanbanBoard';
import { BulkActionBar } from './kanban/BulkActionBar';
import { TasksHeader } from './tasks/TasksHeader';
import { TasksToolbar } from './tasks/TasksToolbar';
import { TasksList } from './tasks/TasksList';
import { TaskFormDialog } from './TaskFormDialog';
import type { Task } from '@/store/types';

interface AllTasksViewProps {
  onBack: () => void;
  onAIHelp: () => void;
  onBrainDump?: () => void;
  onMeetingSelect?: (meetingId: string) => void;
}

export function AllTasksView({ onBack, onAIHelp, onBrainDump, onMeetingSelect }: AllTasksViewProps) {
  const {
    tasks,
    isLoaded: isTasksLoaded,
    loadError: tasksLoadError,
    lastRefreshedAt,
    loadFromSupabase: reloadTasks,
    updateTask,
    toggleTaskStatus,
    deleteTask,
  } = useTaskStore();
  const { getMeeting } = useMeetingStore();
  const { user } = useUserStore();
  const selectedProjectId = useUIStore((state) => state.selectedProjectId);
  const { currentWorkspace } = useWorkspaceStore();
  const activeWorkspace = currentWorkspace();
  const isPersonal = activeWorkspace?.type === 'personal';
  const wsId = useWorkspaceStore((s) => {
    const ws = s.workspaces.find((w) => w.id === s.currentWorkspaceId) ?? s.workspaces[0];
    return ws?.id ?? '';
  });
  const { canSeeAll } = useWorkspaceVisibility(activeWorkspace?.id);

  const { members, categories, projects, groups, memberGroups, projectMembers } = useWorkspaceReferenceData(wsId);
  const defaultView = usePreferencesStore((s) => s.tasksDefaultView);
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>(defaultView);
  const [showAddTask, setShowAddTask] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | Exclude<Task['status'], 'requested' | 'backlog'>>('all');
  const [filterPriority, setFilterPriority] = useState<'all' | Task['priority']>('all');
  const [filterGroup, setFilterGroup] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'default' | 'due-date' | 'priority' | 'recently-updated' | 'recently-created'>('default');
  const [sortHydrated, setSortHydrated] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ ids: string[]; title: string } | null>(null);
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const getTaskProjectLabel = (task: Task) =>
    projects.find((p) => p.id === task.projectId)?.name ?? task.project ?? null;

  const myMemberId = members.find((m) => m.user_id === user.id)?.id ?? null;
  const myProjectIds = useMemo(
    () => new Set(myMemberId ? projectMembers.filter((pm) => pm.member_id === myMemberId).map((pm) => pm.project_id) : []),
    [members, projectMembers, user.id],
  );

  const workspaceTasks = activeWorkspace?.id
    ? tasks.filter((t) => {
        if (t.workspaceId !== activeWorkspace.id) return false;
        if (!canSeeAll) {
          return (
            t.assignee?.name?.toLowerCase() === user.name.toLowerCase() ||
            t.assignedBy?.name?.toLowerCase() === user.name.toLowerCase() ||
            t.assigneeUserId === user.id ||
            (!!t.projectId && myProjectIds.has(t.projectId))
          );
        }
        return true;
      })
    : tasks;

  const projectScopedTasks = selectedProjectId === null
    ? workspaceTasks
    : workspaceTasks.filter((task) =>
        selectedProjectId === 'unassigned' ? !task.projectId : task.projectId === selectedProjectId
      );

  const nonRequestedTasks = projectScopedTasks.filter((t) => t.status !== 'requested');

  const groupMemberIds = filterGroup === 'all' ? null : new Set(
    memberGroups.filter((mg) => mg.group_id === filterGroup).map((mg) => mg.member_id)
  );

  const filteredTasks = nonRequestedTasks
    .filter((t) => {
      const matchesSearch = !searchQuery || t.title.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = filterStatus === 'all' || t.status === filterStatus;
      const matchesPriority = filterPriority === 'all' || t.priority === filterPriority;
      const matchesGroup = !groupMemberIds || (() => {
        if (t.taskAssignees && t.taskAssignees.length > 0) {
          return t.taskAssignees.some((a) => {
            const wsMember = members.find((m) => m.id === a.memberId);
            return wsMember && groupMemberIds.has(wsMember.id);
          });
        }
        if (t.assignedToMemberId) return groupMemberIds.has(t.assignedToMemberId);
        return false;
      })();
      const matchesCategory =
        filterCategory === 'all' ||
        (filterCategory === '__uncategorized__' ? !t.category : t.category === filterCategory);
      return matchesSearch && matchesStatus && matchesPriority && matchesGroup && matchesCategory;
    });

  const sortedFilteredTasks = (() => {
    const tasksCopy = [...filteredTasks];
    switch (sortBy) {
      case 'due-date':
        return tasksCopy.sort((a, b) => {
          const aHasDate = Boolean(a.dueDate && /^\d{4}-\d{2}-\d{2}/.test(a.dueDate));
          const bHasDate = Boolean(b.dueDate && /^\d{4}-\d{2}-\d{2}/.test(b.dueDate));
          if (!aHasDate && !bHasDate) return 0;
          if (!aHasDate) return 1;
          if (!bHasDate) return -1;
          return a.dueDate.localeCompare(b.dueDate);
        });
      case 'priority': {
        const priorityRank: Record<Task['priority'], number> = { high: 0, medium: 1, low: 2 };
        return tasksCopy.sort((a, b) => {
          const diff = priorityRank[a.priority] - priorityRank[b.priority];
          if (diff !== 0) return diff;
          const aHasDate = Boolean(a.dueDate && /^\d{4}-\d{2}-\d{2}/.test(a.dueDate));
          const bHasDate = Boolean(b.dueDate && /^\d{4}-\d{2}-\d{2}/.test(b.dueDate));
          if (!aHasDate && !bHasDate) return 0;
          if (!aHasDate) return 1;
          if (!bHasDate) return -1;
          return a.dueDate.localeCompare(b.dueDate);
        });
      }
      case 'recently-updated':
        return tasksCopy.sort((a, b) => {
          const aHas = Boolean(a.updatedAt);
          const bHas = Boolean(b.updatedAt);
          if (!aHas && !bHas) return 0;
          if (!aHas) return 1;
          if (!bHas) return -1;
          return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
        });
      case 'recently-created':
      case 'default':
      default:
        return tasksCopy.sort((a, b) => {
          const aCompleted = a.status === 'completed' ? 1 : 0;
          const bCompleted = b.status === 'completed' ? 1 : 0;
          return aCompleted - bCompleted;
        });
    }
  })();

  const completed = nonRequestedTasks.filter((t) => t.status === 'completed').length;
  const progress = nonRequestedTasks.length > 0 ? (completed / nonRequestedTasks.length) * 100 : 0;

  useEffect(() => {
    if (viewMode !== 'list') {
      setBulkMode(false);
      setSelectedIds(new Set());
    }
  }, [viewMode]);

  useEffect(() => {
    if (!wsId) {
      setSortBy('default');
      setSortHydrated(false);
      return;
    }
    try {
      const stored = window.localStorage.getItem(`queu:tasks-list-sort:${wsId}`);
      if (stored === 'default' || stored === 'due-date' || stored === 'priority' || stored === 'recently-updated' || stored === 'recently-created') {
        setSortBy(stored);
      } else {
        setSortBy('default');
      }
    } catch {
      setSortBy('default');
    } finally {
      setSortHydrated(true);
    }
  }, [wsId]);

  useEffect(() => {
    if (!wsId || !sortHydrated) return;
    try {
      window.localStorage.setItem(`queu:tasks-list-sort:${wsId}`, sortBy);
    } catch {
      // ignore storage failures
    }
  }, [wsId, sortBy, sortHydrated]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const debouncedReload = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => { void reloadTasks(); }, 400);
    };
    const ch = supabase
      .channel('tasks-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, debouncedReload)
      .subscribe();
    return () => { if (t) clearTimeout(t); void supabase.removeChannel(ch); };
  }, [reloadTasks]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'completed': return 'text-green-600 bg-green-100';
      case 'in-progress': return 'text-yellow-600 bg-yellow-100';
      default: return 'text-muted-foreground bg-muted';
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try { await reloadTasks(); } finally { setIsRefreshing(false); }
  };

  const handleToggleBulk = () => {
    setBulkMode((prev) => !prev);
    setSelectedIds(new Set());
  };

  const handleBulkMove = async (newStatus: Task['status']) => {
    const ids = [...selectedIds];
    await Promise.all(ids.map((id) => updateTask(id, { status: newStatus }, user.id)));
    toast.success(`Moved ${ids.length} tasks`);
    clearSelection();
  };

  const handleBulkDeleteRequest = () => {
    if (selectedIds.size === 0) return;
    setConfirmDelete({ ids: [...selectedIds], title: `Delete ${selectedIds.size} selected tasks?` });
  };

  const handleDelete = (id: string, title: string) => {
    setConfirmDelete({ ids: [id], title: `Delete "${title}"?` });
  };

  const hasTasks = nonRequestedTasks.length > 0;

  return (
    <div className="min-h-screen bg-muted/30">
      <TasksHeader
        onBack={onBack}
        onAIHelp={onAIHelp}
        workspaceName={activeWorkspace?.name ?? 'All'}
        taskCount={nonRequestedTasks.length}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        bulkMode={bulkMode}
        onToggleBulk={handleToggleBulk}
        completed={completed}
        total={nonRequestedTasks.length}
        progress={progress}
        members={members}
      />

      <TasksToolbar
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        filterStatus={filterStatus}
        onFilterStatusChange={setFilterStatus}
        filterPriority={filterPriority}
        onFilterPriorityChange={setFilterPriority}
        filterGroup={filterGroup}
        onFilterGroupChange={setFilterGroup}
        filterCategory={filterCategory}
        onFilterCategoryChange={setFilterCategory}
        groups={groups}
        categories={categories}
        onRefresh={handleRefresh}
        lastRefreshedAt={lastRefreshedAt}
        isRefreshing={isRefreshing}
      />

      <div className="px-4 pt-4 md:px-6">
        <RequestedTasksWidget tasks={projectScopedTasks} workspaceId={wsId} />
      </div>

      {viewMode === 'kanban' && (
        <div className="px-2 py-4 md:px-6 md:py-5">
          <DataState
            isLoaded={isTasksLoaded}
            error={tasksLoadError}
            onRetry={() => void reloadTasks()}
            isEmpty={!hasTasks}
            empty={(
              <EmptyState
                icon={CheckSquare}
                title="No tasks yet"
                description={isPersonal ? 'Keep your personal backlog moving. Try the / command palette and type "new task" to create one fast.' : 'Keep the team moving. Try the / command palette and type "new task" to create one fast.'}
                primaryAction={{ label: 'New Task', onClick: () => setShowAddTask(true), icon: Plus }}
                className="py-10"
              />
            )}
          >
            <KanbanBoard
              tasks={nonRequestedTasks.filter((t) => !searchQuery || t.title.toLowerCase().includes(searchQuery.toLowerCase()))}
              projects={projects}
              onStatusChange={(id, status) => void updateTask(id, { status }, user.id)}
              onTaskClick={(task) => setDetailTask({ ...task })}
              onMeetingSelect={onMeetingSelect}
            />
          </DataState>
        </div>
      )}

      {viewMode === 'list' && (
        <div className="px-4 md:px-6 py-4 space-y-3">
          {bulkMode && selectedIds.size > 0 && (
            <BulkActionBar
              count={selectedIds.size}
              columns={[
                { id: 'backlog', label: 'Backlog', color: 'border-border', headerColor: 'bg-muted text-muted-foreground' },
                { id: 'not-started', label: 'To Do', color: 'border-blue-400/40', headerColor: 'bg-blue-500/10 text-blue-400' },
                { id: 'in-progress', label: 'In Progress', color: 'border-yellow-400/40', headerColor: 'bg-yellow-500/10 text-yellow-400' },
                { id: 'completed', label: 'Done', color: 'border-green-400/40', headerColor: 'bg-green-500/10 text-green-400' },
              ]}
              onMove={(newStatus) => void handleBulkMove(newStatus)}
              onDelete={handleBulkDeleteRequest}
              onClear={clearSelection}
            />
          )}
          <TasksList
            allTasks={nonRequestedTasks}
            filteredTasks={sortedFilteredTasks}
            isLoaded={isTasksLoaded}
            loadError={tasksLoadError}
            onRetry={() => void reloadTasks()}
            isPersonal={isPersonal}
            workspaceId={wsId}
            bulkMode={bulkMode}
            selectedIds={selectedIds}
            onToggleSelect={toggleSelected}
            onNewTask={() => setShowAddTask(true)}
            onOpenDetail={(task) => setDetailTask({ ...task })}
            onEdit={(task) => setEditingTask({ ...task })}
            onDelete={(task) => handleDelete(task.id, task.title)}
            onToggleComplete={(task) => { void toggleTaskStatus(task.id, user.id); setDetailTask(null); }}
            expandedTaskId={expandedTaskId}
            onToggleExpanded={setExpandedTaskId}
            getTaskProjectLabel={getTaskProjectLabel}
            getMeeting={getMeeting}
            userId={user.id}
            onMeetingSelect={onMeetingSelect}
            getStatusColor={getStatusColor}
          />
        </div>
      )}

      <TaskFormDialog
        open={showAddTask}
        onClose={() => setShowAddTask(false)}
      />

      <TaskFormDialog
        open={!!editingTask}
        onClose={() => setEditingTask(null)}
        editTask={editingTask ?? undefined}
      />

      <TaskDetailDrawer
        task={detailTask}
        currentUserId={user.id}
        onClose={() => setDetailTask(null)}
        onEdit={(task) => { setDetailTask(null); setEditingTask({ ...task }); }}
        onDelete={(task) => { setDetailTask(null); handleDelete(task.id, task.title); }}
        onToggleComplete={(task) => { void toggleTaskStatus(task.id, user.id); setDetailTask(null); }}
        onOpenMeeting={onMeetingSelect}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        title={confirmDelete?.title ?? ''}
        description={confirmDelete ? (confirmDelete.ids.length > 1 ? `This will permanently delete ${confirmDelete.ids.length} tasks. This cannot be undone.` : 'This cannot be undone.') : undefined}
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (confirmDelete) {
            void Promise.all(confirmDelete.ids.map((id) => deleteTask(id, user.id))).then(() => {
              toast.success(confirmDelete.ids.length > 1 ? `Deleted ${confirmDelete.ids.length} tasks` : 'Task deleted');
            });
          }
          setConfirmDelete(null);
          clearSelection();
          setBulkMode(false);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
