import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/useUserStore';

/**
 * Feature flag hook.
 *
 * Checks `user_flags` table in Supabase for per-user overrides,
 * then falls back to `feature_flags` table for global defaults.
 *
 * Flag resolution order:
 *   1. user_flags (user-specific override — e.g. beta access granted)
 *   2. feature_flags (global default — e.g. feature is enabled for all)
 *   3. Hard-coded default (true during beta — everything on for all users)
 *
 * To gate a feature: set feature_flags.enabled = false for that feature name.
 * To grant a user access anyway: insert a row in user_flags with enabled = true.
 *
 * Schema (run once in Supabase):
 *
 *   create table feature_flags (
 *     name text primary key,
 *     enabled boolean not null default true,
 *     description text
 *   );
 *
 *   create table user_flags (
 *     user_id text not null,
 *     feature text not null,
 *     enabled boolean not null default true,
 *     primary key (user_id, feature)
 *   );
 */

const flagCache = new Map<string, { value: boolean; fetchedAt: number }>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function useFeature(feature: string): boolean {
  const { user } = useUserStore();
  const [enabled, setEnabled] = useState<boolean>(true); // optimistic default

  useEffect(() => {
    if (!user?.id || !feature) return;

    const cacheKey = `${user.id}:${feature}`;
    const cached = flagCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
      setEnabled(cached.value);
      return;
    }

    async function resolve() {
      // 1. Check user-specific override
      const { data: userFlag } = await supabase
        .from('user_flags')
        .select('enabled')
        .eq('user_id', user.id)
        .eq('feature', feature)
        .maybeSingle();

      if (userFlag !== null && userFlag !== undefined) {
        const value = (userFlag as { enabled: boolean }).enabled;
        flagCache.set(cacheKey, { value, fetchedAt: Date.now() });
        setEnabled(value);
        return;
      }

      // 2. Check global feature flag
      const { data: globalFlag } = await supabase
        .from('feature_flags')
        .select('enabled')
        .eq('name', feature)
        .maybeSingle();

      if (globalFlag !== null && globalFlag !== undefined) {
        const value = (globalFlag as { enabled: boolean }).enabled;
        flagCache.set(cacheKey, { value, fetchedAt: Date.now() });
        setEnabled(value);
        return;
      }

      // 3. Default: enabled (beta — all features on)
      flagCache.set(cacheKey, { value: true, fetchedAt: Date.now() });
      setEnabled(true);
    }

    void resolve();
  }, [user?.id, feature]);

  return enabled;
}
