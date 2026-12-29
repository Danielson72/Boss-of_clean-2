'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BellRing, BellOff, Smartphone, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  currentSubscription,
  disablePush,
  enablePush,
  pushSupport,
  sendTestPush,
  type PushSupport,
} from '@/lib/push/client';

type State = 'loading' | PushSupport | 'denied' | 'off' | 'on';

/**
 * "Phone notifications" card: turn web push on/off for THIS device, send a
 * test. Renders nothing until push is configured (NEXT_PUBLIC_VAPID_PUBLIC_KEY).
 */
export default function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const support = pushSupport();
      if (support !== 'supported') {
        if (!cancelled) setState(support);
        return;
      }
      if (Notification.permission === 'denied') {
        if (!cancelled) setState('denied');
        return;
      }
      const sub = await currentSubscription().catch(() => null);
      if (!cancelled) setState(sub ? 'on' : 'off');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === 'loading' || state === 'not-configured') return null;

  const turnOn = async () => {
    setBusy(true);
    setNote(null);
    const r = await enablePush();
    setBusy(false);
    if (r === 'on') {
      setState('on');
      setNote('Done! Sending a test notification…');
      const ok = await sendTestPush();
      setNote(ok ? 'Test sent. Check your notifications.' : 'Notifications are on.');
    } else if (r === 'denied') {
      setState('denied');
    } else if (r === 'dismissed') {
      setNote('No problem. Tap the button again whenever you’re ready.');
    } else {
      setNote('Something went wrong. Please try again.');
    }
  };

  const turnOff = async () => {
    setBusy(true);
    await disablePush();
    setBusy(false);
    setNote(null);
    setState('off');
  };

  const test = async () => {
    setBusy(true);
    const ok = await sendTestPush();
    setBusy(false);
    setNote(ok ? 'Test sent. Check your notifications.' : 'Could not send a test right now.');
  };

  let body: React.ReactNode;
  if (state === 'on') {
    body = (
      <>
        <p className="text-sm text-gray-600">
          On for this device. You’ll be notified about new jobs, customers, messages and updates from Boss of Clean.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={test} disabled={busy}>
            Send a test
          </Button>
          <Button type="button" variant="ghost" className="min-h-[44px]" onClick={turnOff} disabled={busy}>
            <BellOff className="h-4 w-4 mr-1" /> Turn off
          </Button>
        </div>
      </>
    );
  } else if (state === 'off') {
    body = (
      <>
        <p className="text-sm text-gray-600">
          The fastest way to hear about new jobs, customers and messages, right on your phone.
        </p>
        <Button type="button" className="mt-3 min-h-[44px]" onClick={turnOn} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <BellRing className="h-4 w-4 mr-2" />}
          Turn on phone notifications
        </Button>
      </>
    );
  } else if (state === 'needs-install') {
    body = (
      <>
        <p className="text-sm text-gray-600">
          On iPhone, notifications work once Boss of Clean is on your Home Screen. Add it, open it from the new
          icon, then come back here and turn notifications on.
        </p>
        <Link
          href="/install"
          className="mt-3 inline-flex items-center min-h-[44px] rounded-md bg-brand-dark px-4 text-sm font-semibold text-white"
        >
          <Smartphone className="h-4 w-4 mr-2" /> Show me how
        </Link>
      </>
    );
  } else if (state === 'denied') {
    body = (
      <p className="text-sm text-gray-600">
        Notifications are blocked for Boss of Clean on this device. To allow them: on iPhone go to Settings →
        Notifications → Boss of Clean; on Android tap the lock icon next to the address (or long-press the app icon →
        App info) → Notifications. Then reload this page.
      </p>
    );
  } else {
    body = (
      <p className="text-sm text-gray-600">
        This browser can’t receive notifications. On Android use Chrome; on iPhone add Boss of Clean to your Home
        Screen from Safari.
      </p>
    );
  }

  return (
    <div className={`rounded-lg border border-gray-200 bg-white ${compact ? 'p-4' : 'p-5'} shadow-sm`}>
      <div className="flex items-center gap-2 mb-1">
        <BellRing className="h-5 w-5 text-brand-gold" aria-hidden="true" />
        <h2 className="font-semibold text-gray-900">Phone notifications</h2>
      </div>
      {body}
      {note && (
        <p className="mt-2 text-sm text-gray-500" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
