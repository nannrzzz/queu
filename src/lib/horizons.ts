/**
 * Time Horizon utilities
 *
 * Horizons are stored as ISO date strings (YYYY-MM-DD) pointing to the
 * last day of the selected horizon. This keeps the data model simple —
 * due_date is always a date — while letting us display human labels.
 */

export type HorizonKey = 'today' | 'this-week' | 'this-month' | 'this-quarter' | 'custom' | 'none';

interface Horizon {
  key: HorizonKey;
  label: string;
  description: string;
}

export const HORIZONS: Horizon[] = [
  { key: 'today',        label: 'Today',        description: 'End of today' },
  { key: 'this-week',    label: 'This Week',     description: 'End of this week' },
  { key: 'this-month',   label: 'This Month',    description: 'End of this month' },
  { key: 'this-quarter', label: 'This Quarter',  description: 'End of this quarter' },
  { key: 'custom',       label: 'Pick a Date',   description: 'Choose a specific date' },
  { key: 'none',         label: 'No Due Date',   description: 'No deadline' },
];

/** Convert a horizon key to an ISO date string (YYYY-MM-DD) */
export function horizonToIsoDate(key: HorizonKey): string | null {
  const now = new Date();
  switch (key) {
    case 'today': {
      return toIso(now);
    }
    case 'this-week': {
      const d = new Date(now);
      // End of week = next Sunday (or this Sunday if today is Sunday)
      const day = d.getDay(); // 0=Sun
      const daysUntilSun = day === 0 ? 0 : 7 - day;
      d.setDate(d.getDate() + daysUntilSun);
      return toIso(d);
    }
    case 'this-month': {
      const d = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      return toIso(d);
    }
    case 'this-quarter': {
      const quarter = Math.floor(now.getMonth() / 3);
      const lastMonthOfQuarter = quarter * 3 + 2;
      const d = new Date(now.getFullYear(), lastMonthOfQuarter + 1, 0);
      return toIso(d);
    }
    case 'none':
    case 'custom':
    default:
      return null;
  }
}

/** Given an ISO date string, return a display label */
export function isoToDisplayLabel(iso: string | null | undefined): string {
  if (!iso || iso === 'No due date') return 'No due date';
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso; // legacy free-text passthrough

  const today = todayLocalIso();
  const date = new Date(iso + 'T12:00:00Z');

  const thisWeekEnd = horizonToIsoDate('this-week');
  const thisMonthEnd = horizonToIsoDate('this-month');
  const thisQuarterEnd = horizonToIsoDate('this-quarter');

  if (iso === today) return 'Today';
  if (iso === thisWeekEnd) return 'This Week';
  if (iso === thisMonthEnd) return 'This Month';
  if (iso === thisQuarterEnd) return 'This Quarter';

  // Format as "Apr 15" or "Apr 15, 2027" if different year
  const currentYear = new Date().getFullYear();
  const opts: Intl.DateTimeFormatOptions =
    date.getUTCFullYear() === currentYear
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' };
  return date.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

/** True if an ISO date string is today or in the past */
export function isOverdue(iso: string | null | undefined): boolean {
  if (!iso || iso === 'No due date') return false;
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return false;
  return iso < todayLocalIso();
}

/** Return the horizon key that best matches a stored ISO date */
export function isoToHorizonKey(iso: string | null | undefined): HorizonKey {
  if (!iso || iso === 'No due date') return 'none';
  if (iso === horizonToIsoDate('today')) return 'today';
  if (iso === horizonToIsoDate('this-week')) return 'this-week';
  if (iso === horizonToIsoDate('this-month')) return 'this-month';
  if (iso === horizonToIsoDate('this-quarter')) return 'this-quarter';
  return 'custom';
}

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayLocalIso(): string {
  return toIso(new Date());
}

/** Kanban column definitions */
export const KANBAN_COLUMNS: Array<{
  id: Task['status'];
  label: string;
  color: string;
  headerColor: string;
}> = [
  { id: 'backlog',     label: 'Backlog',      color: 'border-border',          headerColor: 'bg-muted text-muted-foreground' },
  { id: 'not-started', label: 'To Do',        color: 'border-blue-400/40',     headerColor: 'bg-blue-500/10 text-blue-400' },
  { id: 'in-progress', label: 'In Progress',  color: 'border-yellow-400/40',   headerColor: 'bg-yellow-500/10 text-yellow-400' },
  { id: 'completed',   label: 'Done',         color: 'border-green-400/40',    headerColor: 'bg-green-500/10 text-green-400' },
];

// Re-export Task type for consumers
import type { Task } from '@/store/types';
export type { Task };
