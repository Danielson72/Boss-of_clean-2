import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendLoggedEmail } from '../../lib/notifications/logged-email';

type Row = Record<string, unknown>;

function fakeAdmin(opts: { failInsert?: boolean; failUpdate?: boolean } = {}) {
  const rows: Row[] = [];
  const calls: string[] = [];
  const client = {
    from(table: string) {
      expect(table).toBe('notification_logs');
      return {
        insert(row: Row) {
          calls.push('insert');
          return {
            select: () => ({
              single: async () => {
                if (opts.failInsert) return { data: null, error: new Error('insert failed') };
                const stored = { ...row, id: `log-${rows.length + 1}` };
                rows.push(stored);
                return { data: { id: stored.id }, error: null };
              },
            }),
          };
        },
        update(patch: Row) {
          calls.push('update');
          return {
            eq: async (_col: string, id: string) => {
              if (opts.failUpdate) return { error: new Error('update failed') };
              const r = rows.find((x) => x.id === id);
              if (r) Object.assign(r, patch);
              return { error: null };
            },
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
};

test.describe('sendLoggedEmail', () => {
  test('records the row before sending, then marks it dispatched', async () => {
    const { admin, rows, calls } = fakeAdmin();
    const order: string[] = [];
    const outcome = await sendLoggedEmail({
      ...base,
      admin,
      send: async () => {
        order.push(`send after ${calls.join(',')}`);
        return { success: true, id: 'resend-1' };
      },
    });
    expect(outcome).toBe('dispatched');
    expect(order).toEqual(['send after insert']);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      event_type: 'quote_response',
      recipient_channel: 'email',
      recipient_role: 'customer',
      provider: 'resend',
      delivery_state: 'dispatched',
      provider_message_id: 'resend-1',
      failed_at: null,
      bucket_window_iso: '2026-12-29T03:00:00.000Z',
    });
  });

  test('a failed or throwing send leaves a failed row with the reason', async () => {
    for (const send of [async () => false, async () => { throw new Error('provider down'); }]) {
      const { admin, rows } = fakeAdmin();
      expect(await sendLoggedEmail({ ...base, admin, send })).toBe('failed');
      expect(rows[0].delivery_state).toBe('failed');
      expect(rows[0].provider_response_raw).toBeTruthy();
    }
  });

  test('a logging failure never stops the email', async () => {
    let sent = 0;
    const send = async () => { sent += 1; return true; };
    expect(await sendLoggedEmail({ ...base, admin: fakeAdmin({ failInsert: true }).admin, send })).toBe('dispatched');
    expect(await sendLoggedEmail({ ...base, admin: fakeAdmin({ failUpdate: true }).admin, send })).toBe('dispatched');
    expect(sent).toBe(2);
  });

  test('without a recipient id it still sends but writes no row', async () => {
    const { admin, rows } = fakeAdmin();
    expect(await sendLoggedEmail({ ...base, recipientId: null, admin, send: async () => true })).toBe('dispatched');
    expect(rows).toHaveLength(0);
  });
});

test.describe('quote, accept and message emails are awaited and recorded', () => {
  const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

  for (const [path, events] of [
    ['app/dashboard/pro/quote-requests/actions.ts', ["'quote_response'"]],
    ['app/api/quotes/[id]/accept/route.ts', ["'quote_accepted_pro'", "'quote_accepted_customer'"]],
    ['app/api/messages/route.ts', ["'new_message'"]],
  ] as const) {
    test(path, () => {
      const src = read(path);
      for (const e of events) expect(src).toContain(`eventType: ${e}`);
      // No bare fire-and-forget email sends left.
      expect(src).not.toMatch(/send(QuoteResponse|QuoteAcceptedPro|QuoteAcceptedCustomer|NewMessage)Email\(\{[^}]*\}\)\.catch\(/);
      expect(src).toMatch(/send: \(\) =>\s+send(QuoteResponse|QuoteAcceptedPro|QuoteAcceptedCustomer|NewMessage)Email\(/);
      expect(src).not.toMatch(/^\s+Promise\.allSettled\(notifications\)\.catch/m);
    });
  }
});
