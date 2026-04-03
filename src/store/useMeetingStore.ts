import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { supabase } from '@/lib/supabase';
import type { Meeting } from './types';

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
          .update({ project_id: projectId, updated_at: new Date().toISOString() })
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

        const meetings: Meeting[] = data.map((row) => ({
          id: row.id as string,
          title: row.title as string,
          date: (row.date_label ?? '') as string,
          time: (row.time_label ?? '') as string,
          project: (row.project ?? 'Calendar') as string,
          projectColor: (row.project_color ?? 'bg-blue-500') as string,
          isPast: (row.is_past ?? false) as boolean,
          attendees: (row.attendees as Meeting['attendees']) ?? [],
          additionalAttendees: row.additional_attendees as number | undefined,
          rawStart: row.raw_start as string | undefined,
          projectId: (row.project_id as string | null) ?? undefined,
        }));

        set({ meetings });
      },
    }),
    { name: 'queu-meetings' }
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
    updated_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from('meetings')
    .upsert(rows, { onConflict: 'id' });

  if (error) {
    console.error('[useMeetingStore] upsert error:', error);
  }
}
