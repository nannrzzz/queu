import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { isPro, isAccountPro, isAccountProfessional } from '../plan.ts';

describe('isPro', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('returns false for null and undefined', () => {
    expect(isPro(null)).toBe(false);
    expect(isPro(undefined)).toBe(false);
  });

  test('returns false for free plan', () => {
    expect(isPro({ plan: 'free' } as Parameters<typeof isPro>[0])).toBe(false);
  });

  test('returns true for pro plan with active status', () => {
    expect(
      isPro({ plan: 'pro', plan_status: 'active' } as Parameters<typeof isPro>[0])
    ).toBe(true);
  });

  test('returns true for pro plan with trialing status', () => {
    expect(
      isPro({ plan: 'pro', plan_status: 'trialing' } as Parameters<typeof isPro>[0])
    ).toBe(true);
  });

  test('returns true for pro plan with past_due status', () => {
    expect(
      isPro({ plan: 'pro', plan_status: 'past_due' } as Parameters<typeof isPro>[0])
    ).toBe(true);
  });

  test('returns false for pro plan with canceled status', () => {
    expect(
      isPro({ plan: 'pro', plan_status: 'canceled' } as Parameters<typeof isPro>[0])
    ).toBe(false);
  });

  test('returns false for pro plan with unpaid status', () => {
    expect(
      isPro({ plan: 'pro', plan_status: 'unpaid' } as Parameters<typeof isPro>[0])
    ).toBe(false);
  });

  test('returns false for pro plan with incomplete status', () => {
    expect(
      isPro({ plan: 'pro', plan_status: 'incomplete' } as Parameters<typeof isPro>[0])
    ).toBe(false);
  });
});

describe('isAccountPro', () => {
  test('returns false for null', () => {
    expect(isAccountPro(null)).toBe(false);
  });

  test('returns false for free tier', () => {
    expect(
      isAccountPro({ tier: 'free', plan_status: 'active' } as Parameters<typeof isAccountPro>[0])
    ).toBe(false);
  });

  test('returns true for pro tier with active status', () => {
    expect(
      isAccountPro({ tier: 'pro', plan_status: 'active' } as Parameters<typeof isAccountPro>[0])
    ).toBe(true);
  });

  test('returns true for pro tier with trialing status', () => {
    expect(
      isAccountPro({ tier: 'pro', plan_status: 'trialing' } as Parameters<typeof isAccountPro>[0])
    ).toBe(true);
  });

  test('returns true for pro tier with past_due status', () => {
    expect(
      isAccountPro({ tier: 'pro', plan_status: 'past_due' } as Parameters<typeof isAccountPro>[0])
    ).toBe(true);
  });

  test('returns false for pro tier with canceled status', () => {
    expect(
      isAccountPro({ tier: 'pro', plan_status: 'canceled' } as Parameters<typeof isAccountPro>[0])
    ).toBe(false);
  });

  test('returns true for professional tier with active status', () => {
    expect(
      isAccountPro(
        { tier: 'professional', plan_status: 'active' } as Parameters<typeof isAccountPro>[0]
      )
    ).toBe(true);
  });
});

describe('isAccountProfessional', () => {
  test('returns true for professional tier with active status', () => {
    expect(
      isAccountProfessional(
        { tier: 'professional', plan_status: 'active' } as Parameters<typeof isAccountProfessional>[0]
      )
    ).toBe(true);
  });

  test('returns false for pro tier with active status', () => {
    expect(
      isAccountProfessional(
        { tier: 'pro', plan_status: 'active' } as Parameters<typeof isAccountProfessional>[0]
      )
    ).toBe(false);
  });

  test('returns false for free tier', () => {
    expect(
      isAccountProfessional(
        { tier: 'free', plan_status: 'active' } as Parameters<typeof isAccountProfessional>[0]
      )
    ).toBe(false);
  });

  test('returns false for null', () => {
    expect(isAccountProfessional(null)).toBe(false);
  });
});
