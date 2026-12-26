import { describe, expect, it } from 'vitest';
import { lightOf, orderOf, readNews, readOrder, readSeed, type Duty } from '../src/core/duty';
import { DEFAULT_SETUP, JAMMED, dutyPlan, newGame as newGunner, step as gunStep, type Setup } from '../src/gunner/sim';
import { bot } from '../src/gunner/bot';
import { GUN, endGun, gunCall, gunCalls, newGame, place, startRaid, step, type State } from '../src/theatre/sim';
import { CITIES, at, dist } from '../src/theatre/world';

const delhi = CITIES.find((c) => c.id === 'delhi')!.pos;
/** Drones from the desert to Delhi, one gun battery and a radar. */
function swarm(count = 10, fog = false): State {
  const s = newGame(3, 'west', 'standard', 0, { fog });
  s.credits = 5000;
  place(s, 'radar', at(75.9, 28.8));
  place(s, 'short', { x: delhi.x - 5, y: delhi.y });
  s.plan = [
    { type: 'drone', count, axis: { id: 'desert', name: 'Western desert', from: at(67.3, 26.3) }, city: 'delhi' },
  ];
  startRaid(s);
  return s;
}
const untilCall = (s: State) => {
  for (let i = 0; i < 30 * 200 && s.phase === 'raid' && !gunCall(s); i++) step(s, 1 / 30);
  return gunCall(s);
};
const duty = (drones: number, raid: number): Setup => ({
  ...DEFAULT_SETUP,
  mode: 'duty',
  site: 'rooftop',
  duty: { drones, raid },
});

describe('the call to defend a city by hand', () => {
  it('comes when a swarm is near a city, and hands over the whole stream', () => {
    const call = untilCall(swarm())!;
    expect(call).toMatchObject({ city: 'delhi', unit: { type: 'short' } });
    expect(call.drones).toHaveLength(10);
    expect(untilCall(swarm(30))!.drones).toHaveLength(GUN.max);
  });
  it('needs no battery, not even a radar: then the drones must be close enough to see', () => {
    const far = Math.min(...untilCall(swarm())!.drones.map((t) => dist(t.pos, delhi)));
    const s = swarm(4);
    s.units = [];
    const call = untilCall(s)!;
    expect(call).toMatchObject({ city: 'delhi', unit: null });
    const near = Math.min(...call.drones.map((t) => dist(t.pos, delhi)));
    expect(near).toBeLessThanOrEqual(GUN.sight);
    expect(near).toBeLessThan(far);
    endGun(s, call, 4, 0);
    expect(s).toMatchObject({ gunDown: 4, down: 4 });
  });
  it('comes even for one drone, but never between raids', () => {
    expect(untilCall(swarm(1))!.drones).toHaveLength(1);
    expect(gunCall(newGame(1, 'west'))).toBeNull();
  });
  it('offers every city in danger, the biggest swarm first', () => {
    const s = swarm(6);
    s.phase = 'plan';
    s.threats = [];
    const from = { id: 'desert', name: 'Western desert', from: at(71, 26) };
    s.plan = [
      { type: 'drone', count: 4, axis: from, city: 'ahmedabad' },
      { type: 'drone', count: 9, axis: { ...from, from: at(75, 28) }, city: 'delhi' },
    ];
    startRaid(s);
    let best: string[] = [];
    for (let i = 0; i < 30 * 120; i++) {
      step(s, 1 / 30);
      const now = gunCalls(s).map((c) => c.city);
      if (now.length > best.length) best = now;
    }
    expect(best).toHaveLength(2);
  });
  it('waits in fog until the drones are identified', () => {
    const s = swarm(12, true),
      call = untilCall(s)!;
    expect(call.drones.some((t) => t.ident === 1 || dist(t.pos, delhi) <= GUN.sight)).toBe(true);
  });
});

describe('coming back to the map', () => {
  it('removes those stopped, lets the others hit, and leaves the rest flying', () => {
    const s = swarm(),
      call = untilCall(s)!,
      before = { down: s.down, passed: s.passed, flying: s.threats.length };
    const ev = endGun(s, call, 3, 2);
    expect(ev.filter((e) => e.type === 'kill')).toHaveLength(3);
    expect(ev.filter((e) => e.type === 'leak')).toHaveLength(2);
    expect(s).toMatchObject({ down: before.down + 3, passed: before.passed + 2, gunDown: 3 });
    expect(s.threats).toHaveLength(before.flying - 5);
    expect(s.cities.find((c) => c.id === 'delhi')!.hp).toBe(90);
    while (s.phase === 'raid') step(s, 1 / 30);
    expect(s.down + s.passed).toBe(10);
    expect(endGun(s, call, 5, 0)).toEqual([]); // the raid is over
  });
  it('is offered again in the same raid while a swarm is near', () => {
    const s = swarm(30),
      first = untilCall(s)!;
    endGun(s, first, first.drones.length, 0);
    const second = untilCall(s)!;
    expect(second.drones.some((t) => first.drones.includes(t))).toBe(false);
    endGun(s, second, 2, 0);
    expect(s.gunDown).toBe(first.drones.length + 2);
  });
  it('never takes more than the swarm it was given', () => {
    const s = swarm(),
      call = untilCall(s)!,
      n = call.drones.length;
    endGun(s, call, 99, 99);
    expect(s.gunDown).toBe(n);
  });
});

describe('the swarm in Gunner mode', () => {
  it('has one attacker for every drone on the map, tougher in later raids', () => {
    for (const raid of [1, 2, 3, 6])
      for (let n = 1; n <= GUN.max; n++) {
        const p = dutyPlan({ drones: n, raid });
        expect(Object.values(p).reduce((a, b) => a + b, 0)).toBe(n);
        expect(p.scout ?? p.decoy ?? p.carrier).toBeUndefined();
      }
    expect(dutyPlan({ drones: 10, raid: 1 })).toEqual({ fpv: 10, jamproof: 0, loiterer: 0 });
    expect(dutyPlan({ drones: 10, raid: 3 })).toEqual({ fpv: 6, jamproof: 2, loiterer: 2 });
  });
  it('is one wave, and everything the player lets through counts', () => {
    const s = newGunner(5, duty(10, 3));
    while (!s.over && s.time < 120) gunStep(s, { yaw: 0, pitch: 0, fire: false }, 1 / 60);
    expect(s).toMatchObject({ over: { won: false }, wave: 1, down: 0, passed: 10, hp: 0 });
  });
  it('can be stopped completely with either kit', () => {
    for (const role of ['aa', 'cuav'] as const) {
      const s = newGunner(5, { ...duty(16, 6), role });
      while (!s.over && s.time < 120) gunStep(s, bot(s), 1 / 60);
      expect(s, role).toMatchObject({ over: { won: true }, down: 16, passed: 0, hp: 100 });
    }
  });
});

describe('the gun in a changed raid', () => {
  it('can still stop a whole swarm in rain and jamming, with either weapon', () => {
    for (const role of ['aa', 'cuav'] as const) {
      const s = newGunner(5, { ...duty(16, 6), role, weather: 'rain', jammed: true });
      while (!s.over && s.time < 120) gunStep(s, bot(s), 1 / 60);
      expect(s, role).toMatchObject({ over: { won: true }, passed: 0 });
    }
  });
  it('makes interceptors slower to lock on where GPS is jammed', () => {
    const lock = (jammed: boolean) => newGunner(5, { ...duty(5, 2), role: 'cuav', jammed }).kit.interceptor.lock;
    expect(lock(true)).toBeCloseTo(lock(false) * JAMMED);
  });
});

describe('the messages between the map and the gun', () => {
  const d: Duty = {
    drones: 9,
    raid: 3,
    seed: 12345,
    place: 'Delhi',
    site: 'mountain',
    time: 'night',
    role: 'cuav',
    rain: true,
    jammed: false,
  };
  it('an order survives the trip', () => {
    expect(readOrder(structuredClone(orderOf(d, true)))).toEqual({ duty: d, muted: true });
    expect([1, 2, 3, 4].map(lightOf)).toEqual(['day', 'dusk', 'night', 'day']);
  });
  it('ignores broken orders', () => {
    for (const order of ['', 'duty=0&raid=1&run=1', 'duty=999&raid=1&run=1', 'duty=5&raid=x&run=1', 'duty=5', 7])
      expect(readOrder({ abhedya: 'gun-start', order }), String(order)).toBeNull();
    expect(readOrder(null)).toBeNull();
    expect(readOrder({ ...orderOf(d, false), abhedya: 'other' })).toBeNull();
  });
  it('takes only seeds the online history can store', () => {
    expect(['0', '2147483647'].map(readSeed)).toEqual([0, 2147483647]);
    for (const bad of [null, '', '-1', '1.5', 'x', '2147483648', '9999999999']) expect(readSeed(bad)).toBeNull();
  });
  it('accepts only well-formed results', () => {
    const ok = { abhedya: 'gun-done', fought: true, down: 3, passed: 1, muted: false };
    expect(readNews(ok)).toEqual(ok);
    expect(readNews({ abhedya: 'gun-ready' })).toEqual({ abhedya: 'gun-ready' });
    expect(readNews({ abhedya: 'gun-exit' })).toEqual({ abhedya: 'gun-exit', muted: false });
    for (const bad of [null, 'x', {}, { ...ok, down: -1 }, { ...ok, passed: 1.5 }, { ...ok, down: '3' }])
      expect(readNews(bad)).toBeNull();
  });
});
