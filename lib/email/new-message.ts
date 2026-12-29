/**
 * New Message Email Notification Service
 *
 * Sends email notifications when a user receives a new message.
 */

import { createLogger } from '../utils/logger';
import { escapeHtml, stripHeaderNewlines, sendResendEmail, wrapEmailTemplate, generateButton, type SendEmailResult } from './resend';

const logger = createLogger({ file: 'lib/email/new-message' });
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://bossofclean.com';

export interface NewMessageEmailData {
  recipientEmail: string;
  recipientName: string;
  senderName: string;
  messagePreview: string;
  conversationId: string;
}

/**
 * Generate HTML for new message notification email
 */
/** Link to one conversation; the id is encoded as a single path segment. */
export function messagesUrlFor(conversationId: string): string {
  return `${BASE_URL}/dashboard/messages/${encodeURIComponent(conversationId)}`;
}

export function generateNewMessageHtml(
  data: NewMessageEmailData,
  messagesUrl: string
): string {
  const messagePreview = data.messagePreview.slice(0, 100);
  const content = `
    <h2 style="color: #111827; font-size: 24px; margin: 0 0 8px 0;">New Message</h2>
    <p style="color: #6b7280; font-size: 16px; margin-bottom: 24px;">
      Hi ${escapeHtml(data.recipientName)}, you have a new message from
      <strong>${escapeHtml(data.senderName)}</strong>.
    </p>

    <div style="background: #f9fafb; border-radius: 8px; padding: 16px; margin: 20px 0; border-left: 4px solid #FF5F1F;">
      <p style="color: #374151; font-size: 14px; margin: 0; font-style: italic;">
        "${escapeHtml(messagePreview)}${data.messagePreview.length >= 100 ? '...' : ''}"
      </p>
    </div>

    ${generateButton('View Message', messagesUrl)}

    <p style="color: #9ca3af; font-size: 14px; text-align: center; margin-top: 24px;">
      Reply directly on our platform to keep your conversation in one place.
    </p>
  `;

  return wrapEmailTemplate(content);
}

/**
 * Send a new message notification email
 */
export async function sendNewMessageEmailResult(
  data: NewMessageEmailData,
  opts: { idempotencyKey?: string } = {}
): Promise<SendEmailResult> {
  const messagesUrl = messagesUrlFor(data.conversationId);

  logger.info('Sending new message notification', {
    function: 'sendNewMessageEmail',
    to: data.recipientEmail,
    conversationId: data.conversationId,
  });

  return sendResendEmail({
    idempotencyKey: opts.idempotencyKey,
    to: data.recipientEmail,
    subject: `New message from ${stripHeaderNewlines(data.senderName)}`,
    html: generateNewMessageHtml(data, messagesUrl),
  });
}

export async function sendNewMessageEmail(data: NewMessageEmailData): Promise<boolean> {
  return (await sendNewMessageEmailResult(data)).success;
}
