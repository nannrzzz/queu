import { createClient } from '@supabase/supabase-js';
import type { Database } from './database';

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
// We use a custom fetch that injects the Clerk JWT into Authorization on every
// request. This is the canonical Supabase third-party-auth pattern and works
// reliably across supabase-js versions. The previously-used `accessToken`
// option proved unreliable in our build — silently falling back to the anon
// key, which made RLS reject reads (auth.jwt() ->> 'sub' resolved to null).
//
// If _clerkToken is null we leave the Authorization header alone so supabase-js
// uses the anon key as usual.
const customFetch: typeof fetch = (input, init = {}) => {
  if (_clerkToken) {
    const headers = new Headers(init.headers as HeadersInit | undefined);
    headers.set('Authorization', `Bearer ${_clerkToken}`);
    return fetch(input as RequestInfo, { ...init, headers });
  }
  return fetch(input as RequestInfo, init);
};

export const supabase = createClient<Database>(
  supabaseUrl ?? 'https://placeholder.supabase.co',
  supabaseAnonKey ?? 'placeholder',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { fetch: customFetch },
  }
);
