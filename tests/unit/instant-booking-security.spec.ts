import { expect, test } from '@playwright/test';
import { canCreateInstantBooking } from '../../lib/bookings/instant-booking';
import { generateCleanerNotificationHtml, type BookingConfirmationData } from '../../lib/email/booking-confirmation';

const booking: BookingConfirmationData = {
  bookingId: 'booking-123',
  customerName: 'Alicia Customer',
  customerEmail: 'alicia@example.test',
  cleanerEmail: 'pro@example.test',
  businessName: 'Clean Co',
  serviceType: 'deep_cleaning',
  propertyType: 'home',
  bedrooms: 3,
  bathrooms: 2,
  bookingDate: '2026-12-15',
  startTime: '10:00',
  endTime: '12:00',
  address: '123 Private Lane',
  estimatedPrice: 200,
  estimatedHours: 2,
  specialInstructions: '<img src=x onerror=alert(1)> gate code 1234',
};

test('instant booking is denied even when a pro profile forces its enabled flag', () => {
  expect(canCreateInstantBooking(false)).toBe(false);
  expect(canCreateInstantBooking(true)).toBe(false);
});

test('cleaner booking email omits customer identity, address, and instructions', () => {
  const html = generateCleanerNotificationHtml(booking);

  expect(html).not.toContain(booking.customerName);
  expect(html).not.toContain(booking.customerEmail);
  expect(html).not.toContain(booking.address);
  expect(html).not.toContain('gate code 1234');
  expect(html).not.toContain('<img src=x');
  expect(html).toContain('required paid introduction');
});
