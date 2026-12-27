// Gunner mode rules, with no graphics: drones, both roles' weapons, conditions, waves and score.
// Arcade and fictional: speeds and damage are tuned for fun. Everything random comes from the seed.
// Coordinates in metres: x east, y up, z north; the gunner stands at the origin.

import type { Upgrade } from './gear';

export type DroneType = 'scout' | 'loiterer' | 'fpv' | 'decoy' | 'jamproof' | 'carrier';
/** AA gunner on the twin autocannon, or counter-drone specialist with the three-tool kit. */
export type Role = 'aa' | 'cuav';
export type Tool = 'jammer' | 'net' | 'interceptor';
export const TOOLS: readonly Tool[] = ['jammer', 'net', 'interceptor'];
export type TimeOfDay = 'day' | 'dusk' | 'night';
export type Weather = 'clear' | 'rain' | 'fog' | 'dust';
export const TIMES: readonly TimeOfDay[] = ['day', 'dusk', 'night'];
export const WEATHERS: readonly Weather[] = ['clear', 'rain', 'fog', 'dust'];

/** Five waves, endless waves, or the day's fixed mission. The names are also stored with each run. */
export type GameMode = 'swarm' | 'survival' | 'daily';
export const MODES: readonly GameMode[] = ['swarm', 'survival', 'daily'];
export type Site = 'outpost' | 'mountain' | 'rooftop';

interface SiteSpec {
  name: string;
  /** where drones come from, in radians; null means anywhere */
  passes: readonly number[] | null;
  /** how close they are when first seen, against the open desert */
  near: number;
  bonus: number;
}
export const SITES: Record<Site, SiteSpec> = {
  outpost: { name: 'Radar outpost', passes: null, near: 1, bonus: 1 },
  // ridges hide everything until it comes through one of three passes
  mountain: { name: 'Mountain post', passes: [0.35, 2.45, 4.6], near: 0.85, bonus: 1.05 },
  // towers hide low fliers, and each drone picks its own way in
  rooftop: { name: 'City rooftop', passes: null, near: 0.75, bonus: 1.1 },
};
export const SITE_IDS = Object.keys(SITES) as Site[];

export interface Setup {
  /** 'duty' is one swarm handed over by a map defence game; it is never stored as a run of its own */
  mode: GameMode | 'duty';
  /** duty: how many drones, all of them attackers, and which raid they belong to */
  duty?: { drones: number; raid: number };
  site: Site;
  role: Role;
  time: TimeOfDay;
  weather: Weather;
  /** slower drones that do half the damage, a quicker turret and shells that burst nearby, for fewer points; never in the daily challenge */
  relaxed?: boolean;
  /** duty: the raid is jamming GPS, so interceptor drones take longer to lock on */
  jammed?: boolean;
  /** a lesson: no waves, no damage and no end; whoever teaches puts the drones in the sky */
  drill?: boolean;
}

export interface Vec {
  x: number;
  y: number;
  z: number;
}

interface Spec {
  name: string;
  hp: number;
  speed: number;
  radius: number; // hit radius
  damage: number; // to the site
  points: number;
  jam: number; // seconds in the jammer's beam before it drops
}

export const SPECS: Record<DroneType, Spec> = {
  scout: { name: 'SCOUT', hp: 2, speed: 17, radius: 2.4, damage: 4, points: 150, jam: 1.3 },
  loiterer: { name: 'LOITERER', hp: 3, speed: 27, radius: 2.6, damage: 20, points: 120, jam: 1.6 },
  fpv: { name: 'FPV', hp: 1, speed: 36, radius: 1.7, damage: 7, points: 80, jam: 0.7 },
  decoy: { name: 'DECOY', hp: 1, speed: 24, radius: 2.6, damage: 0, points: 0, jam: 0.7 },
  jamproof: { name: 'JAM-PROOF', hp: 2, speed: 30, radius: 2, damage: 9, points: 140, jam: Infinity },
  carrier: { name: 'CARRIER', hp: 12, speed: 9, radius: 5, damage: 35, points: 600, jam: Infinity },
};

export const WAVES: readonly Partial<Record<DroneType, number>>[] = [
  { fpv: 4 },
  { scout: 1, fpv: 6, decoy: 1 },
  { loiterer: 3, fpv: 6, decoy: 2, jamproof: 2 },
  { scout: 2, loiterer: 4, fpv: 8, decoy: 3, jamproof: 3 },
  { carrier: 1, scout: 1, loiterer: 5, fpv: 10, decoy: 4, jamproof: 3 },
];

type Plan = Partial<Record<DroneType, number>>;
/** The drones in a wave. Survival starts like a mission, then keeps growing. */
export function wavePlan(mode: Setup['mode'], wave: number): Plan {
  if (mode !== 'survival' || wave < WAVES.length) return WAVES[wave - 1];
  const n = wave - WAVES.length; // 0 at wave 5
  const some = (base: number, each: number, max: number) => Math.min(max, Math.floor(base + n * each));
  return {
    fpv: some(9, 1, 24),
    loiterer: some(4, 0.5, 12),
    jamproof: some(3, 0.5, 12),
    scout: some(1, 0.25, 4),
    decoy: some(3, 0.4, 8),
    carrier: wave % 5 === 0 ? some(1, 0.1, 4) : 0,
  };
}
/** The drones of a duty swarm. Every one attacks, since each stands for one on the map. */
export function dutyPlan({ drones, raid }: { drones: number; raid: number }): Plan {
  const jamproof = raid < 2 ? 0 : Math.floor(drones / 5),
    loiterer = raid < 3 ? 0 : Math.floor(drones / 5);
  return { fpv: drones - jamproof - loiterer, jamproof, loiterer };
}
/** Survival drones get faster after wave 5. */
export const pace = (mode: Setup['mode'], wave: number): number =>
  mode === 'survival' ? 1 + 0.03 * Math.max(0, wave - WAVES.length) : 1;
/** Drones at the relaxed pace fly at this share of their speed, and come that much farther apart. */
export const RELAXED = 0.7;
/** ... do this share of the damage, and shells burst when they pass this close (in metres). */
const GENTLE = { damage: 0.5, burst: 1 };
/** What arrives after each survival wave, on top of the kit's usual interceptors. */
export const SUPPLY = { rounds: 240, nets: 10, repair: 8 };

export const GUN = {
  muzzle: { x: 0, y: 2.2, z: 0 },
  shellSpeed: 520,
  gravity: 4,
  interval: 1 / 11, // seconds between shells (two barrels alternating)
  heatPerShot: 0.048,
  cooling: 0.3, // per second
  restart: 0.35, // an overheated gun fires again below this
  belt: 120,
  reserve: 960,
  reload: 2.4,
  turnRate: 2.1, // radians per second: the turret has weight
  spread: 0.0035,
  range: 700,
  burst: 0, // extra metres at which a shell still counts as a hit (flak)
};
/** The counter-drone kit. The jammer and the interceptors share one battery. */
export const KIT = {
  turnRate: 5, // handheld: much quicker than the turret
  battery: 100,
  recharge: 11, // per second while the jammer is off
  restart: 25, // a flat battery runs the jammer again above this
  jammer: { cone: 0.1, range: 280, drain: 11 },
  net: { speed: 95, range: 120, touch: 5, catch: 10, damage: 3, magazine: 5, reserve: 40, interval: 0.7, reload: 1.8 },
  interceptor: { stock: 5, perWave: 3, cost: 12, damage: 4, speed: 80, cone: 0.12, lock: 0.7, interval: 0.6, life: 9 },
};
/** How much longer interceptors take to lock on where GPS is jammed. */
export const JAMMED = 2.2;
const CARRIER = { every: 5, max: 8, from: 390 };
const FULL_SIGHT = 460;
const SIGHT: Record<Weather, number> = { clear: FULL_SIGHT, rain: 300, fog: 170, dust: 220 };
const LIGHT: Record<TimeOfDay, number> = { day: 1, dusk: 0.85, night: 0.45 };

/** How far the gunner can make drones out, in metres. The thermal sight ignores darkness and helps a little in weather. */
export function sight(c: Pick<Setup, 'time' | 'weather'>, thermal = false): number {
  const m = SIGHT[c.weather] * (thermal ? 1.2 : LIGHT[c.time]);
  return Math.round(Math.min(FULL_SIGHT, m));
}

/** Harder conditions and places multiply the final score and XP. */
export function conditionBonus(c: Pick<Setup, 'time' | 'weather' | 'relaxed'> & { site?: Site }): number {
  const time = { day: 1, dusk: 1.05, night: 1.2 }[c.time];
  const weather = { clear: 1, rain: 1.1, dust: 1.15, fog: 1.2 }[c.weather];
  return Math.round(time * weather * SITES[c.site ?? 'outpost'].bonus * (c.relaxed ? 0.8 : 1) * 100) / 100;
}

const SITE_RADIUS = 14;
const WAVE_BREAK = 5;
export const MAX_PITCH = 1.35;
export const MIN_PITCH = -0.08;

export interface Drone {
  id: number;
  type: DroneType;
  hp: number;
  pos: Vec;
  vel: Vec;
  age: number;
  delay: number; // seconds until it appears
  phase: number; // weave offset
  diving: boolean; // committed to its course (a loiterer's dive, a decoy's fly-past)
  orbit: number; // seconds a loiterer circles before diving
  jam: number; // seconds of jamming taken so far
  release: number; // carrier: seconds until it drops the next drone
  released: number;
  pace: number; // speed multiplier
}

/** An interceptor drone in flight, chasing one target. */
export interface Chaser {
  pos: Vec;
  vel: Vec;
  target: number;
  age: number;
}

export interface Shell {
  pos: Vec;
  vel: Vec;
  travelled: number;
}

export type GameEvent =
  | { type: 'shot' }
  | { type: 'hit'; pos: Vec }
  | { type: 'kill'; drone: DroneType; pos: Vec; points: number; combo: number }
  | { type: 'leak'; drone: DroneType; damage: number; pos: Vec }
  | { type: 'net' }
  | { type: 'launch' }
  | { type: 'jam' } // the beam is working on something
  | { type: 'flat' } // battery empty
  | { type: 'locked' }
  | { type: 'release'; pos: Vec }
  | { type: 'overheat' }
  | { type: 'reload' }
  | { type: 'wave'; wave: number; reinforced: boolean }
  | { type: 'over'; won: boolean };

export interface Input {
  yaw: number; // where the player is aiming (0 = north, clockwise)
  pitch: number;
  fire: boolean;
  reload?: boolean;
  tool?: Tool;
  thermal?: boolean;
}

export interface State {
  setup: Setup;
  gun: typeof GUN; // with the player's upgrade applied
  kit: typeof KIT;
  seed: number;
  rng: number;
  time: number;
  wave: number; // 1-based, 0 before the first
  breakLeft: number;
  drones: Drone[];
  shells: Shell[];
  nextId: number;
  yaw: number;
  pitch: number;
  heat: number;
  overheated: boolean;
  belt: number;
  reserve: number;
  reloading: number;
  cooldown: number;
  hp: number;
  points: number;
  combo: number;
  comboLeft: number;
  bestCombo: number;
  shots: number;
  hits: number;
  down: number;
  decoys: number; // decoys shot down (wasted ammo)
  passed: number;
  spotted: number; // surviving scouts reinforce the next wave
  over: null | { won: boolean };
  // counter-drone kit
  tool: Tool;
  battery: number;
  flat: boolean;
  jamming: boolean;
  nets: Shell[];
  interceptors: number;
  chasers: Chaser[];
  lock: { id: number; held: number } | null;
}

export const DEFAULT_SETUP: Setup = {
  mode: 'swarm',
  site: 'outpost',
  role: 'aa',
  time: 'dusk',
  weather: 'clear',
};

export function newGame(seed: number, setup: Setup = DEFAULT_SETUP, upgrade: Upgrade | null = null): State {
  const aa = setup.role === 'aa';
  const gun = structuredClone(GUN),
    kit = structuredClone(KIT);
  if (setup.relaxed) {
    gun.turnRate *= 1.4;
    gun.burst += GENTLE.burst;
  }
  upgrade?.apply(gun, kit);
  if (setup.jammed) kit.interceptor.lock *= JAMMED;
  return {
    setup: { ...setup },
    gun,
    kit,
    seed,
    rng: seed >>> 0,
    time: 0,
    wave: 0,
    breakLeft: 2.5,
    drones: [],
    shells: [],
    nextId: 1,
    yaw: 0,
    pitch: 0.2,
    heat: 0,
    overheated: false,
    belt: aa ? gun.belt : kit.net.magazine,
    reserve: aa ? gun.reserve : kit.net.reserve,
    reloading: 0,
    cooldown: 0,
    hp: 100,
    points: 0,
    combo: 0,
    comboLeft: 0,
    bestCombo: 0,
    shots: 0,
    hits: 0,
    down: 0,
    decoys: 0,
    passed: 0,
    spotted: 0,
    over: null,
    tool: 'jammer',
    battery: kit.battery,
    flat: false,
    jamming: false,
    nets: [],
    interceptors: kit.interceptor.stock,
    chasers: [],
    lock: null,
  };
}

/** mulberry32: small seeded generator, so a game can be replayed from its seed. */
function rand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (s: State, a: number, b: number) => a + rand(s) * (b - a);

export const direction = (yaw: number, pitch: number): Vec => ({
  x: Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: Math.cos(yaw) * Math.cos(pitch),
});

/** Yaw and pitch that point from the muzzle at a position. */
export function anglesTo(p: Vec): { yaw: number; pitch: number } {
  const x = p.x - GUN.muzzle.x,
    y = p.y - GUN.muzzle.y,
    z = p.z - GUN.muzzle.z;
  return { yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) };
}

/** Where to aim so a shell (or a net) meets the drone, assuming it keeps its course. */
export function leadPoint(d: Pick<Drone, 'pos' | 'vel'>, speed = GUN.shellSpeed): Vec {
  let t = 0;
  let p = d.pos;
  for (let i = 0; i < 6; i++) {
    t = Math.hypot(p.x - GUN.muzzle.x, p.y - GUN.muzzle.y, p.z - GUN.muzzle.z) / speed;
    p = { x: d.pos.x + d.vel.x * t, y: d.pos.y + d.vel.y * t, z: d.pos.z + d.vel.z * t };
  }
  return { x: p.x, y: p.y + 0.5 * GUN.gravity * t * t, z: p.z };
}

function makeDrone(s: State, type: DroneType, pos: Vec, delay: number): Drone {
  const slow = s.setup.relaxed ? RELAXED : 1;
  return {
    id: s.nextId++,
    type,
    hp: SPECS[type].hp,
    pos,
    vel: { x: 0, y: 0, z: 0 },
    age: 0,
    delay: delay / slow,
    phase: between(s, 0, Math.PI * 2),
    diving: false,
    orbit: between(s, 6, 13),
    jam: 0,
    release: CARRIER.every,
    released: 0,
    pace: pace(s.setup.mode, s.wave) * slow,
  };
}

/** Puts one more drone in the sky (a lesson). */
export function spawn(s: State, type: DroneType, pos: Vec): Drone {
  const d = makeDrone(s, type, pos, 0);
  s.drones.push(d);
  return d;
}

const HEIGHT: Record<DroneType, [number, number]> = {
  scout: [80, 110],
  loiterer: [45, 80],
  fpv: [14, 40],
  decoy: [45, 80],
  jamproof: [18, 45],
  carrier: [85, 100],
};

function spawnWave(s: State): void {
  const { mode, site, duty } = s.setup;
  const { passes, near } = SITES[site];
  const plan = duty ? dutyPlan(duty) : wavePlan(mode, s.wave);
  const extra = Math.min(s.spotted * 2, 6);
  // each wave has its own random stream, so nothing the player did before changes what comes
  const rng = s.rng;
  s.rng = (s.seed + Math.imul(s.wave, 0x9e3779b1)) >>> 0;
  const front = between(s, -Math.PI, Math.PI); // in the open, each wave comes mostly from one side
  const spread = site === 'rooftop' ? Math.PI : 0.5 + Math.min(s.wave, 8) * 0.25;
  const from = () =>
    passes
      ? passes[Math.floor(rand(s) * passes.length)] + between(s, -0.14, 0.14)
      : front + between(s, -spread, spread);
  // FPV drones last: the extra ones scouts call in must not shift the others
  for (const type of ['carrier', 'scout', 'loiterer', 'decoy', 'jamproof', 'fpv'] as const) {
    const n = (plan[type] ?? 0) + (type === 'fpv' ? extra : 0);
    let bearing = front;
    for (let i = 0; i < n; i++) {
      // FPV drones arrive in packs of three or four on nearly the same bearing
      if (type !== 'fpv' || i % 4 === 0) bearing = from();
      const delay =
        type === 'fpv'
          ? Math.floor(i / 4) * 6 + (i % 4) * 0.4
          : type === 'scout'
            ? i * 3
            : type === 'jamproof'
              ? 5 + i * 5
              : 2 + i * 2.5;
      const b = bearing + (type === 'fpv' ? between(s, -0.08, 0.08) : 0);
      const range = near * (type === 'scout' || type === 'carrier' ? 420 : between(s, 340, 430));
      const y = between(s, ...HEIGHT[type]);
      s.drones.push(makeDrone(s, type, { x: Math.sin(b) * range, y, z: Math.cos(b) * range }, delay));
    }
  }
  s.rng = rng;
  s.spotted = 0;
}

/** Between survival waves: ammunition and a few repairs. */
function resupply(s: State): void {
  s.reserve += s.setup.role === 'aa' ? SUPPLY.rounds : SUPPLY.nets;
  s.hp = Math.min(100, s.hp + SUPPLY.repair);
}

/** A carrier in range drops small drones until it is shot down or empty. */
function releaseDrones(s: State, dt: number, ev: GameEvent[]): void {
  const born: Drone[] = [];
  for (const d of s.drones) {
    if (d.type !== 'carrier' || d.delay > 0 || d.hp <= 0 || d.released >= CARRIER.max) continue;
    if (Math.hypot(d.pos.x, d.pos.z) > CARRIER.from || (d.release -= dt) > 0) continue;
    d.release = CARRIER.every;
    d.released++;
    born.push(makeDrone(s, 'fpv', { ...d.pos, y: d.pos.y - 3 }, 0));
    ev.push({ type: 'release', pos: { ...d.pos } });
  }
  s.drones.push(...born);
}

/** Steers one drone for a step and returns true when it has reached the site. */
function fly(d: Drone, dt: number): boolean {
  const speed = SPECS[d.type].speed * d.pace;
  d.age += dt;
  const p = d.pos;
  const flat = Math.hypot(p.x, p.z) || 1;
  const inX = -p.x / flat,
    inZ = -p.z / flat;
  let vx = inX,
    vz = inZ,
    vy = 0;
  if (d.type === 'loiterer') {
    if (!d.diving && flat < 170) {
      d.orbit -= dt;
      vx = -inZ + inX * 0.04;
      vz = inX + inZ * 0.04;
      if (d.orbit <= 0) d.diving = true;
    }
    if (d.diving) {
      const len = Math.hypot(p.x, p.y - 4, p.z) || 1;
      const boost = 1.7;
      d.vel = {
        x: (-p.x / len) * speed * boost,
        y: ((4 - p.y) / len) * speed * boost,
        z: (-p.z / len) * speed * boost,
      };
    }
  } else if (d.type === 'fpv' || d.type === 'jamproof') {
    const weave = Math.sin(d.age * 2.6 + d.phase) * (d.type === 'fpv' ? 0.55 : 0.25);
    vx = inX - inZ * weave;
    vz = inZ + inX * weave;
    vy = Math.sin(d.age * 3.4 + d.phase) * 0.22 + (flat < 90 ? -(p.y - 6) / 60 : 0);
  } else if (d.type === 'scout' && flat < 120) {
    // scouts do not attack: they circle overhead
    vx = -inZ;
    vz = inX;
  } else if (d.type === 'decoy' && flat < 120) {
    d.diving = true; // decoys do not attack either: from here they hold their course and fly past
  }
  if (!d.diving) {
    const len = Math.hypot(vx, vy, vz) || 1;
    d.vel = { x: (vx / len) * speed, y: (vy / len) * speed, z: (vz / len) * speed };
  }
  p.x += d.vel.x * dt;
  p.y = Math.max(3, p.y + d.vel.y * dt);
  p.z += d.vel.z * dt;
  return d.type !== 'scout' && d.type !== 'decoy' && Math.hypot(p.x, p.z) < SITE_RADIUS;
}

/** Shortest distance from a point to the segment a→b. */
export function segmentDistance(a: Vec, b: Vec, p: Vec): number {
  const abx = b.x - a.x,
    aby = b.y - a.y,
    abz = b.z - a.z;
  const len = abx * abx + aby * aby + abz * abz;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len)) : 0;
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

function moveShells(s: State, dt: number, ev: GameEvent[]): void {
  const keep: Shell[] = [];
  for (const sh of s.shells) {
    const from = { ...sh.pos };
    sh.vel.y -= GUN.gravity * dt;
    sh.pos.x += sh.vel.x * dt;
    sh.pos.y += sh.vel.y * dt;
    sh.pos.z += sh.vel.z * dt;
    sh.travelled += GUN.shellSpeed * dt;
    const target = s.drones.find(
      (d) => d.delay <= 0 && d.hp > 0 && segmentDistance(from, sh.pos, d.pos) <= SPECS[d.type].radius + s.gun.burst,
    );
    if (target) {
      s.hits++;
      hurt(s, target, 1, ev);
    } else if (sh.travelled < GUN.range && sh.pos.y > 0) keep.push(sh);
  }
  s.shells = keep;
}

function hurt(s: State, d: Drone, damage: number, ev: GameEvent[]): void {
  d.hp -= damage;
  if (d.hp > 0) ev.push({ type: 'hit', pos: { ...d.pos } });
  else kill(s, d, ev);
}

function kill(s: State, d: Drone, ev: GameEvent[]): void {
  let points = 0;
  if (d.type === 'decoy') {
    s.decoys++;
    s.combo = 0;
    s.comboLeft = 0;
  } else {
    s.down++;
    s.combo++;
    s.comboLeft = 4;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    points = SPECS[d.type].points * Math.min(5, s.combo);
    s.points += points;
  }
  ev.push({ type: 'kill', drone: d.type, pos: { ...d.pos }, points, combo: s.combo });
}

const turn = (from: number, to: number, max: number) => {
  const diff = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, diff));
};

/** Refills the belt or the net magazine from the reserve. Returns true while busy. */
function reloadWeapon(s: State, wanted: boolean, size: number, seconds: number, dt: number, ev: GameEvent[]): boolean {
  if (s.reloading > 0) {
    s.reloading -= dt;
    if (s.reloading <= 0) {
      const n = Math.min(size - s.belt, s.reserve);
      s.belt += n;
      s.reserve -= n;
      s.reloading = 0;
    }
  } else if ((wanted || s.belt === 0) && s.belt < size && s.reserve > 0) {
    s.reloading = seconds;
    ev.push({ type: 'reload' });
  }
  return s.reloading > 0;
}

function fireGun(s: State, input: Input, dt: number, ev: GameEvent[]): void {
  s.heat = Math.max(0, s.heat - s.gun.cooling * dt);
  if (s.overheated && s.heat <= s.gun.restart) s.overheated = false;
  const busy = reloadWeapon(s, !!input.reload, s.gun.belt, s.gun.reload, dt, ev);
  s.cooldown = Math.max(0, s.cooldown - dt);
  if (!input.fire || s.cooldown > 0 || s.overheated || busy || s.belt <= 0) return;
  s.cooldown = s.gun.interval;
  s.belt--;
  s.shots++;
  s.heat = Math.min(1, s.heat + s.gun.heatPerShot);
  const dir = direction(s.yaw + between(s, -GUN.spread, GUN.spread), s.pitch + between(s, -GUN.spread, GUN.spread));
  s.shells.push({
    pos: { ...GUN.muzzle },
    vel: { x: dir.x * GUN.shellSpeed, y: dir.y * GUN.shellSpeed, z: dir.z * GUN.shellSpeed },
    travelled: 0,
  });
  ev.push({ type: 'shot' });
  if (s.heat >= 1) {
    s.overheated = true;
    ev.push({ type: 'overheat' });
  }
}

// ---------- the counter-drone kit ----------
/** Angle between the line of aim and a drone, in radians. */
function offAim(s: State, d: Drone): number {
  const a = direction(s.yaw, s.pitch);
  const x = d.pos.x - GUN.muzzle.x,
    y = d.pos.y - GUN.muzzle.y,
    z = d.pos.z - GUN.muzzle.z;
  return Math.acos(Math.max(-1, Math.min(1, (a.x * x + a.y * y + a.z * z) / (Math.hypot(x, y, z) || 1))));
}
export const distance = (d: Pick<Drone, 'pos'>): number =>
  Math.hypot(d.pos.x - GUN.muzzle.x, d.pos.y - GUN.muzzle.y, d.pos.z - GUN.muzzle.z);
const flying = (s: State) => s.drones.filter((d) => d.delay <= 0 && d.hp > 0);

function useKit(s: State, input: Input, dt: number, ev: GameEvent[]): void {
  if (input.tool && input.tool !== s.tool) {
    s.tool = input.tool;
    s.lock = null;
  }
  s.cooldown = Math.max(0, s.cooldown - dt);
  // nets reload in the background, so switching tools is never punished
  const busy = reloadWeapon(s, !!input.reload && s.tool === 'net', s.kit.net.magazine, s.kit.net.reload, dt, ev);

  s.jamming = s.tool === 'jammer' && input.fire && !s.flat;
  if (s.jamming) {
    s.battery -= s.kit.jammer.drain * dt;
    if (s.battery <= 0) {
      s.battery = 0;
      s.flat = true;
      s.jamming = false;
      ev.push({ type: 'flat' });
    }
  } else {
    s.battery = Math.min(s.kit.battery, s.battery + s.kit.recharge * dt);
    if (s.battery >= s.kit.restart) s.flat = false;
  }
  jam(s, dt, ev);

  if (s.tool === 'net' && input.fire && !busy && s.belt > 0 && s.cooldown <= 0) {
    s.cooldown = s.kit.net.interval;
    s.belt--;
    s.shots++;
    const dir = direction(s.yaw, s.pitch),
      v = s.kit.net.speed;
    s.nets.push({ pos: { ...GUN.muzzle }, vel: { x: dir.x * v, y: dir.y * v, z: dir.z * v }, travelled: 0 });
    ev.push({ type: 'net' });
  }
  if (s.tool === 'interceptor') lockAndLaunch(s, input, dt, ev);
}

/** The beam works on everything inside its cone; outside it, drones slowly shake the jamming off. */
function jam(s: State, dt: number, ev: GameEvent[]): void {
  let working = false;
  for (const d of flying(s)) {
    if (
      s.jamming &&
      distance(d) <= s.kit.jammer.range &&
      offAim(s, d) <= s.kit.jammer.cone &&
      SPECS[d.type].jam < Infinity
    ) {
      working = true;
      d.jam += dt;
      if (d.jam < SPECS[d.type].jam) continue;
      s.shots++;
      if (d.type !== 'decoy') s.hits++;
      d.hp = 0;
      kill(s, d, ev);
    } else d.jam = Math.max(0, d.jam - dt * 0.5);
  }
  if (working) ev.push({ type: 'jam' });
}

function lockAndLaunch(s: State, input: Input, dt: number, ev: GameEvent[]): void {
  const k = s.kit.interceptor;
  const reach = sight(s.setup, input.thermal);
  // a target already being chased by enough interceptors is skipped, so none are wasted
  const free = flying(s).filter(
    (d) => distance(d) <= reach && d.hp > k.damage * s.chasers.filter((c) => c.target === d.id).length,
  );
  let best: Drone | null = null,
    off: number = k.cone;
  for (const d of free) {
    const a = offAim(s, d) - (d.id === s.lock?.id ? 0.02 : 0); // sticks to the current target a little
    if (a < off) {
      off = a;
      best = d;
    }
  }
  if (!best) s.lock = null;
  else if (s.lock?.id !== best.id) s.lock = { id: best.id, held: 0 };
  if (!s.lock) return;
  const before = s.lock.held;
  s.lock.held = Math.min(k.lock, before + dt);
  if (before < k.lock && s.lock.held >= k.lock) ev.push({ type: 'locked' });
  if (!input.fire || s.cooldown > 0 || s.lock.held < k.lock || s.interceptors <= 0 || s.battery < k.cost) return;
  s.cooldown = k.interval;
  s.interceptors--;
  s.battery -= k.cost;
  s.shots++;
  const dir = direction(s.yaw, s.pitch);
  s.chasers.push({
    pos: { ...GUN.muzzle },
    vel: { x: dir.x * k.speed, y: dir.y * k.speed, z: dir.z * k.speed },
    target: s.lock.id,
    age: 0,
  });
  s.lock = null;
  ev.push({ type: 'launch' });
}

function moveNets(s: State, dt: number, ev: GameEvent[]): void {
  s.nets = s.nets.filter((n) => {
    const from = { ...n.pos };
    n.vel.y -= GUN.gravity * dt;
    n.pos.x += n.vel.x * dt;
    n.pos.y += n.vel.y * dt;
    n.pos.z += n.vel.z * dt;
    n.travelled += s.kit.net.speed * dt;
    const near = flying(s);
    if (near.some((d) => segmentDistance(from, n.pos, d.pos) <= s.kit.net.touch)) {
      const caught = near.filter((d) => segmentDistance(from, n.pos, d.pos) <= s.kit.net.catch);
      s.hits++;
      for (const d of caught) hurt(s, d, s.kit.net.damage, ev);
      return false;
    }
    return n.travelled < s.kit.net.range && n.pos.y > 0;
  });
}

function moveChasers(s: State, dt: number, ev: GameEvent[]): void {
  const k = s.kit.interceptor;
  s.chasers = s.chasers.filter((c) => {
    c.age += dt;
    const d = s.drones.find((x) => x.id === c.target && x.hp > 0);
    if (!d || c.age > k.life) return false;
    const from = { ...c.pos };
    const x = d.pos.x - c.pos.x,
      y = d.pos.y - c.pos.y,
      z = d.pos.z - c.pos.z,
      len = Math.hypot(x, y, z) || 1;
    c.vel = { x: (x / len) * k.speed, y: (y / len) * k.speed, z: (z / len) * k.speed };
    c.pos.x += c.vel.x * dt;
    c.pos.y += c.vel.y * dt;
    c.pos.z += c.vel.z * dt;
    if (segmentDistance(from, c.pos, d.pos) > SPECS[d.type].radius) return true;
    if (d.type !== 'decoy') s.hits++;
    hurt(s, d, k.damage, ev);
    return false;
  });
}

/** Advances the game by dt seconds (call with small fixed steps) and returns what happened. */
export function step(s: State, input: Input, dt: number): GameEvent[] {
  const ev: GameEvent[] = [];
  if (s.over) return ev;
  s.time += dt;
  const aa = s.setup.role === 'aa';
  const rate = (aa ? s.gun.turnRate : s.kit.turnRate) * dt;
  s.yaw = turn(s.yaw, input.yaw, rate);
  const pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, input.pitch));
  s.pitch += Math.max(-rate, Math.min(rate, pitch - s.pitch));

  if (s.comboLeft > 0 && (s.comboLeft -= dt) <= 0) s.combo = 0;
  if (aa) fireGun(s, input, dt, ev);
  else useKit(s, input, dt, ev);

  for (const d of s.drones) {
    if (d.hp <= 0) continue; // jammed this step
    if (d.delay > 0) {
      d.delay -= dt;
      continue;
    }
    if (fly(d, dt)) {
      d.hp = 0;
      s.passed++;
      // on duty every drone counts the same, as it does on the map: the site is lost only if all get through
      const n = s.setup.duty?.drones,
        damage = n ? Math.round(100 / n) : Math.round(SPECS[d.type].damage * (s.setup.relaxed ? GENTLE.damage : 1));
      if (!s.setup.drill) s.hp = n ? Math.round(100 * (1 - s.passed / n)) : Math.max(0, s.hp - damage);
      s.combo = 0;
      ev.push({ type: 'leak', drone: d.type, damage, pos: { ...d.pos } });
    }
  }
  releaseDrones(s, dt, ev);
  moveShells(s, dt, ev);
  moveNets(s, dt, ev);
  moveChasers(s, dt, ev);
  s.drones = s.drones.filter((d) => d.hp > 0);

  // decoys that have flown past leave; a scout that survives long enough reports back and leaves
  s.drones = s.drones.filter((d) => {
    if (d.delay > 0) return true;
    const far = Math.hypot(d.pos.x, d.pos.z) > 460 && d.age > 8;
    if (d.type === 'scout' && d.age > 34) {
      s.spotted++;
      s.passed++;
      return false;
    }
    return !(d.type === 'decoy' && far);
  });

  if (s.setup.drill) return ev;
  if (s.hp <= 0) return finish(s, false, ev);
  if (!s.drones.length) {
    if (s.setup.mode !== 'survival' && s.wave >= (s.setup.duty ? 1 : WAVES.length)) return finish(s, true, ev);
    s.breakLeft -= dt;
    if (s.breakLeft <= 0) {
      const reinforced = s.spotted > 0;
      s.wave++;
      s.breakLeft = WAVE_BREAK;
      if (!aa && s.wave > 1) s.interceptors += s.kit.interceptor.perWave;
      if (s.setup.mode === 'survival' && s.wave > 1) resupply(s);
      spawnWave(s);
      ev.push({ type: 'wave', wave: s.wave, reinforced });
    }
  }
  return ev;
}

function finish(s: State, won: boolean, ev: GameEvent[]): GameEvent[] {
  s.over = { won };
  ev.push({ type: 'over', won });
  return ev;
}

export const accuracy = (s: State): number => (s.shots ? Math.min(1, s.hits / s.shots) : 0);

/** Kill points plus end bonuses: accuracy, site health and clearing all five waves; all times the conditions. */
export function finalScore(s: State): number {
  const bonus = Math.round(accuracy(s) * 2000) + (s.over?.won ? 1000 + s.hp * 10 : 0);
  return Math.round((s.points + bonus) * conditionBonus(s.setup));
}

// ---------- the daily challenge ----------
export const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** The same kit, place, conditions and waves for everyone, worked out from the date (UTC, YYYY-MM-DD). */
export function daily(day: string): { seed: number; setup: Setup } {
  let h = 0x811c9dc5; // FNV-1a
  for (const c of `abhedya ${day}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  const seed = h >>> 1;
  const dice = { rng: seed };
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand(dice) * list.length)];
  return {
    seed,
    setup: {
      mode: 'daily',
      role: pick(['aa', 'cuav'] as const),
      site: pick(SITE_IDS),
      time: pick(TIMES),
      weather: pick(WEATHERS),
    },
  };
}
