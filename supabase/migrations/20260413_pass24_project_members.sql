-- Pass 24: Project membership + invite notifications

-- ─── 1. Project members join table ───────────────────────────────────────────
-- Tracks which workspace members are explicitly added to a project.
-- Admins/owners bypass this and see all projects regardless.

create table if not exists project_members (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references projects(id) on delete cascade,
  member_id    uuid not null references workspace_members(id) on delete cascade,
  added_at     timestamptz not null default now(),
  unique(project_id, member_id)
);

create index if not exists project_members_project_idx on project_members(project_id);
create index if not exists project_members_member_idx on project_members(member_id);

alter table project_members enable row level security;

-- Open policy for now (workspace RLS handles security at workspace level)
create policy "project_members_all" on project_members
  for all using (true) with check (true);

-- ─── 2. Widen notifications.type ─────────────────────────────────────────────
-- Add workspace_invite and project_added types
-- (notifications table has no check constraint on type, so no migration needed)
-- Types in use: prep_question | prep_note | prep_file | workspace_invite | project_added
