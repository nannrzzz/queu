-- Add plan columns to workspaces
alter table public.workspaces add column if not exists plan text not null default 'free' check (plan in ('free','pro'));
alter table public.workspaces add column if not exists plan_status text not null default 'active' check (plan_status in ('active','past_due','canceled','trialing','incomplete','incomplete_expired','unpaid'));
alter table public.workspaces add column if not exists stripe_customer_id text;
alter table public.workspaces add column if not exists stripe_subscription_id text;
alter table public.workspaces add column if not exists plan_renewed_at timestamptz;
alter table public.workspaces add column if not exists plan_renews_at timestamptz;
create index if not exists workspaces_stripe_customer_id_idx on public.workspaces(stripe_customer_id);
create index if not exists workspaces_stripe_subscription_id_idx on public.workspaces(stripe_subscription_id);

-- Idempotency table for webhook events
create table if not exists public.stripe_events (
  id              text primary key,
  type            text not null,
  workspace_id    uuid references public.workspaces(id) on delete set null,
  customer_id     text,
  subscription_id text,
  payload         jsonb not null,
  received_at     timestamptz not null default now(),
  processed_at    timestamptz
);
create index if not exists stripe_events_workspace_idx on public.stripe_events(workspace_id);
create index if not exists stripe_events_type_idx on public.stripe_events(type);

-- RLS — service role only (writes), no public read for now
alter table public.stripe_events enable row level security;
-- No policy = no access for anon/authenticated. Server uses service key.
