// How fine the 3D picture is drawn when quality is on AUTO: as sharp as the graphics chip can keep smooth.
import { load, save } from '../core/storage';

/** Phones and tablets: simpler shaders, and a coarser picture to start from. */
export const LITE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** Milliseconds a picture should take, and what is too slow. Thirty steady ones a second are good for a phone; asking
 *  it for more would only make them blurred. */
const PACE = LITE ? { smooth: 27, slow: 38 } : { smooth: 14, slow: 21 };
/** More dots than this cost much and show little. */
const DOTS = 2.6e6;

/** The finest it starts from: one dot of the screen, unless the screen has very many. `scale` is screen units per dot. */
export const sharpest = (w: number, h: number, dpr: number) =>
  Math.max(1 / Math.min(2, dpr), Math.sqrt((w * h) / DOTS));

/**
 * Watches the time between frames and makes the picture coarser within a second when it is too slow. What it finds is
 * remembered, so that the next flight starts there; it then tries a little finer, as the computer may have been busy.
 */
export function createDetail(name: string, coarsest: number, set: (scale: number) => void) {
  const key = `detail-${name}`;
  let scale = 1,
    on = false,
    times: number[] = [],
    skip = 0, // frames after a change that say nothing yet
    rest = 0, // milliseconds in which nothing is tried
    before: { ms: number; scale: number } | null = null;
  function change(to: number): void {
    scale = to;
    set(to);
    save(key, 1, to);
    skip = 3;
  }
  return {
    /** Starts from the finest picture, or near what was found the last time. */
    start(sharp: number): void {
      const known = load<unknown>(key, 1, 0);
      scale = Math.min(coarsest, Math.max(sharp, typeof known === 'number' ? known * 0.87 : 0));
      set(scale);
      on = true;
      times = [];
      before = null;
      rest = 0;
      skip = 3;
    },
    stop(): void {
      on = false;
    },
    /** `ms` is the real time since the last picture. Shortened to 0.1 s, as the game does, slowness could never be told. */
    frame(ms: number): void {
      if (!on || ms > 3000) return; // the page was away
      if (skip > 0) return void skip--;
      if (rest > 0) return void (rest -= ms);
      times.push(ms);
      const all = times.reduce((a, b) => a + b, 0);
      if (all < (times.length < 5 ? 1500 : 400)) return;
      const mid = times.sort((a, b) => a - b)[times.length >> 1]; // one slow frame among good ones does not count
      times = [];
      if (before && mid > before.ms * 0.9) {
        // it did not help, so the picture is not what is slow (some browsers save power with 30 frames a second)
        change(before.scale);
        before = null;
        rest = 20_000;
        return;
      }
      before = null;
      if (mid <= PACE.slow || scale >= coarsest) return;
      before = { ms: mid, scale };
      change(Math.min(coarsest, scale * Math.min(2, Math.max(1.15, Math.sqrt(mid / PACE.smooth)))));
    },
  };
}
