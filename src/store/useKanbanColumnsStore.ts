import { create } from 'zustand';
import { getApiClerkToken } from '@/lib/api';

function authHeaders(extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = getApiClerkToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export interface KanbanColumn {
  id: string;
  workspace_id: string;
  name: string;
  color: string;       // Tailwind bg class, e.g. 'bg-blue-400'
  position: number;
  status_key: string;  // slug used as Task['status'], e.g. 'in-progress'
  is_default: boolean;
}

interface KanbanColumnsStore {
  // columns keyed by workspaceId
  columnsByWorkspace: Record<string, KanbanColumn[]>;
  loadingWorkspaces: Set<string>;

  // NOTE: use useKanbanColumns(workspaceId) hook for reactive access;
  // columnsFor is for non-reactive reads only.
  columnsFor: (workspaceId: string) => KanbanColumn[];
  loadColumns: (workspaceId: string) => Promise<void>;
  addColumn: (workspaceId: string, userId: string, name: string, color?: string) => Promise<KanbanColumn>;
  updateColumn: (workspaceId: string, columnId: string, userId: string, updates: { name?: string; color?: string }) => Promise<void>;
  deleteColumn: (workspaceId: string, columnId: string, userId: string) => Promise<void>;
  reorderColumns: (workspaceId: string, userId: string, orderedIds: string[]) => Promise<void>;
}

export const useKanbanColumnsStore = create<KanbanColumnsStore>()((set, get) => ({
  columnsByWorkspace: {},
  loadingWorkspaces: new Set(),

  columnsFor: (workspaceId) => {
    return get().columnsByWorkspace[workspaceId] ?? [];
  },

  loadColumns: async (workspaceId) => {
    const { loadingWorkspaces } = get();
    if (loadingWorkspaces.has(workspaceId)) return;

    set((s) => ({ loadingWorkspaces: new Set([...s.loadingWorkspaces, workspaceId]) }));

    try {
      const res = await fetch(`/api/workspace/${workspaceId}/columns`, {
        headers: authHeaders(),
      });
      if (!res.ok) throw new Error('Failed to load columns');
      const { columns } = await res.json() as { columns: KanbanColumn[] };
      set((s) => ({
        columnsByWorkspace: { ...s.columnsByWorkspace, [workspaceId]: columns },
      }));
    } catch (err) {
      console.error('[kanbanColumns] load error:', err);
    } finally {
      set((s) => {
        const next = new Set(s.loadingWorkspaces);
        next.delete(workspaceId);
        return { loadingWorkspaces: next };
      });
    }
  },

  addColumn: async (workspaceId, userId, name, color = 'bg-gray-400') => {
    const res = await fetch(`/api/workspace/${workspaceId}/columns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, name, color }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to add column' }));
      throw new Error((err as { error?: string }).error ?? 'Failed to add column');
    }
    const { column } = await res.json() as { column: KanbanColumn };
    set((s) => ({
      columnsByWorkspace: {
        ...s.columnsByWorkspace,
        [workspaceId]: [...(s.columnsByWorkspace[workspaceId] ?? []), column],
      },
    }));
    return column;
  },

  updateColumn: async (workspaceId, columnId, userId, updates) => {
    const res = await fetch(`/api/workspace/${workspaceId}/columns/${columnId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, ...updates }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to update column' }));
      throw new Error((err as { error?: string }).error ?? 'Failed to update column');
    }
    const { column } = await res.json() as { column: KanbanColumn };
    set((s) => ({
      columnsByWorkspace: {
        ...s.columnsByWorkspace,
        [workspaceId]: (s.columnsByWorkspace[workspaceId] ?? []).map((c) =>
          c.id === columnId ? column : c
        ),
      },
    }));
  },

  deleteColumn: async (workspaceId, columnId, userId) => {
    const res = await fetch(`/api/workspace/${workspaceId}/columns/${columnId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Failed to delete column' }));
      throw new Error((err as { error?: string }).error ?? 'Failed to delete column');
    }
    set((s) => ({
      columnsByWorkspace: {
        ...s.columnsByWorkspace,
        [workspaceId]: (s.columnsByWorkspace[workspaceId] ?? []).filter((c) => c.id !== columnId),
      },
    }));
  },

  reorderColumns: async (workspaceId, userId, orderedIds) => {
    // Optimistic update
    const current = get().columnsByWorkspace[workspaceId] ?? [];
    const reordered = orderedIds
      .map((id, idx) => {
        const col = current.find((c) => c.id === id);
        return col ? { ...col, position: idx } : null;
      })
      .filter(Boolean) as KanbanColumn[];

    set((s) => ({
      columnsByWorkspace: { ...s.columnsByWorkspace, [workspaceId]: reordered },
    }));

    await fetch(`/api/workspace/${workspaceId}/columns/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, order: orderedIds }),
    });
  },
}));

// Stable empty array — used as fallback so Zustand's reference equality check
// doesn't see a new [] on every render and trigger an infinite loop.
const EMPTY_COLUMNS: KanbanColumn[] = [];

/**
 * Reactive hook — subscribes to columnsByWorkspace so components re-render
 * whenever columns for the given workspace change (add/update/delete/reorder).
 * Use this in components instead of columnsFor().
 */
export function useKanbanColumns(workspaceId: string): KanbanColumn[] {
  return useKanbanColumnsStore((s) => s.columnsByWorkspace[workspaceId] ?? EMPTY_COLUMNS);
}
