// The rules of the game, with no graphics: buy and place units, hold against a raid, strike back, and again.
// Every raid is drawn from the seed, so the same seed and the same deployment give the same battle.
import type { TechId } from './research';
import { CITIES, at, dist, onLand, ridgeAt, sightLimit, type City, type Pt } from './world';

export type UnitType = 'radar' | 'aew' | 'long' | 'medium' | 'short' | 'bmd';
export type ThreatType = 'drone' | 'cruise' | 'jet' | 'hunter' | 'ballistic' | 'decoy';

interface UnitSpec {
  name: string;
  short: string;
  about: string;
  cost: number;
  /** how far it shoots; 0 for sensors */
  range: number;
  /** how far it sees high flyers and low flyers */
  high: number;
  low: number;
  rounds: number;
  interval: number;
  hit: Partial<Record<ThreatType, number>>;
}
export const UNITS: Record<UnitType, UnitSpec> = {
  radar: {
    name: 'Radar',
    short: 'RADAR',
    about: 'Finds targets for every battery. Hills hide low flyers from it, unless it stands on one.',
    cost: 80,
    range: 0,
    high: 95,
    low: 36,
    rounds: 0,
    interval: 1,
    hit: {},
  },
  aew: {
    name: 'Radar aircraft',
    short: 'AEW',
    about: 'Looks down over the hills and sees everything around it. Radar hunters cannot reach it.',
    cost: 240,
    range: 0,
    high: 85,
    low: 70,
    rounds: 0,
    interval: 1,
    hit: {},
  },
  short: {
    name: 'Guns and lasers',
    short: 'GUNS',
    about: 'Cheap and tireless against drones, but only close by.',
    cost: 60,
    range: 14,
    high: 14,
    low: 12,
    rounds: 70,
    interval: 0.55,
    hit: { drone: 0.6, cruise: 0.3, hunter: 0.25 },
  },
  medium: {
    name: 'Medium missiles',
    short: 'MEDIUM',
    about: 'The all-rounder: drones, cruise missiles and jets.',
    cost: 140,
    range: 32,
    high: 32,
    low: 12,
    rounds: 18,
    interval: 1.3,
    hit: { drone: 0.75, cruise: 0.65, jet: 0.55, hunter: 0.5 },
  },
  long: {
    name: 'Long-range missiles',
    short: 'LONG',
    about: 'Reaches jets before they arrive. Too precious to spend on drones.',
    cost: 250,
    range: 62,
    high: 62,
    low: 12,
    rounds: 14,
    interval: 1.5,
    hit: { cruise: 0.55, jet: 0.75, hunter: 0.55 },
  },
  bmd: {
    name: 'Missile shield',
    short: 'BMD',
    about: 'The only answer to ballistic missiles, and good for nothing else.',
    cost: 220,
    range: 48,
    high: 60,
    low: 0,
    rounds: 12,
    interval: 0.8,
    hit: { ballistic: 0.7 },
  },
};
export const UNIT_TYPES = Object.keys(UNITS) as UnitType[];
export const MAX_AEW = 2;
const SPACING = 4;

interface ThreatSpec {
  name: string;
  speed: number;
  low: boolean;
  damage: number;
}
export const THREATS: Record<ThreatType, ThreatSpec> = {
  drone: { name: 'Drones', speed: 4.2, low: true, damage: 5 },
  cruise: { name: 'Cruise missiles', speed: 8.5, low: true, damage: 14 },
  jet: { name: 'Strike jets', speed: 9.5, low: false, damage: 18 },
  hunter: { name: 'Radar hunters', speed: 13, low: false, damage: 0 },
  ballistic: { name: 'Ballistic missiles', speed: 26, low: false, damage: 26 },
  // only in fog of war: looks like a cruise missile until a sensor identifies it
  decoy: { name: 'Decoys', speed: 8.5, low: true, damage: 0 },
};
export const THREAT_TYPES = Object.keys(THREATS) as ThreatType[];

export type FrontId = 'west' | 'south' | 'nation';
export type MissionId = 'm1' | 'm2' | 'm3';
export type ScenarioId = FrontId | MissionId;
export interface Axis {
  id: string;
  name: string;
  from: Pt;
}
export interface Scenario {
  name: string;
  about: string;
  cities: readonly City[];
  axes: readonly Axis[];
  credits: number;
  income: number;
  /** size of the raids */
  force: number;
  /** XP multiplier */
  bonus: number;
  /** campaign missions: fixed raids in place of drawn ones, and which units can be bought */
  script?: readonly (readonly Group[])[];
  units?: readonly UnitType[];
}
const axis = (id: string, name: string, lon: number, lat: number): Axis => ({ id, name, from: at(lon, lat) });
const AXES = {
  northwest: axis('northwest', 'North-west', 70, 32),
  desert: axis('desert', 'Western desert', 67.3, 26.3),
  arabian: axis('arabian', 'Arabian Sea', 67.3, 18.8),
  southwest: axis('southwest', 'South-west sea', 70, 11.2),
  south: axis('south', 'Southern ocean', 79, 5),
  bay: axis('bay', 'Bay of Bengal', 87.2, 14.5),
  northeast: axis('northeast', 'Northern mountains', 86.5, 31),
};
const group = (type: ThreatType, count: number, from: keyof typeof AXES, city: string): Group => ({
  type,
  count,
  axis: AXES[from],
  city,
});
const cities = (...ids: string[]) => CITIES.filter((c) => ids.includes(c.id));
export const SCENARIOS: Record<ScenarioId, Scenario> = {
  west: {
    name: 'Western front',
    about: 'Delhi, Ahmedabad and Mumbai. Open desert, with the Aravalli hills in the middle.',
    cities: cities('delhi', 'ahmedabad', 'mumbai'),
    axes: [AXES.northwest, AXES.desert, AXES.arabian],
    credits: 900,
    income: 330,
    force: 1,
    bonus: 1,
  },
  south: {
    name: 'Peninsula',
    about: 'Bengaluru, Chennai and Hyderabad. Sea on every side and mountains along both coasts.',
    cities: cities('bengaluru', 'chennai', 'hyderabad'),
    axes: [AXES.southwest, AXES.south, AXES.bay, AXES.arabian],
    credits: 900,
    income: 330,
    force: 1.1,
    bonus: 1.15,
  },
  nation: {
    name: 'All India',
    about: 'Seven cities, seven ways in. You cannot be strong everywhere.',
    cities: CITIES,
    axes: Object.values(AXES),
    credits: 1500,
    income: 560,
    force: 1.7,
    bonus: 1.4,
  },
  m1: {
    name: 'First light',
    about: 'Three small raids on Delhi and Ahmedabad. Learn radars, guns and medium missiles.',
    cities: cities('delhi', 'ahmedabad'),
    axes: [AXES.northwest, AXES.desert],
    credits: 360,
    income: 320,
    force: 0,
    bonus: 0.6,
    units: ['radar', 'short', 'medium'],
    script: [
      [group('drone', 6, 'desert', 'delhi')],
      [group('drone', 8, 'desert', 'ahmedabad'), group('jet', 2, 'northwest', 'delhi')],
      [
        group('drone', 9, 'desert', 'delhi'),
        group('drone', 8, 'desert', 'ahmedabad'),
        group('jet', 2, 'northwest', 'delhi'),
        group('jet', 1, 'desert', 'ahmedabad'),
      ],
    ],
  },
  m2: {
    name: 'The blind side',
    about: 'Four raids on the south. Learn hills, low flyers, fighters and the radar aircraft.',
    cities: cities('bengaluru', 'chennai', 'hyderabad'),
    axes: [AXES.southwest, AXES.arabian, AXES.bay, AXES.south],
    credits: 500,
    income: 390,
    force: 0,
    bonus: 0.9,
    units: ['radar', 'aew', 'short', 'medium', 'long'],
    script: [
      [group('cruise', 7, 'southwest', 'bengaluru')],
      [group('cruise', 3, 'arabian', 'hyderabad'), group('drone', 16, 'bay', 'chennai')],
      [
        group('jet', 4, 'arabian', 'hyderabad'),
        group('jet', 3, 'bay', 'chennai'),
        group('drone', 14, 'southwest', 'bengaluru'),
        group('cruise', 4, 'south', 'chennai'),
      ],
      [
        group('cruise', 7, 'southwest', 'bengaluru'),
        group('cruise', 7, 'bay', 'chennai'),
        group('drone', 16, 'bay', 'hyderabad'),
        group('drone', 14, 'south', 'bengaluru'),
        group('jet', 6, 'arabian', 'hyderabad'),
      ],
    ],
  },
  m3: {
    name: 'Iron rain',
    about: 'Five raids on the whole country. Learn the missile shield, and how to live with radar hunters.',
    cities: CITIES,
    axes: Object.values(AXES),
    credits: 1040,
    income: 660,
    force: 0,
    bonus: 1.4,
    script: [
      [group('ballistic', 3, 'northwest', 'delhi'), group('drone', 10, 'bay', 'kolkata')],
      [
        group('drone', 14, 'desert', 'delhi'),
        group('cruise', 4, 'arabian', 'mumbai'),
        group('jet', 3, 'northwest', 'delhi'),
        group('hunter', 2, 'desert', 'delhi'),
      ],
      [
        group('ballistic', 3, 'arabian', 'mumbai'),
        group('drone', 14, 'desert', 'ahmedabad'),
        group('cruise', 6, 'bay', 'chennai'),
        group('jet', 3, 'arabian', 'mumbai'),
        group('hunter', 2, 'northeast', 'kolkata'),
      ],
      [
        group('drone', 20, 'southwest', 'bengaluru'),
        group('drone', 12, 'bay', 'chennai'),
        group('cruise', 8, 'northeast', 'kolkata'),
        group('jet', 6, 'arabian', 'hyderabad'),
        group('hunter', 2, 'south', 'bengaluru'),
        group('ballistic', 3, 'northwest', 'delhi'),
      ],
      [
        group('ballistic', 6, 'northwest', 'delhi'),
        group('ballistic', 6, 'arabian', 'mumbai'),
        group('drone', 22, 'desert', 'delhi'),
        group('drone', 20, 'bay', 'kolkata'),
        group('cruise', 10, 'arabian', 'mumbai'),
        group('cruise', 4, 'southwest', 'bengaluru'),
        group('jet', 9, 'northwest', 'delhi'),
        group('hunter', 5, 'desert', 'delhi'),
      ],
    ],
  },
};
export const FRONT_IDS: readonly FrontId[] = ['west', 'south', 'nation'];
export type BudgetId = 'generous' | 'standard' | 'lean';
export const BUDGETS: Record<BudgetId, { name: string; factor: number; bonus: number }> = {
  generous: { name: 'Generous budget', factor: 1.25, bonus: 0.8 },
  standard: { name: 'Standard budget', factor: 1, bonus: 1 },
  lean: { name: 'Lean budget', factor: 0.8, bonus: 1.3 },
};
const RAIDS = 6;
/** How many raids a front or mission has. */
export const raidsIn = (id: ScenarioId): number => SCENARIOS[id].script?.length ?? RAIDS;
/** The first mission keeps to the basics. */
export const canStrike = (id: ScenarioId): boolean => id !== 'm1';
export const canBuy = (id: ScenarioId, type: UnitType): boolean => SCENARIOS[id].units?.includes(type) ?? true;
/** The defence fails when the cities, weighted by size, fall below this. */
export const FAIL_AT = 50;
/** XP multiplier for playing in fog of war. */
export const FOG_BONUS = 1.3;

export interface Unit {
  id: number;
  type: UnitType;
  pos: Pt;
  rounds: number;
  cooldown: number;
  /** knocked out by a radar hunter until repaired */
  out: boolean;
  /** the raid it was bought before: undo is free until that raid starts */
  bought: number;
  kills: number;
}
export interface Threat {
  id: number;
  type: ThreatType;
  path: readonly Pt[];
  length: number;
  gone: number; // distance flown
  delay: number;
  pos: Pt;
  /** the way in it came by */
  axis: string;
  city: string | null;
  unit: number | null; // the unit a hunter is after
  tracked: boolean;
  aimed: number; // interceptors on their way to it
  /** how far it is identified, 0–1; always 1 without fog */
  ident: number;
  /** fog: where it was last seen, and how long ago */
  last: Pt | null;
  ago: number;
}
export interface Shot {
  pos: Pt;
  target: number;
  by: number | null;
  type: UnitType | 'cap';
  hit: number;
}
export interface Group {
  type: ThreatType;
  count: number;
  axis: Axis;
  city: string;
}
export interface Cap {
  pos: Pt;
  from: Pt;
  at: Pt;
  left: number;
  missiles: number;
  cooldown: number;
}
export interface State {
  scenario: ScenarioId;
  budget: BudgetId;
  seed: number;
  rng: number;
  phase: 'plan' | 'raid' | 'over';
  raid: number; // 1-based: the one being planned or fought
  credits: number;
  cities: { id: string; hp: number }[];
  units: Unit[];
  threats: Threat[];
  shots: Shot[];
  cap: Cap | null;
  /** fighters were sent this raid, and how many patrols are left */
  capUsed: boolean;
  capLeft: number;
  time: number;
  nextId: number;
  look: number; // time until sensors look again
  plan: Group[];
  leaksThisRaid: number;
  down: number;
  passed: number;
  fired: number;
  won: boolean;
  /** drones the player has stopped by hand, from the ground */
  gunDown: number;
  /** raiders the player has shot down from the cockpit */
  airDown: number;
  /** launch sites the sensors traced in the last raid (ids of the ways in), and the one hit since */
  plotted: string[];
  struck: string | null;
  /** fog of war: unseen threats stay off the map, and tracks must be identified */
  fog: boolean;
  /** fog: fire at tracks not identified yet */
  free: boolean;
  tech: readonly TechId[];
}
export type GameEvent =
  | { type: 'shot'; by: UnitType | 'cap'; pos: Pt }
  | { type: 'kill'; threat: ThreatType; pos: Pt }
  | { type: 'miss'; pos: Pt }
  | { type: 'leak'; threat: ThreatType; city: string; damage: number; pos: Pt }
  | { type: 'out'; unit: UnitType; pos: Pt }
  | { type: 'empty'; unit: UnitType; pos: Pt }
  | { type: 'raidOver'; raid: number; income: number; clean: boolean; traced: number }
  | { type: 'over'; won: boolean };

// ---------- random numbers (mulberry32) ----------
function rand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (s: { rng: number }, a: number, b: number) => a + (b - a) * rand(s);
const stream = (seed: number, n: number) => ({ rng: (seed + Math.imul(n, 0x9e3779b1)) >>> 0 });

// ---------- raids ----------
/** What is coming next. The player sees this before the raid; only the exact routes stay secret (see intel for fog). */
export function raidPlan(scenario: ScenarioId, seed: number, raid: number, fog = false): Group[] {
  const out = realPlan(scenario, seed, raid);
  if (!fog) return out;
  // decoys fly with the real thing: along the ways of the cruise missiles, or the jets before there are any
  const lead = out.filter((g) => g.type === (raid < 2 ? 'jet' : 'cruise'));
  let left = Math.max(2, Math.round((1 + 1.8 * raid) * (SCENARIOS[scenario].force || 1)));
  for (const [i, g] of lead.entries()) {
    const count = Math.ceil(left / (lead.length - i));
    left -= count;
    if (count) out.push({ ...g, type: 'decoy', count });
  }
  return out;
}
function realPlan(scenario: ScenarioId, seed: number, raid: number): Group[] {
  const sc = SCENARIOS[scenario],
    r = stream(seed, raid);
  if (sc.script) return sc.script[raid - 1].map((g) => ({ ...g }));
  const f = sc.force;
  const counts: Record<ThreatType, number> = {
    drone: Math.round((6 + 3.5 * raid) * f),
    jet: Math.round((0.6 + 0.8 * raid) * f),
    cruise: raid < 2 ? 0 : Math.round((1.6 * raid - 1) * f),
    hunter: raid < 3 ? 0 : Math.round((raid - 2) * 0.8 * f),
    ballistic: raid < 4 ? 0 : Math.round((raid - 3) * 1.7 * f),
    decoy: 0,
  };
  // a few cities at a time, never the same one alone twice in a row
  const order = [...sc.cities]
    .map((c, i) => ({ c, k: rand(r) + ((i + raid) % sc.cities.length === 0 ? -0.5 : 0) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.c);
  const targets = order.slice(
    0,
    Math.min(sc.cities.length, 1 + Math.floor(raid / 2) + (scenario === 'nation' ? 1 : 0)),
  );
  const out: Group[] = [];
  for (const type of THREAT_TYPES) {
    if (type === 'decoy') continue;
    let left = counts[type];
    // drones and jets spread over the targets; the rest concentrate on one or two
    const over = type === 'drone' || type === 'jet' ? targets.length : Math.min(2, targets.length);
    const first = Math.floor(rand(r) * targets.length);
    for (let i = 0; i < over && left > 0; i++) {
      const c = targets[(first + i) % targets.length];
      const near = [...sc.axes].sort((a, b) => dist(a.from, c.pos) - dist(b.from, c.pos));
      const count = Math.ceil(left / (over - i));
      left -= count;
      out.push({ type, count, axis: near[Math.floor(rand(r) * Math.min(2, near.length))], city: c.id });
    }
  }
  return out;
}

export interface IntelLine {
  type: ThreatType;
  /** at least and at most; the same when known exactly */
  lo: number;
  hi: number;
  cities: { id: string; count: number }[];
  /** decoys may be hiding in the count */
  unsure: boolean;
}
/** What the player is told about the raid: exact, or in fog a range, with decoys counted as cruise missiles. */
export function intel(s: Pick<State, 'plan' | 'fog' | 'tech' | 'seed' | 'raid'>): IntelLine[] {
  const exact = !s.fog || s.tech.includes('listening'),
    r = stream(s.seed, 700 + s.raid);
  const lines: IntelLine[] = [];
  for (const type of THREAT_TYPES) {
    const groups = s.plan.filter((g) => (!exact && g.type === 'decoy' ? 'cruise' : g.type) === type);
    const slip = rand(r);
    if (!groups.length) continue;
    const n = groups.reduce((sum, g) => sum + g.count, 0),
      width = exact ? 0 : Math.ceil(n * 0.35),
      lo = Math.max(1, n - Math.round(slip * width));
    const cities: IntelLine['cities'] = [];
    for (const g of groups) {
      const c = cities.find((x) => x.id === g.city);
      if (c) c.count += g.count;
      else cities.push({ id: g.city, count: g.count });
    }
    lines.push({ type, lo, hi: exact ? n : Math.max(n, lo + width), cities, unsure: !exact && type === 'cruise' });
  }
  return lines;
}

const cityOf = (id: string): City => CITIES.find((c) => c.id === id)!;
const lengthOf = (path: readonly Pt[]) => path.reduce((n, p, i) => n + (i ? dist(path[i - 1], p) : 0), 0);

function along(path: readonly Pt[], d: number): Pt {
  for (let i = 1; i < path.length; i++) {
    const l = dist(path[i - 1], path[i]);
    if (d <= l || i === path.length - 1) {
      const k = l ? Math.min(1, d / l) : 1;
      return {
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * k,
        y: path[i - 1].y + (path[i].y - path[i - 1].y) * k,
      };
    }
    d -= l;
  }
  return path[0];
}

/** Straight at the target, or bending round to one side by a share of the distance. */
function route(from: Pt, to: Pt, bend: number): Pt[] {
  if (!bend) return [from, to];
  const dx = to.x - from.x,
    dy = to.y - from.y;
  return [from, { x: from.x + dx * 0.55 - dy * bend, y: from.y + dy * 0.55 + dx * bend }, to];
}

/** Share of a low route that the sensors on the map can see. */
export function exposure(units: readonly Unit[], path: readonly Pt[], tech: readonly TechId[] = []): number {
  const len = lengthOf(path),
    n = Math.max(2, Math.ceil(len / 5));
  let seen = 0;
  for (let i = 0; i <= n; i++) if (units.some((u) => unitSees(u, along(path, (len * i) / n), true, tech))) seen++;
  return seen / (n + 1);
}

function launch(s: State): void {
  const r = stream(s.seed, 100 + s.raid);
  for (const g of s.plan) {
    const c = cityOf(g.city).pos;
    // cruise missiles look for the gap in your radar cover; drones just spread out
    const bends = [0, 0.28, -0.28, 0.5, -0.5];
    const quiet = bends
      .map((b) => ({ b, e: exposure(s.units, route(g.axis.from, c, b), s.tech) }))
      .reduce((a, b) => (b.e < a.e - 0.02 ? b : a)).b;
    const start = { drone: 0, cruise: 6, jet: 4, hunter: 1, ballistic: 14, decoy: 5 }[g.type] + between(r, 0, 4);
    for (let i = 0; i < g.count; i++) {
      const from = { x: g.axis.from.x + between(r, -9, 9), y: g.axis.from.y + between(r, -9, 9) };
      let to = { x: c.x + between(r, -1.5, 1.5), y: c.y + between(r, -1.5, 1.5) };
      let unit: number | null = null;
      if (g.type === 'hunter') {
        // after a radar if there is one, else any battery on the ground
        const ground = s.units.filter((u) => !u.out && u.type !== 'aew');
        const radars = ground.filter((u) => u.type === 'radar');
        const list = (radars.length ? radars : ground).sort((a, b) => dist(a.pos, c) - dist(b.pos, c));
        const prey = list[i % Math.max(1, Math.min(list.length, 3))];
        if (prey) {
          unit = prey.id;
          to = { ...prey.pos };
        }
      }
      const bend =
        g.type === 'cruise'
          ? quiet + between(r, -0.04, 0.04)
          : g.type === 'drone' || g.type === 'decoy'
            ? between(r, -0.3, 0.3)
            : 0;
      const path = route(from, to, bend);
      const gap = { drone: 0.7, cruise: 1.1, jet: 1.4, hunter: 1.2, ballistic: 1.8, decoy: 1.1 }[g.type];
      s.threats.push({
        id: s.nextId++,
        type: g.type,
        path,
        length: lengthOf(path),
        gone: 0,
        delay: start + i * gap,
        pos: from,
        axis: g.axis.id,
        city: unit === null ? g.city : null,
        unit,
        tracked: false,
        aimed: 0,
        ident: s.fog ? 0 : 1,
        last: null,
        ago: 0,
      });
    }
  }
}

// ---------- sensors ----------
/** How far a unit sees low flyers: half as far again from a hilltop. */
export const lowRange = (type: UnitType, pos: Pt, tech: readonly TechId[] = []): number =>
  UNITS[type].low * (type === 'radar' ? (ridgeAt(pos) ? 1.5 : 1) * (tech.includes('sharp') ? 1.15 : 1) : 1);

export function unitSees(
  u: Pick<Unit, 'type' | 'pos' | 'out'>,
  p: Pt,
  low: boolean,
  tech: readonly TechId[] = [],
): boolean {
  if (u.out) return false;
  const d = dist(u.pos, p);
  if (!low) return d <= UNITS[u.type].high;
  return d <= lowRange(u.type, u.pos, tech) && (u.type === 'aew' || sightLimit(u.pos, p) >= 1);
}
/** Seconds a unit needs to identify what it sees; several units together are quicker. */
export const IDENT_SECONDS: Partial<Record<UnitType, number>> = { radar: 3, aew: 1.5 };
export const known = (t: Pick<Threat, 'ident'>): boolean => t.ident >= 1;

const LOOK = 0.2;
/** Works out what is on the map now. */
function look(s: State): void {
  const c = s.cap,
    patrol = s.fog && c && c.left > 0 && dist(c.pos, c.at) <= 1 ? c : null;
  const plot = (t: Threat) => {
    if (t.tracked && !s.plotted.includes(t.axis)) s.plotted.push(t.axis);
  };
  for (const t of s.threats) {
    if (!live(t)) continue;
    const low = THREATS[t.type].low;
    if (!s.fog) {
      t.tracked = s.units.some((u) => unitSees(u, t.pos, low, s.tech));
      plot(t);
      continue;
    }
    const eyes = s.units.filter((u) => unitSees(u, t.pos, low, s.tech)),
      close = !!patrol && dist(patrol.pos, t.pos) <= CAP.radius;
    t.tracked = eyes.length > 0 || close;
    plot(t);
    if (!t.tracked) {
      t.ago += LOOK;
      continue;
    }
    t.last = t.pos;
    t.ago = 0;
    // nothing else is that fast, and pilots can see for themselves
    if (close || t.type === 'ballistic') t.ident = 1;
    const rate = eyes.reduce((n, u) => n + 1 / (IDENT_SECONDS[u.type] ?? 4), 0) * (s.tech.includes('library') ? 2 : 1);
    t.ident = Math.min(1, t.ident + rate * LOOK);
  }
}

/** The outline of what a unit sees near the ground, for drawing. */
export function lowCover(type: UnitType, pos: Pt, tech: readonly TechId[] = [], rays = 96): Pt[] {
  const r = lowRange(type, pos, tech),
    own = ridgeAt(pos);
  return Array.from({ length: rays }, (_, i) => {
    const a = (i / rays) * Math.PI * 2;
    const q = { x: pos.x + Math.cos(a) * r, y: pos.y + Math.sin(a) * r };
    const k = type === 'aew' ? 1 : sightLimit(pos, q, own);
    return { x: pos.x + (q.x - pos.x) * k, y: pos.y + (q.y - pos.y) * k };
  });
}

// ---------- planning ----------
export const costOf = (s: Pick<State, 'tech'>, type: UnitType): number =>
  type === 'aew' && s.tech.includes('wing') ? Math.round(UNITS.aew.cost * 0.8) : UNITS[type].cost;
export const roundsOf = (s: Pick<State, 'tech'>, type: UnitType): number =>
  Math.round(UNITS[type].rounds * (s.tech.includes('magazines') ? 1.25 : 1));
const maxAew = (s: State) => MAX_AEW + (s.tech.includes('wing') ? 1 : 0);
const patrols = (s: Pick<State, 'tech'>) => (s.tech.includes('patrol') ? 2 : 1);

export function newGame(
  seed: number,
  scenario: ScenarioId,
  budget: BudgetId = 'standard',
  extra = 0,
  opts: { fog?: boolean; tech?: readonly TechId[] } = {},
): State {
  const sc = SCENARIOS[scenario],
    tech = [...(opts.tech ?? [])],
    fog = !!opts.fog && !sc.script; // the missions teach on a clear picture
  if (tech.includes('chest')) extra += 60;
  return {
    scenario,
    budget,
    seed,
    rng: stream(seed, 999).rng,
    phase: 'plan',
    raid: 1,
    credits: Math.round((sc.credits * BUDGETS[budget].factor) / 10) * 10 + extra,
    cities: sc.cities.map((c) => ({ id: c.id, hp: 100 })),
    units: [],
    threats: [],
    shots: [],
    cap: null,
    capUsed: false,
    capLeft: patrols({ tech }),
    time: 0,
    nextId: 1,
    look: 0,
    plan: raidPlan(scenario, seed, 1, fog),
    leaksThisRaid: 0,
    down: 0,
    passed: 0,
    fired: 0,
    won: false,
    gunDown: 0,
    airDown: 0,
    plotted: [],
    struck: null,
    fog,
    free: true,
    tech,
  };
}

/** Why a unit cannot go there, or null when it can. */
export function cantPlace(s: State, type: UnitType, pos: Pt): string | null {
  if (s.phase !== 'plan') return 'You can only build between raids';
  if (!canBuy(s.scenario, type)) return 'Not available in this mission';
  if (s.credits < costOf(s, type)) return 'Not enough credits';
  if (type === 'aew' && s.units.filter((u) => u.type === 'aew').length >= maxAew(s))
    return `Only ${maxAew(s)} radar aircraft available`;
  if (!onLand(pos)) return 'Units must stand on Indian soil';
  if (s.units.some((u) => dist(u.pos, pos) < SPACING)) return 'Too close to another unit';
  return null;
}

/** The spot itself if the unit can stand there, else the nearest one that will do, within a short way. */
export function nearestSpot(s: State, type: UnitType, pos: Pt, within = 12): Pt | null {
  if (!cantPlace(s, type, pos)) return pos;
  for (let r = 1; r <= within; r++)
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2,
        p = { x: pos.x + Math.cos(a) * r, y: pos.y + Math.sin(a) * r };
      if (!cantPlace(s, type, p)) return p;
    }
  return null;
}

export function place(s: State, type: UnitType, pos: Pt): Unit | null {
  if (cantPlace(s, type, pos)) return null;
  s.credits -= costOf(s, type);
  const u: Unit = {
    id: s.nextId++,
    type,
    pos: { ...pos },
    rounds: roundsOf(s, type),
    cooldown: 0,
    out: false,
    bought: s.raid,
    kills: 0,
  };
  s.units.push(u);
  return u;
}

/** What removing a unit gives back: all of it until the next raid starts, then half; a wreck gives nothing. */
export const refund = (s: State, u: Unit): number =>
  u.bought === s.raid ? costOf(s, u.type) : u.out ? 0 : Math.round(costOf(s, u.type) / 2);
export const repairCost = (s: Pick<State, 'tech'>, u: Unit): number =>
  Math.round(costOf(s, u.type) * (s.tech.includes('workshops') ? 0.2 : 0.4));

export function sell(s: State, id: number): boolean {
  const u = s.units.find((x) => x.id === id);
  if (!u || s.phase !== 'plan') return false;
  s.credits += refund(s, u);
  s.units = s.units.filter((x) => x !== u);
  return true;
}

export function repair(s: State, id: number): boolean {
  const u = s.units.find((x) => x.id === id);
  if (!u?.out || s.phase !== 'plan' || s.credits < repairCost(s, u)) return false;
  s.credits -= repairCost(s, u);
  u.out = false;
  return true;
}

// ---------- strike back: between raids, hit a launch site that the sensors traced ----------
/** What a strike takes out of the next raid by that way in: a third of every group, and at least one of each. */
const thinned = (plan: readonly Group[], axis: string): Group[] =>
  plan
    .map((g) => (g.axis.id === axis ? { ...g, count: g.count - Math.ceil(g.count / 3) } : g))
    .filter((g) => g.count > 0);
/** The next raid as it will come, any strike included. */
export const planOf = (s: Pick<State, 'scenario' | 'seed' | 'raid' | 'fog' | 'struck'>): Group[] => {
  const plan = raidPlan(s.scenario, s.seed, s.raid, s.fog);
  return s.struck ? thinned(plan, s.struck) : plan;
};
/** The launch sites that can be hit now: traced in the last raid, and about to be used again. */
export const strikeSites = (s: State): Axis[] =>
  s.phase !== 'plan' || s.struck || !canStrike(s.scenario)
    ? []
    : SCENARIOS[s.scenario].axes.filter((a) => s.plotted.includes(a.id) && s.plan.some((g) => g.axis.id === a.id));
/** How many raiders fewer will come. */
export const strikeSaves = (s: State, axis: string): number =>
  s.plan.reduce((n, g) => n + (g.axis.id === axis ? Math.ceil(g.count / 3) : 0), 0);
const STRIKE_WORTH: Record<ThreatType, number> = { drone: 5, cruise: 14, jet: 18, hunter: 16, ballistic: 26, decoy: 2 };
/** The more it stops, the more it costs. */
export function strikeCost(s: State, axis: string): number {
  const worth = s.plan.reduce(
    (n, g) => n + (g.axis.id === axis ? Math.ceil(g.count / 3) * STRIKE_WORTH[g.type] : 0),
    0,
  );
  return Math.round((40 + worth * 1.5) / 10) * 10;
}
export function strike(s: State, axis: string): boolean {
  if (!strikeSites(s).some((a) => a.id === axis) || s.credits < strikeCost(s, axis)) return false;
  s.credits -= strikeCost(s, axis);
  s.struck = axis;
  s.plan = planOf(s);
  return true;
}

export function startRaid(s: State): void {
  if (s.phase !== 'plan') return;
  s.phase = 'raid';
  s.time = 0;
  s.look = 0;
  s.capUsed = false;
  s.capLeft = patrols(s);
  s.plotted = [];
  s.leaksThisRaid = 0;
  for (const u of s.units) {
    u.rounds = roundsOf(s, u.type);
    u.cooldown = 0;
  }
  launch(s);
}

/** The cities' health, weighted by size, 0–100. */
export function shield(s: State): number {
  let sum = 0,
    of = 0;
  for (const c of s.cities) {
    const v = cityOf(c.id).value;
    sum += c.hp * v;
    of += v;
  }
  return Math.round(sum / of);
}

// ---------- the raid ----------
/** Seconds of the raid that pass in one second at 1×: slow enough to see what is happening and act on it. */
export const PACE = 0.65;
export const CAP = { radius: 24, seconds: 16, missiles: 8, speed: 22, interval: 0.9 };

export const canScramble = (s: State): boolean => s.phase === 'raid' && s.capLeft > 0 && !s.cap;
/** Sends two fighters to patrol a point, once a raid. They find their own targets, low flyers included. */
export function scramble(s: State, to: Pt): boolean {
  if (!canScramble(s)) return false;
  const from = [...s.cities].map((c) => cityOf(c.id).pos).sort((a, b) => dist(a, to) - dist(b, to))[0];
  s.capUsed = true;
  s.capLeft--;
  s.cap = {
    pos: { ...from },
    from: { ...from },
    at: { ...to },
    left: CAP.seconds,
    missiles: CAP.missiles,
    cooldown: 0,
  };
  return true;
}

const live = (t: Threat) => t.delay <= 0;
const eta = (t: Threat) => (t.length - t.gone) / THREATS[t.type].speed;

function fire(s: State, from: Pt, by: Unit | null, t: Threat, hit: number, ev: GameEvent[]): void {
  t.aimed++;
  s.fired++;
  const type = by?.type ?? 'cap';
  s.shots.push({ pos: { ...from }, target: t.id, by: by?.id ?? null, type, hit });
  ev.push({ type: 'shot', by: type, pos: { ...from } });
}

/** The most urgent target that is not already being dealt with. */
function pick(s: State, ok: (t: Threat) => boolean): Threat | undefined {
  let best: Threat | undefined;
  for (const t of s.threats)
    if (live(t) && t.aimed < (t.type === 'ballistic' ? 2 : 1) && ok(t) && (!best || eta(t) < eta(best))) best = t;
  return best;
}

/** How well a unit does against a threat it has identified; 0 when it holds fire. */
export function hitChance(s: Pick<State, 'tech'>, type: UnitType, t: ThreatType): number {
  const base = UNITS[type].hit[t];
  if (!base) return 0;
  const has = (id: TechId) => s.tech.includes(id);
  return (
    base +
    (type === 'short' && has('fuses') ? 0.15 : 0) +
    ((type === 'medium' || type === 'long') && has('seekers') ? 0.1 : 0) +
    (type === 'bmd' && has('twin') ? 0.12 : 0)
  );
}
/** Shots at a track nobody has identified are this much less likely to hit. */
export const BLIND = 0.55;
/** The same against whatever the track is. Unidentified, only its height is known, so rounds go on anything. */
function chanceAt(s: State, u: Unit, t: Threat): number {
  if (known(t)) return hitChance(s, u.type, t.type);
  if (!s.free || u.type === 'bmd') return 0;
  const alike: ThreatType = THREATS[t.type].low ? 'cruise' : 'jet'; // what its height suggests
  return hitChance(s, u.type, alike) && (hitChance(s, u.type, t.type) || hitChance(s, u.type, alike)) * BLIND;
}

function arrive(s: State, t: Threat, ev: GameEvent[]): void {
  // a decoy out of fuel, or a radar hunter that found nothing on the ground to hunt: no harm done
  if (t.type === 'decoy' || (t.type === 'hunter' && t.unit === null)) return;
  s.passed++;
  s.leaksThisRaid++;
  if (t.unit !== null) {
    const u = s.units.find((x) => x.id === t.unit);
    if (u && !u.out) {
      u.out = true;
      ev.push({ type: 'out', unit: u.type, pos: u.pos });
    }
    return;
  }
  const c = s.cities.find((x) => x.id === t.city);
  if (!c) return;
  const damage = THREATS[t.type].damage;
  c.hp = Math.max(0, c.hp - damage);
  ev.push({ type: 'leak', threat: t.type, city: c.id, damage, pos: t.pos });
}

function stepCap(s: State, dt: number, ev: GameEvent[]): void {
  const c = s.cap;
  if (!c) return;
  const home = c.left <= 0 || c.missiles <= 0,
    goal = home ? c.from : c.at,
    d = dist(c.pos, goal),
    k = Math.min(1, (CAP.speed * dt) / Math.max(d, 1e-6));
  c.pos = { x: c.pos.x + (goal.x - c.pos.x) * k, y: c.pos.y + (goal.y - c.pos.y) * k };
  if (home) {
    if (d < 1) s.cap = null;
    return;
  }
  if (d > 1) return;
  c.left -= dt;
  if ((c.cooldown -= dt) > 0) return;
  const t = pick(s, (x) => x.type !== 'ballistic' && x.type !== 'decoy' && dist(x.pos, c.pos) <= CAP.radius);
  if (!t) return;
  c.missiles--;
  c.cooldown = CAP.interval;
  fire(s, c.pos, null, t, 0.75, ev);
}

// ---------- defend a city by hand: the player fights one swarm at the city's own gun or counter-drone post ----------
/** A drone this near a city, on the shared picture or close enough to see by eye, calls the player in; then they get
 *  the whole stream behind it, within limits. */
export const GUN = { reach: 55, sight: 16, max: 16 };
export interface GunCall {
  /** the player's own battery there, which gets the credit; every city also has a post of its own */
  unit: Unit | null;
  city: string;
  /** nearest first */
  drones: Threat[];
}
/** The cities the player could defend by hand now, the biggest swarm first. */
export function gunCalls(s: State): GunCall[] {
  if (s.phase !== 'raid') return [];
  const calls: GunCall[] = [];
  for (const c of s.cities) {
    const pos = cityOf(c.id).pos,
      swarm = s.threats.filter((t) => t.type === 'drone' && t.city === c.id);
    // in fog the call must not give away what a track is
    const near = swarm.some((t) => {
      const d = dist(t.pos, pos);
      return live(t) && ((t.tracked && known(t) && d <= GUN.reach) || d <= GUN.sight);
    });
    if (!near) continue;
    const due = (t: Threat) => eta(t) + Math.max(0, t.delay);
    const guns = s.units.filter((u) => u.type === 'short' && !u.out && dist(u.pos, pos) <= UNITS.short.range);
    calls.push({ unit: guns[0] ?? null, city: c.id, drones: swarm.sort((a, b) => due(a) - due(b)).slice(0, GUN.max) });
  }
  return calls.sort((a, b) => b.drones.length - a.drones.length);
}
export const gunCall = (s: State): GunCall | null => gunCalls(s)[0] ?? null;

/** What the player dealt with by hand: those stopped are gone, those that got past hit their city. */
function settle(s: State, stopped: Threat[], through: Threat[]): GameEvent[] {
  const ev: GameEvent[] = [];
  s.threats = s.threats.filter((t) => !stopped.includes(t) && !through.includes(t));
  for (const t of stopped) {
    if (t.type !== 'decoy') s.down++;
    ev.push({ type: 'kill', threat: t.type, pos: t.pos });
  }
  for (const t of through) {
    t.pos = t.path[t.path.length - 1];
    arrive(s, t, ev);
  }
  return ev;
}
/** Brings the result back to the map; the drones the player did not get to fly on. */
export function endGun(s: State, call: GunCall, down: number, passed: number): GameEvent[] {
  if (s.phase !== 'raid') return [];
  const stopped = call.drones.slice(0, down);
  s.gunDown += stopped.length;
  if (call.unit) call.unit.kills += stopped.length;
  return settle(s, stopped, call.drones.slice(down, down + passed));
}

// ---------- fly the fighter: once a patrol is in the air, the player can take its lead aircraft ----------
export const SORTIE = { max: 6, jets: 3, reach: 60 };
export interface AirCall {
  /** nearest to the patrol first */
  bogeys: Threat[];
  /** the city most of them are after */
  city: string;
  missiles: number;
}
/** What the patrol would meet: all that is tracked, and what its own radar finds. Nothing while it is on its way home, or while nobody sees anything it could fight. */
export function airCall(s: State): AirCall | null {
  const c = s.cap;
  if (s.phase !== 'raid' || !c || c.left <= 0 || c.missiles <= 0) return null;
  let jets = 0;
  const from = (t: Threat) => dist(t.pos, c.at);
  const bogeys = s.threats
    .filter((t) => live(t) && t.city && t.type !== 'ballistic' && (t.tracked || from(t) <= SORTIE.reach))
    .sort((a, b) => from(a) - from(b))
    .filter((t) => (t.type !== 'jet' && t.type !== 'hunter') || ++jets <= SORTIE.jets) // a hunter flies like a jet
    .slice(0, SORTIE.max);
  if (!bogeys.length) return null;
  const after = (id: string) => bogeys.filter((t) => t.city === id).length,
    city = bogeys.map((t) => t.city!).reduce((a, b) => (after(b) > after(a) ? b : a));
  return { bogeys, city, missiles: c.missiles };
}
export interface SortieResult {
  /** places in the call's list */
  down: number[];
  passed: number[];
  lost: boolean;
  missiles: number;
}
/** Brings the sortie back to the map. A fight flown to its end sends the patrol home; handed back early, it stays. */
export function endSortie(s: State, call: AirCall, r: SortieResult): GameEvent[] {
  if (s.phase !== 'raid') return [];
  const pick = (list: number[]) => call.bogeys.filter((_, i) => list.includes(i)),
    stopped = pick(r.down),
    through = pick(r.passed).filter((t) => !stopped.includes(t));
  s.airDown += stopped.filter((t) => t.type !== 'decoy').length;
  if (r.lost) s.cap = null;
  else if (s.cap) {
    s.cap.missiles = Math.min(s.cap.missiles, r.missiles);
    if (stopped.length + through.length === call.bogeys.length) s.cap.left = 0;
  }
  return settle(s, stopped, through);
}

const SHOT_SPEED = 55;
/** Advances a raid; does nothing while planning. */
export function step(s: State, dt: number): GameEvent[] {
  const ev: GameEvent[] = [];
  if (s.phase !== 'raid') return ev;
  s.time += dt;

  const arrived: Threat[] = [];
  for (const t of s.threats) {
    if (t.delay > 0) {
      t.delay -= dt;
      continue;
    }
    t.gone += THREATS[t.type].speed * dt;
    t.pos = along(t.path, t.gone);
    if (t.gone >= t.length) arrived.push(t);
  }
  for (const t of arrived) arrive(s, t, ev);
  if (arrived.length) s.threats = s.threats.filter((t) => !arrived.includes(t));

  if ((s.look -= dt) <= 0) {
    s.look = LOOK;
    look(s);
  }

  for (const u of s.units) {
    const spec = UNITS[u.type];
    if (u.out || !spec.range || (u.cooldown -= dt) > 0 || u.rounds <= 0) continue;
    const t = pick(s, (x) => x.tracked && dist(x.pos, u.pos) <= spec.range && chanceAt(s, u, x) > 0);
    if (!t) continue;
    u.cooldown = spec.interval;
    if (--u.rounds === 0) ev.push({ type: 'empty', unit: u.type, pos: u.pos });
    fire(s, u.pos, u, t, chanceAt(s, u, t), ev);
  }
  stepCap(s, dt, ev);

  s.shots = s.shots.filter((sh) => {
    const t = s.threats.find((x) => x.id === sh.target);
    if (!t) return false;
    const d = dist(sh.pos, t.pos),
      go = SHOT_SPEED * dt;
    if (d > go) {
      sh.pos = { x: sh.pos.x + ((t.pos.x - sh.pos.x) * go) / d, y: sh.pos.y + ((t.pos.y - sh.pos.y) * go) / d };
      return true;
    }
    t.aimed--;
    if (rand(s) < sh.hit) {
      if (t.type !== 'decoy') s.down++;
      s.threats = s.threats.filter((x) => x !== t);
      const u = s.units.find((x) => x.id === sh.by);
      if (u && t.type !== 'decoy') u.kills++;
      ev.push({ type: 'kill', threat: t.type, pos: t.pos });
    } else ev.push({ type: 'miss', pos: t.pos });
    return false;
  });

  if (shield(s) < FAIL_AT) return finish(s, false, ev);
  if (s.threats.every((t) => t.type === 'decoy') && !s.shots.length) {
    s.threats = [];
    endRaid(s, ev);
  }
  return ev;
}

function finish(s: State, won: boolean, ev: GameEvent[]): GameEvent[] {
  s.phase = 'over';
  s.won = won;
  ev.push({ type: 'over', won });
  return ev;
}

function endRaid(s: State, ev: GameEvent[]): void {
  s.cap = null;
  if (s.raid >= raidsIn(s.scenario)) {
    finish(s, true, ev);
    return;
  }
  const clean = s.leaksThisRaid === 0;
  const income = Math.round((SCENARIOS[s.scenario].income * BUDGETS[s.budget].factor * (clean ? 1.15 : 1)) / 10) * 10;
  s.credits += income;
  for (const c of s.cities) if (c.hp > 0) c.hp = Math.min(100, c.hp + (s.tech.includes('shelters') ? 12 : 8));
  s.raid++;
  s.phase = 'plan';
  s.struck = null;
  s.plan = planOf(s);
  ev.push({ type: 'raidOver', raid: s.raid - 1, income, clean, traced: strikeSites(s).length });
}

/** Raids survived so far. */
export const cleared = (s: State): number => (s.won ? raidsIn(s.scenario) : s.raid - 1);

/** The unit nearest to a point, within a distance. */
export const unitNear = (s: State, p: Pt, within: number): Unit | undefined =>
  s.units.filter((u) => dist(u.pos, p) <= within).sort((a, b) => dist(a.pos, p) - dist(b.pos, p))[0];
