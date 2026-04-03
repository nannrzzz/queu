# Queu

Mobile-first meeting prep and debrief app with AI. Built for people who live in back-to-back meetings and need a smarter way to prepare, track tasks, and follow up.

---

## What it does

- **Calendar sync** — connects to Google Calendar, pulls upcoming and past meetings
- **Meeting prep** — add questions, notes, and files before a meeting; react to teammates' contributions
- **AI summary** — one-click summary of all pre-meeting activity
- **Projects** — organize meetings into projects; auto-assign via Meeting Rules
- **Tasks** — create, assign, and track tasks with Kanban board and time horizons (This Week / This Month / This Quarter)
- **Notes & Quick Copy** — workspace-scoped notes and one-click clipboard templates for Slack messages, canned emails, and scripts
- **AI Assistant** — workspace-aware chatbot for prep, summaries, and next steps
- **Teams** — invite members, manage groups

---

## Stack

| Layer | Tech |
|-------|------|
| Frontend | React + Vite + TypeScript |
| Styling | Tailwind CSS v4 + shadcn/ui |
| Auth | Clerk |
| Database | Supabase (PostgreSQL) |
| AI | OpenAI API (gpt-4o-mini) |
| Calendar | Google Calendar API |
| Backend | Node.js + Express (minimal API proxy) |

---

## Prerequisites

- Node.js 18+
- A [Supabase](https://supabase.com) project
- A [Clerk](https://clerk.com) application
- An [OpenAI](https://platform.openai.com) API key
- A Google Cloud project with Calendar API enabled and OAuth 2.0 credentials

---

## Local setup

### 1. Clone and install

```bash
git clone <repo-url>
cd queu
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Fill in all values in `.env.local` — see `.env.example` for descriptions of each key.

### 3. Set up the database

In your Supabase project, go to **SQL Editor → New query**, paste the contents of:

```
supabase/migrations/00_schema.sql
```

Run it. This creates all tables, indexes, and RLS policies.

Then go to **Storage → New bucket**, create a bucket named `meeting-files`.

### 4. Set up Google OAuth redirect URI

In [Google Cloud Console](https://console.cloud.google.com):
- APIs & Services → Credentials → your OAuth 2.0 Client
- Add `http://localhost:3001/api/calendar/callback` as an Authorized Redirect URI

### 5. Run the app

```bash
npm run dev:all
```

This starts both the Express API server (port 3001) and the Vite dev server (port 3000) concurrently.

Open [http://localhost:3000](http://localhost:3000).

---

## Project structure

```
queu/
├── src/
│   ├── components/      # All UI components
│   ├── hooks/           # useCalendarSync and other hooks
│   ├── lib/             # Supabase client, API helpers, horizon utilities
│   ├── store/           # Zustand stores (meetings, tasks, workspace, user)
│   └── App.tsx          # Root component + screen routing
├── server/
│   ├── routes/
│   │   ├── ai.ts        # /api/ai — OpenAI proxy
│   │   └── calendar.ts  # /api/calendar — Google Calendar OAuth + events
│   └── index.ts         # Express server entry
├── supabase/
│   └── migrations/
│       └── 00_schema.sql  # Full database schema — run this first
├── .env.example           # Environment variable template
└── package.json
```

---

## Scripts

| Command | What it does |
|---------|-------------|
| `npm run dev` | Start Vite frontend only |
| `npm run server` | Start Express API server only |
| `npm run dev:all` | Start both concurrently (use this) |
| `npm run build` | Production build |

---

## Notes for contributors

- RLS policies are currently permissive (`using (true)`) for development speed. Before any real user data, tighten to `user_id = auth.uid()::text`.
- The `supabase/migrations/` folder has individual pass migration files for reference. Use `00_schema.sql` for fresh installs.
- Meeting IDs are Google Calendar string IDs, not UUIDs — this is intentional.
