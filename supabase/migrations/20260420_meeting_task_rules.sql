-- meeting_task_rules: one rule per meeting title pattern
create table if not exists meeting_task_rules (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  name_pattern  text not null,          -- substring match against meeting title (case-insensitive)
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

-- meeting_task_templates: individual tasks spawned by a rule
create table if not exists meeting_task_templates (
  id              uuid primary key default gen_random_uuid(),
  rule_id         uuid not null references meeting_task_rules(id) on delete cascade,
  title           text not null,
  description     text,
  priority        text not null default 'medium' check (priority in ('low','medium','high')),
  status_key      text not null default 'not-started',
  -- assignee: workspace_member id (nullable = unassigned)
  assignee_member_id uuid,
  -- category: categories.id (nullable)
  category_id     uuid,
  -- due offset: number of days relative to meeting date (negative = before)
  due_offset_days integer,             -- e.g. -1 = 1 day before, 0 = day of, 2 = 2 days after
  due_time        text,                -- HH:MM 24h, optional
  position        integer not null default 0,
  created_at      timestamptz not null default now()
);

-- RLS
alter table meeting_task_rules enable row level security;
alter table meeting_task_templates enable row level security;

create policy "users manage own task rules"
  on meeting_task_rules for all
  using (auth.uid()::text = user_id)
  with check (auth.uid()::text = user_id);

create policy "users manage own task templates"
  on meeting_task_templates for all
  using (
    rule_id in (
      select id from meeting_task_rules where auth.uid()::text = user_id
    )
  )
  with check (
    rule_id in (
      select id from meeting_task_rules where auth.uid()::text = user_id
    )
  );

-- indexes
create index if not exists idx_meeting_task_rules_user_ws on meeting_task_rules(user_id, workspace_id);
create index if not exists idx_meeting_task_templates_rule on meeting_task_templates(rule_id, position);
