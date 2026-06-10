-- Pass S2.5 — Lock down AI billing-relevant columns away from client RLS.
-- Quinn Q-20260610-001 root-cause fix: move ai_enabled off workspaces to a
-- service-role-only table so the authenticated Supabase client cannot
-- self-elevate to Pro.

-- 1. Create service-role-only AI state table.
-- workspaces.id is uuid in this schema; match it on the FK.
create table if not exists public.workspace_ai_state (
  workspace_id              uuid primary key references public.workspaces(id) on delete cascade,
  ai_enabled                boolean not null default false,
  ai_messages_this_period   int not null default 0,
  ai_period_started_at      timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

-- 2. Backfill from workspaces.ai_enabled.
insert into public.workspace_ai_state (workspace_id, ai_enabled, ai_messages_this_period, ai_period_started_at)
select id, coalesce(ai_enabled, false), coalesce(ai_messages_this_period, 0), coalesce(ai_period_started_at, now())
from public.workspaces
on conflict (workspace_id) do nothing;

-- 3. Lock the table. RLS denies all client access; only service role reads/writes.
alter table public.workspace_ai_state enable row level security;
-- No policies = no access. Service role bypasses RLS.

-- 4. Drop the old columns from workspaces. The server router now reads/writes
-- workspace_ai_state instead. Client code that referenced these columns has
-- been updated in the same PR.
alter table public.workspaces drop column if exists ai_enabled;
alter table public.workspaces drop column if exists ai_messages_this_period;
alter table public.workspaces drop column if exists ai_period_started_at;

-- 5. Atomic increment RPC (Quinn Q-20260610-009).
create or replace function public.increment_ai_messages(p_workspace_id uuid)
returns int
language sql
security definer
set search_path = public
as $$
  update public.workspace_ai_state
     set ai_messages_this_period = ai_messages_this_period + 1,
         updated_at = now()
   where workspace_id = p_workspace_id
   returning ai_messages_this_period;
$$;

revoke execute on function public.increment_ai_messages(uuid) from public, anon, authenticated;
-- service_role can still execute via the postgres role.

-- 6. AI-enabled flip helper for service role. Called from Stripe webhook on
-- entitlement changes.
create or replace function public.set_workspace_ai_enabled(p_workspace_id uuid, p_enabled boolean)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.workspace_ai_state (workspace_id, ai_enabled)
  values (p_workspace_id, p_enabled)
  on conflict (workspace_id) do update
    set ai_enabled = p_enabled,
        updated_at = now();
$$;

revoke execute on function public.set_workspace_ai_enabled(uuid, boolean) from public, anon, authenticated;
