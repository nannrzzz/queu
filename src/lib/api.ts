import type { Json } from '@/lib/database';

const API_BASE = '/api';

// ─── Clerk token stash ───────────────────────────────────────────────────────
// Set from AuthenticatedApp once the user is signed in. Any helper in this
// module that needs to authenticate against the server (post, raw fetch, etc.)
// can read it here without every call site having to pass it in.
// Mirrors src/lib/supabase.ts's setSupabaseToken pattern.
let _clerkToken: string | null = null;
export function setApiClerkToken(token: string | null) {
  _clerkToken = token;
}
export function getApiClerkToken(): string | null {
  return _clerkToken;
}

export type TokenGetter = () => Promise<string | null>;

let _clerkTokenGetter: TokenGetter | null = null;
export function setApiClerkTokenGetter(getter: TokenGetter | null) {
  _clerkTokenGetter = getter;
}

export async function freshAuthHeaders(extra?: HeadersInit): Promise<Headers> {
  const headers = new Headers(extra);
  let token: string | null = null;
  if (_clerkTokenGetter) {
    try {
      token = await _clerkTokenGetter();
    } catch {
      token = null;
    }
  }
  if (!token) token = _clerkToken;
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return headers;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
  }

  return res.json() as Promise<T>;
}

async function get<T>(path: string): Promise<T> {
  const headers = await freshAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
  }

  return res.json() as Promise<T>;
}

async function patch<T>(path: string, body: unknown): Promise<T> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
  }

  return res.json() as Promise<T>;
}

async function del<T>(path: string): Promise<T> {
  const headers = await freshAuthHeaders();
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'DELETE',
    headers,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
  }

  return res.json() as Promise<T>;
}

async function fetchAuthJson<T>(path: string, authToken: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${authToken}`);
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const data = await res.json().catch(() => ({ error: 'Unknown error' }));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `API error ${res.status}`);
  }

  return data as T;
}

export async function logActivity(input: {
  workspaceId: string;
  eventType: string;
  entityId?: string;
  entityTitle?: string;
  projectId?: string | null;
  detail?: string;
}): Promise<void> {
  try {
    if (!input.workspaceId) return;
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    await fetch(`${API_BASE}/workspace/activity`, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
  } catch {
    /* fire-and-forget: never surface activity-logging failures */
  }
}

// ─── AI endpoints ────────────────────────────────────────────────────────────

export interface ChatContext {
  meetingTitle?: string;
  project?: string;
  workspaceDescription?: string;
  tasks?: string[];
  activityFeed?: string[];
  currentDate?: string;
  timezone?: string;
  userContext?: {
    name?: string;
    role?: string;
    company?: string;
    workStyle?: string;
  };
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

// ─── Calendar endpoints ─────────────────────────────────────────────────────

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  project: string;
  projectColor: string;
  isPast: boolean;
  attendees: Array<{ id: string; name: string; avatar: string }>;
  additionalAttendees?: number;
  rawStart: string;
  // Server-resolved rule match
  projectId?: string;
  // Meeting details
  location?: string | null;
  description?: string | null;
  zoomJoinUrl?: string | null;
  zoomMeetingId?: string | null;
  conferenceJoinUrl?: string | null;
  conferenceName?: string | null;
}

export interface CalendarListItem {
  id: string;
  summary: string;
  backgroundColor: string;
  selected: boolean;
}

export const calendar = {
  getEvents: (
    clerkToken: string,
    daysAhead = 14,
    daysBehind = 7,
    calendarIds?: string[],
    workspaceId?: string
  ) =>
    post<{ events: CalendarEvent[] }>('/calendar/events', {
      clerkToken,
      daysAhead,
      daysBehind,
      calendarIds,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      workspaceId,
    }),

  listCalendars: (clerkToken: string) =>
    post<{ calendars: CalendarListItem[] }>('/calendar/list', { clerkToken }),
};

export interface CreateMeetingPayload {
  title: string;
  date: string;
  time: string;
  description?: string;
  attendees?: Array<{ email: string; name?: string }>;
  workspaceId?: string;
  clerkToken: string;
  projectId?: string;
  categoryId?: string;
  durationMinutes?: number;
  recurrence?: string;
  recurrenceEndDate?: string;
  templateId?: string;
  timeZone?: string;
}

export interface UpdateMeetingPayload {
  meetingId: string;
  clerkToken: string;
  title?: string;
  date?: string;
  time?: string;
  durationMinutes?: number;
  description?: string;
  workspaceId?: string;
  recurrence?: string;
  recurrenceEndDate?: string;
  timeZone?: string;
}

export const meetings = {
  create: (params: CreateMeetingPayload) => post<{ meetingId: string; googleEventId?: string | null; googleEventLink?: string | null; calendarError?: string }>('/meetings/create', params),
  update: (params: UpdateMeetingPayload) => post<{ ok: boolean; calendarError?: string }>('/meetings/update', params),
};

export const emailApi = {
  sendDebrief: (body: {
    meetingId: string;
    meetingTitle: string;
    meetingDate: string;
    broadSummary: string;
    topics: Array<{ title: string; outcome?: string }>;
    actionItems: Array<{ text: string }>;
    openLoops: Array<{ text: string; status: string }>;
    attendeeEmails: string[];
    senderName: string;
  }) => post<{ ok: boolean; sent: number }>('/meetings/send-debrief', body),

  sendDigest: (body: {
    toEmail: string;
    userName: string;
    completedTasks: string[];
    openTasks: string[];
    overdueTasks: string[];
    meetingsThisWeek: string[];
    upcomingMeetings: string[];
  }) => post<{ ok: boolean }>('/meetings/send-digest', body),
};

export const ai = {
  chat: (messages: ChatMessage[], context?: ChatContext, conversationId?: string, scope?: 'workspace' | 'account') =>
    post<{ reply: string; conversationId?: string }>('/ai/chat', { messages, context, conversationId, scope }),

  listConversations: (workspaceId: string) =>
    get<{
      conversations: Array<{ id: string; title: string | null; scope: string; updated_at: string }>;
    }>(`/ai/conversations?workspaceId=${encodeURIComponent(workspaceId)}`),

  getConversation: (id: string, workspaceId: string) =>
    get<{
      id: string;
      title: string | null;
      scope: string;
      workspaceId: string | null;
      messages: Array<{ role: 'user' | 'assistant'; content: string; createdAt: string }>;
    }>(`/ai/conversations/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`),

  renameConversation: (id: string, title: string, workspaceId: string) =>
    patch<{ ok: true }>(`/ai/conversations/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`, {
      title,
    }),

  deleteConversation: (id: string, workspaceId: string) =>
    del<{ ok: true }>(`/ai/conversations/${encodeURIComponent(id)}?workspaceId=${encodeURIComponent(workspaceId)}`),

  summarize: (meetingTitle: string, activities: string[]) =>
    post<{ summary: string }>('/ai/summarize', { meetingTitle, activities }),

  brief: (input: {
    meetingTitle: string;
    meetingDate: string;
    attendees: Array<{ name: string; email?: string }>;
    pastMeetings: Array<{ title: string; date: string; notes?: string; debrief?: string }>;
    openTasks: Array<{ title: string; assignee?: string; dueDate?: string }>;
    projectContext?: string;
  }) =>
    post<{
      brief: {
        keyContext: string[];
        openLoops: string[];
        attendeeFocus: Array<{ name: string; focus: string }>;
        suggestedAgenda: string[];
      };
    }>('/ai/brief', input),

  autoPrep: (workspaceId: string) =>
    post<{ generated: number; skipped: number }>('/ai/auto-prep', { workspaceId }),

  dailyBrief: (input: {
    workspaceId: string;
    userName: string;
    todayDate: string;
    meetingsToday: Array<{ title: string; time: string; attendees?: string[] }>;
    overdueTasks: Array<{ title: string; dueDate: string }>;
    dueTodayTasks: Array<{ title: string; assignee?: string }>;
    inProgressTasks: Array<{ title: string }>;
  }) =>
    post<{
      brief: {
        headline: string;
        spokenBrief: string;
        focusBlock: string;
        bullets: string[];
      };
    }>('/ai/daily-brief', input),

  agenda: (meetingTitle: string, attendees: string[], tasks: string[], notes: string[], durationMinutes?: number) =>
    post<{ agenda: string }>('/ai/agenda', { meetingTitle, attendees, tasks, notes, durationMinutes }),

  extractActions: (text: string) =>
    post<{ actions: Array<{ title: string; assignee: string | null; dueDate: string | null }> }>(
      '/ai/extract-actions',
      { text }
    ),
};

// ─── Zoom integration ─────────────────────────────────────────────────────────

export const zoom = {
  getStatus: async (userId: string): Promise<{ connected: boolean; displayName?: string; email?: string }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/zoom/status?userId=${encodeURIComponent(userId)}`, { headers });
    if (!res.ok) throw new Error(`Zoom status error (${res.status})`);
    return res.json() as Promise<{ connected: boolean; displayName?: string; email?: string }>;
  },
  disconnect: async (userId: string): Promise<{ success: boolean }> => {
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/zoom/disconnect', {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ userId }),
    });
    return res.json() as Promise<{ success: boolean }>;
  },
  getConnectUrl: (userId: string) =>
    `/api/zoom/connect?state=${encodeURIComponent(userId)}`,
  getTranscript: async (meetingId: string, userId: string): Promise<{ transcript: string }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/zoom/transcript/${encodeURIComponent(meetingId)}?userId=${encodeURIComponent(userId)}`, { headers });
    const data = await res.json() as { transcript?: string; error?: string };
    if (!res.ok) throw new Error(data.error ?? `Failed to fetch transcript (${res.status})`);
    return { transcript: data.transcript! };
  },
};

// ─── Fathom integration ───────────────────────────────────────────────────────

export interface FathomImportSummary {
  id: string;
  fathom_recording_id: number | null;
  title: string;
  fathom_url: string | null;
  meeting_url: string | null;
  share_url: string | null;
  recorded_at: string | null;
  matched_meeting_id: string | null;
  matched_meeting_title: string | null;
  workspace_id: string | null;
  status: string;
  created_at: string;
  pending_suggestion_count: number;
  total_suggestion_count: number;
}

export interface FathomImportDetail {
  id: string;
  fathom_recording_id: number | null;
  title: string;
  summary_markdown: string | null;
  transcript_text: string | null;
  fathom_url: string | null;
  meeting_url: string | null;
  share_url: string | null;
  recorded_at: string | null;
  matched_meeting_id: string | null;
  matched_meeting_title: string | null;
  workspace_id: string | null;
  status: string;
  created_at: string;
}

export interface FathomSuggestion {
  id: string;
  import_id: string;
  user_id: string;
  title: string;
  assignee_name: string | null;
  playback_url: string | null;
  source_timestamp: string | null;
  completed: boolean;
  status: string;
  accepted_task_id: string | null;
  created_at: string;
}

export const fathom = {
  getStatus: async (userId: string): Promise<{ connected: boolean; connectedAt?: string }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/fathom/status?userId=${encodeURIComponent(userId)}`, { headers });
    if (!res.ok) throw new Error(`Fathom status error (${res.status})`);
    return res.json() as Promise<{ connected: boolean; connectedAt?: string }>;
  },
  connect: async (): Promise<{ url: string }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch('/api/fathom/connect', { headers });
    if (!res.ok) throw new Error(`Fathom connect error (${res.status})`);
    return res.json() as Promise<{ url: string }>;
  },
  disconnect: async (userId: string): Promise<{ success: boolean }> => {
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch('/api/fathom/disconnect', {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ userId }),
    });
    return res.json() as Promise<{ success: boolean }>;
  },
  listImports: async (): Promise<{ imports: FathomImportSummary[] }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch('/api/fathom/imports', { method: 'GET', headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
    }
    return res.json() as Promise<{ imports: FathomImportSummary[] }>;
  },
  getImport: async (id: string): Promise<{ import: FathomImportDetail; suggestions: FathomSuggestion[] }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/fathom/imports/${encodeURIComponent(id)}`, { method: 'GET', headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
    }
    return res.json() as Promise<{ import: FathomImportDetail; suggestions: FathomSuggestion[] }>;
  },
  assignImport: async (
    id: string,
    body: { workspace_id: string; project_id?: string | null }
  ): Promise<{ import: FathomImportDetail; meeting: unknown }> => {
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/fathom/imports/${encodeURIComponent(id)}/assign`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
    }
    return res.json() as Promise<{ import: FathomImportDetail; meeting: unknown }>;
  },
  acceptSuggestion: async (
    id: string,
    body: {
      workspace_id: string;
      project_id?: string | null;
      title?: string;
      priority?: 'low' | 'medium' | 'high';
      due_date?: string | null;
    }
  ): Promise<{ task: unknown; suggestion: FathomSuggestion }> => {
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/fathom/suggestions/${encodeURIComponent(id)}/accept`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
    }
    return res.json() as Promise<{ task: unknown; suggestion: FathomSuggestion }>;
  },
  dismissSuggestion: async (id: string): Promise<{ suggestion: FathomSuggestion }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/fathom/suggestions/${encodeURIComponent(id)}/dismiss`, {
      method: 'POST',
      headers,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
    }
    return res.json() as Promise<{ suggestion: FathomSuggestion }>;
  },
  editSuggestion: async (
    id: string,
    body: { title?: string; assignee_name?: string }
  ): Promise<{ suggestion: FathomSuggestion }> => {
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/fathom/suggestions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
    }
    return res.json() as Promise<{ suggestion: FathomSuggestion }>;
  },
};

// ─── Brain Dump ──────────────────────────────────────────────────────────────

export interface BrainDumpItem {
  id: string;
  session_id: string;
  user_id: string;
  type: 'task' | 'note';
  title: string;
  description: string | null;
  priority: 'low' | 'medium' | 'high';
  due_date: string | null;
  due_date_source?: 'ai' | 'default' | 'manual' | 'none';
  workspace_id: string;
  committed: boolean;
  status: string;
  category: string | null;
  reviewed_at?: string | null;
  review_action?: 'accepted' | 'rejected' | 'edited' | null;
}

export interface BrainDumpSession {
  id: string;
  user_id: string;
  workspace_id: string;
  transcript: string;
  status: 'pending' | 'committed';
  created_at: string;
  brain_dump_items: BrainDumpItem[];
}

export const brainDump = {
  transcribe: async (audioBlob: Blob): Promise<{ transcript: string }> => {
    // Derive a filename extension that matches the actual blob type so Whisper
    // can correctly identify the codec (Safari records mp4, Chrome records webm, etc.)
    const extMap: Record<string, string> = {
      'audio/webm': 'webm',
      'audio/ogg': 'ogg',
      'audio/mp4': 'mp4',
      'audio/mpeg': 'mp3',
      'audio/wav': 'wav',
      'audio/x-wav': 'wav',
    };
    const baseType = audioBlob.type.split(';')[0].trim();
    const ext = extMap[baseType] ?? 'webm';
    const form = new FormData();
    form.append('audio', audioBlob, `audio.${ext}`);
    const headers = await freshAuthHeaders();
    const res = await fetch('/api/brain-dump/transcribe', { method: 'POST', headers, body: form });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Transcription failed' }));
      throw new Error((err as { error?: string }).error ?? 'Transcription failed');
    }
    return res.json() as Promise<{ transcript: string }>;
  },

  extract: (transcript: string, workspaceId: string, projectNames?: string[], defaultDue?: string) =>
    post<{ items: Omit<BrainDumpItem, 'id' | 'session_id' | 'user_id' | 'committed'>[] }>(
      '/brain-dump/extract',
      { transcript, workspaceId, projectNames, defaultDue }
    ),

  saveSession: (payload: {
    userId: string;
    workspaceId: string;
    transcript: string;
    items: Omit<BrainDumpItem, 'id' | 'session_id' | 'user_id' | 'committed'>[];
  }) => post<{ sessionId: string }>('/brain-dump/session', payload),

  getPending: async (userId: string): Promise<{ sessions: BrainDumpSession[] }> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/brain-dump/pending?userId=${encodeURIComponent(userId)}`, { headers });
    if (!res.ok) throw new Error('Failed to load pending dumps');
    return res.json() as Promise<{ sessions: BrainDumpSession[] }>;
  },

  updateItem: async (itemId: string, updates: Partial<BrainDumpItem>, userId: string): Promise<unknown> => {
    const { due_date_source: _dueDateSource, ...serverUpdates } = updates;
    const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`/api/brain-dump/item/${itemId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ userId, ...serverUpdates }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Update failed' }));
      throw new Error((err as { error?: string }).error ?? `Update failed (${res.status})`);
    }
    return res.json();
  },

  commitItem: (itemId: string, userId: string) =>
    post<{ ok: boolean }>('/brain-dump/commit', { itemId, userId }),

  deleteItem: async (itemId: string, userId: string): Promise<unknown> => {
    const headers = await freshAuthHeaders();
    const res = await fetch(`/api/brain-dump/item/${itemId}?userId=${encodeURIComponent(userId)}`, { method: 'DELETE', headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Delete failed' }));
      throw new Error((err as { error?: string }).error ?? `Delete failed (${res.status})`);
    }
    return res.json();
  },

  audit: (params: {
    userId: string;
    workspaceId: string;
    source: 'brain_dump' | 'debrief' | 'pre_meeting';
    sourceId?: string;
    suggestion: string;
    action: 'accepted' | 'rejected' | 'edited';
  }) => post('/brain-dump/audit', params),
};

export type NotificationInput = {
  user_id: string;
  type: string;
  meeting_id?: string | null;
  meeting_title?: string | null;
  content: string;
  is_read?: boolean;
  metadata?: Json | null;
};

export const notificationsApi = {
  create: (workspaceId: string, items: NotificationInput[]) =>
    post<{ inserted: number }>('/notifications', { workspaceId, notifications: items }),
};

export const tokens = {
  list: (authToken: string) =>
    fetchAuthJson<{ 
      tokens: Array<{
        id: string;
        name: string;
        workspace_id: string;
        token_prefix: string;
        last_used_at: string | null;
        created_at: string;
        revoked_at: string | null;
      }>;
    }>('/tokens', authToken),

  audit: (authToken: string, limit?: number) =>
    fetchAuthJson<{ 
      entries: Array<{
        id: string;
        token_id: string | null;
        tool_name: string;
        result_status: 'success' | 'error' | 'rate_limited';
        error_message: string | null;
        duration_ms: number | null;
        created_at: string;
      }>;
    }>(`/tokens/audit${limit ? `?limit=${limit}` : ''}`, authToken),

  stats: (authToken: string) =>
    fetchAuthJson<{ 
      total: number;
      success: number;
      errors: number;
      rateLimited: number;
      byTool: Record<string, number>;
      windowDays: number;
    }>('/tokens/audit/stats', authToken),

  create: (params: { authToken: string; workspaceId: string; name: string; scope?: 'read' | 'write' | 'read+write' }) =>
    fetchAuthJson<{ 
      token: { id: string; name: string; workspace_id: string; token_prefix: string; scope: string | null; created_at: string };
      raw: string;
    }>('/tokens', params.authToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: params.workspaceId, name: params.name, scope: params.scope }),
    }),

  rotate: (tokenId: string, authToken: string) =>
    fetchAuthJson<{
      token: { id: string; name: string; workspace_id: string; token_prefix: string; scope: string | null; created_at: string };
      raw: string;
    }>(`/tokens/${tokenId}/rotate`, authToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),

  revoke: (tokenId: string, authToken: string) =>
    fetchAuthJson(`/tokens/${tokenId}/revoke`, authToken, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    }),
};

// ─── AI Debrief ───────────────────────────────────────────────────────────────

export interface DebriefAIResult {
  topics: Array<{ id: string; title: string; summary: string; outcome: string }>;
  broadSummary: string;
  openLoops: Array<{ id: string; text: string; status: string }>;
  actionItems: Array<{ id: string; text: string; status: string; assigneeHint?: string | null; dueDateHint?: string | null }>;
}

export async function aiDebrief(meetingTitle: string, meetingDate: string, input: string): Promise<DebriefAIResult> {
  const headers = await freshAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/ai/debrief', {
    method: 'POST',
    headers,
    body: JSON.stringify({ meetingTitle, meetingDate, input }),
  });
  if (!res.ok) throw new Error('AI debrief failed');
  return res.json() as Promise<DebriefAIResult>;
}
