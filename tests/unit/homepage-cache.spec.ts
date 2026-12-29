import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

test('only the homepage gets the shared edge cache', async () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const config = require(resolve(process.cwd(), 'next.config.js'));
  const rules: { source: string; headers: { key: string; value: string }[] }[] = await config.headers();
  const cached = rules.filter((r) => r.headers.some((h) => h.key === 'Netlify-CDN-Cache-Control'));
  expect(cached.map((r) => r.source)).toEqual(['/']);
  expect(cached[0].headers.some((h) => h.key.toLowerCase() === 'cache-control')).toBe(false);
});

test('middleware skips the session refresh on the homepage only, so it never sets a cookie there', () => {
  const src = read('middleware.ts');
  expect(src).toContain("if (pathname === '/') return NextResponse.next()");
  expect(src.indexOf("if (pathname === '/') return NextResponse.next()")).toBeLessThan(src.indexOf('createServerClient('));
});
