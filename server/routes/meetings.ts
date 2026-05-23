import { Router, type Request, type Response } from "express";
import { triggerTaskRules } from './taskRules.ts';
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from 'crypto';
import { createClerkClient } from "@clerk/backend";
import { assertWorkspaceMember, verifyClerkJwt, getClerkUser } from '../lib/auth.ts';
import type { Database } from '../../src/lib/database';

export const meetingsRouter = Router();

// ─── Lazy getters ──────────────────────────────────────────────────────────────

function getSupabase() {
  return createClient<Database>(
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

interface GoogleCalendarAttendee {
  email: string;
  displayName?: string;
}

async function assertMeetingOwner(supabase: ReturnType<typeof getSupabase>, meetingId: string, userId: string): Promise<boolean> {
  const { data } = await supabase
    .from('meetings')
    .select('id')
    .eq('id', meetingId)
    .eq('user_id', userId)
    .maybeSingle();
  return !!data;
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
  rawStartIso: string,  // already correct UTC ISO from create route
  durationMinutes: number,
  description: string | undefined,
  attendees: Array<{ email: string; name?: string }>,
  recurrence?: string,
  recurrenceEndDate?: string,
  timeZone = 'UTC'
): Promise<{ eventId: string; eventLink: string }> {
  const startDate = new Date(rawStartIso);
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

  const googleAttendees: GoogleCalendarAttendee[] = attendees.map((a) => ({
    email: a.email,
    ...(a.name ? { displayName: a.name } : {}),
  }));

  const rrule = recurrence && recurrence !== 'none' ? buildRRule(recurrence, recurrenceEndDate) : null;

  const eventBody: Record<string, unknown> = {
    summary: title,
    description: description ?? "",
    start: { dateTime: startDate.toISOString(), timeZone },
    end: { dateTime: endDate.toISOString(), timeZone },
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

  const subject = `You're invited to "${meetingTitle}" on Queu`;
  const ctaUrl = isExistingUser ? meetingLink : signupLink;
  const ctaLabel = isExistingUser ? "View Meeting in Queu" : "Join Queu to View the Meeting";
  const bodyText = isExistingUser
    ? `You've been invited to <strong>${meetingTitle}</strong> on <strong>${meetingDate}</strong> at <strong>${meetingTime}</strong>.`
    : `<strong>${inviterName}</strong> invited you to <strong>${meetingTitle}</strong> on <strong>${meetingDate}</strong> at <strong>${meetingTime}</strong>.<br><br>Create a free Queu account to see the meeting agenda, prep notes, and action items.`;

  const htmlBody = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:32px 40px;text-align:center;">
            <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;background:rgba(255,255,255,0.2);border-radius:12px;margin-bottom:12px;">
              <span style="color:#ffffff;font-weight:800;font-size:22px;">Q</span>
            </div>
            <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px;">Meeting Invitation</h1>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px 40px;">
            <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">Hi${toName ? ` ${toName}` : ""},</p>
            <p style="margin:0 0 28px;color:#111827;font-size:16px;line-height:1.6;">${bodyText}</p>

            <!-- Meeting card -->
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:20px 24px;margin-bottom:28px;">
              <p style="margin:0 0 4px;font-size:18px;font-weight:700;color:#111827;">${meetingTitle}</p>
              <p style="margin:0;font-size:14px;color:#6b7280;">📅 ${meetingDate} &nbsp;·&nbsp; 🕐 ${meetingTime}</p>
            </div>

            <!-- CTA -->
            <div style="text-align:center;margin-bottom:28px;">
              <a href="${ctaUrl}" style="display:inline-block;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;letter-spacing:0.1px;">${ctaLabel}</a>
            </div>

            <p style="margin:0;font-size:13px;color:#9ca3af;text-align:center;">Sent via <a href="https://www.queu.app" style="color:#6366f1;text-decoration:none;">Queu</a> — AI-powered meeting prep &amp; debrief</p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;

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
  categoryId?: string;  // UUID reference to categories.id
  durationMinutes?: number;
  recurrence?: string; // none | daily | weekly | biweekly | monthly
  recurrenceEndDate?: string; // ISO date
  templateId?: string;
  timeZone?: string; // IANA tz e.g. 'America/Chicago'
}

meetingsRouter.post("/create", async (
  req: Request<Record<string, string>, object, CreateMeetingBody>,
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
    categoryId,
    durationMinutes = 60,
    recurrence,
    recurrenceEndDate,
  } = req.body;

  if (!title || !date || !time) {
    res.status(400).json({ error: "title, date, and time are required" });
    return;
  }

  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }
  const { userId } = auth;

  const supabase = getSupabase();
  if (!(await assertWorkspaceMember(supabase, userId, workspaceId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  // Build meeting row — use uuid as id (not a Google Calendar id)
  const meetingId = randomUUID();
  // Fix timezone: interpret date+time in the user's local timezone, not server UTC
  const tz = (req.body as CreateMeetingBody).timeZone || 'UTC';
  // Build a UTC ISO string from the local date+time by treating input as being in the user's tz
  const localDt = new Date(`${date}T${time}:00`);
  // Compute the offset between UTC and the target tz at this moment
  const tzOffsetMs = (() => {
    try {
      // Get what UTC time corresponds to this local clock value in the target tz
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
      }).formatToParts(localDt);
      const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
      const tzDate = new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')));
      return localDt.getTime() - tzDate.getTime();
    } catch { return 0; }
  })();
  const rawStart = new Date(localDt.getTime() - tzOffsetMs).toISOString();
  const dateLabel = new Date(rawStart).toLocaleDateString("en-US", {
    month: "short", day: "numeric", timeZone: tz,
  });
  const timeLabel = new Date(rawStart).toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", timeZone: tz,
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
    workspace_id: workspaceId,
    date_label: dateLabel,
    time_label: timeLabel,
    raw_start: rawStart,
    description: description ?? null,
    attendees: attendeeObjects,
    project_id: projectId ?? null,
    ...(categoryId ? { category_id: categoryId } : {}),
    duration_minutes: durationMinutes,
    is_past: false,
    recurrence: recurrence && recurrence !== 'none' ? recurrence : null,
    recurrence_end_date: recurrenceEndDate ?? null,
    updated_at: new Date().toISOString(),
  });

  if (insertError) {
    console.error("[meetings/create] Supabase insert error:", insertError);
    res.status(500).json({ error: 'Failed to create meeting' });
    return;
  }

  // Fire meeting → auto-task rules (non-blocking)
  void triggerTaskRules({
    userId,
    workspaceId,
    meetingId,
    meetingTitle: title,
    meetingRawStart: rawStart,
  });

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
        rawStart,
        durationMinutes,
        description,
        attendees,
        recurrence,
        recurrenceEndDate,
        tz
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
  req: Request<Record<string, string>, object, InviteBody>,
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

  if (!meetingId || !invitees?.length) {
    res.status(400).json({ error: "meetingId and invitees are required" });
    return;
  }

  const supabase = getSupabase();
  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  if (!(await assertMeetingOwner(supabase, meetingId, auth.userId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }

  const baseUrl = frontendUrl || process.env.FRONTEND_URL || "http://localhost:3000";
  const results: Array<{ email: string; status: string; isNewUser: boolean }> = [];

  for (const invitee of invitees) {
    // Insert invite row
    const { data: invite, error: inviteError } = await supabase
      .from("meeting_invites")
      .insert({
        meeting_id: meetingId,
        invited_by: auth.userId,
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

// ─── POST /api/meetings/workspace-invite ────────────────────────────────────
// Simple workspace invite — no meeting FK required. Just sends a signup email.
// Body: { email, toName?, inviterName, workspaceName, frontendUrl? }

interface WorkspaceInviteBody {
  email: string;
  toName?: string;
  inviterName: string;
  workspaceName: string;
  frontendUrl?: string;
}

meetingsRouter.post("/workspace-invite", async (
  req: Request<Record<string, string>, object, WorkspaceInviteBody>,
  res: Response
) => {
  const { email, toName, inviterName, workspaceName, frontendUrl } = req.body;
  if (!email) { res.status(400).json({ error: "email is required" }); return; }

  const baseUrl = frontendUrl || process.env.FRONTEND_URL || "http://localhost:3000";
  const signupLink = `${baseUrl}/sign-up`;

  const apiKey = getResendApiKey();
  if (!apiKey) {
    res.status(500).json({ error: "Email not configured" });
    return;
  }

  const subject = `${inviterName} invited you to join ${workspaceName} on Queu`;
  const htmlBody = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
        <tr>
          <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:32px 40px;text-align:center;">
            <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;background:rgba(255,255,255,0.2);border-radius:12px;margin-bottom:12px;">
              <span style="color:#ffffff;font-weight:800;font-size:22px;">Q</span>
            </div>
            <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px;">You're Invited</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;">
            <p style="margin:0 0 8px;color:#6b7280;font-size:14px;">Hi${toName ? ` ${toName}` : ""},</p>
            <p style="margin:0 0 28px;color:#111827;font-size:16px;line-height:1.6;">
              <strong>${inviterName}</strong> has invited you to join the <strong>${workspaceName}</strong> workspace on Queu.
            </p>
            <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:20px 24px;margin-bottom:28px;">
              <p style="margin:0 0 4px;font-size:18px;font-weight:700;color:#111827;">${workspaceName}</p>
              <p style="margin:0;font-size:14px;color:#6b7280;">Queu Workspace</p>
            </div>
            <div style="text-align:center;margin-bottom:28px;">
              <a href="${signupLink}" style="display:inline-block;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;">Join Queu</a>
            </div>
            <p style="margin:0;font-size:13px;color:#9ca3af;text-align:center;">Sent via <a href="https://www.queu.app" style="color:#6366f1;text-decoration:none;">Queu</a> — AI-powered meeting prep &amp; debrief</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  try {
    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Queu <invites@queu.app>", to: [email], subject, html: htmlBody }),
    });
    if (!emailRes.ok) {
      const err = await emailRes.text();
      throw new Error(err);
    }
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[workspace-invite]", message);
    res.status(500).json({ error: 'Failed to send workspace invite' });
  }
});

// ─── POST /api/meetings/resend-invite ────────────────────────────────────────
// Body: { email, inviterName, meetingId, meetingTitle, meetingDate, meetingTime, frontendUrl? }

interface ResendInviteBody {
  email: string;
  inviterName: string;
  meetingId: string;
  meetingTitle: string;
  meetingDate: string;
  meetingTime: string;
  frontendUrl?: string;
}

meetingsRouter.post("/resend-invite", async (
  req: Request<Record<string, string>, object, ResendInviteBody>,
  res: Response
) => {
  const { email, inviterName, meetingId, meetingTitle, meetingDate, meetingTime, frontendUrl } = req.body;

  if (!email || !meetingId) {
    res.status(400).json({ error: "email and meetingId are required" });
    return;
  }

  const supabase = getSupabase();
  const baseUrl = frontendUrl || process.env.FRONTEND_URL || "http://localhost:3000";

  // Look up existing invite token or create a new one
  let inviteToken: string | null = null;
  const { data: existing } = await supabase
    .from("meeting_invites")
    .select("invite_token")
    .eq("meeting_id", meetingId)
    .eq("email", email)
    .maybeSingle();

  if (existing) {
    inviteToken = (existing as { invite_token: string }).invite_token;
  } else {
    const { data: newInvite, error } = await supabase
      .from("meeting_invites")
      .insert({ meeting_id: meetingId, email, status: "pending" })
      .select("invite_token")
      .single();
    if (error || !newInvite) {
      res.status(500).json({ error: "Failed to create invite" });
      return;
    }
    inviteToken = (newInvite as { invite_token: string }).invite_token;
  }

  const meetingLink = `${baseUrl}/meetings/${meetingId}`;
  const signupLink = `${baseUrl}/sign-up?invite_token=${inviteToken}`;

  try {
    await sendInviteEmail(email, undefined, inviterName, meetingTitle, meetingDate, meetingTime, false, meetingLink, signupLink);
    res.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: 'Failed to resend invite' });
  }
});

// ─── POST /api/meetings/accept-invite ────────────────────────────────────────

interface AcceptInviteBody {
  token: string;
}

meetingsRouter.post("/accept-invite", async (
  req: Request<Record<string, string>, object, AcceptInviteBody>,
  res: Response
) => {
  const { token } = req.body;

  if (!token) {
    res.status(400).json({ error: "token is required" });
    return;
  }

  const auth = await verifyClerkJwt(req);
  if (!auth) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const clerkUser = await getClerkUser(auth.userId);
  const primaryEmailAddressId = clerkUser?.primaryEmailAddressId;
  const email =
    clerkUser?.emailAddresses?.find((addr) => addr.id === primaryEmailAddressId)?.emailAddress?.trim().toLowerCase() ??
    clerkUser?.emailAddresses?.[0]?.emailAddress?.trim().toLowerCase() ??
    '';

  if (!email) {
    res.status(403).json({ error: 'Unable to verify email address' });
    return;
  }

  const supabase = getSupabase();

  const { data: invite, error: fetchError } = await supabase
    .from("meeting_invites")
    .select("id, meeting_id, email")
    .eq("invite_token", token)
    .maybeSingle();

  if (fetchError || !invite) {
    res.status(404).json({ error: "Invite not found or already used" });
    return;
  }

  const inv = invite as { id: string; meeting_id: string; email: string };
  if (inv.email.trim().toLowerCase() !== email) {
    res.status(403).json({ error: 'This invite was sent to a different email address.' });
    return;
  }

  const { error: updateError } = await supabase
    .from("meeting_invites")
    .update({
      status: "accepted",
      is_queu_user: true,
      user_id: auth.userId,
    })
    .eq("invite_token", token);

  if (updateError) {
    console.error("[meetings/accept-invite] Update error:", updateError);
    res.status(500).json({ error: 'Failed to accept invite' });
    return;
  }

  // Fetch meeting title for the response
  const { data: meeting } = await supabase
    .from("meetings")
    .select("id, title")
    .eq("id", (invite as { meeting_id: string }).meeting_id)
    .maybeSingle();

  res.json({
    meetingId: inv.meeting_id,
    meetingTitle: (meeting as { title?: string } | null)?.title ?? null,
  });
});

// ─── POST /api/meetings/update ───────────────────────────────────────────────

interface UpdateMeetingBody {
  meetingId: string;
  clerkToken: string;
  title?: string;
  date?: string;
  time?: string;
  durationMinutes?: number;
  description?: string;
  workspaceId?: string;
  projectId?: string | null;
  recurrence?: string;
  recurrenceEndDate?: string;
  timeZone?: string;
}

meetingsRouter.post('/update', async (
  req: Request<Record<string, string>, object, UpdateMeetingBody>,
  res: Response
) => {
  const { meetingId, clerkToken, title, date, time, durationMinutes, description, workspaceId, projectId, recurrence, recurrenceEndDate, timeZone } = req.body;
  if (!meetingId) {
    res.status(400).json({ error: 'meetingId is required' }); return;
  }
  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Invalid or expired token' }); return; }
  const userId = auth.userId;

  const supabase = getSupabase();
  const { data: meetingRow } = await supabase
    .from('meetings')
    .select('workspace_id')
    .eq('id', meetingId)
    .eq('user_id', userId)
    .maybeSingle();

  if (!meetingRow) {
    res.status(404).json({ error: 'Meeting not found' });
    return;
  }

  const targetWorkspaceId = workspaceId ?? (meetingRow as { workspace_id?: string | null }).workspace_id ?? '';
  if (targetWorkspaceId && !(await assertWorkspaceMember(supabase, userId, targetWorkspaceId))) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  const tz = timeZone || 'UTC';

  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (title !== undefined) dbPatch.title = title.trim();
  if (description !== undefined) dbPatch.description = description;
  if (workspaceId !== undefined) dbPatch.workspace_id = workspaceId;
  // projectId === null is meaningful ("clear the project"); only undefined skips.
  if (projectId !== undefined) dbPatch.project_id = projectId;
  if (recurrence !== undefined) dbPatch.recurrence = recurrence !== 'none' ? recurrence : null;
  if (recurrenceEndDate !== undefined) dbPatch.recurrence_end_date = recurrenceEndDate || null;
  if (durationMinutes !== undefined) dbPatch.duration_minutes = durationMinutes;

  let rawStart: string | undefined;
  if (date && time) {
    const localDt = new Date(`${date}T${time}:00`);
    const tzOffsetMs = (() => {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
        }).formatToParts(localDt);
        const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
        const tzDate = new Date(Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')));
        return localDt.getTime() - tzDate.getTime();
      } catch { return 0; }
    })();
    rawStart = new Date(localDt.getTime() - tzOffsetMs).toISOString();
    dbPatch.raw_start = rawStart;
    dbPatch.date_label = new Date(rawStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: tz });
    dbPatch.time_label = new Date(rawStart).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
    dbPatch.is_past = new Date(rawStart) < new Date();
  }

  const { error: dbError } = await supabase.from('meetings').update(dbPatch).eq('id', meetingId).eq('user_id', userId);
  if (dbError) { res.status(500).json({ error: dbError.message }); return; }
  // stable error message already handled above if needed

  // Try patching Google Calendar event
  // (renamed from `meetingRow` to `gcalRow` to avoid colliding with the
  //  workspace-membership-check lookup earlier in this handler — the duplicate
  //  caused a tsx Transform error on boot and 502'd the entire server.)
  const { data: gcalRow } = await supabase.from('meetings').select('google_event_id, title').eq('id', meetingId).eq('user_id', userId).single();
  const googleEventId = (gcalRow as { google_event_id?: string } | null)?.google_event_id;
  const finalTitle = title?.trim() || ((gcalRow as { title?: string } | null)?.title ?? '');

  let calendarError: string | undefined;
  if (googleEventId && rawStart) {
    try {
      const googleToken = await getGoogleAccessToken(userId);
      if (googleToken) {
        const endDate = new Date(new Date(rawStart).getTime() + (durationMinutes ?? 60) * 60 * 1000);
        const rrule = recurrence && recurrence !== 'none' ? buildRRule(recurrence, recurrenceEndDate) : undefined;
        const eventPatch: Record<string, unknown> = {
          summary: finalTitle,
          ...(description !== undefined ? { description } : {}),
          start: { dateTime: rawStart, timeZone: tz },
          end: { dateTime: endDate.toISOString(), timeZone: tz },
          ...(rrule ? { recurrence: [rrule] } : {}),
        };
        const gcalRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${googleEventId}?sendUpdates=all`,
          {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${googleToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(eventPatch),
          }
        );
        if (!gcalRes.ok) {
          const err = await gcalRes.json() as { error?: { message?: string } };
          calendarError = err.error?.message ?? 'Google Calendar update failed';
        }
      }
    } catch (err) {
      calendarError = err instanceof Error ? err.message : String(err);
      console.error('[meetings/update] Google Calendar patch failed:', calendarError);
    }
  }

  res.json({ ok: true, ...(calendarError ? { calendarError } : {}) });
});

// ─── POST /api/meetings/pre-populate ─────────────────────────────────────────

interface PrePopulateBody {
  meetingId: string;
  questions: string[];
  clerkToken: string;
}

meetingsRouter.post("/pre-populate", async (
  req: Request<Record<string, string>, object, PrePopulateBody>,
  res: Response
) => {
  const { meetingId, questions, clerkToken } = req.body;

  if (!meetingId || !questions?.length) {
    res.status(400).json({ error: "meetingId and questions are required" });
    return;
  }

  const auth = await verifyClerkJwt(req);
  if (!auth) { res.status(401).json({ error: 'Invalid or expired token' }); return; }
  const userId = auth.userId;

  const supabase = getSupabase();

  // Verify the meeting belongs to this user before inserting activity
  const { data: meeting } = await supabase
    .from('meetings')
    .select('id')
    .eq('id', meetingId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!meeting) { res.status(403).json({ error: 'Meeting not found or access denied' }); return; }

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

// ─── POST /api/meetings/send-debrief ──────────────────────────────────────────
// Sends a formatted debrief summary to all meeting attendees via Resend.

interface SendDebriefBody {
  meetingTitle: string;
  meetingDate: string;
  broadSummary: string;
  topics: Array<{ title: string; outcome?: string }>;
  actionItems: Array<{ text: string }>;
  openLoops: Array<{ text: string; status: string }>;
  attendeeEmails: string[];
  senderName: string;
}

meetingsRouter.post('/send-debrief', async (req: Request<Record<string, string>, object, SendDebriefBody>, res: Response) => {
  const { meetingTitle, meetingDate, broadSummary, topics, actionItems, openLoops, attendeeEmails, senderName } = req.body;
  const apiKey = getResendApiKey();
  if (!apiKey) { res.status(503).json({ error: 'Email service not configured. Add RESEND_API_KEY.' }); return; }
  if (!attendeeEmails?.length) { res.status(400).json({ error: 'attendeeEmails required' }); return; }

  const topicsHtml = topics.length > 0
    ? `<h3 style="margin:16px 0 8px;font-size:14px;color:#374151;">Key Topics</h3><ul style="margin:0;padding-left:20px;">${topics.map(t => `<li style="margin-bottom:4px;"><strong>${t.title}</strong>${t.outcome ? `: ${t.outcome}` : ''}</li>`).join('')}</ul>`
    : '';

  const actionsHtml = actionItems.length > 0
    ? `<h3 style="margin:16px 0 8px;font-size:14px;color:#374151;">Action Items</h3><ul style="margin:0;padding-left:20px;">${actionItems.map(a => `<li style="margin-bottom:4px;">${a.text}</li>`).join('')}</ul>`
    : '';

  const openHtml = openLoops.filter(l => l.status === 'open').length > 0
    ? `<h3 style="margin:16px 0 8px;font-size:14px;color:#374151;">Open Loops</h3><ul style="margin:0;padding-left:20px;">${openLoops.filter(l => l.status === 'open').map(l => `<li style="margin-bottom:4px;">${l.text}</li>`).join('')}</ul>`
    : '';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111827;">
      <div style="background:#f3f4f6;border-radius:8px;padding:16px 20px;margin-bottom:20px;">
        <h2 style="margin:0 0 4px;font-size:18px;">📋 ${meetingTitle}</h2>
        <p style="margin:0;font-size:13px;color:#6b7280;">${meetingDate} · Shared by ${senderName} via Queu</p>
      </div>
      ${broadSummary ? `<p style="margin:0 0 16px;line-height:1.6;">${broadSummary}</p>` : ''}
      ${topicsHtml}${actionsHtml}${openHtml}
      <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb;" />
      <p style="font-size:11px;color:#9ca3af;margin:0;">Sent via <a href="https://queu.app" style="color:#6366f1;">Queu</a> — meeting prep &amp; debrief</p>
    </div>`;

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Queu <noreply@queu.app>',
        to: attendeeEmails,
        subject: `Meeting Summary: ${meetingTitle} — ${meetingDate}`,
        html,
      }),
    });
    if (!emailRes.ok) {
      const err = await emailRes.json() as { message?: string };
      throw new Error(err.message ?? 'Resend API error');
    }
    res.json({ ok: true, sent: attendeeEmails.length });
  } catch (err) {
    console.error('[meetings/send-debrief]', err);
    res.status(500).json({ error: String(err) });
  }
});

// ─── POST /api/meetings/send-digest ───────────────────────────────────────────
// Sends a weekly digest email for a user.

interface SendDigestBody {
  toEmail: string;
  userName: string;
  completedTasks: string[];
  openTasks: string[];
  overdueTasks: string[];
  meetingsThisWeek: string[];
  upcomingMeetings: string[];
}

meetingsRouter.post('/send-digest', async (req: Request<Record<string, string>, object, SendDigestBody>, res: Response) => {
  const { toEmail, userName, completedTasks, openTasks, overdueTasks, meetingsThisWeek, upcomingMeetings } = req.body;
  const apiKey = getResendApiKey();
  if (!apiKey) { res.status(503).json({ error: 'Email service not configured. Add RESEND_API_KEY.' }); return; }
  if (!toEmail) { res.status(400).json({ error: 'toEmail required' }); return; }

  const first = userName.split(' ')[0];
  const now = new Date();
  const weekLabel = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const section = (title: string, items: string[], color = '#374151') =>
    items.length === 0 ? '' : `<h3 style="margin:16px 0 8px;font-size:14px;color:${color};">${title}</h3><ul style="margin:0;padding-left:20px;">${items.map(i => `<li style="margin-bottom:4px;">${i}</li>`).join('')}</ul>`;

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#111827;">
      <div style="background:linear-gradient(135deg,#6366f1,#8b5cf6);border-radius:12px;padding:20px 24px;margin-bottom:24px;">
        <h1 style="margin:0 0 4px;font-size:22px;color:white;">Your Weekly Digest</h1>
        <p style="margin:0;font-size:13px;color:rgba(255,255,255,0.8);">Hey ${first} · ${weekLabel}</p>
      </div>
      ${section('✅ Completed This Week', completedTasks, '#059669')}
      ${section('📅 Meetings This Week', meetingsThisWeek)}
      ${section('⏳ Open Tasks', openTasks)}
      ${section('🔴 Overdue', overdueTasks, '#dc2626')}
      ${section('📆 Coming Up', upcomingMeetings, '#6366f1')}
      <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb;" />
      <p style="font-size:11px;color:#9ca3af;margin:0;">
        You're receiving this because you scheduled a digest in <a href="https://queu.app" style="color:#6366f1;">Queu</a>.
        <a href="https://queu.app" style="color:#9ca3af;margin-left:8px;">Manage preferences</a>
      </p>
    </div>`;

  try {
    const emailRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Queu <digest@queu.app>',
        to: [toEmail],
        subject: `Your Queu Weekly Digest — ${weekLabel}`,
        html,
      }),
    });
    if (!emailRes.ok) {
      const err = await emailRes.json() as { message?: string };
      throw new Error(err.message ?? 'Resend API error');
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[meetings/send-digest]', err);
    res.status(500).json({ error: String(err) });
  }
});
