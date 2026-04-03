import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Workspace } from './types';

// Version bump clears stale localStorage (old mock workspaces)
const STORE_VERSION = 2;

interface WorkspaceStore {
  workspaces: Workspace[];
  currentWorkspaceId: string;
  currentWorkspace: () => Workspace | undefined;
  setCurrentWorkspace: (id: string) => void;
  addWorkspace: (workspace: Omit<Workspace, 'id'>) => Workspace;
  updateWorkspace: (id: string, updates: Partial<Omit<Workspace, 'id'>>) => void;
  deleteWorkspace: (id: string) => void;
}

const PLACEHOLDER: Workspace = {
  id: '',
  name: 'No workspace',
  type: 'work',
  color: 'bg-gray-400',
  memberCount: 0,
};

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set, get) => ({
      workspaces: [],
      currentWorkspaceId: '',

      currentWorkspace: () => {
        const { workspaces, currentWorkspaceId } = get();
        if (!workspaces.length) return PLACEHOLDER;
        return workspaces.find((w) => w.id === currentWorkspaceId) ?? workspaces[0];
      },

      setCurrentWorkspace: (id) => set({ currentWorkspaceId: id }),

      addWorkspace: (workspace) => {
        const newWorkspace: Workspace = { ...workspace, id: `ws-${Date.now()}` };
        set((state) => ({
          workspaces: [...state.workspaces, newWorkspace],
          currentWorkspaceId: state.workspaces.length === 0 ? newWorkspace.id : state.currentWorkspaceId,
        }));
        return newWorkspace;
      },

      updateWorkspace: (id, updates) =>
        set((state) => ({
          workspaces: state.workspaces.map((w) =>
            w.id === id ? { ...w, ...updates } : w
          ),
        })),

      deleteWorkspace: (id) =>
        set((state) => {
          if (state.workspaces.length <= 1) return state; // can't delete last
          const remaining = state.workspaces.filter((w) => w.id !== id);
          const nextId =
            state.currentWorkspaceId === id ? remaining[0].id : state.currentWorkspaceId;
          return { workspaces: remaining, currentWorkspaceId: nextId };
        }),
    }),
    {
      name: 'queu-workspaces',
      version: STORE_VERSION,
      // On version mismatch, Zustand will reset to initial state automatically
    }
  )
);
