import { Router, type Request, type Response } from 'express';
import { createClerkClient, verifyToken } from '@clerk/backend';
import { createClient } from '@supabase/supabase-js';

function getSupabase() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

export const calendarRouter = Router();

// Lazy init Clerk backend client
function getClerk() {
  return createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
}

interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ displayName?: string; email: string; self?: boolean }>;
  conferenceData?: {
    entryPoints?: Array<{
      entryPointType: string; // 'video' | 'phone' | 'sip' | 'more'
      uri: string;
      label?: string;
    }>;
    conferenceSolution?: { name?: string };
  };
  hangoutLink?: string;
}

interface GoogleCalendarListEntry {
  id: string;
  summary: string;
  backgroundColor?: string;
  selected?: boolean;
}

interface CalendarRequestBody {
  clerkToken: string;
  daysAhead?: number;
  daysBehind?: number;
  calendarIds?: string[];
  timeZone?: string; // IANA tz string e.g. 'America/Chicago'
  workspaceId?: string;
}

interface CalendarListRequestBody {
  clerkToken: string;
}

// Simple in-memory cache for Google tokens (per user, 45min TTL)
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

async function getGoogleAccessToken(userId: string): Promise<string | null> {
  const now = Date.now();
  const cached = tokenCache.get(userId);
  if (cached && cached.expiresAt > now) {
    return cached.token;
  }
  const clerk = getClerk();
  const oauthTokens = await clerk.users.getUserOauthAccessToken(userId, 'google');
  const token = oauthTokens?.data?.[0]?.token ?? null;
  if (token) {
    tokenCache.set(userId, { token, expiresAt: now + 45 * 60 * 1000 });
  }
  return token;
}

async function verifyAndGetGoogleToken(clerkToken: string): Promise<{ userId: string; googleToken: string } | null> {
  const verifiedToken = await verifyToken(clerkToken, {
    secretKey: process.env.CLERK_SECRET_KEY,
  });
  const userId = verifiedToken.sub;
  const googleAccessToken = await getGoogleAccessToken(userId);
  if (!googleAccessToken) return null;
  return { userId, googleToken: googleAccessToken };
}

// ─── Fetch events from a single calendarId ────────────────────────────────────

async function fetchCalendarEvents(
  googleAccessToken: string,
  calendarId: string,
  params: URLSearchParams
): Promise<GoogleCalendarEvent[]> {
  const encodedId = encodeURIComponent(calendarId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodedId}/events?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${googleAccessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    }
  );
  clearTimeout(timeout);

  if (!response.ok) {
    const err = await response.json() as { error?: { message?: string } };
    throw new Error(err.error?.message ?? `Google Calendar API error for ${calendarId}`);
  }

  const data = await response.json() as { items?: GoogleCalendarEvent[] };
  return data.items ?? [];
}

// GET /api/calendar/test
calendarRouter.get('/test', (_req, res) => {
  res.json({ status: 'calendar router ok', hasClerkKey: !!process.env.CLERK_SECRET_KEY });
});

// POST /api/calendar/list — list user's Google calendars
calendarRouter.post('/list', async (
  req: Request<object, object, CalendarListRequestBody>,
  res: Response
) => {
  const { clerkToken } = req.body;

  if (!clerkToken) {
    res.status(400).json({ error: 'clerkToken required' });
    return;
  }

  try {
    const result = await verifyAndGetGoogleToken(clerkToken);

    if (!result) {
      res.status(401).json({ error: 'Google Calendar not connected.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(
      'https://www.googleapis.com/calendar/v3/users/me/calendarList',
      {
        headers: {
          Authorization: `Bearer ${result.googleToken}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!response.ok) {
      const err = await response.json() as { error?: { message?: string } };
      res.status(response.status).json({ error: err.error?.message ?? 'Google Calendar API error' });
      return;
    }

    const data = await response.json() as { items?: GoogleCalendarListEntry[] };
    const calendars = (data.items ?? []).map((item) => ({
      id: item.id,
      summary: item.summary,
      backgroundColor: item.backgroundColor ?? '#4285f4',
      selected: item.selected ?? false,
    }));

    res.json({ calendars });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[Calendar /list] error:', message);
    res.status(500).json({ error: message });
  }
});

// POST /api/calendar/events
calendarRouter.post('/events', async (
  req: Request<object, object, CalendarRequestBody>,
  res: Response
) => {
  const { clerkToken, daysAhead = 14, daysBehind = 7, calendarIds, timeZone } = req.body;
  const tz = (typeof timeZone === 'string' && timeZone) ? timeZone : 'UTC';

  if (!clerkToken) {
    res.status(400).json({ error: 'clerkToken required' });
    return;
  }

  try {
    const result = await verifyAndGetGoogleToken(clerkToken);

    if (!result) {
      res.status(401).json({ error: 'Google Calendar not connected. Sign in with Google to enable calendar sync.' });
      return;
    }

    const now = new Date();
    const timeMin = new Date(now);
    timeMin.setDate(timeMin.getDate() - daysBehind);
    const timeMax = new Date(now);
    timeMax.setDate(timeMax.getDate() + daysAhead);

    const params = new URLSearchParams({
      timeMin: timeMin.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '50',
    });

    let allEvents: GoogleCalendarEvent[];

    if (calendarIds && calendarIds.length > 0) {
      // Fetch from each calendar in parallel and merge
      const results = await Promise.all(
        calendarIds.map((id) => fetchCalendarEvents(result.googleToken, id, params))
      );
      allEvents = results.flat();
      // Sort merged events by start time
      allEvents.sort((a, b) => {
        const aStart = a.start?.dateTime ?? a.start?.date ?? '';
        const bStart = b.start?.dateTime ?? b.start?.date ?? '';
        return aStart.localeCompare(bStart);
      });
    } else {
      allEvents = await fetchCalendarEvents(result.googleToken, 'primary', params);
    }

    const rawMapped = allEvents
      .filter((e) => e.summary && e.summary.trim().length > 0)
      .map((e) => mapGoogleEvent(e, now, tz));

    // ── Apply meeting_rules: auto-assign project_id by title match ──────────
    let events = rawMapped;
    const workspaceId = (req.body as CalendarRequestBody).workspaceId;
    if (result.userId && workspaceId) {
      try {
        const supabase = getSupabase();
        const { data: rules } = await supabase
          .from('meeting_rules')
          .select('name_pattern, project_id')
          .eq('user_id', result.userId)
          .eq('workspace_id', workspaceId);

        if (rules && rules.length > 0) {
          events = rawMapped.map((ev) => {
            const match = (rules as Array<{ name_pattern: string; project_id: string }>)
              .find((r) => ev.title.trim().toLowerCase() === r.name_pattern.trim().toLowerCase());
            if (match) {
              return { ...ev, projectId: match.project_id };
            }
            return ev;
          });
        }
      } catch (ruleErr) {
        // Non-fatal — log and return events without rule application
        console.error('[Calendar /events] meeting_rules lookup failed:', ruleErr);
      }
    }

    res.json({ events });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    console.error('[Calendar /events] CAUGHT ERROR:', message);
    console.error('[Calendar /events] STACK:', stack);
    res.status(500).json({ error: message });
  }
});

function mapGoogleEvent(event: GoogleCalendarEvent, now: Date, tz = 'UTC') {
  const startRaw = event.start?.dateTime ?? event.start?.date ?? '';
  const startDate = startRaw ? new Date(startRaw) : now;
  const isPast = startDate < now;

  const dateLabel = formatDateLabel(startDate, now, tz);
  const timeLabel = event.start?.dateTime
    ? startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })
    : 'All day';

  const attendees = (event.attendees ?? [])
    .filter((a) => !a.self)
    .slice(0, 5)
    .map((a, i) => ({
      id: `${event.id}-${i}`,
      name: a.displayName ?? a.email.split('@')[0],
      avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(a.displayName ?? a.email)}&size=32&background=random`,
    }));

  // Extract video/conference join URL — check conferenceData first, then location + description
  const videoEntry = event.conferenceData?.entryPoints?.find((ep) => ep.entryPointType === 'video');
  const conferenceJoinUrl = videoEntry?.uri ?? event.hangoutLink ?? null;

  // Detect Zoom from location or description
  const zoomUrlPattern = /https:\/\/[\w.]*zoom\.us\/j\/[\d?&=]+/;
  const searchText = `${event.location ?? ''} ${event.description ?? ''}`;
  const zoomMatch = searchText.match(zoomUrlPattern);
  const zoomJoinUrl = zoomMatch ? zoomMatch[0] : null;
  const zoomMeetingIdMatch = zoomJoinUrl?.match(/\/j\/(\d+)/);
  const zoomMeetingId = zoomMeetingIdMatch ? zoomMeetingIdMatch[1] : null;

  return {
    id: event.id,
    title: event.summary ?? '(No title)',
    date: dateLabel,
    time: timeLabel,
    project: 'Calendar',
    projectColor: isPast ? 'bg-gray-400' : 'bg-blue-500',
    isPast,
    attendees,
    additionalAttendees: (event.attendees?.length ?? 0) > 5 ? (event.attendees?.length ?? 0) - 5 : undefined,
    rawStart: startRaw,
    // Meeting details
    location: event.location ?? null,
    description: event.description ?? null,
    zoomJoinUrl,
    zoomMeetingId,
    conferenceJoinUrl, // Google Meet or other video
    conferenceName: event.conferenceData?.conferenceSolution?.name ?? null,
  };
}

function formatDateLabel(date: Date, now: Date, tz = 'UTC'): string {
  // Compare calendar dates in the user's timezone, not UTC
  const toTZMidnight = (d: Date) => {
    const s = d.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
    return new Date(s + 'T00:00:00');
  };
  const today = toTZMidnight(now);
  const target = toTZMidnight(date);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) return date.toLocaleDateString('en-US', { weekday: 'long', timeZone: tz });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz });
}
