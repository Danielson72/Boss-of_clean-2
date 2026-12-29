import { createHash, randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SendEmailResult } from '@/lib/email/resend';
import { createLogger } from '@/lib/utils/logger';

// One transactional email, sent and recorded. The caller awaits this before it
// returns its response: on Netlify a function is frozen once the response is
// sent, so a fire-and-forget send can be dropped with nothing recorded (the
// 2026-09-16 new-lead incident; see lib/notifications/new-lead.ts).
//
// A notification_logs row is written first in a pessimistic "failed" state,
// then updated with the real outcome, so a crash between the two still leaves
// a record. Logging problems never block or fail the send itself.
// Free of Next.js imports so it can be tested with fake clients.

const logger = createLogger({ file: 'lib/notifications/logged-email' });

export type LoggedEmailEvent = 'quote_response' | 'quote_accepted_pro' | 'quote_accepted_customer' | 'new_message';

export interface LoggedEmailInput {
  /** Service-role client: notification_logs is written for another user. */
  admin: SupabaseClient;
  eventType: LoggedEmailEvent;
  recipientId: string | null | undefined;
  recipientRole: 'cleaner' | 'customer' | 'admin';
  to: string;
  quoteRequestId?: string | null;
  /** Extra parts that make this send distinct, such as a message id. */
  dedupeParts?: string[];
  send: () => Promise<boolean | SendEmailResult>;
  now?: () => Date;
}

export type LoggedEmailOutcome = 'dispatched' | 'failed';

function hourBucket(d: Date): string {
  const b = new Date(d);
  b.setUTCMinutes(0, 0, 0);
  return b.toISOString();
}

function asResult(r: boolean | SendEmailResult): SendEmailResult {
  return typeof r === 'boolean' ? { success: r, error: r ? undefined : 'Send failed' } : r;
}

export async function sendLoggedEmail(input: LoggedEmailInput): Promise<LoggedEmailOutcome> {
  const now = input.now ?? (() => new Date());
  const ts = now();
  let logId: string | null = null;

  if (input.recipientId) {
    const { data, error } = await input.admin
      .from('notification_logs')
      .insert({
        event_id: randomUUID(),
        event_type: input.eventType,
        quote_request_id: input.quoteRequestId ?? null,
        recipient_id: input.recipientId,
        recipient_role: input.recipientRole,
        recipient_channel: 'email',
        recipient_address: input.to,
        dedupe_hash: createHash('sha256')
          .update([input.eventType, input.quoteRequestId ?? '', input.recipientId, 'email', ...(input.dedupeParts ?? [])].join('|'))
          .digest('hex'),
        bucket_window_iso: hourBucket(ts),
        provider: 'resend',
        delivery_state: 'failed',
        failed_at: ts.toISOString(),
        provider_response_raw: { error: 'Dispatch outcome not recorded; check server logs before retrying.' },
      })
      .select('id')
      .single();
    if (error || !data) {
      logger.error('Failed to write notification_logs row', { function: 'sendLoggedEmail', eventType: input.eventType }, error);
    } else {
      logId = (data as { id: string }).id;
    }
  } else {
    logger.warn('Email sent without a delivery record: recipient id unknown', { function: 'sendLoggedEmail', eventType: input.eventType });
  }

  let result: SendEmailResult;
  try {
    result = asResult(await input.send());
  } catch (err) {
    result = { success: false, error: err instanceof Error ? err.message : String(err) };
  }
  if (!result.success) {
    logger.error('Email send failed', { function: 'sendLoggedEmail', eventType: input.eventType, error: result.error });
  }

  if (logId) {
    const doneAt = now().toISOString();
    try {
      const { error } = await input.admin
        .from('notification_logs')
        .update(
          result.success
            ? { delivery_state: 'dispatched', dispatched_at: doneAt, provider_message_id: result.id ?? null, failed_at: null, provider_response_raw: null }
            : { delivery_state: 'failed', failed_at: doneAt, provider_response_raw: { error: result.error ?? 'unknown' } }
        )
        .eq('id', logId);
      if (error) throw error;
    } catch (err) {
      logger.error('Failed to update notification_logs state', { function: 'sendLoggedEmail', logId }, err);
    }
  }

  return result.success ? 'dispatched' : 'failed';
}
