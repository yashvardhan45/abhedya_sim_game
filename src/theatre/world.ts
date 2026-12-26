// The map for map defence: projection, cities, mountains and which points are on land.
// Units are those of the dashboard's India map (about 5 km each). Everything military here is made up:
// ranges, routes and mountain lines are stylised to play well, not to measure anything.
import { IN_STATES, NB_LAND } from '../legacy/geo';

export interface Pt {
  x: number;
  y: number;
}

const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
/** Longitude and latitude to map units (the same projection as the dashboard map). */
export const at = (lon: number, lat: number): Pt => ({
  x: 20.9343 * lon - 1427.244,
  y: -1202.272 * merc(lat) + 838.028,
});

export interface City {
  id: string;
  name: string;
  pos: Pt;
  /** weight in the national shield score */
  value: number;
}
const city = (id: string, name: string, lon: number, lat: number, value: number): City => ({
  id,
  name,
  pos: at(lon, lat),
  value,
});
export const CITIES: readonly City[] = [
  city('delhi', 'Delhi', 77.21, 28.61, 5),
  city('mumbai', 'Mumbai', 72.95, 19.1, 5),
  city('ahmedabad', 'Ahmedabad', 72.57, 23.02, 3),
  city('kolkata', 'Kolkata', 88.36, 22.57, 4),
  city('hyderabad', 'Hyderabad', 78.49, 17.39, 3),
  city('bengaluru', 'Bengaluru', 77.59, 12.97, 4),
  city('chennai', 'Chennai', 80.2, 13.08, 4),
];
/** The big cities, and the places that only one theatre defends. */
export const PLACES: readonly City[] = [
  ...CITIES,
  city('jaisalmer', 'Jaisalmer', 70.92, 26.91, 3),
  city('bikaner', 'Bikaner', 73.31, 28.02, 3),
  city('jodhpur', 'Jodhpur', 73.02, 26.24, 4),
  city('srinagar', 'Srinagar', 74.8, 34.08, 4),
  city('leh', 'Leh', 77.58, 34.15, 3),
  city('shimla', 'Shimla', 77.17, 31.1, 3),
  city('goa', 'Goa', 73.83, 15.49, 3),
  city('kochi', 'Kochi', 76.27, 9.93, 4),
  city('lakshadweep', 'Lakshadweep', 72.64, 10.57, 3),
  city('bhopal', 'Bhopal', 77.41, 23.26, 3),
  city('nagpur', 'Nagpur', 79.09, 21.15, 4),
];
export const placeOf = (id: string): City => PLACES.find((c) => c.id === id)!;

export interface Ridge {
  name: string;
  line: readonly Pt[];
}
const ridge = (name: string, ...pts: [number, number][]): Ridge => ({ name, line: pts.map(([a, b]) => at(a, b)) });
/** Low flyers behind one of these cannot be seen from the other side. */
export const RIDGES: readonly Ridge[] = [
  ridge(
    'Himalaya',
    [74, 34.2],
    [76.5, 32.6],
    [78.8, 30.9],
    [81, 29.4],
    [84.5, 28.3],
    [88.2, 27.5],
    [92.2, 27.5],
    [95.5, 28.4],
  ),
  ridge('Zanskar', [75.3, 34.75], [76.7, 33.9], [78.4, 32.8], [79.6, 31.6]),
  ridge('Karakoram', [74.4, 35.9], [76.3, 35.5], [77.8, 35], [79.2, 34.4]),
  ridge('Aravalli', [72.7, 24.6], [73.7, 25.5], [75, 27], [76.4, 28]),
  ridge('Vindhya', [74.5, 22.6], [77.5, 23.2], [80.5, 24.3], [83, 24.7]),
  ridge('Satpura', [73.9, 21.5], [76.5, 21.6], [78.5, 22.4], [80.8, 22.4]),
  ridge('Western Ghats', [73.8, 20.4], [73.7, 18.5], [74.2, 16.5], [74.9, 14.3], [75.6, 12.3], [76.6, 11.2]),
  ridge('Southern Ghats', [76.9, 10.4], [77.2, 9]),
  ridge('Eastern Ghats', [84.3, 19.3], [82.8, 18.3], [81.5, 17.6]),
  ridge('Eastern Ghats', [79.2, 15.6], [78.8, 13.8], [78.2, 12]),
  ridge('Patkai', [93.2, 23.5], [94.3, 25.5], [95.6, 27]),
];

// ---------- geometry ----------
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** How far along p→q (0–1) it crosses a–b, or null. */
export function crossing(p: Pt, q: Pt, a: Pt, b: Pt): number | null {
  const rx = q.x - p.x,
    ry = q.y - p.y,
    sx = b.x - a.x,
    sy = b.y - a.y,
    d = rx * sy - ry * sx;
  if (Math.abs(d) < 1e-9) return null;
  const t = ((a.x - p.x) * sy - (a.y - p.y) * sx) / d,
    u = ((a.x - p.x) * ry - (a.y - p.y) * rx) / d;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

const HILLTOP = 4.5;
/** The ridge a point stands on, if any. */
export const ridgeAt = (p: Pt): Ridge | null =>
  RIDGES.find((r) => r.line.some((b, i) => i > 0 && toSegment(p, r.line[i - 1], b) <= HILLTOP)) ?? null;

/** The first point along p→q hidden by a ridge, as a share of the way (1 = nothing in between). */
export function sightLimit(p: Pt, q: Pt, own: Ridge | null = ridgeAt(p)): number {
  let min = 1;
  for (const r of RIDGES) {
    if (r === own) continue; // from the top of a ridge you see over it
    for (let i = 1; i < r.line.length; i++) min = Math.min(min, crossing(p, q, r.line[i - 1], r.line[i]) ?? 1);
  }
  return min;
}

/** What the ground looks like from the air: hills, desert, coast or plain. */
export function landAt(p: Pt): 'mountain' | 'desert' | 'coast' | 'plain' {
  const near = RIDGES.some((r) => r.line.some((b, i) => i > 0 && toSegment(p, r.line[i - 1], b) <= 12));
  const north = at(74.2, 32.4);
  if (near || (p.x > north.x && p.y < north.y)) return 'mountain';
  const sand = at(74.2, 24.4),
    south = p.y > at(80, 23.4).y; // farther north, what is not India is another country, not the sea
  if (p.x < sand.x && p.y < sand.y) return 'desert';
  for (let i = 0; south && i < 8; i++)
    if (!onLand({ x: p.x + 11 * Math.cos((i * Math.PI) / 4), y: p.y + 11 * Math.sin((i * Math.PI) / 4) }))
      return 'coast';
  return 'plain';
}

/** Outlines of an SVG path made of m, l and z (relative or absolute). */
export function outlines(d: string): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] = [],
    x = 0,
    y = 0;
  for (const [, cmd, args] of d.matchAll(/([MmLlZz])([^MmLlZz]*)/g)) {
    if (cmd === 'z' || cmd === 'Z') {
      if (cur.length) ({ x, y } = cur[0]);
      continue;
    }
    const n = (args.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const rel = cmd === 'm' || cmd === 'l';
    for (let i = 0; i + 1 < n.length; i += 2) {
      x = rel ? x + n[i] : n[i];
      y = rel ? y + n[i + 1] : n[i + 1];
      if (i === 0 && (cmd === 'm' || cmd === 'M')) out.push((cur = []));
      cur.push({ x, y });
    }
  }
  return out;
}

interface Shape {
  pts: Pt[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const shapesOf = (d: string): Shape[] =>
  outlines(d).map((pts) => {
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    return { pts, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  });
let shapes: Shape[] | null = null;
let others: Shape[] | null = null;
function within({ pts, x0, y0, x1, y1 }: Shape, p: Pt): boolean {
  if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i],
      b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** True on Indian soil: the only place batteries can stand, but for ships. */
export function onLand(p: Pt): boolean {
  shapes ??= (IN_STATES as { d: string }[]).flatMap((s) => shapesOf(s.d));
  return shapes.some((s) => within(s, p));
}
/** True on open water, for ships. */
export function atSea(p: Pt): boolean {
  others ??= shapesOf(NB_LAND);
  // the other countries are drawn with holes in them, so inside means inside an odd number of outlines
  return !onLand(p) && others.filter((s) => within(s, p)).length % 2 === 0;
}
