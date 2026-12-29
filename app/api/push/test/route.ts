import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { pushConfigured, sendPushToUser } from '@/lib/push/server';

export const dynamic = 'force-dynamic';

/** Send a test push to the signed-in user's devices. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!pushConfigured()) return NextResponse.json({ error: 'Push is not set up yet' }, { status: 503 });

  const res = await sendPushToUser(createServiceRoleClient(), user.id, {
    title: 'Boss of Clean',
    body: 'Phone notifications are on. You’ll get new jobs, customers and messages right here.',
    url: '/dashboard',
    tag: 'boc-test',
  });
  return NextResponse.json({ ok: res.sent > 0, ...res });
}
