import { createHash, randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SendEmailResult } from '@/lib/email/resend';
import { createLogger } from '@/lib/utils/logger';

// One transactional email, sent and recorded. The caller awaits this before it
// returns its response: on Netlify a function is frozen once the response is
// sent, so a fire-and-forget send can be dropped with nothing recorded (the
// 2026-09-16 new-lead incident; see lib/notifications/new-lead.ts).
//
// - A notification_logs row is written first in a pessimistic "failed" state,
//   then updated with the real outcome, so a crash between the two still
//   leaves a record.
// - Every step has its own time limit and every error is caught: this never
//   throws and never holds a request longer than the sum of the limits, so a
//   business action that already succeeded can report success honestly.
// - The send carries a Resend idempotency key built from the event. Resend
//   drops a repeat with the same key for 24 hours, so a retry after a timeout
//   (when the first email may still arrive) cannot email the person twice.
//   The pre-send check for an earlier "dispatched" row is best effort only:
//   it is not atomic, which is why the key matters.
// "dispatched" means Resend accepted the email, not that it reached the inbox.
// Free of Next.js imports so it can be tested with fake clients.

const logger = createLogger({ file: 'lib/notifications/logged-email' });

export type LoggedEmailEvent = 'quote_response' | 'quote_accepted_pro' | 'quote_accepted_customer' | 'new_message';

export interface LoggedEmailLimits {
  /** Each notification_logs read or write. */
  logMs: number;
  /** The email send. */
  sendMs: number;
}

export const DEFAULT_LIMITS: LoggedEmailLimits = { logMs: 1500, sendMs: 4500 };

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
  send: (opts: { idempotencyKey: string }) => Promise<SendEmailResult>;
  now?: () => Date;
  limits?: Partial<LoggedEmailLimits>;
}

export type LoggedEmailOutcome = 'dispatched' | 'failed' | 'duplicate';

const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

class TimedOut extends Error {}

async function within<T>(ms: number, what: string, work: () => PromiseLike<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(work),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimedOut(`${what} timed out after ${ms} ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function hourBucket(d: Date): string {
  const b = new Date(d);
  b.setUTCMinutes(0, 0, 0);
  return b.toISOString();
}

export function loggedEmailKey(input: Pick<LoggedEmailInput, 'eventType' | 'quoteRequestId' | 'recipientId' | 'to' | 'dedupeParts'>): string {
  const hash = createHash('sha256')
    .update(
      [input.eventType, input.quoteRequestId ?? '', input.recipientId ?? input.to, 'email', ...(input.dedupeParts ?? [])].join('|')
    )
    .digest('hex');
  return hash;
}

export async function sendLoggedEmail(input: LoggedEmailInput): Promise<LoggedEmailOutcome> {
  const now = input.now ?? (() => new Date());
  const limits = { ...DEFAULT_LIMITS, ...input.limits };
  const dedupeHash = loggedEmailKey(input);
  const idempotencyKey = `${input.eventType}/${dedupeHash}`;
  const ctx = { function: 'sendLoggedEmail', eventType: input.eventType };
  let logId: string | null = null;

  if (input.recipientId) {
    // Best-effort repeat check (see header).
    try {
      const since = new Date(now().getTime() - DUPLICATE_WINDOW_MS).toISOString();
      const { data, error } = await within<{ data: unknown; error: unknown }>(limits.logMs, 'duplicate check', () =>
        input.admin
          .from('notification_logs')
          .select('id')
          .eq('dedupe_hash', dedupeHash)
          .eq('delivery_state', 'dispatched')
          .gte('created_at', since)
          .limit(1)
      );
      if (error) throw error;
      if (Array.isArray(data) && data.length > 0) {
        logger.info('Email already dispatched for this event; not sent again', ctx);
        return 'duplicate';
      }
    } catch (err) {
      logger.error('Duplicate check failed; sending with the idempotency key', ctx, err);
    }

    const ts = now();
    try {
      const { data, error } = await within<{ data: unknown; error: unknown }>(limits.logMs, 'log insert', () =>
        input.admin
          .from('notification_logs')
          .insert({
            event_id: randomUUID(),
            event_type: input.eventType,
            quote_request_id: input.quoteRequestId ?? null,
            recipient_id: input.recipientId,
            recipient_role: input.recipientRole,
            recipient_channel: 'email',
            recipient_address: input.to,
            dedupe_hash: dedupeHash,
            bucket_window_iso: hourBucket(ts),
            provider: 'resend',
            delivery_state: 'failed',
            failed_at: ts.toISOString(),
            provider_response_raw: { error: 'Dispatch outcome not recorded; check server logs before retrying.' },
          })
          .select('id')
          .single()
      );
      if (error || !data) throw error ?? new Error('Log insert returned no row');
      logId = (data as { id: string }).id;
    } catch (err) {
      logger.error('Failed to write notification_logs row; sending anyway', ctx, err);
    }
  } else {
    logger.warn('Email sent without a delivery record: recipient id unknown', ctx);
  }

  let result: SendEmailResult;
  try {
    result = await within(limits.sendMs, 'email send', () => input.send({ idempotencyKey }));
  } catch (err) {
    result = {
      success: false,
      error:
        err instanceof TimedOut
          ? `${err.message}; the email may still arrive, and a retry reuses the same idempotency key`
          : err instanceof Error
            ? err.message
            : String(err),
    };
  }
  if (!result.success) logger.error('Email send failed', { ...ctx, error: result.error });

  if (logId) {
    const doneAt = now().toISOString();
    try {
      const { error } = await within<{ error: unknown }>(limits.logMs, 'log update', () =>
        input.admin
          .from('notification_logs')
          .update(
            result.success
              ? { delivery_state: 'dispatched', dispatched_at: doneAt, provider_message_id: result.id ?? null, failed_at: null, provider_response_raw: null }
              : { delivery_state: 'failed', failed_at: doneAt, provider_response_raw: { error: result.error ?? 'unknown' } }
          )
          .eq('id', logId)
      );
      if (error) throw error;
    } catch (err) {
      logger.error('Failed to update notification_logs state', { ...ctx, logId }, err);
    }
  }

  return result.success ? 'dispatched' : 'failed';
}
