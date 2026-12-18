import { NextResponse } from 'next/server';
import { sendResendEmail, ALERTS_FROM } from '@/lib/email/resend';
import { documentUploadAdminEmailSubject, generateDocumentUploadAdminEmailHtml } from '@/lib/email/admin-notification-templates';
import { createLogger } from '@/lib/utils/logger';

const logger = createLogger({ file: 'api/admin/document-upload-notification' });

const ADMIN_EMAIL = 'admin@bossofclean.com';

const DOC_TYPE_LABELS: Record<string, string> = {
  license: 'Business License',
  insurance: 'Liability Insurance',
  id_photo: 'Photo ID',
  background_check: 'Background Check',
  certification: 'Certification',
  other: 'Other Document',
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { businessName, documentType, cleanerEmail, documentId } = body;

    if (!businessName || !documentType) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const prettyType = DOC_TYPE_LABELS[documentType] ?? documentType;
    const subject = documentUploadAdminEmailSubject(businessName, prettyType);
    const html = generateDocumentUploadAdminEmailHtml({ businessName, prettyType, cleanerEmail, documentId });

    const result = await sendResendEmail({
      to: ADMIN_EMAIL,
      subject,
      html,
      from: ALERTS_FROM,
    });

    if (!result.success) {
      logger.error('Failed to send admin doc upload notification', { businessName, documentType }, result.error);
      return NextResponse.json({ error: 'Failed to send notification' }, { status: 500 });
    }

    logger.info('Admin doc upload notification sent', { businessName, documentType, emailId: result.id });
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('Admin doc upload notification error', {}, error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
