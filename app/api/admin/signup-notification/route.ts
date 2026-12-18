import { NextResponse } from 'next/server';
import { sendResendEmail, ALERTS_FROM } from '@/lib/email/resend';
import { generateSignupAdminEmailHtml, signupAdminEmailSubject } from '@/lib/email/admin-notification-templates';
import { createLogger } from '@/lib/utils/logger';

const logger = createLogger({ file: 'api/admin/signup-notification' });

const ADMIN_EMAIL = 'admin@bossofclean.com';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { email, fullName, role, businessName, phone, zipCode } = body;

    if (!email || !role) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const roleLabel = role === 'cleaner' ? '🧹 Pro Cleaner' : '🏠 Customer';
    const subject = signupAdminEmailSubject(roleLabel, fullName, email);
    const html = generateSignupAdminEmailHtml({ email, fullName, roleLabel, businessName, phone, zipCode });

    const result = await sendResendEmail({
      to: ADMIN_EMAIL,
      subject,
      html,
      from: ALERTS_FROM,
    });

    if (!result.success) {
      logger.error('Failed to send admin signup notification', { email, role }, result.error);
      return NextResponse.json({ error: 'Failed to send notification' }, { status: 500 });
    }

    logger.info('Admin signup notification sent', { email, role, emailId: result.id });
    return NextResponse.json({ success: true });

  } catch (error) {
    logger.error('Admin signup notification error', {}, error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
