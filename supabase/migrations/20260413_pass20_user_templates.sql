-- Pass 20: User custom meeting templates
-- Users can create their own templates for quickly booking recurring meetings

create table if not exists user_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  name        text not null,
  icon        text not null default '📋',
  description text not null default '',
  default_duration integer not null default 60,
  questions   jsonb not null default '[]',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Index for fast per-user lookups
create index if not exists user_templates_user_id_idx on user_templates(user_id);

-- RLS
alter table user_templates enable row level security;

create policy "user_templates_select" on user_templates
  for select using (user_id = auth.uid()::text);

create policy "user_templates_insert" on user_templates
  for insert with check (user_id = auth.uid()::text);

create policy "user_templates_update" on user_templates
  for update using (user_id = auth.uid()::text);

create policy "user_templates_delete" on user_templates
  for delete using (user_id = auth.uid()::text);
