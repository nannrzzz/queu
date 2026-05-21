import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createScopedStorage } from '@/lib/clientStateScope';

interface DigestSchedule {
  enabled: boolean;
  day: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
  time: string; // HH:MM 24h
}

interface PreferencesStore {
  // Customization
  confettiOnComplete: boolean;
  tasksDefaultView: 'list' | 'kanban';
  pinnedTaskIds: string[];
  digestSchedule: DigestSchedule;
  /** Workspace ID to switch to automatically on login */
  defaultWorkspaceId: string | null;

  setConfettiOnComplete: (v: boolean) => void;
  setTasksDefaultView: (v: 'list' | 'kanban') => void;
  pinTask: (id: string) => void;
  unpinTask: (id: string) => void;
  isPinned: (id: string) => boolean;
  setDigestSchedule: (s: DigestSchedule) => void;
  setDefaultWorkspace: (id: string | null) => void;
}

export type { DigestSchedule };

export const usePreferencesStore = create<PreferencesStore>()(
  persist(
    (set, get) => ({
      confettiOnComplete: true,
      tasksDefaultView: 'kanban',
      pinnedTaskIds: [],
      digestSchedule: { enabled: false, day: 'monday', time: '08:00' },
      defaultWorkspaceId: null,

      setConfettiOnComplete: (v) => set({ confettiOnComplete: v }),
      setTasksDefaultView: (v) => set({ tasksDefaultView: v }),
      pinTask: (id) => set((s) => ({ pinnedTaskIds: s.pinnedTaskIds.includes(id) ? s.pinnedTaskIds : [...s.pinnedTaskIds, id] })),
      unpinTask: (id) => set((s) => ({ pinnedTaskIds: s.pinnedTaskIds.filter((x) => x !== id) })),
      isPinned: (id) => get().pinnedTaskIds.includes(id),
      setDigestSchedule: (s) => set({ digestSchedule: s }),
      setDefaultWorkspace: (id) => set({ defaultWorkspaceId: id }),
    }),
    {
      name: 'queu-preferences',
      version: 1,
      storage: createJSONStorage(() => createScopedStorage('queu-preferences')),
      skipHydration: true,
    }
  )
);
