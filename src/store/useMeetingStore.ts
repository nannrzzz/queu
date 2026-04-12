import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { supabase } from '@/lib/supabase';
import type { Meeting } from './types';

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
  zoom_meeting_id: string | null;
  zoom_join_url: string | null;
  recurrence: string | null;
  recurrence_end_date: string | null;
  duration_minutes: number | null;
}

interface MeetingStore {
  meetings: Meeting[];
  addMeeting: (meeting: Omit<Meeting, 'id'>) => void;
  getMeeting: (id: string) => Meeting | undefined;
  getUpcoming: () => Meeting[];
  getPast: () => Meeting[];
  setMeetings: (meetings: Meeting[], userId?: string) => void;
  assignProject: (meetingId: string, projectId: string | null, userId: string) => Promise<void>;
  loadFromSupabase: (userId: string) => Promise<void>;
}

export const useMeetingStore = create<MeetingStore>()(
  persist(
    (set, get) => ({
      meetings: [],

      addMeeting: (meeting) =>
        set((state) => ({
          meetings: [...state.meetings, { ...meeting, id: Date.now().toString() }],
        })),

      getMeeting: (id) => get().meetings.find((m) => m.id === id),

      getUpcoming: () => get().meetings.filter((m) => !m.isPast),

      getPast: () => get().meetings.filter((m) => m.isPast),

      assignProject: async (meetingId, projectId, userId) => {
        set((state) => ({
          meetings: state.meetings.map((m) =>
            m.id === meetingId ? { ...m, projectId: projectId ?? undefined } : m
          ),
        }));
        // Persist to Supabase
        const { error } = await supabase
          .from('meetings')
          .update({ project_id: projectId })
          .eq('id', meetingId)
          .eq('user_id', userId);
        if (error) console.error('[useMeetingStore] assignProject error:', error);
      },

      setMeetings: (meetings, userId) => {
        set({ meetings });
        // Persist to Supabase in background if we have a userId
        if (userId) {
          void upsertMeetingsToSupabase(meetings, userId);
        }
      },

      loadFromSupabase: async (userId) => {
        const { data, error } = await supabase
          .from('meetings')
          .select('*')
          .eq('user_id', userId)
          .order('raw_start', { ascending: true });

        if (error) {
          console.error('[useMeetingStore] loadFromSupabase error:', error);
          return;
        }

        if (!data || data.length === 0) return;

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
          zoomMeetingId: row.zoom_meeting_id ?? undefined,
          zoomJoinUrl: row.zoom_join_url ?? undefined,
          recurrence: row.recurrence ?? undefined,
          recurrenceEndDate: row.recurrence_end_date ?? undefined,
          durationMinutes: row.duration_minutes ?? undefined,
        }));

        set({ meetings });
      },
    }),
    { name: 'queu-meetings', version: 1 }
  )
);

async function upsertMeetingsToSupabase(meetings: Meeting[], userId: string) {
  if (!meetings.length) return;

  const rows = meetings.map((m) => ({
    id: m.id,
    user_id: userId,
    title: m.title,
    date_label: m.date,
    time_label: m.time,
    raw_start: m.rawStart ?? null,
    project: m.project,
    project_color: m.projectColor,
    is_past: m.isPast,
    attendees: m.attendees,
    additional_attendees: m.additionalAttendees ?? null,
    project_id: m.projectId ?? null,
    zoom_meeting_id: m.zoomMeetingId ?? null,
    zoom_join_url: m.zoomJoinUrl ?? null,
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from('meetings')
    .upsert(rows, { onConflict: 'id' });

  if (error) {
    console.error('[useMeetingStore] upsert error:', error);
  }
}
