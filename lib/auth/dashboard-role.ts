export type DashboardRole = 'admin' | 'cleaner' | 'customer';

const DASHBOARD_ROLES: readonly DashboardRole[] = ['admin', 'cleaner', 'customer'];

/**
 * DLD-699: resolve the dashboard role from the database role ONLY.
 *
 * Deliberately takes no user_metadata argument: auth user_metadata is editable
 * by the signed-in user (supabase.auth.updateUser), so it must never decide
 * routing.
 *
 * Returns null when the role is missing or unknown. Callers must treat null as
 * "role unavailable" and show an error/retry state, never guess a dashboard:
 * guessing 'customer' during a DB failure would send a pro to the wrong one.
 */
export function resolveDashboardRole(dbRole: string | null | undefined): DashboardRole | null {
  return DASHBOARD_ROLES.includes(dbRole as DashboardRole) ? (dbRole as DashboardRole) : null;
}
