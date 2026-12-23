export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createLogger } from '@/lib/utils/logger';
import { sendResendEmail, ALERTS_FROM } from '@/lib/email/resend';
import { contactAdminEmailSubject, generateContactAdminEmailHtml, generateCustomerConfirmationHtml } from '@/lib/email/admin-notification-templates';

const logger = createLogger({ file: 'api/contact/route' });

const ADMIN_EMAIL = 'admin@bossofclean.com';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, email, subject, message } = body;

    if (!name || !email || !subject || !message) {
      return NextResponse.json(
        { error: 'Name, email, subject, and message are required' },
        { status: 400 }
      );
    }

    // 1. Save to database FIRST (before attempting email)
    const supabase = createServiceRoleClient();
    const { error: dbError } = await supabase
      .from('contact_submissions')
      .insert({
        name: name.trim(),
        email: email.trim(),
        phone: body.phone?.trim() || null,
        subject,
        message: message.trim(),
      });

    if (dbError) {
      logger.error('Failed to save contact submission', { function: 'POST' }, dbError);
      return NextResponse.json(
        { error: 'Failed to save your message. Please try again.' },
        { status: 500 }
      );
    }

    logger.info('Contact submission saved', { function: 'POST', email, subject });

    // 2. Send notification email to admin (non-blocking — DB save already succeeded)
    try {
      await sendResendEmail({
        to: ADMIN_EMAIL,
        subject: contactAdminEmailSubject(subject, name),
        html: generateContactAdminEmailHtml({ name, email, phone: body.phone, subject, message }),
        replyTo: email,
        from: ALERTS_FROM,
      });
    } catch (emailErr) {
      // Email failure is non-critical — submission is already saved
      logger.error('Failed to send admin notification email', { function: 'POST' }, emailErr);
    }

    // 3. Send confirmation email to customer
    try {
      const customerHtml = generateCustomerConfirmationHtml({ name, subject, message });

      await sendResendEmail({
        to: email,
        subject: 'We received your message — Boss of Clean',
        html: customerHtml,
        from: 'Boss of Clean <no-reply@bossofclean.com>',
      });
    } catch (customerEmailErr) {
      logger.error('Failed to send customer confirmation email', { function: 'POST', email }, customerEmailErr);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    logger.error('Contact form error', { function: 'POST' }, err);
    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    );
  }
}
