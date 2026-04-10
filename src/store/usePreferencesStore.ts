import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface PreferencesStore {
  // Customization
  confettiOnComplete: boolean;
  tasksDefaultView: 'list' | 'kanban';
  pinnedTaskIds: string[];

  setConfettiOnComplete: (v: boolean) => void;
  setTasksDefaultView: (v: 'list' | 'kanban') => void;
  pinTask: (id: string) => void;
  unpinTask: (id: string) => void;
  isPinned: (id: string) => boolean;
}

export const usePreferencesStore = create<PreferencesStore>()(
  persist(
    (set, get) => ({
      confettiOnComplete: true,
      tasksDefaultView: 'kanban',
      pinnedTaskIds: [],

      setConfettiOnComplete: (v) => set({ confettiOnComplete: v }),
      setTasksDefaultView: (v) => set({ tasksDefaultView: v }),
      pinTask: (id) => set((s) => ({ pinnedTaskIds: s.pinnedTaskIds.includes(id) ? s.pinnedTaskIds : [...s.pinnedTaskIds, id] })),
      unpinTask: (id) => set((s) => ({ pinnedTaskIds: s.pinnedTaskIds.filter((x) => x !== id) })),
      isPinned: (id) => get().pinnedTaskIds.includes(id),
    }),
    { name: 'queu-preferences' }
  )
);
