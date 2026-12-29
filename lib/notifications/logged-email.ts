import { createHash, randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SendEmailResult } from '@/lib/email/resend';
import { createLogger } from '@/lib/utils/logger';

// One transactional email, sent and recorded. The caller awaits this before it
// returns its response: on Netlify a function is frozen once the response is
// sent, so a fire-and-forget send can be dropped with nothing recorded (the
// 2026-09-16 new-lead incident; see lib/notifications/new-lead.ts).
//
// Recording, by stable event identity (dedupe_hash):
// - The row is written first as 'queued' with a note: the outcome is not yet
//   known. It becomes 'dispatched' (Resend accepted it, with its id) or
//   'failed' (Resend refused it, with its reason). A send that times out stays
//   'queued' with "outcome unknown": that is an indeterminate result, not a
//   confirmed failure.
// - A late answer from Resend or a late row insert still updates the row if the
//   function is still running (best effort; Netlify may freeze it first).
// - Reconciliation: the next send of the same event finds the 'queued' row and
//   reuses it, and sends with the same Resend idempotency key. Resend replays
//   the first accepted send's id instead of emailing twice (24-hour window), so
//   the row ends 'dispatched' with the real id. An event already 'dispatched'
//   in the last 24 hours is not sent again. The lookup is not atomic; the
//   idempotency key is what stops a double email.
// - Every step is caught and time limited, so this never throws and never holds
//   a request longer than the sum of the limits.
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

export const DEFAULT_LIMITS: LoggedEmailLimits = { logMs: 1500, sendMs: 4000 };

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

/** 'unknown': the send timed out, so it may or may not have been accepted. */
export type LoggedEmailOutcome = 'dispatched' | 'failed' | 'unknown' | 'duplicate';

const WINDOW_MS = 24 * 60 * 60 * 1000;
export const UNKNOWN_NOTE = 'Outcome unknown: the send did not answer in time. A retry of this event reuses the same idempotency key.';
const PENDING_NOTE = 'Outcome not recorded yet; check server logs before retrying.';

const TIMED_OUT = Symbol('timed out');

/** Race work against a limit, keeping the original promise for a late answer. */
function race<T>(ms: number, work: () => PromiseLike<T>): { first: Promise<T | typeof TIMED_OUT>; late: Promise<T> } {
  const late = Promise.resolve().then(work);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const first = Promise.race([
    late,
    new Promise<typeof TIMED_OUT>((r) => {
      timer = setTimeout(() => r(TIMED_OUT), ms);
    }),
  ]).finally(() => timer && clearTimeout(timer));
  late.catch(() => {}); // a late rejection is handled where it matters
  return { first, late };
}

function hourBucket(d: Date): string {
  const b = new Date(d);
  b.setUTCMinutes(0, 0, 0);
  return b.toISOString();
}

export function loggedEmailKey(input: Pick<LoggedEmailInput, 'eventType' | 'quoteRequestId' | 'recipientId' | 'to' | 'dedupeParts'>): string {
  return createHash('sha256')
    .update(
      [input.eventType, input.quoteRequestId ?? '', input.recipientId ?? input.to, 'email', ...(input.dedupeParts ?? [])].join('|')
    )
    .digest('hex');
}

type Patch = Record<string, unknown>;

function fromStatesFor(result: SendEmailResult): string[] {
  // A confirmed acceptance may settle an unknown or failed row; a failure may
  // only settle an unknown one.
  return result.success ? ['queued', 'failed'] : ['queued'];
}

function patchFor(result: SendEmailResult, at: string): Patch {
  return result.success
    ? { delivery_state: 'dispatched', dispatched_at: at, provider_message_id: result.id ?? null, failed_at: null, provider_response_raw: null }
    : { delivery_state: 'failed', failed_at: at, provider_response_raw: { error: result.error ?? 'unknown' } };
}

export async function sendLoggedEmail(input: LoggedEmailInput): Promise<LoggedEmailOutcome> {
  const now = input.now ?? (() => new Date());
  const limits = { ...DEFAULT_LIMITS, ...input.limits };
  const dedupeHash = loggedEmailKey(input);
  const idempotencyKey = `${input.eventType}/${dedupeHash}`;
  const ctx = { function: 'sendLoggedEmail', eventType: input.eventType };

  // Every update names the states it may move the row from, so a write that
  // lands late (after its time limit) can never undo a newer, confirmed outcome:
  // nothing moves a row out of 'dispatched'.
  const update = async (id: string, patch: Patch, what: string, from: string[]) => {
    try {
      const r = race(limits.logMs, () =>
        input.admin.from('notification_logs').update(patch).eq('id', id).in('delivery_state', from)
      );
      const res = await r.first;
      if (res === TIMED_OUT) throw new Error(`${what} timed out after ${limits.logMs} ms`);
      if ((res as { error: unknown }).error) throw (res as { error: unknown }).error;
    } catch (err) {
      logger.error(`Failed to ${what}`, { ...ctx, logId: id }, err);
    }
  };

  let logId: string | null = null;
  let lateInsert: Promise<string | null> | null = null;

  if (input.recipientId) {
    // 1. Earlier record of this same event?
    try {
      const since = new Date(now().getTime() - WINDOW_MS).toISOString();
      const r = race(limits.logMs, () =>
        input.admin
          .from('notification_logs')
          .select('id, delivery_state')
          .eq('dedupe_hash', dedupeHash)
          .in('delivery_state', ['dispatched', 'queued'])
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(5)
      );
      const res = await r.first;
      if (res === TIMED_OUT) throw new Error(`duplicate check timed out after ${limits.logMs} ms`);
      const { data, error } = res as { data: { id: string; delivery_state: string }[] | null; error: unknown };
      if (error) throw error;
      if ((data ?? []).some((row) => row.delivery_state === 'dispatched')) {
        logger.info('Email already dispatched for this event; not sent again', ctx);
        return 'duplicate';
      }
      const pending = (data ?? []).find((row) => row.delivery_state === 'queued');
      if (pending) {
        logId = pending.id; // reconcile this row instead of adding another
        logger.info('Reusing an unresolved record for this event', { ...ctx, logId });
      }
    } catch (err) {
      logger.error('Duplicate check failed; sending with the idempotency key', ctx, err);
    }

    // 2. New record, unless one is being reconciled.
    if (!logId) {
      const ts = now();
      const r = race(limits.logMs, () =>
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
            delivery_state: 'queued',
            provider_response_raw: { note: PENDING_NOTE },
          })
          .select('id')
          .single()
      );
      const idOf = (res: unknown): string | null => {
        const { data, error } = (res ?? {}) as { data?: { id?: string } | null; error?: unknown };
        if (error) throw error;
        return data?.id ?? null;
      };
      try {
        const res = await r.first;
        if (res === TIMED_OUT) {
          logger.error('Log insert timed out; sending anyway', ctx);
          lateInsert = r.late.then(idOf).catch(() => null);
        } else {
          logId = idOf(res);
          if (!logId) logger.error('Log insert returned no row; sending anyway', ctx);
        }
      } catch (err) {
        logger.error('Failed to write notification_logs row; sending anyway', ctx, err);
      }
    }
  } else {
    logger.warn('Email sent without a delivery record: recipient id unknown', ctx);
  }

  // 3. Send.
  const s = race(limits.sendMs, () => input.send({ idempotencyKey }));
  let result: SendEmailResult | null;
  try {
    const res = await s.first;
    result = res === TIMED_OUT ? null : res;
  } catch (err) {
    result = { success: false, error: err instanceof Error ? err.message : String(err) };
  }

  // 4. Record. A late Resend answer or late insert still lands if it can.
  const settle = async (final: SendEmailResult) => {
    const at = now().toISOString();
    if (logId) return update(logId, patchFor(final, at), 'update notification_logs state', fromStatesFor(final));
    if (lateInsert) {
      const id = await lateInsert;
      if (id) return update(id, patchFor(final, at), 'update late notification_logs row', fromStatesFor(final));
    }
  };

  if (result === null) {
    logger.error('Email send timed out; outcome unknown', ctx);
    if (logId) await update(logId, { provider_response_raw: { note: UNKNOWN_NOTE } }, 'mark outcome unknown', ['queued']);
    void s.late
      .then((late) => settle(late), (err) => settle({ success: false, error: err instanceof Error ? err.message : String(err) }))
      .catch(() => {});
    return 'unknown';
  }

  if (!result.success) logger.error('Email send failed', { ...ctx, error: result.error });
  if (logId || lateInsert) {
    if (logId) await settle(result);
    else void settle(result).catch(() => {});
  }
  return result.success ? 'dispatched' : 'failed';
}
