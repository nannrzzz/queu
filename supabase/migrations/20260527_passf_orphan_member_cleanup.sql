-- PassF: Clean up orphan workspace_members rows from the old system-generated
-- invite flow. These rows have user_id IS NULL and status='pending', and they
-- never resolve because the actual member rows are inserted fresh on accept.

delete from workspace_members
where user_id is null
  and status = 'pending';

-- Also prevent future orphans: enforce that pending rows must have user_id
-- (system invites should write to workspace_invites, not workspace_members).
-- NOTE: NOT adding a NOT NULL constraint because some legacy code paths
-- may still rely on the column being nullable. Document the convention
-- in a comment instead.
comment on column workspace_members.user_id is
  'Clerk user_id of the member. Should always be set; null entries are
   legacy orphans from a deprecated system-invite flow. Cleaned up
   in 20260527_passf_orphan_member_cleanup.sql.';
