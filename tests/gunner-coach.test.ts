import { describe, expect, it } from 'vitest';
import { KEYS, advise, focus, markFor, pickTool, type Hint } from '../src/gunner/coach';
import { shotSpeed, steady } from '../src/gunner/aim';
import { createControls } from '../src/gunner/controls';
import { createLesson } from '../src/gunner/lesson';
import {
  DEFAULT_SETUP,
  newGame,
  spawn,
  step,
  type DroneType,
  type Input,
  type Role,
  type Setup,
  type State,
} from '../src/gunner/sim';

const DT = 1 / 60;
const canvas = document.body.appendChild(document.createElement('canvas'));
const controls = createControls(canvas, document.createElement('div'), {
  playing: () => true,
  toggle: () => {},
  confirm: () => {},
  zoom: () => {},
  thermal: () => {},
});
const slide = (x: number, y: number) =>
  dispatchEvent(Object.assign(new MouseEvent('mousemove'), { movementX: Math.round(x), movementY: Math.round(y) }));
const key = (code: string, down: boolean) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));

/** Somebody new to the gun: does what the line says with the mouse, `late` by so many seconds, and none too exactly. */
function beginner(s: State, late: number, seconds = 900) {
  controls.reset();
  const lesson = s.setup.drill ? createLesson(s) : null,
    input: Input = { yaw: s.yaw, pitch: s.pitch, fire: false },
    mind: { t: number; h: Hint | null; x: number; y: number }[] = [];
  let look = 0,
    rest = 0,
    keep: number | null = null,
    pressed = 0,
    thermal = false,
    shake = s.seed;
  const jitter = () => ((shake = (shake * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  for (let i = 0; i * DT < seconds && !s.over && !lesson?.over; i++) {
    const t = i * DT,
      d = focus(s, keep),
      m = d && markFor(s, d, shotSpeed(s));
    keep = d?.id ?? null;
    const now = advise(s, m, { thermal, wide: 0.8, high: 0.5, auto: false, missed: 0 }, KEYS.mouse),
      h = lesson ? lesson.hint(KEYS.mouse, now) : now;
    mind.push({ t, h, x: m?.yaw ?? 0, y: m?.pitch ?? 0 });
    while (mind.length > 1 && mind[1].t <= t - late) mind.shift();
    const then = mind[0];
    if ((look -= DT) <= 0 && Math.hypot(then.x, then.y) > 0.008) {
      look = late;
      // the hand goes most of the way there, and not quite straight
      const gain = 0.75 + jitter() * 0.2;
      slide((then.x * gain) / 0.0022 + jitter() * 2, (-then.y * gain) / 0.0022 + jitter() * 2);
      mind.length = 0;
      mind.push({ ...then, x: 0, y: 0 });
    }
    pressed -= DT;
    rest = s.heat > 0.8 ? 1 : rest - DT;
    key('Space', then.h?.act === 'fire' && rest <= 0);
    if (pressed <= 0 && then.h?.act && then.h.act !== 'fire') {
      const code = { reload: 'KeyR', thermal: 'KeyT', jammer: 'Digit1', net: 'Digit2', interceptor: 'Digit3' }[
        then.h.act
      ];
      key(code, true);
      key(code, false);
      if (code === 'KeyT') thermal = !thermal;
      pressed = 1;
    }
    controls.read(input, DT, 1, 1, lesson?.tool ?? pickTool(s, d));
    steady(s, input, m, DT);
    const ev = step(s, input, DT);
    lesson?.step(ev, DT);
  }
  key('Space', false);
  return { s, taught: lesson?.over };
}

const game = (seed: number, setup: Partial<Setup> = {}) => newGame(seed, { ...DEFAULT_SETUP, relaxed: true, ...setup });
const ROLES: Role[] = ['aa', 'cuav'];

describe('a beginner who only does what the line says', () => {
  it('gets through the lesson with either weapon, quick or slow', () => {
    for (const role of ROLES)
      for (const late of [0.3, 0.5])
        expect(beginner(game(1, { role, drill: true }), late, 240).taught, `${role} ${late}`).toBe(true);
  });
  it('sees the last wave at the gentle pace', () => {
    for (const role of ROLES) {
      const waves = [1, 2, 3, 4].map((seed) => beginner(game(seed, { role }), 0.4).s.wave);
      expect(waves.filter((w) => w === 5).length, `${role} ${waves.join()}`).toBeGreaterThanOrEqual(3);
    }
  }, 60_000);
  it('stops most of a swarm in a raid', () => {
    for (const role of ROLES) {
      let down = 0;
      for (let seed = 1; seed <= 8; seed++)
        down += beginner(game(seed, { role, mode: 'duty', duty: { drones: 8, raid: 3 }, site: 'rooftop' }), 0.4).s.down;
      expect(down / 64, role).toBeGreaterThan(0.6);
    }
  });
});

describe('the line that says what to do', () => {
  /** What it says about one drone standing in the sky, seen by somebody who aims `off` to the left of it. */
  function about(s: State, type: DroneType, far: number, off = 0, eyes = {}): Hint | null {
    s.drones = [];
    const d = spawn(s, type, { x: 0, y: 2.2, z: far });
    s.yaw = -off;
    s.pitch = 0;
    const m = markFor(s, d, shotSpeed(s));
    return advise(s, m, { thermal: false, wide: 0.8, high: 0.5, auto: false, missed: 0, ...eyes }, KEYS.mouse);
  }
  it('says which way to turn, when to wait and when to fire', () => {
    const s = game(1);
    expect(about(s, 'fpv', 200, 1.5)).toMatchObject({ text: 'FPV · TURN RIGHT', side: 'right' });
    expect(about(s, 'fpv', 200, 3)?.text).toContain('BEHIND YOU');
    expect(about(s, 'fpv', 300)?.text).toContain('LET IT COME CLOSER');
    expect(about(s, 'loiterer', 300)).toMatchObject({ tone: 'fire', act: 'fire' });
    expect(about(s, 'fpv', 150)).toMatchObject({ tone: 'fire', act: 'fire' });
    expect(about(s, 'fpv', 150, 0.1)?.text).toContain('YELLOW RING');
  });
  it('offers the thermal sight in the dark, and does not name what cannot be seen', () => {
    const s = game(1, { time: 'night' });
    expect(about(s, 'loiterer', 300)).toMatchObject({ act: 'thermal' });
    expect(about(s, 'loiterer', 300, 1.5)?.text).toBe('DRONE · TURN RIGHT');
    expect(about(s, 'loiterer', 300, 0, { thermal: true })?.act).toBe('fire');
  });
  it('does not ask for a button when the weapon fires by itself', () => {
    expect(about(game(1), 'fpv', 150, 0, { auto: true })).toMatchObject({ text: 'ON TARGET · KEEP IT THERE' });
    expect(about(game(1), 'fpv', 150, 0, { auto: true })?.act).toBeUndefined();
  });
  it('says why a tool does not work, and which one does', () => {
    const s = game(1, { role: 'cuav' });
    expect(about(s, 'jamproof', 150)).toMatchObject({ act: 'interceptor' });
    s.flat = true;
    expect(about(s, 'fpv', 150)).toMatchObject({ act: 'net' });
    s.tool = 'interceptor';
    s.interceptors = 0;
    expect(about(s, 'jamproof', 150)).toMatchObject({ act: 'net' });
  });
});

describe('picking the tool', () => {
  const pick = (type: DroneType, far: number, change: Partial<State> = {}) => {
    const s = Object.assign(game(1, { role: 'cuav' }), change);
    return pickTool(s, spawn(s, type, { x: 0, y: 20, z: far }));
  };
  it('uses each one where it works', () => {
    expect(pick('fpv', 200)).toBe('jammer');
    expect(pick('jamproof', 200)).toBe('interceptor');
    expect(pick('jamproof', 50)).toBe('net');
    expect(pick('jamproof', 200, { interceptors: 0 })).toBe('net');
    expect(pick('fpv', 80, { flat: true })).toBe('net');
  });
  it('leaves a tool the player has picked alone for a while', () => {
    const input: Input = { yaw: 0, pitch: 0, fire: false };
    controls.reset();
    key('Digit2', true);
    key('Digit2', false);
    controls.read(input, 1, 1, 1, 'jammer');
    expect(input.tool).toBe('net');
    controls.read(input, 10, 1, 1, 'jammer');
    controls.read(input, 1, 1, 1, 'jammer');
    expect(input.tool).toBe('jammer');
  });
  it('does not throw nets with a button still held for the jammer', () => {
    const input: Input = { yaw: 0, pitch: 0, fire: false };
    controls.reset();
    key('Space', true);
    controls.read(input, 1, 1, 1, 'jammer');
    expect(input.fire).toBe(true);
    controls.read(input, 1, 1, 1, 'net');
    controls.read(input, 1, 1, 1, 'net');
    expect(input).toMatchObject({ tool: 'net', fire: false });
    key('Space', false);
    controls.read(input, 1, 1, 1, 'net');
    key('Space', true);
    controls.read(input, 1, 1, 1, 'net');
    expect(input.fire).toBe(true);
    key('Space', false);
  });
});

it('deals with what is due first, and leaves decoys alone', () => {
  const s = game(1);
  spawn(s, 'decoy', { x: 0, y: 40, z: 60 });
  expect(focus(s)).toBeNull();
  spawn(s, 'scout', { x: 0, y: 80, z: 150 });
  const near = spawn(s, 'fpv', { x: 40, y: 20, z: 80 });
  expect(focus(s)?.id).toBe(near.id);
});

it('does no harm in a lesson, and half of it at the gentle pace', () => {
  const hp = (setup: Partial<Setup>) => {
    const s = game(1, setup);
    s.breakLeft = 1e9;
    spawn(s, 'loiterer', { x: 0, y: 4, z: 15 }).diving = true;
    for (let i = 0; i < 60; i++) step(s, { yaw: 0, pitch: 0, fire: false }, DT);
    return s.hp;
  };
  expect([hp({ drill: true }), hp({}), hp({ relaxed: false })]).toEqual([100, 90, 80]);
});
