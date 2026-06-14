import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { ADMIN_USER_IDS, isAdminUserId } from '../admins.ts';

describe('isAdminUserId', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('returns true for a known admin id from ADMIN_USER_IDS', () => {
    const firstAdminId = [...ADMIN_USER_IDS][0];
    expect(typeof firstAdminId).toBe('string');
    expect(isAdminUserId(firstAdminId)).toBe(true);
  });

  test('returns false for a non-admin id', () => {
    expect(isAdminUserId('user_not_real')).toBe(false);
  });

  test('returns false for empty string', () => {
    expect(isAdminUserId('')).toBe(false);
  });

  test('returns false for null and undefined', () => {
    expect(isAdminUserId(null)).toBe(false);
    expect(isAdminUserId(undefined)).toBe(false);
  });
});
