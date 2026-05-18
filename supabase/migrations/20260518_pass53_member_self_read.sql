-- Pass 53: Beta Hotfix for invite accept + member visibility
-- Bug: invited members could not SELECT their own workspace_members row after refresh,
-- and could not read co-member rows, because the existing RLS policy only granted
-- access through workspace ownership.
-- Root cause: workspace_members had only the owner-scoped policy; members needed
-- additive read-only policies for self-read and co-member read.
-- This migration ADDS read-only policies only. It does not drop or alter the
-- existing "workspace_members: user_id owner access" policy.

-- A member can read their own membership row.
drop policy if exists "workspace_members: self read" on public.workspace_members;
create policy "workspace_members: self read"
  on public.workspace_members
  for select
  using (user_id = auth.jwt() ->> 'sub');

-- A member can read other members of any workspace they belong to.
drop policy if exists "workspace_members: co-member read" on public.workspace_members;
create policy "workspace_members: co-member read"
  on public.workspace_members
  for select
  using (
    workspace_id in (
      select workspace_id from workspace_members
      where user_id = auth.jwt() ->> 'sub' and status = 'active'
    )
  );
