// Mirror of src/lib/plan.ts isPro() for server-side use.
// Keep these two in sync if you change either.
export interface PlanRow {
  plan: string | null;
  plan_status: string | null;
}

export function isPro(row: PlanRow | null | undefined): boolean {
  if (!row) return false;
  if (row.plan !== 'pro') return false;
  return (
    row.plan_status === 'active' ||
    row.plan_status === 'trialing' ||
    row.plan_status === 'past_due'
  );
}
