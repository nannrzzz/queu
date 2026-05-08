// Quick read-only diagnostic. No writes.
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key) {
  console.error('Missing env'); process.exit(1);
}
const sb = createClient(url, key);

const JARED = 'user_3C5INNVjByhoPpuBYPqUnrbssxt';
const BETA_LAUNCH_PROJECT_ID = 'ca286cc5-45b6-4622-a090-e23ce4d4504a';

const titles = [
  'Implement Stripe and plan gating',
  'Integrate Outlook calendar',
  'Slack Integration',
  'Monitor AI context cost',
  'Resend recurring meeting invite',
  'Pre-launch security audit: lock down userId-trust routes',
  'Zoom Transcript to Debrief',
];

console.log('=== Tasks currently linked to Beta Launch ===');
const linked = await sb
  .from('tasks')
  .select('id, title, status, user_id, project_id, workspace_id, updated_at')
  .eq('project_id', BETA_LAUNCH_PROJECT_ID)
  .order('updated_at', { ascending: false });
console.log(JSON.stringify(linked.data, null, 2));
console.log('error:', linked.error);

console.log('\n=== Tasks matching the 7 titles (any project) ===');
for (const t of titles) {
  const r = await sb
    .from('tasks')
    .select('id, title, status, user_id, project_id, workspace_id, updated_at')
    .ilike('title', t)
    .order('updated_at', { ascending: false });
  console.log(`\n-- ${t} --`);
  console.log(JSON.stringify(r.data, null, 2));
  if (r.error) console.log('error:', r.error);
}

console.log('\n=== Last 20 mcp_audit_log rows for Jared ===');
const audit = await sb
  .from('mcp_audit_log')
  .select('id, tool_name, result_status, error_message, args, created_at')
  .eq('user_id', JARED)
  .order('created_at', { ascending: false })
  .limit(20);
console.log(JSON.stringify(audit.data, null, 2));
