/**
 * Instant bookings are intentionally unavailable until they can be released
 * through the same paid-introduction flow as quote bookings. This check lives
 * on the server so a client cannot bypass it by forcing a pro's profile flag.
 */
export function canCreateInstantBooking(_cleanerHasInstantBookingEnabled: boolean): boolean {
  return false;
}
