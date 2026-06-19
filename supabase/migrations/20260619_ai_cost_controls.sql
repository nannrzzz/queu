-- Q-20260619-001: count actual OpenAI calls, not HTTP requests. /chat and
-- /auto-prep make multiple model calls per request; the single-increment RPC
-- undercounted spend 5-10x. This variant increments by an explicit count.
create or replace function public.increment_ai_messages_by(p_workspace_id uuid, p_count int)
returns int
language sql
security definer
set search_path = public
as $$
  update public.workspace_ai_state
     set ai_messages_this_period = ai_messages_this_period + greatest(p_count, 0),
         updated_at = now()
   where workspace_id = p_workspace_id
   returning ai_messages_this_period;
$$;

revoke execute on function public.increment_ai_messages_by(uuid, int) from public, anon, authenticated;

-- Q-20260619-001: per-workspace cooldown so /auto-prep (which fires on every
-- calendar sync) can't be spammed from a refresh loop to burn the OpenAI budget.
alter table public.workspace_ai_state
  add column if not exists last_auto_prep_at timestamptz;
