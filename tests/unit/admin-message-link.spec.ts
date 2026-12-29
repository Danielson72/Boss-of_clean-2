import { expect, test } from '@playwright/test';
import { isSameSitePath } from '../../lib/admin/message-link';

test.describe('admin message link', () => {
  test('accepts pages on this site', () => {
    for (const path of ['/', '/dashboard', '/dashboard/pro/leads', '/search?location=Apopka']) {
      expect(isSameSitePath(path), path).toBe(true);
    }
  });

  test('rejects links that leave the site', () => {
    for (const path of ['', 'dashboard', 'https://example.com', '//example.com', '/\\example.com', '/ /x', 'javascript:alert(1)']) {
      expect(isSameSitePath(path), path).toBe(false);
    }
  });
});
