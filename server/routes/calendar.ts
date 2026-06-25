import { Router, type Request, type Response } from 'express';
import { createClerkClient } from '@clerk/backend';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database';
import { requireAuth, verifyClerkJwt } from '../lib/auth.ts';
import { createRateLimit } from '../lib/rateLimit.ts';

function getSupabase() {
  return createClient<Database>(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  );
}

export const calendarRouter = Router();

// Quinn Q-20260610-007: auth runs BEFORE the limiter so the limiter keys off
// a verified Clerk user id instead of an unverified JWT `sub` claim.
calendarRouter.use(requireAuth);
calendarRouter.use(createRateLimit({ windowMs: 60_000, max: 60, name: 'calendar' }));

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
  /**
   * @deprecated Pass Q6 — server now reads the Clerk JWT from the
   * Authorization header via verifyClerkJwt. Clients may keep sending it for
   * backward compat; this server ignores it.
   */
  clerkToken?: string;
  daysAhead?: number;
  daysBehind?: number;
  calendarIds?: string[];
  timeZone?: string; // IANA tz string e.g. 'America/Chicago'
  workspaceId?: string;
}

interface CalendarListRequestBody {
  /** @deprecated Pass Q6 — see CalendarRequestBody. */
  clerkToken?: string;
}

// Simple in-memory cache for Google tokens (per user, 45min TTL)
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

class GoogleAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

function clearGoogleTokenCache(userId: string): void {
  tokenCache.delete(userId);
}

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

async function getGoogleTokenForRequest(req: Request): Promise<{ userId: string; googleToken: string } | null> {
  const auth = await verifyClerkJwt(req);
  if (!auth) return null;
  const googleAccessToken = await getGoogleAccessToken(auth.userId);
  if (!googleAccessToken) return null;
  return { userId: auth.userId, googleToken: googleAccessToken };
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
    if (response.status === 401 || response.status === 403) {
      throw new GoogleAuthError(err.error?.message ?? 'Google Calendar authorization expired');
    }
    throw new Error(err.error?.message ?? `Google Calendar API error for ${calendarId}`);
  }

  const data = await response.json() as { items?: GoogleCalendarEvent[] };
  return data.items ?? [];
}

// Pass Q6 (Q-20260528-008): removed GET /api/calendar/test — it leaked
// whether CLERK_SECRET_KEY was set, an environment fingerprint that's
// useful only to an attacker. Liveness probing the calendar router can be
// done via POST /api/calendar/list with a real token instead.

// POST /api/calendar/list — list user's Google calendars
calendarRouter.post('/list', async (
  req: Request<Record<string, string>, object, CalendarListRequestBody>,
  res: Response
) => {
  try {
    const result = await getGoogleTokenForRequest(req);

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
      if (response.status === 401 || response.status === 403) {
        clearGoogleTokenCache(result.userId);
        res.status(401).json({ error: 'Google Calendar authorization expired. Please reconnect Google Calendar to re-enable sync.' });
        return;
      }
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
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'calendar/list' } });
    res.status(500).json({ error: message });
  }
});

// POST /api/calendar/events
calendarRouter.post('/events', async (
  req: Request<Record<string, string>, object, CalendarRequestBody>,
  res: Response
) => {
  const { daysAhead = 14, daysBehind = 7, calendarIds, timeZone } = req.body;
  const tz = (typeof timeZone === 'string' && timeZone) ? timeZone : 'UTC';
  let resolvedUserId: string | undefined;

  try {
    const result = await getGoogleTokenForRequest(req);

    if (!result) {
      res.status(401).json({ error: 'Google Calendar not connected. Sign in with Google to enable calendar sync.' });
      return;
    }
    resolvedUserId = result.userId;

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
    // Quinn Q-20260610-006: a rule's target_workspace_id is user-writable
    // and (pre-U3) un-validated on read. Verify the caller is still a member
    // of every target_workspace_id we'd stamp onto an event before applying
    // it. The RLS `with check` policy added in 20260610_pass_u3 prevents
    // new writes to a non-member target, but historical rows + race
    // conditions (write rule → leave workspace) still need this server-side
    // gate. If the caller is no longer a member of target_workspace_id,
    // fall back to the source workspace_id (which we already verified by
    // reading meeting_rules with .eq('workspace_id', workspaceId)).
    let events = rawMapped;
    const workspaceId = (req.body as CalendarRequestBody).workspaceId;
    if (result.userId && workspaceId) {
      try {
        const supabase = getSupabase();
        const { data: rules } = await supabase
          .from('meeting_rules')
          .select('name_pattern, project_id, target_workspace_id, workspace_id')
          .eq('user_id', result.userId)
          .eq('workspace_id', workspaceId);

        if (rules && rules.length > 0) {
          const typedRules = rules as Array<{
            name_pattern: string;
            project_id: string | null;
            target_workspace_id: string | null;
            workspace_id: string;
          }>;
          const allowedTargets = new Set<string>([workspaceId]);
          const distinctTargets = Array.from(
            new Set(
              typedRules
                .map((r) => r.target_workspace_id)
                .filter(
                  (t): t is string =>
                    typeof t === 'string' && t.length > 0 && t !== workspaceId
                )
            )
          );
          if (distinctTargets.length > 0) {
            const { data: memberRows } = await supabase
              .from('workspace_members')
              .select('workspace_id')
              .eq('user_id', result.userId)
              .eq('status', 'active')
              .in('workspace_id', distinctTargets);
            for (const row of (memberRows ?? []) as Array<{ workspace_id: string }>) {
              allowedTargets.add(row.workspace_id);
            }
            const stillUnverified = distinctTargets.filter((t) => !allowedTargets.has(t));
            if (stillUnverified.length > 0) {
              // Owner check: older accounts may own a workspace without an
              // explicit workspace_members row.
              const { data: ownerRows } = await supabase
                .from('workspaces')
                .select('id')
                .eq('owner_id', result.userId)
                .in('id', stillUnverified);
              for (const row of (ownerRows ?? []) as Array<{ id: string }>) {
                allowedTargets.add(row.id);
              }
            }
          }

          events = rawMapped.map((ev) => {
            const match = typedRules.find(
              (r) => ev.title.trim().toLowerCase() === r.name_pattern.trim().toLowerCase()
            );
            if (!match) return ev;
            const requested = match.target_workspace_id ?? match.workspace_id;
            const safeTarget = allowedTargets.has(requested) ? requested : match.workspace_id;
            return {
              ...ev,
              projectId: match.project_id ?? undefined,
              workspaceId: safeTarget,
            };
          });
        }
      } catch (ruleErr) {
        // Non-fatal — log and return events without rule application
        console.error('[Calendar /events] meeting_rules lookup failed:', ruleErr);
      }
    }

    res.json({ events });
  } catch (err) {
    if (err instanceof GoogleAuthError) {
      if (resolvedUserId) clearGoogleTokenCache(resolvedUserId);
      res.status(401).json({ error: 'Google Calendar authorization expired. Please reconnect Google Calendar to re-enable sync.' });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : '';
    console.error('[Calendar /events] CAUGHT ERROR:', message);
    console.error('[Calendar /events] STACK:', stack);
    const { captureException } = await import('@sentry/node');
    captureException(err, { tags: { route: 'calendar/events' }, extra: { daysAhead, daysBehind, calendarIds } });
    res.status(500).json({ error: message });
  }
});

export function mapGoogleEvent(event: GoogleCalendarEvent, now: Date, tz = 'UTC') {
  const startRaw = event.start?.dateTime ?? event.start?.date ?? '';
  const startDate = parseEventStart(event, now);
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

export function parseEventStart(event: GoogleCalendarEvent, fallback: Date): Date {
  if (event.start?.dateTime) return new Date(event.start.dateTime);
  if (event.start?.date) return new Date(`${event.start.date}T12:00:00Z`);
  return fallback;
}

export function formatDateLabel(date: Date, now: Date, tz = 'UTC'): string {
  // Get YYYY-MM-DD in the user's timezone for both dates
  const targetYmd = date.toLocaleDateString('en-CA', { timeZone: tz });
  const todayYmd = now.toLocaleDateString('en-CA', { timeZone: tz });

  if (targetYmd === todayYmd) return 'Today';

  // Compute tomorrow / yesterday in the user's timezone by adding/subtracting
  // 24h from "now" and re-formatting. This handles DST transitions naturally.
  const tomorrow = new Date(now.getTime() + 86400000);
  const yesterday = new Date(now.getTime() - 86400000);
  const tomorrowYmd = tomorrow.toLocaleDateString('en-CA', { timeZone: tz });
  const yesterdayYmd = yesterday.toLocaleDateString('en-CA', { timeZone: tz });

  if (targetYmd === tomorrowYmd) return 'Tomorrow';
  if (targetYmd === yesterdayYmd) return 'Yesterday';

  // For the rest, fall back to native locale formatting in the user's tz.
  // Determine whether the target is within the next 6 days for weekday label.
  // Compute diffDays using the YMD strings (no DST landmines).
  const [ty, tm, td] = targetYmd.split('-').map(Number);
  const [ny, nm, nd] = todayYmd.split('-').map(Number);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const todayUtc = Date.UTC(ny, nm - 1, nd);
  const diffDays = Math.round((targetUtc - todayUtc) / 86400000);

  if (diffDays > 1 && diffDays < 7) return date.toLocaleDateString('en-US', { weekday: 'long', timeZone: tz });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz });
}
