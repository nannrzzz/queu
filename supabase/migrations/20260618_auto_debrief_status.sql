alter table public.meeting_debrief
  add column if not exists status text not null default 'manual',
  add column if not exists source text not null default 'user';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'meeting_debrief'
      AND policyname = 'meeting_debrief: workspace owner/member read'
  ) THEN
    EXECUTE $policy$
      create policy "meeting_debrief: workspace owner/member read"
        on public.meeting_debrief
        for select
        using (
          workspace_id in (
            select w.id::text
            from public.workspaces w
            where w.owner_id = auth.uid()::text
          )
          or workspace_id in (
            select wm.workspace_id
            from public.workspace_members wm
            where wm.user_id = auth.uid()::text
              and wm.status = 'active'
          )
        )
    $policy$;
  END IF;
END $$;
