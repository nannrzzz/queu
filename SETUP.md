# Queu Setup Guide

## 1. Environment Variables

Copy `.env.local.example` to `.env.local` and fill in:

```
VITE_CLERK_PUBLISHABLE_KEY=pk_test_...
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
OPENAI_API_KEY=sk-...
```

## 2. Supabase Schema

Run `supabase/migrations/001_initial_schema.sql` in the Supabase SQL editor.

## 3. Google Calendar Integration

To enable real calendar sync:

### A. Enable Google OAuth in Clerk
1. Go to [dashboard.clerk.com](https://dashboard.clerk.com) → your app
2. **User & Authentication → Social Connections → Google**
3. Enable Google, add scope: `https://www.googleapis.com/auth/calendar.readonly`

### B. Create a Clerk JWT Template for Google
1. In Clerk dashboard → **JWT Templates → New template**
2. Name it exactly: `google-calendar`
3. In the template body, add:
```json
{
  "google_oauth_token": "{{user.google_oauth_access_token}}"
}
```
4. Save

> Note: Without this setup, the app runs with seeded mock meetings.
> The calendar sync button will show an error which is expected.

## 4. Running the App

```bash
# Start both Vite + Express
npm run dev:all
```

- Frontend: http://localhost:3000
- API server: http://localhost:3001
- Health check: http://localhost:3001/api/health
