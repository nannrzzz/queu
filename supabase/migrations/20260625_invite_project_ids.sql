-- #4 Invite -> pick projects
-- Additive + nullable: existing invites get NULL (no grants) = today's behavior.
-- On accept the invitee is inserted into project_members for each id stored here.

alter table workspace_invites
  add column if not exists project_ids uuid[];

comment on column workspace_invites.project_ids is
  'Optional list of project ids (projects.id) the invitee is added to as project_members on accept. NULL/empty = none. Set by the inviter in the Invite dialog.';
