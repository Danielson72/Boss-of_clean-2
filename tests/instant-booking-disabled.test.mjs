import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const outputDirectory = mkdtempSync(path.join(os.tmpdir(), 'boc-instant-booking-test-'));

test.after(() => rmSync(outputDirectory, { recursive: true, force: true }));

test('a forced instant-booking flag never enables an unpaid direct booking', async () => {
  execFileSync(
    path.join(root, 'node_modules', '.bin', 'tsc'),
    [
      '--target', 'ES2022',
      '--module', 'NodeNext',
      '--moduleResolution', 'NodeNext',
      '--outDir', outputDirectory,
      path.join(root, 'lib/bookings/instant-booking.ts'),
    ],
    { stdio: 'inherit' }
  );

  const moduleUrl = pathToFileURL(path.join(outputDirectory, 'instant-booking.js')).href;
  const { isInstantBookingAllowed, INSTANT_BOOKING_UNAVAILABLE_ERROR } = await import(moduleUrl);

  assert.equal(isInstantBookingAllowed(true), false);
  assert.equal(isInstantBookingAllowed(false), false);
  assert.match(INSTANT_BOOKING_UNAVAILABLE_ERROR, /request a quote/i);
});
