import { randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database';
import {
  mapActionItemsToTaskInputs,
  normalizeFathomMeeting,
  type FathomWebhookPayload,
} from './fathom.ts';

interface MeetingCandidate {
  id: string;
  projectId: string | null;
  deltaMs: number;
  titleMatch: boolean;
}

function normalizeForExactTitleMatch(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export async function ingestFathomMeeting(
  supabase: SupabaseClient<Database>,
  userId: string,
  payload: FathomWebhookPayload
): Promise<{ importId: string; suggestionCount: number; matchedMeetingId: string | null } | null> {
  try {
    const normalized = normalizeFathomMeeting(payload);
    const actionItems = mapActionItemsToTaskInputs(payload);
    const recordedAt = payload.recording_start_time ?? payload.scheduled_start_time ?? null;

    let matchedMeetingId: string | null = null;
    let matchedProjectId: string | null = null;

    if (recordedAt) {
      const recordedDate = new Date(recordedAt);
      if (!Number.isNaN(recordedDate.getTime())) {
        const windowMs = 30 * 60 * 1000;
        const lowerBound = new Date(recordedDate.getTime() - windowMs).toISOString();
        const upperBound = new Date(recordedDate.getTime() + windowMs).toISOString();
        const targetTitle = normalizeForExactTitleMatch(normalized.title);

        const { data: meetingRows, error: meetingError } = await supabase
          .from('meetings')
          .select('id, title, raw_start, project_id')
          .eq('user_id', userId)
          .gte('raw_start', lowerBound)
          .lte('raw_start', upperBound)
          .order('raw_start', { ascending: true });

        if (meetingError) throw meetingError;

        const candidates: MeetingCandidate[] = (meetingRows ?? [])
          .map((row) => {
            const rowStart = row.raw_start ? new Date(row.raw_start) : null;
            if (!rowStart || Number.isNaN(rowStart.getTime())) return null;
            return {
              id: row.id,
              projectId: row.project_id ?? null,
              deltaMs: Math.abs(rowStart.getTime() - recordedDate.getTime()),
              titleMatch: normalizeForExactTitleMatch(row.title) === targetTitle,
            };
          })
          .filter((row): row is MeetingCandidate => row !== null);

        const prioritized =
          candidates.length > 1 && candidates.some((candidate) => candidate.titleMatch)
            ? candidates.filter((candidate) => candidate.titleMatch)
            : candidates;
        prioritized.sort((a, b) => a.deltaMs - b.deltaMs);

        if (prioritized.length > 0) {
          matchedMeetingId = prioritized[0].id;
          matchedProjectId = prioritized[0].projectId;
        }
      }
    }

    let workspaceId: string | null = null;
    if (matchedProjectId) {
      const { data: projectRow, error: projectError } = await supabase
        .from('projects')
        .select('workspace_id')
        .eq('id', matchedProjectId)
        .maybeSingle();
      if (projectError) throw projectError;
      workspaceId = projectRow?.workspace_id ?? null;
    }

    const nowIso = new Date().toISOString();
    if (!matchedMeetingId) {
      // meetings.workspace_id is NOT NULL (Pass 73c). An impromptu Fathom call
      // has no matched project/workspace, so anchor the created meeting to the
      // user's default (first-owned) workspace. The import stays unreconciled
      // ('New from Fathom') until the user files it to the right place.
      const meetingWorkspaceId = workspaceId ?? (await findDefaultFathomWorkspaceId(supabase, userId));
      if (!meetingWorkspaceId) {
        console.warn('[fathom] no workspace to anchor imported meeting; storing import without a meeting', { userId });
      } else {
        const newMeetingId = randomUUID();
        const recordedDate = recordedAt ? new Date(recordedAt) : new Date(nowIso);
        const meetingStart = Number.isNaN(recordedDate.getTime())
          ? nowIso
          : recordedDate.toISOString();
        const dateLabel = new Date(meetingStart).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'UTC',
        });
        const timeLabel = new Date(meetingStart).toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'UTC',
        });

        const { error: meetingInsertError } = await (supabase as any).from('meetings').insert({
          id: newMeetingId,
          user_id: userId,
          title: normalized.title,
          raw_start: meetingStart,
          date_label: dateLabel,
          time_label: timeLabel,
          is_past: true,
          workspace_id: meetingWorkspaceId,
          project_id: null,
          description: 'Imported from Fathom',
          created_at: nowIso,
          updated_at: nowIso,
        });
        if (meetingInsertError) throw meetingInsertError;

        matchedMeetingId = newMeetingId;
      }
    }

    const importPayload = {
      user_id: userId,
      fathom_recording_id: normalized.recordingId,
      title: normalized.title,
      summary_markdown: normalized.summaryMarkdown,
      transcript_text: normalized.transcriptText,
      fathom_url: normalized.links.fathomUrl,
      meeting_url: normalized.links.meetingUrl,
      share_url: normalized.links.shareUrl,
      recorded_at: recordedAt,
      matched_meeting_id: matchedMeetingId,
      workspace_id: workspaceId,
      status: 'pending',
      updated_at: nowIso,
    };

    const { data: importRow, error: importError } = await (supabase as any)
      .from('fathom_imports')
      .upsert(importPayload, { onConflict: 'user_id,fathom_recording_id' })
      .select('id')
      .single();
    if (importError) throw importError;

    const importId = (importRow as { id?: unknown } | null)?.id;
    if (typeof importId !== 'string' || !importId) {
      throw new Error('Missing fathom import id after upsert');
    }

    const { error: deleteError } = await supabase
      .from('fathom_action_suggestions')
      .delete()
      .eq('import_id', importId)
      .eq('status', 'pending');
    if (deleteError) throw deleteError;

    if (actionItems.length > 0) {
      const suggestionRows = actionItems.map((item) => ({
        import_id: importId,
        user_id: userId,
        title: item.title,
        assignee_name: item.assigneeName,
        playback_url: item.playbackUrl,
        source_timestamp: item.sourceTimestamp,
        completed: item.completed,
        status: 'pending',
      }));

      const { error: suggestionInsertError } = await supabase
        .from('fathom_action_suggestions')
        .insert(suggestionRows);
      if (suggestionInsertError) throw suggestionInsertError;
    }

    // Materialize the Fathom summary/transcript onto the meeting's debrief so the
    // notes are tied to the meeting immediately — for matched AND unmatched calls.
    // `workspaceId` is null for unreconciled imports, so use the meeting's own
    // workspace (every meeting row has a non-null workspace_id). materializeFathomDebrief
    // already no-ops when a debrief already exists, so this never clobbers user notes.
    if (matchedMeetingId) {
      const { data: debriefMeeting } = await supabase
        .from('meetings')
        .select('workspace_id')
        .eq('id', matchedMeetingId)
        .maybeSingle();
      const debriefWorkspaceId =
        (debriefMeeting as { workspace_id?: string | null } | null)?.workspace_id ?? workspaceId ?? null;
      if (debriefWorkspaceId) {
        await materializeFathomDebrief(supabase, {
          meetingId: matchedMeetingId,
          userId,
          workspaceId: debriefWorkspaceId,
          summaryMarkdown: normalized.summaryMarkdown,
          transcriptText: normalized.transcriptText,
        });
      }
    }

    return { importId, suggestionCount: actionItems.length, matchedMeetingId };
  } catch (err) {
    console.error('[fathom] ingest failed', err);
    return null;
  }
}

async function findDefaultFathomWorkspaceId(
  supabase: SupabaseClient<Database>,
  userId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from('workspaces')
    .select('id')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error('[fathom] default workspace lookup failed', error);
    return null;
  }
  return data?.id ? String(data.id) : null;
}

export async function materializeFathomDebrief(
  supabase: SupabaseClient<Database>,
  args: {
    meetingId: string;
    userId: string;
    workspaceId: string;
    summaryMarkdown: string | null;
    transcriptText: string | null;
  }
): Promise<void> {
  try {
    const { meetingId, userId, workspaceId, summaryMarkdown, transcriptText } = args;

    // Never clobber an existing (possibly user-authored) debrief. Only materialize
    // Fathom notes onto a meeting that has no debrief yet.
    const existing = await (supabase as any)
      .from('meeting_debrief')
      .select('id')
      .eq('meeting_id', meetingId)
      .eq('user_id', userId)
      .maybeSingle();
    if (existing?.error) {
      console.error('[fathom] debrief existing-check failed', existing.error);
      return;
    }
    if (existing?.data) return;

    const { error: upsertError } = await (supabase as unknown as {
      from: (t: string) => {
        upsert: (
          v: Record<string, unknown>,
          o?: { onConflict?: string }
        ) => Promise<{ error: { message: string } | null }>;
      };
    })
      .from('meeting_debrief')
      .upsert(
        {
          meeting_id: meetingId,
          user_id: userId,
          workspace_id: workspaceId,
          entry_type: 'ai',
          raw_input: transcriptText,
          topics: [] as unknown as Array<Record<string, unknown>>,
          broad_summary: summaryMarkdown ?? '',
          open_loops: [] as unknown as Array<Record<string, unknown>>,
          action_items: [] as unknown as Array<Record<string, unknown>>,
          source: 'auto_fathom',
          status: 'pending_review',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'meeting_id,user_id' }
      );

    if (upsertError) {
      console.error('[fathom] debrief upsert failed', upsertError);
    }
  } catch (err) {
    console.error('[fathom] debrief materialize failed', err);
  }
}
