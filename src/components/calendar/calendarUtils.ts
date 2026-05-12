export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const DURATION_OPTIONS = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '1 hr', value: 60 },
  { label: '1.5 hrs', value: 90 },
  { label: '2 hrs', value: 120 },
];

export const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);
export const MINUTES = [0, 15, 30, 45];

export type Slot = { startMins: number; label: string; timeStr: string };

export function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

export function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

export function getFirstDayOfMonth(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

export function toDateStr(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function getWeekBounds(date: Date): { start: Date; end: Date } {
  const day = date.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(date);
  mon.setDate(date.getDate() + diffToMon);
  mon.setHours(0, 0, 0, 0);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  sun.setHours(23, 59, 59, 999);
  return { start: mon, end: sun };
}

export function formatTime(hour: number, minute: number) {
  const ampm = hour < 12 ? 'AM' : 'PM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const m = minute === 0 ? '' : `:${String(minute).padStart(2, '0')}`;
  return `${h}${m} ${ampm}`;
}

export function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr) return null;
  const match = timeStr.match(/(\d+):?(\d*)\s*(AM|PM)/i);
  if (!match) return null;
  let h = parseInt(match[1]);
  const m = parseInt(match[2] || '0');
  const ampm = match[3].toUpperCase();
  if (ampm === 'PM' && h !== 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  return h * 60 + m;
}

export function sortByRawStart<T extends { rawStart?: string; title?: string }>(items: T[]) {
  return [...items].sort((a, b) => {
    const aTime = a.rawStart ? new Date(a.rawStart).getTime() : Number.POSITIVE_INFINITY;
    const bTime = b.rawStart ? new Date(b.rawStart).getTime() : Number.POSITIVE_INFINITY;
    if (aTime !== bTime) return aTime - bTime;
    return (a.title ?? '').localeCompare(b.title ?? '');
  });
}

export function findNowInsertionIndex(meetings: { rawStart?: string }[], now: Date): number {
  const nowMs = now.getTime();
  for (let i = 0; i < meetings.length; i++) {
    const m = meetings[i];
    if (!m.rawStart) continue;
    if (new Date(m.rawStart).getTime() > nowMs) return i;
  }
  return meetings.length;
}

export function getSlotsForDate(
  dateStr: string,
  meetingsByDate: Record<string, Array<{ time: string; durationMinutes?: number }>>,
  winStartMins: number,
  winEndMins: number,
  dur: number
): Slot[] {
  const busy: Array<{ start: number; end: number }> = [];
  (meetingsByDate[dateStr] ?? []).forEach((m) => {
    const startMins = parseTimeToMinutes(m.time);
    if (startMins !== null) {
      const duration = typeof m.durationMinutes === 'number' && m.durationMinutes > 0 ? m.durationMinutes : 60;
      busy.push({ start: startMins, end: startMins + duration });
    }
  });
  busy.sort((a, b) => a.start - b.start);

  const slots: Slot[] = [];
  let cursor = winStartMins;

  for (const b of busy) {
    if (cursor + dur <= b.start) {
      for (let s = cursor; s + dur <= Math.min(b.start, winEndMins); s += 15) {
        const h = Math.floor(s / 60);
        const mn = s % 60;
        slots.push({
          startMins: s,
          label: `${formatTime(h, mn)} – ${formatTime(Math.floor((s + dur) / 60), (s + dur) % 60)}`,
          timeStr: `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`,
        });
      }
    }
    cursor = Math.max(cursor, b.end);
  }

  for (let s = cursor; s + dur <= winEndMins; s += 15) {
    const h = Math.floor(s / 60);
    const mn = s % 60;
    slots.push({
      startMins: s,
      label: `${formatTime(h, mn)} – ${formatTime(Math.floor((s + dur) / 60), (s + dur) % 60)}`,
      timeStr: `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`,
    });
  }
  return slots;
}

export function getRelativeAgendaLabel(date: Date, today: Date) {
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  const label = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  if (isSameDay(date, today)) return `Today · ${label}`;
  if (isSameDay(date, tomorrow)) return `Tomorrow · ${label}`;
  return label;
}
