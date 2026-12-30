// A simple planner that knows the intel, for tests and dev builds: covers the threatened cities in order of need.
import {
  SCENARIOS,
  THREATS,
  UNITS,
  afloat,
  canScramble,
  cantPlace,
  costOf,
  exposure,
  groundOf,
  jammed,
  mend,
  place,
  repair,
  repairCost,
  scramble,
  strike,
  strikeSaves,
  strikeSites,
  type Group,
  type Scenario,
  type State,
  type ThreatType,
  type UnitType,
} from './sim';
import { RIDGES, dist, placeOf, type Pt } from './world';

const cityPos = (id: string) => placeOf(id).pos;

const missile = (type: UnitType) => type === 'medium' || type === 'long';
/** Tries the spot, then rings around it; missiles stay out of the jamming. */
export function near(s: State, type: UnitType, want: Pt, ashore: boolean): boolean {
  for (let r = 0; r <= 30; r += 5)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const p = { x: want.x + Math.cos(a) * r, y: want.y + Math.sin(a) * r };
      if (missile(type) && jammed(s, p)) continue;
      if (!(ashore && afloat(s, type, p)) && place(s, type, p)) return true;
    }
  return false;
}

/** The crest near a city from which a radar sees the most of the last stretch to it, where the batteries can shoot. */
function lookout(s: State, city: string, usual: Pt, groups: readonly Group[]): Pt {
  const c = cityPos(city),
    spots = [usual];
  for (const r of RIDGES)
    for (let i = 1; i < r.line.length; i++)
      for (let k = 0; k <= 1; k += 0.1) {
        const [a, b] = [r.line[i - 1], r.line[i]],
          p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
        if (dist(p, c) <= 36 && !cantPlace(s, 'radar', p)) spots.push(p);
      }
  const seen = (p: Pt) =>
    groups
      .filter((g) => g.city === city && THREATS[g.type].low)
      .reduce((n, g) => {
        const k = Math.min(1, 45 / dist(g.axis.from, c)),
          from = { x: c.x + (g.axis.from.x - c.x) * k, y: c.y + (g.axis.from.y - c.y) * k };
        return n + exposure([{ type: 'radar', pos: p, out: false }], [from, c], s.tech, groundOf(s)) * g.count;
      }, 0);
  return spots.map((p) => ({ p, n: seen(p) })).reduce((a, b) => (b.n > a.n * 1.1 ? b : a)).p;
}

/** `hitBack`: spends what is left on the launch site that sends the most. `naive`: ignores what is special about
 *  the theatre, to see whether it matters. `groups`: the raid it prepares for. */
export function plan(s: State, hitBack = false, naive = false, groups: readonly Group[] = s.plan): void {
  const here: Partial<Scenario> = naive ? {} : SCENARIOS[s.scenario];
  for (const u of s.units) if (u.out && s.funds >= repairCost(s, u)) repair(s, u.id);
  const want: Record<ThreatType, UnitType[]> = {
    drone: ['radar', 'short', 'medium', 'short'],
    cruise: ['medium', 'radar', 'medium'],
    jet: ['medium', 'long'],
    hunter: ['radar', 'medium'],
    ballistic: ['bmd', 'bmd'],
    decoy: [],
  };
  for (let round = 0; round < 4; round++)
    for (const g of groups) {
      const c = cityPos(g.city);
      const type = want[g.type][round];
      if (!type) continue;
      const reach = Math.max(18, UNITS[type].range * 0.6, type === 'radar' && here.ground ? 36 : 0);
      const have = s.units.filter((u) => u.type === type && dist(u.pos, c) <= reach).length;
      const need = want[g.type].slice(0, round + 1).filter((t) => t === type).length;
      if (have >= need || s.funds < costOf(s, type)) continue;
      // missiles go behind the city when its front is jammed
      const d = dist(g.axis.from, c),
        far = here.debris ? 26 : 10, // to stop them before their debris can reach the city
        out = type === 'short' ? 5 : type === 'bmd' ? far : missile(type) && s.jam?.city === g.city ? -5 : 10,
        spot = { x: c.x + ((g.axis.from.x - c.x) / d) * out, y: c.y + ((g.axis.from.y - c.y) / d) * out };
      near(s, type, type === 'radar' && here.ground ? lookout(s, g.city, spot, groups) : spot, !here.ships);
    }
  // what is left goes into the cities, the biggest first
  for (const c of [...s.cities].sort((a, b) => placeOf(b.id).value - placeOf(a.id).value)) mend(s, c.id);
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
