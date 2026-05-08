import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_KEY;
const sb = createClient(url, serviceKey);

console.log('=== RLS policies on tasks ===');
const { data, error } = await sb.rpc('exec_sql', { sql: "select policyname, permissive, roles, cmd, qual::text from pg_policies where tablename='tasks';" }).single();
if (error) {
  // fallback: query pg_policies via REST? service key has admin access in JS, but pg_policies isn't a normal table
  console.log('rpc not available, trying raw sql via supabase admin direct:');
  const r2 = await fetch(`${url}/rest/v1/rpc/exec_sql`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql: "select policyname,cmd,qual::text from pg_policies where tablename='tasks'" }),
  });
  console.log('status:', r2.status, await r2.text());
}
console.log(data);
