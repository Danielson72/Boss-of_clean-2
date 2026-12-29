/**
 * A link in an admin message must be a page on this site, like /dashboard/pro/leads.
 * "//host" and "/\host" are rejected because browsers read both as another site.
 */
export function isSameSitePath(path: string): boolean {
  return /^\/(?![\/\\])[^\s\\]*$/.test(path);
}
