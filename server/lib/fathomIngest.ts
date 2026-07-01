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

    return { importId, suggestionCount: actionItems.length, matchedMeetingId };
  } catch (err) {
    console.error('[fathom] ingest failed', err);
    return null;
  }
}
