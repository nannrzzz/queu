-- Pass G: Ensure workspace owners always have a row in workspace_members.
-- This fixes 11+ UI surfaces (task assignment, member pickers, tags, etc.)
-- that query workspace_members directly and were missing the owner.

-- ─── 0. Ensure unique owner-membership key for idempotent inserts ─────────────
-- Needed for ON CONFLICT DO NOTHING paths below.
do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'workspace_members'::regclass
      and c.contype = 'u'
      and pg_get_constraintdef(c.oid) in (
        'UNIQUE (workspace_id, user_id)',
        'UNIQUE (user_id, workspace_id)'
      )
  ) then
    alter table workspace_members
      add constraint workspace_members_workspace_id_user_id_key
      unique (workspace_id, user_id);
  end if;
end$$;

-- ─── 1. Backfill existing workspaces ─────────────────────────────────────────
-- For every workspace whose owner doesn't already have a workspace_members
-- row, insert one. We don't have the owner's name/email here so we use the
-- user_id as a placeholder — the client will refresh it on next session.
--
-- TYPE NOTE: workspace_members.workspace_id is TEXT (legacy), workspaces.id
-- is UUID. Explicit cast needed.
insert into workspace_members (workspace_id, user_id, name, email, role, status, joined_at)
select
  w.id::text,
  w.owner_id,
  w.owner_id, -- placeholder name; client refreshes from Clerk on next load
  '',
  'owner',
  'active',
  w.created_at
from workspaces w
where w.owner_id is not null
  and not exists (
    select 1 from workspace_members wm
    where wm.workspace_id = w.id::text
      and wm.user_id = w.owner_id
  );

-- ─── 2. Trigger: every new workspace gets an owner row automatically ─────────
create or replace function ensure_owner_membership()
returns trigger as $$
begin
  if new.owner_id is not null then
    -- workspace_members.workspace_id is TEXT; cast UUID -> TEXT.
    insert into workspace_members (workspace_id, user_id, name, email, role, status, joined_at)
    values (new.id::text, new.owner_id, new.owner_id, '', 'owner', 'active', new.created_at)
    on conflict do nothing;
  end if;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists workspace_owner_membership_trigger on workspaces;
create trigger workspace_owner_membership_trigger
  after insert on workspaces
  for each row
  execute function ensure_owner_membership();

-- ─── 3. Note for future-me ───────────────────────────────────────────────────
comment on function ensure_owner_membership() is
  'Pass G: ensures workspaces.owner_id always has a matching workspace_members
   row with role=owner. Belt-and-suspenders alongside server-side inserts
   in oauth.ts and betaInvite.ts.';
