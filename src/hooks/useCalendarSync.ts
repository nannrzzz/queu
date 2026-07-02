import { useEffect, useState, useCallback, useRef } from 'react';
import { ai, calendar, type CalendarEvent } from '@/lib/api';
import { useMeetingStore } from '@/store/useMeetingStore';
import { useUserStore } from '@/store/useUserStore';
import { useWorkspaceStore } from '@/store/useWorkspaceStore';
import { supabase } from '@/lib/supabase';
import type { Meeting } from '@/store/types';
import { bestEffort } from '@/lib/bestEffort';
import { loadSelectedCalendarIds } from '@/lib/calendarSelections';

interface MeetingRule {
  id: string;
  name_pattern: string;
  project_id: string | null;
  target_workspace_id: string | null;
  workspace_id: string;
}

interface CalendarSyncOptions {
  getGoogleToken?: () => Promise<string | null>;
}

export function useCalendarSync(options: CalendarSyncOptions = {}) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const { setMeetings, loadFromSupabase, assignProject } = useMeetingStore();
  const { user } = useUserStore();
  const { currentWorkspace } = useWorkspaceStore();

  const hasSynced = useRef(false);
  const getTokenRef = useRef(options.getGoogleToken);
  getTokenRef.current = options.getGoogleToken;

  // Apply saved rules to a list of meetings — exact title match (case-insensitive)
  const applyRules = useCallback(async (mapped: Meeting[]) => {
    const wsId = currentWorkspace()?.id;
    if (!wsId || !user.id) return;

    const { data, error: rulesError } = await supabase
      .from('meeting_rules')
      .select('id, name_pattern, project_id, target_workspace_id, workspace_id')
      .eq('user_id', user.id)
      .eq('workspace_id', wsId);

    if (rulesError || !data?.length) return;

    const rules = data as MeetingRule[];

    for (const meeting of mapped) {
      if (meeting.projectId) continue; // already assigned, skip
      const match = rules.find(
        (r) => r.name_pattern.trim().toLowerCase() === meeting.title.trim().toLowerCase()
      );
      if (match) {
        await assignProject(
          meeting.id,
          match.project_id,
          user.id,
          match.target_workspace_id ?? match.workspace_id
        );
      }
    }
  }, [user.id, currentWorkspace, assignProject]);

  const sync = useCallback(async () => {
    if (!getTokenRef.current) return;
    if (isLoading) return;

    setIsLoading(true);
    setError(null);

    try {
      const token = await getTokenRef.current();
      if (!token) {
        setError('Google Calendar not connected. Enable Google in Settings.');
        return;
      }

      const calendarIds = await loadSelectedCalendarIds(user.id);

      const wsId = currentWorkspace()?.id;
      const { events } = await calendar.getEvents(token, 14, 7, calendarIds, wsId);
      const mapped = events.map(calendarEventToMeeting).map((m) => ({
        // Pass 73c (2026-06-08) requires every meeting to have a workspace_id.
        // The server stamps workspaceId only when a meeting_rules match fires.
        // For everything else, anchor to the currently-viewed workspace so the
        // upsert doesn't violate the NOT NULL constraint.
        ...m,
        workspaceId: m.workspaceId ?? wsId,
      }));
      await setMeetings(mapped, user.id);
      setLastSynced(new Date());

      // Also apply rules client-side for any meetings the server may have missed
      await applyRules(mapped);
      if (wsId) {
        void ai.autoPrep(wsId).catch(bestEffort('[useCalendarSync] autoPrep'));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync calendar.';
      console.error('[useCalendarSync]', err);
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [setMeetings, user.id, applyRules, isLoading]);

  useEffect(() => {
    if (!user.id) return;            // wait until the signed-in user is known
    if (hasSynced.current) return;
    hasSynced.current = true;

    // Always show meetings we've already saved first (previously-synced Google
    // events are persisted to Supabase), so a refresh never looks empty even if
    // the Google token isn't ready yet.
    void loadFromSupabase(user.id);

    // Then refresh from Google in the background — best-effort. If the token
    // isn't ready this bails harmlessly and the Supabase-loaded meetings stay,
    // instead of the old behavior where nothing loaded until a manual sync.
    if (getTokenRef.current) {
      void sync();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync, user.id]);

  return { sync, isLoading, error, lastSynced };
}

function calendarEventToMeeting(event: CalendarEvent): Meeting {
  const meeting: Meeting = {
    id: event.id,
    title: event.title,
    date: event.date,
    time: event.time,
    project: event.project,
    projectColor: event.projectColor,
    isPast: event.isPast,
    attendees: event.attendees,
    additionalAttendees: event.additionalAttendees,
    rawStart: event.rawStart,
    // Preserve server-resolved projectId from meeting_rules
    ...(('projectId' in event && event.projectId) ? { projectId: event.projectId as string } : {}),
    // Preserve server-resolved workspaceId from meeting_rules
    ...(('workspaceId' in event && event.workspaceId) ? { workspaceId: event.workspaceId as string } : {}),
  };

  // Use server-extracted Zoom info (from location, description, or conferenceData)
  if (event.zoomJoinUrl) {
    meeting.zoomJoinUrl = event.zoomJoinUrl;
    meeting.zoomMeetingId = event.zoomMeetingId ?? undefined;
  } else if (event.conferenceJoinUrl) {
    // Google Meet or other video platform — store in zoomJoinUrl as generic join link
    meeting.zoomJoinUrl = event.conferenceJoinUrl;
  }

  return meeting;
}
