'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Download, Smartphone, X } from 'lucide-react';
import {
  detectPlatform,
  getDeferredPrompt,
  subscribeInstall,
  triggerInstall,
  type Platform,
} from '@/lib/pwa/install';

// Short "get the app" guide shown on the pro + customer dashboards, which is
// where new accounts land right after sign-up. Three steps, each checked off
// automatically: (1) add to Home Screen, (2) open it from the icon,
// (3) turn on notifications. Hidden once all three are done, or for 30 days
// after "Not now".

const DISMISS_KEY = 'boc_app_guide_dismissed';
const DISMISS_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function dismissedRecently(): boolean {
  try {
    const ts = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(ts) && ts > 0 && Date.now() - ts < DISMISS_WINDOW_MS;
  } catch {
    return false;
  }
}

interface Props {
  role: 'pro' | 'customer';
  notificationsHref: string;
}

export default function GetTheAppCard({ role, notificationsHref }: Props) {
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [canPrompt, setCanPrompt] = useState(false);
  const [notifOn, setNotifOn] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const p = detectPlatform();
    setPlatform(p);
    const granted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
    setNotifOn(granted);
    const allDone = p.isStandalone && granted;
    setHidden(allDone || dismissedRecently());
    const sync = () => setCanPrompt(getDeferredPrompt() !== null);
    sync();
    return subscribeInstall(sync);
  }, []);

  if (hidden || !platform) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setHidden(true);
  };

  const why =
    role === 'pro'
      ? 'It’s the best way to get new jobs, new customers and messages the moment they come in.'
      : 'It’s the best way to get your quotes, booking updates and messages the moment they come in.';

  const isPhone = platform.os === 'ios' || platform.os === 'android';

  if (!isPhone) {
    return (
      <div className="relative rounded-xl border border-brand-gold/30 bg-white p-4 pr-12 shadow-sm">
        <button
          type="button"
          onClick={dismiss}
          aria-label="Hide this tip"
          className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-gray-400 hover:text-gray-600"
        >
          <X className="h-4 w-4" />
        </button>
        <p className="flex items-center gap-2 font-semibold text-brand-dark">
          <Smartphone className="h-5 w-5 text-brand-gold" aria-hidden="true" />
          Get Boss of Clean on your phone
        </p>
        <p className="mt-1 text-sm text-gray-600">
          {why} On your phone, open <span className="font-semibold">bossofclean.com/install</span> and follow the
          three quick steps.
        </p>
      </div>
    );
  }

  const installed = platform.isStandalone;
  const step1 =
    platform.os === 'ios' ? (
      <>
        Tap <span className="font-semibold">Share</span> (the square with an arrow), then{' '}
        <span className="font-semibold">Add to Home Screen</span>.
      </>
    ) : canPrompt ? (
      <>
        Tap{' '}
        <button
          type="button"
          onClick={() => void triggerInstall()}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-brand-gold px-3 font-semibold text-white"
        >
          <Download className="h-4 w-4" /> Install
        </button>
      </>
    ) : (
      <>
        Tap the <span className="font-semibold">⋮ menu</span>, then <span className="font-semibold">Install app</span>{' '}
        (or Add to Home screen).
      </>
    );

  const steps: Array<{ done: boolean; body: React.ReactNode }> = [
    { done: installed, body: step1 },
    { done: installed, body: <>Open Boss of Clean from the new icon on your home screen.</> },
    {
      done: notifOn,
      body: (
        <>
          In the app, go to{' '}
          <Link href={notificationsHref} className="font-semibold text-brand-gold underline underline-offset-2">
            Notifications
          </Link>{' '}
          and tap <span className="font-semibold">Turn on phone notifications</span>.
        </>
      ),
    },
  ];

  return (
    <div className="relative rounded-xl border border-brand-gold/30 bg-white p-4 sm:p-5 shadow-sm">
      <button
        type="button"
        onClick={dismiss}
        aria-label="Hide this guide"
        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-gray-400 hover:text-gray-600"
      >
        <X className="h-4 w-4" />
      </button>
      <p className="flex items-center gap-2 pr-10 font-display text-lg font-bold text-brand-dark">
        <Smartphone className="h-5 w-5 text-brand-gold" aria-hidden="true" />
        Get Boss of Clean on your phone
      </p>
      <p className="mt-1 text-sm text-gray-600">{why}</p>
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-3 text-sm text-brand-dark">
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                s.done ? 'bg-green-600 text-white' : 'bg-brand-dark text-white'
              }`}
              aria-hidden="true"
            >
              {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={s.done ? 'text-gray-400 line-through' : ''}>{s.body}</span>
          </li>
        ))}
      </ol>
      {!installed && (
        <Link
          href="/install"
          className="mt-4 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-gold underline underline-offset-2"
        >
          Show me with pictures
        </Link>
      )}
    </div>
  );
}
