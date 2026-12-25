// A simple planner that knows the intel, for tests and dev builds: covers the threatened cities in order of need.
import {
  UNITS,
  canScramble,
  costOf,
  place,
  repair,
  repairCost,
  scramble,
  strike,
  strikeSaves,
  strikeSites,
  type State,
  type ThreatType,
  type UnitType,
} from './sim';
import { CITIES, dist, type Pt } from './world';

const cityPos = (id: string) => CITIES.find((c) => c.id === id)!.pos;

/** Tries the spot, then rings around it. */
function near(s: State, type: UnitType, want: Pt): boolean {
  for (let r = 0; r <= 30; r += 5)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (place(s, type, { x: want.x + Math.cos(a) * r, y: want.y + Math.sin(a) * r })) return true;
    }
  return false;
}

/** `hitBack`: spends what is left on the launch site that sends the most. */
export function plan(s: State, hitBack = false): void {
  for (const u of s.units) if (u.out && s.credits >= repairCost(s, u)) repair(s, u.id);
  const want: Record<ThreatType, UnitType[]> = {
    drone: ['radar', 'short', 'medium', 'short'],
    cruise: ['medium', 'radar', 'medium'],
    jet: ['medium', 'long'],
    hunter: ['radar', 'medium'],
    ballistic: ['bmd', 'bmd'],
    decoy: [],
  };
  for (let round = 0; round < 4; round++)
    for (const g of s.plan) {
      const c = cityPos(g.city);
      const type = want[g.type][round];
      if (!type) continue;
      const reach = Math.max(18, UNITS[type].range * 0.6);
      const have = s.units.filter((u) => u.type === type && dist(u.pos, c) <= reach).length;
      const need = want[g.type].slice(0, round + 1).filter((t) => t === type).length;
      if (have >= need || s.credits < costOf(s, type)) continue;
      const d = dist(g.axis.from, c),
        out = type === 'short' ? 5 : 10;
      near(s, type, { x: c.x + ((g.axis.from.x - c.x) / d) * out, y: c.y + ((g.axis.from.y - c.y) / d) * out });
    }
  if (!hitBack) return;
  const [site] = strikeSites(s).sort((a, b) => strikeSaves(s, b.id) - strikeSaves(s, a.id));
  if (site) strike(s, site.id);
}

/** Sends the fighters to the first raiders near a city that no sensor sees; in fog, to the first ones on the map. */
export function react(s: State): void {
  if (!canScramble(s)) return;
  const t = s.threats.find(
    (x) => x.delay <= 0 && x.tracked === s.fog && x.length - x.gone < 45 && x.type !== 'ballistic',
  );
  if (t) scramble(s, t.city ? cityPos(t.city) : t.pos);
}
