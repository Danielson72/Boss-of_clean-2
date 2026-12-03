import { expect, test } from '@playwright/test';
import { resolveDashboardRole } from '../../lib/auth/dashboard-role';

// DLD-699: routing role comes from public.users only. Anything missing or
// unknown is "unavailable" (null), never a guessed dashboard.
test.describe('resolveDashboardRole', () => {
  test('null / undefined are unavailable, not customer', () => {
    expect(resolveDashboardRole(null)).toBeNull();
    expect(resolveDashboardRole(undefined)).toBeNull();
  });
  test('known DB roles pass through', () => {
    expect(resolveDashboardRole('admin')).toBe('admin');
    expect(resolveDashboardRole('cleaner')).toBe('cleaner');
    expect(resolveDashboardRole('customer')).toBe('customer');
  });
  test('unknown values are unavailable', () => {
    expect(resolveDashboardRole('bogus')).toBeNull();
    expect(resolveDashboardRole('')).toBeNull();
    expect(resolveDashboardRole('Admin')).toBeNull();
  });
});
