import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('[Queu] Missing Supabase env vars — database features disabled. Check .env.local');
}

// ─── Token store ──────────────────────────────────────────────────────────────
// Clerk session token — refreshed on a 50 s interval by AuthenticatedApp.
// The accessToken callback is invoked before every Supabase request so that
// auth.uid() in RLS policies resolves to the Clerk user ID.

let _clerkToken: string | null = null;

export function setSupabaseToken(token: string | null) {
  _clerkToken = token;
}

// ─── Supabase client ──────────────────────────────────────────────────────────
// accessToken (supabase-js ≥ 2.47) is the correct channel for third-party JWTs.
// It is called per-request inside fetchWithAuth; returning null falls back to
// the anon key (which means auth.uid() = null and RLS will block writes).

export const supabase = createClient(
  supabaseUrl ?? 'https://placeholder.supabase.co',
  supabaseAnonKey ?? 'placeholder',
  {
    accessToken: async () => _clerkToken,
  }
);
