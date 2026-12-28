import { expect, test } from '@playwright/test';
import {
  contactAdminEmailSubject,
  documentUploadAdminEmailSubject,
  generateContactAdminEmailHtml,
  generateCustomerConfirmationHtml,
  generateDocumentUploadAdminEmailHtml,
  generateSignupAdminEmailHtml,
  signupAdminEmailSubject,
} from '../../lib/email/admin-notification-templates';

const payload = '<script>x</script>\"><img src=x>';

function expectEscaped(html: string) {
  expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
  expect(html).toContain('&quot;&gt;&lt;img src=x&gt;');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
}

test('escapes all contact form fields in the admin email', () => {
  expectEscaped(generateContactAdminEmailHtml({
    name: payload, email: payload, phone: payload, subject: payload, message: payload,
  }));
});

test('escapes customer-controlled values in contact confirmation email', () => {
  expectEscaped(generateCustomerConfirmationHtml({
    name: payload, subject: payload, message: payload,
  }));
});

test('escapes signup and document-upload fields in admin emails', () => {
  expectEscaped(generateSignupAdminEmailHtml({
    email: payload, fullName: payload, roleLabel: '🧹 Pro Cleaner', businessName: payload, phone: payload, zipCode: payload,
  }));
  expectEscaped(generateDocumentUploadAdminEmailHtml({
    businessName: payload, prettyType: payload, cleanerEmail: payload, documentId: payload,
  }));
});

test('removes CR and LF characters from admin email subjects', () => {
  expect(contactAdminEmailSubject('other\r\nBcc: injected@example.test', 'name\nInjected')).not.toMatch(/[\r\n]/);
  expect(signupAdminEmailSubject('Role', 'name\r\nInjected', 'email@example.test')).not.toMatch(/[\r\n]/);
  expect(documentUploadAdminEmailSubject('business\nInjected', 'type\rInjected')).not.toMatch(/[\r\n]/);
});
