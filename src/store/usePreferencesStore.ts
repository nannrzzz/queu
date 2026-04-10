import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface PreferencesStore {
  // Customization
  confettiOnComplete: boolean;
  tasksDefaultView: 'list' | 'kanban';

  setConfettiOnComplete: (v: boolean) => void;
  setTasksDefaultView: (v: 'list' | 'kanban') => void;
}

export const usePreferencesStore = create<PreferencesStore>()(
  persist(
    (set) => ({
      confettiOnComplete: true,
      tasksDefaultView: 'kanban',

      setConfettiOnComplete: (v) => set({ confettiOnComplete: v }),
      setTasksDefaultView: (v) => set({ tasksDefaultView: v }),
    }),
    { name: 'queu-preferences' }
  )
);
