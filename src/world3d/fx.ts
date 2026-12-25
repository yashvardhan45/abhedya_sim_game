// Fire, smoke and sparks. Looks only: nothing here touches the rules, so plain Math.random is fine.
import type { Sprite, V } from './world';

interface Bit {
  p: V;
  v: V;
  age: number;
  life: number;
  size: number;
  grow: number;
  kind: Sprite['kind'];
  from: readonly number[];
  to: readonly number[];
  a: number;
  turn: number;
  spin: number;
  rnd: number;
  /** pulled down, and slowed by the air */
  fall: number;
  drag: number;
  /** leaves smoke behind as it goes */
  smokes?: number;
}
const R = (a: number, b: number) => a + Math.random() * (b - a);
const GREY = [0.13, 0.12, 0.115] as const,
  PALE = [0.75, 0.75, 0.75] as const;

export function createFx(limit = 520) {
  let bits: Bit[] = [];
  const list: Sprite[] = [];
  const add = (b: Partial<Bit> & Pick<Bit, 'p' | 'life' | 'size'>) => {
    if (bits.length >= limit) bits.splice(0, 12); // the oldest go first
    bits.push({
      v: { x: 0, y: 0, z: 0 },
      age: 0,
      grow: 1,
      kind: 0,
      from: GREY,
      to: GREY,
      a: 1,
      turn: R(0, 6.28),
      spin: R(-0.5, 0.5),
      rnd: Math.random(),
      fall: 0,
      drag: 0,
      ...b,
    });
  };
  const near = (p: V, r: number): V => ({ x: p.x + R(-r, r), y: p.y + R(-r, r), z: p.z + R(-r, r) });
  const any = (k: number): V => ({ x: R(-k, k), y: R(-k, k), z: R(-k, k) });

  return {
    /** An explosion about `size` metres across, carried along by what blew up. */
    burst(p: V, size: number, v: V = { x: 0, y: 0, z: 0 }): void {
      const k = Math.min(1, 0.45 + size / 26);
      add({ p: { ...p }, life: 0.16, size: size * 2.4, kind: 2, from: [1, 0.86, 0.62], to: [1, 0.6, 0.25] });
      for (let i = 0; i < 9 * k; i++) {
        const o = any(size * 1.1);
        add({
          p: near(p, size * 0.18),
          v: { x: v.x * 0.35 + o.x, y: v.y * 0.35 + o.y, z: v.z * 0.35 + o.z },
          life: R(0.35, 0.85),
          size: size * R(0.3, 0.5),
          grow: 1.9,
          kind: 3,
          from: [1.5, 0.75, 0.22],
          to: [0.28, 0.06, 0.02],
          drag: 2.5,
        });
      }
      for (let i = 0; i < 8 * k; i++) {
        const o = any(size * 0.7);
        add({
          p: near(p, size * 0.3),
          v: { x: v.x * 0.25 + o.x, y: v.y * 0.25 + o.y + size * 0.15, z: v.z * 0.25 + o.z },
          life: R(1.6, 3.4),
          size: size * R(0.35, 0.6),
          grow: 2.6,
          from: [0.1, 0.09, 0.085],
          to: [0.32, 0.31, 0.3],
          a: 0.75,
          drag: 1.4,
        });
      }
      for (let i = 0; i < 12 * k; i++) {
        const o = any(1),
          l = Math.hypot(o.x, o.y, o.z) || 1,
          s = R(2.2, 5) * size;
        add({
          p: { ...p },
          v: { x: v.x * 0.5 + (o.x / l) * s, y: v.y * 0.5 + (o.y / l) * s, z: v.z * 0.5 + (o.z / l) * s },
          life: R(0.4, 1.1),
          size: 0.05 + size * 0.012,
          kind: 1,
          from: [1, 0.75, 0.35],
          to: [0.8, 0.2, 0.05],
          fall: 9.8,
          drag: 0.8,
        });
      }
    },
    /** What is left of it, burning on the way down. */
    wreck(p: V, v: V, size: number): void {
      for (let i = 0; i < 3; i++) {
        const o = any(size * 0.8);
        add({
          p: { ...p },
          v: { x: v.x * 0.7 + o.x, y: v.y * 0.6 + o.y, z: v.z * 0.7 + o.z },
          life: R(2.5, 4.5),
          size: size * R(0.12, 0.22),
          kind: 2,
          from: [1, 0.65, 0.25],
          to: [0.9, 0.3, 0.08],
          fall: 9.8,
          drag: 0.25,
          smokes: size * 0.16,
        });
      }
    },
    spark(p: V, size = 1): void {
      add({ p: { ...p }, life: 0.1, size: size * 1.6, kind: 2, from: [1, 0.8, 0.45], to: [1, 0.5, 0.2] });
      for (let i = 0; i < 4; i++)
        add({
          p: { ...p },
          v: any(26 * size),
          life: R(0.15, 0.4),
          size: 0.05,
          kind: 1,
          from: [1, 0.8, 0.4],
          to: [1, 0.3, 0.1],
          fall: 9.8,
        });
    },
    /** A puff left behind by a motor, or by something that is on fire. */
    trail(p: V, size: number, life: number, dark = false, a = 0.6): void {
      add({
        p: near(p, size * 0.15),
        v: any(size * 0.25),
        life: life * R(0.8, 1.2),
        size,
        grow: 3.2,
        from: dark ? GREY : PALE,
        to: dark ? [0.25, 0.24, 0.23] : PALE,
        a,
      });
    },
    flare(p: V, v: V): void {
      add({
        p: { ...p },
        v,
        life: 3,
        size: 2.6,
        kind: 2,
        from: [1, 0.95, 0.85],
        to: [1, 0.7, 0.4],
        fall: 9.8,
        drag: 0.5,
        smokes: 0.8,
      });
    },
    glow(p: V, size: number, rgb: readonly number[], a = 1): void {
      list.push({ ...p, size, turn: 0, kind: 2, r: rgb[0], g: rgb[1], b: rgb[2], a, rnd: 0 });
    },
    streak(p: V, dir: V, half: number, wide: number, rgb: readonly number[], a = 1): void {
      list.push({
        ...p,
        size: wide,
        turn: half,
        kind: 1,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
        a,
        rnd: 0,
        ax: dir.x,
        ay: dir.y,
        az: dir.z,
      });
    },
    /** Moves everything on and returns it with whatever was added for this frame only. */
    step(dt: number): Sprite[] {
      const more: Bit[] = [];
      for (const b of bits) {
        b.age += dt;
        const d = Math.exp(-b.drag * dt);
        b.v.x *= d;
        b.v.y = b.v.y * d - b.fall * dt;
        b.v.z *= d;
        b.p.x += b.v.x * dt;
        b.p.y += b.v.y * dt;
        b.p.z += b.v.z * dt;
        b.turn += b.spin * dt;
        if (b.smokes && Math.random() < dt * 26) more.push(b);
      }
      bits = bits.filter((b) => b.age < b.life);
      for (const b of more) this.trail(b.p, b.smokes!, 1.8, true, 0.55);
      const out = list.splice(0);
      for (const b of bits) {
        const t = b.age / b.life,
          c = (i: number) => b.from[i] + (b.to[i] - b.from[i]) * t,
          l = Math.hypot(b.v.x, b.v.y, b.v.z) || 1;
        out.push({
          x: b.p.x,
          y: b.p.y,
          z: b.p.z,
          size: b.size * (1 + (b.grow - 1) * Math.sqrt(t)),
          turn: b.kind === 1 ? Math.min(6, l * 0.03) : b.turn,
          kind: b.kind,
          r: c(0),
          g: c(1),
          b: c(2),
          a: b.a * (b.kind === 0 ? Math.min(1, t * 12) * (1 - t) : 1 - t * t),
          rnd: b.rnd,
          ax: b.v.x / l,
          ay: b.v.y / l,
          az: b.v.z / l,
        });
      }
      return out;
    },
    clear(): void {
      bits = [];
      list.length = 0;
    },
  };
}
export type Fx = ReturnType<typeof createFx>;
