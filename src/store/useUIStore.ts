import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createScopedStorage } from '@/lib/clientStateScope';

interface UIStore {
  // null = all projects; 'unassigned' = items where project_id is null
  selectedProjectId: string | null;
  sidebarCollapsed: boolean;
  setSelectedProjectId: (id: string | null) => void;
  clearProjectFilter: () => void;
  toggleSidebar: () => void;
}

export const useUIStore = create<UIStore>()(
  persist(
    (set) => ({
      selectedProjectId: null,
      sidebarCollapsed: false,
      setSelectedProjectId: (id) => set({ selectedProjectId: id }),
      clearProjectFilter: () => set({ selectedProjectId: null }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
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
