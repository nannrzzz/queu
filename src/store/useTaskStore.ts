import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { supabase } from '@/lib/supabase';
import { logActivity } from '@/lib/api';
import type { Task, TaskAssignee } from './types';
import { createScopedStorage } from '@/lib/clientStateScope';
import { reportStoreLoadError, reportStoreWriteError } from './storeErrors';

// ─── DB ↔ store mapping ───────────────────────────────────────────────────────

interface DbTaskAssignee {
  id: string;
  task_id: string;
  assignee_user_id: string;
  member_id: string | null;
  status: 'pending' | 'accepted' | 'completed' | 'declined';
  assigned_at: string;
  // joined from workspace_members via supabase
  workspace_members?: { name: string; avatar: string | null } | null;
}

interface DbTask {
  id: string;
  user_id: string;
  workspace_id: string;
  meeting_id: string | null;
  title: string;
  description: string | null;
  assigned_by_name: string | null;
  assigned_by_avatar: string | null;
  assignee_name: string | null;
  assignee_avatar: string | null;
  due_date: string | null;
  priority: 'low' | 'medium' | 'high';
  status: 'requested' | 'backlog' | 'not-started' | 'in-progress' | 'completed';
  category: string | null;
  project: string | null;
  project_id: string | null;
  assigned_to_member_id: string | null;
  assignee_user_id: string | null;
  context_note: string | null;
  source_meeting_id: string | null;
  assignment_mode: 'shared' | 'delegated' | null;
  parent_task_id: string | null;
  updated_at: string | null;
  completed_at: string | null;
  // hydrated after fetch
  task_assignees?: DbTaskAssignee[];
}

function dbAssigneeToTaskAssignee(row: DbTaskAssignee): TaskAssignee {
  return {
    id: row.id,
    taskId: row.task_id,
    assigneeUserId: row.assignee_user_id,
    memberId: row.member_id ?? undefined,
    name: row.workspace_members?.name ?? row.assignee_user_id,
    avatar: row.workspace_members?.avatar ?? undefined,
    status: row.status,
    assignedAt: row.assigned_at,
  };
}

function dbRowToTask(row: DbTask): Task {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    description: row.description ?? undefined,
    assignedBy: {
      name: row.assigned_by_name ?? 'Unknown',
      avatar: row.assigned_by_avatar ?? '',
    },
    assignee: row.assignee_name
      ? { name: row.assignee_name, avatar: row.assignee_avatar ?? '' }
      : undefined,
    dueDate: row.due_date ?? '',
    priority: row.priority,
    status: row.status,
    category: row.category ?? undefined,
    project: row.project ?? undefined,
    projectId: row.project_id ?? undefined,
    meetingId: row.meeting_id ?? undefined,
    workspaceId: row.workspace_id,
    updatedAt: row.updated_at ?? undefined,
    completedAt: row.completed_at ?? undefined,
    assignmentMode: row.assignment_mode ?? null,
    parentTaskId: row.parent_task_id ?? undefined,
    taskAssignees: (row.task_assignees ?? []).map(dbAssigneeToTaskAssignee),
    assignedToMemberId: row.assigned_to_member_id ?? undefined,
    assigneeUserId: row.assignee_user_id ?? undefined,
    contextNote: row.context_note ?? undefined,
    sourceMeetingId: row.source_meeting_id ?? undefined,
  };
}

function partialTaskToDbRow(updates: Partial<Task>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (updates.title !== undefined) row.title = updates.title;
  if (updates.description !== undefined) row.description = updates.description ?? null;
  if (updates.dueDate !== undefined) row.due_date = updates.dueDate;
  if (updates.priority !== undefined) row.priority = updates.priority;
  if (updates.status !== undefined) row.status = updates.status;
  if (updates.category !== undefined) row.category = updates.category ?? null;
  if (updates.project !== undefined) row.project = updates.project ?? null;
  if (updates.projectId !== undefined) row.project_id = updates.projectId ?? null;
  if (updates.meetingId !== undefined) row.meeting_id = updates.meetingId ?? null;
  if (updates.workspaceId !== undefined) row.workspace_id = updates.workspaceId;
  if (updates.assignedBy !== undefined) {
    row.assigned_by_name = updates.assignedBy.name;
    row.assigned_by_avatar = updates.assignedBy.avatar;
  }
  if (updates.assignee !== undefined) {
    row.assignee_name = updates.assignee?.name ?? null;
    row.assignee_avatar = updates.assignee?.avatar ?? null;
  }
  if (updates.assignedToMemberId !== undefined) row.assigned_to_member_id = updates.assignedToMemberId ?? null;
  if (updates.assigneeUserId !== undefined) row.assignee_user_id = updates.assigneeUserId ?? null;
  if (updates.contextNote !== undefined) row.context_note = updates.contextNote ?? null;
  if (updates.sourceMeetingId !== undefined) row.source_meeting_id = updates.sourceMeetingId ?? null;
  if (updates.assignmentMode !== undefined) row.assignment_mode = updates.assignmentMode ?? null;
  if (updates.parentTaskId !== undefined) row.parent_task_id = updates.parentTaskId ?? null;
  return row;
}

function taskToDbRow(task: Task, userId: string, workspaceId: string) {
  return {
    id: task.id,
    user_id: userId,
    workspace_id: workspaceId,
    meeting_id: task.meetingId ?? null,
    title: task.title,
    description: task.description ?? null,
    assigned_by_name: task.assignedBy.name,
    assigned_by_avatar: task.assignedBy.avatar,
    assignee_name: task.assignee?.name ?? null,
    assignee_avatar: task.assignee?.avatar ?? null,
    due_date: task.dueDate,
    priority: task.priority,
    status: task.status,
    category: task.category ?? null,
    project: task.project ?? null,
    project_id: task.projectId ?? null,
    assigned_to_member_id: task.assignedToMemberId ?? null,
    assignee_user_id: task.assigneeUserId ?? null,
    context_note: task.contextNote ?? null,
    source_meeting_id: task.sourceMeetingId ?? null,
    assignment_mode: task.assignmentMode ?? null,
    parent_task_id: task.parentTaskId ?? null,
    updated_at: new Date().toISOString(),
  };
}

// ─── Store ────────────────────────────────────────────────────────────────────

interface TaskStore {
  tasks: Task[];
  isLoaded: boolean;
  loadError: string | null;
  lastRefreshedAt: number | null;
  clearLoadError: () => void;
  loadFromSupabase: () => Promise<void>;
  addTask: (task: Omit<Task, 'id'>, userId?: string, workspaceId?: string, taskId?: string) => Promise<void>;
  updateTask: (id: string, updates: Partial<Task>, _userId?: string) => Promise<void>;
  toggleTaskStatus: (id: string, userId?: string) => Promise<void>;
  deleteTask: (id: string, _userId?: string) => Promise<void>;
  getTasksByMeeting: (meetingId: string) => Task[];
  getTasksByWorkspace: (workspaceId: string) => Task[];
}

export const useTaskStore = create<TaskStore>()(
  persist(
    (set, get) => ({
      tasks: [],
      isLoaded: false,
      loadError: null,
      lastRefreshedAt: null,
      clearLoadError: () => set({ loadError: null }),

      loadFromSupabase: async () => {
        const { data, error } = await supabase
          .from('tasks')
          .select('*, task_assignees(id, task_id, assignee_user_id, member_id, status, assigned_at, workspace_members(name, avatar))')
          .order('created_at', { ascending: false });

        if (error) {
          const message = reportStoreLoadError({ store: 'useTaskStore', op: 'loadFromSupabase', error });
          set({ isLoaded: true, loadError: message });
          return;
        }

        const allRows = (data ?? []) as DbTask[];
        set({ tasks: allRows.map(dbRowToTask), isLoaded: true, loadError: null, lastRefreshedAt: Date.now() });
      },

      addTask: async (task, userId, workspaceId = 'default', taskId) => {
        const newTask: Task = { ...task, id: taskId ?? crypto.randomUUID(), workspaceId };
        // Optimistic update
        set((state) => ({ tasks: [newTask, ...state.tasks], isLoaded: true }));

        if (userId) {
          const { error } = await supabase
            .from('tasks')
            .insert(taskToDbRow(newTask, userId, workspaceId));
          if (error) {
            // Rollback: remove the optimistic insert.
            set((state) => ({ tasks: state.tasks.filter((t) => t.id !== newTask.id) }));
            reportStoreWriteError({
              store: 'useTaskStore',
              op: 'addTask',
              error,
              userMessage: 'Couldn’t save task. Try again?',
            });
            return;
          }

          void logActivity({
            workspaceId,
            eventType: 'task_created',
            entityId: newTask.id,
            entityTitle: task.title,
            projectId: (task as any).projectId ?? (task as any).project_id ?? null,
          });
        }
      },

      updateTask: async (id, updates, _userId) => {
        const previous = get().tasks.find((t) => t.id === id);
        set((state) => ({
          tasks: state.tasks.map((t) => {
            if (t.id !== id) return t;
            return {
              ...t,
              ...updates,
              completedAt: updates.status === undefined
                ? t.completedAt
                : updates.status === 'completed'
                  ? new Date().toISOString()
                  : undefined,
            };
          }),
          isLoaded: true,
        }));

        const { error } = await supabase
          .from('tasks')
          .update({ ...partialTaskToDbRow(updates), updated_at: new Date().toISOString() })
          .eq('id', id);
        if (error) {
          // Rollback to the previous task shape.
          if (previous) {
            set((state) => ({
              tasks: state.tasks.map((t) => (t.id === id ? previous : t)),
            }));
          }
          reportStoreWriteError({
            store: 'useTaskStore',
            op: 'updateTask',
            error,
            userMessage: 'Couldn’t update task. Changes reverted.',
          });
        }
      },

      toggleTaskStatus: async (id, userId) => {
        const currentTask = get().tasks.find((task) => task.id === id);
        const previousStatus = currentTask?.status;
        const previousCompletedAt = currentTask?.completedAt;
        const nextStatus: Task['status'] = currentTask?.status === 'completed' ? 'not-started' : 'completed';
        const optimisticCompletedAt = nextStatus === 'completed' ? new Date().toISOString() : undefined;
        set((state) => ({
          tasks: state.tasks.map((t) => {
            if (t.id !== id) return t;
            return { ...t, status: nextStatus, completedAt: optimisticCompletedAt };
          }),
          isLoaded: true,
        }));
        // Fire event on first-ever task completion (for personal workspace nudge)
        if (nextStatus === 'completed') {
          window.dispatchEvent(new CustomEvent('queu:task-completed', { detail: { taskId: id } }));
        }
        // Note: backlog → completed is valid; completed → not-started on uncheck

        if (userId) {
          const { error } = await supabase
            .from('tasks')
            .update({ status: nextStatus, updated_at: new Date().toISOString() })
            .eq('id', id);
          if (error) {
            // Rollback the status flip.
            if (previousStatus) {
              set((state) => ({
                tasks: state.tasks.map((t) => (
                  t.id === id ? { ...t, status: previousStatus, completedAt: previousCompletedAt } : t
                )),
              }));
            }
            reportStoreWriteError({
              store: 'useTaskStore',
              op: 'toggleTaskStatus',
              error,
              userMessage: 'Couldn’t update task status. Try again?',
            });
            return;
          }

          if (nextStatus === 'completed' && currentTask?.workspaceId) {
            void logActivity({
              workspaceId: currentTask.workspaceId,
              eventType: 'task_completed',
              entityId: id,
              entityTitle: currentTask.title,
              projectId: currentTask.projectId ?? null,
            });
          }
        }
      },

      deleteTask: async (id, _userId?: string) => {
        const previous = get().tasks.find((t) => t.id === id);
        set((state) => ({ tasks: state.tasks.filter((t) => t.id !== id), isLoaded: true }));
        const { error } = await supabase.from('tasks').delete().eq('id', id);
        if (error) {
          // Rollback: restore the task.
          if (previous) {
            set((state) => ({ tasks: [previous, ...state.tasks] }));
          }
          reportStoreWriteError({
            store: 'useTaskStore',
            op: 'deleteTask',
            error,
            userMessage: 'Couldn’t delete task. Restored it.',
          });
        }
      },

      getTasksByMeeting: (meetingId) =>
        get().tasks.filter((t) => t.meetingId === meetingId),

      getTasksByWorkspace: (workspaceId) =>
        get().tasks.filter((t) => t.workspaceId === workspaceId),
    }),
    {
      name: 'queu-tasks',
      version: 2,
      storage: createJSONStorage(() => createScopedStorage('queu-tasks')),
      skipHydration: true,
      partialize: (state) => ({ tasks: state.tasks }),
    }
  )
);
