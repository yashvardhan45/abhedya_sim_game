// Fighter mode rules, with no graphics: flight, radar and seekers, missiles, the gun, and the enemies' own flying.
// Real ideas (lift turns the aircraft, hard turns cost speed, flares fool heat seekers) with made-up numbers.
// Metres and seconds; x right (east), y up, z ahead (north). The city being defended is at x = z = 0.
import { surface, type Land } from '../world3d/terrain';

export interface Vec {
  x: number;
  y: number;
  z: number;
}
export type BogeyType = 'jet' | 'cruise' | 'drone' | 'decoy';
export const BOGEYS: readonly BogeyType[] = ['jet', 'cruise', 'drone', 'decoy'];
export type Weapon = 'radar' | 'heat' | 'gun';
export const WEAPONS: readonly Weapon[] = ['radar', 'heat', 'gun'];

export interface Setup {
  bogeys: readonly BogeyType[];
  land: Land;
  raid: number;
  /** missiles on the rails, shared between radar and heat seekers */
  missiles: number;
  /** gentler enemies */
  relaxed?: boolean;
  /** a lesson: nobody gets hurt, nobody gets through, and it goes on until the lesson ends it */
  drill?: boolean;
  /** monsoon: heat seekers see less far */
  rain?: boolean;
  /** the raid is jamming: radar missiles take longer to lock on */
  jammed?: boolean;
}

interface Spec {
  name: string;
  hp: number;
  speed: number;
  /** how near a shell must pass */
  radius: number;
  /** where it starts, in metres from the city */
  from: number;
}
export const SPECS: Record<BogeyType, Spec> = {
  jet: { name: 'JET', hp: 5, speed: 255, radius: 10, from: 27000 },
  cruise: { name: 'CRUISE', hp: 2, speed: 225, radius: 8, from: 21000 },
  drone: { name: 'DRONE', hp: 1, speed: 72, radius: 7, from: 11500 },
  decoy: { name: 'DECOY', hp: 1, speed: 215, radius: 7, from: 20000 },
};

const G = 9.81;
export const JET = {
  corner: 250, // below this speed the wings cannot give the full turn
  maxG: 9,
  minG: -3,
  roll: 3.4, // radians per second
  dry: 10, // engine thrust, m/s²
  burner: 19,
  drag: 1.1e-4,
  turnDrag: 15500,
  flares: 20,
  rounds: 420,
  /** the ground-collision system aims to clear the ground by this much */
  floor: 90,
};
export const ARMS = {
  radar: { cone: 0.6, range: 17000, lock: 1, speed: 950, turn: 30, life: 24 },
  heat: { cone: 0.38, range: 6000, lock: 0.55, speed: 780, turn: 42, life: 12 },
  gun: { speed: 1050, interval: 1 / 20, spread: 0.0022, life: 1.8, range: 1700 },
  fuse: 16,
  damage: 5,
};
/** What the seeker of a missile can do in this weather. */
export function seeker(setup: Pick<Setup, 'rain' | 'jammed'>, kind: 'radar' | 'heat') {
  const { cone, range, lock } = ARMS[kind];
  return {
    cone,
    range: kind === 'heat' && setup.rain ? range * 0.6 : range,
    lock: kind === 'radar' && setup.jammed ? lock * 2.2 : lock,
  };
}
/** Enemy missiles turn less, so a hard break at the right moment beats them even without flares. */
const RED = { cone: 0.45, range: 8500, lock: 2.2, speed: 720, turn: 24, life: 13, hurt: 48 };
const REACHED = 1500;

export interface Bogey {
  id: number;
  type: BogeyType;
  pos: Vec;
  /** the way it flies */
  dir: Vec;
  speed: number;
  hp: number;
  /** lean, for the picture */
  bank: number;
  /** jets: fly on to the city, fight the player, or shake off a missile */
  mind: 'in' | 'fight' | 'break';
  mindLeft: number;
  side: number;
  fights: number;
  lock: number;
  arms: number;
  flares: number;
  phase: number;
  /** cross-track offset of its course */
  off: number;
}
export interface Missile {
  id: number;
  mine: boolean;
  kind: 'radar' | 'heat';
  pos: Vec;
  dir: Vec;
  speed: number;
  age: number;
  /** bogey id, 0 for the player, null when it lost its target */
  target: number | null;
  /** where a fooled missile goes */
  lure: Vec | null;
  /** flares it has already looked at */
  judged: number;
  near: number;
}
export interface Round {
  pos: Vec;
  vel: Vec;
  age: number;
}
export type GameEvent =
  | { type: 'shot' }
  | { type: 'launch'; mine: boolean; kind: 'radar' | 'heat' }
  | { type: 'hit'; pos: Vec }
  | { type: 'kill'; id: number; bogey: BogeyType; pos: Vec; vel: Vec }
  | { type: 'miss'; mine: boolean; pos: Vec }
  | { type: 'incoming' }
  | { type: 'hurt'; by: 'missile' | 'gun' }
  | { type: 'passed'; id: number; bogey: BogeyType }
  | { type: 'flare'; pos: Vec; vel: Vec }
  | { type: 'locked' }
  | { type: 'empty' }
  | { type: 'busy' }
  | { type: 'over'; won: boolean; lost: boolean };

export interface Input {
  /** -1 to 1: back on the stick (nose up) is positive */
  pitch: number;
  roll: number;
  /** 0 to 1; above BURNER the afterburner lights */
  throttle: number;
  gun?: boolean;
  /** these act once per press */
  launch?: boolean;
  flare?: boolean;
  next?: boolean;
  weapon?: Weapon;
  /** the computer keeps the turn level and the wings level; off, the stick rolls and pulls like the real thing */
  assist?: boolean;
  /** with flying help, instead of the stick: the direction to fly in */
  aim?: Vec;
}
export const BURNER = 0.92;

export interface State {
  setup: Setup;
  seed: number;
  rng: number;
  time: number;
  pos: Vec;
  /** where it is going, and which way is up in the cockpit */
  dir: Vec;
  up: Vec;
  speed: number;
  g: number;
  throttle: number;
  hp: number;
  /** how fast it rolls, in radians a second, and the climb that flying help keeps when nobody pulls */
  rolling: number;
  hold: number;
  /** the ground-collision system has the stick */
  saved: boolean;
  /** flying help breaks across an enemy missile: to which side, for how long, and flares still to drop */
  dodge: { side: number; left: number; drops: number } | null;
  weapon: Weapon;
  arms: { radar: number; heat: number };
  rounds: number;
  flares: number;
  cooldown: number;
  flareWait: number;
  lock: { id: number; held: number } | null;
  bogeys: Bogey[];
  missiles: Missile[];
  shells: Round[];
  nextId: number;
  down: number[];
  passed: number[];
  shots: number;
  over: null | { won: boolean; lost: boolean };
}

// ---------- vectors ----------
export const add = (a: Vec, b: Vec, k = 1): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a: Vec): number => Math.hypot(a.x, a.y, a.z);
export const unit = (a: Vec): Vec => scale(a, 1 / (len(a) || 1));
const angle = (a: Vec, b: Vec) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const UP: Vec = { x: 0, y: 1, z: 0 };
/** Turns a direction towards another by at most `max` radians. */
function towards(a: Vec, b: Vec, max: number): Vec {
  const t = angle(a, b);
  if (t <= max || t < 1e-6) return b;
  if (t > 3.1) return towards(a, unit(cross(a, Math.abs(a.y) < 0.9 ? UP : { x: 1, y: 0, z: 0 })), max);
  const k = Math.sin(max) / Math.sin(t),
    j = Math.sin(t - max) / Math.sin(t);
  return unit(add(scale(a, j), b, k));
}
function rand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (s: State, a: number, b: number) => a + rand(s) * (b - a);

export const right = (s: Pick<State, 'dir' | 'up'>): Vec => cross(s.up, s.dir);
/** The angle between the nose and the way it flies: more lift and less speed need more of it. */
export const alpha = (s: Pick<State, 'g' | 'speed'>): number => clamp(0.021 * s.g * (250 / s.speed) ** 2, -0.12, 0.38);
/** Where the nose points: the gun and the seekers look along it. */
export function nose(s: Pick<State, 'dir' | 'up' | 'g' | 'speed'>): Vec {
  const a = alpha(s);
  return unit(add(scale(s.dir, Math.cos(a)), s.up, Math.sin(a)));
}
export const bankOf = (s: Pick<State, 'dir' | 'up'>): number => Math.atan2(-right(s).y, s.up.y);
/** Height over the ground or the sea right below. */
export const height = (s: Pick<State, 'pos' | 'setup'>): number => s.pos.y - surface(s.setup.land, s.pos.x, s.pos.z);

export function newSortie(seed: number, setup: Setup): State {
  const heat = Math.min(setup.missiles, Math.floor(setup.missiles / 2)),
    s: State = {
      setup: { ...setup },
      seed,
      rng: seed >>> 0,
      time: 0,
      pos: { x: 0, y: 0, z: 2500 },
      dir: { x: 0, y: 0, z: 1 },
      up: { ...UP },
      speed: 265,
      g: 1,
      throttle: 0.8,
      hp: 100,
      rolling: 0,
      hold: 0,
      saved: false,
      dodge: null,
      weapon: setup.missiles > heat ? 'radar' : heat ? 'heat' : 'gun',
      arms: { radar: setup.missiles - heat, heat },
      rounds: JET.rounds,
      flares: JET.flares,
      cooldown: 0,
      flareWait: 0,
      lock: null,
      bogeys: [],
      missiles: [],
      shells: [],
      nextId: 1,
      down: [],
      passed: [],
      shots: 0,
      over: null,
    };
  s.pos.y = surface(setup.land, 0, 2500) + 2300;
  // never start behind a mountain
  for (let z = 2500; z < 12000; z += 250) s.pos.y = Math.max(s.pos.y, surface(setup.land, 0, z) + 700);
  const count: Partial<Record<BogeyType, number>> = {};
  for (const type of setup.bogeys) {
    const n = (count[type] = (count[type] ?? 0) + 1),
      spec = SPECS[type],
      off = (n % 2 ? 1 : -1) * Math.floor(n / 2) * (type === 'jet' ? 1400 : 700) + between(s, -900, 900),
      z = spec.from + (n - 1) * (type === 'drone' ? 450 : 900) + between(s, 0, 900);
    spawn(s, type, { x: off, y: surface(setup.land, off, z) + level(type, n), z });
  }
  return s;
}
/** Puts an enemy in the air, on its way to the city. */
export function spawn(s: State, type: BogeyType, pos: Vec): Bogey {
  const b: Bogey = {
    id: s.nextId++,
    type,
    pos,
    dir: { x: 0, y: 0, z: -1 },
    speed: SPECS[type].speed,
    hp: SPECS[type].hp,
    bank: 0,
    mind: 'in',
    mindLeft: 0,
    side: rand(s) < 0.5 ? 1 : -1,
    fights: 0,
    lock: 0,
    arms: 2,
    flares: 4,
    phase: rand(s) * 6.28,
    off: pos.x,
  };
  s.bogeys.push(b);
  return b;
}
const level = (type: BogeyType, n: number) =>
  type === 'jet' ? 2600 + n * 250 : type === 'drone' ? 620 + (n % 3) * 90 : 170;

// ---------- flying ----------
/** Whether the ground comes too near on this course, unless the pilot pulls up now. `ease` asks for more room than that. */
export function danger(s: State, ease = 1): boolean {
  const h = height(s),
    sink = -s.dir.y * s.speed;
  // height lost while rolling upright and pulling out at 6 g
  const lost = sink > 0 ? sink * 0.75 + (s.speed ** 2 / (6 * G)) * (1 - Math.sqrt(Math.max(0, 1 - s.dir.y ** 2))) : 0;
  if (h < (lost + JET.floor) * ease) return true;
  for (const t of [1.5, 3, 4.5]) {
    const p = add(s.pos, s.dir, s.speed * t);
    if (p.y < surface(s.setup.land, p.x, p.z) + JET.floor * 0.6 * ease) return true;
  }
  return false;
}
/** The lowest path, as an angle, that still clears the ground ahead: flying help levels out above it all by itself. */
function lowest(s: State): number {
  const flat = Math.hypot(s.dir.x, s.dir.z) || 1;
  let low = -HELP.dive;
  for (const t of [1, 2, 4, 6, 9]) {
    const d = s.speed * t,
      ground = surface(s.setup.land, s.pos.x + (s.dir.x / flat) * d, s.pos.z + (s.dir.z / flat) * d),
      a = Math.atan2(ground + JET.floor * 1.6 - s.pos.y, d);
    if (t <= 4 || a > 0) low = Math.max(low, a); // hills far ahead matter only when they have to be climbed
  }
  return Math.min(low, 0.9);
}
/** Flying help: how far it leans, climbs and dives. Never past the vertical, where up and down would change places. */
const HELP = { lean: 1.43, climb: 1.05, dive: 1.1, roll: 2.1 };
/** Which way a direction goes over the ground: 0 is north, clockwise. */
export const bearing = (v: Vec) => Math.atan2(v.x, v.z);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function fly(s: State, input: Input, dt: number): void {
  s.throttle += clamp(clamp(input.throttle, 0, 1) - s.throttle, -0.9 * dt, 0.9 * dt);
  const roll = clamp(input.roll, -1, 1),
    pitch = clamp(input.pitch, -1, 1);
  // the ground-collision system takes over at the last moment, and keeps the stick until there is room to spare
  s.saved = danger(s, s.saved ? 1.7 : 1);
  const assist = s.saved || input.assist !== false,
    bank = bankOf(s),
    path = Math.asin(clamp(s.dir.y, -1, 1));
  let rate: number,
    want: number,
    slide = 0;
  if (assist) {
    // the stick, or the place to fly to, asks for a turn; the lean that needs, and the pull that keeps it level, come
    // by themselves. `pullFor` is the load that bends the path up by so many radians a second at this lean.
    const cosBank = Math.max(0.13, Math.cos(bank)),
      pullFor = (w: number) => (Math.cos(path) + (s.speed * w) / G) / cosBank,
      low = lowest(s),
      top = Math.max(low, HELP.climb * clamp((s.speed - 95) / 90, 0.1, 1));
    let lean: number;
    if (s.saved) {
      lean = 0;
      want = pullFor(path < Math.max(0.3, low + 0.15) ? 0.3 : 0);
      s.hold = Math.max(0, path);
    } else if (s.dodge) {
      lean = s.dodge.side * HELP.lean;
      want = pullFor(0) + 1.5;
      s.hold = path;
    } else if (input.aim) {
      const off = wrap(bearing(input.aim) - bearing(s.dir)),
        rise = Math.asin(clamp(input.aim.y, -1, 1)) - path - alpha({ g: Math.cos(path), speed: s.speed });
      // it rolls out before it gets there, because the turn goes on for a moment
      const turning = (s.g * Math.sin(bank) * G) / s.speed / Math.max(0.4, Math.cos(path)),
        turn = (off - turning * 0.4) * 1.5;
      lean = clamp(Math.atan((s.speed * turn) / G), -HELP.lean, HELP.lean);
      want = pullFor(clamp(rise * 2.4, -0.13, 0.3));
      slide = clamp(off * s.speed * 1.2, -12, 12);
      s.hold = path;
    } else {
      lean = roll * HELP.lean;
      slide = roll * 7 * (1 - Math.abs(roll) * 0.6);
      if (Math.abs(pitch) > 0.04) {
        want = pullFor(0) + pitch * (pitch > 0 ? 5.5 : 3);
        s.hold = path;
      } else {
        // hands off: it keeps its path, and comes back to level little by little
        s.hold *= Math.exp(-dt * 0.3);
        want = pullFor(clamp((s.hold - path) * 1.5, -0.12, 0.12));
      }
    }
    if (!s.saved) {
      want = Math.min(want, pullFor((top - path) * 2.5));
      want = Math.max(want, pullFor(clamp((low - path) * 2.5, -9, 0.3)));
      lean *= 1 - clamp((low - path - 0.03) * 6, 0, 0.8); // less lean where the lift is needed to climb
    }
    // to go down in a steep turn it lets the nose fall; pushing would turn it the other way
    want = Math.max(want, Math.min(pullFor(0), 5.5 * Math.sin(bank) ** 2 + JET.minG * Math.cos(bank) ** 2));
    if (Math.abs(bank) > 1.6) want = 1; // upright first, or the pull goes the wrong way
    rate = clamp(wrap(lean - bank) * 3.6, -HELP.roll, HELP.roll);
  } else {
    rate = roll * JET.roll;
    want = 1 + (pitch > 0 ? pitch * 8 : pitch * 4);
    s.hold = path;
  }
  s.rolling += (rate - s.rolling) * Math.min(1, dt * 9); // an aircraft has weight: it does not start or stop at once
  // thin air and low speed leave less lift
  const lift = 3.4 * (s.speed / 153) ** 2 * clamp(1.15 - s.pos.y / 22000, 0.3, 1.1);
  want = clamp(want, Math.max(JET.minG, -lift), Math.min(JET.maxG, lift));
  s.g += (want - s.g) * Math.min(1, dt * 5);

  const push = s.throttle > BURNER ? JET.burner : s.throttle * JET.dry * 1.08,
    slow = JET.drag * s.speed ** 2 * (s.throttle < 0.05 ? 2.4 : 1) + (JET.turnDrag * s.g ** 2) / s.speed ** 2 / 4.2;
  let v = scale(s.dir, Math.max(60, s.speed + (push - slow) * dt));
  v = add(v, s.up, s.g * G * dt);
  v.y -= G * dt;
  // small sideways corrections, so that a gun sight can be laid without rolling the whole aircraft
  v = add(v, unit({ x: s.dir.z, y: 0, z: -s.dir.x }), slide * dt);
  s.speed = len(v);
  s.dir = unit(v);
  let up = unit(add(s.up, s.dir, -dot(s.up, s.dir)));
  const r = cross(up, s.dir),
    a = s.rolling * dt;
  up = unit(add(scale(up, Math.cos(a)), r, Math.sin(a)));
  s.up = up;
  s.pos = add(s.pos, s.dir, s.speed * dt);
}

// ---------- the enemy ----------
function steer(b: Bogey, want: Vec, g: number, dt: number): void {
  const before = b.dir;
  b.dir = towards(b.dir, unit(want), ((g * G) / b.speed) * dt);
  const turn = cross(before, b.dir).y / Math.max(dt, 1e-6), // positive to the right
    lean = clamp((turn * b.speed) / G / 2.2, -1.35, 1.35);
  b.bank += (lean - b.bank) * Math.min(1, dt * 4);
  b.pos = add(b.pos, b.dir, b.speed * dt);
}

function flyBogey(s: State, b: Bogey, dt: number, ev: GameEvent[]): void {
  const land = s.setup.land,
    spec = SPECS[b.type];
  // the course: straight for the city, weaving a little, the offset closing on the way in
  const aim: Vec = { x: b.off * clamp(b.pos.z / spec.from, 0, 1), y: b.pos.y, z: b.pos.z - 1200 };
  if (b.type !== 'jet') {
    b.phase += dt;
    const swing = b.type === 'drone' ? 60 : 180,
      ahead = Math.max(
        surface(land, b.pos.x, b.pos.z),
        surface(land, b.pos.x + b.dir.x * 700, b.pos.z + b.dir.z * 700),
      );
    aim.x += Math.sin(b.phase * (b.type === 'drone' ? 0.5 : 0.35)) * swing;
    if (b.pos.z < 1300) aim.z = -4000;
    aim.y = b.pos.y + clamp(ahead + level(b.type, b.id) - b.pos.y, -260, 700);
    return steer(b, sub(aim, b.pos), b.type === 'drone' ? 2 : 4, dt);
  }

  const gap = sub(s.pos, b.pos),
    far = len(gap),
    los = scale(gap, 1 / far),
    chased = s.missiles.find((m) => m.mine && m.target === b.id && len(sub(m.pos, b.pos)) < 4200);
  b.mindLeft -= dt;
  if (chased && b.mind !== 'break') {
    b.mind = 'break';
    b.mindLeft = 5;
    b.side = rand(s) < 0.5 ? 1 : -1;
  } else if (b.mind === 'break' && !chased && b.mindLeft < 2) {
    b.mind = 'fight';
    b.mindLeft = 18;
  } else if (b.mind === 'in' && far < 12500 && b.arms > 0 && b.fights < (s.setup.relaxed ? 1 : 2)) {
    b.mind = 'fight';
    b.mindLeft = s.setup.relaxed ? 14 : 26;
    b.fights++;
  } else if (b.mind === 'fight' && (b.mindLeft <= 0 || b.arms <= 0 || far > 15000)) b.mind = 'in';

  const skill = s.setup.relaxed ? 0.62 : Math.min(1, 0.72 + s.setup.raid * 0.05);
  let want: Vec,
    pull = 5.5 * skill;
  if (b.mind === 'break' && chased) {
    // across the missile's path and down, with flares: just what the player has to do
    const across = unit(cross(chased.dir, UP));
    want = add(add(scale(across, b.side), { x: 0, y: -0.25, z: 0 }), b.dir, 0.3);
    pull = 7.5 * skill;
    if (b.flares > 0 && len(sub(chased.pos, b.pos)) < 1900 && rand(s) < dt * 1.5) {
      b.flares--;
      ev.push({ type: 'flare', pos: b.pos, vel: scale(b.dir, b.speed * 0.6) });
      fool(s, b.id, b.pos, b.dir, 0.24);
    }
  } else if (b.mind === 'fight') want = sub(add(s.pos, s.dir, s.speed * clamp(far / 1400, 0, 3)), b.pos);
  else {
    // a fight can leave it beside or behind the city: then it turns straight for it, but not from so near that it
    // would only circle round it
    if (b.pos.z < 1300 || Math.abs(b.pos.x) > b.pos.z) {
      const home = unit({ x: -b.pos.x, y: 0, z: -b.pos.z }),
        tight = Math.hypot(b.pos.x, b.pos.z) < 5000 && dot(home, b.dir) < 0.6;
      aim.x = b.pos.x + (tight ? b.dir.x : home.x) * 1200;
      aim.z = b.pos.z + (tight ? b.dir.z : home.z) * 1200;
    }
    aim.y = b.pos.y + clamp(surface(land, b.pos.x, b.pos.z) + 1500 - b.pos.y, -500, 500);
    want = sub(aim, b.pos);
  }
  want = unit(want);
  // they do not fly into hills, or into the player
  const low = Math.max(
    surface(land, b.pos.x, b.pos.z),
    surface(land, b.pos.x + b.dir.x * 1400, b.pos.z + b.dir.z * 1400),
  );
  if (b.pos.y < low + 450) want = unit({ x: want.x, y: Math.max(want.y, 0.55), z: want.z });
  if (far < 420) want = unit(add(want, cross(los, UP), 2));
  steer(b, want, pull, dt);

  // their own missiles: nose on the player, in range, for a while
  const off = angle(b.dir, los);
  if (b.arms > 0 && far < RED.range && far > 900 && off < RED.cone) {
    b.lock += dt * (s.setup.relaxed ? 0.55 : 1);
    if (b.lock > RED.lock && !s.missiles.some((m) => !m.mine)) {
      b.lock = -3;
      b.arms--;
      shoot(s, b.pos, b.dir, b.speed, false, 'heat', 0);
      ev.push({ type: 'launch', mine: false, kind: 'heat' }, { type: 'incoming' });
    }
  } else b.lock = Math.min(b.lock, Math.max(0, b.lock - dt));
  if (far < 850 && off < 0.07 && rand(s) < dt * (s.setup.relaxed ? 0.7 : 1.6)) {
    s.hp -= 5;
    ev.push({ type: 'hurt', by: 'gun' });
  }
}

// ---------- weapons ----------
function shoot(
  s: State,
  pos: Vec,
  dir: Vec,
  speed: number,
  mine: boolean,
  kind: Missile['kind'],
  target: number,
): void {
  s.missiles.push({
    id: s.nextId++,
    mine,
    kind,
    pos: add(pos, { x: 0, y: -2.5, z: 0 }),
    dir,
    speed: speed + 30,
    age: 0,
    target,
    lure: null,
    judged: 0,
    near: Infinity,
  });
}
/** A flare goes out: each missile after this target may take the bait, more so when the target flies across it. */
function fool(s: State, target: number, pos: Vec, dir: Vec, chance: number): void {
  for (const m of s.missiles) {
    if (m.target !== target || len(sub(m.pos, pos)) > 3200) continue;
    const across = 1 - Math.abs(dot(m.dir, dir));
    if (rand(s) < chance * (0.55 + across) * (m.kind === 'radar' ? 0.6 : 1)) {
      m.target = null;
      m.lure = add(pos, { x: 0, y: -60, z: 0 });
    }
  }
}

/** What the seeker of the chosen weapon can see now, the one nearest to the nose first. */
export function inSight(s: State, weapon: Weapon = s.weapon): Bogey[] {
  const { cone, range } = weapon === 'gun' ? { cone: 0.6, range: 9000 } : seeker(s.setup, weapon),
    n = nose(s);
  return s.bogeys
    .map((b) => {
      const v = sub(b.pos, s.pos),
        d = len(v);
      return { b, d, a: angle(n, scale(v, 1 / d)) };
    })
    .filter((x) => x.d < range && x.a < cone)
    .sort((x, y) => x.a - y.a)
    .map((x) => x.b);
}
/** Ready to launch: held on the target long enough, and something left to launch. */
export const locked = (s: State): boolean =>
  !!s.lock && s.weapon !== 'gun' && s.arms[s.weapon] > 0 && s.lock.held >= seeker(s.setup, s.weapon).lock;
/** The player's own missile that is after this enemy, if there is one. */
export const chasing = (s: State, id: number): Missile | undefined =>
  s.missiles.filter((m) => m.mine && m.target === id).sort((a, b) => b.age - a.age)[0];
/** Where to put the nose so that shells meet the target. */
export function leadPoint(s: State, b: Bogey): Vec {
  const own = scale(s.dir, s.speed),
    v = sub(scale(b.dir, b.speed), own);
  let t = 0;
  for (let i = 0; i < 4; i++) t = len(sub(add(b.pos, v, t), s.pos)) / ARMS.gun.speed;
  return add(b.pos, v, t);
}

/** Where the nose has to point for the chosen weapon to hit the chosen target; null with nothing in sight. */
export function mark(s: State): Vec | null {
  const b = s.lock && s.bogeys.find((x) => x.id === s.lock!.id);
  if (!b) return null;
  const near = s.weapon === 'gun' && len(sub(b.pos, s.pos)) < 3200;
  return unit(sub(near ? leadPoint(s, b) : b.pos, s.pos));
}

function weapons(s: State, input: Input, dt: number, ev: GameEvent[]): void {
  if (input.weapon) s.weapon = input.weapon;
  const seen = inSight(s);
  let id = s.lock && seen.some((b) => b.id === s.lock!.id) ? s.lock.id : null;
  if (input.next && seen.length) {
    const i = seen.findIndex((b) => b.id === id);
    id = seen[(i + 1) % seen.length].id;
  }
  id ??= seen[0]?.id ?? null;
  if (id === null) s.lock = null;
  else if (s.lock?.id !== id) s.lock = { id, held: 0 };
  else {
    const was = locked(s);
    s.lock.held += dt;
    if (!was && locked(s)) ev.push({ type: 'locked' });
  }

  s.cooldown -= dt;
  s.flareWait -= dt;
  if (input.gun && s.cooldown <= 0) {
    if (s.rounds > 0) {
      s.cooldown = ARMS.gun.interval;
      s.rounds--;
      s.shots++;
      const n = nose(s),
        w = ARMS.gun.spread,
        d = unit(add(add(n, s.up, between(s, -w, w)), right(s), between(s, -w, w)));
      s.shells.push({ pos: add(s.pos, n, 6), vel: add(scale(s.dir, s.speed), d, ARMS.gun.speed), age: 0 });
      ev.push({ type: 'shot' });
    } else {
      s.cooldown = 0.5;
      ev.push({ type: 'empty' });
    }
  }
  if (input.launch) {
    if (s.weapon === 'gun') {
      // the trigger, not the launch button, fires the gun
    } else if (input.assist !== false && s.lock && chasing(s, s.lock.id)) ev.push({ type: 'busy' });
    else if (locked(s)) {
      s.arms[s.weapon]--;
      s.shots++;
      shoot(s, s.pos, nose(s), s.speed, true, s.weapon, s.lock!.id);
      ev.push({ type: 'launch', mine: true, kind: s.weapon });
      s.lock!.held = 0;
      // an empty rail hands over to the other seeker, then to the gun
      if (!s.arms[s.weapon]) s.weapon = s.arms.radar ? 'radar' : s.arms.heat ? 'heat' : 'gun';
    } else ev.push({ type: 'empty' });
  }
  const danger = threat(s);
  if (input.flare && danger && input.assist !== false)
    // one press does what a pilot would: across the missile's path, with flares on the way
    s.dodge = { side: s.dodge?.side ?? (danger.bearing > 0 ? 1 : -1), left: 3.2, drops: 3 };
  if (s.dodge && ((s.dodge.left -= dt) <= 0 || !danger)) s.dodge = null;
  const drop = s.dodge && s.dodge.drops > 0 && danger && danger.far < 2600;
  if ((drop || (input.flare && !s.dodge)) && s.flareWait <= 0 && s.flares > 0) {
    if (s.dodge) s.dodge.drops--;
    s.flares -= 2;
    s.flareWait = 0.45;
    ev.push({ type: 'flare', pos: s.pos, vel: scale(s.dir, s.speed * 0.6) });
    fool(s, 0, s.pos, s.dir, s.setup.relaxed || s.setup.drill ? 0.6 : 0.42);
  }
}

/** A lesson's missile, fired at the player from there. */
export function attack(s: State, from: Vec): void {
  shoot(s, from, unit(sub(s.pos, from)), 250, false, 'heat', 0);
}

/** How near a flight path from a to b passes to p. */
function passes(a: Vec, b: Vec, p: Vec): number {
  const d = sub(b, a),
    t = clamp(dot(sub(p, a), d) / Math.max(dot(d, d), 1e-9), 0, 1);
  return len(sub(p, add(a, d, t)));
}

function flyMissiles(s: State, dt: number, ev: GameEvent[]): void {
  s.missiles = s.missiles.filter((m) => {
    const spec = m.mine ? ARMS[m.kind] : RED;
    m.age += dt;
    m.speed += (m.age < 2.6 ? (spec.speed - m.speed) * 1.6 : -m.speed * 0.045) * dt;
    const b = m.target ? s.bogeys.find((x) => x.id === m.target) : null,
      goal =
        m.target === 0 ? { pos: s.pos, vel: scale(s.dir, s.speed) } : b && { pos: b.pos, vel: scale(b.dir, b.speed) };
    if (m.target && !b) m.target = null; // someone else got it
    if (goal) {
      const t = Math.min(6, len(sub(goal.pos, m.pos)) / m.speed);
      const want = unit(sub(add(goal.pos, goal.vel, t * 0.95), m.pos));
      if (m.age > 0.25) m.dir = towards(m.dir, want, ((spec.turn * G) / m.speed) * dt);
      // a seeker sees only so far to the side: turned past that, the target is lost for good
      if (m.age > 1 && angle(m.dir, unit(sub(goal.pos, m.pos))) > 1.15) m.target = null;
    } else if (m.lure) m.dir = towards(m.dir, unit(sub(m.lure, m.pos)), ((spec.turn * G) / m.speed) * dt);
    const from = m.pos;
    m.pos = add(m.pos, m.dir, m.speed * dt);
    if (goal && m.target !== null) {
      // measured against the target's own movement, or a fast one could slip between two steps
      const d = passes(add(from, goal.vel, dt), m.pos, goal.pos);
      if (d < ARMS.fuse) {
        if (b) strike(s, b, ARMS.damage, ev);
        else {
          s.hp -= s.setup.relaxed ? RED.hurt * 0.7 : RED.hurt;
          ev.push({ type: 'hurt', by: 'missile' });
        }
        return false;
      }
    }
    if (m.age < spec.life && (m.age < 3 || m.speed > 260) && m.pos.y > surface(s.setup.land, m.pos.x, m.pos.z))
      return true;
    ev.push({ type: 'miss', mine: m.mine, pos: m.pos });
    return false;
  });
}

function strike(s: State, b: Bogey, damage: number, ev: GameEvent[]): void {
  if (b.hp <= 0) return;
  b.hp -= damage;
  if (b.hp > 0) {
    ev.push({ type: 'hit', pos: b.pos });
    return;
  }
  s.down.push(b.id);
  ev.push({ type: 'kill', id: b.id, bogey: b.type, pos: b.pos, vel: scale(b.dir, b.speed) });
}

function flyShells(s: State, dt: number, ev: GameEvent[]): void {
  s.shells = s.shells.filter((r) => {
    const from = r.pos;
    r.age += dt;
    r.pos = add(r.pos, r.vel, dt);
    for (const b of s.bogeys) {
      if (b.hp <= 0) continue;
      if (passes(from, r.pos, b.pos) > SPECS[b.type].radius * (s.setup.relaxed || s.setup.drill ? 1.8 : 1.2)) continue;
      strike(s, b, 1, ev);
      return false;
    }
    return r.age < ARMS.gun.life;
  });
}

/** Moves the sortie on. The input's one-off presses count once, so clear them after each step. */
export function step(s: State, input: Input, dt: number): GameEvent[] {
  const ev: GameEvent[] = [];
  if (s.over) return ev;
  s.time += dt;
  fly(s, input, dt);
  for (const b of s.bogeys) flyBogey(s, b, dt, ev);
  weapons(s, input, dt, ev);
  flyMissiles(s, dt, ev);
  flyShells(s, dt, ev);
  s.bogeys = s.bogeys.filter((b) => {
    if (b.hp <= 0) return false;
    if (s.setup.drill) return true;
    if (Math.hypot(b.pos.x, b.pos.z) > REACHED) return true;
    s.passed.push(b.id);
    ev.push({ type: 'passed', id: b.id, bogey: b.type });
    return false;
  });
  if (s.setup.drill) {
    s.hp = 100;
    return ev;
  }
  if (height(s) < 4) s.hp = 0;
  if (s.hp <= 0) s.over = { won: false, lost: true };
  else if (!s.bogeys.length) s.over = { won: !s.passed.length, lost: false };
  if (s.over) ev.push({ type: 'over', ...s.over });
  return ev;
}
/** The nearest enemy missile that is after the player: which way it comes from (0 is ahead, clockwise) and how far. */
export function threat(s: State): { missile: Missile; bearing: number; far: number } | null {
  let best: { missile: Missile; bearing: number; far: number } | null = null;
  for (const m of s.missiles) {
    if (m.mine || m.target !== 0) continue;
    const v = sub(m.pos, s.pos),
      far = len(v);
    if (!best || far < best.far) best = { missile: m, far, bearing: Math.atan2(dot(v, right(s)), dot(v, s.dir)) };
  }
  return best;
}
