import { describe, expect, it } from 'vitest';
import { KEYS, advise, inside, pace, pick, target, type Hint } from '../src/fighter/coach';
import { createControls } from '../src/fighter/controls';
import { createLesson } from '../src/fighter/lesson';
import {
  attack,
  bearing,
  mark,
  newSortie,
  step,
  sub,
  threat,
  unit,
  wrap,
  type BogeyType,
  type Input,
  type State,
} from '../src/fighter/sim';

const DT = 1 / 60;
const sortie = (bogeys: BogeyType[], seed = 1, drill = false): State =>
  newSortie(seed, { bogeys, land: 'plain', raid: 2, missiles: 8, relaxed: true, drill });
const canvas = document.body.appendChild(document.createElement('canvas'));
const controls = createControls(canvas, document.createElement('div'), {
  playing: () => true,
  toggle: () => {},
  confirm: () => {},
  grab: () => {},
  leave: () => {},
});
const slide = (x: number, y: number) =>
  dispatchEvent(
    Object.assign(new MouseEvent('mousemove', { clientX: 500, clientY: 300 }), {
      movementX: Math.round(x),
      movementY: Math.round(y),
    }),
  );
const key = (code: string, down: boolean) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
const KEYSET = ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyE', 'Space'];
const clip = (v: number, by: number) => Math.max(-by, Math.min(by, v));

/** Somebody new to the game: sees the box and the ring, does what the line says, and does it late. */
function beginner(how: 'mouse' | 'keys', s: State, late: number, seconds = 420) {
  controls.reset();
  const lesson = s.setup.drill ? createLesson(s) : null,
    input: Input = { pitch: 0, roll: 0, throttle: 0.8, assist: true },
    mind: { t: number; h: Hint | null; dx: number; dy: number }[] = [];
  let pressed = 0,
    look = 0;
  for (let i = 0; i * DT < seconds && !s.over && !lesson?.over; i++) {
    const t = i * DT,
      h = lesson ? lesson.hint(KEYS.mouse, 'Move') : advise(s, KEYS.mouse),
      b = target(s),
      a = (how === 'mouse' && controls.aim) || s.dir;
    let dx = wrap(bearing(s.dir) - bearing(a)),
      dy = 0;
    if (b && !h?.text.includes('STRAIGHT')) {
      const g = mark(s) ?? unit(sub(b.pos, s.pos));
      dx = wrap(bearing(g) - bearing(a));
      dy = Math.asin(g.y) - Math.asin(a.y);
    } else if (h?.text === 'TURN RIGHT') dx = 0.5;
    else if (h?.text === 'CLIMB') dy = 0.5;
    mind.push({ t, h, dx, dy });
    while (mind.length > 1 && mind[1].t <= t - late) mind.shift();
    const now = mind[0];
    if (how === 'mouse') {
      // looks, moves the hand most of the way, and looks again
      if ((look -= DT) <= 0 && Math.hypot(dx, dy) > 0.07) {
        look = late;
        slide(clip((dx * 0.8) / 0.0012, 280), clip((-dy * 0.8) / 0.0012, 280));
      }
    } else {
      key('ArrowRight', now.dx > 0.12);
      key('ArrowLeft', now.dx < -0.12);
      key('ArrowUp', now.dy > 0.12);
      key('ArrowDown', now.dy < -0.12);
    }
    key('KeyW', !!now.h?.text.includes('FULL SPEED'));
    pressed -= DT;
    if (now.h?.act === 'flare' && pressed <= 0) {
      key('KeyE', true);
      key('KeyE', false);
      pressed = 0.8;
    }
    if (now.h?.act !== 'fire') key('Space', false);
    else if (s.weapon === 'gun' || pressed <= 0) {
      key('Space', false);
      key('Space', true);
      pressed = 0.8;
    }
    controls.read(input, DT, false, 1, s, true, s);
    input.weapon = lesson?.weapon ?? pick(s);
    const ev = step(s, input, DT);
    lesson?.step(ev, DT);
  }
  for (const k of KEYSET) key(k, false);
  return { s, taught: lesson?.over };
}

describe('a beginner who only does what the line says', () => {
  it('gets through the lesson, with the mouse and with the keys, quick or slow', () => {
    for (const how of ['mouse', 'keys'] as const)
      for (const late of [0.3, 0.6])
        expect(beginner(how, sortie([], 1, true), late).taught, `${how} ${late}`).toBe(true);
  });
  it('wins against drones, cruise missiles and a jet', () => {
    for (const how of ['mouse', 'keys'] as const)
      for (const set of [['drone', 'drone', 'drone'], ['cruise', 'cruise'], ['jet']] as BogeyType[][]) {
        let won = 0;
        for (let seed = 1; seed <= 4; seed++) won += +!!beginner(how, sortie(set, seed), 0.4).s.over?.won;
        expect(won, `${how} ${set.join()}`).toBeGreaterThanOrEqual(3);
      }
  });
});

describe('the line that says what to do', () => {
  it('names the button of whatever the player holds', () => {
    const s = sortie(['drone']);
    attack(s, { x: 0, y: s.pos.y, z: s.pos.z + 3000 });
    expect(advise(s, KEYS.mouse)).toMatchObject({ act: 'flare', tone: 'danger' });
    expect(advise(s, KEYS.mouse)!.text).toContain('PRESS E');
    expect(advise(s, KEYS.touch)!.text).toContain('TAP DODGE');
  });
  it('says which way to turn', () => {
    const s = sortie(['drone']),
      [b] = s.bogeys;
    for (const [x, z, side] of [
      [6000, 0, 'right'],
      [-6000, 0, 'left'],
      [900, -8000, 'right'],
    ] as const) {
      b.pos = { x: s.pos.x + x, y: s.pos.y, z: s.pos.z + z };
      expect(advise(s, KEYS.mouse)).toMatchObject({ side, tone: 'steer' });
    }
  });
  it('sends the jet on instead of round and round something inside its turn', () => {
    const s = sortie(['drone']),
      [b] = s.bogeys;
    b.pos = { x: s.pos.x + 900, y: s.pos.y, z: s.pos.z };
    expect(inside(s, b.pos)).toBe(true);
    expect(advise(s, KEYS.mouse)!.text).toContain('STRAIGHT');
    b.pos.x = s.pos.x + 5000;
    expect(inside(s, b.pos)).toBe(false);
  });
});

describe('what the computer does for the player', () => {
  it('picks the gun up close, heat seekers nearer and radar from far', () => {
    const s = sortie(['jet']),
      at = (far: number) => {
        s.bogeys[0].pos = { x: s.pos.x, y: s.pos.y, z: s.pos.z + far };
        return pick(s);
      };
    expect([at(12000), at(3000), at(1000)]).toEqual(['radar', 'heat', 'gun']);
    s.arms = { radar: 0, heat: 0 };
    expect(at(12000)).toBe('gun');
  });
  it('slows down behind something slow, and never lets the jet run away', () => {
    const s = sortie(['drone']);
    s.speed = 400;
    expect(pace(s)).toBe(0);
    s.speed = 150;
    expect(pace(s)).toBe(1);
  });
  it('dodges with one press: flares, and a hard turn', () => {
    let beaten = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = sortie(['drone'], seed);
      attack(s, { x: s.pos.x + 1500, y: s.pos.y, z: s.pos.z + 7000 });
      let hurt = false;
      for (let i = 0; i < 60 * 20; i++) {
        const m = threat(s);
        const ev = step(
          s,
          { pitch: 0, roll: 0, throttle: 0.8, assist: true, flare: !!m && m.far < 3000 && !s.dodge },
          DT,
        );
        hurt ||= ev.some((e) => e.type === 'hurt');
      }
      expect(s.flares).toBeLessThan(20);
      if (!hurt) beaten++;
    }
    expect(beaten).toBeGreaterThanOrEqual(15);
  });
  it('holds a second missile back while the first is on its way', () => {
    const s = sortie(['drone']);
    s.bogeys[0].pos = { x: s.pos.x, y: s.pos.y, z: s.pos.z + 5000 };
    const hands: Input = { pitch: 0, roll: 0, throttle: 0.8, assist: true };
    for (let i = 0; i < 90; i++) step(s, hands, DT);
    expect(step(s, { ...hands, launch: true }, DT).map((e) => e.type)).toContain('launch');
    for (let i = 0; i < 70; i++) step(s, hands, DT);
    expect(step(s, { ...hands, launch: true }, DT).map((e) => e.type)).toEqual(['busy']);
  });
});

describe('the lesson', () => {
  it('cannot be lost, and starts a part again when it goes wrong', () => {
    const s = sortie([], 1, true),
      lesson = createLesson(s);
    for (let i = 0; i < 5; i++) lesson.skip();
    expect(lesson.at).toBe(5);
    let hits = 0;
    for (let i = 0; i < 60 * 60 && !lesson.over; i++) {
      const ev = step(s, { pitch: 0, roll: 0, throttle: 0.6, assist: true }, DT);
      hits += ev.filter((e) => e.type === 'hurt').length;
      lesson.step(ev, DT);
    }
    expect(hits).toBeGreaterThan(1);
    expect(s).toMatchObject({ hp: 100, over: null });
    expect(lesson.at).toBe(5);
  });
});
