import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { supabase } from '@/lib/supabase';
import type { Workspace } from './types';

// Version bump clears stale localStorage (old mock workspaces)
const STORE_VERSION = 4;

interface WorkspaceStore {
  workspaces: Workspace[];
  currentWorkspaceId: string;
  isLoaded: boolean; // true once we've fetched from Supabase
  currentWorkspace: () => Workspace | undefined;
  setCurrentWorkspace: (id: string) => void;
  // Supabase-backed operations — all require userId
  loadFromSupabase: (userId: string) => Promise<void>;
  addWorkspace: (workspace: Omit<Workspace, 'id'>, userId: string) => Promise<Workspace>;
  updateWorkspace: (id: string, updates: Partial<Omit<Workspace, 'id'>>, userId: string) => Promise<void>;
  deleteWorkspace: (id: string, userId: string) => Promise<void>;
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
      isLoaded: false,

      currentWorkspace: () => {
        const { workspaces, currentWorkspaceId } = get();
        if (!workspaces.length) return PLACEHOLDER;
        return workspaces.find((w) => w.id === currentWorkspaceId) ?? workspaces[0];
      },

      setCurrentWorkspace: (id) => set({ currentWorkspaceId: id }),

      loadFromSupabase: async (userId: string) => {
        const { data, error } = await supabase
          .from('workspaces')
          .select('id, name, type, color, member_count, event_label')
          .eq('owner_id', userId)
          .order('created_at', { ascending: true });

        if (error) {
          console.error('[workspaces] load error:', error.message);
          return;
        }

        const workspaces: Workspace[] = (data ?? []).map((row) => ({
          id: row.id as string,
          name: row.name as string,
          type: (row.type as Workspace['type']) ?? 'work',
          color: (row.color as string) ?? 'bg-blue-500',
          memberCount: (row.member_count as number) ?? 1,
          eventLabel: (row.event_label as string | null) ?? undefined,
        }));

        set((state) => ({
          workspaces,
          isLoaded: true,
          // Keep currentWorkspaceId if it still exists, otherwise use first
          currentWorkspaceId:
            workspaces.find((w) => w.id === state.currentWorkspaceId)?.id ??
            workspaces[0]?.id ??
            '',
        }));
      },

      addWorkspace: async (workspace, userId) => {
        const { data, error } = await supabase
          .from('workspaces')
          .insert({
            owner_id: userId,
            name: workspace.name,
            type: workspace.type,
            color: workspace.color,
            member_count: workspace.memberCount ?? 1,
            event_label: workspace.eventLabel ?? null,
          })
          .select('id, name, type, color, member_count, event_label')
          .single();

        if (error || !data) {
          console.error('[workspaces] insert error:', error?.message);
          throw new Error(error?.message ?? 'Failed to create workspace');
        }

        const newWorkspace: Workspace = {
          id: data.id as string,
          name: data.name as string,
          type: (data.type as Workspace['type']) ?? 'work',
          color: (data.color as string) ?? 'bg-blue-500',
          memberCount: (data.member_count as number) ?? 1,
          eventLabel: (data.event_label as string | null) ?? undefined,
        };

        set((state) => ({
          workspaces: [...state.workspaces, newWorkspace],
          currentWorkspaceId: state.workspaces.length === 0 ? newWorkspace.id : state.currentWorkspaceId,
        }));

        return newWorkspace;
      },

      updateWorkspace: async (id, updates, userId) => {
        const dbUpdates: Record<string, unknown> = {};
        if (updates.name !== undefined) dbUpdates.name = updates.name;
        if (updates.type !== undefined) dbUpdates.type = updates.type;
        if (updates.color !== undefined) dbUpdates.color = updates.color;
        if (updates.memberCount !== undefined) dbUpdates.member_count = updates.memberCount;
        if (updates.eventLabel !== undefined) dbUpdates.event_label = updates.eventLabel ?? null;

        const { error } = await supabase
          .from('workspaces')
          .update(dbUpdates)
          .eq('id', id)
          .eq('owner_id', userId);

        if (error) {
          console.error('[workspaces] update error:', error.message);
          throw new Error(error.message);
        }

        set((state) => ({
          workspaces: state.workspaces.map((w) =>
            w.id === id ? { ...w, ...updates } : w
          ),
        }));
      },

      deleteWorkspace: async (id, userId) => {
        const { workspaces } = get();
        if (workspaces.length <= 1) return;

        const { error } = await supabase
          .from('workspaces')
          .delete()
          .eq('id', id)
          .eq('owner_id', userId);

        if (error) {
          console.error('[workspaces] delete error:', error.message);
          throw new Error(error.message);
        }

        set((state) => {
          const remaining = state.workspaces.filter((w) => w.id !== id);
          const nextId =
            state.currentWorkspaceId === id ? remaining[0]?.id ?? '' : state.currentWorkspaceId;
          return { workspaces: remaining, currentWorkspaceId: nextId };
        });
      },
    }),
    {
      name: 'queu-workspaces',
      version: STORE_VERSION,
      // On version mismatch, Zustand resets to initial state
    }
  )
);
