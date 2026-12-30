// Fighting by hand: the game keeps the 3D gun (gunner.html) and the cockpit (fighter.html) in frames, sends them what
// is coming, and gets the result back. Training is the same frame, asked for a game of its own.
// Both sides use this file, so they always match.
import { BOGEYS, type BogeyType } from '../fighter/sim';
import { LANDS, type Land } from '../world3d/terrain';

export interface Duty {
  drones: number;
  raid: number;
  seed: number;
  /** the city being defended, for the screen */
  place: string;
  site: 'rooftop' | 'mountain' | 'outpost';
  time: 'day' | 'dusk' | 'night';
  /** the gun, or the counter-drone kit */
  role: 'aa' | 'cuav';
  /** what the raid is like, for the gun and the cockpit alike */
  rain: boolean;
  jammed: boolean;
}
const flags = (d: { rain: boolean; jammed: boolean }) => ({ rain: d.rain ? '1' : '0', jammed: d.jammed ? '1' : '0' });
const readFlags = (q: URLSearchParams) => ({ rain: q.get('rain') === '1', jammed: q.get('jammed') === '1' });
const LIGHTS = ['day', 'dusk', 'night'] as const;
/** Raids come round the clock, so the light tells the player what to expect: every third one is at night. */
export const lightOf = (raid: number): Duty['time'] => LIGHTS[(raid - 1) % 3];

/** What the game sends when the player takes the gun. */
export interface GunOrder {
  abhedya: 'gun-start';
  order: string;
  muted: boolean;
}
export function orderOf(d: Duty, muted: boolean): GunOrder {
  const { drones, raid, seed, place, site, time, role } = d;
  return {
    abhedya: 'gun-start',
    order: new URLSearchParams({
      duty: String(drones),
      raid: String(raid),
      run: String(seed),
      place,
      post: site,
      light: time,
      kit: role,
      ...flags(d),
    }).toString(),
    muted,
  };
}
const SITES = ['rooftop', 'mountain', 'outpost'] as const;
export function readOrder(v: unknown): { duty: Duty; muted: boolean } | null {
  const o = v as Partial<GunOrder> | null;
  if (!o || typeof o !== 'object' || o.abhedya !== 'gun-start' || typeof o.order !== 'string') return null;
  const duty = readDuty(new URLSearchParams(o.order));
  return duty && { duty, muted: o.muted === true };
}

/** A seed from a link; null if it is not one, or too big for the online history to store. */
export function readSeed(v: string | null): number | null {
  return v && /^\d{1,10}$/.test(v) && Number(v) < 2 ** 31 ? Number(v) : null;
}

/** The swarm in an order, or null when it makes no sense. */
function readDuty(link: URLSearchParams): Duty | null {
  const whole = (k: string, max: number) => {
    const v = link.get(k) ?? '';
    return /^\d{1,10}$/.test(v) && Number(v) <= max ? Number(v) : null;
  };
  const drones = whole('duty', 24),
    raid = whole('raid', 99),
    seed = readSeed(link.get('run'));
  if (!drones || !raid || seed === null) return null;
  return {
    drones,
    raid,
    seed,
    place: (link.get('place') ?? '').slice(0, 30) || 'the city',
    site: SITES.find((x) => x === link.get('post')) ?? 'rooftop',
    time: LIGHTS.find((t) => t === link.get('light')) ?? 'day',
    role: link.get('kit') === 'cuav' ? 'cuav' : 'aa',
    ...readFlags(link),
  };
}

// ---------- the cockpit ----------
export const MAX_BOGEYS = 8;
export interface Sortie {
  /** what the player will meet, in the order the result is counted in */
  bogeys: BogeyType[];
  raid: number;
  seed: number;
  /** the city behind the fight */
  place: string;
  land: Land;
  time: Duty['time'];
  rain: boolean;
  jammed: boolean;
  /** missiles on the rails */
  arms: number;
  /** compass course towards the enemy, in degrees */
  course: number;
}
export interface AirOrder {
  abhedya: 'air-start';
  order: string;
  muted: boolean;
}
export function sortieOf(s: Sortie, muted: boolean): AirOrder {
  return {
    abhedya: 'air-start',
    order: new URLSearchParams({
      bogeys: s.bogeys.join(','),
      raid: String(s.raid),
      run: String(s.seed),
      place: s.place,
      land: s.land,
      light: s.time,
      arms: String(s.arms),
      course: String(s.course),
      ...flags(s),
    }).toString(),
    muted,
  };
}
export function readSortie(v: unknown): { sortie: Sortie; muted: boolean } | null {
  const o = v as Partial<AirOrder> | null;
  if (!o || typeof o !== 'object' || o.abhedya !== 'air-start' || typeof o.order !== 'string') return null;
  const link = new URLSearchParams(o.order),
    whole = (k: string, max: number) =>
      /^\d{1,4}$/.test(link.get(k) ?? '') ? Math.min(max, Number(link.get(k))) : null,
    bogeys = (link.get('bogeys') ?? '').split(',').map((x) => BOGEYS.find((b) => b === x)),
    raid = whole('raid', 99),
    arms = whole('arms', 8),
    course = whole('course', 359),
    seed = readSeed(link.get('run'));
  if (!bogeys.length || bogeys.length > MAX_BOGEYS || bogeys.includes(undefined)) return null;
  if (!raid || arms === null || course === null || seed === null) return null;
  return {
    muted: o.muted === true,
    sortie: {
      bogeys: bogeys as BogeyType[],
      raid,
      arms,
      course,
      seed,
      place: (link.get('place') ?? '').slice(0, 30) || 'the city',
      land: LANDS.find((l) => l === link.get('land')) ?? 'plain',
      time: LIGHTS.find((t) => t === link.get('light')) ?? 'day',
      ...readFlags(link),
    },
  };
}
export interface AirDone {
  abhedya: 'air-done';
  /** false when the player went back without starting */
  fought: boolean;
  /** places in the order's list */
  down: number[];
  passed: number[];
  /** the player's aircraft was shot down */
  lost: boolean;
  /** percent of the aircraft that was shot away, 0 when it came home whole */
  hurt: number;
  arms: number;
  muted: boolean;
}

/** What the frame tells the game: it has loaded, the player leaves training, or comes back from a fight. */
export type DutyNews =
  | { abhedya: 'gun-ready' }
  | { abhedya: 'gun-exit'; muted: boolean }
  | {
      abhedya: 'gun-done';
      /** false when the player went back without starting */
      fought: boolean;
      down: number;
      passed: number;
      muted: boolean;
    }
  | AirDone;
export function readNews(v: unknown): DutyNews | null {
  if ((v as { abhedya?: unknown } | null)?.abhedya === 'air-done') {
    const a = v as Partial<AirDone>,
      list = (x: unknown): x is number[] =>
        Array.isArray(x) && x.length <= MAX_BOGEYS && x.every((i) => Number.isInteger(i) && i >= 0 && i < MAX_BOGEYS);
    if (!list(a.down) || !list(a.passed) || !Number.isInteger(a.arms) || a.arms! < 0) return null;
    return {
      abhedya: 'air-done',
      fought: a.fought === true,
      down: [...a.down],
      passed: [...a.passed],
      lost: a.lost === true,
      hurt: typeof a.hurt === 'number' && a.hurt > 0 ? Math.min(100, Math.round(a.hurt)) : 0,
      arms: a.arms!,
      muted: a.muted === true,
    };
  }
  const n = v as Partial<Extract<DutyNews, { abhedya: 'gun-done' }>> | null;
  if (!n || typeof n !== 'object') return null;
  if ((n.abhedya as string) === 'gun-ready') return { abhedya: 'gun-ready' };
  if ((n.abhedya as string) === 'gun-exit') return { abhedya: 'gun-exit', muted: n.muted === true };
  const count = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
  if (n.abhedya !== 'gun-done' || !count(n.down) || !count(n.passed)) return null;
  return { abhedya: 'gun-done', fought: n.fought === true, down: n.down, passed: n.passed, muted: n.muted === true };
}
