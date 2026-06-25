-- 2026-06-25 — Completed Date on tasks + Live tasks (Realtime)
-- Apply in the Supabase SQL editor (this repo has no Supabase CLI). Paste once.
-- Safe to re-run (idempotent).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1) LIVE TASKS (PR #139): add the tasks table to the Realtime publication so the
--    app auto-refreshes when tasks change. Refresh button + timestamp work without
--    this; this enables the live auto-update.
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tasks'
  ) then
    alter publication supabase_realtime add table public.tasks;
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2) COMPLETED DATE (PR: feat/completed-date)
-- ─────────────────────────────────────────────────────────────────────────────

-- 2a. Column
alter table public.tasks add column if not exists completed_at timestamptz;

-- 2b. Backfill existing completed tasks (best-effort: use updated_at as the stamp)
update public.tasks
   set completed_at = updated_at
 where status = 'completed' and completed_at is null;

-- 2c. Trigger: auto-stamp completed_at when a task enters 'completed',
--     and clear it when it leaves 'completed'. Works for every write path
--     (in-app client, server, MCP/AI) since it lives in the DB.
create or replace function public.set_task_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    new.completed_at = now();
  elsif new.status is distinct from 'completed' then
    new.completed_at = null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_set_task_completed_at on public.tasks;
create trigger trg_set_task_completed_at
  before insert or update of status on public.tasks
  for each row
  execute function public.set_task_completed_at();

-- Verify (optional):
--   select status, count(*), count(completed_at) from public.tasks group by status;
