import 'dotenv/config';
import pg from 'pg';

// We need direct DB access for pg_policies
// Try DATABASE_URL or build from supabase URL
const url = process.env.DATABASE_URL;
if (!url) {
  console.log('No DATABASE_URL set. Checking via PostgREST exposed SQL is not possible.');
  console.log('Trying supabase-js with rpc fallback...');
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
  // No exec_sql RPC by default. Instead, do a "should-fail" probe with anon to confirm RLS behavior
  // Actually let's just probe what auth.jwt() returns for a clerk JWT-less request
  console.log('\nFallback: query tasks count with anon (clerk-less) — should reflect RLS:');
  const r = await sb.from('tasks').select('id', { count: 'exact', head: true });
  console.log('admin head count:', r);
}
