// The rules of the game, with no graphics: buy and place units, hold against a raid, strike back, and again.
// Every raid is drawn from the seed, so the same seed and the same deployment give the same battle.
import type { TechId } from './research';
import { CITIES, PLACES, at, atSea, dist, onLand, placeOf, ridgeAt, sightLimit, type City, type Pt } from './world';

export type UnitType = 'radar' | 'aew' | 'long' | 'medium' | 'short' | 'bmd';
export type ThreatType = 'drone' | 'cruise' | 'jet' | 'hunter' | 'ballistic' | 'decoy';

interface UnitSpec {
  name: string;
  short: string;
  /** what it is, on its card */
  role: string;
  about: string;
  /** all money is in crore rupees (1 crore = 10 million); the prices are rounded guesses for a game, as are the ranges */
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
/** The names are those of systems that India has, or is testing; what they can do here is made up. */
export const UNITS: Record<UnitType, UnitSpec> = {
  radar: {
    name: 'Rohini radar',
    short: 'ROHINI',
    role: 'Radar',
    about: 'Finds targets for every battery. Hills hide low flyers from it, unless it stands on one.',
    cost: 800,
    range: 0,
    high: 95,
    low: 36,
    rounds: 0,
    interval: 1,
    hit: {},
  },
  aew: {
    name: 'Netra radar aircraft',
    short: 'NETRA',
    role: 'Flying radar',
    about: 'Looks down over the hills and sees everything around it. Radar hunters cannot reach it.',
    cost: 2400,
    range: 0,
    high: 85,
    low: 70,
    rounds: 0,
    interval: 1,
    hit: {},
  },
  short: {
    name: 'ZU-23 guns',
    short: 'ZU-23',
    role: 'Guns, close range',
    about: 'Twin guns, close range. Cheap and tireless against drones.',
    cost: 600,
    range: 14,
    high: 14,
    low: 12,
    rounds: 70,
    interval: 0.55,
    hit: { drone: 0.6, cruise: 0.3, hunter: 0.25 },
  },
  medium: {
    name: 'Akash missiles',
    short: 'AKASH',
    role: 'Missiles, medium range',
    about: 'Medium range, the all-rounder: drones, cruise missiles and jets.',
    cost: 1400,
    range: 32,
    high: 32,
    low: 12,
    rounds: 18,
    interval: 1.3,
    hit: { drone: 0.75, cruise: 0.65, jet: 0.55, hunter: 0.5 },
  },
  long: {
    name: 'S-400 Triumf',
    short: 'S-400',
    role: 'Missiles, long range',
    about: 'Long range: reaches jets before they arrive. Too precious to spend on drones.',
    cost: 2500,
    range: 62,
    high: 62,
    low: 12,
    rounds: 14,
    interval: 1.5,
    hit: { cruise: 0.55, jet: 0.75, hunter: 0.55 },
  },
  bmd: {
    name: 'AAD interceptors',
    short: 'AAD',
    role: 'Stops ballistic missiles',
    about: 'The only answer to ballistic missiles, and good for nothing else. In real life not in service yet.',
    cost: 2200,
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
const SPACING = 7;
/** How far from the middle of a city the houses reach: nothing can be built there. */
export const TOWN = 9;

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

export type FrontId = 'west' | 'south' | 'nation' | 'desert' | 'himalaya' | 'sea' | 'space';
export type MissionId = 'm1' | 'm2' | 'm3' | 'm4';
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
  /** the budget at the start, and what is granted after each raid */
  funds: number;
  grant: number;
  /** size of the raids */
  force: number;
  /** XP multiplier */
  bonus: number;
  /** attacking: what makes this theatre about as hard to break as the others */
  war?: War;
  /** what is different here, in the player's words */
  rule?: { name: string; about: string; red?: string };
  /** how many raiders of each kind come in a raid of this strength (STRENGTH), in place of the usual mix */
  mix?: (strength: number) => Partial<Record<ThreatType, number>>;
  /** how far radars see near the ground */
  ground?: Ground;
  /** units can stand on ships */
  ships?: boolean;
  /** a ballistic missile stopped too close to a city still harms it */
  debris?: boolean;
  /** campaign missions: fixed raids in place of drawn ones, and which units can be bought */
  script?: readonly (readonly Group[])[];
  units?: readonly UnitType[];
  /** a mission in which the player attacks: the hidden batteries that stand there at first, always the same ones, by
   *  longitude and latitude. They are free; `funds` is what the defender still has to spend after the first raid */
  posts?: readonly (readonly [UnitType, number, number])[];
}
/** `pay`: the attacker's money for each rupee's worth of raiders the theatre usually sends. `stock`: how many more
 *  raiders are for sale than elsewhere. `foe`: the defender's money, against what a player would have. */
export interface War {
  pay: number;
  stock?: number;
  foe?: number;
}
/** What the ground does to a radar's view of low flyers: on a hilltop, and anywhere else. */
export interface Ground {
  hill: number;
  flat: number;
}
export const PLAIN: Ground = { hill: 1.5, flat: 1 };
/** Units on ships cost this much more, and stay this near a city of the theatre. */
export const SHIPS = { cost: 1.25, reach: 48 };
/** A ballistic missile stopped nearer than this to its city does this much damage all the same. */
export const DEBRIS = { reach: 30, damage: 12 };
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
/** Ways in that only one theatre has; the whole country keeps to the seven above. */
const FAR = {
  canal: axis('canal', 'Northern dunes', 70, 30.6),
  dunes: axis('dunes', 'Western dunes', 66.4, 27.5),
  salt: axis('salt', 'Salt flats', 67.8, 23.6),
  westpass: axis('westpass', 'Western passes', 70.4, 35.6),
  passes: axis('passes', 'Northern passes', 77.6, 38.1),
  plateau: axis('plateau', 'High plateau', 83.6, 33.2),
  opensea: axis('opensea', 'Open sea', 65.8, 14.4),
  deepsouth: axis('deepsouth', 'Southern sea', 72.6, 4.9),
};
const group = (type: ThreatType, count: number, from: keyof typeof AXES, city: string): Group => ({
  type,
  count,
  axis: AXES[from],
  city,
});
const cities = (...ids: string[]) => PLACES.filter((c) => ids.includes(c.id));
export const SCENARIOS: Record<ScenarioId, Scenario> = {
  west: {
    name: 'Western front',
    about: 'Delhi, Ahmedabad and Mumbai. Open desert, with the Aravalli hills in the middle.',
    cities: cities('delhi', 'ahmedabad', 'mumbai'),
    axes: [AXES.northwest, AXES.desert, AXES.arabian],
    funds: 14000,
    grant: 6000,
    force: 1,
    bonus: 1,
    war: { pay: 0.9, foe: 0.84 },
  },
  south: {
    name: 'Peninsula',
    about: 'Bengaluru, Chennai and Hyderabad. Sea on every side and mountains along both coasts.',
    cities: cities('bengaluru', 'chennai', 'hyderabad'),
    axes: [AXES.southwest, AXES.south, AXES.bay, AXES.arabian],
    funds: 14000,
    grant: 6000,
    force: 1.1,
    bonus: 1.15,
    war: { pay: 0.82, foe: 0.92 },
  },
  nation: {
    name: 'All India',
    about: 'Seven cities, seven ways in. You cannot be strong everywhere.',
    cities: CITIES,
    axes: Object.values(AXES),
    funds: 23000,
    grant: 10500,
    force: 1.7,
    bonus: 1.4,
    war: { pay: 0.73, foe: 0.87 },
  },
  desert: {
    name: 'Desert line',
    about: 'Jaisalmer, Bikaner and Jodhpur, close to the border. Drones in great swarms.',
    rule: {
      name: 'Open ground',
      about:
        'No hills: radars see 30% farther near the ground. But radar hunters come in every raid, and swarms empty your launchers.',
      red: 'No hills to hide behind: radars see 30% farther near the ground. But you have great swarms to spend.',
    },
    cities: cities('jaisalmer', 'bikaner', 'jodhpur'),
    axes: [FAR.canal, FAR.dunes, FAR.salt],
    funds: 13500,
    grant: 5800,
    force: 1.5,
    bonus: 1.1,
    war: { pay: 1.4, stock: 0.75, foe: 0.8 },
    ground: { hill: 1.5, flat: 1.3 },
    mix: (r) => ({
      drone: 10 + 6.5 * r,
      jet: 0.5 + 0.6 * r,
      cruise: r < 3 ? 0 : 1.2 * r - 1.5,
      hunter: r < 2 ? 0 : 0.9 * (r - 1),
      ballistic: r < 5 ? 0 : 1.5 * (r - 4),
    }),
  },
  himalaya: {
    name: 'High Himalaya',
    about:
      'Srinagar, Leh and Shimla, with a wall of mountains between them. Many cruise missiles, but no ballistic ones.',
    rule: {
      name: 'Valleys and crests',
      about:
        'In a valley a radar sees only half as far near the ground as on a plain, on a crest twice as far. Crests hide what is behind them.',
    },
    cities: cities('srinagar', 'leh', 'shimla'),
    axes: [FAR.westpass, FAR.passes, FAR.plateau, AXES.northwest],
    funds: 13500,
    grant: 5600,
    force: 1.7,
    bonus: 1.2,
    war: { pay: 0.9, foe: 0.9 },
    ground: { hill: 2, flat: 0.5 },
    mix: (r) => ({
      drone: 6 + 3 * r,
      jet: 0.5 + 0.7 * r,
      cruise: 2.4 * r,
      hunter: r < 3 ? 0 : 0.7 * (r - 2),
    }),
  },
  sea: {
    name: 'Western seaboard',
    about: 'Mumbai, Goa, Kochi and the islands of Lakshadweep. Cruise missiles and jets from the open sea.',
    rule: {
      name: 'Ships',
      about: 'Units can also stand on ships near the cities, for 25% more. Farther out they see and shoot sooner.',
      red: 'The defender also has batteries on ships near the cities, which see and shoot sooner.',
    },
    cities: cities('mumbai', 'goa', 'kochi', 'lakshadweep'),
    axes: [AXES.arabian, FAR.opensea, FAR.deepsouth],
    funds: 16500,
    grant: 7500,
    force: 1,
    bonus: 1.2,
    war: { pay: 0.87, foe: 0.8 },
    ships: true,
    mix: (r) => ({
      drone: 4 + 2 * r,
      jet: 0.8 + 1.1 * r,
      cruise: 2.2 * r - 0.5,
      hunter: r < 3 ? 0 : 0.8 * (r - 2),
      ballistic: r < 5 ? 0 : 1.5 * (r - 4),
    }),
  },
  space: {
    name: 'Edge of space',
    about: 'Bhopal, Nagpur and Hyderabad, deep inland. Ballistic missiles from raid 1, more in every raid.',
    rule: {
      name: 'Falling debris',
      about: `Stop a ballistic missile inside the marked ring and its debris still costs the city ${DEBRIS.damage}%. Put the AAD interceptors out in front.`,
      red: `Even a ballistic missile that is stopped costs the city ${DEBRIS.damage}%, if it happens inside the marked ring.`,
    },
    cities: cities('bhopal', 'nagpur', 'hyderabad'),
    axes: [AXES.bay, AXES.arabian, AXES.northeast],
    funds: 19000,
    grant: 9000,
    force: 1,
    bonus: 1.3,
    war: { pay: 1.4, stock: 1.6, foe: 0.84 },
    debris: true,
    mix: (r) => ({
      drone: 4 + 2 * r,
      jet: 0.5 + 0.5 * r,
      cruise: r < 3 ? 0 : r - 1,
      hunter: r < 4 ? 0 : 0.6 * (r - 3),
      ballistic: 1 + 1.4 * r,
    }),
  },
  m1: {
    name: 'First light',
    about: 'Three small raids on Delhi and Ahmedabad. Learn radars, guns and Akash missiles.',
    cities: cities('delhi', 'ahmedabad'),
    axes: [AXES.northwest, AXES.desert],
    funds: 4000,
    grant: 3400,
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
    about: 'Three raids on the south. Learn hills, low flyers, fighters and the radar aircraft.',
    cities: cities('bengaluru', 'chennai', 'hyderabad'),
    axes: [AXES.southwest, AXES.arabian, AXES.bay, AXES.south],
    funds: 5500,
    grant: 6000,
    force: 0,
    bonus: 0.9,
    units: ['radar', 'aew', 'short', 'medium', 'long'],
    script: [
      [group('cruise', 7, 'southwest', 'bengaluru')],
      [group('cruise', 3, 'arabian', 'hyderabad'), group('drone', 16, 'bay', 'chennai')],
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
    about: 'Three raids on the whole country. Learn the AAD interceptors, and how to live with radar hunters.',
    cities: CITIES,
    axes: Object.values(AXES),
    funds: 14000,
    grant: 12000,
    force: 0,
    bonus: 1.4,
    script: [
      [group('ballistic', 3, 'northwest', 'delhi'), group('drone', 10, 'bay', 'kolkata')],
      [
        group('ballistic', 3, 'arabian', 'mumbai'),
        group('drone', 14, 'desert', 'delhi'),
        group('drone', 12, 'desert', 'ahmedabad'),
        group('cruise', 6, 'bay', 'chennai'),
        group('jet', 4, 'northwest', 'delhi'),
        group('hunter', 2, 'desert', 'delhi'),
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
  m4: {
    name: 'War game',
    about: 'Change sides: three raids of your own on Mumbai, Nagpur and Hyderabad. Learn to scout, and to send waves.',
    cities: cities('mumbai', 'nagpur', 'hyderabad'),
    axes: [AXES.arabian, AXES.desert, AXES.bay],
    funds: 0,
    grant: 5500,
    force: 1,
    bonus: 1.2,
    war: { pay: 1.3 },
    // hunters come in the second raid, ballistic missiles in the last
    mix: (r) => ({
      drone: 8 + 3 * r,
      jet: 0.7 * r,
      cruise: 1.5 * r,
      hunter: r < 6 ? 0 : 0.8 * (r - 2),
      ballistic: r < 9 ? 0 : 6,
    }),
    posts: [
      // a wall on the coast
      ['radar', 72.9, 19.65],
      ['medium', 73.35, 18.5],
      ['medium', 73.5, 19.5],
      ['long', 73.9, 19],
      ['short', 73, 18.55],
      ['short', 73, 20.1],
      // enough for Nagpur
      ['radar', 78.6, 21.3],
      ['medium', 78.7, 20.8],
      ['short', 79.4, 20.75],
      // and no radar at Hyderabad
      ['short', 78.4, 17.85],
    ],
  },
};
export const FRONT_IDS: readonly FrontId[] = ['west', 'south', 'desert', 'himalaya', 'sea', 'space', 'nation'];
export type BudgetId = 'generous' | 'standard' | 'lean';
export const BUDGETS: Record<BudgetId, { name: string; factor: number; bonus: number }> = {
  generous: { name: 'Generous budget', factor: 1.25, bonus: 0.8 },
  standard: { name: 'Standard budget', factor: 1, bonus: 1 },
  lean: { name: 'Lean budget', factor: 0.8, bonus: 1.3 },
};
/** Every game has three raids. */
export const RAIDS = 3;
/** How strong each of them is, on the scale the mixes are written for: jets and cruise missiles come at once, radar
 *  hunters and ballistic missiles in the second raid, and everything there is in the last. */
const STRENGTH = [2, 5, 8];
const strength = (raid: number) => STRENGTH[raid - 1] ?? STRENGTH[RAIDS - 1];
/** How many raids a front or mission has. */
export const raidsIn = (id: ScenarioId): number => SCENARIOS[id].script?.length ?? RAIDS;
/** The first mission keeps to the basics. */
export const canStrike = (id: ScenarioId): boolean => id !== 'm1';
export const canBuy = (id: ScenarioId, type: UnitType): boolean => SCENARIOS[id].units?.includes(type) ?? true;
/** The defence fails when the cities, weighted by size, fall below this. */
export const FAIL_AT = 50;
/** XP multiplier for playing in fog of war. */
export const FOG_BONUS = 1.3;
/** XP multiplier for changing raids. */
export const WILD_BONUS = 1.25;

// ---------- what makes one raid different from the next ----------
export type Mod = 'monsoon' | 'jamming' | 'twofront';
export const MODS: Record<Mod, { name: string; about: string }> = {
  monsoon: {
    name: 'Monsoon',
    about: 'Rain shortens what radars see near the ground, and guns hit less. Drones fly slower.',
  },
  jamming: {
    name: 'GPS jamming',
    about: 'Missiles fired from inside the marked zone miss more often. Guns and AAD interceptors are not affected.',
  },
  twofront: { name: 'Two fronts', about: 'Half the raid comes first, the other half later from another side.' },
};
const MOD_IDS = Object.keys(MODS) as Mod[];
/** What rain does to radars near the ground, to guns, and to the speed of drones. */
export const RAIN = { low: 0.65, guns: 0.6, drones: 0.85 };
/** The jammed circle lies this far in front of the city; missiles from inside hit this much less often. */
export const JAM = { ahead: 16, radius: 18, hit: 0.45 };
/** A raid on two fronts is this much bigger, and its second half comes this many seconds later. */
export const FRONTS = { force: 1.35, wait: 16 };
export interface JamZone {
  pos: Pt;
  city: string;
  /** the way in it is jammed from; striking that launch site ends it */
  axis: string;
}
/** The first raid is plain, the second has one modifier, and the last has the other two. */
export function modsFor(seed: number, raid: number): Mod[] {
  if (raid < 2) return [];
  const r = stream(seed, 300),
    order = [...MOD_IDS]
      .map((m) => ({ m, k: rand(r) }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.m);
  return raid < RAIDS ? [order[0]] : MOD_IDS.filter((m) => m !== order[0]);
}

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
  /** on a ship */
  sea?: boolean;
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
  /** seconds it comes after the others: the second half of a raid on two fronts */
  late?: number;
  /** attacking: the wave it flies in, 1 to 3 */
  wave?: number;
}
/** The player's own side when they attack; the computer then has the batteries (see attack.ts). */
export interface Red {
  funds: number;
  /** the last wave sent in this raid */
  wave: number;
  /** what flew in the last raid: the defender prepares for it */
  last: Group[];
  /** a hidden shield: what the player knows of it; absent when all of it lies open */
  hidden?: Hidden;
}
export interface Hidden {
  /** ids of the units found so far */
  found: number[];
  /** the ways scouts have flown before this raid, "launch site city" */
  flown: string[];
}
export interface Cap {
  pos: Pt;
  from: Pt;
  at: Pt;
  left: number;
  /** aircraft in the air: two, unless one was shot down */
  planes: number;
  missiles: number;
  cooldown: number;
}
export type Entry = 'granted' | 'units' | 'strikes' | 'losses' | 'repairs';
export interface State {
  scenario: ScenarioId;
  budget: BudgetId;
  seed: number;
  rng: number;
  phase: 'plan' | 'raid' | 'over';
  raid: number; // 1-based: the one being planned or fought
  /** what is left of the defence budget; losses in a raid can take it below zero until the next grant */
  funds: number;
  /** where the money came from and went, for the player */
  book: Record<Entry, number>;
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
  /** money lost in this raid, for the summary after it */
  lostThisRaid: number;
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
  /** changing raids: modifiers from raid 2 on */
  wild: boolean;
  /** those of the raid being planned or fought */
  mods: Mod[];
  jam: JamZone | null;
  tech: readonly TechId[];
  /** attacking; null while the player defends */
  red: Red | null;
}
export type GameEvent =
  | { type: 'shot'; by: UnitType | 'cap'; pos: Pt }
  | { type: 'kill'; threat: ThreatType; pos: Pt }
  | { type: 'miss'; pos: Pt }
  /** `debris`: it was stopped, but too close */
  | { type: 'leak'; threat: ThreatType; city: string; damage: number; pos: Pt; debris?: boolean }
  /** a battery or radar is knocked out, or a fighter is hit or shot down; `cost` comes off the budget */
  | { type: 'out'; unit: UnitType; pos: Pt; cost: number }
  | { type: 'fighter'; down: boolean; pos: Pt; cost: number }
  | { type: 'empty'; unit: UnitType; pos: Pt }
  | { type: 'raidOver'; raid: number; income: number; clean: boolean; traced: number; losses: number }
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
/** A number from 0 to 1 that stays the same all through a game. */
export const drawn = (seed: number, n: number): number => rand(stream(seed, n));

// ---------- raids ----------
/** What is coming next. The player sees this before the raid; only the exact routes stay secret (see intel for fog). */
export function raidPlan(
  scenario: ScenarioId,
  seed: number,
  raid: number,
  fog = false,
  mods: readonly Mod[] = [],
): Group[] {
  let out = realPlan(scenario, seed, raid);
  if (mods.includes('twofront')) out = split(scenario, out);
  if (!fog) return out;
  // decoys fly with the real thing: along the ways of the cruise missiles, or of the jets where there are none
  const like = out.some((g) => g.type === 'cruise') ? 'cruise' : 'jet',
    lead = out.filter((g) => g.type === like);
  let left = Math.max(2, Math.round((1 + 1.8 * strength(raid)) * (SCENARIOS[scenario].force || 1)));
  for (const [i, g] of lead.entries()) {
    const count = Math.ceil(left / (lead.length - i));
    left -= count;
    if (count) out.push({ ...g, type: 'decoy', count });
  }
  return out;
}
/** What stopping a raider is worth: about the damage it would do. */
export const WORTH: Record<ThreatType, number> = { drone: 5, cruise: 14, jet: 18, hunter: 16, ballistic: 26, decoy: 2 };
/** Two fronts: half of every kind goes for the city that was hit hardest anyway, the rest later for one far from it. */
function split(scenario: ScenarioId, plan: readonly Group[]): Group[] {
  const sc = SCENARIOS[scenario],
    load = (id: string) => plan.reduce((n, g) => n + (g.city === id ? g.count * WORTH[g.type] : 0), 0),
    first = [...sc.cities].sort((a, b) => load(b.id) - load(a.id))[0],
    second = [...sc.cities].sort((a, b) => dist(b.pos, first.pos) - dist(a.pos, first.pos))[0],
    from = (c: City) => [...sc.axes].sort((a, b) => dist(a.from, c.pos) - dist(b.from, c.pos));
  const one = plan.find((g) => g.city === first.id)!.axis,
    two = from(second)
      .slice(0, 2)
      .sort((a, b) => dist(b.from, one.from) - dist(a.from, one.from))[0];
  const out: Group[] = [];
  for (const type of THREAT_TYPES) {
    const n = Math.round(FRONTS.force * plan.reduce((sum, g) => sum + (g.type === type ? g.count : 0), 0)),
      half = Math.ceil(n / 2);
    if (half) out.push({ type, count: half, axis: one, city: first.id });
    if (n > half) out.push({ type, count: n - half, axis: two, city: second.id, late: FRONTS.wait });
  }
  return out;
}
/** Where the enemy jams: in front of the city that jets and cruise missiles go for, which is where missiles are needed. */
function jamOf(plan: readonly Group[]): JamZone | null {
  const g = [...plan].sort((a, b) => {
    const worth = (x: Group) => (x.type === 'jet' || x.type === 'cruise' ? x.count * WORTH[x.type] : 0);
    return worth(b) - worth(a);
  })[0];
  if (!g) return null;
  const c = cityOf(g.city).pos,
    d = dist(g.axis.from, c),
    k = JAM.ahead / d;
  return {
    pos: { x: c.x + (g.axis.from.x - c.x) * k, y: c.y + (g.axis.from.y - c.y) * k },
    city: g.city,
    axis: g.axis.id,
  };
}
export const raining = (s: Pick<State, 'mods'>): boolean => s.mods.includes('monsoon');
export const jammed = (s: Pick<State, 'jam'>, p: Pt): boolean => !!s.jam && dist(s.jam.pos, p) <= JAM.radius;

/** How many raiders of each kind a theatre sends in a raid of this strength. */
function mixed(scenario: ScenarioId, n: number): Record<ThreatType, number> {
  const sc = SCENARIOS[scenario],
    f = sc.force,
    own = sc.mix?.(n);
  const counts: Record<ThreatType, number> = {
    drone: Math.round((6 + 3.5 * n) * f),
    jet: Math.round((0.6 + 0.8 * n) * f),
    cruise: n < 2 ? 0 : Math.round((1.6 * n - 1) * f),
    hunter: n < 3 ? 0 : Math.round((n - 2) * f),
    ballistic: n < 4 ? 0 : Math.round((n - 3) * 1.5 * f),
    decoy: 0,
  };
  if (own) for (const type of THREAT_TYPES) counts[type] = Math.round((own[type] ?? 0) * f);
  return counts;
}
function realPlan(scenario: ScenarioId, seed: number, raid: number): Group[] {
  const sc = SCENARIOS[scenario],
    r = stream(seed, raid);
  if (sc.script) return sc.script[raid - 1].map((g) => ({ ...g }));
  const counts = mixed(scenario, strength(raid));
  // a few cities at a time, never the same one alone twice in a row
  const order = [...sc.cities]
    .map((c, i) => ({ c, k: rand(r) + ((i + raid) % sc.cities.length === 0 ? -0.5 : 0) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.c);
  const targets = order.slice(
    0,
    Math.min(sc.cities.length, 1 + Math.floor(strength(raid) / 2) + (scenario === 'nation' ? 1 : 0)),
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

const cityOf = placeOf;
const lengthOf = (path: readonly Pt[]) => path.reduce((n, p, i) => n + (i ? dist(path[i - 1], p) : 0), 0);

/** The point a way along a path. */
export function along(path: readonly Pt[], d: number): Pt {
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
export function exposure(
  units: readonly Pick<Unit, 'type' | 'pos' | 'out'>[],
  path: readonly Pt[],
  tech: readonly TechId[] = [],
  ground = PLAIN,
): number {
  const len = lengthOf(path),
    n = Math.max(2, Math.ceil(len / 5));
  let seen = 0;
  for (let i = 0; i <= n; i++)
    if (units.some((u) => unitSees(u, along(path, (len * i) / n), true, tech, ground))) seen++;
  return seen / (n + 1);
}

/** The units the player knows of: all of them, but for a hidden shield that is not found yet. */
export function sighted(s: State): readonly Unit[] {
  const hidden = s.phase === 'over' ? null : s.red?.hidden; // the war game ends with the cards on the table
  return hidden ? s.units.filter((u) => hidden.found.includes(u.id)) : s.units;
}
/** A unit has shown where it is. */
function show(s: State, id: number): void {
  const found = s.red?.hidden?.found;
  if (found && !found.includes(id)) found.push(id);
}

/** The way round that the sensors see the least of: cruise missiles look for the gap in the radar cover. Attacking,
 *  they can only steer clear of the radars that have been found. */
export function quietRoute(s: State, from: Pt, to: Pt): { bend: number; path: Pt[]; seen: number } {
  const eyes = sighted(s);
  return [0, 0.28, -0.28, 0.5, -0.5]
    .map((bend) => {
      const path = route(from, to, bend);
      return { bend, path, seen: exposure(eyes, path, s.tech, groundOf(s)) };
    })
    .reduce((a, b) => (b.seen < a.seen - 0.02 ? b : a));
}

/** Points along a low route, and whether a sensor sees each; attacking, one the player knows of. */
export function watched(s: State, path: readonly Pt[], every = 4): { p: Pt; seen: boolean }[] {
  const len = lengthOf(path),
    n = Math.max(2, Math.ceil(len / every)),
    ground = groundOf(s),
    eyes = sighted(s);
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = along(path, (len * i) / n);
    return { p, seen: eyes.some((u) => unitSees(u, p, true, s.tech, ground)) };
  });
}

function launch(s: State, groups: readonly Group[], wave = 1): void {
  const r = stream(s.seed, 100 + s.raid + (wave - 1) * 40);
  for (const g of groups) {
    const c = cityOf(g.city).pos,
      quiet = quietRoute(s, g.axis.from, c).bend; // drones just spread out
    const start =
      { drone: 0, cruise: 6, jet: 4, hunter: 1, ballistic: 14, decoy: 5 }[g.type] + between(r, 0, 4) + (g.late ?? 0);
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
/** What the theatre's ground and the weather do to radars now. */
export function groundOf(s: Pick<State, 'scenario' | 'mods'>): Ground {
  const { hill, flat } = SCENARIOS[s.scenario].ground ?? PLAIN,
    k = raining(s) ? RAIN.low : 1;
  return { hill: hill * k, flat: flat * k };
}
/** How far a unit sees low flyers: a radar farther from a hilltop. */
export const lowRange = (type: UnitType, pos: Pt, tech: readonly TechId[] = [], ground = PLAIN): number =>
  UNITS[type].low *
  (type === 'radar' ? (ridgeAt(pos) ? ground.hill : ground.flat) * (tech.includes('sharp') ? 1.15 : 1) : 1);

export function unitSees(
  u: Pick<Unit, 'type' | 'pos' | 'out'>,
  p: Pt,
  low: boolean,
  tech: readonly TechId[] = [],
  ground = PLAIN,
): boolean {
  if (u.out) return false;
  const d = dist(u.pos, p);
  if (!low) return d <= UNITS[u.type].high;
  return d <= lowRange(u.type, u.pos, tech, ground) && (u.type === 'aew' || sightLimit(u.pos, p) >= 1);
}
/** Seconds a unit needs to identify what it sees; several units together are quicker. */
export const IDENT_SECONDS: Partial<Record<UnitType, number>> = { radar: 3, aew: 1.5 };
export const known = (t: Pick<Threat, 'ident'>): boolean => t.ident >= 1;

const LOOK = 0.2;
/** Works out what is on the map now. */
function look(s: State): void {
  const c = s.cap,
    patrol = s.fog && c && c.left > 0 && dist(c.pos, c.at) <= 1 ? c : null,
    ground = groundOf(s);
  const plot = (t: Threat) => {
    if (t.tracked && !s.plotted.includes(t.axis)) s.plotted.push(t.axis);
  };
  for (const t of s.threats) {
    if (!live(t)) continue;
    const low = THREATS[t.type].low;
    if (!s.fog) {
      t.tracked = s.units.some((u) => unitSees(u, t.pos, low, s.tech, ground));
      plot(t);
      continue;
    }
    const eyes = s.units.filter((u) => unitSees(u, t.pos, low, s.tech, ground)),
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
export function lowCover(type: UnitType, pos: Pt, tech: readonly TechId[] = [], ground = PLAIN, rays = 96): Pt[] {
  const r = lowRange(type, pos, tech, ground),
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
/** Would a unit put here stand on a ship? Radar aircraft need none. */
export const afloat = (s: Pick<State, 'scenario'>, type: UnitType, pos: Pt): boolean =>
  type !== 'aew' && inPort(s, pos) && atSea(pos);
const inPort = (s: Pick<State, 'scenario'>, pos: Pt) =>
  !!SCENARIOS[s.scenario].ships && SCENARIOS[s.scenario].cities.some((c) => dist(c.pos, pos) <= SHIPS.reach);
const dearer = (cost: number, sea?: boolean) => (sea ? Math.round((cost * SHIPS.cost) / 50) * 50 : cost);
/** What a unit costs in a place: more on a ship. */
export const costAt = (s: State, type: UnitType, pos: Pt): number => dearer(costOf(s, type), afloat(s, type, pos));
/** What a unit is worth that is already there. */
const worth = (s: Pick<State, 'tech'>, u: Unit) => dearer(costOf(s, u.type), u.sea);
/** Money that comes in or goes out, and what for. */
function pay(s: State, what: Entry, amount: number): void {
  s.funds += what === 'granted' ? amount : -amount;
  s.book[what] += amount;
  if (what === 'losses') s.lostThisRaid += amount;
}
/** An amount the way the game writes it: ₹12,500 cr. */
export const rupees = (n: number): string =>
  `${n < 0 ? '−' : ''}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')} cr`;
/** What a loss takes off the budget at once: a fighter, each percent of damage to one, and the share of its price that
 *  a battery or radar is written off by when it is knocked out. */
export const LOSS = { fighter: 1100, scratch: 5, unit: 0.5 };
export const lossOf = (s: Pick<State, 'tech'>, u: Unit): number => Math.round((worth(s, u) * LOSS.unit) / 10) * 10;
/** What one percent of a city costs to repair, for each point of its weight. */
const MEND = 5;
export const roundsOf = (s: Pick<State, 'tech'>, type: UnitType): number =>
  Math.round(UNITS[type].rounds * (s.tech.includes('magazines') ? 1.25 : 1));
const maxAew = (s: State) => MAX_AEW + (s.tech.includes('wing') ? 1 : 0);
const patrols = (s: Pick<State, 'tech'>) => (s.tech.includes('patrol') ? 2 : 1);

/** How far a thin or a strong shield is from the usual one, when the player attacks: less than the budgets of a player
 *  who defends, as each front has its own correction on top (War.foe). */
export const FOE_MONEY: Record<BudgetId, number> = { lean: 0.88, standard: 1, generous: 1.16 };
/** How much of a theatre's money the defender gets, whoever that is. */
const purse = ({ scenario, budget, red }: { scenario: ScenarioId; budget: BudgetId; red: unknown }): number =>
  red ? FOE_MONEY[budget] * (SCENARIOS[scenario].war?.foe ?? 1) : BUDGETS[budget].factor;

export function newGame(
  seed: number,
  scenario: ScenarioId,
  budget: BudgetId = 'standard',
  extra = 0,
  opts: { fog?: boolean; wild?: boolean; tech?: readonly TechId[]; red?: boolean; hidden?: boolean } = {},
): State {
  const sc = SCENARIOS[scenario],
    red = !!opts.red || !!sc.posts,
    tech = red ? [] : [...(opts.tech ?? [])], // it is for the player's own shield, not for the computer's
    fog = !!opts.fog && !sc.script; // the missions teach on a clear picture
  if (tech.includes('chest')) extra += 600;
  const funds = Math.round((sc.funds * purse({ scenario, budget, red })) / 100) * 100 + (red ? 0 : extra);
  return {
    scenario,
    budget,
    seed,
    rng: stream(seed, 999).rng,
    phase: 'plan',
    raid: 1,
    funds,
    book: { granted: funds, units: 0, strikes: 0, losses: 0, repairs: 0 },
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
    plan: red ? [] : raidPlan(scenario, seed, 1, fog),
    leaksThisRaid: 0,
    lostThisRaid: 0,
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
    wild: !!opts.wild && !sc.script,
    mods: [], // the first raid is a plain one
    jam: null,
    tech,
    red: red
      ? {
          funds: redIncome(scenario, 1) + extra,
          wave: 0,
          last: [],
          ...((opts.hidden || sc.posts) && { hidden: { found: [], flown: [] } }),
        }
      : null,
  };
}

export const NO_MONEY = 'Not enough left in the budget';
/** Why a unit cannot go there, or null when it can. */
export function cantPlace(s: State, type: UnitType, pos: Pt): string | null {
  if (s.phase !== 'plan') return 'You can only build between raids';
  if (!canBuy(s.scenario, type)) return 'Not available in this mission';
  if (s.funds < costOf(s, type)) return NO_MONEY;
  if (type === 'aew' && s.units.filter((u) => u.type === 'aew').length >= maxAew(s))
    return `Only ${maxAew(s)} radar aircraft available`;
  const sea = inPort(s, pos) && atSea(pos);
  if (!sea && !onLand(pos))
    return SCENARIOS[s.scenario].ships
      ? 'Units stand on Indian soil, or on a ship near a city'
      : 'Units must stand on Indian soil';
  const cost = costAt(s, type, pos);
  if (s.funds < cost) return `On a ship it costs ${rupees(cost)}: not enough left in the budget`;
  if (type !== 'aew' && s.cities.some((c) => dist(placeOf(c.id).pos, pos) < TOWN))
    return 'There are houses here: build next to the city';
  if (s.units.some((u) => dist(u.pos, pos) < SPACING)) return 'Too close to another unit';
  return null;
}

/** The spot itself if the unit can stand there, else the nearest one that will do, within a short way. */
export function nearestSpot(s: State, type: UnitType, pos: Pt, within = 16): Pt | null {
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
  pay(s, 'units', costAt(s, type, pos));
  const u: Unit = {
    id: s.nextId++,
    type,
    pos: { ...pos },
    rounds: roundsOf(s, type),
    cooldown: 0,
    out: false,
    bought: s.raid,
    kills: 0,
    ...(afloat(s, type, pos) && { sea: true }),
  };
  s.units.push(u);
  return u;
}

/** What removing a unit gives back: all of it until the next raid starts, then half; a wreck gives nothing. */
export const refund = (s: State, u: Unit): number =>
  u.bought === s.raid ? worth(s, u) : u.out ? 0 : Math.round(worth(s, u) / 2);
export const repairCost = (s: Pick<State, 'tech'>, u: Unit): number =>
  Math.round((worth(s, u) * (s.tech.includes('workshops') ? 0.2 : 0.4)) / 10) * 10;

export function sell(s: State, id: number): boolean {
  const u = s.units.find((x) => x.id === id);
  if (!u || s.phase !== 'plan') return false;
  pay(s, 'units', -refund(s, u));
  s.units = s.units.filter((x) => x !== u);
  return true;
}

export function repair(s: State, id: number): boolean {
  const u = s.units.find((x) => x.id === id);
  if (!u?.out || s.phase !== 'plan' || s.funds < repairCost(s, u)) return false;
  pay(s, 'repairs', repairCost(s, u));
  u.out = false;
  return true;
}
const mendPrice = (s: Pick<State, 'tech'>, city: string) =>
  MEND * cityOf(city).value * (s.tech.includes('shelters') ? 0.5 : 1);
/** Repairs a damaged city between raids, as far as the money goes. A city that is gone cannot be rebuilt in time. */
export function mending(s: State, id: string): { points: number; cost: number; whole: number } {
  const c = s.cities.find((x) => x.id === id),
    price = mendPrice(s, id),
    need = c && c.hp > 0 && s.phase === 'plan' ? 100 - c.hp : 0,
    points = Math.max(0, Math.min(need, Math.floor(s.funds / price)));
  return { points, cost: Math.round(points * price), whole: Math.round(need * price) };
}
export function mend(s: State, id: string): boolean {
  const { points, cost } = mending(s, id);
  if (!points) return false;
  pay(s, 'repairs', cost);
  s.cities.find((x) => x.id === id)!.hp += points;
  return true;
}
/** Everything that can be repaired now, radars and batteries first, and what all of it would cost. */
export const damage = (s: State): number =>
  s.phase !== 'plan' || s.red
    ? 0
    : s.units.reduce((n, u) => n + (u.out ? repairCost(s, u) : 0), 0) +
      s.cities.reduce((n, c) => n + mending(s, c.id).whole, 0);
/** Repairs as much of that as the budget allows; returns what it cost. */
export function repairAll(s: State): number {
  const had = s.funds;
  for (const u of [...s.units].sort((a, b) => +(b.type === 'radar') - +(a.type === 'radar')))
    if (u.out) repair(s, u.id);
  for (const c of [...s.cities].sort((a, b) => cityOf(b.id).value - cityOf(a.id).value)) mend(s, c.id);
  return had - s.funds;
}

// ---------- strike back: between raids, hit a launch site that the sensors traced ----------
/** What a strike takes out of the next raid by that way in: a third of every group, and at least one of each. */
const thinned = (plan: readonly Group[], axis: string): Group[] =>
  plan
    .map((g) => (g.axis.id === axis ? { ...g, count: g.count - Math.ceil(g.count / 3) } : g))
    .filter((g) => g.count > 0);
/** Works out the next raid as it will come, any strike included. */
export function forecast(s: State, mods: Mod[] = s.wild ? modsFor(s.seed, s.raid) : []): void {
  if (s.red) return; // the player plans it
  s.mods = mods;
  const plan = raidPlan(s.scenario, s.seed, s.raid, s.fog, s.mods),
    jam = s.mods.includes('jamming') ? jamOf(plan) : null;
  s.jam = jam && jam.axis !== s.struck ? jam : null;
  s.plan = s.struck ? thinned(plan, s.struck) : plan;
}
/** The launch sites that can be hit now: traced in the last raid, and about to be used again. */
export const strikeSites = (s: State): Axis[] =>
  s.phase !== 'plan' || s.struck || s.red || !canStrike(s.scenario)
    ? []
    : SCENARIOS[s.scenario].axes.filter((a) => s.plotted.includes(a.id) && s.plan.some((g) => g.axis.id === a.id));
/** How many raiders fewer will come. */
export const strikeSaves = (s: State, axis: string): number =>
  s.plan.reduce((n, g) => n + (g.axis.id === axis ? Math.ceil(g.count / 3) : 0), 0);
/** The more it stops, the more it costs. */
export function strikeCost(s: State, axis: string): number {
  const worth = s.plan.reduce((n, g) => n + (g.axis.id === axis ? Math.ceil(g.count / 3) * WORTH[g.type] : 0), 0);
  return Math.round((40 + worth * 1.5) / 10) * 100;
}
export function strike(s: State, axis: string): boolean {
  if (!strikeSites(s).some((a) => a.id === axis) || s.funds < strikeCost(s, axis)) return false;
  pay(s, 'strikes', strikeCost(s, axis));
  s.struck = axis;
  forecast(s, s.mods);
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
  if (s.red) {
    s.red.wave = 0;
    sendWave(s);
  } else launch(s, s.plan);
}

// ---------- attacking (the rest is in attack.ts) ----------
/** What the raiders cost the player who sends them. */
export const PRICE: Record<ThreatType, number> = { drone: 8, decoy: 6, cruise: 22, jet: 30, hunter: 26, ballistic: 60 };
/** The attacker is one step stronger than the computer would be. */
export const arsenal = (scenario: ScenarioId, raid: number): Record<ThreatType, number> =>
  mixed(scenario, strength(raid) + 1);
/** Money for the next attack: it grows with what the theatre usually throws at the defender. */
export function redIncome(scenario: ScenarioId, raid: number): number {
  const has = arsenal(scenario, raid),
    worth = THREAT_TYPES.reduce((n, t) => n + has[t] * PRICE[t], 0);
  return Math.round((worth * (SCENARIOS[scenario].war?.pay ?? 1.1)) / 10) * 10;
}
/** The next wave that is ready and waits for the order, or null. */
export const nextWave = (s: State): number | null => {
  const waiting = s.phase === 'raid' && s.red ? s.plan.map((g) => g.wave ?? 1).filter((w) => w > s.red!.wave) : [];
  return waiting.length ? Math.min(...waiting) : null;
};
/** Sends the next wave. Its cruise missiles look for the gaps there are by then. */
export function sendWave(s: State): boolean {
  const wave = nextWave(s);
  if (wave === null) return false;
  s.red!.wave = wave;
  launch(
    s,
    s.plan.filter((g) => (g.wave ?? 1) === wave),
    wave,
  );
  return true;
}

// ---------- scouting a hidden shield, between raids ----------
/** Little drones with a camera. `sight`: how near they must pass to see a unit; `nerve`: how far they fly under the
 *  fire of one battery before they fall; `beyond`: how far they go on behind the city. */
export const SCOUT = { cost: 12, raid: 3, sight: 14, nerve: 18, beyond: 14 };
const SIDES = [0, 0.28, -0.28]; // another scout on the same way tries another side
export interface Flight {
  path: Pt[];
  /** how far it got, and whether it was shot down there */
  flown: number;
  lost: boolean;
  /** the units it found, and how far it had flown by then */
  finds: { id: number; at: number }[];
}
/** Why no scout can fly, or null when one can. */
export function cantScout(s: State): string | null {
  const hidden = s.red?.hidden;
  if (!hidden || s.phase !== 'plan') return 'Scouts fly between raids';
  if (hidden.flown.length >= SCOUT.raid) return `Only ${SCOUT.raid} scouts before each raid`;
  return s.red!.funds < SCOUT.cost ? NO_MONEY : null;
}
/** Sends a scout from a launch site over a city. It sees what it passes, and what shoots at it. */
export function scout(s: State, axis: string, city: string): Flight | null {
  const from = SCENARIOS[s.scenario].axes.find((a) => a.id === axis)?.from;
  if (cantScout(s) || !from || !s.cities.some((c) => c.id === city)) return null;
  const { found, flown } = s.red!.hidden!,
    way = `${axis} ${city}`,
    c = cityOf(city).pos,
    k = SCOUT.beyond / dist(from, c),
    path = route(from, c, SIDES[flown.filter((x) => x === way).length % SIDES.length]);
  path.push({ x: c.x + (c.x - from.x) * k, y: c.y + (c.y - from.y) * k });
  s.red!.funds -= SCOUT.cost;
  flown.push(way);
  const len = lengthOf(path),
    ground = groundOf(s),
    guns = s.units.filter((u) => !u.out && UNITS[u.type].hit.drone),
    out: Flight = { path, flown: len, lost: false, finds: [] };
  for (let at = 0, nerve = SCOUT.nerve; at <= len; at++) {
    const p = along(path, at),
      seen = s.units.some((u) => unitSees(u, p, true, s.tech, ground)),
      firing = seen ? guns.filter((u) => dist(u.pos, p) <= UNITS[u.type].range) : [];
    for (const u of s.units)
      if (!found.includes(u.id) && (firing.includes(u) || dist(u.pos, p) <= SCOUT.sight)) {
        show(s, u.id);
        out.finds.push({ id: u.id, at });
      }
    if ((nerve -= firing.length) <= 0) return { ...out, flown: at, lost: true };
  }
  return out;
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
export const CAP = { radius: 24, seconds: 16, missiles: 8, speed: 22, interval: 0.9, risk: 0.35 };

export const canScramble = (s: State): boolean => s.phase === 'raid' && s.capLeft > 0 && !s.cap;
/** Sends two fighters to patrol a point, once a raid. They find their own targets, low flyers included. Jets shoot
 *  back: each one they miss may cost a fighter. */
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
    planes: 2,
    missiles: CAP.missiles,
    cooldown: 0,
  };
  return true;
}

const live = (t: Threat) => t.delay <= 0;
const speedOf = (s: State, t: Threat) => THREATS[t.type].speed * (t.type === 'drone' && raining(s) ? RAIN.drones : 1);
const eta = (s: State, t: Threat) => (t.length - t.gone) / speedOf(s, t);

function fire(s: State, from: Pt, by: Unit | null, t: Threat, hit: number, ev: GameEvent[]): void {
  t.aimed++;
  s.fired++;
  if (by) show(s, by.id); // the flash gives it away
  const type = by?.type ?? 'cap';
  s.shots.push({ pos: { ...from }, target: t.id, by: by?.id ?? null, type, hit });
  ev.push({ type: 'shot', by: type, pos: { ...from } });
}

/** The most urgent target that is not already being dealt with. */
function pick(s: State, ok: (t: Threat) => boolean): Threat | undefined {
  let best: Threat | undefined;
  for (const t of s.threats)
    if (live(t) && t.aimed < (t.type === 'ballistic' ? 2 : 1) && ok(t) && (!best || eta(s, t) < eta(s, best))) best = t;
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
/** What the raid's modifiers leave of a unit's aim: guns in rain, missiles from inside the jamming. */
export function aimLeft(s: Pick<State, 'mods' | 'jam'>, type: UnitType | 'cap', pos: Pt): number {
  if (type !== 'cap' && !UNITS[type].range) return 1; // radars do not shoot
  if (type === 'short') return raining(s) ? RAIN.guns : 1;
  return type !== 'bmd' && jammed(s, pos) ? JAM.hit : 1;
}
/** The chance against whatever the track is. Unidentified, only its height is known, so rounds go on anything. */
function chanceAt(s: State, u: Unit, t: Threat): number {
  return aimLeft(s, u.type, u.pos) * clearChance(s, u, t);
}
function clearChance(s: State, u: Unit, t: Threat): number {
  // the computer's crews take a decoy for the cruise missile it looks like
  if (known(t)) return hitChance(s, u.type, s.red && t.type === 'decoy' ? 'cruise' : t.type);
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
      show(s, u.id);
      const cost = lossOf(s, u);
      pay(s, 'losses', cost);
      ev.push({ type: 'out', unit: u.type, pos: u.pos, cost });
    }
    return;
  }
  const c = s.cities.find((x) => x.id === t.city);
  if (!c) return;
  const damage = THREATS[t.type].damage;
  c.hp = Math.max(0, c.hp - damage);
  ev.push({ type: 'leak', threat: t.type, city: c.id, damage, pos: t.pos });
}

/** Edge of space: what is left of a ballistic missile stopped too close comes down on the city. */
function debris(s: State, t: Threat, ev: GameEvent[]): void {
  const c = s.cities.find((x) => x.id === t.city);
  if (!SCENARIOS[s.scenario].debris || t.type !== 'ballistic' || !c) return;
  if (dist(t.pos, cityOf(c.id).pos) > DEBRIS.reach) return;
  s.leaksThisRaid++;
  c.hp = Math.max(0, c.hp - DEBRIS.damage);
  ev.push({ type: 'leak', threat: t.type, city: c.id, damage: DEBRIS.damage, pos: cityOf(c.id).pos, debris: true });
}

/** A fighter is shot down: its price comes off the budget, and its missiles are gone. */
function downed(s: State, ev: GameEvent[]): void {
  const c = s.cap;
  if (!c) return;
  pay(s, 'losses', LOSS.fighter);
  ev.push({ type: 'fighter', down: true, pos: { ...c.pos }, cost: LOSS.fighter });
  c.missiles = Math.floor(c.missiles / 2);
  if (--c.planes <= 0) s.cap = null;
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
  fire(s, c.pos, null, t, 0.75 * aimLeft(s, 'cap', c.pos), ev);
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
  if (s.phase !== 'raid' || s.red) return [];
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
    const due = (t: Threat) => eta(s, t) + Math.max(0, t.delay);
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
  if (s.phase !== 'raid' || s.red || !c || c.left <= 0 || c.missiles <= 0) return null;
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
  /** percent of the aircraft that was shot away */
  hurt?: number;
}
/** Brings the sortie back to the map. The patrol stays up while it has missiles and fuel: more may be on the way. */
export function endSortie(s: State, call: AirCall, r: SortieResult): GameEvent[] {
  if (s.phase !== 'raid') return [];
  const pick = (list: number[]) => call.bogeys.filter((_, i) => list.includes(i)),
    stopped = pick(r.down),
    through = pick(r.passed).filter((t) => !stopped.includes(t));
  s.airDown += stopped.filter((t) => t.type !== 'decoy').length;
  const ev: GameEvent[] = [],
    hurt = Math.max(0, Math.min(100, r.hurt ?? 0));
  if (r.lost) {
    downed(s, ev);
    s.cap = null; // the wingman follows the rescue home
  } else if (s.cap) {
    s.cap.missiles = Math.min(s.cap.missiles, r.missiles);
    if (hurt) {
      const cost = Math.round((hurt * LOSS.scratch) / 10) * 10;
      pay(s, 'losses', cost);
      ev.push({ type: 'fighter', down: false, pos: { ...s.cap.pos }, cost });
    }
  }
  return [...ev, ...settle(s, stopped, through)];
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
    t.gone += speedOf(s, t) * dt;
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
      debris(s, t, ev);
    } else {
      ev.push({ type: 'miss', pos: t.pos });
      if (sh.type === 'cap' && t.type === 'jet' && s.cap && rand(s) < CAP.risk) downed(s, ev);
    }
    return false;
  });

  if (shield(s) < FAIL_AT) return finish(s, !!s.red, ev);
  // an attacker's decoys fly to the end of their way: they may be all there is
  if (s.shots.length || s.threats.some((t) => s.red || t.type !== 'decoy')) return ev;
  if (sendWave(s)) return ev; // a waiting wave goes by itself when there is nothing left to wait for
  s.threats = [];
  endRaid(s, ev);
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
    finish(s, !s.red, ev);
    return;
  }
  const clean = s.leaksThisRaid === 0;
  const income = Math.round((SCENARIOS[s.scenario].grant * purse(s) * (clean ? 1.15 : 1)) / 100) * 100,
    losses = s.lostThisRaid;
  pay(s, 'granted', income);
  s.lostThisRaid = 0;
  s.raid++;
  s.phase = 'plan';
  s.struck = null;
  let paid = income;
  if (s.red) {
    s.red.last = s.plan;
    s.plan = [];
    s.red.funds += paid = redIncome(s.scenario, s.raid);
    if (s.red.hidden) s.red.hidden.flown = [];
  }
  forecast(s);
  ev.push({ type: 'raidOver', raid: s.raid - 1, income: paid, clean, traced: strikeSites(s).length, losses });
}

/** Raids survived so far. */
export const cleared = (s: State): number => (s.won && !s.red ? raidsIn(s.scenario) : s.raid - 1);

/** The unit nearest to a point, within a distance, that the player knows of. */
export const unitNear = (s: State, p: Pt, within: number): Unit | undefined =>
  sighted(s)
    .filter((u) => dist(u.pos, p) <= within)
    .sort((a, b) => dist(a.pos, p) - dist(b.pos, p))[0];
