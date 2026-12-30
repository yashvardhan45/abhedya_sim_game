// What grows and stands between the cities: woods, pines, palms, rocks, dunes and villages, always in the same places.
import { PLACES, RIDGES, at, onLand, toSegment, type Pt } from './world';

export interface Prop {
  pos: Pt;
  name: string;
}
/** How wide a picture of them is, in map units. */
export const SCENERY_WIDTH = 7.4;
const CELL = 6.2;

/** A number from 0 to 1 that belongs to a place. */
const chance = (i: number, j: number, k: number): number => {
  const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
};
/** Changes slowly from place to place, so that trees stand together in woods with open land between them. */
const patch = (p: Pt, size: number, k: number): number => {
  const u = p.x / size,
    v = p.y / size,
    i = Math.floor(u),
    j = Math.floor(v),
    [a, b] = [u - i, v - j].map((t) => t * t * (3 - 2 * t));
  return (
    (chance(i, j, k) * (1 - a) + chance(i + 1, j, k) * a) * (1 - b) +
    (chance(i, j + 1, k) * (1 - a) + chance(i + 1, j + 1, k) * a) * b
  );
};
const near = (p: Pt, c: Pt, r: number) => Math.exp(-(((p.x - c.x) / r) ** 2) - ((p.y - c.y) / r) ** 2);
// the same regions as in the colours of the ground (relief.ts)
const THAR = at(71.3, 27),
  KUTCH = at(70.2, 23.7),
  NORTH_EAST = at(94, 26),
  KERALA = at(75.4, 11),
  KONKAN = at(73.6, 16.5),
  CENTRE = at(82.5, 20.5);
const HIGH = ['Himalaya', 'Zanskar', 'Karakoram'];

/** What stands at a place, if anything; `a` and `b` are its chances. */
function grows(p: Pt, a: number, b: number): string | null {
  const ridge = (names: (n: string) => boolean) =>
    Math.min(
      ...RIDGES.filter((r) => names(r.name)).flatMap((r) => r.line.slice(1).map((q, i) => toSegment(p, r.line[i], q))),
    );
  const high = ridge((n) => HIGH.includes(n)),
    low = ridge((n) => !HIGH.includes(n));
  const woods = patch(p, 26, 7); // 0 to 1
  if (high < 13) return a < 0.14 ? 'rocks' : null; // the rest is snow
  if (high < 30) return a < woods * 0.9 ? 'pines' : a > 0.93 ? 'rocks' : null;
  const desert = near(p, THAR, 62) * 1.5 + 0.35 * near(p, KUTCH, 26);
  if (desert > 0.42) return a < 0.3 * woods ? 'dunes' : b < 0.05 ? 'lone' : b < 0.075 ? 'village' : null;
  if (b < 0.045) return 'village';
  const coast = [0, 1, 2, 3].some((i) => {
    const q = { x: p.x + [9, -9, 0, 0][i], y: p.y + [0, 0, 9, -9][i] };
    return p.y > at(80, 23).y && !onLand(q);
  });
  if (coast) return a < 0.5 ? 'palms' : null;
  if (low < 6 && a < 0.2) return 'rocks';
  const wet =
    near(p, NORTH_EAST, 85) +
    near(p, KERALA, 42) +
    near(p, KONKAN, 22) +
    0.6 * near(p, CENTRE, 60) +
    (low < 9 ? 0.3 : 0);
  if (woods + 0.35 * Math.min(1, wet) > 0.68) return a < 0.85 ? 'wood' : null;
  return b > 0.93 ? 'lone' : null;
}

let all: Prop[] | null = null;
/** All of them, from north to south, so that what is in front is drawn last. */
export function scenery(): readonly Prop[] {
  if (all) return all;
  all = [];
  for (let j = 0; j * CELL < 720; j++)
    for (let i = 0; i * CELL < 640; i++) {
      const pos = { x: (i + 0.15 + 0.7 * chance(i, j, 1)) * CELL, y: (j + 0.15 + 0.7 * chance(i, j, 2)) * CELL };
      if (!onLand(pos) || PLACES.some((c) => Math.hypot(c.pos.x - pos.x, c.pos.y - pos.y) < 13)) continue;
      const kind = grows(pos, chance(i, j, 3), chance(i, j, 4));
      if (kind) all.push({ pos, name: `prop-${kind}-${chance(i, j, 5) < 0.5 ? 0 : 1}` });
    }
  return all.sort((a, b) => a.pos.y - b.pos.y);
}
