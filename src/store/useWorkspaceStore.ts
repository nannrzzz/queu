import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { freshAuthHeaders } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { reportStoreLoadError } from './storeErrors';
import type { HomeWidgetConfig } from '@/lib/homeWidgets';
import type { Json } from '@/lib/database';
import { createScopedStorage } from '@/lib/clientStateScope';
import type { Workspace } from './types';

// Version bump clears stale localStorage (old mock workspaces)
const STORE_VERSION = 5;

interface WorkspaceStore {
  workspaces: Workspace[];
  currentWorkspaceId: string;
  isLoaded: boolean; // true once we've fetched from Supabase
  // Q-20260616 (endless-spinner fix): records a startup load failure so the
  // UI can show a retry screen instead of hanging on the spinner forever.
  loadError: string | null;
  clearLoadError: () => void;
  currentWorkspace: () => Workspace | undefined;
  setCurrentWorkspace: (id: string) => void;
  // Supabase-backed operations — all require userId
  loadFromSupabase: (userId: string) => Promise<void>;
  addWorkspace: (workspace: Omit<Workspace, 'id'>, userId: string) => Promise<Workspace>;
  addWorkspaceWithGate: (workspace: Omit<Workspace, 'id'>, userId: string) => Promise<Workspace>;
  updateWorkspace: (id: string, updates: Partial<Omit<Workspace, 'id'>>, userId: string) => Promise<void>;
  applyPaletteLocal: (workspaceId: string, updates: { paletteId: string | null; customPalette?: unknown | null }) => void;
  setBrainDumpDefaultDue: (workspaceId: string, value: NonNullable<Workspace['brainDumpDefaultDue']>) => Promise<void>;
  updateHomeLayout: (workspaceId: string, layout: HomeWidgetConfig[]) => Promise<void>;
  deleteWorkspace: (id: string, userId: string) => Promise<void>;
}

// Quinn Q-20260610-012: trim the client-visible column set on workspace
// list reads. stripe_customer_id / stripe_subscription_id are not used
// anywhere in the UI today (audited 2026-06-10) and have no business going
// over the wire on every workspace switch (defense-in-depth around the anon
// key). home_widget_layout is jsonb that can be substantial; we don't need
// it on every workspace switch — it gets fetched on demand for the active
// workspace via loadHomeLayout below.
type WorkspaceLoadRow = {
  id: string;
  owner_id: string;
  created_at?: string;
  name: string;
  type: string;
  color: string;
  member_count: number;
  event_label: string | null;
  brain_dump_default_due: string | null;
  plan: Workspace['plan'] | null;
  plan_status: Workspace['planStatus'] | null;
  plan_renews_at: string | null;
  plan_renewed_at: string | null;
};

const WORKSPACE_LIST_COLUMNS =
  'id, owner_id, created_at, name, type, color, member_count, event_label, brain_dump_default_due, plan, plan_status, plan_renews_at, plan_renewed_at';

const PLACEHOLDER: Workspace = {
  id: '',
  name: 'No workspace',
  type: 'work',
  color: 'bg-gray-400',
  memberCount: 0,
};

function mapWorkspaceRow(row: WorkspaceLoadRow, aiEnabled = false): Workspace {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    type: (row.type as Workspace['type']) ?? 'work',
    color: row.color ?? 'bg-blue-500',
    memberCount: row.member_count ?? 1,
    eventLabel: row.event_label ?? undefined,
    brainDumpDefaultDue: (row.brain_dump_default_due as Workspace['brainDumpDefaultDue']) ?? 'this_week',
    homeWidgetLayout: null, // fetched on demand for active workspace
    plan: row.plan ?? undefined,
    planStatus: row.plan_status ?? undefined,
    planRenewsAt: row.plan_renews_at ?? null,
    planRenewedAt: row.plan_renewed_at ?? null,
    paletteId: (row as any).palette_id ?? null,
    customPalette: (row as any).custom_palette ?? null,
    stripeCustomerId: null, // Quinn Q-20260610-012: not exposed to client
    stripeSubscriptionId: null,
    aiEnabled,
    aiMessagesThisPeriod: 0,
  };
}

function upsertWorkspace(workspaces: Workspace[], next: Workspace): Workspace[] {
  const idx = workspaces.findIndex((w) => w.id === next.id);
  if (idx < 0) return [...workspaces, next];
  const copy = [...workspaces];
  copy[idx] = { ...copy[idx], ...next };
  return copy;
}

export const useWorkspaceStore = create<WorkspaceStore>()(
  persist(
    (set, get) => ({
      workspaces: [],
      currentWorkspaceId: '',
      isLoaded: false,
      loadError: null,

      clearLoadError: () => set({ loadError: null }),

      currentWorkspace: () => {
        const { workspaces, currentWorkspaceId } = get();
        if (!workspaces.length) return PLACEHOLDER;
        return workspaces.find((w) => w.id === currentWorkspaceId) ?? workspaces[0];
      },

      setCurrentWorkspace: (id) => set({ currentWorkspaceId: id }),

      loadFromSupabase: async (userId: string) => {
        const { data: billingData, error: billingError } = await supabase
          .from('account_billing')
          .select('tier, ai_workspace_quota')
          .eq('user_id', userId)
          .maybeSingle();

        if (billingError) {
          console.error('[workspaces] load error (billing):', billingError.message);
        }

        const billingRow = billingData as { tier?: string; ai_workspace_quota?: number } | null;
        const aiQuota = billingRow && billingRow.tier !== 'free'
          ? Math.max(0, Number(billingRow.ai_workspace_quota ?? 0))
          : 0;

        // Fetch workspaces the user owns
        const { data: ownedData, error: ownedError } = await supabase
          .from('workspaces')
          .select(WORKSPACE_LIST_COLUMNS)
          .eq('owner_id', userId)
          .order('created_at', { ascending: true });

        if (ownedError) {
          // Endless-spinner fix: previously this bailed with a bare `return`,
          // leaving `isLoaded === false` forever. Any startup fetch failure
          // (DNS blip, offline, flaky mobile data) then hung App.tsx on the
          // loading spinner with no recovery. Now we flip `isLoaded` and record
          // the error so the UI can render a retry screen. Mirrors useTaskStore.
          const message = reportStoreLoadError({ store: 'useWorkspaceStore', op: 'loadFromSupabase', error: ownedError });
          set({ isLoaded: true, loadError: message });
          return;
        }

        // Also fetch workspaces the user is a member of (invited)
        // workspace_members.workspace_id is text, not a FK — must do two queries
        const { data: memberRows, error: membershipError } = await supabase
          .from('workspace_members')
          .select('workspace_id')
          .eq('user_id', userId)
          .eq('status', 'active');

        if (membershipError) {
          console.error('[workspaces] load error (memberships):', membershipError.message);
        }

        // Fetch the actual workspace rows for each membership
        const memberWorkspaceIds = (memberRows ?? [])
          .map((r) => (r as { workspace_id: string }).workspace_id)
          .filter(Boolean);

        let memberWorkspaces: WorkspaceLoadRow[] = [];
        if (memberWorkspaceIds.length > 0) {
          const { data: mwData } = await supabase
            .from('workspaces')
            .select(WORKSPACE_LIST_COLUMNS)
            .in('id', memberWorkspaceIds);
          memberWorkspaces = (mwData ?? []) as typeof memberWorkspaces;
        }

        // Merge: owned first, then joined (deduplicate by id)
        const seen = new Set<string>();
        const allRows: WorkspaceLoadRow[] = [];

        for (const row of ownedData ?? []) {
          if (!seen.has(row.id as string)) {
            seen.add(row.id as string);
            allRows.push(row as WorkspaceLoadRow);
          }
        }

        for (const ws of memberWorkspaces) {
          if (!seen.has(ws.id)) {
            seen.add(ws.id);
            allRows.push(ws);
          }
        }

        const ownedAiEnabledIds = new Set<string>();
        if (aiQuota > 0) {
          for (const row of (ownedData ?? []).slice(0, aiQuota)) {
            ownedAiEnabledIds.add(String((row as WorkspaceLoadRow).id));
          }
        }

        if (ownedAiEnabledIds.size === 0) {
          const legacyAiEnabled = (ownedData ?? [])
            .filter((row) => (row as WorkspaceLoadRow).plan === 'pro')
            .slice(0, 1);
          for (const row of legacyAiEnabled) {
            ownedAiEnabledIds.add(String((row as WorkspaceLoadRow).id));
          }
        }

        const workspaces: Workspace[] = allRows.map((row) => mapWorkspaceRow(row as WorkspaceLoadRow, ownedAiEnabledIds.has(row.id)));

        set((state) => ({
          workspaces,
          isLoaded: true,
          loadError: null,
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
          .select(WORKSPACE_LIST_COLUMNS)
          .single();

        if (error || !data) {
          console.error('[workspaces] insert error:', error?.message);
          throw new Error(error?.message ?? 'Failed to create workspace');
        }

        const newWorkspace = mapWorkspaceRow(data as WorkspaceLoadRow);

        const { error: memberErr } = await supabase
          .from('workspace_members')
          .insert({
            workspace_id: newWorkspace.id,
            user_id: userId,
            name: '',
            email: '',
            role: 'owner',
            status: 'active',
            joined_at: new Date().toISOString(),
          });

        // Ignore duplicate errors (DB trigger may have already inserted this row).
        if (memberErr && memberErr.code !== '23505' && !memberErr.message.toLowerCase().includes('duplicate')) {
          console.warn('[workspaces] owner member insert error (non-fatal):', memberErr.message);
        }
        // TODO: Pass G — profile refresh for legacy owner placeholders on session start.

        set((state) => ({
          workspaces: upsertWorkspace(state.workspaces, newWorkspace),
          currentWorkspaceId: state.workspaces.length === 0 ? newWorkspace.id : state.currentWorkspaceId,
        }));

        return newWorkspace;
      },

      addWorkspaceWithGate: async (workspace, userId) => {
        const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
        const response = await fetch('/api/workspace/create', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: workspace.name,
            type: workspace.type,
            color: workspace.color,
            memberCount: workspace.memberCount ?? 1,
          }),
        });

        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          code?: string;
          feature?: string;
          owned?: number;
          quota?: number;
          workspace?: WorkspaceLoadRow;
        };

        if (!response.ok || !payload.workspace) {
          const error = new Error(payload.error ?? `Failed to create workspace (${response.status})`) as Error & {
            code?: string;
            feature?: string;
            owned?: number;
            quota?: number;
          };
          error.code = payload.code;
          error.feature = payload.feature;
          error.owned = payload.owned;
          error.quota = payload.quota;
          throw error;
        }

        const newWorkspace = mapWorkspaceRow(payload.workspace);

        set((state) => ({
          workspaces: upsertWorkspace(state.workspaces, newWorkspace),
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
        if (updates.brainDumpDefaultDue !== undefined) dbUpdates.brain_dump_default_due = updates.brainDumpDefaultDue;
        if (updates.homeWidgetLayout !== undefined) dbUpdates.home_widget_layout = updates.homeWidgetLayout;
        if (updates.paletteId !== undefined) dbUpdates.palette_id = updates.paletteId;
        if (updates.customPalette !== undefined) dbUpdates.custom_palette = updates.customPalette;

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

      applyPaletteLocal: (workspaceId, updates) => {
        set((state) => ({
          workspaces: state.workspaces.map((workspace) => {
            if (workspace.id !== workspaceId) return workspace;
            return {
              ...workspace,
              paletteId: updates.paletteId,
              ...(updates.customPalette !== undefined ? { customPalette: updates.customPalette } : {}),
            };
          }),
        }));
      },

      setBrainDumpDefaultDue: async (workspaceId, value) => {
        set((state) => ({
          workspaces: state.workspaces.map((workspace) =>
            workspace.id === workspaceId ? { ...workspace, brainDumpDefaultDue: value } : workspace
          ),
        }));

        const { error } = await supabase
          .from('workspaces')
          .update({ brain_dump_default_due: value })
          .eq('id', workspaceId);

        if (error) {
          console.error('[workspaces] brain dump default due update error:', error.message);
          throw new Error(error.message);
        }
      },

      updateHomeLayout: async (workspaceId, layout) => {
        const previousLayout = get().workspaces.find((w) => w.id === workspaceId)?.homeWidgetLayout ?? null;

        set((state) => ({
          workspaces: state.workspaces.map((workspace) =>
            workspace.id === workspaceId ? { ...workspace, homeWidgetLayout: layout } : workspace
          ),
        }));

        const { error } = await supabase
          .from('workspaces')
          .update({ home_widget_layout: layout as unknown as Json[] })
          .eq('id', workspaceId);

        if (error) {
          set((state) => ({
            workspaces: state.workspaces.map((workspace) =>
              workspace.id === workspaceId ? { ...workspace, homeWidgetLayout: previousLayout } : workspace
            ),
          }));
          console.error('[workspaces] home layout update error:', error.message);
          throw new Error(error.message);
        }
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
      storage: createJSONStorage(() => createScopedStorage('queu-workspaces')),
      skipHydration: true,
      partialize: (state) => ({
        workspaces: state.workspaces,
        currentWorkspaceId: state.currentWorkspaceId,
      }),
      // On version mismatch, Zustand resets to initial state
    }
  )
);
