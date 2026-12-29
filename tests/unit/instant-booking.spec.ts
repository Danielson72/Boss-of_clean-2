import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { POST } from '../../app/api/bookings/create/route';
import { canInstantBook, INSTANT_BOOKING_ENABLED } from '../../lib/booking/instant-booking';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test.describe('instant booking endpoint', () => {
  test('returns 410 without creating a booking', async () => {
    const response = await POST();

    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toEqual({
      error: 'Instant booking is currently unavailable',
    });
  });

  test('exports only the POST handler', () => {
    const source = read('app/api/bookings/create/route.ts');

    expect(source.match(/^export /gm)).toEqual(['export ']);
    expect(source).toContain('export async function POST()');
  });

  test('does not retain a pre-unlock booking email implementation', () => {
    expect(existsSync(resolve(process.cwd(), 'lib/email/booking-confirmation.ts'))).toBe(false);
    expect(read('app/api/bookings/create/route.ts')).not.toContain('booking-confirmation');
  });
});

test.describe('instant booking entry points', () => {
  test('a pro with instant booking turned on still gets the quote path', () => {
    expect(INSTANT_BOOKING_ENABLED).toBe(false);
    expect(canInstantBook(true)).toBe(false);
    expect(canInstantBook(false)).toBe(false);
    expect(canInstantBook(null)).toBe(false);
  });

  test('search cards and service pages only offer Book Now through the site-wide flag', () => {
    const card = read('components/search/CleanerCard.tsx');
    expect(card).toContain('{canInstantBook(instantBooking) ? (');

    const servicePage = read('app/services/[serviceType]/ServicePageClient.tsx');
    expect(servicePage).toContain('instantBooking: canInstantBook(cleaner.instant_booking)');
  });

  test('instant booking badges read the site-wide flag', () => {
    for (const path of [
      'app/cleaner/[slug]/page.tsx',
      'app/professionals/page.tsx',
      'app/[city]/page.tsx',
      'app/dashboard/customer/favorites/page.tsx',
    ]) {
      const source = read(path);
      expect(source, path).toMatch(/canInstantBook\([^)]*instant_booking\) && \(/);
      expect(source, path).not.toMatch(/\{\s*[\w.]*instant_booking && \(/);
    }
  });

  test('pro settings disable the instant booking toggle while it is off', () => {
    for (const path of [
      'app/dashboard/pro/availability/page.tsx',
      'app/dashboard/pro/setup/page.tsx',
      'components/onboarding/LocationServicesForm.tsx',
    ]) {
      const source = read(path);
      expect(source, path).toContain('disabled={!INSTANT_BOOKING_ENABLED}');
      expect(source, path).toContain('INSTANT_BOOKING_OFF_NOTE');
    }
  });

  test('a signed-out direct link to /book shows the notice and a quote link without sign-in or lookup', () => {
    const page = read('app/book/[cleanerId]/page.tsx');

    expect(page).not.toContain("'use client'");
    expect(page).not.toMatch(/useAuth|useRouter|router\.push|\/login|createClient|supabase|fetch\(/);
    expect(page).toContain('Instant booking is currently unavailable');
    expect(page).toContain('href="/quote-request"');
  });
});

test.describe('public copy while instant booking is off', () => {
  test('city and pro pages do not promise online booking', () => {
    const city = read('app/[city]/page.tsx');
    expect(city).not.toMatch(/Book online in minutes/);
    expect(city).not.toContain('<p className="font-medium">Instant Booking</p>');

    const pro = read('app/cleaner/[slug]/page.tsx');
    expect(pro).not.toContain('Book now!');
  });

  test('no public page or search description promises booking now, today, online or in minutes', () => {
    const { readdirSync, statSync } = require('node:fs') as typeof import('node:fs');
    const { join, relative } = require('node:path') as typeof import('node:path');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(tsx?|mdx?)$/.test(name)) files.push(full);
      }
    };
    walk(resolve(process.cwd(), 'app'));
    walk(resolve(process.cwd(), 'lib/seo'));
    const promise = /\bbook(?:ing)? (?:online|now|today|in minutes|instantly)\b/i;
    const hits = files
      .map((f) => relative(process.cwd(), f).split('\\').join('/'))
      .filter((f) => !/^app\/(api|dashboard|book)\//.test(f))
      .filter((f) => promise.test(read(f)));
    expect(hits).toEqual([]);
  });

  test('search treats instant booking as available today only through the site-wide flag', () => {
    const search = read('app/search/page.tsx');
    expect(search).toContain("filters.availability === 'today' && canInstantBook(c.instant_booking)");
    expect(search).not.toMatch(/filters\.availability === 'today' && c\.instant_booking\)/);
  });
});
