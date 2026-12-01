import { expect, test } from '@playwright/test';
import { resolveDashboardRole } from '../../lib/auth/dashboard-role';

// DLD-699: routing role comes from public.users only; anything else is customer.
test.describe('resolveDashboardRole', () => {
  test('null / undefined fall back to customer', () => {
    expect(resolveDashboardRole(null)).toBe('customer');
    expect(resolveDashboardRole(undefined)).toBe('customer');
  });
  test('known DB roles pass through', () => {
    expect(resolveDashboardRole('admin')).toBe('admin');
    expect(resolveDashboardRole('cleaner')).toBe('cleaner');
    expect(resolveDashboardRole('customer')).toBe('customer');
  });
  test('unknown values fall back to customer', () => {
    expect(resolveDashboardRole('bogus')).toBe('customer');
    expect(resolveDashboardRole('')).toBe('customer');
    expect(resolveDashboardRole('Admin')).toBe('customer');
  });
});
