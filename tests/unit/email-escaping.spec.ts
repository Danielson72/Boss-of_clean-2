import { expect, test } from '@playwright/test';
import {
  generateNewLeadEmailHtml,
  generateQuoteAcceptedCustomerEmailHtml,
  generateQuoteAcceptedProEmailHtml,
  generateQuoteConfirmationEmailHtml,
  generateQuoteResponseEmailHtml,
} from '../../lib/email/notifications';
import { generateNewMessageHtml } from '../../lib/email/new-message';
import { generateReviewRequestHtml } from '../../lib/email/review-request';
import { stripHeaderNewlines } from '../../lib/email/resend';

const script = '<script>x</script>';
const image = '\"><img src=x>';
const payload = `${script}${image}`;

function expectEscaped(html: string) {
  expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
  expect(html).toContain('&quot;&gt;&lt;img src=x&gt;');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
}

test('escapes user-controlled values in notification email HTML', () => {
  expectEscaped(generateNewLeadEmailHtml({
    to: 'pro@example.test', businessName: payload, serviceType: payload,
    zipCode: payload, preferredDate: payload, leadId: 'lead-id',
  }));

  expectEscaped(generateQuoteResponseEmailHtml({
    to: 'customer@example.test', customerName: payload, businessName: payload,
    quoteAmount: 30, availabilityDate: payload, message: payload, quoteId: 'quote-id',
  }));

  expectEscaped(generateQuoteConfirmationEmailHtml({
    to: 'customer@example.test', customerName: payload, quoteId: 'quote-id', matchCount: 1,
  }));

  expectEscaped(generateQuoteAcceptedProEmailHtml({
    to: 'pro@example.test', businessName: payload, quoteAmount: 30, quoteId: 'quote-id',
  }));

  expectEscaped(generateQuoteAcceptedCustomerEmailHtml({
    to: 'customer@example.test', customerName: payload, businessName: payload, quoteAmount: 30,
  }));
});

test('escapes user-controlled values in message and review email HTML', () => {
  expectEscaped(generateNewMessageHtml({
    recipientEmail: 'customer@example.test', recipientName: payload, senderName: payload,
    messagePreview: payload, conversationId: 'conversation-id',
  }, 'https://example.test/messages'));

  expectEscaped(generateReviewRequestHtml({
    bookingId: 'booking-id', customerName: payload, customerEmail: 'customer@example.test',
    businessName: payload, serviceType: payload, bookingDate: payload,
  }, 'https://example.test/review'));
});

test('strips line breaks from email header values and tolerates missing ones', () => {
  expect(stripHeaderNewlines('Acme\r\nBcc: x@example.test')).toBe('AcmeBcc: x@example.test');
  expect(stripHeaderNewlines(null)).toBe('');
  expect(stripHeaderNewlines(undefined)).toBe('');
});
