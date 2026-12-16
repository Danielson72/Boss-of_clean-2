import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createLogger } from '@/lib/utils/logger';

export const dynamic = 'force-dynamic';

const logger = createLogger({ file: 'app/api/push/subscribe/route' });

const SubscriptionSchema = z.object({
  endpoint: z.string().url().startsWith('https://').max(1000),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});

async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Save this device's push subscription for the signed-in user. */
export async function POST(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = SubscriptionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid subscription' }, { status: 400 });

  const { endpoint, keys } = parsed.data;
  const admin = createServiceRoleClient();
  // Upsert on endpoint: a device that changes accounts moves to the new user.
  const { error } = await admin.from('push_subscriptions').upsert(
    {
      user_id: userId,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_agent: (req.headers.get('user-agent') ?? '').slice(0, 300),
      updated_at: new Date().toISOString(),
      failure_count: 0,
    },
    { onConflict: 'endpoint' }
  );
  if (error) {
    logger.error('Failed to save push subscription', { function: 'POST', userId }, error);
    return NextResponse.json({ error: 'Could not save' }, { status: 500 });
  }

  // Turning push on from this device re-enables the master switch.
  await admin
    .from('notification_preferences')
    .update({ push_enabled: true })
    .eq('user_id', userId);

  return NextResponse.json({ ok: true });
}

/** Remove this device's subscription (user turned phone notifications off). */
export async function DELETE(req: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (!body || typeof body.endpoint !== 'string') {
    return NextResponse.json({ error: 'Missing endpoint' }, { status: 400 });
  }

  const admin = createServiceRoleClient();
  const { error } = await admin
    .from('push_subscriptions')
    .delete()
    .eq('endpoint', body.endpoint)
    .eq('user_id', userId);
  if (error) {
    logger.error('Failed to delete push subscription', { function: 'DELETE', userId }, error);
    return NextResponse.json({ error: 'Could not remove' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
