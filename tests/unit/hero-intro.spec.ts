import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  heroIntroReducer as reduce,
  initialHeroIntro,
  introCanPlay,
  introShowsPayoff,
  introShowsSkip,
  introShowsVideo,
  type HeroIntroEvent,
  type HeroIntroState,
} from '../../lib/home/hero-intro';

const CLIP = '/videos/boc-hero-office-m.9b623342.mp4';
const run = (...events: HeroIntroEvent[]): HeroIntroState => events.reduce(reduce, initialHeroIntro);

test('phone: skip before load and idle keeps the poster and payoff and never loads the clip', () => {
  const s = run({ type: 'mode', mode: 'mobile' }, { type: 'finished' }, { type: 'mobileReady', src: CLIP }, { type: 'playing' });

  expect(s.ended).toBe(true);
  expect(s.mobileSrc).toBeNull();
  expect(s.started).toBe(false);
  expect(introShowsVideo(s)).toBe(false);
  expect(introShowsPayoff(s)).toBe(true);
  expect(introShowsSkip(s)).toBe(false);
  expect(introCanPlay(s)).toBe(false);
});

test('phone: skip during play holds the painted frame under the payoff', () => {
  const s = run({ type: 'mode', mode: 'mobile' }, { type: 'mobileReady', src: CLIP }, { type: 'playing' }, { type: 'finished' });

  expect(s.ended).toBe(true);
  expect(s.started).toBe(true);
  expect(introShowsVideo(s)).toBe(true);
  expect(introShowsPayoff(s)).toBe(true);
  expect(introShowsSkip(s)).toBe(false);
});

test('phone: a play() that resolves after skip is not counted as started', () => {
  const s = run({ type: 'mode', mode: 'mobile' }, { type: 'mobileReady', src: CLIP }, { type: 'finished' }, { type: 'playing' });

  expect(s.started).toBe(false);
  expect(introShowsVideo(s)).toBe(false);
});

test('rotation or breakpoint change after the intro ended does not restart it', () => {
  const s = run(
    { type: 'mode', mode: 'mobile' },
    { type: 'mobileReady', src: CLIP },
    { type: 'playing' },
    { type: 'finished' },
    { type: 'mode', mode: 'desktop' },
    { type: 'playing' },
    { type: 'mode', mode: 'mobile' },
    { type: 'mobileReady', src: CLIP },
  );

  expect(s.ended).toBe(true);
  expect(s.started).toBe(false);
  expect(s.mobileSrc).toBeNull();
  expect(introCanPlay(s)).toBe(false);
  expect(introShowsVideo(s)).toBe(false);
  expect(introShowsSkip(s)).toBe(false);
  expect(introShowsPayoff(s)).toBe(true);
});

test('a breakpoint change during the intro resets the frame and clip but keeps it live', () => {
  const s = run({ type: 'mode', mode: 'mobile' }, { type: 'mobileReady', src: CLIP }, { type: 'playing' }, { type: 'mode', mode: 'desktop' });

  expect(s.ended).toBe(false);
  expect(s.started).toBe(false);
  expect(s.mobileSrc).toBeNull();
  expect(introCanPlay(s)).toBe(true);
  expect(introShowsSkip(s)).toBe(true);
});

test('reduced motion or Data Saver ("still") shows the payoff with no video or skip', () => {
  for (const s of [run({ type: 'mode', mode: 'still' }), run({ type: 'mode', mode: 'mobile' }, { type: 'mode', mode: 'still' })]) {
    expect(introShowsVideo(s)).toBe(false);
    expect(introShowsSkip(s)).toBe(false);
    expect(introShowsPayoff(s)).toBe(true);
    expect(reduce(s, { type: 'mobileReady', src: CLIP }).mobileSrc).toBeNull();
  }
});

test('the phone clip is cached as immutable only under its content-hashed name', () => {
  const config = readFileSync(resolve(process.cwd(), 'next.config.js'), 'utf8');
  const hero = readFileSync(resolve(process.cwd(), 'components/home/ScrollWorldHero.tsx'), 'utf8');

  expect(config).toContain("source: '/videos/boc-hero-office-m.9b623342.mp4'");
  expect(config).not.toContain("source: '/videos/:file*'");
  expect(hero).toContain(`'${CLIP}'`);

  // Netlify serves public/ files without next.config.js headers.
  const netlify = readFileSync(resolve(process.cwd(), 'netlify.toml'), 'utf8');
  const rules = netlify.split('[[headers]]').slice(1);
  expect(rules).toHaveLength(1);
  expect(rules[0]).toContain('for = "/videos/boc-hero-office-m.9b623342.mp4"');
  expect(rules[0]).toContain('Cache-Control = "public, max-age=31536000, immutable"');
});
