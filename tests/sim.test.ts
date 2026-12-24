// Headless checks of the battle model: every pattern runs to the end, and the headline
// interception rates stay inside the bands it was calibrated to (see docs/CALIBRATION.md).
import { describe, expect, it } from 'vitest';
import { SIM } from '../src/legacy/sim';

type Metrics = Record<string, number | null>;
const mc = (o: Record<string, unknown>, n = 30) => SIM._mc(o, n) as Metrics;

describe('battle model', () => {
  it.each(['raid', 'mass', 'ru', 'ua', 'ir', 'us'])('runs the %s pattern to completion', (size) => {
    const r = mc({ posture: 'full', size }, 3);
    expect(r.def).not.toBeNull();
    expect(r.def!).toBeGreaterThanOrEqual(0);
    expect(r.def!).toBeLessThanOrEqual(1);
  });

  // [pattern, asset, posture, metric, min, max] — bands are ±~10 points around the 100-trial calibration.
  const bands: [string, string, string, string, number, number][] = [
    ['raid', 'city', 'full', 'bm', 0.74, 0.96],
    ['raid', 'city', 'thin', 'bm', 0.35, 0.62],
    ['ru', 'city', 'full', 'dr', 0.76, 0.95],
    ['ir', 'city', 'full', 'bm', 0.53, 0.78],
    ['us', 'city', 'full', 'bm', 0.4, 0.68],
  ];
  it.each(bands)('%s / %s / %s keeps %s within calibration', (size, asset, posture, key, lo, hi) => {
    const v = mc({ size, asset, posture })[key];
    expect(v).not.toBeNull();
    expect(v!).toBeGreaterThanOrEqual(lo);
    expect(v!).toBeLessThanOrEqual(hi);
  });

  it('more Tier 1 shield means more ballistic missiles stopped at the airbase', () => {
    const base = mc({ size: 'ir', asset: 'base', posture: 'full' }).bm!;
    const boosted = mc({ size: 'ir', asset: 'base', posture: 'full', bmd: 2 }).bm!;
    expect(boosted).toBeGreaterThan(base + 0.2);
  });
});
