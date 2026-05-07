-- Pass 47: AI suggestion audit trail + brain dump reconciliation tracking

-- Track when a user accepted or rejected each AI-suggested brain dump item.
-- Used to measure AI extraction quality and tune prompts later.
alter table brain_dump_items
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_action text check (review_action in ('accepted', 'rejected', 'edited'));

-- For meeting debrief action items, track the same.
-- We store debrief blob in `meetings.debrief_data` (jsonb), so audit at the row level
-- isn't trivial; instead add a workspace-level counter table for now.
create table if not exists ai_suggestion_audit (
  id            uuid primary key default gen_random_uuid(),
  user_id       text not null,
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  source        text not null check (source in ('brain_dump', 'debrief', 'pre_meeting')),
  source_id     text,
  suggestion    text not null,
  action        text not null check (action in ('accepted', 'rejected', 'edited')),
  created_at    timestamptz not null default now()
);

create index if not exists ai_suggestion_audit_user_idx
  on ai_suggestion_audit(user_id, created_at desc);
create index if not exists ai_suggestion_audit_workspace_idx
  on ai_suggestion_audit(workspace_id, source, created_at desc);

alter table ai_suggestion_audit enable row level security;
drop policy if exists "ai_suggestion_audit: owner full access" on ai_suggestion_audit;
create policy "ai_suggestion_audit: owner full access"
  on ai_suggestion_audit for all
  using (user_id = (select auth.jwt()->>'sub'))
  with check (user_id = (select auth.jwt()->>'sub'));
