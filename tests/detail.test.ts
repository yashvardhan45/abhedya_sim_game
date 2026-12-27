import { beforeEach, describe, expect, it } from 'vitest';
import { createDetail, sharpest } from '../src/world3d/detail';

/** A computer that needs `ms` for a frame at scale 1, less for a coarser one, and never less than `least`. */
function run(ms: number, seconds: number, least = 16.7, hitch = 0, sharp = 1) {
  let scale = 0;
  const seen: number[] = [],
    d = createDetail('test', 1.7, (s) => seen.push((scale = s)));
  d.start(sharp);
  let settled = 0,
    n = 0;
  for (let t = 0; t < seconds * 1000;) {
    const took = hitch && ++n % 40 === 0 ? hitch : Math.max(least, ms / scale ** 2),
      was = scale;
    d.frame(took);
    t += took;
    if (scale !== was) settled = t / 1000;
  }
  return { scale, settled, seen };
}

describe('the detail of the 3D picture', () => {
  beforeEach(() => localStorage.clear());
  it('stays sharp on a fast computer, also with a hitch now and then', () => {
    expect(run(9, 20, 16.7, 300).seen).toEqual([1]);
  });
  it('finds a smooth picture within a second and a half on a slow one', () => {
    const r = run(40, 20);
    expect(40 / r.scale ** 2).toBeLessThan(21);
    expect(r.settled).toBeLessThan(1.5);
  });
  it('does not take half a minute when a frame takes a whole second', () => {
    const r = run(1000, 60);
    expect(r.seen[1]).toBe(1.7);
    expect(run(1000, 4).seen.length).toBeGreaterThan(1);
  });
  it('goes back to the sharp picture when a coarser one does not help', () => {
    expect(run(9, 15, 33.3).scale).toBe(1);
  });
  it('remembers what it found, and tries a little finer the next time', () => {
    const first = run(40, 20).scale,
      next = run(40, 20);
    expect(next.seen[0]).toBeCloseTo(Math.max(1, first * 0.87));
    expect(next.settled).toBeLessThan(1);
  });
  it('leaves a picture chosen by hand alone', () => {
    const seen: number[] = [],
      d = createDetail('test', 1.7, (s) => seen.push(s));
    d.start(1);
    d.stop();
    for (let i = 0; i < 50; i++) d.frame(200);
    expect(seen).toEqual([1]);
  });
  it('uses every dot of a laptop screen, but not of a very large one', () => {
    expect(sharpest(1280, 720, 1.5)).toBeCloseTo(1 / 1.5);
    expect(sharpest(1920, 1080, 2)).toBeGreaterThan(0.8);
  });
});
