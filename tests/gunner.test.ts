import { beforeEach, describe, expect, it } from 'vitest';
import {
  GUN,
  WAVES,
  newGame,
  segmentDistance,
  step,
  conditionBonus,
  DEFAULT_SETUP,
  KIT,
  sight,
  SPECS,
  type DroneType,
  type GameEvent,
  type Input,
  type Setup,
  type State,
  type Tool,
} from '../src/gunner/sim';
import { bot } from '../src/gunner/bot';
import { nextTool, stick } from '../src/gunner/controls';
import { _resetCareer, addGunnerRun, gunnerXp, runs, summary, type GunnerResult } from '../src/core/career';
import { fromRow, toRow } from '../src/core/cloud';

const DT = 1 / 120;
const idle: Input = { yaw: 0, pitch: 0.2, fire: false };

function playThrough(seed: number, input: (s: State) => Input, setup: Partial<Setup> = {}): State {
  const s = newGame(seed, { ...DEFAULT_SETUP, ...setup });
  for (let i = 0; i < 120 * 600 && !s.over; i++) step(s, input(s), DT);
  return s;
}

/** A counter-drone game with chosen drones hanging in the air straight ahead (north), and no waves. */
function range(...drones: { type: DroneType; z: number; x?: number }[]): State {
  const s = newGame(1, { ...DEFAULT_SETUP, role: 'cuav' });
  s.breakLeft = 1e9;
  s.pitch = 0;
  drones.forEach((d, i) => {
    s.drones.push({
      id: 1000 + i,
      type: d.type,
      hp: SPECS[d.type].hp,
      pos: { x: d.x ?? 0, y: GUN.muzzle.y, z: d.z },
      vel: { x: 0, y: 0, z: 0 },
      age: 0,
      delay: 0,
      phase: 0,
      diving: d.type === 'decoy' || d.type === 'scout' || d.type === 'jamproof', // holds still
      orbit: 0,
      jam: 0,
      release: 1e9,
      released: 0,
      pace: 1,
    });
  });
  return s;
}
const ahead = (tool: Tool, fire = true): Input => ({ yaw: 0, pitch: 0, fire, tool });
function run(s: State, i: Input, seconds: number): GameEvent[] {
  const ev: GameEvent[] = [];
  for (let t = 0; t < seconds; t += DT) ev.push(...step(s, i, DT));
  return ev;
}

describe('gunner rules', () => {
  it('loses the outpost if the gunner never fires', () => {
    const s = playThrough(7, () => idle);
    expect(s.over).toEqual({ won: false });
    expect(s.hp).toBe(0);
  });

  it.each(['aa', 'cuav'] as const)('can be won with good aim (%s)', (role) => {
    for (const seed of [1, 2, 3]) {
      const s = playThrough(seed, bot, { role });
      expect(s.over, `seed ${seed}: wave ${s.wave}, hp ${s.hp}`).toEqual({ won: true });
      expect(s.wave).toBe(WAVES.length);
      expect(s.hits).toBeGreaterThan(0);
    }
  });

  it('replays the same game from the same seed', () => {
    const a = playThrough(42, bot),
      b = playThrough(42, bot);
    expect([a.points, a.hp, a.shots, a.time]).toEqual([b.points, b.hp, b.shots, b.time]);
  });

  it('overheats on a long burst and recovers', () => {
    const s = newGame(1);
    const events = [];
    for (let i = 0; i < 120 * 8 && !s.overheated; i++) events.push(...step(s, { ...idle, fire: true }, DT));
    expect(s.overheated).toBe(true);
    const shots = s.shots;
    step(s, { ...idle, fire: true }, DT);
    expect(s.shots).toBe(shots);
    for (let i = 0; i < 120 * 3; i++) step(s, idle, DT);
    expect(s.overheated).toBe(false);
  });

  it('reloads a belt from the reserve', () => {
    const s = newGame(1);
    s.belt = 10;
    for (let i = 0; i < 120 * 3; i++) step(s, { ...idle, reload: i === 0 }, DT);
    expect(s.belt).toBe(GUN.belt);
    expect(s.reserve).toBe(GUN.reserve - (GUN.belt - 10));
  });

  it('measures how close a shell passed', () => {
    expect(segmentDistance({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, { x: 3, y: 4, z: 5 })).toBe(5);
    expect(segmentDistance({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, { x: 0, y: 0, z: 13 })).toBe(3);
  });
});

describe('counter-drone kit', () => {
  it('jams everything in the beam, but not a jam-proof drone', () => {
    const s = range(
      { type: 'scout', z: 150 },
      { type: 'decoy', z: 200 },
      { type: 'jamproof', z: 180 },
      { type: 'scout', z: 150, x: 80 },
    );
    run(s, ahead('jammer'), 1.5);
    expect(s.drones.map((d) => [d.type, Math.round(d.pos.x)])).toEqual([
      ['jamproof', 0],
      ['scout', 80],
    ]);
    expect(s).toMatchObject({ down: 1, decoys: 1 });
  });

  it('runs the battery flat, then needs a recharge', () => {
    const s = range({ type: 'jamproof', z: 180 });
    const ev = run(s, ahead('jammer'), KIT.battery / KIT.jammer.drain + 0.1);
    expect(ev.filter((e) => e.type === 'flat')).toHaveLength(1);
    expect(s.jamming).toBe(false);
    run(s, ahead('jammer', false), KIT.restart / KIT.recharge + 0.2);
    step(s, ahead('jammer'), DT);
    expect(s.jamming).toBe(true);
  });

  it('nets a group at close range and falls short of far ones', () => {
    const near = range({ type: 'jamproof', z: 60 }, { type: 'scout', z: 63, x: 4 });
    run(near, ahead('net'), 1.5);
    expect(near.drones).toHaveLength(0);
    const far = range({ type: 'jamproof', z: KIT.net.range + 40 });
    run(far, ahead('net'), 3);
    expect(far.drones).toHaveLength(1);
  });

  it('locks before launching, and sends no more than a target needs', () => {
    const s = range({ type: 'jamproof', z: 200 });
    run(s, ahead('interceptor'), KIT.interceptor.lock - 0.1);
    expect(s.chasers).toHaveLength(0);
    run(s, ahead('interceptor'), 0.4);
    expect(s.chasers).toHaveLength(1);
    expect(s.battery).toBeLessThan(KIT.battery);
    run(s, ahead('interceptor'), 3);
    expect(s.drones).toHaveLength(0);
    expect(s.interceptors).toBe(KIT.interceptor.stock - 1);
  });

  it('cannot lock what the gunner cannot see, until the thermal sight is on', () => {
    const s = range({ type: 'jamproof', z: 300 });
    s.setup.time = 'night';
    run(s, ahead('interceptor', false), 1);
    expect(s.lock).toBeNull();
    run(s, { ...ahead('interceptor', false), thermal: true }, 1);
    expect(s.lock).not.toBeNull();
  });
});

describe('conditions and controls', () => {
  it('hides drones in the dark and in bad weather, and pays for it', () => {
    expect(sight({ time: 'night', weather: 'clear' })).toBeLessThan(sight({ time: 'day', weather: 'clear' }));
    expect(sight({ time: 'night', weather: 'clear' }, true)).toBe(sight({ time: 'day', weather: 'clear' }));
    expect(sight({ time: 'day', weather: 'fog' }, true)).toBeLessThan(sight({ time: 'day', weather: 'clear' }));
    expect(conditionBonus({ time: 'day', weather: 'clear' })).toBe(1);
    expect(conditionBonus({ time: 'night', weather: 'fog' })).toBe(1.44);
  });

  it('lets a carrier release drones until its hold is empty', () => {
    const s = range({ type: 'carrier', z: 380 });
    s.drones[0].release = 0.1;
    const ev = run(s, ahead('jammer', false), 12);
    expect(ev.filter((e) => e.type === 'release')).toHaveLength(3);
  });

  it('ignores a drifting stick and gives full speed at the edge', () => {
    expect(stick(0.1)).toBe(0);
    expect(stick(NaN)).toBe(0);
    expect(stick(-1)).toBe(-1);
    expect(stick(0.5)).toBeLessThan(0.25);
  });

  it('cycles the tools both ways', () => {
    expect(nextTool('interceptor')).toBe('jammer');
    expect(nextTool('jammer', -1)).toBe('interceptor');
  });
});

describe('gunner runs in the career', () => {
  const game: GunnerResult = {
    seed: 5,
    won: true,
    cleared: 5,
    wave: 5,
    points: 9000,
    accuracy: 0.5,
    down: 30,
    passed: 2,
    shots: 300,
    decoys: 1,
    hp: 80,
    mode: 'swarm',
    site: 'outpost',
    siteName: 'Radar outpost',
    role: 'aa',
    time: 'dusk',
    weather: 'clear',
    bonus: 1,
  };
  beforeEach(() => {
    localStorage.clear();
    _resetCareer();
  });

  it('saves the game with XP and marks a beaten best', () => {
    const first = addGunnerRun(game);
    expect(first.xp).toBe(gunnerXp(game));
    expect(first.newBest).toBe(false);
    const second = addGunnerRun({ ...game, points: 9500 });
    expect(second.newBest).toBe(true);
    expect(runs()[0]).toMatchObject({ mode: 'gunner', kind: 'gunner', score: 94 });
    expect(summary()).toMatchObject({ gunner: 2, salvos: 0, drills: 0, xp: first.xp + second.xp });
  });

  it('keeps a best per role, and names the conditions', () => {
    addGunnerRun(game);
    const res = addGunnerRun({ ...game, role: 'cuav', time: 'night', weather: 'fog', bonus: 1.44, points: 100 });
    expect(res).toMatchObject({ best: 100, newBest: false });
    expect(res.xp).toBeGreaterThan(gunnerXp(game));
    expect(res.run.labels.scenario).toBe('Drone swarm · night, fog');
    expect(res.run.settings).toEqual({ 'gun-time': 'night', 'gun-weather': 'fog' });
  });

  it('survives the trip to the database and back', () => {
    const { run } = addGunnerRun(game);
    expect(fromRow(toRow(run))).toEqual({ ...run, synced: true });
  });
});
