import { expect, test } from '@playwright/test';
import { generateButton, safeEmailHref, wrapEmailTemplate } from '../../lib/email/resend';
import { generateNewMessageHtml, messagesUrlFor } from '../../lib/email/new-message';
import { generateReviewRequestHtml, reviewUrlFor } from '../../lib/email/review-request';
import { disputeAdminAlertSubject, generateAdminAlertHtml } from '../../lib/email/dispute-notification';

const hostile = '<script>x</script>"><img src=x>';

test('button and unsubscribe links are escaped once and keep http(s) or mailto only', () => {
  const button = generateButton('Go', 'https://bossofclean.com/dashboard?a=1&b="2"');
  expect(button).toContain('href="https://bossofclean.com/dashboard?a=1&amp;b=&quot;2&quot;"');
  expect(button).not.toContain('&amp;amp;');

  expect(safeEmailHref('javascript:alert(1)')).toBe('#');
  expect(safeEmailHref('data:text/html,x')).toBe('#');
  expect(safeEmailHref(null)).toBe('#');
  expect(safeEmailHref('mailto:admin@bossofclean.com')).toBe('mailto:admin@bossofclean.com');

  const wrapped = wrapEmailTemplate('<p>x</p>', {
    includeUnsubscribe: true,
    unsubscribeUrl: 'https://bossofclean.com/unsubscribe?token=a&type=b',
  });
  expect(wrapped).toContain('href="https://bossofclean.com/unsubscribe?token=a&amp;type=b"');

  const blocked = wrapEmailTemplate('<p>x</p>', { includeUnsubscribe: true, unsubscribeUrl: 'javascript:alert(1)' });
  expect(blocked).not.toContain('javascript:');
});

test('message and review links encode the id as one path segment', () => {
  const messageUrl = messagesUrlFor('abc/../x?y=1#z');
  expect(messageUrl).toMatch(/\/dashboard\/messages\/abc%2F\.\.%2Fx%3Fy%3D1%23z$/);

  const reviewUrl = reviewUrlFor(hostile);
  expect(reviewUrl).not.toContain('<');
  expect(reviewUrl).not.toContain('"');

  const messageHtml = generateNewMessageHtml(
    {
      recipientEmail: 'pro@example.test', recipientName: 'Pro', senderName: 'Customer',
      messagePreview: 'Hello', conversationId: hostile,
    } as Parameters<typeof generateNewMessageHtml>[0],
    messagesUrlFor(hostile),
  );
  expect(messageHtml).not.toContain('<script');
  expect(messageHtml).not.toContain('<img');

  const reviewHtml = generateReviewRequestHtml(
    {
      customerEmail: 'customer@example.test', customerName: 'Customer', businessName: 'Pro',
      serviceType: 'deep_cleaning', bookingDate: 'Jan 5', bookingId: hostile,
    } as Parameters<typeof generateReviewRequestHtml>[0],
    reviewUrlFor(hostile),
  );
  expect(reviewHtml).not.toContain('<script');
  expect(reviewHtml).not.toContain('<img');
});

test('dispute admin alert escapes the body and strips line breaks from the subject', () => {
  const data = {
    disputeId: hostile, cleanerName: `Acme${hostile}\r\nBcc: x@example.test`, cleanerEmail: hostile,
    cleanerId: 'pro-1', amount: 3000, currency: 'usd', reason: hostile, chargeId: hostile,
  };

  const subject = disputeAdminAlertSubject(data);
  expect(subject).not.toMatch(/[\r\n]/);
  expect(subject).toContain('($30.00)');

  const html = generateAdminAlertHtml(data);
  expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
});
