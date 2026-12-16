/**
 * Direct booking bypasses the paid lead-unlock flow. It is intentionally
 * disabled until a replacement can keep contact details behind that gate.
 */
export const INSTANT_BOOKING_UNAVAILABLE_ERROR =
  'Instant booking is unavailable. Please request a quote instead.';

/**
 * The persisted pro preference is not an authorization mechanism. Keeping the
 * parameter documents that even a forced `instant_booking = true` cannot make
 * the server accept a direct booking.
 */
export function isInstantBookingAllowed(_proInstantBookingEnabled: boolean): boolean {
  return false;
}
