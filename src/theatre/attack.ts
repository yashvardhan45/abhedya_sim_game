// Attack mode: a war game in which the player is the enemy and looks for the holes in the shield. The computer places
// the batteries first; the player sees them, then plans the raid. The battle itself is the same as ever (sim.ts).
import { near, plan } from './bot';
import {
  NO_MONEY,
  PRICE,
  SCENARIOS,
  THREAT_TYPES,
  WORTH,
  arsenal,
  costAt,
  costOf,
  drawn,
  place,
  raidsIn,
  type BudgetId,
  type Group,
  type Scenario,
  type ScenarioId,
  type State,
  type ThreatType,
  type UnitType,
} from './sim';
import { at, dist, placeOf } from './world';

export const WAVES = 3;
/** The raiders on sale, in the order of their cards, and how many come at a time. */
export const PACKS: Partial<Record<ThreatType, { name: string; short: string; count: number; about: string }>> = {
  drone: {
    name: 'Drones',
    short: 'DRONES',
    count: 4,
    about: 'Cheap and slow. They empty launchers and slip through in numbers.',
  },
  decoy: { name: 'Decoys', short: 'DECOYS', count: 2, about: 'Do no harm, but batteries waste missiles on them.' },
  cruise: {
    name: 'Cruise missiles',
    short: 'CRUISE',
    count: 2,
    about: 'Fly low, by the way that radars see the least of.',
  },
  jet: { name: 'Strike jets', short: 'JETS', count: 1, about: 'Hit hard, but every radar sees them from far away.' },
  hunter: { name: 'Radar hunters', short: 'HUNTERS', count: 1, about: 'Knock out the radars nearest to the city.' },
  ballistic: { name: 'Ballistic missiles', short: 'BALLISTIC', count: 1, about: 'Only AAD interceptors stop them.' },
};
export const RAIDERS = Object.keys(PACKS) as ThreatType[];

/** How well the computer is paid to defend (FOE_MONEY in sim.ts). */
export const FOES: Record<BudgetId, { name: string; about: string; bonus: number }> = {
  lean: { name: 'Thin shield', about: 'An eighth less money for the defender.', bonus: 0.8 },
  standard: { name: 'Standard shield', about: 'What each front was planned for.', bonus: 1 },
  generous: { name: 'Strong shield', about: 'A sixth more money for the defender.', bonus: 1.3 },
};

/** XP for attacking a shield that has to be found first. */
export const HIDDEN_BONUS = 1.25;

/** Which raid first brings a kind of raider here, or null if none does. */
export function comesIn(scenario: ScenarioId, type: ThreatType, raids = raidsIn(scenario)): number | null {
  if (type === 'decoy') return 1;
  for (let raid = 1; raid <= raids; raid++) if (arsenal(scenario, raid)[type]) return raid;
  return null;
}
/** How many times what a theatre usually sends the player can send. It is little on purpose: a raid of only one kind
 *  must not be the answer to everything, so what is left of the money has to go into other raiders. */
const SPARE = 1.5,
  SPARE_HUNTERS = 2.5;
/** How many of a kind there are for one raid. */
export function stock(s: State, type: ThreatType): number {
  const pack = PACKS[type]!.count,
    more = SCENARIOS[s.scenario].war?.stock ?? 1,
    has = arsenal(s.scenario, s.raid)[type];
  if (type === 'decoy') return 4 + 4 * s.raid;
  // few at first, or one salvo would finish a city before the defender can answer
  if (type === 'ballistic') return Math.min(2 * has, 2 * s.raid);
  return Math.ceil((has * more * (type === 'hunter' ? SPARE_HUNTERS : SPARE)) / pack) * pack;
}
export const booked = (s: State, type: ThreatType): number =>
  s.plan.reduce((n, g) => n + (g.type === type ? g.count : 0), 0);
export const packPrice = (type: ThreatType): number => PRICE[type] * PACKS[type]!.count;

/** Why no more of these can be sent, or null when they can. */
export function cantBook(s: State, type: ThreatType): string | null {
  if (!s.red || s.phase !== 'plan') return 'You can only plan between raids';
  if (!stock(s, type)) {
    const raid = comesIn(s.scenario, type);
    return raid === null ? 'Not used on this front' : `Ready from raid ${raid}`;
  }
  if (booked(s, type) + PACKS[type]!.count > stock(s, type)) return 'All of them are in this raid already';
  if (s.red.funds < packPrice(type)) return NO_MONEY;
  return null;
}
/** Adds one pack to the raid: from a launch site, at a city, in a wave. */
export function book(s: State, type: ThreatType, axis: string, city: string, wave = 1): boolean {
  const from = SCENARIOS[s.scenario].axes.find((a) => a.id === axis);
  if (cantBook(s, type) || !from || !s.cities.some((c) => c.id === city) || !(wave >= 1 && wave <= WAVES)) return false;
  s.red!.funds -= packPrice(type);
  const same = s.plan.find((g) => g.type === type && g.axis.id === axis && g.city === city && g.wave === wave);
  if (same) same.count += PACKS[type]!.count;
  else s.plan.push({ type, count: PACKS[type]!.count, axis: from, city, wave });
  s.plan.sort((a, b) => a.wave! - b.wave!);
  return true;
}
/** Takes one pack of a group back out; all of the money returns. */
export function unbook(s: State, g: Group): void {
  if (!s.red || s.phase !== 'plan' || !s.plan.includes(g)) return;
  g.count -= PACKS[g.type]!.count;
  s.red.funds += packPrice(g.type);
  if (g.count <= 0) s.plan = s.plan.filter((x) => x !== g);
}

/** How far to the side of the way in the batteries of a city may stand, in degrees. */
const TURN = 40;
/** What the computer prepares for: anything there is, everywhere, and first of all what was hit last time. Which city it
 *  cares for most at first, and which side of it the batteries stand on, differs from game to game. */
export function expected(s: State): Group[] {
  const { cities, axes } = SCENARIOS[s.scenario],
    last = s.red?.last ?? [],
    has = arsenal(s.scenario, s.raid),
    hit = (city: string) => last.reduce((n, g) => n + (g.city === city ? g.count * WORTH[g.type] : 0), 0);
  return cities
    .map((c, i) => ({
      ...c,
      care: c.value * (0.5 + drawn(s.seed, 400 + i)),
      turn: ((2 * drawn(s.seed, 420 + i) - 1) * TURN * Math.PI) / 180,
    }))
    .filter((c) => s.cities.some((x) => x.id === c.id && x.hp > 0)) // nothing is left to defend in the others
    .sort((a, b) => hit(b.id) - hit(a.id) || b.care - a.care)
    .flatMap((c) => {
      const near = [...axes].sort((a, b) => dist(a.from, c.pos) - dist(b.from, c.pos))[0],
        x = near.from.x - c.pos.x,
        y = near.from.y - c.pos.y,
        [sin, cos] = [Math.sin(c.turn), Math.cos(c.turn)],
        guess = { ...near, from: { x: c.pos.x + x * cos - y * sin, y: c.pos.y + x * sin + y * cos } };
      return THREAT_TYPES.filter((t) => t !== 'decoy' && has[t]).map((type): Group => {
        const axis = last.find((g) => g.city === c.id && g.type === type)?.axis ?? guess;
        return { type, count: has[type], axis, city: c.id };
      });
    });
}
/** The computer spends its budget before the player plans. */
export function defend(s: State): void {
  const { posts } = SCENARIOS[s.scenario];
  if (posts && s.raid === 1) return garrison(s, posts);
  const raid = expected(s);
  plan(s, false, false, raid);
  // all it planned for stands and there is money left: more of the same, where it was hit first
  const more: UnitType[] = raid.some((g) => g.type === 'ballistic') ? ['medium', 'bmd', 'short'] : ['medium', 'short'],
    ways = [...new Map(raid.map((g) => [g.city, g])).values()];
  for (const type of more.flatMap((t) => [t, t]))
    for (const { axis, city } of ways) {
      if (s.funds < costOf(s, type)) continue;
      const c = placeOf(city).pos,
        k = 14 / dist(axis.from, c);
      near(s, type, { x: c.x + (axis.from.x - c.x) * k, y: c.y + (axis.from.y - c.y) * k }, true);
    }
}

/** The first shield of a mission: always the same batteries in the same places, on top of the defender's money. */
function garrison(s: State, posts: NonNullable<Scenario['posts']>): void {
  if (s.units.length) return;
  for (const [type, lon, lat] of posts) {
    const pos = at(lon, lat),
      cost = costAt(s, type, pos);
    s.funds += cost;
    s.book.granted += cost;
    place(s, type, pos);
  }
}

/** The usual way at a city: from the nearest launch site. */
export const nearestAxis = (s: State, city: string): string =>
  [...SCENARIOS[s.scenario].axes].sort((a, b) => dist(a.from, placeOf(city).pos) - dist(b.from, placeOf(city).pos))[0]
    .id;
