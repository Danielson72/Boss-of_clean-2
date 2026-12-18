import { test, expect } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import webpush from 'web-push';

/**
 * Web push dispatch (lib/push/server.ts) against an in-memory Supabase fake.
 * No real push service is contacted: the one "send" case points at a closed
 * local port, which exercises the failure path and the notification_logs row.
 */

const keys = webpush.generateVAPIDKeys();
process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
process.env.VAPID_PRIVATE_KEY = keys.privateKey;

// Import after env is set (pushConfigured() reads it lazily, but keep it obvious).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const push = require('../../lib/push/server') as typeof import('../../lib/push/server');

const USER = '22222222-2222-4222-8222-222222222222';
const NOTIF = '55555555-5555-4555-8555-555555555555';

type Row = Record<string, unknown>;

function fake(tables: Record<string, Row[]>) {
  const from = (table: string) => {
    tables[table] ??= [];
    const rows = tables[table];
    const filters: Array<[string, unknown]> = [];
    const match = (r: Row) => filters.every(([k, v]) => r[k] === v);
    let mode: 'select' | 'update' | 'delete' = 'select';
    let patch: Row = {};
    const api: Record<string, unknown> = {
      select: () => api,
      eq: (k: string, v: unknown) => {
        filters.push([k, v]);
        return api;
      },
      maybeSingle: async () => ({ data: rows.find(match) ?? null, error: null }),
      update: (p: Row) => {
        mode = 'update';
        patch = p;
        return api;
      },
      delete: () => {
        mode = 'delete';
        return api;
      },
      insert: async (r: Row) => {
        rows.push(r);
        return { error: null };
      },
      then: (resolve: (v: unknown) => void) => {
        if (mode === 'update') rows.filter(match).forEach((r) => Object.assign(r, patch));
        if (mode === 'delete') {
          const keep = rows.filter((r) => !match(r));
          rows.length = 0;
          rows.push(...keep);
        }
        resolve({ data: mode === 'select' ? rows.filter(match) : null, error: null });
      },
    };
    return api;
  };
  return { from } as unknown as SupabaseClient;
}

const notification = (type = 'new_lead') => ({
  id: NOTIF,
  user_id: USER,
  type,
  title: 'New Quote Request!',
  message: 'A customer in Orlando is looking for deep cleaning service.',
  action_url: '/dashboard/pro/quote-requests',
});

test('prefsAllowPush: missing row allows; master and per-type switches block', () => {
  expect(push.prefsAllowPush('new_lead', null)).toBe(true);
  expect(push.prefsAllowPush('new_lead', { push_enabled: false, messages: true, booking_updates: true })).toBe(false);
  expect(push.prefsAllowPush('new_message', { push_enabled: true, messages: false, booking_updates: true })).toBe(false);
  expect(push.prefsAllowPush('quote_accepted', { push_enabled: true, messages: true, booking_updates: false })).toBe(false);
  expect(push.prefsAllowPush('admin_message', { push_enabled: true, messages: false, booking_updates: false })).toBe(true);
});

test('secretMatches: exact match only', () => {
  expect(push.secretMatches('abc123', 'abc123')).toBe(true);
  expect(push.secretMatches('abc124', 'abc123')).toBe(false);
  expect(push.secretMatches('abc', 'abc123')).toBe(false);
  expect(push.secretMatches(null, 'abc123')).toBe(false);
  expect(push.secretMatches('x', undefined)).toBe(false);
});

test('dispatch: unknown notification id => not_found', async () => {
  const admin = fake({ notifications: [] });
  expect(await push.dispatchNotificationPush(admin, NOTIF)).toBe('not_found');
});

test('dispatch: push turned off => opted_out, nothing logged', async () => {
  const tables: Record<string, Row[]> = {
    notifications: [notification()],
    notification_preferences: [{ user_id: USER, push_enabled: false, messages: true, booking_updates: true }],
    notification_logs: [],
  };
  expect(await push.dispatchNotificationPush(fake(tables), NOTIF)).toBe('opted_out');
  expect(tables.notification_logs).toHaveLength(0);
});

test('dispatch: no devices => no_devices, nothing logged', async () => {
  const tables: Record<string, Row[]> = {
    notifications: [notification()],
    push_subscriptions: [],
    notification_logs: [],
  };
  expect(await push.dispatchNotificationPush(fake(tables), NOTIF)).toBe('no_devices');
  expect(tables.notification_logs).toHaveLength(0);
});

test('dispatch: failed send is logged with DB-allowed values and counts the failure', async () => {
  const sub = webpush.generateVAPIDKeys(); // any valid P-256 public key works as p256dh
  const tables: Record<string, Row[]> = {
    notifications: [notification()],
    users: [{ id: USER, role: 'cleaner' }],
    push_subscriptions: [
      { id: 's1', user_id: USER, endpoint: 'https://127.0.0.1:9/push', p256dh: sub.publicKey, auth: 'AAAAAAAAAAAAAAAAAAAAAA', failure_count: 0 },
    ],
    notification_logs: [],
  };
  expect(await push.dispatchNotificationPush(fake(tables), NOTIF)).toBe('failed');
  expect(tables.push_subscriptions[0].failure_count).toBe(1);
  const log = tables.notification_logs[0];
  expect(log.recipient_channel).toBe('push');
  expect(log.provider).toBe('web-push');
  expect(log.recipient_role).toBe('cleaner');
  expect(log.delivery_state).toBe('failed');
  expect(String(log.recipient_address)).toBe('devices:1');
});
