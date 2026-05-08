import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_KEY;

const sbAnon = createClient(url, anonKey);
const sbAdmin = createClient(url, serviceKey);

const JARED = 'user_3C5INNVjByhoPpuBYPqUnrbssxt';

console.log('=== Replicating useTaskStore.loadFromSupabase query (admin key, no RLS) ===');
const r1 = await sbAdmin
  .from('tasks')
  .select('id, title, project_id, user_id, assignee_user_id')
  .or(`user_id.eq.${JARED},assignee_user_id.eq.${JARED}`)
  .order('created_at', { ascending: false });
console.log(`Total tasks loaded: ${r1.data?.length ?? 0}`);
if (r1.error) console.log('error:', r1.error);

const beta = (r1.data ?? []).filter(t => t.project_id === 'ca286cc5-45b6-4622-a090-e23ce4d4504a');
console.log(`\nTasks linked to Beta Launch: ${beta.length}`);
console.log(JSON.stringify(beta.map(t => ({title: t.title, project_id: t.project_id})), null, 2));

console.log('\n=== Same query with anon key (subject to RLS) ===');
const r2 = await sbAnon
  .from('tasks')
  .select('id, title, project_id, user_id, assignee_user_id')
  .or(`user_id.eq.${JARED},assignee_user_id.eq.${JARED}`)
  .order('created_at', { ascending: false });
console.log(`Total tasks loaded (anon): ${r2.data?.length ?? 0}`);
if (r2.error) console.log('error:', r2.error);
