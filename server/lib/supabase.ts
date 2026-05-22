import { createClient } from '@supabase/supabase-js';
import type { Database } from '../../src/lib/database';

let client: ReturnType<typeof createClient<Database>> | null = null;

function getSupabaseClient() {
  if (!client) {
    const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

    if (!supabaseUrl || !supabaseServiceKey) {
      console.warn('[Queu] Missing Supabase server env vars — server database features may fail.');
    }

    client = createClient<Database>(
      supabaseUrl || 'https://placeholder.supabase.co',
      supabaseServiceKey || 'placeholder'
    );
  }

  return client;
}

export const supabaseAdmin = new Proxy({} as ReturnType<typeof createClient<Database>>, {
  get(_target, prop, receiver) {
    const value = Reflect.get(getSupabaseClient(), prop, receiver);
    return typeof value === 'function' ? value.bind(getSupabaseClient()) : value;
  },
});
