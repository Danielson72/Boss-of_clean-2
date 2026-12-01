export type DashboardRole = 'admin' | 'cleaner' | 'customer';

const DASHBOARD_ROLES: readonly DashboardRole[] = ['admin', 'cleaner', 'customer'];

/**
 * DLD-699: resolve the dashboard role from the database role ONLY.
 *
 * Deliberately takes no user_metadata argument: auth user_metadata is editable
 * by the signed-in user (supabase.auth.updateUser), so it must never decide
 * routing. Anything unknown or missing falls back to the least-privileged
 * role, 'customer'.
 */
export function resolveDashboardRole(dbRole: string | null | undefined): DashboardRole {
  return DASHBOARD_ROLES.includes(dbRole as DashboardRole) ? (dbRole as DashboardRole) : 'customer';
}
