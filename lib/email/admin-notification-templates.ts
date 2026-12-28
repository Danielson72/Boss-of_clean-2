import { escapeHtml, generateInfoBox, stripHeaderNewlines, wrapEmailTemplate } from './resend';

const contactSubjectLabels: Record<string, string> = {
  general: 'General Inquiry',
  list_business: 'List My Business',
  customer_support: 'Customer Support',
  partnership: 'Partnership',
  other: 'Other',
};

export function getContactSubjectLabel(subject: string): string {
  return contactSubjectLabels[subject] || subject;
}

export function generateContactAdminEmailHtml(data: {
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
}): string {
  const subjectLabel = getContactSubjectLabel(data.subject);
  const infoItems = [
    { label: 'Name', value: escapeHtml(data.name) },
    { label: 'Email', value: escapeHtml(data.email) },
    ...(data.phone ? [{ label: 'Phone', value: escapeHtml(data.phone) }] : []),
    { label: 'Subject', value: escapeHtml(subjectLabel) },
  ];

  return wrapEmailTemplate(`
    <h2 style="color: #111827; font-size: 20px; margin: 0 0 16px 0;">New Contact Form Submission</h2>
    ${generateInfoBox(infoItems)}
    <div style="background: #f9fafb; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <p style="margin: 0 0 8px 0; font-weight: 600; color: #374151;">Message:</p>
      <p style="margin: 0; color: #4b5563; white-space: pre-wrap;">${escapeHtml(data.message)}</p>
    </div>
  `);
}

export function generateCustomerConfirmationHtml(data: {
  name: string;
  subject: string;
  message: string;
}): string {
  const name = escapeHtml(data.name);
  const subjectLabel = escapeHtml(getContactSubjectLabel(data.subject));
  const message = escapeHtml(data.message);

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background-color: #f3f4f6;">
      <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <div style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%); color: white; padding: 24px; border-radius: 12px 12px 0 0; text-align: center;">
          <h1 style="margin: 0; font-size: 28px; font-weight: bold;">Boss of Clean</h1>
          <p style="margin: 8px 0 0 0; opacity: 0.9; font-size: 14px; color: #FF5F1F;">Purrfection is our Standard</p>
        </div>
        <div style="background: white; padding: 32px; border-radius: 0 0 12px 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.05);">
          <p style="color: #111827; font-size: 16px; margin: 0 0 16px 0;">Hi ${name},</p>
          <p style="color: #4b5563; font-size: 16px; line-height: 1.6; margin: 0 0 24px 0;">Thank you for reaching out to Boss of Clean! We've received your message and our team will get back to you within 24 hours.</p>
          <p style="color: #374151; font-size: 14px; font-weight: 600; margin: 0 0 12px 0;">Here's a summary of what you sent us:</p>
          <div style="background: #f9fafb; border-left: 4px solid #FF5F1F; border-radius: 0 8px 8px 0; padding: 16px; margin: 0 0 24px 0;">
            <p style="margin: 0 0 8px 0; color: #6b7280; font-size: 13px;"><strong>Subject:</strong> ${subjectLabel}</p>
            <p style="margin: 0; color: #6b7280; font-size: 13px;"><strong>Message:</strong></p>
            <p style="margin: 8px 0 0 0; color: #374151; font-size: 14px; white-space: pre-wrap;">${message}</p>
          </div>
          <div style="border-top: 1px solid #e5e7eb; padding-top: 20px; margin-top: 24px;">
            <p style="color: #4b5563; font-size: 14px; margin: 0 0 4px 0;">If you need anything else, just reply to this email or reach us at</p>
            <a href="mailto:admin@bossofclean.com" style="color: #FF5F1F; font-size: 18px; font-weight: 700; text-decoration: none;">admin@bossofclean.com</a>
          </div>
        </div>
        <div style="text-align: center; padding: 24px; color: #9ca3af; font-size: 12px;">
          <p style="margin: 0 0 4px 0; color: #FF5F1F; font-weight: 600;">Purrfection is our Standard</p>
          <p style="margin: 0;"><a href="https://bossofclean.com" style="color: #6b7280; text-decoration: none;">bossofclean.com</a></p>
        </div>
      </div>
    </body>
    </html>
  `;
}

export function contactAdminEmailSubject(subject: string, name: string): string {
  const subjectLabel = getContactSubjectLabel(subject);
  return `[Contact Form] ${stripHeaderNewlines(subjectLabel)} — ${stripHeaderNewlines(name)}`;
}

export function generateSignupAdminEmailHtml(data: {
  email: string;
  fullName?: string;
  roleLabel: string;
  businessName?: string;
  phone?: string;
  zipCode?: string;
}): string {
  const infoItems = [
    { label: 'Email', value: escapeHtml(data.email) },
    { label: 'Name', value: escapeHtml(data.fullName || 'Not provided') },
    { label: 'Role', value: data.roleLabel },
  ];
  if (data.roleLabel === '🧹 Pro Cleaner') {
    infoItems.push(
      { label: 'Business Name', value: escapeHtml(data.businessName || 'Not provided') },
      { label: 'Phone', value: escapeHtml(data.phone || 'Not provided') },
      { label: 'Zip Code', value: escapeHtml(data.zipCode || 'Not provided') },
    );
  }

  return wrapEmailTemplate(`
    <h2 style="color: #1e40af; margin: 0 0 16px 0;">New Account Signup! 🎉</h2>
    <p style="color: #374151; margin: 0 0 16px 0;">A new <strong>${data.roleLabel}</strong> just signed up on Boss of Clean.</p>
    ${generateInfoBox(infoItems)}
    <p style="color: #374151; margin: 16px 0 0 0;"><a href="https://bossofclean.com/dashboard/admin" style="color: #2563eb; text-decoration: underline;">View in Admin Dashboard →</a></p>
  `);
}

export function signupAdminEmailSubject(roleLabel: string, fullName?: string, email?: string): string {
  return `New ${roleLabel} Signup: ${stripHeaderNewlines(fullName || email)}`;
}

export function generateDocumentUploadAdminEmailHtml(data: {
  businessName: string;
  prettyType: string;
  cleanerEmail?: string;
  documentId?: string;
}): string {
  const infoItems = [
    { label: 'Business', value: escapeHtml(data.businessName) },
    { label: 'Document Type', value: escapeHtml(data.prettyType) },
    { label: 'Cleaner Email', value: escapeHtml(data.cleanerEmail || 'Not provided') },
  ];
  if (data.documentId) infoItems.push({ label: 'Document ID', value: escapeHtml(data.documentId) });

  return wrapEmailTemplate(`
    <h2 style="color: #1e40af; margin: 0 0 16px 0;">New Document Awaiting Review 📄</h2>
    <p style="color: #374151; margin: 0 0 16px 0;">A pro just uploaded a verification document on Boss of Clean.</p>
    ${generateInfoBox(infoItems)}
    <p style="color: #374151; margin: 16px 0 0 0;"><a href="https://bossofclean.com/dashboard/admin/pros/documents" style="color: #2563eb; text-decoration: underline;">Review in Admin Dashboard →</a></p>
  `);
}

export function documentUploadAdminEmailSubject(businessName: string, prettyType: string): string {
  return `New Document Uploaded: ${stripHeaderNewlines(businessName)} — ${stripHeaderNewlines(prettyType)}`;
}
