// Shared test data: a finished battle as the sim reports it.
import type { SimCompleteDetail } from '../src/core/records';

export const CITY = { 'sim-bmd': '2', 'sim-sam': '2', 'sim-cuas': '3' };

export const detail = (o: Partial<SimCompleteDetail> = {}): SimCompleteDetail => ({
  mode: 'full',
  asset: 'city',
  size: 'raid',
  posture: 'full',
  defence: 'B',
  strike: 'C',
  seed: 12,
  metrics: { def: 0.9, leak: 2, tgt: 4, bm: 0.75, cm: 0.9, dr: 0.95 },
  info: {
    asset: 'CITY',
    pattern: 'Raid (baseline)',
    posture: 'Layered, full magazines',
    base: false,
    shots: 40,
    empty: ['Akash'],
    early: false,
    degraded: [],
    passed: 0,
    down: 30,
    decoys: 2,
    bm: [3, 4],
    drEw: 3,
    dmg: { hits: 1, crit: 0, jets: 0, craters: 0 },
    jets: 0,
    strike: { n: 30, fail: 1, shot: 2, arr: 27, eff: 20 },
    sites: [],
  },
  ...o,
});

export const drill = (passed: number, down: number) =>
  detail({ mode: 'drill', tier: 3, strike: null, info: { ...detail().info!, passed, down } });
