import { describe, expect, it } from 'vitest';
import { fovFor, markOf, swipeGain, worthFiring } from '../src/gunner/aim';
import {
  DEFAULT_SETUP,
  GUN,
  RELAXED,
  conditionBonus,
  daily,
  distance,
  newGame,
  step,
  type Setup,
  type State,
} from '../src/gunner/sim';

const DT = 1 / 120;
const everything = () => true;

/** A player on a phone: turns the view at a thumb's pace, sees what is ahead late, wobbles, and never presses FIRE. */
function thumbs(seed: number, setup: Partial<Setup>): State {
  const s = newGame(seed, { ...DEFAULT_SETUP, ...setup });
  const input = { yaw: 0, pitch: 0.2, fire: false, thermal: true };
  for (let i = 0; i < 120 * 900 && !s.over; i++) {
    const near = s.drones
      .filter((d) => d.delay <= 0 && d.type !== 'decoy')
      .sort((a, b) => distance(a) - distance(b))[0];
    const m = markOf(s, (d) => d === near, GUN.shellSpeed);
    if (m) {
      const reach = Math.min(1, (0.45 * DT) / Math.max(m.off, 1e-6)),
        wobble = Math.sin(i / 23) * 0.012;
      input.yaw = s.yaw + m.yaw * reach + wobble * DT * 8;
      input.pitch = s.pitch + m.pitch * reach + wobble * DT * 5;
    }
    step(s, { ...input, fire: worthFiring(s, markOf(s, everything, GUN.shellSpeed)) }, DT);
  }
  return s;
}

describe('aiming by touch', () => {
  it('sees far enough to the sides on an upright phone, and is unchanged on a wide screen', () => {
    const across = (aspect: number) => 2 * Math.atan(Math.tan(fovFor(aspect, false) / 2) * aspect);
    expect(fovFor(16 / 9, false)).toBeCloseTo(1.05);
    expect(fovFor(16 / 9, true)).toBeCloseTo(0.45);
    expect(across(375 / 812)).toBeGreaterThan(0.75);
    expect(fovFor(375 / 812, true)).toBeLessThan(fovFor(375 / 812, false) / 1.5);
  });
  it('follows a slow finger exactly and turns farther for a swipe', () => {
    expect(swipeGain(0)).toBe(1);
    expect(swipeGain(0.2)).toBe(1);
    expect(swipeGain(0.8)).toBeGreaterThan(1.5);
    expect(swipeGain(9)).toBe(swipeGain(3));
  });
  it('fires by itself only on target, in range, and never at a decoy', () => {
    const s = newGame(1);
    s.pitch = 0;
    const put = (type: 'fpv' | 'decoy', x: number, z: number) => {
      s.drones = [
        {
          id: 1,
          type,
          hp: 1,
          pos: { x, y: GUN.muzzle.y, z },
          vel: { x: 0, y: 0, z: 0 },
          age: 0,
          delay: 0,
          phase: 0,
          diving: true,
          orbit: 0,
          jam: 0,
          release: 0,
          released: 0,
          pace: 1,
        },
      ];
      return worthFiring(s, markOf(s, everything, GUN.shellSpeed));
    };
    expect(put('fpv', 0, 150)).toBe(true);
    expect(put('fpv', 20, 150)).toBe(false);
    expect(put('fpv', 0, 600)).toBe(false);
    expect(put('decoy', 0, 150)).toBe(false);
    s.drones = [];
    expect(worthFiring(s, markOf(s, everything, GUN.shellSpeed))).toBe(false);
  });
});

describe('relaxed pace', () => {
  it('slows the drones and spaces them out, for fewer points', () => {
    const first = (relaxed: boolean) => {
      const s = newGame(5, { ...DEFAULT_SETUP, relaxed });
      while (!s.wave) step(s, { yaw: 0, pitch: 0, fire: false }, DT);
      return s.drones;
    };
    const a = first(false),
      b = first(true);
    expect(b.map((d) => d.type)).toEqual(a.map((d) => d.type));
    expect(b[3].pace).toBeCloseTo(a[3].pace * RELAXED);
    expect(b[3].delay).toBeGreaterThan(a[3].delay);
    expect(conditionBonus({ time: 'day', weather: 'clear', relaxed: true })).toBe(0.8);
    expect(daily('2026-12-01').setup.relaxed).toBeFalsy();
  });
  it('leaves a slow thumb much more of the site', () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    const run = (relaxed: boolean) => {
      const g = seeds.map((n) => thumbs(n, { relaxed }));
      return {
        won: g.filter((s) => s.over?.won).length,
        waves: g.reduce((n, s) => n + s.wave, 0),
        hp: g.reduce((n, s) => n + s.hp, 0),
      };
    };
    const normal = run(false),
      relaxed = run(true);
    expect(relaxed.won).toBeGreaterThanOrEqual(normal.won);
    expect(relaxed.hp).toBeGreaterThan(normal.hp * 2);
  });
});
