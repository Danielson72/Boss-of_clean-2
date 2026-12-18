import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createLogger } from '@/lib/utils/logger';

// Web push sender. Every in-app notification row can also be pushed to the
// recipient's phone/browser (see supabase/migrations/20261216120000_web_push.sql
// and app/api/push/dispatch). No PII is logged: only user ids and counts.

const logger = createLogger({ file: 'lib/push/server' });

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface PushSendResult {
  attempted: number;
  sent: number;
  removed: number;
  failed: number;
}

let vapidReady: boolean | null = null;

/** True when the VAPID keys are configured; sets them up once per process. */
export function pushConfigured(): boolean {
  if (vapidReady !== null) return vapidReady;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) {
    vapidReady = false;
    return false;
  }
  // Safari rejects localhost subjects; this must be a real https URL or mailto.
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://bossofclean.com', pub, priv);
  vapidReady = true;
  return true;
}

/** Constant-time comparison for the trigger's shared secret. */
export function secretMatches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface SubscriptionRow {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
}

/** Send one payload to every device the user turned push on for. */
export async function sendPushToUser(
  admin: SupabaseClient,
  userId: string,
  payload: PushPayload
): Promise<PushSendResult> {
  const result: PushSendResult = { attempted: 0, sent: 0, removed: 0, failed: 0 };
  if (!pushConfigured()) return result;

  const { data, error } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failure_count')
    .eq('user_id', userId);
  if (error) {
    logger.error('push_subscriptions lookup failed', { function: 'sendPushToUser', userId }, error);
    return result;
  }

  const subs = (data ?? []) as SubscriptionRow[];
  result.attempted = subs.length;
  const body = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          { TTL: 60 * 60 * 24, urgency: 'high' }
        );
        result.sent++;
        await admin
          .from('push_subscriptions')
          .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
          .eq('id', s.id);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 404/410: the browser dropped this subscription. Remove it.
        if (status === 404 || status === 410) {
          result.removed++;
          await admin.from('push_subscriptions').delete().eq('id', s.id);
          return;
        }
        result.failed++;
        logger.error('Push send failed', { function: 'sendPushToUser', userId, status });
        // Give up on an endpoint after repeated non-gone failures.
        if (s.failure_count + 1 >= 10) {
          await admin.from('push_subscriptions').delete().eq('id', s.id);
        } else {
          await admin
            .from('push_subscriptions')
            .update({ failure_count: s.failure_count + 1 })
            .eq('id', s.id);
        }
      }
    })
  );

  return result;
}

interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  action_url: string | null;
}

interface PrefRow {
  push_enabled: boolean | null;
  messages: boolean | null;
  booking_updates: boolean | null;
}

const MESSAGE_TYPES = new Set(['new_message']);
const BOOKING_TYPES = new Set(['quote_accepted', 'quote_response', 'booking_confirmed', 'booking_cancelled', 'booking_completed']);

/** Whether the user's saved preferences allow a push for this type. Missing row = allowed. */
export function prefsAllowPush(type: string, prefs: PrefRow | null): boolean {
  if (!prefs) return true;
  if (prefs.push_enabled === false) return false;
  if (MESSAGE_TYPES.has(type) && prefs.messages === false) return false;
  if (BOOKING_TYPES.has(type) && prefs.booking_updates === false) return false;
  return true;
}

/** Only same-site paths open from a notification tap. */
function safeUrl(actionUrl: string | null): string {
  if (actionUrl && actionUrl.startsWith('/') && !actionUrl.startsWith('//')) return actionUrl;
  return '/dashboard';
}

export type DispatchOutcome = 'sent' | 'no_devices' | 'opted_out' | 'not_found' | 'not_configured' | 'failed';

/**
 * Push one notifications row to its owner's devices and record the outcome in
 * notification_logs (recipient_address holds a device count, never contact info).
 */
export async function dispatchNotificationPush(
  admin: SupabaseClient,
  notificationId: string
): Promise<DispatchOutcome> {
  if (!pushConfigured()) return 'not_configured';

  const { data: n, error } = await admin
    .from('notifications')
    .select('id, user_id, type, title, message, action_url')
    .eq('id', notificationId)
    .maybeSingle();
  if (error || !n) return 'not_found';
  const row = n as NotificationRow;

  const { data: prefs } = await admin
    .from('notification_preferences')
    .select('push_enabled, messages, booking_updates')
    .eq('user_id', row.user_id)
    .maybeSingle();
  if (!prefsAllowPush(row.type, (prefs as PrefRow | null) ?? null)) return 'opted_out';

  const res = await sendPushToUser(admin, row.user_id, {
    title: row.title,
    body: row.message,
    url: safeUrl(row.action_url),
    tag: row.id,
  });
  if (res.attempted === 0) return 'no_devices';

  const { data: u } = await admin.from('users').select('role').eq('id', row.user_id).maybeSingle();
  const dbRole = (u as { role?: string } | null)?.role;
  const recipientRole = dbRole === 'cleaner' || dbRole === 'admin' ? dbRole : 'customer';

  const now = new Date();
  const bucket = new Date(now);
  bucket.setUTCMinutes(0, 0, 0);
  const outcome: DispatchOutcome = res.sent > 0 ? 'sent' : 'failed';

  const { error: logErr } = await admin.from('notification_logs').insert({
    event_id: randomUUID(),
    event_type: row.type,
    recipient_id: row.user_id,
    recipient_role: recipientRole,
    recipient_channel: 'push',
    recipient_address: `devices:${res.attempted}`,
    dedupe_hash: createHash('sha256').update(['push', row.id].join('|')).digest('hex'),
    bucket_window_iso: bucket.toISOString(),
    provider: 'web-push',
    delivery_state: outcome === 'sent' ? 'dispatched' : 'failed',
    dispatched_at: outcome === 'sent' ? now.toISOString() : null,
    failed_at: outcome === 'sent' ? null : now.toISOString(),
    provider_response_raw: { sent: res.sent, removed: res.removed, failed: res.failed },
  });
  if (logErr) logger.error('Failed to write push notification_logs row', { function: 'dispatchNotificationPush' }, logErr);

  return outcome;
}
