import { supabase } from '@/lib/supabase';
import { scopedClientKey } from '@/lib/clientStateScope';

const cacheKey = () => scopedClientKey('queu-selected-calendars');

/**
 * Load the user's selected calendar IDs.
 * Supabase is the source of truth; localStorage is a fast cache / offline fallback.
 * Returns undefined when the user has never saved a selection (=> sync all calendars).
 * Returns [] when the user has explicitly deselected everything.
 */
export async function loadSelectedCalendarIds(userId: string): Promise<string[] | undefined> {
  if (userId) {
    try {
      const { data, error } = await supabase
        .from('user_calendar_selections')
        .select('calendar_ids')
        .eq('user_id', userId)
        .maybeSingle();
      if (!error && data) {
        const ids = Array.isArray(data.calendar_ids) ? (data.calendar_ids as string[]) : [];
        localStorage.setItem(cacheKey(), JSON.stringify(ids)); // refresh cache
        return ids;
      }
    } catch {
      /* fall through to cache */
    }
  }
  const stored = localStorage.getItem(cacheKey());
  return stored ? (JSON.parse(stored) as string[]) : undefined;
}

/**
 * Save the user's selected calendar IDs.
 * Writes the localStorage cache immediately (snappy UI) then upserts Supabase.
 * Upsert shape mirrors the working call in WhatsNewPopup.tsx (typed client — no `as any` needed).
 */
export async function saveSelectedCalendarIds(userId: string, ids: string[]): Promise<void> {
  localStorage.setItem(cacheKey(), JSON.stringify(ids));
  if (!userId) return;
  try {
    await supabase
      .from('user_calendar_selections')
      .upsert(
        { user_id: userId, calendar_ids: ids, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      );
  } catch (e) {
    console.error('[calendarSelections] save failed', e);
  }
}
