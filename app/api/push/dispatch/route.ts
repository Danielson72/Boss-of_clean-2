import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { dispatchNotificationPush, secretMatches } from '@/lib/push/server';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Called by the notifications_dispatch_push database trigger (pg_net) with
 * { notification_id } and the shared x-push-secret header. The row is re-read
 * with the service role, so the caller can only ever push an existing
 * notification to its own owner.
 */
export async function POST(req: NextRequest) {
  if (!secretMatches(req.headers.get('x-push-secret'), process.env.PUSH_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { notification_id?: unknown } | null;
  const id = body?.notification_id;
  if (typeof id !== 'string' || !UUID.test(id)) {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }

  const outcome = await dispatchNotificationPush(createServiceRoleClient(), id);
  return NextResponse.json({ outcome });
}
