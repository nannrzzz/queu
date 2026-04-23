-- =============================================================================
-- Pass 40: Multi-Assignee Tasks
-- =============================================================================
-- What this does:
--   1. Adds assignment_mode to tasks ('shared' | 'delegated' | null)
--   2. Adds parent_task_id to tasks (for delegated copies → link back to parent)
--   3. Creates task_assignees junction table (one row per assignee per task)
--   4. Replaces old single-assignee RLS with clean creator OR assignee policy
--   5. Drops deprecated single-assignee task policies
--
-- Assignment modes:
--   null      → solo task, no assignees (default, existing tasks)
--   'shared'  → one task, each assignee has their own completion status
--               creator sees progress card (2/3 Complete)
--   'delegated' → individual task copies created per assignee (server-side)
--               parent task is a shell; child tasks are the real work items
--               creator sees summary card across all child tasks
--
-- RLS rule (clean, no recursion):
--   You see a task if:
--     a) tasks.user_id = your Clerk ID (you created it), OR
--     b) your Clerk ID is in task_assignees for that task_id, OR
--     c) tasks.assignee_user_id = your Clerk ID (legacy, kept for transition)
--
-- Safe to run multiple times (idempotent).
-- =============================================================================

-- ─── 1. Add assignment_mode and parent_task_id to tasks ───────────────────────

alter table tasks
  add column if not exists assignment_mode text
    check (assignment_mode in ('shared', 'delegated'))
    default null,
  add column if not exists parent_task_id uuid
    references tasks(id) on delete cascade
    default null;

create index if not exists tasks_parent_task_id_idx on tasks(parent_task_id)
  where parent_task_id is not null;

-- ─── 2. task_assignees table ──────────────────────────────────────────────────

create table if not exists task_assignees (
  id               uuid primary key default gen_random_uuid(),
  task_id          uuid not null references tasks(id) on delete cascade,
  assignee_user_id text not null,                                  -- Clerk user ID
  member_id        uuid references workspace_members(id) on delete set null, -- nullable: owners have no ws_member row
  status           text not null default 'pending'
    check (status in ('pending', 'accepted', 'completed', 'declined')),
  assigned_at      timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique(task_id, assignee_user_id)
);

create index if not exists task_assignees_task_id_idx        on task_assignees(task_id);
create index if not exists task_assignees_assignee_user_idx  on task_assignees(assignee_user_id);

alter table task_assignees enable row level security;

-- Creator can manage all assignees for their tasks
create policy "task_assignees: creator manage"
  on task_assignees for all
  using (
    task_id in (
      select id from tasks where user_id = auth.jwt() ->> 'sub'
    )
  )
  with check (
    task_id in (
      select id from tasks where user_id = auth.jwt() ->> 'sub'
    )
  );

-- Assignee can read and update their own row (to accept/complete/decline)
create policy "task_assignees: assignee read own"
  on task_assignees for select
  using (assignee_user_id = auth.jwt() ->> 'sub');

create policy "task_assignees: assignee update own"
  on task_assignees for update
  using (assignee_user_id = auth.jwt() ->> 'sub');

-- ─── 3. Tasks RLS — drop old single-assignee policies, add clean multi-assignee ──

-- Drop the policies we're replacing
drop policy if exists "tasks: member read assigned"       on tasks;
drop policy if exists "tasks: member update own assigned" on tasks;
drop policy if exists "tasks: assignee read"              on tasks;
drop policy if exists "tasks: assignee update"            on tasks;

-- Clean read policy: creator OR any task_assignee row OR legacy assignee_user_id
-- No joins to project_members or projects — zero recursion risk.
create policy "tasks: assignee or creator read"
  on tasks for select
  using (
    user_id = auth.jwt() ->> 'sub'
    or assignee_user_id = auth.jwt() ->> 'sub'
    or id in (
      select task_id from task_assignees
      where assignee_user_id = auth.jwt() ->> 'sub'
    )
  );

-- Assignee update: can update tasks they are assigned to (mark complete, accept, etc.)
create policy "tasks: assignee update"
  on tasks for update
  using (
    assignee_user_id = auth.jwt() ->> 'sub'
    or id in (
      select task_id from task_assignees
      where assignee_user_id = auth.jwt() ->> 'sub'
    )
  );

-- ─── 4. Notes ─────────────────────────────────────────────────────────────────
-- assignment_mode = null     → solo task (existing behavior, no change)
-- assignment_mode = 'shared' → task_assignees rows written by TaskFormDialog
--                              each assignee's status tracked in task_assignees.status
-- assignment_mode = 'delegated' → server route /api/tasks/assign creates child tasks
--                              parent task has assignment_mode = 'delegated'
--                              child tasks have parent_task_id = parent.id
--                              child task_assignees rows written per child
--
-- Deprecated but kept (stop writing, keep reading during transition):
--   tasks.assignee_user_id
--   tasks.assigned_to_member_id
-- Remove in a future cleanup pass after all task writes go through task_assignees.
