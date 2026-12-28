/**
 * Instant booking is switched off site-wide. Customers reach pros through
 * quote requests, and every instant-booking entry point reads this flag.
 */
export const INSTANT_BOOKING_ENABLED = false;

export const INSTANT_BOOKING_OFF_NOTE =
  'Instant booking is switched off for now. Customers reach you through quote requests.';

/** True only when instant booking is on site-wide and the pro has it on. */
export function canInstantBook(proSetting: boolean | null | undefined): boolean {
  return INSTANT_BOOKING_ENABLED && proSetting === true;
}
