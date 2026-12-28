/**
 * State for the homepage hero intro (components/home/ScrollWorldHero.tsx).
 *
 * Kept as a pure reducer so skip, end-of-clip and resize behaviour can be
 * unit-tested without a browser. Rules:
 * - Once the intro has ended (played out, skipped or failed), it stays ended
 *   for the visit: nothing restarts it, a late deferred load is ignored and a
 *   play() that resolves afterwards is not counted as started.
 * - A device-mode change (rotation, breakpoint, reduced motion) clears the
 *   painted-frame flag and the phone clip source, so the matching poster
 *   shows again; the ended flag survives, so the payoff stays up.
 */
export type HeroMode = 'pending' | 'desktop' | 'mobile' | 'still';

export interface HeroIntroState {
  mode: HeroMode;
  /** Played out, skipped or failed; payoff showing; never restarts. */
  ended: boolean;
  /** A video frame has painted in the current mode, so the poster can fade. */
  started: boolean;
  /** Phone clip source, attached only after load and idle. */
  mobileSrc: string | null;
}

export type HeroIntroEvent =
  | { type: 'mode'; mode: HeroMode }
  | { type: 'mobileReady'; src: string }
  | { type: 'playing' }
  | { type: 'finished' };

export const initialHeroIntro: HeroIntroState = {
  mode: 'pending',
  ended: false,
  started: false,
  mobileSrc: null,
};

export function heroIntroReducer(state: HeroIntroState, event: HeroIntroEvent): HeroIntroState {
  switch (event.type) {
    case 'mode':
      if (event.mode === state.mode) return state;
      return { mode: event.mode, ended: state.ended, started: false, mobileSrc: null };
    case 'mobileReady':
      if (state.ended || state.mode !== 'mobile' || state.mobileSrc === event.src) return state;
      return { ...state, mobileSrc: event.src };
    case 'playing':
      if (state.ended || state.started) return state;
      return { ...state, started: true };
    case 'finished':
      if (state.ended) return state;
      return { ...state, ended: true };
    default:
      return state;
  }
}

/** The cinematic may start or keep playing only while the intro is live. */
export function introCanPlay(state: HeroIntroState): boolean {
  return !state.ended && (state.mode === 'desktop' || state.mode === 'mobile');
}

/**
 * Render <video> elements only while they can show something: during the
 * intro, or after it ended on a frame that already painted in this mode.
 * An intro that ended before any frame painted (skipped before load, or a
 * mode change after the end) keeps the poster and payoff and downloads nothing.
 */
export function introShowsVideo(state: HeroIntroState): boolean {
  if (state.mode !== 'desktop' && state.mode !== 'mobile') return false;
  return !state.ended || state.started;
}

/** Skip control: only while the intro is live. */
export function introShowsSkip(state: HeroIntroState): boolean {
  return introCanPlay(state);
}

/** Payoff overlay: after the intro, or straight away for the still mode. */
export function introShowsPayoff(state: HeroIntroState): boolean {
  return state.ended || state.mode === 'still';
}
