import { randomUUID } from 'crypto';
import { Router, type Request, type Response } from 'express';
import { assertWorkspaceMember, verifyClerkJwt } from '../lib/auth.ts';
import { materializeFathomDebrief } from '../lib/fathomIngest.ts';
import { supabaseAdmin } from '../lib/supabase.ts';
import type { Database } from '../../src/lib/database';

type FathomImportRow = Database['public']['Tables']['fathom_imports']['Row'];
type FathomActionSuggestionRow = Database['public']['Tables']['fathom_action_suggestions']['Row'];
type MeetingRow = Database['public']['Tables']['meetings']['Row'];
type TaskRow = Database['public']['Tables']['tasks']['Row'];
type TaskInsert = Database['public']['Tables']['tasks']['Insert'];

type FathomImportListRow = Pick<
  FathomImportRow,
  | 'id'
  | 'fathom_recording_id'
  | 'title'
  | 'fathom_url'
  | 'meeting_url'
  | 'share_url'
  | 'recorded_at'
  | 'matched_meeting_id'
  | 'workspace_id'
  | 'status'
  | 'created_at'
>;

type FathomImportDetailRow = Pick<
  FathomImportRow,
  | 'id'
  | 'fathom_recording_id'
  | 'title'
  | 'summary_markdown'
  | 'transcript_text'
  | 'fathom_url'
  | 'meeting_url'
  | 'share_url'
  | 'recorded_at'
  | 'matched_meeting_id'
  | 'workspace_id'
  | 'status'
  | 'created_at'
>;

interface FathomImportSummary extends FathomImportListRow {
  matched_meeting_title: string | null;
  pending_suggestion_count: number;
  total_suggestion_count: number;
}

interface FathomImportDetail extends FathomImportDetailRow {
  matched_meeting_title: string | null;
}

export const fathomReviewRouter = Router();

async function handleRouteError(
  res: Response,
  route: string,
  err: unknown,
  userId: string,
  message: string
): Promise<void> {
  console.error(`[fathom-review/${route}]`, err);
  const { captureException } = await import('@sentry/node');
  captureException(err, { tags: { route: `fathom-review/${route}` }, extra: { userId } });
  res.status(500).json({ error: message });
}

fathomReviewRouter.get('/imports', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { data: importData, error: importError } = await supabaseAdmin
      .from('fathom_imports')
      .select('id, fathom_recording_id, title, fathom_url, meeting_url, share_url, recorded_at, matched_meeting_id, workspace_id, status, created_at')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (importError) throw importError;

    const imports = (importData ?? []) as FathomImportListRow[];
    const importIds = imports.map((row) => row.id);
    const matchedMeetingIds = Array.from(
      new Set(
        imports
          .map((row) => row.matched_meeting_id)
          .filter((meetingId): meetingId is string => typeof meetingId === 'string' && meetingId.length > 0)
      )
    );

    const meetingTitleById = new Map<string, string>();
    if (matchedMeetingIds.length > 0) {
      const { data: meetingData, error: meetingError } = await supabaseAdmin
        .from('meetings')
        .select('id, title')
        .eq('user_id', auth.userId)
        .in('id', matchedMeetingIds);

      if (meetingError) throw meetingError;

      for (const meeting of (meetingData ?? []) as Array<Pick<MeetingRow, 'id' | 'title'>>) {
        meetingTitleById.set(meeting.id, meeting.title);
      }
    }

    const pendingCountByImportId = new Map<string, number>();
    const totalCountByImportId = new Map<string, number>();

    if (importIds.length > 0) {
      const { data: suggestionData, error: suggestionError } = await supabaseAdmin
        .from('fathom_action_suggestions')
        .select('import_id, status')
        .eq('user_id', auth.userId)
        .in('import_id', importIds);

      if (suggestionError) throw suggestionError;

      for (const suggestion of (suggestionData ?? []) as Array<Pick<FathomActionSuggestionRow, 'import_id' | 'status'>>) {
        totalCountByImportId.set(
          suggestion.import_id,
          (totalCountByImportId.get(suggestion.import_id) ?? 0) + 1
        );
        if (suggestion.status === 'pending') {
          pendingCountByImportId.set(
            suggestion.import_id,
            (pendingCountByImportId.get(suggestion.import_id) ?? 0) + 1
          );
        }
      }
    }

    const summaries: FathomImportSummary[] = imports.map((row) => ({
      ...row,
      matched_meeting_title: row.matched_meeting_id
        ? (meetingTitleById.get(row.matched_meeting_id) ?? null)
        : null,
      pending_suggestion_count: pendingCountByImportId.get(row.id) ?? 0,
      total_suggestion_count: totalCountByImportId.get(row.id) ?? 0,
    }));

    res.status(200).json({ imports: summaries });
  } catch (err) {
    await handleRouteError(res, 'imports', err, auth.userId, 'Failed to load Fathom imports');
  }
});

fathomReviewRouter.get('/imports/:id', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { id } = req.params;
    const { data: importData, error: importError } = await supabaseAdmin
      .from('fathom_imports')
      .select('id, fathom_recording_id, title, summary_markdown, transcript_text, fathom_url, meeting_url, share_url, recorded_at, matched_meeting_id, workspace_id, status, created_at')
      .eq('id', id)
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (importError) throw importError;
    if (!importData) {
      res.status(404).json({ error: 'Import not found' });
      return;
    }

    const importRow = importData as FathomImportDetailRow;

    let matchedMeetingTitle: string | null = null;
    if (importRow.matched_meeting_id) {
      const { data: meetingData, error: meetingError } = await supabaseAdmin
        .from('meetings')
        .select('title')
        .eq('id', importRow.matched_meeting_id)
        .eq('user_id', auth.userId)
        .maybeSingle();
      if (meetingError) throw meetingError;
      matchedMeetingTitle = (meetingData as Pick<MeetingRow, 'title'> | null)?.title ?? null;
    }

    const { data: suggestionData, error: suggestionError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .select('*')
      .eq('import_id', importRow.id)
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: true });

    if (suggestionError) throw suggestionError;

    const importDetail: FathomImportDetail = {
      ...importRow,
      matched_meeting_title: matchedMeetingTitle,
    };

    res.status(200).json({
      import: importDetail,
      suggestions: (suggestionData ?? []) as FathomActionSuggestionRow[],
    });
  } catch (err) {
    await handleRouteError(res, 'imports/:id', err, auth.userId, 'Failed to load Fathom import');
  }
});

fathomReviewRouter.post('/imports/:id/assign', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { id } = req.params;
    const body = (req.body ?? {}) as { workspace_id?: string; project_id?: string | null };
    const { data: importData, error: importError } = await supabaseAdmin
      .from('fathom_imports')
      .select('*')
      .eq('id', id)
      .eq('user_id', auth.userId)
      .maybeSingle();
    if (importError) throw importError;
    if (!importData) {
      res.status(404).json({ error: 'Import not found' });
      return;
    }

    const importRow = importData as FathomImportRow;
    const workspaceId = typeof body.workspace_id === 'string' ? body.workspace_id.trim() : '';
    if (!workspaceId) {
      res.status(400).json({ error: 'workspace_id required' });
      return;
    }

    if (!(await assertWorkspaceMember(supabaseAdmin, auth.userId, workspaceId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const nowIso = new Date().toISOString();

    const { data: updatedImportData, error: updatedImportError } = await supabaseAdmin
      .from('fathom_imports')
      .update({
        workspace_id: workspaceId,
        status: 'assigned',
        updated_at: nowIso,
      })
      .eq('id', importRow.id)
      .eq('user_id', auth.userId)
      .select('*')
      .maybeSingle();
    if (updatedImportError) throw updatedImportError;
    if (!updatedImportData) {
      res.status(404).json({ error: 'Import not found' });
      return;
    }

    const updatedImport = updatedImportData as FathomImportRow;
    let updatedMeeting: MeetingRow | null = null;

    if (importRow.matched_meeting_id) {
      const { data: updatedMeetingData, error: updatedMeetingError } = await (supabaseAdmin as any)
        .from('meetings')
        .update({
          workspace_id: workspaceId,
          project_id: body.project_id ?? null,
          updated_at: nowIso,
        })
        .eq('id', importRow.matched_meeting_id)
        .eq('user_id', auth.userId)
        .select('*')
        .maybeSingle();
      if (updatedMeetingError) throw updatedMeetingError;

      updatedMeeting = (updatedMeetingData as MeetingRow | null) ?? null;

      await materializeFathomDebrief(supabaseAdmin, {
        meetingId: importRow.matched_meeting_id,
        userId: auth.userId,
        workspaceId,
        summaryMarkdown: updatedImport.summary_markdown,
        transcriptText: updatedImport.transcript_text,
      });
    }

    res.status(200).json({ import: updatedImport, meeting: updatedMeeting });
  } catch (err) {
    await handleRouteError(
      res,
      'imports/:id/assign',
      err,
      auth.userId,
      'Failed to assign Fathom import'
    );
  }
});

fathomReviewRouter.post('/suggestions/:id/accept', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { id } = req.params;
    const body = (req.body ?? {}) as {
      workspace_id?: string;
      project_id?: string | null;
      title?: string;
      priority?: string;
      due_date?: string | null;
    };
    const workspaceId = typeof body.workspace_id === 'string' ? body.workspace_id.trim() : '';
    if (!workspaceId) {
      res.status(400).json({ error: 'workspace_id required' });
      return;
    }

    if (!(await assertWorkspaceMember(supabaseAdmin, auth.userId, workspaceId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const { data: suggestionData, error: suggestionError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .select('*')
      .eq('id', id)
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (suggestionError) throw suggestionError;
    if (!suggestionData) {
      res.status(404).json({ error: 'Suggestion not found' });
      return;
    }

    const suggestion = suggestionData as FathomActionSuggestionRow;
    if (suggestion.status !== 'pending') {
      res.status(409).json({ error: 'Suggestion already resolved' });
      return;
    }

    const { data: parentImportData, error: parentImportError } = await supabaseAdmin
      .from('fathom_imports')
      .select('matched_meeting_id')
      .eq('id', suggestion.import_id)
      .eq('user_id', auth.userId)
      .maybeSingle();
    if (parentImportError) throw parentImportError;

    const parentImport = parentImportData as Pick<FathomImportRow, 'matched_meeting_id'> | null;
    const taskId = randomUUID();
    const nowIso = new Date().toISOString();
    const taskInsert: TaskInsert = {
      id: taskId,
      user_id: auth.userId,
      workspace_id: workspaceId,
      title: body.title?.trim() || suggestion.title,
      description: null,
      priority:
        body.priority === 'low' || body.priority === 'high' ? body.priority : 'medium',
      status: 'not-started',
      due_date:
        typeof body.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.due_date.trim())
          ? body.due_date.trim()
          : null,
      project_id: body.project_id ?? null,
      source_meeting_id: parentImport?.matched_meeting_id ?? null,
      assigned_by_name: 'Fathom',
      assigned_by_avatar: '',
      created_at: nowIso,
      updated_at: nowIso,
    };

    const { data: taskData, error: taskError } = await supabaseAdmin
      .from('tasks')
      .insert({ ...taskInsert })
      .select('*')
      .single();

    if (taskError) throw taskError;
    const task = taskData as TaskRow;

    const { data: updatedSuggestionData, error: updateSuggestionError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .update({ status: 'accepted', accepted_task_id: task.id })
      .eq('id', suggestion.id)
      .eq('user_id', auth.userId)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (updateSuggestionError) throw updateSuggestionError;
    if (!updatedSuggestionData) {
      res.status(409).json({ error: 'Suggestion already resolved' });
      return;
    }

    res.status(200).json({ task, suggestion: updatedSuggestionData as FathomActionSuggestionRow });
  } catch (err) {
    await handleRouteError(
      res,
      'suggestions/:id/accept',
      err,
      auth.userId,
      'Failed to accept suggestion'
    );
  }
});

fathomReviewRouter.post('/suggestions/:id/dismiss', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { id } = req.params;
    const { data: suggestionData, error: suggestionError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .select('*')
      .eq('id', id)
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (suggestionError) throw suggestionError;
    if (!suggestionData) {
      res.status(404).json({ error: 'Suggestion not found' });
      return;
    }

    const suggestion = suggestionData as FathomActionSuggestionRow;
    if (suggestion.status !== 'pending') {
      res.status(409).json({ error: 'Suggestion already resolved' });
      return;
    }

    const { data: updatedSuggestionData, error: updateError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .update({ status: 'dismissed' })
      .eq('id', id)
      .eq('user_id', auth.userId)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (updateError) throw updateError;
    if (!updatedSuggestionData) {
      res.status(409).json({ error: 'Suggestion already resolved' });
      return;
    }

    res.status(200).json({ suggestion: updatedSuggestionData as FathomActionSuggestionRow });
  } catch (err) {
    await handleRouteError(
      res,
      'suggestions/:id/dismiss',
      err,
      auth.userId,
      'Failed to dismiss suggestion'
    );
  }
});

fathomReviewRouter.patch('/suggestions/:id', async (req: Request, res: Response) => {
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const { id } = req.params;
    const body = (req.body ?? {}) as { title?: string; assignee_name?: string };

    const { data: suggestionData, error: suggestionError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .select('*')
      .eq('id', id)
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (suggestionError) throw suggestionError;
    if (!suggestionData) {
      res.status(404).json({ error: 'Suggestion not found' });
      return;
    }

    const suggestion = suggestionData as FathomActionSuggestionRow;
    if (suggestion.status !== 'pending') {
      res.status(409).json({ error: 'Suggestion already resolved' });
      return;
    }

    const updates: Database['public']['Tables']['fathom_action_suggestions']['Update'] = {};
    if (typeof body.title === 'string') updates.title = body.title.trim();
    if (typeof body.assignee_name === 'string') updates.assignee_name = body.assignee_name;

    if (Object.keys(updates).length === 0) {
      res.status(200).json({ suggestion });
      return;
    }

    const { data: updatedSuggestionData, error: updateError } = await supabaseAdmin
      .from('fathom_action_suggestions')
      .update(updates)
      .eq('id', id)
      .eq('user_id', auth.userId)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (updateError) throw updateError;
    if (!updatedSuggestionData) {
      res.status(409).json({ error: 'Suggestion already resolved' });
      return;
    }

    res.status(200).json({ suggestion: updatedSuggestionData as FathomActionSuggestionRow });
  } catch (err) {
    await handleRouteError(res, 'suggestions/:id', err, auth.userId, 'Failed to edit suggestion');
  }
});
