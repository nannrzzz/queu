import { create } from 'zustand';
import { brainDump, type BrainDumpSession, type BrainDumpItem } from '@/lib/api';
import { useTaskStore } from './useTaskStore';
import { reportStoreLoadError, reportStoreWriteError } from './storeErrors';

interface BrainDumpStore {
  sessions: BrainDumpSession[];
  isLoading: boolean;
  pendingCount: number;

  loadPending: (userId: string) => Promise<void>;
  addSession: (session: BrainDumpSession) => void;
  updateItem: (itemId: string, updates: Partial<BrainDumpItem>, userId: string) => Promise<void>;
  commitItem: (itemId: string, userId: string) => Promise<void>;
  deleteItem: (itemId: string, userId: string) => Promise<void>;
}

export const useBrainDumpStore = create<BrainDumpStore>((set, get) => ({
  sessions: [],
  isLoading: false,
  pendingCount: 0,

  loadPending: async (userId) => {
    set({ isLoading: true });
    try {
      const { sessions } = await brainDump.getPending(userId);
      const pendingCount = sessions.reduce(
        (acc, s) => acc + s.brain_dump_items.filter((i) => !i.committed).length,
        0
      );
      set({ sessions, pendingCount });
    } catch (err) {
      reportStoreLoadError({ store: 'useBrainDumpStore', op: 'loadPending', error: err as Error });
    } finally {
      set({ isLoading: false });
    }
  },

  addSession: (session) => {
    set((state) => {
      const sessions = [session, ...state.sessions];
      const pendingCount = sessions.reduce(
        (acc, s) => acc + s.brain_dump_items.filter((i) => !i.committed).length,
        0
      );
      return { sessions, pendingCount };
    });
  },

  updateItem: async (itemId, updates, userId) => {
    // Snapshot for rollback
    const snapshot = get().sessions;
    // Optimistic update
    set((state) => ({
      sessions: state.sessions.map((s) => ({
        ...s,
        brain_dump_items: s.brain_dump_items.map((i) =>
          i.id === itemId ? { ...i, ...updates } : i
        ),
      })),
    }));
    try {
      await brainDump.updateItem(itemId, updates, userId);
    } catch (err) {
      // Roll back on failure
      set({ sessions: snapshot });
      reportStoreWriteError({
        store: 'useBrainDumpStore',
        op: 'updateItem',
        error: err as Error,
        userMessage: 'Couldn’t save change. Reverted.',
      });
      throw err;
    }
  },

  commitItem: async (itemId, userId) => {
    await brainDump.commitItem(itemId, userId);
    set((state) => {
      const sessions = state.sessions.map((s) => ({
        ...s,
        brain_dump_items: s.brain_dump_items.map((i) =>
          i.id === itemId ? { ...i, committed: true } : i
        ),
      })).filter((s) => s.brain_dump_items.some((i) => !i.committed));

      const pendingCount = sessions.reduce(
        (acc, s) => acc + s.brain_dump_items.filter((i) => !i.committed).length,
        0
      );
      return { sessions, pendingCount };
    });
    // Reload tasks so they appear immediately
    await useTaskStore.getState().loadFromSupabase();
  },

  deleteItem: async (itemId, userId) => {
    await brainDump.deleteItem(itemId, userId);
    set((state) => {
      const sessions = state.sessions.map((s) => ({
        ...s,
        brain_dump_items: s.brain_dump_items.filter((i) => i.id !== itemId),
      })).filter((s) => s.brain_dump_items.some((i) => !i.committed));

      const pendingCount = sessions.reduce(
        (acc, s) => acc + s.brain_dump_items.filter((i) => !i.committed).length,
        0
      );
      return { sessions, pendingCount };
    });
  },
}));
