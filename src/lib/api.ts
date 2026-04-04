const API_BASE = '/api';

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error((err as { error?: string }).error ?? `API error ${res.status}`);
  }

  return res.json() as Promise<T>;
}

// ─── AI endpoints ────────────────────────────────────────────────────────────

export interface ChatContext {
  meetingTitle?: string;
  project?: string;
  workspaceDescription?: string;
  tasks?: string[];
  activityFeed?: string[];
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
    calendarIds?: string[]
  ) =>
    post<{ events: CalendarEvent[] }>('/calendar/events', {
      clerkToken,
      daysAhead,
      daysBehind,
      calendarIds,
    }),

  listCalendars: (clerkToken: string) =>
    post<{ calendars: CalendarListItem[] }>('/calendar/list', { clerkToken }),
};

export const ai = {
  chat: (messages: ChatMessage[], context?: ChatContext) =>
    post<{ reply: string }>('/ai/chat', { messages, context }),

  summarize: (meetingTitle: string, activities: string[]) =>
    post<{ summary: string }>('/ai/summarize', { meetingTitle, activities }),

  extractActions: (text: string) =>
    post<{ actions: Array<{ title: string; assignee: string | null; dueDate: string | null }> }>(
      '/ai/extract-actions',
      { text }
    ),
};

// ─── Zoom integration ─────────────────────────────────────────────────────────

export const zoom = {
  getStatus: async (userId: string): Promise<{ connected: boolean; displayName?: string; email?: string }> => {
    const res = await fetch(`/api/zoom/status?userId=${encodeURIComponent(userId)}`);
    return res.json() as Promise<{ connected: boolean; displayName?: string; email?: string }>;
  },
  disconnect: async (userId: string): Promise<{ success: boolean }> => {
    const res = await fetch('/api/zoom/disconnect', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return res.json() as Promise<{ success: boolean }>;
  },
  getConnectUrl: (userId: string) =>
    `/api/zoom/connect?state=${encodeURIComponent(userId)}`,
};

// ─── AI Debrief ───────────────────────────────────────────────────────────────

export interface DebriefAIResult {
  topics: Array<{ id: string; title: string; summary: string; outcome: string }>;
  broadSummary: string;
  openLoops: Array<{ id: string; text: string; status: string }>;
  actionItems: Array<{ id: string; text: string; status: string }>;
}

export async function aiDebrief(meetingTitle: string, meetingDate: string, input: string): Promise<DebriefAIResult> {
  const res = await fetch('/api/ai/debrief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ meetingTitle, meetingDate, input }),
  });
  if (!res.ok) throw new Error('AI debrief failed');
  return res.json() as Promise<DebriefAIResult>;
}
