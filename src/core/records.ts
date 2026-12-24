// What a finished battle looks like as the sim reports it ('sim:complete'), plus small grade helpers.
// The history, bests, XP and ranks built from these live in career.ts.

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';
export const GRADES: readonly Grade[] = ['A', 'B', 'C', 'D', 'F'];

export interface SimCompleteDetail {
  mode: 'full' | 'drill';
  tier?: number;
  asset: string;
  size: string;
  posture: string;
  defence: Grade;
  strike: Grade | null;
  metrics: Partial<Record<MetricKey, number | null>>;
  /** Labels and counts for the debrief screen (added by the sim; absent in older saves and tests). */
  info?: RunInfo;
  /** The run's random seed: with the settings and the player's actions it reproduces the battle. */
  seed?: number;
}

export type MetricKey =
  'bm' | 'cm' | 'dr' | 'fpv' | 'ac' | 'leak' | 'tgt' | 'def' | 'strike' | 'jets' | 'craters' | 'hits' | 'crit';

export interface RunInfo {
  asset: string;
  pattern: string;
  posture: string;
  base: boolean;
  shots: number;
  empty: string[];
  early: boolean;
  degraded: string[];
  passed: number;
  /** hostile tracks stopped (shot down or jammed), decoys excluded */
  down: number;
  decoys: number;
  bm: [number, number];
  drEw: number;
  dmg: { hits: number; crit: number; jets: number; craters: number };
  jets: number;
  strike: { n: number; fail: number; shot: number; arr: number; eff: number };
  sites: { label: string; state: string }[];
}

/** Best grades for one setup (defended asset, attack pattern and magazines). */
export interface Best {
  defence: Grade;
  strike: Grade | null;
  runs: number;
}

/** Sent as 'records:saved' after a battle is stored (defined with the store in career.ts). */
export type { RecordSaved } from './career';

export const setupKey = (d: { asset: string; size: string; posture: string }) => `${d.asset}|${d.size}|${d.posture}`;

/** True when grade a is better than grade b (a missing b always loses). */
export function better(a: Grade | null, b: Grade | null): boolean {
  if (a === null) return false;
  if (b === null) return true;
  return GRADES.indexOf(a) < GRADES.indexOf(b);
}

export const isGrade = (g: unknown): g is Grade => typeof g === 'string' && (GRADES as readonly string[]).includes(g);
