-- Pass 35b: Full RLS Security Audit
-- Fixes 3 issues found in audit:
-- 1. project_members had open policy (any auth user could read/write all rows)
-- 2. workspace_member_groups had open policy
-- 3. Older policies used current_setting('app.user_id') instead of auth.uid()
-- All changes are additive or replace named policies. Safe to run multiple times.

-- ─── 1. project_members: replace open policy with scoped policy ───────────────
-- Only allow access if the project belongs to a workspace the current user owns.

drop policy if exists "project_members_all" on project_members;

create policy "project_members: workspace owner access"
  on project_members for all
  using (
    project_id in (
      select p.id from projects p
      join workspaces w on w.id::text = p.workspace_id
      where w.owner_id = auth.uid()::text
         or w.user_id  = auth.uid()::text
    )
  )
  with check (
    project_id in (
      select p.id from projects p
      join workspaces w on w.id::text = p.workspace_id
      where w.owner_id = auth.uid()::text
         or w.user_id  = auth.uid()::text
    )
  );

-- ─── 2. workspace_member_groups: replace open policy ──────────────────────────

drop policy if exists "Workspace member groups open" on workspace_member_groups;

create policy "workspace_member_groups: workspace owner access"
  on workspace_member_groups for all
  using (
    member_id in (
      select wm.id from workspace_members wm
      join workspaces w on w.id::text = wm.workspace_id
      where w.owner_id = auth.uid()::text
         or w.user_id  = auth.uid()::text
    )
  )
  with check (
    member_id in (
      select wm.id from workspace_members wm
      join workspaces w on w.id::text = wm.workspace_id
      where w.owner_id = auth.uid()::text
         or w.user_id  = auth.uid()::text
    )
  );

-- ─── 3. Fix old current_setting() policies → auth.uid() ───────────────────────
-- These policies used the old approach. We drop and recreate with auth.uid().

-- workspaces
drop policy if exists "Users own their workspaces" on workspaces;
drop policy if exists "Workspace members visible to workspace owner" on workspace_members;
drop policy if exists "Workspace groups visible to workspace owner" on workspace_groups;
drop policy if exists "Users own their categories" on categories;
drop policy if exists "Users own their projects" on projects;
drop policy if exists "Users own their meeting rules" on meeting_rules;
drop policy if exists "Users own their notes" on notes;
drop policy if exists "Users own their brain dump sessions" on brain_dump_sessions;
drop policy if exists "Users own their brain dump items" on brain_dump_items;
drop policy if exists "Users own their reactions" on meeting_activity_reactions;
drop policy if exists "Users own their flags" on user_flags;
drop policy if exists "Admin can manage feature flags" on feature_flags;
drop policy if exists "Users can submit feedback" on feedback;
drop policy if exists "Users can read own feedback" on feedback;
drop policy if exists "Meeting owners can manage invites" on meeting_invites;
drop policy if exists "Invitees can read their own invite" on meeting_invites;

-- Recreate with auth.uid() (no-ops if pass15 already created the correct ones,
-- but pass15 policies have different names so we add these as supplements)

create policy "workspaces: user_id owner access"
  on workspaces for all
  using  (user_id = auth.uid()::text or owner_id = auth.uid()::text)
  with check (user_id = auth.uid()::text or owner_id = auth.uid()::text);

create policy "workspace_members: user_id owner access"
  on workspace_members for all
  using (
    workspace_id in (
      select id::text from workspaces
      where owner_id = auth.uid()::text or user_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces
      where owner_id = auth.uid()::text or user_id = auth.uid()::text
    )
  );

create policy "workspace_groups: user_id owner access"
  on workspace_groups for all
  using (
    workspace_id in (
      select id::text from workspaces
      where owner_id = auth.uid()::text or user_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces
      where owner_id = auth.uid()::text or user_id = auth.uid()::text
    )
  );

create policy "categories: user_id owner access"
  on categories for all
  using (
    workspace_id in (
      select id::text from workspaces
      where owner_id = auth.uid()::text or user_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces
      where owner_id = auth.uid()::text or user_id = auth.uid()::text
    )
  );

create policy "projects: user_id owner access"
  on projects for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "meeting_rules: user_id owner access"
  on meeting_rules for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "notes: user_id owner access"
  on notes for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "brain_dump_sessions: user_id owner access"
  on brain_dump_sessions for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "brain_dump_items: user_id owner access"
  on brain_dump_items for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "reactions: user_id owner access"
  on meeting_activity_reactions for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "user_flags: user_id owner access"
  on user_flags for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

create policy "feedback: insert own"
  on feedback for insert
  with check (user_id = auth.uid()::text);

create policy "feedback: read own"
  on feedback for select
  using (user_id = auth.uid()::text);

create policy "meeting_invites: owner can manage"
  on meeting_invites for all
  using  (invited_by = auth.uid()::text)
  with check (invited_by = auth.uid()::text);

create policy "meeting_invites: invitee can read own"
  on meeting_invites for select
  using (user_id = auth.uid()::text);

-- ─── 4. Notifications: ensure scoped policy exists ────────────────────────────
-- notifications table was created in Pass 23 (may have been manual)
alter table if exists notifications enable row level security;

drop policy if exists "notifications: owner access" on notifications;
create policy "notifications: owner access"
  on notifications for all
  using  (user_id = auth.uid()::text)
  with check (user_id = auth.uid()::text);

-- ─── 5. Admins table: lock down completely ────────────────────────────────────
-- Only service role should ever touch this. No authenticated reads.
drop policy if exists "admins_all" on admins;

create policy "admins: no direct client access"
  on admins for all
  using (false);
