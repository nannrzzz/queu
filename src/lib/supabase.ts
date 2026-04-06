import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('[Queu] Missing Supabase env vars — database features disabled. Check .env.local');
}

// ─── Token store ──────────────────────────────────────────────────────────────
// Clerk's session token is stored here and refreshed by initSupabaseAuth().
// The accessToken callback is called before every Supabase request,
// so auth.uid() in RLS policies resolves to the Clerk user ID.

let _clerkToken: string | null = null;

export function setSupabaseToken(token: string | null) {
  _clerkToken = token;
}

// ─── Supabase client ──────────────────────────────────────────────────────────

export const supabase = createClient(
  supabaseUrl ?? 'https://placeholder.supabase.co',
  supabaseAnonKey ?? 'placeholder',
  {
    global: {
      // Inject Clerk JWT into every request so auth.uid() works in RLS
      fetch: async (url, options = {}) => {
        const headers = new Headers((options.headers as HeadersInit | undefined) ?? {});
        if (_clerkToken) {
          headers.set('Authorization', `Bearer ${_clerkToken}`);
        }
        return fetch(url, { ...options, headers });
      },
    },
    auth: {
      // We manage auth externally via Clerk — disable Supabase's own auth session
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }
);
