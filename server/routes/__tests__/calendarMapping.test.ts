import { describe, test, expect } from 'vitest';
import { mapGoogleEvent, parseEventStart, formatDateLabel } from '../calendar.ts';

describe('calendar mapping helpers', () => {
  test('parseEventStart parses timed and all-day starts correctly', () => {
    const fallback = new Date('2026-06-18T10:00:00.000Z');

    const timedEvent = {
      id: 'evt-timed',
      start: { dateTime: '2026-06-20T15:45:00.000Z' },
    } as Parameters<typeof parseEventStart>[0];
    const allDayEvent = {
      id: 'evt-allday',
      start: { date: '2026-06-21' },
    } as Parameters<typeof parseEventStart>[0];

    expect(parseEventStart(timedEvent, fallback).toISOString()).toBe('2026-06-20T15:45:00.000Z');
    expect(parseEventStart(allDayEvent, fallback).toISOString()).toBe('2026-06-21T12:00:00.000Z');
  });

  test('parseEventStart falls back when start is missing or malformed', () => {
    const fallback = new Date('2026-06-18T10:00:00.000Z');

    const missingStart = { id: 'evt-missing' } as Parameters<typeof parseEventStart>[0];
    const malformedStart = {
      id: 'evt-malformed',
      start: { dateTime: '' },
    } as Parameters<typeof parseEventStart>[0];

    expect(parseEventStart(missingStart, fallback)).toBe(fallback);
    expect(parseEventStart(malformedStart, fallback)).toBe(fallback);
  });

  test('formatDateLabel returns today, weekday (this week), and month/day for later dates', () => {
    const now = new Date('2026-06-18T15:00:00.000Z');

    expect(formatDateLabel(new Date('2026-06-18T18:00:00.000Z'), now, 'UTC')).toBe('Today');
    expect(formatDateLabel(new Date('2026-06-20T12:00:00.000Z'), now, 'UTC')).toBe('Saturday');
    expect(formatDateLabel(new Date('2026-06-30T12:00:00.000Z'), now, 'UTC')).toBe('Jun 30');
  });

  test('formatDateLabel respects timezone when computing relative date labels', () => {
    const now = new Date('2026-06-18T01:30:00.000Z');
    const target = new Date('2026-06-18T05:30:00.000Z');

    expect(formatDateLabel(target, now, 'America/Chicago')).toBe('Tomorrow');
  });

  test('mapGoogleEvent maps a timed event and keeps expected meeting fields', () => {
    const now = new Date('2026-06-18T15:00:00.000Z');
    const event = {
      id: 'evt-1',
      summary: 'Design Review',
      location: 'Zoom room https://acme.zoom.us/j/123456789',
      start: { dateTime: '2026-06-19T14:30:00.000Z' },
      attendees: [{ email: 'alex@example.com', displayName: 'Alex', self: false }],
    } as Parameters<typeof mapGoogleEvent>[0];

    const mapped = mapGoogleEvent(event, now, 'UTC');

    expect(mapped.title).toBe('Design Review');
    expect(mapped.date).toBe('Tomorrow');
    expect(mapped.time).toBe('2:30 PM');
    expect(mapped.rawStart).toBe('2026-06-19T14:30:00.000Z');
    expect(mapped.zoomJoinUrl).toBe('https://acme.zoom.us/j/123456789');
    expect(mapped.zoomMeetingId).toBe('123456789');
  });
});
