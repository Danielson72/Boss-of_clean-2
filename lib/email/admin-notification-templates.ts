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
