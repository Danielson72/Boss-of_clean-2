import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loggedEmailKey, sendLoggedEmail } from '../../lib/notifications/logged-email';
import { settleWithin } from '../../lib/notifications/post-commit';
import { findRecentDuplicateMessage } from '../../lib/messages/recent-duplicate';
import * as n from '../../lib/email/notifications';
import * as m from '../../lib/email/new-message';

type Row = Record<string, unknown>;
type Mode = 'ok' | 'error' | 'reject' | 'hang';

const never = () => new Promise<never>(() => {});

function fakeAdmin(opts: { insert?: Mode; update?: Mode; select?: Mode; existing?: Row[]; updateDelayMs?: (patch: Row) => number } = {}) {
  const rows: Row[] = [...(opts.existing ?? [])];
  const calls: string[] = [];
  const run = async <T>(mode: Mode | undefined, value: () => T) => {
    if (mode === 'reject') throw new Error('network down');
    if (mode === 'hang') return never();
    if (mode === 'error') return { data: null, error: new Error('db error') };
    return value();
  };
  const client = {
    from(table: string) {
      expect(table).toBe('notification_logs');
      return {
        select() {
          const filters: Record<string, unknown> = {};
          const q = {
            eq(col: string, v: unknown) { filters[col] = v; return q; },
            in(col: string, vs: unknown[]) { filters[col] = { in: vs }; return q; },
            gte() { return q; },
            order() { return q; },
            limit: () => {
              calls.push('select');
              return run(opts.select, () => ({
                data: rows
                  .filter((r) =>
                    Object.entries(filters).every(([k, v]) =>
                      v && typeof v === 'object' && 'in' in (v as object) ? (v as { in: unknown[] }).in.includes(r[k]) : r[k] === v
                    )
                  )
                  .slice(0, 5),
                error: null,
              }));
            },
          };
          return q;
        },
        insert(row: Row) {
          return {
            select: () => ({
              single: () => {
                calls.push('insert');
                return run(opts.insert, () => {
                  const stored = { ...row, id: `log-${rows.length + 1}` };
                  rows.push(stored);
                  return { data: { id: stored.id }, error: null };
                });
              },
            }),
          };
        },
        update(patch: Row) {
          return {
            eq: (_c: string, id: string) => ({
              in: async (col: string, from: unknown[]) => {
                calls.push('update');
                const delay = opts.updateDelayMs?.(patch) ?? 0;
                if (delay) await new Promise((r) => setTimeout(r, delay));
                // The condition is checked when the write lands, as in the database.
                return run(opts.update, () => {
                  const r = rows.find((x) => x.id === id);
                  if (r && from.includes(r[col])) Object.assign(r, patch);
                  return { error: null };
                });
              },
            }),
          };
        },
      };
    },
  };
  return { admin: client as unknown as SupabaseClient, rows, calls };
}

const base = {
  eventType: 'quote_response' as const,
  recipientId: '11111111-1111-4111-8111-111111111111',
  recipientRole: 'customer' as const,
  to: 'customer@example.com',
  quoteRequestId: '22222222-2222-4222-8222-222222222222',
  now: () => new Date('2026-12-29T03:41:12Z'),
  limits: { logMs: 50, sendMs: 80 },
};

test.describe('sendLoggedEmail', () => {
  test('records first, sends with an idempotency key, then saves the provider id', async () => {
    const { admin, rows, calls } = fakeAdmin();
    let key = '';
    const outcome = await sendLoggedEmail({
      ...base,
      admin,
      send: async (o) => {
        key = o.idempotencyKey;
        expect(calls).toEqual(['select', 'insert']);
        return { success: true, id: 'resend-1' };
      },
    });
    expect(outcome).toBe('dispatched');
    expect(key).toBe(`quote_response/${loggedEmailKey(base)}`);
    expect(key.length).toBeLessThanOrEqual(256);
    expect(rows[0]).toMatchObject({
      event_type: 'quote_response',
      dedupe_hash: loggedEmailKey(base),
      delivery_state: 'dispatched',
      provider_message_id: 'resend-1',
      failed_at: null,
      bucket_window_iso: '2026-12-29T03:00:00.000Z',
    });
  });

  test('a failed send keeps the provider reason; a throwing send is caught', async () => {
    const one = fakeAdmin();
    expect(await sendLoggedEmail({ ...base, admin: one.admin, send: async () => ({ success: false, error: 'Invalid `to` field' }) })).toBe('failed');
    expect(one.rows[0].provider_response_raw).toEqual({ error: 'Invalid `to` field' });

    const two = fakeAdmin();
    expect(await sendLoggedEmail({ ...base, admin: two.admin, send: async () => { throw new Error('provider down'); } })).toBe('failed');
    expect(two.rows[0].provider_response_raw).toEqual({ error: 'provider down' });
  });

  test('a rejected, erroring or hanging log call never stops the email or throws', async () => {
    for (const mode of ['reject', 'error', 'hang'] as const) {
      for (const where of ['select', 'insert', 'update'] as const) {
        let sent = 0;
        const { admin } = fakeAdmin({ [where]: mode });
        const started = Date.now();
        const outcome = await sendLoggedEmail({ ...base, admin, send: async () => { sent += 1; return { success: true, id: 'x' }; } });
        expect(outcome, `${where} ${mode}`).toBe('dispatched');
        expect(sent).toBe(1);
        expect(Date.now() - started).toBeLessThan(1000);
      }
    }
  });

  test('a send that never answers is recorded as unknown, not as a failure', async () => {
    const { admin, rows } = fakeAdmin();
    const started = Date.now();
    expect(await sendLoggedEmail({ ...base, admin, send: never })).toBe('unknown');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(rows[0].delivery_state).toBe('queued');
    expect(String((rows[0].provider_response_raw as Row).note)).toContain('Outcome unknown');
  });

  test('a late acceptance after the time limit still lands on the row with its id', async () => {
    const { admin, rows } = fakeAdmin();
    let accept!: (r: { success: boolean; id: string }) => void;
    const send = () => new Promise<{ success: boolean; id: string }>((r) => { accept = r; });
    expect(await sendLoggedEmail({ ...base, admin, send })).toBe('unknown');
    accept({ success: true, id: 'resend-late' });
    await new Promise((r) => setTimeout(r, 20));
    expect(rows[0]).toMatchObject({ delivery_state: 'dispatched', provider_message_id: 'resend-late' });
  });

  test('a slow "outcome unknown" write landing after the late acceptance does not undo it', async () => {
    // Writes resolve in reverse order: the acceptance lands first, the stale note last.
    const { admin, rows } = fakeAdmin({ updateDelayMs: (patch) => ('delivery_state' in patch ? 0 : 75) });
    const send = () => new Promise<{ success: boolean; id: string }>((r) => setTimeout(() => r({ success: true, id: 'resend-late' }), 30));
    expect(await sendLoggedEmail({ ...base, admin, send, limits: { sendMs: 5, logMs: 15 } })).toBe('unknown');
    await new Promise((r) => setTimeout(r, 150));
    expect(rows[0]).toMatchObject({ delivery_state: 'dispatched', provider_message_id: 'resend-late', provider_response_raw: null });
  });

  test('a late failure never downgrades a dispatched row', async () => {
    const existing = [{ id: 'log-9', dedupe_hash: 'other', delivery_state: 'dispatched', provider_message_id: 'resend-ok' }];
    const { admin, rows } = fakeAdmin({ existing });
    await (admin.from('notification_logs') as unknown as { update: (p: Row) => { eq: (c: string, id: string) => { in: (c: string, f: unknown[]) => Promise<unknown> } } })
      .update({ delivery_state: 'failed' }).eq('id', 'log-9').in('delivery_state', ['queued']);
    expect(rows[0]).toMatchObject({ delivery_state: 'dispatched', provider_message_id: 'resend-ok' });
  });

  test('a late row insert still gets the final outcome', async () => {
    const { admin, rows } = fakeAdmin();
    let releaseInsert!: () => void;
    const gate = new Promise<void>((r) => { releaseInsert = r; });
    const slow = admin as unknown as { from: (t: string) => { insert: (row: Row) => unknown } };
    const realFrom = slow.from.bind(slow);
    (slow as { from: unknown }).from = (t: string) => {
      const api = realFrom(t) as Record<string, unknown> & { insert: (row: Row) => { select: () => { single: () => Promise<unknown> } } };
      const realInsert = api.insert;
      return { ...api, insert: (row: Row) => ({ select: () => ({ single: async () => { await gate; return realInsert(row).select().single(); } }) }) };
    };
    expect(await sendLoggedEmail({ ...base, admin, send: async () => ({ success: true, id: 'resend-2' }) })).toBe('dispatched');
    releaseInsert();
    await new Promise((r) => setTimeout(r, 20));
    expect(rows[0]).toMatchObject({ delivery_state: 'dispatched', provider_message_id: 'resend-2' });
  });

  test('a retry reconciles the unknown row with the same idempotency key instead of adding one', async () => {
    const { admin, rows } = fakeAdmin();
    const keys: string[] = [];
    expect(await sendLoggedEmail({ ...base, admin, send: (o) => { keys.push(o.idempotencyKey); return never(); } })).toBe('unknown');
    expect(await sendLoggedEmail({ ...base, admin, send: async (o) => { keys.push(o.idempotencyKey); return { success: true, id: 'resend-replayed' }; } })).toBe('dispatched');
    expect(keys[0]).toBe(keys[1]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ delivery_state: 'dispatched', provider_message_id: 'resend-replayed' });
  });

  test('a repeat of an event already dispatched is not sent again', async () => {
    const existing = [{ id: 'log-0', dedupe_hash: loggedEmailKey(base), delivery_state: 'dispatched' }];
    const { admin, calls } = fakeAdmin({ existing });
    let sent = 0;
    expect(await sendLoggedEmail({ ...base, admin, send: async () => { sent += 1; return { success: true }; } })).toBe('duplicate');
    expect(sent).toBe(0);
    expect(calls).toEqual(['select']);
  });

  test('a different message id is a different event', () => {
    expect(loggedEmailKey({ ...base, dedupeParts: ['m1'] })).not.toBe(loggedEmailKey({ ...base, dedupeParts: ['m2'] }));
  });

  test('without a recipient id it still sends but writes no row', async () => {
    const { admin, rows, calls } = fakeAdmin();
    expect(await sendLoggedEmail({ ...base, recipientId: null, admin, send: async () => ({ success: true }) })).toBe('dispatched');
    expect(rows).toHaveLength(0);
    expect(calls).toEqual([]);
  });
});

test.describe('real send functions report the provider result', () => {
  test('the result variants return the error instead of a bare false', async () => {
    const saved = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      for (const r of [
        await n.sendQuoteResponseEmailResult({ to: 'a@example.com', customerName: 'A', businessName: 'B', quoteAmount: 1, availabilityDate: null, message: 'm', quoteId: 'q' }, { idempotencyKey: 'k' }),
        await n.sendQuoteAcceptedProEmailResult({ to: 'a@example.com', businessName: 'B', quoteAmount: 1, quoteId: 'q' }),
        await n.sendQuoteAcceptedCustomerEmailResult({ to: 'a@example.com', customerName: 'A', businessName: 'B', quoteAmount: 1 }),
        await m.sendNewMessageEmailResult({ recipientEmail: 'a@example.com', recipientName: 'A', senderName: 'B', messagePreview: 'p', conversationId: 'c' }),
      ]) {
        expect(r).toEqual({ success: false, error: 'RESEND_API_KEY is not set' });
      }
      // The boolean versions still work for existing callers.
      expect(await n.sendQuoteAcceptedProEmail({ to: 'a@example.com', businessName: 'B', quoteAmount: 1, quoteId: 'q' })).toBe(false);
    } finally {
      if (saved !== undefined) process.env.RESEND_API_KEY = saved;
    }
  });

  test('the idempotency key reaches Resend', () => {
    const src = readFileSync(resolve(process.cwd(), 'lib/email/resend.ts'), 'utf8');
    expect(src).toContain('idempotencyKey ? { idempotencyKey } : undefined');
    const n = readFileSync(resolve(process.cwd(), 'lib/email/notifications.ts'), 'utf8');
    expect(n.match(/idempotencyKey: opts\.idempotencyKey,/g)).toHaveLength(3);
    expect(readFileSync(resolve(process.cwd(), 'lib/email/new-message.ts'), 'utf8')).toContain('idempotencyKey: opts.idempotencyKey,');
  });
});

test.describe('quote, accept and message emails are awaited and recorded', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');
  for (const [path, events, fns] of [
    ['app/dashboard/pro/quote-requests/actions.ts', ["'quote_response'"], ['sendQuoteResponseEmailResult']],
    ['app/api/quotes/[id]/accept/route.ts', ["'quote_accepted_pro'", "'quote_accepted_customer'"], ['sendQuoteAcceptedProEmailResult', 'sendQuoteAcceptedCustomerEmailResult']],
    ['app/api/messages/route.ts', ["'new_message'"], ['sendNewMessageEmailResult']],
  ] as const) {
    test(path, () => {
      const src = read(path);
      for (const e of events) expect(src).toContain(`eventType: ${e}`);
      for (const f of fns) expect(src).toMatch(new RegExp(`send: \\(opts\\) =>\\s+${f}\\(`));
      expect(src).not.toMatch(/send(QuoteResponse|QuoteAcceptedPro|QuoteAcceptedCustomer|NewMessage)Email(Result)?\(\{[^}]*\}\)\.catch\(/);
      expect(src).not.toMatch(/^\s+Promise\.allSettled\(notifications\)\.catch/m);
    });
  }
});

test.describe('post-commit deadline and message retries', () => {
  test('stalled SMS, database or email work cannot hold the request past the deadline', async () => {
    const started = Date.now();
    let fastDone = false;
    const outcome = await settleWithin(
      [never(), () => never(), async () => { fastDone = true; }, Promise.reject(new Error('sms down'))],
      60,
      { test: true }
    );
    expect(outcome).toBe('deadline');
    expect(fastDone).toBe(true);
    expect(Date.now() - started).toBeLessThan(500);
    expect(await settleWithin([async () => 1], 60, {})).toBe('settled');
  });

  test('a retried message send finds the saved message', async () => {
    const saved = { id: 'msg-1', created_at: '2026-12-29T16:00:00Z', conversation_id: 'c1', sender_id: 'u1', content: 'Can you come Tuesday?' };
    const seen: Record<string, unknown> = {};
    const client = {
      from: (t: string) => {
        expect(t).toBe('messages');
        const q = {
          select: () => q,
          eq: (k: string, v: unknown) => { seen[k] = v; return q; },
          gte: (k: string, v: unknown) => { seen[k] = v; return q; },
          order: () => q,
          limit: async () => ({
            data: [saved].filter((m) => m.conversation_id === seen.conversation_id && m.sender_id === seen.sender_id && m.content === seen.content),
            error: null,
          }),
        };
        return q;
      },
    } as unknown as SupabaseClient;
    const now = () => new Date('2026-12-29T16:00:10Z');
    expect(await findRecentDuplicateMessage(client, { conversationId: 'c1', senderId: 'u1', content: 'Can you come Tuesday?', now })).toEqual(saved);
    expect(seen.created_at).toBe('2026-12-29T15:59:40.000Z');
    expect(await findRecentDuplicateMessage(client, { conversationId: 'c1', senderId: 'u1', content: 'Different', now })).toBeNull();
    const broken = { from: () => { throw new Error('db down'); } } as unknown as SupabaseClient;
    expect(await findRecentDuplicateMessage(broken, { conversationId: 'c1', senderId: 'u1', content: 'x' })).toBeNull();
  });

  test('both routes check for a repeat and put their notifications under the deadline', () => {
    const msg = readFileSync(resolve(process.cwd(), 'app/api/messages/route.ts'), 'utf8');
    expect(msg.indexOf('findRecentDuplicateMessage(supabase')).toBeLessThan(msg.indexOf(".from('messages')\n    .insert"));
    expect(msg).toContain('await settleWithin([notifyRecipient], POST_COMMIT_DEADLINE_MS');
    const acc = readFileSync(resolve(process.cwd(), 'app/api/quotes/[id]/accept/route.ts'), 'utf8');
    expect(acc).toContain('await settleWithin([notifyParties], POST_COMMIT_DEADLINE_MS');
  });
});
