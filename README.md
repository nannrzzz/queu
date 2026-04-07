# Queu

Mobile-first meeting prep and debrief app with AI. Built for people who live in back-to-back meetings and need a smarter way to prepare, capture thoughts, track tasks, and follow up.

---

## What it does

### Meetings
- **Google Calendar sync** — connects via OAuth, pulls upcoming and past meetings automatically
- **Meeting creation** — create meetings in Queu and push them to Google Calendar as real events, with attendee invites
- **Recurring meetings** — daily / weekly / biweekly / monthly with RRULE pushed to Google Calendar
- **Meeting templates** — 7 pre-built templates (1:1, Standup, Kickoff, Retro, Planning, Brainstorm, Client Review) that pre-populate prep questions
- **Pre-meeting tab** — add questions, notes, and files before a meeting; real-time activity feed; AI-generated summary
- **Debrief view** — post-meeting structured capture: topics, outcomes, open loops, action items; AI-assisted via transcript or free text
- **Meeting summary copy** — one-tap formatted recap ready to paste into Slack or email

### Tasks
- **Full task management** — title, description, priority, due date, category, project, assignee, status
- **Kanban board** — Backlog / To Do / In Progress / Done columns with inline `+` to add tasks directly to a column
- **Time horizons** — Today / This Week / This Month / This Quarter / Custom
- **Task → Meeting link** — tasks created from a debrief show their origin meeting; clickable back to the meeting

### Brain Dump ⚡
- **Voice capture** — speak freely, Whisper transcribes, GPT extracts tasks and notes (max 5 min)
- **Text capture** — type or paste, AI extracts structured items (max 4,000 chars)
- **Review page** — edit type, priority, due date, category, Kanban column before committing
- **Bulk actions** — select multiple items, mark all as tasks, commit all at once

### Projects
- **Project health indicators** — tasks completed this week, last meeting date, open blockers visible in collapsed header
- **Kanban per project** — tasks scoped to each project in list or board view
- **Meeting rules** — auto-assign meetings to projects by name pattern

### Home Feed
- **Smart filters** — Today (default), Project, All, Custom date range
- **Pre-meeting nudge** — amber banner when a meeting starts within 30 minutes
- **Weekly Digest** — recap of meetings, tasks done, open/overdue tasks, brain dump sessions

### AI
- **Project chatbot** — workspace-aware AI assistant for prep, summaries, next steps
- **About Me context** — role, company, work style injected into AI system prompt for relevant responses
- **Debrief AI** — generate structured debrief from free-form notes or transcript

### People & Workspaces
- **Workspace members** — invite by email, manage groups
- **Contact notes** — private notes on contacts (only you can see)
- **Meeting invites** — invite Queu users and non-users; non-users get a signup prompt with meeting context

### Admin
- **Feature flags** — per-user and global feature toggles
- **Feedback** — in-app bug reports and feature requests
- **Admin page** — feedback triage, user list, flag management, usage stats

---

## Stack

| Layer | Tech |
|-------|------|
| Frontend | React 18 + Vite + TypeScript |
| Styling | Tailwind CSS v4 + Radix UI primitives |
| Auth | Clerk |
| Database | Supabase (PostgreSQL + RLS) |
| AI | OpenAI API (gpt-4o-mini + Whisper) |
| Calendar | Google Calendar API (via Clerk OAuth) |
| Email | Resend |
| Backend | Node.js + Express |

---

## Prerequisites

- Node.js 18+
- [Supabase](https://supabase.com) project
- [Clerk](https://clerk.com) application
- [OpenAI](https://platform.openai.com) API key
- Google Cloud project with Calendar API enabled
- [Resend](https://resend.com) account (for invite emails)
- [Zoom](https://marketplace.zoom.us) OAuth app (optional, for transcript features)

---

## Local setup

### 1. Clone and install

```bash
git clone https://github.com/nannrzzz/queu.git
cd queu
npm install
```

### 2. Configure environment

```bash
cp .env.local.example .env.local
```

Fill in all values. See `.env.local.example` for descriptions.

Required:
```
VITE_CLERK_PUBLISHABLE_KEY=pk_...
CLERK_SECRET_KEY=sk_...
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_KEY=eyJ...        # Project Settings → API → service_role
OPENAI_API_KEY=sk-...
```

Optional (for invites):
```
RESEND_API_KEY=re_...
FRONTEND_URL=http://localhost:3000
```

Optional (for Zoom transcripts):
```
ZOOM_CLIENT_ID=...
ZOOM_CLIENT_SECRET=...
ZOOM_REDIRECT_URI=http://localhost:3001/api/zoom/callback
```

### 3. Set up Clerk

In [Clerk Dashboard](https://dashboard.clerk.com):

**JWT Templates** — create two templates:

1. Name: `supabase`
   ```json
   { "sub": "{{user.id}}" }
   ```

2. Name: `google-calendar`
   ```json
   { "google_oauth_token": "{{user.google_oauth_access_token}}" }
   ```

**Social Connections → Google** — enable and add scopes:
- `https://www.googleapis.com/auth/calendar.readonly`
- `https://www.googleapis.com/auth/calendar.events`

### 4. Set up the database

In Supabase **SQL Editor**, run the migrations in order:

```
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_meetings_invites.sql
supabase/migrations/003_missing_tables.sql
supabase/migrations/004_recurring_meetings.sql
supabase/migrations/005_contact_notes.sql
```

Then in Supabase **Storage**, create a bucket named `meeting-files`.

### 5. Run the app

```bash
npm run dev:all
```

- Frontend: http://localhost:3000
- API server: http://localhost:3001
- Health check: http://localhost:3001/api/health

---

## Project structure

```
queu/
├── src/
│   ├── components/          # All UI components
│   │   ├── ui/              # Base primitives (Button, Dialog, Input, etc.)
│   │   ├── HomeFeed.tsx     # Home screen with smart filters + nudge
│   │   ├── PreMeetingTab.tsx
│   │   ├── DebriefView.tsx
│   │   ├── BrainDumpCapture.tsx
│   │   ├── BrainDumpPage.tsx
│   │   ├── ProjectsView.tsx
│   │   ├── TaskFormDialog.tsx   # Shared full task form
│   │   ├── CreateMeetingModal.tsx
│   │   ├── MeetingTemplates.ts  # Template data
│   │   ├── WeeklyDigest.tsx
│   │   └── ...
│   ├── lib/
│   │   ├── api.ts           # Typed API client
│   │   ├── supabase.ts      # Supabase client with Clerk JWT injection
│   │   └── horizons.ts      # Due date utilities
│   ├── store/               # Zustand stores (persist to localStorage + Supabase)
│   └── App.tsx              # Root component + screen routing
├── server/
│   └── routes/
│       ├── ai.ts            # /api/ai — OpenAI proxy + system prompt builder
│       ├── brainDump.ts     # /api/brain-dump — Whisper + extract + commit
│       ├── calendar.ts      # /api/calendar — Google Calendar OAuth + events
│       ├── meetings.ts      # /api/meetings — create, invite, accept-invite
│       └── zoom.ts          # /api/zoom — OAuth + status + transcript (stub)
├── supabase/
│   └── migrations/          # Run these in order on a fresh project
├── .env.local.example
└── package.json
```

---

## Scripts

| Command | What it does |
|---------|-------------|
| `npm run dev` | Start Vite frontend only |
| `npm run server` | Start Express API server only |
| `npm run dev:all` | Start both concurrently ← use this |
| `npm run build` | Production build |

---

## Architecture notes

- **Auth:** Clerk handles all authentication. A `supabase` JWT template maps Clerk user IDs to `auth.jwt() ->> 'sub'` for RLS policies.
- **RLS:** All tables have row-level security enabled. Policies use `auth.jwt() ->> 'sub'` (not `auth.uid()`) to work with Clerk JWTs.
- **Stores:** Zustand stores persist to localStorage and sync to Supabase. Meetings and tasks load from Supabase on mount; local state is optimistically updated.
- **Workspaces:** Workspace IDs are local (generated by Zustand store). They are not synced to the Supabase `workspaces` table — workspace-scoped queries filter by the local ID string.
- **Brain Dump:** Voice path uses Whisper via the Express server. Text path also goes through the server for extraction. Both are rate-limited by input size.

---

## Deployment

See `vercel.json` (frontend → Vercel) and `railway.json` (backend → Railway).

Production env vars to add:
- `ALLOWED_ORIGIN` → your Vercel URL
- `FRONTEND_URL` → your Vercel URL
- Update Zoom redirect URI to Railway URL
