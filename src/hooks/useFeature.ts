/**
 * Feature flag hook — stub for beta. Returns true for all users.
 * When plan gating is needed, update this hook to check user plan from Supabase.
 * All gated UI should call this hook — never inline plan checks in components.
 */
export function useFeature(_feature: string): boolean {
  return true;
}
