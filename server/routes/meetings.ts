import { Router, type Request, type Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from 'crypto';
import { createClerkClient, verifyToken } from "@clerk/backend";

export const meetingsRouter = Router();

// ─── Lazy getters ──────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
    process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || ""
  );
}

function getClerk() {
  return createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
}

function getResendApiKey() {
  return process.env.RESEND_API_KEY;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function getGoogleAccessToken(userId: string): Promise<string | null> {
  try {
    const clerk = getClerk();
    const oauthTokens = await clerk.users.getUserOauthAccessToken(userId, "google");
    return oauthTokens?.data?.[0]?.token ?? null;
  } catch {
    return null;
  }
}

async function verifyClerkToken(clerkToken: string): Promise<string | null> {
  try {
    const verified = await verifyToken(clerkToken, {
      secretKey: process.env.CLERK_SECRET_KEY,
    });
    return verified.sub;
  } catch {
    return null;
  }
}

interface GoogleCalendarAttendee {
  email: string;
  displayName?: string;
}

function buildRRule(recurrence: string, recurrenceEndDate?: string): string | null {
  let rrule: string;
  switch (recurrence) {
    case 'weekly': rrule = 'RRULE:FREQ=WEEKLY'; break;
    case 'biweekly': rrule = 'RRULE:FREQ=WEEKLY;INTERVAL=2'; break;
    case 'daily': rrule = 'RRULE:FREQ=DAILY'; break;
    case 'monthly': rrule = 'RRULE:FREQ=MONTHLY'; break;
    default: return null;
  }
  if (recurrenceEndDate) {
    const until = recurrenceEndDate.replace(/-/g, '');
    rrule += `;UNTIL=${until}`;
  }
  return rrule;
}

async function pushGoogleCalendarEvent(
  googleToken: string,
  title: string,
  date: string,
  time: string,
  durationMinutes: number,
  description: string | undefined,
  attendees: Array<{ email: string; name?: string }>,
  recurrence?: string,
  recurrenceEndDate?: string
): Promise<{ eventId: string; eventLink: string }> {
  // Build start datetime from date (YYYY-MM-DD) and time (HH:MM)
  const startIso = `${date}T${time}:00`;
  const startDate = new Date(startIso);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

  const googleAttendees: GoogleCalendarAttendee[] = attendees.map((a) => ({
    email: a.email,
    ...(a.name ? { displayName: a.name } : {}),
  }));

  const rrule = recurrence && recurrence !== 'none' ? buildRRule(recurrence, recurrenceEndDate) : null;

  const eventBody: Record<string, unknown> = {
    summary: title,
    description: description ?? "",
    start: { dateTime: startDate.toISOString(), timeZone: "UTC" },
    end: { dateTime: endDate.toISOString(), timeZone: "UTC" },
    attendees: googleAttendees,
    ...(rrule ? { recurrence: [rrule] } : {}),
  };

  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${googleToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(eventBody),
    }
  );

  if (!res.ok) {
    const err = await res.json() as { error?: { message?: string } };
    throw new Error(err.error?.message ?? `Google Calendar API error ${res.status}`);
  }

  const data = await res.json() as { id: string; htmlLink: string };
  return { eventId: data.id, eventLink: data.htmlLink };
}

async function sendInviteEmail(
  toEmail: string,
  toName: string | undefined,
  inviterName: string,
  meetingTitle: string,
  meetingDate: string,
  meetingTime: string,
  isExistingUser: boolean,
  meetingLink: string,
  signupLink: string
): Promise<void> {
  const apiKey = getResendApiKey();
  if (!apiKey) {
    console.warn("[meetings/invite] RESEND_API_KEY not set — skipping email for", toEmail);
    return;
  }

  const subject = `You're invited to "${meetingTitle}"`;
  const htmlBody = isExistingUser
    ? `<p>Hi${toName ? ` ${toName}` : ""},</p>
       <p>You've been invited to <strong>${meetingTitle}</strong> on ${meetingDate} at ${meetingTime}.</p>
       <p><a href="${meetingLink}">View it in Queu</a></p>`
    : `<p>Hi${toName ? ` ${toName}` : ""},</p>
       <p>You've been invited to <strong>${meetingTitle}</strong> on ${meetingDate} at ${meetingTime} by ${inviterName}.</p>
       <p>Create a free Queu account to see the meeting agenda and prep notes:</p>
       <p><a href="${signupLink}">Join Queu to view the meeting</a></p>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Queu <invites@queu.app>",
      to: [toEmail],
      subject,
      html: htmlBody,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error("[meetings/invite] Resend error for", toEmail, ":", err);
  }
}

// ─── POST /api/meetings/create ────────────────────────────────────────────────

interface CreateMeetingBody {
  title: string;
  date: string;
  time: string;
  description?: string;
  attendees?: Array<{ email: string; name?: string }>;
  workspaceId: string;
  clerkToken: string;
  projectId?: string;
  durationMinutes?: number;
  recurrence?: string; // none | daily | weekly | biweekly | monthly
  recurrenceEndDate?: string; // ISO date
  templateId?: string;
}

meetingsRouter.post("/create", async (
  req: Request<object, object, CreateMeetingBody>,
  res: Response
) => {
  const {
    title,
    date,
    time,
    description,
    attendees = [],
    workspaceId,
    clerkToken,
    projectId,
    durationMinutes = 60,
    recurrence,
    recurrenceEndDate,
  } = req.body;

  if (!title || !date || !time || !clerkToken) {
    res.status(400).json({ error: "title, date, time, and clerkToken are required" });
    return;
  }

  const userId = await verifyClerkToken(clerkToken);
  if (!userId) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  const supabase = getSupabase();

  // Build meeting row — use uuid as id (not a Google Calendar id)
  const meetingId = randomUUID();
  const rawStart = new Date(`${date}T${time}:00`).toISOString();
  const dateLabel = new Date(rawStart).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
  const timeLabel = new Date(rawStart).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

  const attendeeObjects = attendees.map((a, i) => ({
    id: `${meetingId}-${i}`,
    name: a.name ?? a.email.split("@")[0],
    avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(a.name ?? a.email)}&size=32&background=random`,
  }));

  const { error: insertError } = await supabase.from("meetings").insert({
    id: meetingId,
    user_id: userId,
    title,
    date_label: dateLabel,
    time_label: timeLabel,
    raw_start: rawStart,
    description: description ?? null,
    attendees: attendeeObjects,
    workspace_id: workspaceId,
    project_id: projectId ?? null,
    duration_minutes: durationMinutes,
    is_past: false,
    recurrence: recurrence && recurrence !== 'none' ? recurrence : null,
    recurrence_end_date: recurrenceEndDate ?? null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  if (insertError) {
    console.error("[meetings/create] Supabase insert error:", insertError);
    res.status(500).json({ error: insertError.message });
    return;
  }

  // Try pushing to Google Calendar
  let googleEventId: string | null = null;
  let googleEventLink: string | null = null;
  let calendarError: string | undefined;

  try {
    const googleToken = await getGoogleAccessToken(userId);
    if (googleToken) {
      const gcal = await pushGoogleCalendarEvent(
        googleToken,
        title,
        date,
        time,
        durationMinutes,
        description,
        attendees,
        recurrence,
        recurrenceEndDate
      );
      googleEventId = gcal.eventId;
      googleEventLink = gcal.eventLink;

      // Update the meeting row with Google event info
      await supabase
        .from("meetings")
        .update({ google_event_id: googleEventId, google_event_link: googleEventLink })
        .eq("id", meetingId);
    } else {
      calendarError = "Google Calendar not connected — event not pushed";
    }
  } catch (err) {
    calendarError = err instanceof Error ? err.message : String(err);
    console.error("[meetings/create] Google Calendar push failed:", calendarError);
  }

  res.json({
    meetingId,
    googleEventId,
    googleEventLink,
    ...(calendarError ? { calendarError } : {}),
  });
});

// ─── POST /api/meetings/invite ────────────────────────────────────────────────

interface InviteBody {
  meetingId: string;
  invitees: Array<{ email: string; name?: string }>;
  invitedBy: string;        // Clerk user ID of sender
  inviterName: string;
  meetingTitle: string;
  meetingDate: string;
  meetingTime: string;
  frontendUrl?: string;
}

meetingsRouter.post("/invite", async (
  req: Request<object, object, InviteBody>,
  res: Response
) => {
  const {
    meetingId,
    invitees,
    invitedBy,
    inviterName,
    meetingTitle,
    meetingDate,
    meetingTime,
    frontendUrl,
  } = req.body;

  if (!meetingId || !invitees?.length || !invitedBy) {
    res.status(400).json({ error: "meetingId, invitees, and invitedBy are required" });
    return;
  }

  const supabase = getSupabase();
  const baseUrl = frontendUrl || process.env.FRONTEND_URL || "http://localhost:3000";
  const results: Array<{ email: string; status: string; isNewUser: boolean }> = [];

  for (const invitee of invitees) {
    // Insert invite row
    const { data: invite, error: inviteError } = await supabase
      .from("meeting_invites")
      .insert({
        meeting_id: meetingId,
        invited_by: invitedBy,
        email: invitee.email,
        name: invitee.name ?? null,
        status: "pending",
      })
      .select("invite_token")
      .single();

    if (inviteError) {
      console.error("[meetings/invite] Insert error for", invitee.email, inviteError);
      results.push({ email: invitee.email, status: "error", isNewUser: false });
      continue;
    }

    const inviteToken = (invite as { invite_token: string }).invite_token;

    // Check if this email belongs to an existing Queu user
    let isExistingUser = false;
    try {
      const { data: existingUser } = await supabase
        .from("users")
        .select("id")
        .eq("email", invitee.email)
        .maybeSingle();
      isExistingUser = !!existingUser;
    } catch {
      // users table may not exist — skip gracefully
    }

    const meetingLink = `${baseUrl}/meetings/${meetingId}`;
    const signupLink = `${baseUrl}/sign-up?invite_token=${inviteToken}`;

    // Send invite email (fire-and-forget, don't throw on failure)
    sendInviteEmail(
      invitee.email,
      invitee.name,
      inviterName,
      meetingTitle,
      meetingDate,
      meetingTime,
      isExistingUser,
      meetingLink,
      signupLink
    ).catch((err: unknown) => {
      console.error("[meetings/invite] Email send error:", err);
    });

    results.push({ email: invitee.email, status: "pending", isNewUser: !isExistingUser });
  }

  res.json({ invited: results });
});

// ─── POST /api/meetings/accept-invite ────────────────────────────────────────

interface AcceptInviteBody {
  token: string;
  userId: string;
  email: string;
}

meetingsRouter.post("/accept-invite", async (
  req: Request<object, object, AcceptInviteBody>,
  res: Response
) => {
  const { token, userId, email } = req.body;

  if (!token || !userId || !email) {
    res.status(400).json({ error: "token, userId, and email are required" });
    return;
  }

  const supabase = getSupabase();

  const { data: invite, error: fetchError } = await supabase
    .from("meeting_invites")
    .select("id, meeting_id")
    .eq("invite_token", token)
    .maybeSingle();

  if (fetchError || !invite) {
    res.status(404).json({ error: "Invite not found or already used" });
    return;
  }

  const { error: updateError } = await supabase
    .from("meeting_invites")
    .update({
      status: "accepted",
      is_queu_user: true,
      user_id: userId,
    })
    .eq("invite_token", token);

  if (updateError) {
    console.error("[meetings/accept-invite] Update error:", updateError);
    res.status(500).json({ error: updateError.message });
    return;
  }

  // Fetch meeting title for the response
  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, title")
    .eq("id", (invite as { meeting_id: string }).meeting_id)
    .maybeSingle();

  res.json({
    meetingId: (invite as { meeting_id: string }).meeting_id,
    meetingTitle: (meeting as { title?: string } | null)?.title ?? null,
  });
});

// ─── POST /api/meetings/pre-populate ─────────────────────────────────────────

interface PrePopulateBody {
  meetingId: string;
  questions: string[];
}

meetingsRouter.post("/pre-populate", async (
  req: Request<object, object, PrePopulateBody>,
  res: Response
) => {
  const { meetingId, questions } = req.body;

  if (!meetingId || !questions?.length) {
    res.status(400).json({ error: "meetingId and questions are required" });
    return;
  }

  const supabase = getSupabase();

  const rows = questions.map((question) => ({
    meeting_id: meetingId,
    type: "question",
    content: question,
    user_name: "Template",
    user_avatar: null,
  }));

  const { error } = await supabase.from("meeting_activity").insert(rows);

  if (error) {
    console.error("[meetings/pre-populate] Insert error:", error);
    res.status(500).json({ error: error.message });
    return;
  }

  res.json({ inserted: rows.length });
});
