import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createScopedStorage } from '@/lib/clientStateScope';

interface UIStore {
  // null = all projects; 'unassigned' = items where project_id is null
  selectedProjectId: string | null;
  sidebarCollapsed: boolean;
  meetingDrawerId: string | null;
  setSelectedProjectId: (id: string | null) => void;
  clearProjectFilter: () => void;
  toggleSidebar: () => void;
  openMeeting: (id: string) => void;
  closeMeeting: () => void;
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      selectedProjectId: null,
      sidebarCollapsed: false,
      meetingDrawerId: null,
      setSelectedProjectId: (id) => set({ selectedProjectId: id }),
      clearProjectFilter: () => set({ selectedProjectId: null }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      openMeeting: (id) => set({ meetingDrawerId: id }),
      closeMeeting: () => set({ meetingDrawerId: null }),
    }),
    {
      name: 'queu-ui',
      version: 1,
      storage: createJSONStorage(() => createScopedStorage('queu-ui')),
      skipHydration: true,
      partialize: (state) => ({
        selectedProjectId: state.selectedProjectId,
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    }
  )
);
