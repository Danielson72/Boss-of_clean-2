/**
 * Booking Confirmation Email Service
 *
 * Sends confirmation emails to both customers and cleaners
 * when an instant booking is created.
 */

import { createLogger } from '../utils/logger';
import { sendResendEmail, wrapEmailTemplate, generateButton, generateInfoBox, escapeHtml, DEFAULT_FROM } from './resend';

const logger = createLogger({ file: 'lib/email/booking-confirmation' });
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://bossofclean.com';

export interface BookingConfirmationData {
  bookingId: string;
  customerName: string;
  customerEmail: string;
  cleanerEmail: string;
  businessName: string;
  serviceType: string;
  propertyType: string;
  bedrooms: number;
  bathrooms: number;
  bookingDate: string;
  startTime: string;
  endTime: string;
  address: string;
  estimatedPrice: number;
  estimatedHours: number;
  specialInstructions?: string;
}

/**
 * Generate customer confirmation email HTML
 */
export function generateCustomerConfirmationHtml(data: BookingConfirmationData): string {
  const serviceType = escapeHtml(data.serviceType?.replace(/_/g, ' ') || 'service');
  const businessName = escapeHtml(data.businessName);
  const specialInstructions = data.specialInstructions && escapeHtml(data.specialInstructions);
  const content = `
    <h2 style="color: #111827; font-size: 24px; margin: 0 0 8px 0;">Booking Confirmed!</h2>
    <p style="color: #6b7280; font-size: 16px; margin-bottom: 24px;">
      Hi ${escapeHtml(data.customerName)}, your ${serviceType} has been scheduled with <strong>${businessName}</strong>.
    </p>

    ${generateInfoBox([
      { label: 'Service', value: serviceType },
      { label: 'Date', value: escapeHtml(data.bookingDate) },
      { label: 'Time', value: escapeHtml(`${data.startTime} - ${data.endTime}`) },
      { label: 'Address', value: escapeHtml(data.address) },
      { label: 'Property', value: escapeHtml(`${data.propertyType} (${data.bedrooms} bed, ${data.bathrooms} bath)`) },
      { label: 'Estimated Price', value: escapeHtml(`$${data.estimatedPrice}`) },
    ])}

    ${specialInstructions ? `
      <div style="background: #fef3c7; border-radius: 8px; padding: 16px; margin: 20px 0; border-left: 4px solid #f59e0b;">
        <p style="margin: 0; font-weight: 600; color: #92400e;">Special Instructions:</p>
        <p style="margin: 8px 0 0 0; color: #78350f;">${specialInstructions}</p>
      </div>
    ` : ''}

    ${generateButton('View Booking Details', `${BASE_URL}/dashboard/customer/bookings/${data.bookingId}`)}

    <p style="color: #6b7280; font-size: 14px; margin-top: 24px;">
      Need to make changes? You can manage your booking from your dashboard or contact ${businessName} directly.
    </p>
  `;

  return wrapEmailTemplate(content);
}

/**
 * Generate cleaner notification email HTML
 */
export function generateCleanerNotificationHtml(data: BookingConfirmationData): string {
  const serviceType = escapeHtml(data.serviceType.replace(/_/g, ' '));
  const content = `
    <h2 style="color: #111827; font-size: 24px; margin: 0 0 8px 0;">New Booking!</h2>
    <p style="color: #6b7280; font-size: 16px; margin-bottom: 24px;">
      A customer has booked your services. Contact details remain unavailable until the lead is unlocked.
    </p>

    ${generateInfoBox([
      { label: 'Service', value: serviceType },
      { label: 'Date', value: escapeHtml(data.bookingDate) },
      { label: 'Time', value: escapeHtml(`${data.startTime} - ${data.endTime}`) },
      { label: 'Property', value: escapeHtml(`${data.propertyType} (${data.bedrooms} bed, ${data.bathrooms} bath)`) },
      { label: 'Estimated Hours', value: escapeHtml(`${data.estimatedHours} hours`) },
      { label: 'Estimated Price', value: escapeHtml(`$${data.estimatedPrice}`) },
    ])}

    ${generateButton('View Booking Details', `${BASE_URL}/dashboard/pro/bookings/${data.bookingId}`)}

    <p style="color: #6b7280; font-size: 14px; margin-top: 24px;">
      Open your dashboard to manage the booking after the lead is unlocked.
    </p>
  `;

  return wrapEmailTemplate(content);
}

/**
 * Send booking confirmation to customer
 */
export async function sendBookingConfirmationToCustomer(
  data: BookingConfirmationData
): Promise<boolean> {
  logger.info('Sending booking confirmation to customer', {
    function: 'sendBookingConfirmationToCustomer',
    bookingId: data.bookingId,
  });

  const result = await sendResendEmail({
    to: data.customerEmail,
    subject: `Booking Confirmed with ${data.businessName}!`,
    html: generateCustomerConfirmationHtml(data),
  });

  return result.success;
}

/**
 * Send booking notification to cleaner
 */
export async function sendBookingNotificationToCleaner(
  data: BookingConfirmationData
): Promise<boolean> {
  logger.info('Sending booking notification to cleaner', {
    function: 'sendBookingNotificationToCleaner',
    bookingId: data.bookingId,
  });

  const result = await sendResendEmail({
    to: data.cleanerEmail,
    subject: `New Booking from ${data.customerName}!`,
    html: generateCleanerNotificationHtml(data),
  });

  return result.success;
}

/**
 * Send both confirmation emails for a new booking
 */
export async function sendBookingConfirmationEmails(
  data: BookingConfirmationData
): Promise<{ customerSent: boolean; cleanerSent: boolean }> {
  const [customerSent, cleanerSent] = await Promise.all([
    sendBookingConfirmationToCustomer(data),
    sendBookingNotificationToCleaner(data),
  ]);

  return { customerSent, cleanerSent };
}
