import { beforeEach, describe, expect, it } from 'vitest';
import { UNIT_TYPES, cantPlace, canBuy, newGame, place, raidsIn, scramble, startRaid, step } from '../src/theatre/sim';
import type { State } from '../src/theatre/sim';
import {
  MISSIONS,
  STAR_CREDITS,
  badSpots,
  currentStep,
  missionOf,
  spotOf,
  starBonus,
  starList,
  starsFor,
  unlocked,
} from '../src/theatre/campaign';
import { plan, react } from '../src/theatre/bot';
import { CITIES, dist } from '../src/theatre/world';
import { MAX_RUNS, _resetCareer, addTheatreRun, missionStars, runs, type TheatreResult } from '../src/core/career';
import { fromRow, toRow } from '../src/core/cloud';

const fight = (s: State, during: () => void) => {
  startRaid(s);
  while (s.phase === 'raid') {
    during();
    step(s, 1 / 30);
  }
};
/** Does exactly what the tutorial says and nothing else. */
function obey(s: State, read: Set<string>): void {
  for (let x = currentStep(s, read); x; x = currentStep(s, read)) {
    const p = spotOf(x, s);
    if (x.button === 'cap' && p) scramble(s, p);
    else if (x.unit && p) {
      if (!place(s, x.unit, p)) throw new Error(`${x.id}: ${cantPlace(s, x.unit, p)}`);
    } else read.add(x.id);
  }
}

describe('tutorials', () => {
  it('only point at places and units that can be used', () => {
    expect(badSpots()).toEqual([]);
    for (const m of MISSIONS)
      for (const x of m.steps) {
        expect(x.raid, x.id).toBeLessThanOrEqual(raidsIn(m.id));
        if (x.unit) expect(canBuy(m.id, x.unit), x.id).toBe(true);
      }
  });
  it('have a step id only once per mission', () => {
    for (const m of MISSIONS) expect(new Set(m.steps.map((x) => x.id)).size).toBe(m.steps.length);
  });
  it('win the first mission when followed to the letter', () => {
    for (const seed of [1, 2, 3]) {
      const s = newGame(seed, 'm1'),
        read = new Set<string>();
      while (s.phase !== 'over') {
        obey(s, read);
        fight(s, () => obey(s, read));
      }
      expect(s.won).toBe(true);
    }
  });
  it('win the first raid of the second mission, fighters included', () => {
    const s = newGame(1, 'm2'),
      read = new Set<string>();
    obey(s, read);
    fight(s, () => obey(s, read));
    expect(s.capUsed).toBe(true);
    expect(s.cities.every((c) => c.hp === 100)).toBe(true);
  });
  it('pause for the fighters only when the raid is close, and point ahead of it', () => {
    const s = newGame(1, 'm2');
    startRaid(s);
    expect(currentStep(s, new Set())).toBeNull();
    while (!currentStep(s, new Set())) step(s, 1 / 30);
    const x = currentStep(s, new Set())!,
      city = CITIES.find((c) => c.id === 'bengaluru')!.pos;
    expect(x.hold).toBe(true);
    const lead = Math.min(...s.threats.map((t) => dist(t.pos, city)));
    expect(dist(spotOf(x, s)!, city)).toBeLessThan(lead);
  });
  it('stay out of free play', () => {
    expect(currentStep(newGame(1, 'west'), new Set())).toBeNull();
  });
});

describe('missions', () => {
  it('limit what can be bought', () => {
    const s = newGame(1, 'm1');
    expect(cantPlace(s, 'bmd', CITIES[0].pos)).toMatch(/mission/);
    expect(UNIT_TYPES.every((t) => canBuy('m3', t))).toBe(true);
  });
  it('are won by a sensible player and lost by an idle one', () => {
    for (const m of MISSIONS) {
      const idle = newGame(1, m.id);
      while (idle.phase !== 'over') fight(idle, () => {});
      expect(idle.won, m.id).toBe(false);
      expect(starsFor(m, idle)).toBe(0);
      for (const seed of [1, 2, 3]) {
        const s = newGame(seed, m.id);
        while (s.phase !== 'over') {
          plan(s);
          fight(s, () => react(s));
        }
        expect(s.won, `${m.id} ${seed}`).toBe(true);
        expect(starsFor(m, s)).toBeGreaterThanOrEqual(1);
      }
    }
  }, 60000);
  it('open one after another, and stars bring credits', () => {
    expect([unlocked({}, 'm1'), unlocked({}, 'm2'), unlocked({ m1: 1 }, 'm2'), unlocked({ m1: 3 }, 'm3')]).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(starBonus({ m1: 3, m2: 2 }, 'm1')).toBe(0);
    expect(starBonus({ m1: 3, m2: 2 }, 'm3')).toBe(5 * STAR_CREDITS);
    expect(newGame(1, 'm3', 'standard', 150).credits - newGame(1, 'm3').credits).toBe(150);
  });
  it('give stars for winning, for the shield and for the goal', () => {
    const m = missionOf('m2')!,
      s = newGame(1, 'm2');
    Object.assign(s, { won: true, passed: 9 });
    expect(starList(m, s).map((x) => x.got)).toEqual([true, true, false]);
    s.cities.forEach((c) => (c.hp = 60));
    s.passed = 2;
    expect(starList(m, s).map((x) => x.got)).toEqual([true, false, true]);
  });
});

describe('progress', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetCareer();
  });
  const result: TheatreResult = {
    seed: 7,
    front: 'm1',
    frontName: 'First light',
    budget: 'standard',
    budgetName: '2 of 3 stars',
    won: true,
    cleared: 3,
    shield: 93,
    down: 30,
    passed: 1,
    shots: 50,
    bonus: 0.6,
    stars: 2,
  };
  it('keeps the most stars, and ignores losses and free play', () => {
    addTheatreRun(result);
    addTheatreRun({ ...result, stars: 1 });
    addTheatreRun({ ...result, front: 'm2', won: false, stars: 0 });
    addTheatreRun({ ...result, front: 'west', stars: undefined });
    expect(missionStars()).toEqual({ m1: 2 });
  });
  it('survives the online account', () => {
    const back = fromRow(toRow(addTheatreRun(result).run))!;
    expect(missionStars([back])).toEqual({ m1: 2 });
  });
  it('survives the trimming of old battles', () => {
    addTheatreRun(result);
    const old = runs()[0];
    const slot = runs() as unknown as unknown[];
    for (let i = 0; i < MAX_RUNS; i++) slot.unshift({ ...old, id: `x${i}`, scenario: 'west', asset: 'map' });
    addTheatreRun({ ...result, front: 'west', stars: undefined });
    expect(runs().length).toBe(MAX_RUNS + 1);
    expect(missionStars()).toEqual({ m1: 2 });
  });
});
