import { expect, test } from '@playwright/test';
import { instantBookingUnavailableResponse, POST } from '../../app/api/bookings/create/route';

test.describe('instant booking endpoint', () => {
  test('returns 410 without creating a booking', async () => {
    const response = await POST();

    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toEqual({
      error: 'Instant booking is currently unavailable',
    });
  });

  test('uses the same unavailable response for all callers', async () => {
    const response = instantBookingUnavailableResponse();

    expect(response.status).toBe(410);
  });
});
