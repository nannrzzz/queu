import { describe, test, expect } from 'vitest';
import { redactEmail } from '../redact.ts';

describe('redactEmail', () => {
  test("redacts jared@nolanventuresco.com to j***@n***.com", () => {
    expect(redactEmail('jared@nolanventuresco.com')).toBe('j***@n***.com');
  });

  test('redacts a@b.co to a***@b***.co', () => {
    expect(redactEmail('a@b.co')).toBe('a***@b***.co');
  });

  test('returns [redacted] for empty string', () => {
    expect(redactEmail('')).toBe('[redacted]');
  });

  test('returns [redacted] for null', () => {
    expect(redactEmail(null)).toBe('[redacted]');
  });

  test('returns [redacted] for malformed email string', () => {
    expect(redactEmail('notanemail')).toBe('[redacted]');
  });

  test('does not leak full local part or full domain name', () => {
    const result = redactEmail('jared@nolanventuresco.com');
    expect(result.includes('jared')).toBe(false);
    expect(result.includes('nolanventuresco')).toBe(false);
  });
});
