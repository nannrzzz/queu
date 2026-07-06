import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  fathom,
  type FathomImportDetail,
  type FathomImportSummary,
  type FathomSuggestion,
} from '@/lib/api';
import { createScopedStorage } from '@/lib/clientStateScope';
import { reportStoreLoadError } from './storeErrors';

interface FathomStore {
  imports: FathomImportSummary[];
  isLoaded: boolean;
  loadError: string | null;
  loadImports: () => Promise<void>;
  getImport: (id: string) => Promise<{ import: FathomImportDetail; suggestions: FathomSuggestion[] }>;
  assignImport: (importId: string, workspaceId: string, projectId?: string | null) => Promise<void>;
  acceptSuggestion: (
    id: string,
    body: {
      workspace_id: string;
      project_id?: string | null;
      title?: string;
      priority?: 'low' | 'medium' | 'high';
      due_date?: string | null;
    }
  ) => Promise<{ task: unknown; suggestion: FathomSuggestion }>;
  dismissSuggestion: (id: string) => Promise<void>;
  editSuggestion: (id: string, body: { title?: string; assignee_name?: string }) => Promise<void>;
  unreconciledCount: () => number;
}

export const useFathomStore = create<FathomStore>()(
  persist(
    (set, get) => ({
      imports: [],
      isLoaded: false,
      loadError: null,

      loadImports: async () => {
        try {
          const { imports } = await fathom.listImports();
          set({ imports, isLoaded: true, loadError: null });
        } catch (error) {
          const message = reportStoreLoadError({
            store: 'useFathomStore',
            op: 'loadImports',
            error: error instanceof Error ? error : new Error(String(error)),
          });
          set({ isLoaded: true, loadError: message });
        }
      },

      getImport: async (id) => fathom.getImport(id),

      assignImport: async (importId, workspaceId, projectId) => {
        await fathom.assignImport(importId, {
          workspace_id: workspaceId,
          project_id: projectId ?? null,
        });
        await get().loadImports();
      },

      acceptSuggestion: async (id, body) => {
        const result = await fathom.acceptSuggestion(id, body);
        await get().loadImports();
        return result;
      },

      dismissSuggestion: async (id) => {
        await fathom.dismissSuggestion(id);
        await get().loadImports();
      },

      editSuggestion: async (id, body) => {
        await fathom.editSuggestion(id, body);
        await get().loadImports();
      },

      unreconciledCount: () => get().imports.filter((entry) => entry.status !== 'assigned').length,
    }),
    {
      name: 'queu-fathom-imports',
      version: 1,
      storage: createJSONStorage(() => createScopedStorage('queu-fathom-imports')),
      skipHydration: true,
      partialize: (state) => ({ imports: state.imports }),
    }
  )
);
