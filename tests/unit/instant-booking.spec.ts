import { expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { POST } from '../../app/api/bookings/create/route';

test.describe('instant booking endpoint', () => {
  test('returns 410 without creating a booking', async () => {
    const response = await POST();

    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toEqual({
      error: 'Instant booking is currently unavailable',
    });
  });

  test('exports only the POST handler', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'app/api/bookings/create/route.ts'),
      'utf8'
    );

    expect(source.match(/^export /gm)).toEqual(['export ']);
    expect(source).toContain('export async function POST()');
  });

  test('does not retain a pre-unlock booking email implementation', () => {
    const confirmationModule = resolve(process.cwd(), 'lib/email/booking-confirmation.ts');
    const bookingRoute = readFileSync(
      resolve(process.cwd(), 'app/api/bookings/create/route.ts'),
      'utf8'
    );

    expect(existsSync(confirmationModule)).toBe(false);
    expect(bookingRoute).not.toContain('booking-confirmation');
  });
});
