-- ============================================================
-- Pass 17: Workspace invite tokens + roles + Kanban columns
-- Safe to run multiple times (IF NOT EXISTS throughout)
-- ============================================================

-- ─── 1. workspace_invites ────────────────────────────────────────────────────
create table if not exists workspace_invites (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   text not null,
  invited_by     text not null,          -- Clerk user ID of sender
  email          text not null,
  name           text,
  invite_token   text unique not null default gen_random_uuid()::text,
  status         text not null default 'pending'
                   check (status in ('pending', 'accepted', 'expired')),
  created_at     timestamptz default now(),
  accepted_at    timestamptz
);

alter table workspace_invites enable row level security;

-- Workspace owner can do everything with their invites
drop policy if exists "workspace_invites: owner full access" on workspace_invites;
create policy "workspace_invites: owner full access"
  on workspace_invites for all
  using (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  );

-- Service role (used by our API server) bypasses RLS — no extra policy needed.

-- ─── 2. Add role to workspace_members ────────────────────────────────────────
alter table workspace_members
  add column if not exists role text not null default 'member'
    check (role in ('owner', 'member'));

-- ─── 3. kanban_columns ───────────────────────────────────────────────────────
create table if not exists kanban_columns (
  id           uuid primary key default gen_random_uuid(),
  workspace_id text not null,
  name         text not null,
  color        text not null default 'bg-gray-400',    -- Tailwind bg class for accent
  position     int not null default 0,
  status_key   text not null,   -- maps to Task['status'] slug (e.g. 'backlog', 'in-progress')
  is_default   boolean not null default false,         -- last default col cannot be deleted
  created_at   timestamptz default now()
);

alter table kanban_columns enable row level security;

-- Owner full access
drop policy if exists "kanban_columns: owner full access" on kanban_columns;
create policy "kanban_columns: owner full access"
  on kanban_columns for all
  using (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  )
  with check (
    workspace_id in (
      select id::text from workspaces where owner_id = auth.uid()::text
    )
  );

-- Members can read columns for workspaces they belong to
drop policy if exists "kanban_columns: member read" on kanban_columns;
create policy "kanban_columns: member read"
  on kanban_columns for select
  using (
    workspace_id in (
      select workspace_id from workspace_members
      where user_id = auth.uid()::text
        and status = 'active'
    )
  );
