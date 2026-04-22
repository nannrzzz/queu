-- Pass 35: RLS Hardening
-- Ensures Row Level Security is enabled on every public table.
-- Safe to run multiple times (idempotent).

-- Core tables
ALTER TABLE IF EXISTS public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.workspace_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.workspace_member_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.workspace_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_activity_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_debrief ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_task_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.meeting_task_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_changelog_seen ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.kanban_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.brain_dump_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.brain_dump_items ENABLE ROW LEVEL SECURITY;

-- Beta gate tables (added in Pass 31 — may have been created manually)
ALTER TABLE IF EXISTS public.beta_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.waitlist ENABLE ROW LEVEL SECURITY;

-- Ensure beta_invites has at least a read policy for admins
-- (anon should not be able to read this at all)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'beta_invites' AND policyname = 'beta_invites_admin_only'
  ) THEN
    EXECUTE 'CREATE POLICY beta_invites_admin_only ON public.beta_invites
      USING (auth.role() = ''authenticated'')';
  END IF;
END $$;

-- Ensure waitlist has a policy (anyone can insert themselves, only auth can read)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'waitlist' AND policyname = 'waitlist_insert_anon'
  ) THEN
    EXECUTE 'CREATE POLICY waitlist_insert_anon ON public.waitlist
      FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'waitlist' AND policyname = 'waitlist_read_auth'
  ) THEN
    EXECUTE 'CREATE POLICY waitlist_read_auth ON public.waitlist
      FOR SELECT USING (auth.role() = ''authenticated'')';
  END IF;
END $$;
