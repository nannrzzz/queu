-- Pass: trial dedupe (anti-exploit)
-- Problem: every /checkout granted trial_period_days: 14 unconditionally, so a
-- user could cancel and re-subscribe to mint a fresh 14-day trial forever
-- (left open by PR #111). We now record when an account first consumes a trial
-- and refuse to grant another one.
--
-- trial_used_at: timestamp of the FIRST time this account entered a Stripe
-- trial. Null = never trialed (eligible for the 14-day trial). Once set, it is
-- never cleared, so cancel -> resubscribe yields an immediate paid subscription
-- with no trial.

alter table public.account_billing
  add column if not exists trial_used_at timestamptz;

-- Backfill: any account that already has (or had) a real subscription has, by
-- definition, already used its trial. This closes the exploit for existing
-- customers immediately — they can't cancel-and-re-trial after this ships.
update public.account_billing
  set trial_used_at = coalesce(trial_used_at, plan_renewed_at, updated_at)
  where stripe_subscription_id is not null
    and trial_used_at is null;
