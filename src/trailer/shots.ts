// The eight shots of the trailer. Everything in them follows from the time alone: a slow phone leaves pictures out and
// still ends on the beat, and any moment can be looked at by itself.
import { CITIES } from './places';
import { OUTLINE } from './india';
import { BURNER, DOME_HITS, GUN_HITS, KILL, LIT, SALVO, THROUGH, shotAt, type ShotId } from './cues';
import type { Camera, Copy, Finish, House, Look, Stage } from './stage';
import { chain, direction, placed, point, type M4, type V3 } from '../world3d/matrix';
import { cannonShapes, droneShape, jetShape, missileShape } from '../world3d/models';
import { Shape } from '../world3d/shape';

type Rgb = readonly [number, number, number];

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (x: number) => ((k) => k * k * (3 - 2 * k))(clamp(x));
/** 0 before `a`, 1 after `b`. */
const span = (x: number, a: number, b: number) => clamp((x - a) / (b - a));
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a: V3, b: V3, k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const dim = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const unit = (a: V3): V3 => dim(a, 1 / (Math.hypot(...a) || 1));

/** The same numbers every time for the same seed. */
function dice(seed: number): () => number {
  let a = (seed * 2654435761) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A direction in space, every one as likely. */
function anyway(r: () => number): V3 {
  const y = r() * 2 - 1,
    a = r() * Math.PI * 2,
    k = Math.sqrt(1 - y * y);
  return [Math.cos(a) * k, y, Math.sin(a) * k];
}
const shaken = (t: number, k: number): V3 => [
  (Math.sin(t * 71) + Math.sin(t * 113 + 1)) * k * 0.5,
  (Math.sin(t * 83 + 2) + Math.sin(t * 131)) * k * 0.5,
  Math.sin(t * 97 + 4) * k * 0.4,
];
/** Yaw and pitch of something that flies this way. */
const heading = (d: V3) => ({ yaw: Math.atan2(d[0], d[2]), pitch: -Math.asin(clamp(d[1] / Math.hypot(...d), -1, 1)) });

// ---------- the ground ----------
const lattice = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function noise(x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    a = ease(x - i),
    b = ease(y - j);
  return lerp(lerp(lattice(i, j), lattice(i + 1, j), a), lerp(lattice(i, j + 1), lattice(i + 1, j + 1), a), b);
}
/** The middle of the valley that the swarm and the jet follow. */
const valley = (z: number) => 70 * Math.sin(z / 330) + 32 * Math.sin(z / 141 + 1);
function mountains(x: number, z: number): number {
  let ridge = 0,
    small = 0;
  for (let o = 0, f = 1 / 430, a = 0.55; o < 5; o++, f *= 2.05, a *= 0.5) {
    const n = noise(x * f + o * 17.3, z * f - o * 9.1);
    ridge += a * (1 - Math.abs(n * 2 - 1)) ** 1.6;
    small += a * n;
  }
  const wall = ease(span(Math.abs(x - valley(z)), 26, 300));
  return wall * (50 + ridge * 470) + (small - 0.5) * 26 - 6;
}

const BLOCK = 46; // metres from street to street, as the shader draws them
const POST: V3 = [0, 62, 0]; // the gunner's eye, on a roof
function houses(): House[] {
  const r = dice(5),
    list: House[] = [{ x: 0, z: 0, w: 4000, d: 4000, y0: -1, y1: 0, luck: -1 }];
  list.push({ x: 0, z: -4, w: 13, d: 15, y0: 0, y1: POST[1] - 2.4, luck: 0.3 });
  for (let i = -13; i < 13; i++)
    for (let j = -3; j < 21; j++) {
      const cx = (i + 0.5) * BLOCK,
        cz = (j + 0.5) * BLOCK,
        centre = Math.exp(-((cx - 40) ** 2 + (cz - 420) ** 2) / 190 ** 2),
        near = Math.hypot(cx, cz) < 150,
        n = centre > 0.35 ? 1 : 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const side = n === 1 ? 26 + r() * 6 : 13 + r() * 5,
          at = n === 1 ? [0, 0] : [(k % 2 ? 1 : -1) * 8.5, (k > 1 ? 1 : -1) * 8.5],
          tall = Math.min(12 + r() * r() * 46 + centre * (70 + r() * 150), near ? 42 : 400),
          h: House = {
            x: cx + at[0],
            z: cz + at[1],
            w: side,
            d: side * (0.8 + r() * 0.35),
            y0: 0,
            y1: tall,
            luck: r() * 0.98 + 0.01,
          };
        list.push(h);
        if (tall > 70)
          list.push({
            ...h,
            w: h.w * 0.62,
            d: h.d * 0.62,
            y0: tall,
            y1: tall * (1.14 + r() * 0.2),
            luck: r() * 0.98 + 0.01,
          });
      }
    }
  return list;
}

// ---------- the map of light ----------
const MAP = 1 / 30; // map units to those of the shot
const onMap = (x: number, y: number, up = 0): V3 => [(x - 290) * MAP, up, (352 - y) * MAP];
function mapOfLight() {
  const line: V3[] = [];
  for (let i = 0; i < OUTLINE.length; i += 2) line.push(onMap(OUTLINE[i], OUTLINE[i + 1]));
  const inside = (x: number, z: number) => {
    let odd = false;
    for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
      const [ax, , az] = line[i],
        [bx, , bz] = line[j];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd;
    }
    return odd;
  };
  const dots: { p: V3; far: number; turn: number; luck: number }[] = [],
    r = dice(2),
    step = 0.4;
  for (let z = -12, row = 0; z < 12; z += step * 0.866, row++)
    for (let x = -10 + (row % 2 ? step / 2 : 0); x < 11; x += step)
      if (inside(x, z)) dots.push({ p: [x, 0, z], far: Math.hypot(x + 1, z - 1), turn: Math.atan2(x, z), luck: r() });
  const cities = CITIES.map(({ x, y, size }) => ({ p: onMap(x, y), size }));
  // the raiders: from beyond the borders to a city each
  const q = dice(11),
    raiders = Array.from({ length: 30 }, (_, i) => {
      const a = lerp(-2.3, 1.9, q()),
        d = 15 + q() * 7,
        to = cities[i % cities.length].p;
      return { from: [Math.sin(a) * d, 0, Math.cos(a) * d + 1] as V3, to, at: 0.92 + q() * 0.5, high: 2 + q() * 3.4 };
    });
  return { line, dots, cities, raiders };
}

/** The nose cone that falls out of the sky, and what goes up against it. */
function warhead(): Shape {
  const s = new Shape();
  s.paint('#3a3230', { rough: 0.5, metal: 0.5, grime: 3 });
  s.loft(
    [
      { z: -3.4, w: 1.25, h: 1.25 },
      { z: -2.9, w: 1.3, h: 1.3 },
      { z: 1.2, w: 0.62, h: 0.62 },
      { z: 3.2, w: 0.2, h: 0.2 },
    ],
    28,
  );
  s.paint('#ff6a1e', { glow: 1.6 });
  s.loft(
    [
      { z: 2.3, w: 0.43, h: 0.43 },
      { z: 3.3, w: 0.21, h: 0.21 },
      { z: 3.6, w: 0.04, h: 0.04 },
    ],
    20,
  );
  s.paint('#8a2a10', { glow: 0.5, metal: 0.4 });
  s.tube(1.02, 0.86, -1.1, 0, 28, false);
  return s;
}

const RED: Rgb = [1, 0.09, 0.05],
  CYAN: Rgb = [0.02, 0.62, 1],
  GOLD: Rgb = [1, 0.72, 0.22],
  HOT: Rgb = [1, 0.55, 0.2],
  OURS: Rgb = [0.5, 0.58, 0.7]; // the jet's paint, in the light of dusk

const NIGHT: Look = {
  sun: [0.22, 0.3, 1],
  sunCol: [0.5, 0.66, 1],
  above: [0.035, 0.055, 0.1],
  under: [0.012, 0.014, 0.022],
  zenith: [0.004, 0.009, 0.024],
  horizon: [0.05, 0.085, 0.15],
  below: [0.02, 0.03, 0.05],
  fog: [0.035, 0.06, 0.105],
  haze: 0.0011,
  disc: 0.35,
  stars: 0.7,
  clouds: 0.75,
  snow: 210,
};
const TOWN: Look = {
  sun: [-0.4, 0.5, -0.6],
  sunCol: [0.13, 0.17, 0.26],
  above: [0.03, 0.035, 0.055],
  under: [0.09, 0.05, 0.022],
  zenith: [0.006, 0.01, 0.026],
  horizon: [0.19, 0.085, 0.045],
  below: [0.08, 0.04, 0.02],
  fog: [0.1, 0.052, 0.036],
  haze: 0.0017,
  stars: 0.4,
  clouds: 0.7,
};
const DUSK: Look = {
  sun: [-0.3, 0.1, 1],
  sunCol: [3.4, 1.4, 0.46],
  above: [0.07, 0.09, 0.17],
  under: [0.06, 0.035, 0.03],
  zenith: [0.014, 0.03, 0.095],
  horizon: [0.52, 0.17, 0.055],
  below: [0.12, 0.05, 0.045],
  fog: [0.23, 0.092, 0.06],
  haze: 0.00055,
  disc: 1,
  stars: 0.3,
  clouds: 0.62,
  snow: 380,
};
const SPACE: Look = {
  sun: [-0.62, -0.2, 0.75],
  sunCol: [3.4, 2.6, 1.9],
  above: [0.02, 0.03, 0.05],
  under: [0.05, 0.12, 0.3],
  zenith: [0, 0, 0],
  horizon: [0.1, 0.25, 0.6],
  below: [0, 0, 0],
  fog: [0, 0, 0],
  haze: 0,
  disc: 1,
  stars: 1,
  planet: true,
};
const DARK: Look = {
  sun: [0, 1, 0],
  sunCol: [0, 0, 0],
  above: [0, 0, 0],
  under: [0, 0, 0],
  zenith: [0.001, 0.003, 0.008],
  horizon: [0.004, 0.022, 0.045],
  below: [0.001, 0.005, 0.011],
  fog: [0, 0, 0],
  haze: 0,
  stars: 0.8,
};

/** `rich`: 1 for the full number of soft things, less for phones. */
export function createShots(stage: Stage, rich = 1) {
  const { air } = stage;
  const some = (n: number) => Math.max(1, Math.round(n * rich));
  const map = mapOfLight();
  const guns = cannonShapes();
  const M = {
    drone: stage.model(droneShape('loiterer')),
    carrier: stage.model(droneShape('carrier')),
    mount: stage.model(guns.mount),
    barrel: stage.model(guns.barrel),
    ours: stage.model(jetShape(false)),
    theirs: stage.model(jetShape(true)),
    missile: stage.model(missileShape()),
    warhead: stage.model(warhead()),
  };
  const hills = stage.land(3400, 168, -260, mountains),
    town = stage.city(houses());

  /** A blast, `age` seconds after it went off. */
  function boom(p: V3, age: number, size: number, seed: number, smoke = 1, ring = 0.5, bang = 1): void {
    if (age < 0 || age > 2) return;
    const r = dice(seed),
      flash = 1 - span(age, 0, 0.09);
    if (flash > 0) air.glow(p, size * (2 + age * 22), dim([4, 2.7, 1.6], flash * bang));
    air.glow(p, size * 2.6, dim([1.7, 0.62, 0.16], Math.exp(-age * 4)));
    stage.lamp(p, size * 2.6, dim([9, 4.6, 1.8], Math.exp(-age * 5)));
    if (ring && age < 0.3)
      air.ring(p, size * (0.8 + 9 * Math.sqrt(age)), dim([0.7, 0.5, 0.36], ring * (1 - age / 0.3) ** 2), 0.035);
    const out = 1 - Math.exp(-age * 7);
    for (let i = some(10); i--;) {
      const d = anyway(r),
        far = r(),
        luck = r(),
        a = age / (0.4 + 0.5 * r());
      if (a < 1)
        air.fire(
          add(add(p, d, size * 0.95 * out * far), [0, 1, 0], age * size * 0.3),
          size * (0.3 + 0.55 * out) * (0.7 + 0.5 * luck),
          a,
          luck,
        );
    }
    for (let i = some(8 * smoke); smoke && i--;) {
      const d = anyway(r),
        far = r(),
        luck = r(),
        a = clamp(age * 5) * (1 - age / 2) * 0.8;
      air.smoke(
        add(add(p, d, size * 1.15 * (1 - Math.exp(-age * 4)) * far), [0, 1, 0], age * size * 0.4),
        size * (0.45 + 0.75 * (1 - Math.exp(-age * 3))),
        [0.1, 0.09, 0.085],
        a,
        luck,
        Math.exp(-age * 3.6),
      );
    }
    const fly = (a: number, v: number) => (v * (1 - Math.exp(-a * 2.4))) / 2.4;
    for (let i = some(22); i--;) {
      const d = anyway(r),
        v = size * (4 + 13 * r()),
        life = 0.4 + r() * 0.8;
      if (age > life) continue;
      const at = (a: number): V3 => add(add(p, d, fly(a, v)), [0, -1, 0], a * a * size * 0.9);
      air.line(at(age), at(Math.max(0, age - 0.055)), size * 0.022, dim([5, 2.3, 0.7], 1 - age / life));
    }
  }

  // ---------- 1: the map lights up, and they come ----------
  function light(t: number, grown: number, sweep: number, warm: number): void {
    const n = map.line.length,
      half = Math.floor((n / 2) * ease(grown));
    const blue = mix(CYAN, [0.25, 0.75, 1], warm);
    const piece = (i: number, k: number) =>
      air.line(map.line[((i % n) + n) % n], map.line[(((i + 1) % n) + n) % n], 0.05, dim(blue, k), 0);
    for (let i = 0; i < half; i++) {
      const young = Math.max(0, 1 - (half - i) / 40),
        k = 0.85 + young * 3 * (grown < 1 ? 1 : 0);
      piece(i, k);
      piece(-i - 1, k);
    }
    if (grown < 1) for (const i of [half, n - half]) air.glow(map.line[i % n], 1.1, [1.2, 2.4, 3]);
    for (const d of map.dots) {
      const wave = grown * 17 - d.far;
      if (wave < 0) continue;
      const behind = (((sweep - d.turn) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
        k = 0.16 + 0.12 * d.luck + 1.5 * Math.exp(-wave * 1.3) + 0.85 * Math.exp(-behind * 2.2);
      air.glow([d.p[0], 0.12 * Math.exp(-wave * 0.8), d.p[2]], 0.17, dim(blue, k));
    }
    map.cities.forEach((c, i) => {
      const on = clamp((grown - 0.35 - i * 0.045) * 6);
      if (!on) return;
      air.glow(c.p, 0.95 * c.size, dim(GOLD, on * 1.1));
      air.line(add(c.p, [0, 0.02, 0]), add(c.p, [0, 1.9 * c.size * on, 0]), 0.05, dim(GOLD, 1.5 * on));
      const ring = (t * 0.9 + i * 0.37) % 1;
      air.ring(c.p, 0.2 + ring * 1.3, dim(GOLD, (1 - ring) * 0.55 * on), 0.08, 0.35);
    });
  }
  function onTheWay(s: number): void {
    for (const r of map.raiders) {
      const k = span(s, r.at, r.at + 1.25);
      if (!k) continue;
      const at = (x: number): V3 => {
        const p = mix(r.from, r.to, x);
        return [p[0], Math.sin(x * Math.PI) * r.high + 0.25, p[2]];
      };
      const e = k * k * 0.35 + k * 0.65;
      for (let j = 0; j < 12; j++) {
        const a = Math.max(0, e - j * 0.028),
          b = Math.max(0, e - (j + 1) * 0.028);
        if (a > b) air.line(at(a), at(b), 0.065, dim(RED, 2.4 * (1 - j / 12)), 0);
      }
      air.glow(at(e), 0.75, dim(RED, 2.6));
      const born = span(s, r.at, r.at + 0.4);
      if (born < 1) air.ring(at(0), born * 1.6, dim(RED, 1 - born), 0.1, 0.45);
    }
  }
  function drawMap(s: number): Finish {
    const k = ease(s / 2),
      a = lerp(-0.5, 0.34, k);
    stage.begin(
      DARK,
      {
        eye: add(
          [Math.sin(a) * -14 - 0.6, lerp(16, 5, ease(s / 1.8)), Math.cos(a) * lerp(-12.5, -15.6, k) - 1],
          shaken(s, 0.05 * span(s, 0.9, 2)),
        ),
        at: [lerp(-0.6, -0.4, k), 0, lerp(-1.6, 0.4, k)],
        fov: lerp(58, 50, k),
        roll: lerp(0.12, -0.05, k),
      },
      s,
    );
    light(s, span(s, 0.05, 1.05), s * 3.4 - 1, 0);
    // the radar beam
    const beam = s * 3.4 - 1;
    air.line(
      [0, 0.05, 0],
      [Math.sin(beam) * 12, 0.05, Math.cos(beam) * 12],
      0.09,
      dim(CYAN, 1.3 * span(s, 0.2, 0.5)),
      1,
    );
    onTheWay(s);
    stage.sky();
    return { black: 1 - span(s, 0, 0.35), split: 0.002 * span(s, 1, 2), rush: 0.1 * span(s, 1.75, 2) };
  }

  // ---------- 2: the swarm ----------
  const swarm = (() => {
    const r = dice(8);
    return Array.from({ length: 84 }, (_, i) => {
      const a = r() * Math.PI * 2,
        d = 10 + Math.sqrt(r()) * 62;
      return {
        x: Math.cos(a) * d * 1.25,
        y: 30 + Math.sin(a) * d * 0.42,
        z: 84 + i * 5.4 + r() * 12,
        luck: r(),
        size: 3.1 + r() * 0.9,
      };
    });
  })();
  function drawSwarm(s: number): Finish {
    const strike =
        Math.exp(-Math.max(0, s - 0.62) * 11) * +(s > 0.62) + 0.55 * Math.exp(-Math.max(0, s - 0.78) * 9) * +(s > 0.78),
      z = 40 - s * 14,
      eye = add([valley(60) * 0.9, 22 + s * 3, z], shaken(s, 0.05 + 0.5 * span(s, 0.7, 1.5) ** 2));
    const look: Look = {
      ...NIGHT,
      strike: strike * 2.4,
      above: add(NIGHT.above, [0.2, 0.26, 0.4], strike),
      fog: add(NIGHT.fog, [0.05, 0.07, 0.12], strike),
    };
    stage.begin(
      look,
      {
        eye,
        at: [eye[0] + 2, eye[1] + lerp(7, 16, ease(s / 1.5)), z + 100],
        fov: lerp(46, 58, ease(s / 1.5)),
        roll: -0.05 + s * 0.05,
      },
      s,
    );
    const list: Copy[] = [];
    for (const d of swarm) {
      const dz = d.z - s * 150,
        w = s * 5 + d.luck * 9,
        p: V3 = [eye[0] + d.x + Math.sin(w) * 1.6, eye[1] - 12 + d.y + Math.cos(w * 1.3) * 1.2, 40 + dz];
      if (p[2] < z - 25) continue;
      const m = placed(...p, 0.06, Math.PI, Math.sin(w) * 0.22, d.size);
      list.push({ at: m, luck: d.luck });
      const pulse = 0.75 + 0.25 * Math.sin(s * 30 + d.luck * 40);
      air.glow(point(m, [0, -0.1, 2.25]), 0.85 * d.size, dim(RED, 4 * pulse));
      air.glow(point(m, [0, 0, -2]), d.size * 0.5, dim(HOT, 0.8));
    }
    const mother = placed(eye[0] - 14, eye[1] + 62, 470 - s * 70, 0.05, Math.PI + 0.1, 0.06, 6.4);
    for (const k of [-1, 1]) air.glow(point(mother, [k * 8.45, 0.95, 0.4]), 9, dim(RED, 3));
    for (let i = 0; i < 3; i++) air.glow(point(mother, [0, -0.6, 4 - i * 2.4]), 5, dim(RED, 1.6));
    const r = dice(21);
    for (let i = some(20); i--;) {
      const luck = r(),
        pz = 40 + r() * 330 - s * 60,
        px = eye[0] + (r() - 0.5) * 190,
        py = 2 + r() * 16;
      if (pz > z + 8) air.smoke([px, py, pz], 26 + luck * 22, [0.5, 0.55, 0.65], 0.2 * span(pz - z, 8, 50), luck);
    }
    stage.models(M.drone, list);
    stage.models(M.carrier, [{ at: mother }]);
    stage.ground(hills);
    stage.sky();
    return {
      rush: 0.12 * span(s, 0.9, 1.5) ** 2,
      split: 0.0015,
      tone: [0.8, 0.95, 1.2],
      expose: 1.35,
    };
  }

  // ---------- 3: at the gun ----------
  const aimed = (s: number): M4 =>
    placed(...POST, -0.27 - 0.07 * Math.sin(s * 4.6 + 0.4), 0.17 * Math.sin(s * 5.2 - 1.1) + 0.03, 0);
  const SHOT = 0.042; // seconds from round to round
  const prey = (() => {
    const r = dice(4);
    return Array.from({ length: 26 }, (_, i) => {
      const hit = GUN_HITS[i] as number | undefined,
        far = 120 + r() * 60,
        at: V3 =
          hit === undefined
            ? [(r() - 0.5) * 250, POST[1] + 30 + r() * 100, 130 + r() * 190]
            : point(aimed(hit), [0, 0, far]);
      return { hit: hit ?? 9, at, way: [(r() - 0.5) * 46, -4 - r() * 14, -60 - r() * 30] as V3, luck: r() };
    });
  })();
  function drawGun(s: number): Finish {
    const m = aimed(s),
      last = Math.floor(s / SHOT),
      kick = (side: number) => {
        const n = last % 2 === side ? last : last - 1;
        return n < 0 ? 0 : Math.exp(-(s - n * SHOT) * 24);
      },
      hard = Math.max(kick(0), kick(1));
    const eye = add(point(aimed(s - 0.03), [0, 0.09, -0.55]), shaken(s, 0.022 * hard + 0.004));
    stage.begin(
      TOWN,
      { eye, at: point(aimed(s - 0.05), [0, 0, 60]), fov: 60, roll: 0.02 * Math.sin(s * 9), near: 0.08 },
      s,
    );
    for (let n = last; n >= 0 && n > last - 18; n--) {
      const age = s - n * SHOT,
        side = n % 2 ? 0.55 : -0.55,
        r = dice(n + 100),
        was = aimed(n * SHOT),
        muzzle = point(was, [side, -0.45, 2.9]),
        d = unit(add(direction(was, [-side * 0.004, 0.0045, 1]), [r() - 0.5, r() - 0.5, r() - 0.5], 0.012));
      // The fire at the muzzles changes its shape with every round, but never goes out: a light that blinks as fast as
      // the gun shoots can bring on a seizure (WCAG 2.3.1 allows three flashes a second)
      if (n > last - 2) {
        const tip = point(m, [side, -0.45, 2.88]),
          ahead = direction(m, [(r() - 0.5) * 0.2, (r() - 0.5) * 0.2, 1]);
        air.flame(tip, add(tip, ahead, 2.3 + r()), 0.42, [4.2, 2.1, 0.7], r(), 9);
        air.glow(add(tip, direction(m, [0, 0, 1]), 0.4), 1.15, [1.5, 0.72, 0.24]);
        stage.lamp(add(tip, direction(m, [0, 0, 1]), 0.3), 1.7, [5, 2.5, 0.9]);
      }
      air.line(
        add(muzzle, d, age * 560),
        add(muzzle, d, Math.max(0, age * 560 - 30)),
        0.24,
        dim([5.5, 2.3, 0.6], 1 - age),
      );
      if (age < 0.4)
        air.smoke(
          add(muzzle, [side * 0.4, 0.6, 0.5], age * 1.6),
          0.28 + age * 1.8,
          [0.3, 0.28, 0.26],
          0.16 * (1 - age / 0.4),
          r(),
        );
    }
    const list: Copy[] = [];
    for (const d of prey) {
      const p = add(d.at, d.way, s - d.hit < 0 && d.hit < 9 ? s - d.hit : d.hit < 9 ? 0 : s);
      if (s < d.hit) {
        const { yaw } = heading(d.way),
          at = placed(...p, 0.1, yaw, Math.sin(s * 6 + d.luck * 9) * 0.3, 3.6);
        list.push({ at, luck: d.luck });
        air.glow(point(at, [0, -0.1, 2.3]), 3.2, dim(RED, 4));
      } else boom(p, s - d.hit, 11, 30 + d.luck * 100);
    }
    beacons(s);
    stage.models(M.mount, [{ at: m }]);
    stage.models(
      M.barrel,
      [-0.55, 0.55].map((x, i) => ({ at: chain(placed(x, -0.45, -0.15 * kick(i ? 1 : 0)), m) })),
    );
    stage.models(M.drone, list);
    stage.town(town);
    stage.sky();
    return { split: 0.001 + 0.0015 * hard, tone: [1.05, 0.95, 1], expose: 1.25 };
  }
  /** Red lights on the tallest roofs. */
  const roofs = houses()
    .filter((h) => h.y1 > 150 && h.y0 > 0)
    .map((h) => [h.x, h.y1 + 2, h.z] as V3);
  function beacons(s: number): void {
    roofs.forEach((p, i) => air.glow(p, 5, dim(RED, 1.6 + 1.2 * Math.sin(s * 5 + i))));
  }

  // ---------- 4: everything goes up ----------
  const pads = (() => {
    const r = dice(17),
      base: V3[] = [
        [-58, 0, 150],
        [46, 0, 112],
        [-20, 0, 92],
        [92, 0, 184],
        [0, 0, 184],
        [-92, 0, 230],
        [16, 0, 104],
      ];
    return SALVO.map((at, i) => ({ at, base: base[i], lean: [(r() - 0.6) * 70, 0, 30 + r() * 60] as V3 }));
  })();
  function drawSalvo(s: number): Finish {
    const eye = add([lerp(-16, -4, s), lerp(48, 72, ease(s)), lerp(10, 34, s)], shaken(s, 0.35));
    stage.begin(TOWN, { eye, at: [lerp(2, 10, s), lerp(66, 128, ease(s)), 190], fov: 62, roll: 0.05 - s * 0.07 }, s);
    const list: Copy[] = [];
    for (const m of [...pads].reverse()) {
      const a = s - m.at;
      if (a < 0) continue;
      const at = (x: number): V3 => add(add(m.base, [0, 4 + 40 * x + 120 * x * x, 0]), m.lean, x * x);
      const p = at(a),
        d = unit(add(at(a + 0.02), p, -1)),
        { yaw, pitch } = heading(d),
        tail = add(p, d, -7.6);
      list.push({ at: placed(...p, pitch, yaw, 0, 4.4) });
      air.flame(tail, add(tail, d, -24 - 1.5 * Math.sin(s * 90 + m.at * 50)), 2.6, [5, 2.4, 0.8], m.at, 20);
      air.glow(tail, 15, [2.2, 1, 0.34]);
      // There are three lamps and more missiles than that: each one's light is gone before the third after it needs the
      // lamp, or whole streets would go dark from one picture to the next
      const heir = SALVO[pads.indexOf(m) + 3] ?? 9;
      stage.lamp(tail, 60, dim([9, 4.2, 1.4], ease(a / 0.16) * (1 - ease(span(s, heir - 0.26, heir)))));
      const n = some(30);
      for (let i = 0; i < n; i++) {
        const born = (a * (i + 0.5)) / n,
          age = a - born,
          r = dice(i + m.at * 1000);
        air.smoke(
          add(add(at(born), d, -9), anyway(r), age * 4),
          2.4 + 9.5 * Math.pow(age, 0.6),
          [2.5, 2.1, 1.9],
          0.8 * (1 - age / 1.7),
          r(),
          Math.exp(-age * 9) * 0.8,
        );
      }
      const r = dice(m.at * 777);
      for (let i = some(9); i--;) {
        const w = r() * Math.PI * 2,
          out = 26 * (1 - Math.exp(-a * 2.6)) * (0.4 + r() * 0.6);
        air.smoke(
          add(m.base, [Math.cos(w) * out, 3 + a * 5, Math.sin(w) * out]),
          7 + a * 11,
          [2.4, 1.9, 1.6],
          0.6 * clamp(a * 6) * (1 - a / 2),
          r(),
          Math.exp(-a * 5),
        );
      }
    }
    const r = dice(55);
    for (let i = 0; i < 13; i++) {
      const at = r() * 1.05 - 0.2,
        p: V3 = [(r() - 0.45) * 460, 170 + r() * 130, 330 + r() * 230];
      boom(p, s - at, 8 + r() * 9, 200 + i, 0.4, 0, 0.4);
    }
    // streams of tracers from guns further off
    for (const [x, z, a0, w] of [
      [-190, 330, 0.5, 0.5],
      [170, 420, -0.42, -0.6],
      [30, 520, 0.12, 0.7],
    ])
      for (let j = 0; j < 22; j++) {
        const age = ((s + j * 0.05) % 1.1) + 0.02,
          a = a0 + w * Math.sin((s - age) * 3),
          d = unit([Math.sin(a), 1.15, -0.25]),
          p: V3 = add([x, 24, z], d, age * 330);
        air.line(p, add(p, d, -15), 0.5, dim([4.4, 1.5, 0.35], 1 - age / 1.15));
      }
    beacons(s);
    stage.models(M.missile, list);
    stage.town(town);
    stage.sky();
    return { split: 0.001, tone: [1.05, 0.96, 1], expose: 1.2 };
  }

  // ---------- 5: the jet ----------
  function flight(s: number): M4 {
    const at = (x: number): V3 => {
      const z = 60 + 330 * x,
        turn = Math.max(0, x - 0.42);
      return [valley(z) - 210 * turn * turn, 58 + 14 * ease(x) + 60 * turn * turn, z];
    };
    const p = at(s),
      { yaw, pitch } = heading(add(at(s + 0.03), p, -1));
    return placed(
      ...p,
      pitch - 0.05 * ease((s - 0.4) * 3),
      yaw,
      1.22 * ease((s - 0.34) / 0.36) + 0.04 * Math.sin(s * 11),
    );
  }
  function burners(m: M4, power: number, s: number): void {
    for (const x of [-0.62, 0.62]) {
      const nozzle = point(m, [x, 0, -7.5]),
        end = point(m, [x, 0, -7.5 - (3 + 9.5 * power) * (1 + 0.06 * Math.sin(s * 140 + x))]);
      air.flame(nozzle, end, 0.62, dim([2.6, 1.15, 1.5], 0.5 + 1.6 * power), x + 1, 44);
      air.glow(point(m, [x, 0, -7.9]), 0.9 + 0.9 * power, dim([1.7, 0.7, 0.34], 0.3 + power));
    }
    stage.lamp(point(m, [0, 0.6, -9.5]), 2.4, dim([5, 2.2, 1.1], power));
  }
  function drawChase(s: number): Finish {
    const m = flight(s),
      level = flight(s - 0.035),
      flat = placed(level[12], level[13], level[14], 0, Math.atan2(level[8], level[10])),
      k = ease(s),
      on = ease(span(s, BURNER, BURNER + 0.08)),
      eye = add(
        point(flat, [
          lerp(1.9, -8.5, ease(span(s, 0.15, 0.85))),
          lerp(1.4, 4.6, k),
          lerp(-12.4, -15, ease(span(s, 0.08, 0.6))),
        ]),
        shaken(s, 0.05 + 0.2 * on * (1 - s)),
      );
    stage.begin(
      DUSK,
      {
        eye,
        at: point(flat, [0, lerp(0.1, 0.6, k), lerp(9, 1.5, k)]),
        fov: lerp(54, 50, k),
        roll: 0.24 * ease((s - 0.3) / 0.5),
      },
      s,
    );
    burners(m, on, s);
    // vapour off the wing tips once it pulls hard
    const pull = ease(span(s, 0.4, 0.6));
    for (const x of [-5.4, 5.4])
      for (let j = 0; j < 22 && pull; j++) {
        const a = s - j * 0.011,
          b = a - 0.011;
        if (b < 0.34) break;
        air.line(
          point(flight(a), [x, -0.05, -4]),
          point(flight(b), [x, -0.05, -4]),
          0.06 + j * 0.012,
          dim([0.7, 0.6, 0.55], 0.3 * pull * (1 - j / 22) ** 2),
          0,
        );
      }
    const r = dice(31);
    for (let i = some(30); i--;) {
      const z = 20 + r() * 560,
        p: V3 = [valley(z) + (r() - 0.5) * 110, 40 + r() * 62, z],
        luck = r(),
        far = Math.hypot(...add(p, eye, -1));
      air.smoke(p, 13 + luck * 16, [0.55, 0.42, 0.38], 0.17 * span(far, 6, 40), luck);
    }
    stage.models(M.ours, [{ at: m, tint: OURS }]);
    stage.ground(hills);
    stage.sky();
    return {
      rush: 0.05 + 0.08 * on * (1 - s),
      tone: [0.9, 0.98, 1.15],
      expose: 0.95,
      white: 0.25 * (1 - span(s, 0, 0.09)),
    };
  }

  // ---------- 6: missile away, and out through the fire ----------
  const CUT = 0.36;
  function drawAway(s: number): Finish {
    const y = 620,
      jet = placed(0, y, 0, -0.03, 0, 0.16 - s * 0.5),
      eye: V3 = add([-9.6 + s * 2.4, y - 1.9, 13.5 + s * 5], shaken(s, 0.05 + 0.5 * span(s, 0.2, 0.36)));
    stage.begin(
      { ...DUSK, haze: 0.0003 },
      { eye, at: [lerp(-0.6, -2.4, s / CUT), y - 0.2, 0.5], fov: 52, roll: -0.12 },
      s,
    );
    burners(jet, 1, s);
    const rail = point(jet, [-4.5, -0.42, -2]);
    const at = (x: number): V3 => {
      const a = Math.max(0, x - LIT);
      return add(rail, [-0.6 * a * 4, -1.5 * (1 - Math.exp(-a * 9)), 460 * a * a + 6 * a]);
    };
    const p = at(s),
      d = unit(add(at(s + 0.01), at(s - 0.01), -1)),
      { yaw, pitch } = s > LIT ? heading(d) : { yaw: 0, pitch: 0 };
    if (s > LIT) {
      const tail = add(p, [Math.sin(yaw), 0, Math.cos(yaw)], -2.4);
      air.flame(tail, add(tail, [0, 0, -1], 7), 0.42, [6, 3.2, 1.4], 0.4, 24);
      air.glow(tail, 3.4, [3.2, 1.7, 0.7]);
      stage.lamp(tail, 4, [8, 4.2, 1.7]);
      for (let i = 0, n = some(34); i < n; i++) {
        const born = lerp(LIT, s, i / n),
          age = s - born,
          r = dice(i + 400);
        air.smoke(
          add(add(at(born), [0, 0, -2.6 - age * 170]), anyway(r), age * 3),
          0.35 + age * 7,
          [0.8, 0.72, 0.68],
          0.6 * (1 - age / 0.5),
          r(),
          Math.exp(-age * 60) * 0.7,
        );
      }
    }
    stage.models(M.ours, [{ at: jet, tint: OURS }]);
    stage.models(M.missile, [{ at: placed(...p, pitch, yaw, 0, 1.25) }]);
    stage.sky();
    return {
      rush: 0.05 + 0.3 * span(s, 0.2, CUT),
      tone: [0.92, 0.98, 1.12],
      expose: 0.95,
    };
  }
  function drawKill(s: number): Finish {
    const y = 620,
      after = s - KILL,
      jolt = after > 0 ? Math.exp(-after * 7) : 0,
      spot: V3 = [2, y + 3.5, 74],
      eye: V3 = add([0, y - 1, 0], shaken(s, 0.03 + 0.5 * jolt + 0.55 * span(s, 0.86, 1)));
    stage.begin(
      { ...DUSK, sun: [0.5, 0.13, 1], haze: 0.0003 },
      {
        eye,
        at: [1.4, lerp(y + 2.2, y + 4.4, span(s, THROUGH, 1)), 60],
        fov: lerp(40, 47, span(s, THROUGH, 1)),
        roll: 0.09,
      },
      s,
    );
    const theirs: Copy[] = [];
    if (after < 0) {
      const p = add(spot, [16, 5, 62], -after),
        m = placed(...p, 0.05, Math.PI + 0.22, -0.75 + after * 2, 1.35);
      theirs.push({ at: m });
      burners(m, 0.7, s);
      const q = add(spot, [-46, 30, 420], -after);
      air.flame(q, add(q, [-0.1, 0.07, 1], 9), 0.5, [5, 2.6, 1.1], 0.2);
      air.glow(q, 5, [4, 2.2, 1]);
      for (let i = 0; i < 26; i++)
        air.smoke(
          add(spot, [-46, 30, 420], -after + i * 0.007),
          0.5 + i * 0.09,
          [0.8, 0.72, 0.68],
          0.5 * (1 - i / 26),
          (i * 0.618) % 1,
          i < 3 ? 0.6 : 0,
        );
    }
    boom(spot, after, 15, 61, 1.6);
    // these belong to the same flash
    boom(add(spot, [7, -3, 4]), after - 0.05, 9, 62, 1, 0, 0);
    boom(add(spot, [-8, 4, 3]), after - 0.11, 10, 63, 1, 0, 0);
    // ours: behind the fire until it breaks through
    const run = (x: number): V3 => {
      const a = x - THROUGH;
      return [lerp(2, 0.4, span(x, THROUGH, 1)), y + 3.5 + 4.4 * Math.max(0, a) * 2.4, 74 - 268 * a];
    };
    const ours: Copy[] = [];
    if (s > KILL - 0.02) {
      const p = run(s),
        m = placed(...p, -0.05, Math.PI, -0.5 + (s - THROUGH) * 3.6);
      ours.push({ at: m, tint: OURS });
      if (s > THROUGH - 0.05) {
        // it drags the fire along
        const r = dice(71),
          a = s - THROUGH;
        for (let i = some(18); i--;) {
          const luck = r(),
            lag = r() * 26 + 6;
          air.fire(
            add(add(p, [0, 0, 1], lag), anyway(r), 2 + lag * 0.09),
            2.2 + luck * 3,
            clamp(a * 2.4 + lag * 0.016),
            luck,
          );
          air.smoke(
            add(add(p, [0, 0, 1], lag + 14 * r()), anyway(r), 3.4),
            3 + luck * 3,
            [0.12, 0.1, 0.09],
            0.4 * (1 - a),
            luck,
            0.3,
          );
        }
      }
      for (const x of [-0.62, 0.62]) air.glow(point(m, [x, 0, -8]), 3, [2.4, 1.1, 0.5]);
    }
    stage.models(M.theirs, theirs);
    stage.models(M.ours, ours);
    stage.sky();
    return {
      rush: 0.03 + 0.12 * jolt + 0.25 * span(s, 0.86, 1),
      split: 0.001,
      tone: [0.95, 0.97, 1.08],
      expose: 0.95,
      white: after > 0 ? 0.35 * Math.exp(-after * 22) : 0,
      black: ease(span(s, 0.965, 1)),
    };
  }

  // ---------- 7: above the air ----------
  function drawSpace(s: number): Finish {
    // time runs slow in the middle
    const gap =
        s < 0.2
          ? lerp(1, 0.4, 1 - (1 - s / 0.2) ** 2)
          : s < 0.78
            ? lerp(0.4, 0.17, (s - 0.2) / 0.58)
            : lerp(0.17, 0, ((s - 0.78) / 0.22) ** 2),
      meet: V3 = [0.5, 1.2, 42],
      down = unit([0.72, -0.62, -0.22]),
      up = unit([-0.6, 0.78, 0.12]),
      foe = add(meet, down, -46 * gap - 2.4),
      ours = add(meet, up, -42 * gap - 2.4),
      eye: V3 = add([lerp(-3, 1, s), lerp(-1.5, 1, s), 0], shaken(s, 0.03 + 0.35 * span(s, 0.78, 1)));
    stage.begin(
      SPACE,
      { eye, at: [lerp(-2, 0.5, s), lerp(-1.4, 0.6, s), 42], fov: lerp(50, 42, ease(s)), roll: lerp(-0.1, 0.1, s) },
      s,
    );
    const nose = add(foe, down, 3.3);
    air.glow(nose, 7.5, [3.6, 1.5, 0.45]);
    air.glow(nose, 2.4, [6, 4, 2.4]);
    air.flame(add(foe, down, 4.2), add(foe, down, -34), 3.4, [3.6, 1.2, 0.28], 0.7, 5);
    air.flame(add(foe, down, 3), add(foe, down, -15), 2, [4, 2, 0.8], 0.2, 3);
    stage.lamp(add(nose, down, 1.4), 3.4, [9, 4, 1.4]);
    const r = dice(91);
    for (let i = some(46); i--;) {
      const a = (r() + s * (1.2 + r())) % 1,
        side = anyway(r),
        off = add(add(foe, down, 2.5 - a * 44), side, 1 + a * 3.4);
      air.line(off, add(off, down, -2.2 - a * 3), 0.05 + 0.05 * r(), dim([5, 2, 0.5], (1 - a) ** 2));
    }
    const { yaw, pitch } = heading(down),
      h = heading(up),
      tail = add(ours, up, -5);
    air.flame(tail, add(tail, up, -15), 1.25, [1.5, 2.6, 5], 0.5, 30);
    air.glow(tail, 6, [0.9, 1.6, 3]);
    stage.lamp(add(tail, up, -1), 4, [2, 4, 8]);
    for (let i = 0, n = some(40); i < n; i++) {
      const q = dice(i + 900),
        far = 6 + i * 1.5;
      air.smoke(
        add(add(tail, up, -far), anyway(q), far * 0.03),
        0.8 + far * 0.055,
        [0.5, 0.55, 0.65],
        0.4 * (1 - i / n),
        q(),
      );
    }
    stage.models(M.warhead, [{ at: placed(...foe, pitch, yaw, s * 3) }]);
    stage.models(M.missile, [{ at: placed(...ours, h.pitch, h.yaw, s * 2, 3) }]);
    stage.sky();
    const hit = span(s, 0.965, 1);
    if (gap < 0.05) air.glow(meet, 26 * (1 - gap * 20), [4, 4, 4]);
    return {
      rush: 0.02 + 0.3 * span(s, 0.8, 1) ** 2,
      split: 0.001,
      tone: [0.9, 0.98, 1.1],
      white: hit * hit,
      black: 1 - span(s, 0, 0.07),
    };
  }

  // ---------- 8: the title, over a map under its shield ----------
  function drawTitle(s: number): Finish {
    const k = 1 - Math.exp(-s * 1.4);
    stage.begin(
      DARK,
      {
        eye: add([0, lerp(6.5, 9.5, k), lerp(-21, -30, k)], shaken(s, 0.5 * Math.exp(-s * 5))),
        at: [0, 4.4, 0],
        fov: 50,
      },
      s,
    );
    light(s, 1, s * 2.4, 0.5);
    const wave = span(s, 0, 0.85);
    if (wave < 1) {
      air.ring([0, 5, 0], 4 + 44 * Math.sqrt(wave), dim([1.6, 2.4, 3.4], (1 - wave) ** 2), 0.06);
      air.ring([0, 0, 0], 4 + 30 * Math.sqrt(wave), dim([2.4, 1.6, 0.7], (1 - wave) ** 2), 0.05, 0.3);
    }
    const r = dice(12);
    for (let i = some(150); i--;) {
      const d = anyway(r),
        v = 6 + 26 * r(),
        life = 0.8 + r() * 1.4,
        out = (x: number): V3 =>
          add(add([0, 6, 0], d, v * (1 - Math.exp(-x * 1.7))), [Math.sin(x * 3 + v) * 0.4, -1.1 * x * x, 0]);
      if (s < life)
        air.line(
          out(s),
          out(Math.max(0, s - 0.03)),
          0.035 + r() * 0.035,
          dim([4.4, 2.1, 0.7], (1 - s / life) * (0.6 + 0.4 * Math.sin(s * 40 + v))),
        );
    }
    const R = 13.4,
      spots: V3[] = [unit([-0.62, 0.62, -0.5]), unit([0.7, 0.5, -0.45]), unit([-0.18, 0.86, -0.42])];
    DOME_HITS.forEach((at, i) => {
      const p = dim(spots[i], R),
        way = unit(add(spots[i], [i === 1 ? 0.5 : -0.4, 0.7, 0.3])),
        k2 = span(s, at - 0.24, at);
      if (k2 > 0 && k2 < 1) {
        const q = add(p, way, (1 - k2) * 26);
        air.line(q, add(q, way, 5), 0.1, dim(RED, 4));
        air.glow(q, 1.3, dim(RED, 4));
      }
      if (s >= at) {
        const a = s - at;
        air.glow(p, 3.4, dim([3.4, 2.2, 1.6], Math.exp(-a * 7)));
        const c = dice(i + 60);
        for (let j = 14; j--;) {
          const d = unit(add(anyway(c), spots[i], 0.9)),
            f = (3 + c() * 8) * (1 - Math.exp(-a * 3));
          if (a < 0.6) air.line(add(p, d, f), add(p, d, f * 0.8), 0.035, dim([4, 2, 0.8], 1 - a / 0.6));
        }
      }
    });
    stage.sky();
    stage.dome(
      R,
      1.05 * ease(span(s, 0.06, 0.6)),
      spots.map((p, i) => [...p, s < DOME_HITS[i] ? 0 : (s - DOME_HITS[i]) / 0.7 + 0.001] as const),
    );
    return {
      white: Math.exp(-s * 7) * (s < 0.7 ? 1 : 0),
      split: 0.006 * Math.exp(-s * 4),
      rush: 0.3 * Math.exp(-s * 6),
      tone: [0.9, 1, 1.1],
    };
  }

  const DRAW: Record<ShotId, (s: number) => Finish> = {
    map: drawMap,
    swarm: drawSwarm,
    gun: drawGun,
    salvo: drawSalvo,
    chase: drawChase,
    strike: (s) => (s < CUT ? drawAway(s) : drawKill(s)),
    space: drawSpace,
    title: drawTitle,
  };
  /** The picture at `t` seconds. */
  return (t: number): void => {
    const { id, since } = shotAt(t);
    stage.finish(DRAW[id](since));
  };
}
export type { Camera };
