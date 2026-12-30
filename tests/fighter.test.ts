import { describe, expect, it } from 'vitest';
import { readNews, readSortie, sortieOf, type AirDone, type Sortie } from '../src/core/duty';
import { bot } from '../src/fighter/bot';
import { createControls } from '../src/fighter/controls';
import {
  bankOf,
  height,
  len,
  locked,
  nose,
  newSortie,
  seeker,
  step,
  sub,
  type BogeyType,
  type Input,
  type State,
} from '../src/fighter/sim';
import { CAP, SORTIE, airCall, endSortie, newGame, scramble, startRaid, step as raidStep } from '../src/theatre/sim';
import { CITIES, at, landAt } from '../src/theatre/world';
import { LANDS, type Land } from '../src/world3d/terrain';

const DT = 1 / 60;
const idle: Input = { pitch: 0, roll: 0, throttle: 0.8, assist: true };
const sortie = (bogeys: BogeyType[], seed = 1, land: Land = 'plain', relaxed = false): State =>
  newSortie(seed, { bogeys, land, raid: 2, missiles: 8, relaxed });
function fly(s: State, by: (s: State) => Input, seconds: number): State {
  for (let t = 0; t < seconds && !s.over; t += DT) step(s, by(s), DT);
  return s;
}

describe('flying', () => {
  it('goes straight and level when nobody touches the stick', () => {
    const s = sortie(['drone']);
    const { y } = s.pos;
    for (let i = 0; i < 240; i++) step(s, idle, DT);
    expect(Math.abs(s.pos.y - y)).toBeLessThan(150);
    expect(Math.abs(bankOf(s))).toBeLessThan(0.1);
  });
  it('turns the way the stick is held, and comes out level again', () => {
    for (const side of [1, -1]) {
      const s = sortie(['drone']);
      for (let i = 0; i < 180; i++) step(s, { ...idle, roll: side }, DT);
      expect(Math.sign(s.dir.x)).toBe(side); // the sortie starts towards +z
      for (let i = 0; i < 240; i++) step(s, idle, DT);
      expect(Math.abs(bankOf(s))).toBeLessThan(0.15);
    }
  });
  it('turns hard on full stick: a quarter circle in eight seconds, without losing much height', () => {
    const s = sortie(['drone']),
      { y } = s.pos;
    for (let i = 0; i < 60 * 8; i++) step(s, { ...idle, roll: 1, throttle: 1 }, DT);
    expect(Math.atan2(s.dir.x, s.dir.z)).toBeGreaterThan(Math.PI / 2);
    expect(s.g).toBeGreaterThan(5);
    expect(Math.abs(s.pos.y - y)).toBeLessThan(500);
  });
  it('never flies into the ground, whatever the player does', () => {
    for (const land of LANDS) {
      const s = sortie(['drone'], 3, land);
      let low = Infinity;
      for (let i = 0; i < 60 * 40 && !s.over; i++) {
        step(s, { ...idle, pitch: -1, roll: Math.sin(i / 90) }, DT);
        low = Math.min(low, height(s));
      }
      expect(low, land).toBeGreaterThan(0);
      expect(s.hp, land).toBeGreaterThan(0);
    }
  });
  it('never flips over with flying help, however long the stick is held back', () => {
    for (const pitch of [0.5, 1])
      for (const roll of [0, 0.3]) {
        const s = sortie(['drone']);
        let last = 0;
        for (let i = 0; i < 60 * 40; i++) {
          step(s, { ...idle, pitch, roll }, DT);
          expect(Math.asin(s.dir.y)).toBeLessThan(1.1);
          expect(Math.abs(bankOf(s) - last)).toBeLessThan(0.06); // a flip is a jump in the lean
          last = bankOf(s);
        }
        expect(Math.abs(last)).toBeLessThan(0.6);
        expect(s.speed).toBeGreaterThan(130);
      }
  });
  it('holds its height in a turn', () => {
    for (const roll of [0.3, 0.7, 1]) {
      const s = sortie(['drone']),
        { y } = s.pos;
      for (let i = 0; i < 60 * 20; i++) step(s, { ...idle, roll }, DT);
      expect(Math.abs(s.pos.y - y), String(roll)).toBeLessThan(120);
    }
  });
  it('levels out over the ground without a tug-of-war for the stick', () => {
    for (const land of LANDS) {
      const s = sortie(['drone'], 3, land);
      let grabs = 0,
        before = false;
      for (let i = 0; i < 60 * 40 && !s.over; i++) {
        step(s, { ...idle, pitch: -1 }, DT);
        if (s.saved && !before) grabs++;
        before = s.saved;
      }
      expect(s.over, land).toBeNull();
      expect(grabs, land).toBeLessThanOrEqual(4);
    }
  });
  it('flies to where the mouse points, and stays there', () => {
    for (const [yaw, rise] of [
      [0.03, 0],
      [0.4, 0.2],
      [0.7, -0.2],
      [-0.6, 0.4],
      [0, -0.3],
    ]) {
      const s = sortie(['drone']),
        aim = { x: Math.sin(yaw) * Math.cos(rise), y: Math.sin(rise), z: Math.cos(yaw) * Math.cos(rise) };
      s.bogeys[0].pos.z = 1e6;
      let worst = 0;
      for (let i = 0; i < 60 * 12; i++) {
        step(s, { ...idle, aim }, DT);
        if (i > 60 * 9) worst = Math.max(worst, len(sub(nose(s), aim)));
      }
      expect(worst, `${yaw} ${rise}`).toBeLessThan(0.02);
    }
  });
  it('flies the same on a slow phone and a fast screen', () => {
    const end = [30, 60, 144].map((fps) => {
      const s = sortie(['drone']);
      for (let i = 0; i < fps * 10; i++) step(s, { ...idle, roll: 0.6, pitch: 0.1 }, 1 / fps);
      return s.pos;
    });
    for (const p of end) expect(len(sub(p, end[1]))).toBeLessThan(60); // of 2.6 km flown
  });
  it('gives the same fight for the same seed and the same hands', () => {
    const a = fly(sortie(['jet', 'cruise'], 9), bot, 40),
      b = fly(sortie(['jet', 'cruise'], 9), bot, 40);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('the fight', () => {
  it('can be won against each kind of bogey', () => {
    for (const bogeys of [
      ['jet'],
      ['cruise', 'cruise', 'cruise'],
      ['drone', 'drone', 'drone', 'drone'],
    ] as BogeyType[][])
      for (const seed of [1, 2, 3]) {
        const s = fly(sortie(bogeys, seed), bot, 400);
        expect(s.over, `${bogeys.join()} ${seed}`).toMatchObject({ won: true, lost: false });
        expect([...s.down].sort()).toEqual(bogeys.map((_, i) => i + 1));
      }
  });
  it('is lost by a pilot who does nothing: every raider gets by', () => {
    const s = fly(sortie(['cruise', 'drone']), () => idle, 900);
    expect(s.over?.won).toBe(false);
    expect(s.down).toEqual([]);
  });
  it('accounts for every bogey exactly once', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = fly(sortie(['jet', 'jet', 'cruise', 'decoy', 'drone', 'drone'], seed), bot, 600);
      const all = [...s.down, ...s.passed, ...s.bogeys.map((b) => b.id)].sort();
      expect(all, String(seed)).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });
  it('fires the gun without a word about missiles, and says so when it is empty', () => {
    const s = sortie(['drone']);
    s.weapon = 'gun';
    expect(step(s, { ...idle, gun: true, launch: true }, DT).map((e) => e.type)).toEqual(['shot']);
    s.rounds = 0;
    s.cooldown = 0;
    expect(step(s, { ...idle, gun: true, launch: true }, DT).map((e) => e.type)).toEqual(['empty']);
  });
  it('gives the missiles that the patrol has left', () => {
    for (const missiles of [0, 1, 3, 8]) {
      const s = newSortie(1, { bogeys: ['jet'], land: 'plain', raid: 1, missiles });
      expect(s.arms.radar + s.arms.heat).toBe(missiles);
    }
  });
  it('starts out of range, with time to look round', () => {
    const s = sortie(['jet']);
    expect(len(sub(s.bogeys[0].pos, s.pos))).toBeGreaterThan(8000);
    expect(s.speed).toBeGreaterThan(100);
    expect(s.hp).toBe(100);
  });
});

/** Jets and cruise missiles on their way to Delhi, with a patrol in the air. */
function raid() {
  const s = newGame(3, 'west'),
    axis = { id: 'desert', name: 'Western desert', from: at(72, 27) };
  s.plan = [
    { type: 'jet', count: 5, axis, city: 'delhi' },
    { type: 'cruise', count: 4, axis, city: 'delhi' },
    { type: 'ballistic', count: 2, axis, city: 'delhi' },
  ];
  startRaid(s);
  for (const t of s.threats) t.delay = Math.min(t.delay, 2);
  scramble(s, at(74, 27.8));
  for (let i = 0; i < 30 * 20 && (airCall(s)?.bogeys.length ?? 0) < 4; i++) raidStep(s, 1 / 30);
  return s;
}

describe('taking the stick in a raid', () => {
  it('is offered only while the patrol is up, with what it can fight', () => {
    expect(airCall(newGame(3, 'west'))).toBeNull();
    const s = raid(),
      call = airCall(s)!;
    expect(call.city).toBe('delhi');
    expect(call.bogeys.length).toBeLessThanOrEqual(SORTIE.max);
    expect(call.bogeys.filter((t) => t.type === 'jet').length).toBeLessThanOrEqual(SORTIE.jets);
    expect(call.bogeys.some((t) => t.type === 'ballistic')).toBe(false);
    s.cap!.missiles = 0;
    expect(airCall(s)).toBeNull();
    s.cap = null;
    expect(airCall(s)).toBeNull();
  });
  it('counts radar hunters with no radar to hunt as jets, because that is how they fly', () => {
    const s = newGame(3, 'west'),
      axis = { id: 'desert', name: 'Western desert', from: at(72, 27) };
    s.plan = [{ type: 'hunter', count: 6, axis, city: 'delhi' }];
    startRaid(s);
    for (const t of s.threats) t.delay = 0;
    scramble(s, at(74, 27.8));
    raidStep(s, 1 / 30);
    expect(airCall(s)!.bogeys).toHaveLength(SORTIE.jets);
  });
  it('brings back what was shot down and what got by, and keeps the patrol up for the rest of the raid', () => {
    const s = raid(),
      call = airCall(s)!,
      { left } = s.cap!,
      n = call.bogeys.length,
      before = { down: s.down, passed: s.passed, left: s.threats.length };
    const ev = endSortie(s, call, {
      down: call.bogeys.map((_, i) => i).slice(1),
      passed: [0],
      lost: false,
      missiles: 2,
    });
    expect(ev.filter((e) => e.type === 'kill')).toHaveLength(n - 1);
    expect(ev.filter((e) => e.type === 'leak')).toHaveLength(1);
    expect(s).toMatchObject({ down: before.down + n - 1, passed: before.passed + 1, airDown: n - 1 });
    expect(s.threats).toHaveLength(before.left - n);
    expect(s.cap).toMatchObject({ left, missiles: 2 });
    for (const t of call.bogeys) expect(s.threats).not.toContain(t);
  });
  it('lets the patrol go on when the jet is handed back early, and loses it when it is shot down', () => {
    const s = raid(),
      call = airCall(s)!;
    endSortie(s, call, { down: [0], passed: [], lost: false, missiles: 5 });
    expect(s.cap!.missiles).toBeLessThanOrEqual(Math.min(5, CAP.missiles));
    expect(s.cap!.left).toBeGreaterThan(0);
    const t = raid();
    endSortie(t, airCall(t)!, { down: [], passed: [], lost: true, missiles: 0 });
    expect(t.cap).toBeNull();
  });
  it('counts a bogey once, even if the result names it twice', () => {
    const s = raid(),
      call = airCall(s)!,
      passed = s.passed;
    endSortie(s, call, { down: [0, 0], passed: [0], lost: false, missiles: 8 });
    expect(s).toMatchObject({ airDown: 1, passed });
  });
});

describe('balance', () => {
  it('small fights are won by a steady pilot, big ones sometimes leak', () => {
    let small = 0,
      big = 0;
    for (const land of LANDS)
      for (let seed = 1; seed <= 4; seed++) {
        if (fly(sortie(['jet', 'cruise'], seed, land), bot, 400).over?.won) small++;
        if (fly(sortie(['jet', 'jet', 'jet', 'cruise', 'cruise', 'cruise'], seed, land), bot, 600).over?.won) big++;
      }
    expect(small).toBeGreaterThanOrEqual(13);
    expect(big).toBeLessThan(small);
  });
});

describe('the messages between the map and the cockpit', () => {
  const d: Sortie = {
    bogeys: ['jet', 'decoy', 'drone'],
    raid: 3,
    seed: 99,
    place: 'Delhi',
    land: 'desert',
    time: 'dusk',
    arms: 5,
    course: 285,
    rain: false,
    jammed: true,
  };
  it('an order survives the trip', () => {
    expect(readSortie(structuredClone(sortieOf(d, true)))).toEqual({ sortie: d, muted: true });
  });
  it('ignores broken orders', () => {
    const broken = (over: Partial<Sortie>) => readSortie(sortieOf({ ...d, ...over }, false));
    expect(broken({ bogeys: [] })).toBeNull();
    expect(broken({ bogeys: ['ufo' as BogeyType] })).toBeNull();
    expect(broken({ bogeys: Array<BogeyType>(9).fill('jet') })).toBeNull();
    expect(broken({ arms: -1 })).toBeNull();
    expect(broken({ course: 1.5 })).toBeNull();
    expect(broken({ raid: 0 })).toBeNull();
    for (const x of [null, 'x', {}, { ...sortieOf(d, false), abhedya: 'gun-start' }]) expect(readSortie(x)).toBeNull();
  });
  it('accepts only well-formed results', () => {
    const ok: AirDone = {
      abhedya: 'air-done',
      fought: true,
      down: [0, 2],
      passed: [1],
      lost: false,
      arms: 3,
      hurt: 40,
      muted: false,
    };
    expect(readNews(ok)).toEqual(ok);
    for (const bad of [{ down: [-1] }, { down: [1.5] }, { passed: '1' }, { down: [99] }, { arms: -1 }])
      expect(readNews({ ...ok, ...bad }), JSON.stringify(bad)).toBeNull();
    // an older page says nothing about the state of the plane
    expect(readNews({ ...ok, hurt: undefined })).toMatchObject({ hurt: 0 });
    expect(readNews({ ...ok, hurt: 500 })).toMatchObject({ hurt: 100 });
  });
});

describe('jets after a dogfight', () => {
  it('reach the city from wherever the fight has left them', () => {
    for (const relaxed of [false, true])
      for (const [x, z] of [
        [6000, 0],
        [-7500, 1500],
        [4500, -3000],
        [0, -6000],
        [9000, 4500],
        [-3000, -1500],
      ])
        for (const heading of [0, 1.6, 3.1, 4.7]) {
          const s = sortie(['jet'], 5, 'plain', relaxed),
            [b] = s.bogeys;
          Object.assign(b.pos, { x, z });
          Object.assign(b, { arms: 0, fights: 2, dir: { x: Math.sin(heading), y: 0, z: Math.cos(heading) } });
          s.pos.x = 60000; // nobody is after it
          for (let t = 0; t < 240 && !s.over; t += 1 / 30) step(s, idle, 1 / 30);
          expect(s.passed, `from ${x}, ${z} heading ${heading}`).toHaveLength(1);
        }
  });
});

describe('the seekers in a changed raid', () => {
  it('see less far with heat in rain, and lock on later with radar in jamming', () => {
    const plain = {};
    expect(seeker({ rain: true }, 'heat').range).toBeLessThan(seeker(plain, 'heat').range);
    expect(seeker({ rain: true }, 'radar')).toEqual(seeker(plain, 'radar'));
    expect(seeker({ jammed: true }, 'radar').lock).toBeGreaterThan(seeker(plain, 'radar').lock);
    expect(seeker({ jammed: true }, 'heat')).toEqual(seeker(plain, 'heat'));
    const s = sortie(['jet']);
    s.lock = { id: s.bogeys[0].id, held: 1.2 };
    expect(locked(s)).toBe(true);
    s.setup.jammed = true;
    expect(locked(s)).toBe(false);
  });
  it('still lets a steady pilot win', () => {
    let won = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const s = newSortie(seed, {
        bogeys: ['jet', 'cruise'],
        land: 'plain',
        raid: 3,
        missiles: 8,
        rain: true,
        jammed: true,
      });
      fly(s, bot, 400);
      won += +!!s.over?.won;
    }
    expect(won).toBeGreaterThanOrEqual(4);
  });
});

describe('an empty rail', () => {
  it('never says it is ready to launch', () => {
    const s = sortie(['jet']);
    s.lock = { id: s.bogeys[0].id, held: 5 };
    expect(locked(s)).toBe(true);
    s.arms.radar = 0;
    expect(locked(s)).toBe(false);
  });
});

describe('the controls', () => {
  /** jsdom has no pointer events */
  const pointer = (type: string, on: EventTarget, pointerType: string, x = 0, y = 0) =>
    on.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }), { pointerId: 1, pointerType }),
    );
  const canvas = document.body.appendChild(document.createElement('canvas'));
  const controls = createControls(canvas, document.createElement('div'), {
    playing: () => true,
    toggle: () => {},
    confirm: () => {},
    grab: () => {},
    leave: () => {},
  });
  const roll = () => {
    const input = { ...idle };
    controls.read(input, DT, false, 1);
    return input.roll;
  };
  it('let go of the stick when the game pauses under a thumb', () => {
    pointer('pointerdown', canvas, 'touch', 100, 300);
    pointer('pointermove', canvas, 'touch', 250, 300);
    expect(roll()).toBeGreaterThan(0.9);
    controls.release(); // paused; the thumb lifts over the menu
    expect(roll()).toBe(0);
  });
  it('listen to the mouse again after a finger has touched the screen', () => {
    controls.reset();
    pointer('pointerdown', canvas, 'touch', 900, 300);
    pointer('pointerup', canvas, 'touch', 900, 300);
    expect(controls.touch).toBe(true);
    pointer('pointerdown', canvas, 'mouse');
    dispatchEvent(Object.assign(new MouseEvent('mousemove'), { movementX: 90, movementY: 0 }));
    expect(controls.touch).toBe(false);
    expect(roll()).toBeGreaterThan(0.2);
  });
  it('point the jet with the mouse while flying help is on, until a key steers', () => {
    controls.reset();
    const s = sortie(['drone']),
      input = { ...idle },
      read = () => controls.read(input, DT, false, 1, s);
    read();
    expect(input.aim).toBeUndefined();
    dispatchEvent(
      Object.assign(new MouseEvent('mousemove', { clientX: 500, clientY: 300 }), { movementX: 90, movementY: -60 }),
    );
    read();
    expect(input.aim!.x).toBeGreaterThan(0.1);
    expect(input.aim!.y).toBeGreaterThan(0.05);
    expect(input.roll).toBe(0);
    dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }));
    read();
    expect(input.aim).toBeUndefined();
    expect(input.roll).toBeLessThan(0);
    dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' }));
  });
});

describe('the ground below', () => {
  it('fits the place', () => {
    const pos = (id: string) => CITIES.find((c) => c.id === id)!.pos;
    expect(['delhi', 'hyderabad'].map((id) => landAt(pos(id)))).toEqual(['plain', 'plain']);
    expect(['mumbai', 'chennai'].map((id) => landAt(pos(id)))).toEqual(['coast', 'coast']);
    expect(landAt(at(71.5, 27))).toBe('desert');
    expect(landAt(at(78.8, 30.9))).toBe('mountain');
  });
});
