# Queu Setup Guide

## Quick start

```bash
npm install
cp .env.local.example .env.local
# fill in .env.local
npm run dev:all
```

---

## Environment variables

| Variable | Where to get it |
|----------|----------------|
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk Dashboard → API Keys |
| `CLERK_SECRET_KEY` | Clerk Dashboard → API Keys |
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_KEY` | Supabase → Project Settings → API → service_role |
| `OPENAI_API_KEY` | platform.openai.com → API Keys |
| `RESEND_API_KEY` | resend.com → API Keys (for invite emails) |
| `FRONTEND_URL` | `http://localhost:3000` locally, Vercel URL in prod |
| `ALLOWED_ORIGIN` | Same as FRONTEND_URL (CORS) |
| `ZOOM_CLIENT_ID` | Zoom Marketplace → your OAuth app |
| `ZOOM_CLIENT_SECRET` | Zoom Marketplace → your OAuth app |
| `ZOOM_REDIRECT_URI` | `http://localhost:3001/api/zoom/callback` locally |

---

## Clerk setup

### 1. JWT Templates (required)

Go to Clerk Dashboard → **JWT Templates** → create both:

**Template 1: `supabase`**
```json
{
  "sub": "{{user.id}}"
}
```
This maps your Clerk user ID into Supabase RLS policies.

**Template 2: `google-calendar`**
```json
{
  "google_oauth_token": "{{user.google_oauth_access_token}}"
}
```
This passes the Google OAuth token to the calendar API server.

### 2. Google OAuth scopes

Clerk Dashboard → **User & Authentication → Social Connections → Google** → enable and add:
- `https://www.googleapis.com/auth/calendar.readonly`
- `https://www.googleapis.com/auth/calendar.events`

---

## Supabase setup

### 1. Run migrations in order

In Supabase **SQL Editor**, run each file in order:

```
supabase/migrations/001_initial_schema.sql
supabase/migrations/002_meetings_invites.sql
supabase/migrations/003_missing_tables.sql
supabase/migrations/004_recurring_meetings.sql
supabase/migrations/005_contact_notes.sql
```

Each file is safe to re-run (uses `IF NOT EXISTS` and `DROP POLICY IF EXISTS`).

### 2. Storage bucket

Supabase → **Storage → New bucket** → name it `meeting-files`.

---

## Google Cloud setup (for Calendar)

In [Google Cloud Console](https://console.cloud.google.com):
1. APIs & Services → Library → enable **Google Calendar API**
2. APIs & Services → Credentials → your OAuth 2.0 Client
3. Add authorized redirect URIs:
   - `http://localhost:3001/api/calendar/callback` (local)
   - `https://your-railway-app.railway.app/api/calendar/callback` (prod)

---

## Zoom setup (optional)

1. Go to [marketplace.zoom.us](https://marketplace.zoom.us) → **Develop → Build App → OAuth**
2. Set redirect URL: `http://localhost:3001/api/zoom/callback`
3. Request scopes: `meeting:read`, `cloud_recording:read`
4. Copy Client ID and Client Secret to `.env.local`

---

## Running locally

```bash
npm run dev:all
```

- Frontend: http://localhost:3000
- API: http://localhost:3001
- Health: http://localhost:3001/api/health

---

## Deploying

### Frontend → Vercel
1. Import `nannrzzz/queu` from GitHub
2. Add env vars: `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
3. `vercel.json` handles build config and API rewrites automatically

### Backend → Railway
1. Import same repo
2. `railway.json` handles start command (`npm run server`)
3. Add all server-side env vars: `CLERK_SECRET_KEY`, `SUPABASE_SERVICE_KEY`, `OPENAI_API_KEY`, `RESEND_API_KEY`, `ALLOWED_ORIGIN`, `FRONTEND_URL`

### After deploying both
1. Update `vercel.json` → replace `YOUR-RAILWAY-APP.railway.app` with actual Railway URL
2. Add `ALLOWED_ORIGIN=https://your-app.vercel.app` to Railway env vars
3. Redeploy both
