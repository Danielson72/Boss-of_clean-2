import { createLogger } from '@/lib/utils/logger';

// After a request's main write has committed, its notifications (email, SMS,
// in-app rows, and the lookups they need) run under one deadline. On Netlify
// work still running after the response is sent may be dropped, so it is
// awaited; but a stalled provider or database must never hold the request
// until the platform kills it and turns a saved action into an error. Work
// still running at the deadline is left to finish if it can; email outcomes
// are reconciled by event identity (see logged-email.ts).

const logger = createLogger({ file: 'lib/notifications/post-commit' });

export const POST_COMMIT_DEADLINE_MS = 7000;

export async function settleWithin(
  work: Array<Promise<unknown> | (() => Promise<unknown>)>,
  ms: number,
  ctx: Record<string, unknown>
): Promise<'settled' | 'deadline'> {
  const started = work.map((w) => Promise.resolve().then(() => (typeof w === 'function' ? w() : w)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const all = Promise.allSettled(started).then((results) => {
    for (const r of results) {
      if (r.status === 'rejected') logger.error('Post-commit notification failed', ctx, r.reason);
    }
    return 'settled' as const;
  });
  const outcome = await Promise.race([
    all,
    new Promise<'deadline'>((r) => {
      timer = setTimeout(() => r('deadline'), ms);
    }),
  ]);
  if (timer) clearTimeout(timer);
  if (outcome === 'deadline') logger.error(`Post-commit notifications still running after ${ms} ms; responding anyway`, ctx);
  return outcome;
}
