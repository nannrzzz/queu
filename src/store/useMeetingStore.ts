import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { supabase } from '@/lib/supabase';
import type { Json } from '@/lib/database';
import type { Meeting } from './types';
import { createScopedStorage } from '@/lib/clientStateScope';
import { reportStoreLoadError, reportStoreWriteError } from './storeErrors';

declare module './types' {
  interface Meeting {
    workspaceId?: string;
  }
}

interface DbMeeting {
  id: string;
  user_id: string;
  title: string;
  date_label: string | null;
  time_label: string | null;
  raw_start: string | null;
  project: string | null;
  project_color: string | null;
  is_past: boolean | null;
  attendees: Meeting['attendees'] | null;
  additional_attendees: number | null;
  project_id: string | null;
  workspace_id: string | null;
  zoom_meeting_id: string | null;
  zoom_join_url: string | null;
  recurrence: string | null;
  recurrence_end_date: string | null;
  duration_minutes: number | null;
  google_event_id: string | null;
  location: string | null;
  description: string | null;
  brief_data: Meeting['briefData'] | null;
  brief_generated_at: string | null;
}

interface MeetingStore {
  meetings: Meeting[];
  isLoaded: boolean;
  loadError: string | null;
  clearLoadError: () => void;
  addMeeting: (meeting: Omit<Meeting, 'id'>) => void;
  getMeeting: (id: string) => Meeting | undefined;
  getUpcoming: () => Meeting[];
  getPast: () => Meeting[];
  getByWorkspace: (workspaceId: string, includeUnassigned?: boolean) => Meeting[];
  setMeetings: (meetings: Meeting[], userId?: string) => Promise<void>;
  assignProject: (meetingId: string, projectId: string | null, userId: string, workspaceId?: string | null) => Promise<void>;
  updateMeeting: (meetingId: string, patch: Partial<Meeting>, userId: string) => Promise<void>;
  updateMeetingLocal: (id: string, patch: Partial<Meeting>) => void;
  loadFromSupabase: (userId: string) => Promise<void>;
}

export const useMeetingStore = create<MeetingStore>()(
  persist(
    (set, get) => ({
      meetings: [],
      isLoaded: false,
      loadError: null,
      clearLoadError: () => set({ loadError: null }),

      addMeeting: (meeting) =>
        set((state) => ({
          meetings: [...state.meetings, { ...meeting, id: Date.now().toString() }],
          isLoaded: true,
        })),

      getMeeting: (id) => get().meetings.find((m) => m.id === id),

      getUpcoming: () => get().meetings.filter((m) => !m.isPast),

      getPast: () => get().meetings.filter((m) => m.isPast),

      getByWorkspace: (workspaceId, includeUnassigned = true) =>
        get().meetings.filter((m) => {
          if (!workspaceId) return includeUnassigned ? !m.workspaceId : false;
          return m.workspaceId === workspaceId || (includeUnassigned && !m.workspaceId);
        }),

      updateMeeting: async (meetingId, patch, userId) => {
        set((state) => ({
          meetings: state.meetings.map((m) =>
            m.id === meetingId ? { ...m, ...patch } : m
          ),
          isLoaded: true,
        }));
        const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (patch.title !== undefined) dbPatch.title = patch.title;
        if (patch.rawStart !== undefined) {
          dbPatch.raw_start = patch.rawStart;
          const d = new Date(patch.rawStart);
          dbPatch.date_label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          dbPatch.time_label = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
          dbPatch.is_past = d < new Date();
        }
        if (patch.date !== undefined) dbPatch.date_label = patch.date;
        if (patch.time !== undefined) dbPatch.time_label = patch.time;
        if (patch.recurrence !== undefined) dbPatch.recurrence = patch.recurrence;
        if (patch.recurrenceEndDate !== undefined) dbPatch.recurrence_end_date = patch.recurrenceEndDate;
        if (patch.durationMinutes !== undefined) dbPatch.duration_minutes = patch.durationMinutes;
        if (patch.location !== undefined) dbPatch.location = patch.location;
        if (patch.description !== undefined) dbPatch.description = patch.description;
        if (patch.workspaceId !== undefined) dbPatch.workspace_id = patch.workspaceId ?? null;
        const { error } = await supabase
          .from('meetings')
          .update(dbPatch)
          .eq('id', meetingId)
          .eq('user_id', userId);
        if (error) console.error('[useMeetingStore] updateMeeting error:', error);
      },

      updateMeetingLocal: (id, patch) =>
        set((state) => ({
          meetings: state.meetings.map((m) => (m.id === id ? { ...m, ...patch } : m)),
          isLoaded: true,
        })),

      assignProject: async (meetingId, projectId, userId, workspaceId) => {
        set((state) => ({
          meetings: state.meetings.map((m) =>
            m.id === meetingId ? { ...m, projectId: projectId ?? undefined, workspaceId: workspaceId ?? m.workspaceId } : m
          ),
          isLoaded: true,
        }));
        const dbPatch: Record<string, unknown> = { project_id: projectId };
        if (workspaceId !== undefined) dbPatch.workspace_id = workspaceId;
        const { error } = await supabase
          .from('meetings')
          .update(dbPatch)
          .eq('id', meetingId)
          .eq('user_id', userId);
        if (error) console.error('[useMeetingStore] assignProject error:', error);
      },

      setMeetings: async (meetings, userId) => {
        set({ meetings, isLoaded: true });
        if (userId) {
          await upsertMeetingsToSupabase(meetings, userId);
        }
      },

      loadFromSupabase: async (userId) => {
        const { data, error } = await supabase
          .from('meetings')
          .select('id, user_id, title, date_label, time_label, raw_start, project, project_color, is_past, attendees, additional_attendees, project_id, workspace_id, zoom_meeting_id, zoom_join_url, recurrence, recurrence_end_date, duration_minutes, google_event_id, location, description, brief_data, brief_generated_at')
          .eq('user_id', userId)
          .order('raw_start', { ascending: true });

        if (error) {
          const message = reportStoreLoadError({ store: 'useMeetingStore', op: 'loadFromSupabase', error });
          set({ isLoaded: true, loadError: message });
          return;
        }

        const meetings: Meeting[] = (data as DbMeeting[]).map((row) => ({
          id: row.id,
          title: row.title,
          date: row.date_label ?? '',
          time: row.time_label ?? '',
          project: row.project ?? 'Calendar',
          projectColor: row.project_color ?? 'bg-blue-500',
          isPast: row.is_past ?? false,
          attendees: row.attendees ?? [],
          additionalAttendees: row.additional_attendees ?? undefined,
          rawStart: row.raw_start ?? undefined,
          projectId: row.project_id ?? undefined,
          workspaceId: row.workspace_id ?? undefined,
          zoomMeetingId: row.zoom_meeting_id ?? undefined,
          zoomJoinUrl: row.zoom_join_url ?? undefined,
          recurrence: row.recurrence ?? undefined,
          recurrenceEndDate: row.recurrence_end_date ?? undefined,
          durationMinutes: row.duration_minutes ?? undefined,
          googleEventId: row.google_event_id ?? undefined,
          location: row.location ?? undefined,
          description: row.description ?? undefined,
          briefData: row.brief_data ?? null,
          briefGeneratedAt: row.brief_generated_at ?? null,
        }));

        set({ meetings, isLoaded: true, loadError: null });
      },
    }),
    {
      name: 'queu-meetings',
      version: 1,
      storage: createJSONStorage(() => createScopedStorage('queu-meetings')),
      skipHydration: true,
      partialize: (state) => ({ meetings: state.meetings }),
    }
  )
);

async function upsertMeetingsToSupabase(meetings: Meeting[], userId: string) {
  if (!meetings.length) return;

  if (!userId) {
    console.warn('[useMeetingStore] Skipping upsert: no userId provided.');
    return;
  }

  // Pass 73c (2026-06-08) made meetings.workspace_id NOT NULL. If a meeting
  // somehow lost its workspaceId (legacy state from before Pass 62, an
  // ad-hoc create without a workspace, etc.) we must drop it from the
  // upsert instead of sending workspace_id: null which now triggers a 400
  // constraint violation and silently nukes calendar sync.
  const orphans = meetings.filter((m) => !m.workspaceId);
  if (orphans.length > 0) {
    console.warn(
      `[useMeetingStore] Skipping ${orphans.length} meeting upsert(s) — missing workspaceId. ` +
      `Pass 73c requires every meeting row to be anchored to a workspace. ` +
      `Sample IDs:`,
      orphans.slice(0, 5).map((m) => m.id),
    );
  }

  const rows = meetings
    .filter((m) => !!m.workspaceId)
    .map((m) => ({
      id: m.id,
      user_id: userId,
      title: m.title,
      date_label: m.date,
      time_label: m.time,
      raw_start: m.rawStart ?? null,
      project: m.project,
      project_color: m.projectColor,
      is_past: m.isPast,
      attendees: m.attendees as unknown as Json[],
      additional_attendees: m.additionalAttendees ?? null,
      project_id: m.projectId ?? null,
      workspace_id: m.workspaceId as string,
      zoom_meeting_id: m.zoomMeetingId ?? null,
      zoom_join_url: m.zoomJoinUrl ?? null,
      // brief_data and brief_generated_at are managed by MeetingBriefPanel directly
      updated_at: new Date().toISOString(),
    }));

  if (rows.length === 0) {
    return;
  }

  const ids = meetings.map((m) => m.id);
  const { data: existingRows, error: selectErr } = await supabase
    .from('meetings')
    .select('id, user_id')
    .in('id', ids);

  if (selectErr) {
    console.error('[useMeetingStore] upsert pre-check error:', selectErr);
    return;
  }

  const poisonedIds = new Set(
    (existingRows ?? [])
      .filter((row) => row.user_id && row.user_id !== userId)
      .map((row) => row.id)
  );

  if (poisonedIds.size > 0) {
    const sample = Array.from(poisonedIds).slice(0, 10);
    console.warn(
      `[useMeetingStore] Skipping ${poisonedIds.size} meeting upsert(s) — row(s) have a different user_id (possible historical data). Sample IDs:`,
      sample
    );
  }

  const safeRows = rows.filter((r) => !poisonedIds.has(r.id));
  if (safeRows.length === 0) return;

  const { error } = await supabase
    .from('meetings')
    .upsert(safeRows, { onConflict: 'id' });

  if (error) {
    console.error('[useMeetingStore] upsert error:', error);
  }
}
