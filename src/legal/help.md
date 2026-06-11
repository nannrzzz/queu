# Queu Help

**Last updated:** June 11, 2026

Welcome to Queu — the AI admin for operators who run on meetings. This page covers the most common questions about setting up and using Queu. If you don't see your question here, email us at **hello@queu.app**.

---

## Getting Started

### What is Queu?

Queu is a web app that helps you prepare for, take notes during, and debrief after meetings. It connects to your Google Calendar and (optionally) Zoom to pull meeting details and recording transcripts, then uses AI to generate prep notes, action items, and follow-up summaries.

### How do I sign up?

Go to [queu.app](https://queu.app) and click **Get started**. You can sign in with email + password or with Google.

### What devices does Queu work on?

Queu is a web app that runs in any modern browser (Chrome, Safari, Firefox, Edge). It works on desktop, tablet, and mobile. Mobile users get a streamlined bottom-nav layout.

---

## Connecting Your Accounts

### How do I connect Google Calendar?

1. Sign in to Queu
2. Click the **Sync calendar** button in the header (or go to Settings → Integrations)
3. Authorize the Queu app to read your calendar
4. Your meetings will start appearing in the calendar view within a few seconds

Queu requests read + write access so it can show your meetings and let you create new ones from inside Queu.

### How do I connect Zoom?

1. Go to **Settings → Integrations**
2. Click **Connect Zoom**
3. Authorize Queu's Zoom app on the Zoom consent screen
4. You'll be redirected back to Queu and see "Zoom connected" in the integrations panel

Once connected, Queu can list your upcoming Zoom meetings and download transcripts from cloud recordings you generate.

### How do I disconnect Zoom?

Two ways:

- **Inside Queu:** Settings → Integrations → click **Disconnect** next to Zoom
- **Inside Zoom:** marketplace.zoom.us → Settings → Installed Apps → Queu → **Remove**

Either method immediately deletes the access tokens we hold for your account.

### What permissions does Queu request from Zoom?

The minimum needed to make Queu useful:
- Read your basic profile (name, email, user ID)
- List your upcoming meetings
- Read meeting details for meetings you open in Queu
- List your cloud recordings
- Download VTT transcripts of recordings you explicitly select

We never request permission to create meetings, modify or delete recordings, access other users' data, or read webinar/phone/chat data.

---

## Using Queu

### How do I generate prep notes for a meeting?

Open the meeting from your calendar view. Queu auto-suggests prep notes based on the meeting topic, any project the meeting is assigned to, and your prior notes with the same attendees. You can edit, replace, or discard the suggestion.

### How does the AI debrief work?

After a Zoom meeting ends and the cloud recording finishes processing (usually 5–15 minutes):

1. Open the meeting in Queu
2. Click **Generate debrief**
3. Queu downloads the transcript from Zoom and sends it to our AI summarizer
4. You get back action items, key decisions, follow-up tasks, and a draft email recap

The raw transcript is processed in memory and never stored on Queu's servers. Only the summary is saved to your workspace.

### Can I edit AI-generated summaries?

Yes — every AI output is fully editable. The AI is a first draft, not a final answer.

### What if my meeting wasn't recorded?

You can still take notes manually in Queu's editor and generate action items from those notes. AI debriefs without a transcript work on your typed notes instead.

### How do workspaces work?

A workspace is a shared space where you and your teammates can see shared meetings, projects, tasks, and notes. You can be in multiple workspaces (e.g., one for your company, one for a side project). Each user has their own private workspace by default.

### Can I invite teammates?

Yes — go to **Settings → Workspace → Invites** and send an email invite. They'll get a sign-up link.

---

## Privacy & Data

### Where is my data stored?

Your data lives in Supabase (managed PostgreSQL on AWS, us-east-1). All connections use TLS 1.2+. OAuth tokens are encrypted at rest.

### Does Queu store meeting transcripts?

No. Transcripts are downloaded from Zoom only when you explicitly request a debrief, held in memory for the length of one AI call, then discarded. Only the AI summary is saved.

### Does Queu send my data to third parties?

The AI summarization step sends the transcript text to OpenAI's API. Per OpenAI's API data policy, this content is not used for model training and is retained by OpenAI only briefly for abuse monitoring. We do not send Queu data to any other third party for processing.

Authentication runs through Clerk, and infrastructure runs on Vercel (frontend), Railway (backend), and Supabase (database). These providers have access to data only as necessary to host the service.

### How do I delete my account?

Email **hello@queu.app** with the subject "Delete my account." We'll confirm and delete your data within 7 days.

For full details, see our [Privacy Policy](/privacy).

---

## Billing

### Is Queu free?

Yes, Queu is currently free during beta. Pricing will be announced before any paid tier launches, and existing beta users will get advance notice.

---

## Troubleshooting

### "Zoom not connected or token expired" — what do I do?

Your refresh token expired or was revoked. Go to **Settings → Integrations**, click **Disconnect Zoom**, then **Connect Zoom** again to refresh your authorization.

### "No recording found for this meeting"

Three possible reasons:
1. The meeting wasn't recorded to the Zoom cloud (local recordings don't work)
2. The recording is still processing — wait 5–15 minutes after the meeting ends
3. The transcript hasn't generated yet — Zoom transcription can take longer than the video itself

Check your Zoom recordings list directly at zoom.us to confirm a transcript exists.

### My Google Calendar events aren't syncing

Make sure you authorized **read** access during the Google sign-in flow. If you only authorized partial access, disconnect under **Settings → Integrations** and reconnect.

### The AI summary looks wrong / hallucinated

AI summaries are best-effort and can be incorrect, especially with poor audio quality or jargon-heavy meetings. Always review the output before sending it to anyone. Report bad outputs to **hello@queu.app** with the meeting ID so we can investigate.

---

## Contact

- **General questions:** hello@queu.app
- **Bug reports:** hello@queu.app
- **Security disclosures:** security@queu.app
- **Privacy questions:** privacy@queu.app

We're a small team — replies usually within 1 business day.
