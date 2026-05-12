/**
 * Shared meeting-display formatting helpers.
 *
 * Use formatMeetingWhen for the standard "Date · Time" line shown across
 * the app (home feed, project cards, pre-meeting header, etc).
 *
 * All-day events are special-cased so we don't render the awkward
 * "Tomorrow • All Day" string with mismatched casing/spacing.
 */
export function formatMeetingWhen(date: string, time: string): string {
  if (!time || time.toLowerCase() === 'all day') return `${date} · All day`;
  return `${date} · ${time}`;
}
