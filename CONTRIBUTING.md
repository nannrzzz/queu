# Contributing to Queu

Locked 2026-05-22. Last updated by Levi.

This is the workflow now that the repo has multiple committers (Jared, Levi, Nova, Poncho).
Goal: nobody overwrites anybody, and nothing surprising lands in production.

## Who is who

| Handle / agent | Role | GitHub identity |
|---|---|---|
| Jared (`@nannrzzz`) | Owner, product, admin override | yes |
| Poncho (`@zacharyarrington`) | Dev buddy, dual reviewer on auth/server | yes |
| Levi | Builder agent (Queu) | commits as `@nannrzzz` |
| Nova | Help-content agent | commits as `@nannrzzz` |

> Levi and Nova are AI agents. Their PRs are authored by `@nannrzzz` but tagged with the agent name in the PR title (e.g. `[Levi] Pass 57 — load-error UX`).

## Golden rules

1. **No direct pushes to `main`** — open a PR, get review, merge.
2. **One agent, one lane** — see "Lanes" below. Stay in your lane unless Jared says otherwise.
3. **Migrations are destructive** — Jared reviews every migration, every time.
4. **Hotfix escape valve** — Jared or Poncho can bypass review when prod is on fire. Document the bypass in the next session memory so we don't normalize it.
5. **No "done" without receipts** — if you say it's shipped, the artifact must exist on disk and you can name the file path.

## Lanes (who owns what)

- **Help content** (`src/components/HelpDrawer.tsx`, `src/help/`) → Nova
- **DB migrations** (`supabase/migrations/`) → Jared reviews, Levi authors
- **Server routes** (`server/routes/`) → Levi authors, Jared + Poncho both review
- **Everything else** → Levi authors, Jared reviews

CODEOWNERS in `.github/CODEOWNERS` auto-requests the right reviewers.

## Branch naming

| Prefix | Example | Used for |
|---|---|---|
| `pass/` | `pass/57-load-error-ux` | Numbered passes (Levi) |
| `fix/` | `fix/all-day-event-off-by-one` | Bug fixes |
| `feat/` | `feat/stripe-checkout` | New features |
| `nova/` | `nova/help-content-2026-05-22` | Nova's daily help updates |
| `poncho/` | `poncho/server-auth-tightening` | Poncho's work |
| `hotfix/` | `hotfix/login-broken` | Production fires |

Branches are short-lived. Open the PR, merge, delete.

## PR rules

1. Open against `main`.
2. Use the PR template (`.github/pull_request_template.md`).
3. Title format: `[Levi] Pass 57 — load-error UX` or `[Nova] Help: pricing tier copy` or `[Fix] All-day events off by one`.
4. Wait for the auto-assigned CODEOWNERS review. At least 1 approval.
5. Build must pass (CI green) before merge.
6. Squash-merge by default. Keep `main` history clean.
7. Delete the branch after merge.

## Hotfix path

When prod is broken and waiting for review is too slow:

1. Jared or Poncho pushes the fix to a `hotfix/` branch.
2. Merge to main with admin override (allowed for Jared and Poncho only).
3. **Within the same day**: write a one-line note in `memory/YYYY-MM-DD.md` under `## Hotfix bypass` explaining what happened and why the normal review wasn't worth waiting on.

If you find yourself hotfixing twice in a week, the review process is too slow and we should fix the process, not keep bypassing.

## Deploys

- Railway auto-deploys `main` to production.
- Vercel auto-deploys PR branches to preview URLs (use them in PR descriptions).
- Levi owns production deploys. If a Nova or Poncho PR needs to ship, Levi merges after review.
- Migrations are run by Jared manually in Supabase **before** the PR that depends on them merges. The PR description must say "migration X ran in prod at <timestamp>".

## What goes in `main`

- Only PRs that compile.
- Only PRs with green CI.
- Only PRs with at least 1 CODEOWNERS approval (except hotfixes).

## When in doubt

Ask Jared in the Telegram group. Better to wait 5 minutes than to overwrite somebody's work.
