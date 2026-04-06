import { create } from 'zustand';
import { brainDump, type BrainDumpSession, type BrainDumpItem } from '@/lib/api';
import { useTaskStore } from './useTaskStore';

interface BrainDumpStore {
  sessions: BrainDumpSession[];
  isLoading: boolean;
  pendingCount: number;

  loadPending: (userId: string) => Promise<void>;
  addSession: (session: BrainDumpSession) => void;
  updateItem: (itemId: string, updates: Partial<BrainDumpItem>) => Promise<void>;
  commitItem: (itemId: string, userId: string) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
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
      console.error('[useBrainDumpStore] loadPending:', err);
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

  updateItem: async (itemId, updates) => {
    // Optimistic
    set((state) => ({
      sessions: state.sessions.map((s) => ({
        ...s,
        brain_dump_items: s.brain_dump_items.map((i) =>
          i.id === itemId ? { ...i, ...updates } : i
        ),
      })),
    }));
    await brainDump.updateItem(itemId, updates);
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
    await useTaskStore.getState().loadFromSupabase(userId);
  },

  deleteItem: async (itemId) => {
    await brainDump.deleteItem(itemId);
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
