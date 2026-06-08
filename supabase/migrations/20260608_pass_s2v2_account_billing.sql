-- ─── account_billing table ──────────────────────────────────────────────────
create table if not exists public.account_billing (
  user_id                 text primary key,
  tier                    text not null default 'free' check (tier in ('free','pro','professional')),
  plan_status             text not null default 'active' check (plan_status in ('active','past_due','canceled','trialing','incomplete','incomplete_expired','unpaid')),
  workspace_quota         int not null default 1,
  ai_workspace_quota      int not null default 0,
  stripe_customer_id      text,
  stripe_subscription_id  text,
  plan_renewed_at         timestamptz,
  plan_renews_at          timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists account_billing_subscription_idx on public.account_billing(stripe_subscription_id);
create index if not exists account_billing_customer_idx     on public.account_billing(stripe_customer_id);

alter table public.account_billing enable row level security;

-- Users can read their own billing row. No writes from clients (server uses service role).
drop policy if exists "account_billing: self read" on public.account_billing;
create policy "account_billing: self read"
  on public.account_billing
  for select
  using (user_id = auth.jwt() ->> 'sub');

-- ─── workspaces: AI enabled + counter ───────────────────────────────────────
alter table public.workspaces add column if not exists ai_enabled                 boolean not null default false;
alter table public.workspaces add column if not exists ai_messages_this_period    int     not null default 0;
alter table public.workspaces add column if not exists ai_period_started_at       timestamptz not null default now();

create index if not exists workspaces_ai_enabled_idx on public.workspaces(ai_enabled);

-- Backfill: existing Pro workspaces (from S1 schema) → owner gets a Pro account_billing row + ai_enabled=true.
-- Pass S1 wrote plan='pro' to workspaces.plan when checkout completed. Migrate that to account_billing.
insert into public.account_billing (user_id, tier, plan_status, workspace_quota, ai_workspace_quota, stripe_customer_id, stripe_subscription_id, plan_renewed_at, plan_renews_at, created_at, updated_at)
select
  w.owner_id,
  'pro' as tier,
  coalesce(w.plan_status, 'active') as plan_status,
  5  as workspace_quota,
  1  as ai_workspace_quota,
  w.stripe_customer_id,
  w.stripe_subscription_id,
  w.plan_renewed_at,
  w.plan_renews_at,
  now(),
  now()
from public.workspaces w
where w.plan = 'pro'
  and w.owner_id is not null
on conflict (user_id) do nothing;

update public.workspaces
   set ai_enabled = true
 where plan = 'pro';
