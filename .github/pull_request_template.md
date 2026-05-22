<!--
Keep it short. This template exists so we don't ship surprises.
-->

## What changed
<!-- 1-3 sentences. What did this PR do? -->

## Why
<!-- Bug? Feature? Pass number? Audit finding? Link the source. -->

## Migrations
<!--
- [ ] No DB migration in this PR
- [ ] DB migration added: `supabase/migrations/<file>.sql`
      Run plan: <when/who runs it in prod>
-->

## Deploy notes
<!--
- [ ] Auto-deploys to Railway via main merge — no extra steps
- [ ] Needs env var change: <list>
- [ ] Needs migration run BEFORE merge (mark which Supabase project + when)
- [ ] Breaks API contract: <call out>
-->

## Screenshots / receipts
<!-- For UI: before+after screenshots. For backend: curl or test output. -->

## Checklist
- [ ] Build passes locally (`npm run build`)
- [ ] No secrets in diff
- [ ] If touching RLS or DB functions, verified column types against live DB
- [ ] If touching `server/routes/`, Clerk auth verified before any write
- [ ] If touching `src/components/HelpDrawer.tsx`, only that file is in this PR
