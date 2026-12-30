import { beforeEach, describe, expect, it } from 'vitest';
import {
  SCENARIOS,
  UNITS,
  UNIT_TYPES,
  cantPlace,
  canBuy,
  newGame,
  nextWave,
  place,
  raidsIn,
  redIncome,
  scout,
  scramble,
  sendWave,
  sighted,
  startRaid,
  step,
} from '../src/theatre/sim';
import type { State, ThreatType } from '../src/theatre/sim';
import { book, cantBook, defend, nearestAxis } from '../src/theatre/attack';
import {
  MISSIONS,
  STAR_FUNDS,
  STAR_RAIDERS,
  TOLL,
  badSpots,
  currentStep,
  missionOf,
  spotOf,
  starBonus,
  starLine,
  starList,
  starsFor,
  unlocked,
} from '../src/theatre/campaign';
import { plan, react } from '../src/theatre/bot';
import { CITIES, dist, placeOf } from '../src/theatre/world';
import {
  MAX_RUNS,
  _resetCareer,
  addAttackRun,
  addTheatreRun,
  attacked,
  bestAttack,
  missionStars,
  partOf,
  runs,
  type TheatreResult,
} from '../src/core/career';
import { linkFor, numbers } from '../src/game/career-page';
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
    for (const m of MISSIONS.filter((x) => !SCENARIOS[x.id].posts)) {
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
  it('open one after another, and stars bring money', () => {
    expect([unlocked({}, 'm1'), unlocked({}, 'm2'), unlocked({ m1: 1 }, 'm2'), unlocked({ m1: 3 }, 'm3')]).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(starBonus({ m1: 3, m2: 2 }, 'm1')).toBe(0);
    expect(starBonus({ m1: 3, m2: 2 }, 'm3')).toBe(5 * STAR_FUNDS);
    expect(newGame(1, 'm3', 'standard', 150).funds - newGame(1, 'm3').funds).toBe(150);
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

describe('the war game', () => {
  const war = (seed = 1, extra = 0): State => {
    const s = newGame(seed, 'm4', 'standard', extra);
    defend(s);
    return s;
  };
  const fill = (s: State, types: ThreatType[], city: string, wave = 1, most = 99): void => {
    for (let n = 0, i = 0; i < 40; i++)
      for (const t of types) if (n < most && book(s, t, nearestAxis(s, city), city, wave)) n++;
  };
  /** Fights a raid; each waiting wave is sent `wait` seconds after the last one. */
  const raid = (s: State, wait = 14): void => {
    startRaid(s);
    for (let t = 0; s.phase === 'raid'; t += 1 / 12) {
      react(s);
      step(s, 1 / 12);
      if (t > wait && sendWave(s)) t = 0;
    }
  };
  /** The tips in the first raid; then scouts over the cities that are left, and off to where fewer batteries were seen. */
  function newcomer(seed: number): State {
    const s = war(seed);
    while (s.phase !== 'over') {
      defend(s);
      const left = s.cities.filter((c) => c.hp > 25).map((c) => c.id);
      let city = 'hyderabad';
      if (s.raid > 1) {
        for (const c of left) scout(s, nearestAxis(s, c), c);
        const seen = (c: string) =>
          sighted(s).filter((u) => UNITS[u.type].range && dist(u.pos, placeOf(c).pos) < 36).length;
        [city] = left.sort((a, b) => seen(a) - seen(b) || placeOf(b).value - placeOf(a).value);
        fill(s, ['hunter'], city, 1, 4);
        fill(s, ['decoy'], city, 1, 2);
      }
      fill(s, ['ballistic', 'cruise', 'drone', 'jet'], city, s.raid > 1 ? 2 : 1);
      raid(s);
    }
    return s;
  }

  it('starts with the same hidden shield every time, and money left for later', () => {
    const posts = SCENARIOS.m4.posts!;
    for (const seed of [1, 2, 3]) {
      const s = war(seed);
      expect(s.units.map((u) => u.type)).toEqual(posts.map(([type]) => type)); // every one of them has a place to stand
      expect(sighted(s)).toEqual([]);
      expect([s.funds, s.book.granted - s.book.units]).toEqual([0, 0]);
      defend(s);
      expect(s.units.length).toBe(posts.length);
    }
  });
  it('gives the money of the stars to the attacker, and research to nobody', () => {
    expect(starBonus({ m1: 3, m2: 3, m3: 3 }, 'm4')).toBe(9 * STAR_RAIDERS);
    const s = newGame(1, 'm4', 'standard', 45, { tech: ['chest', 'magazines'] });
    expect([s.funds, s.red!.funds, s.tech]).toEqual([0, redIncome('m4', 1) + 45, []]);
  });
  it('has tips that tell the truth about the first shield', () => {
    const s = war(),
      read = new Set<string>(['chair']),
      now = () => currentStep(s, read)?.id;
    expect(now()).toBe('scout');
    const sea = scout(s, nearestAxis(s, 'mumbai'), 'mumbai')!; // the way that is picked at the start
    const found = (f: typeof sea) => f.finds.map((x) => s.units.find((u) => u.id === x.id)!.type);
    expect([sea.lost, found(sea)]).toEqual([true, ['medium', 'medium']]);
    expect(now()).toBe('wall');
    expect(spotOf(currentStep(s, read)!, s)).toEqual(SCENARIOS.m4.axes.find((a) => a.id === 'bay')!.from);
    const bay = scout(s, 'bay', 'hyderabad')!;
    expect([bay.lost, found(bay)]).toEqual([false, ['short']]);
    expect(s.units.some((u) => u.type === 'radar' && dist(u.pos, placeOf('hyderabad').pos) < 60)).toBe(false);
    expect(now()).toBe('gap');
    read.add('gap');
    expect(now()).toBe('fill');
    fill(s, ['cruise', 'drone', 'jet'], 'hyderabad');
    expect(now()).toBe('launch');
    raid(s);
    expect(s.cities.find((c) => c.id === 'hyderabad')!.hp).toBeLessThan(40);
    defend(s);
    expect(now()).toBe('answer');
  });
  it('explains hunters and waves in the second raid, and says when to send the next wave', () => {
    const s = war(2),
      read = new Set<string>(['answer']),
      now = () => currentStep(s, read)?.id;
    expect(cantBook(s, 'hunter')).toBe('Ready from raid 2');
    fill(s, ['drone'], 'hyderabad', 1, 1);
    raid(s);
    defend(s);
    expect(now()).toBe('hunt');
    fill(s, ['hunter'], 'nagpur', 1, 1);
    expect(now()).toBe('second');
    fill(s, ['cruise'], 'nagpur', 2, 1);
    expect(now()).toBeUndefined();
    startRaid(s);
    expect(now()).toBeUndefined();
    while (s.time < 6.5) step(s, 1 / 12);
    expect([nextWave(s), now()]).toEqual([2, 'order']);
    sendWave(s);
    expect(now()).toBeUndefined();
  });
  it('is won by a newcomer who scouts, and not by raids at random or with nothing in them', () => {
    const seeds = Array.from({ length: 24 }, (_, i) => i + 1); // over 400 games it is 83%, and 11% at random
    const won = seeds.map(newcomer).filter((s) => s.won);
    expect(won.length).toBeGreaterThanOrEqual(15);
    const list = won.map((s) => starList(missionOf('m4')!, s).map((x) => x.got));
    expect(list.every(([win]) => win)).toBe(true);
    for (const i of [1, 2]) {
      const n = list.filter((x) => x[i]).length; // each of the other two stars is there to be had, but not every time
      expect(n, `star ${i + 1}`).toBeGreaterThan(0);
      expect(n, `star ${i + 1}`).toBeLessThan(won.length);
    }
    let blind = 0;
    for (const seed of seeds) {
      const s = war(seed);
      let k = seed * 7919;
      const any = <T>(l: readonly T[]) => l[(k = (k * 48271) % 2147483647) % l.length];
      while (s.phase !== 'over') {
        defend(s);
        for (let i = 0; i < 200; i++)
          book(
            s,
            any(['drone', 'decoy', 'cruise', 'jet', 'hunter', 'ballistic'] as const),
            any(SCENARIOS.m4.axes).id,
            any(s.cities).id,
          );
        raid(s);
      }
      blind += Number(s.won);
    }
    expect(blind).toBeLessThanOrEqual(8);
    const idle = war();
    while (idle.phase !== 'over') raid(idle);
    expect([idle.won, starsFor(missionOf('m4')!, idle)]).toEqual([false, 0]);
  }, 60000);
  it('has stars of its own', () => {
    const m = missionOf('m4')!,
      s = war();
    Object.assign(s, { won: true, raid: 3 });
    expect(starList(m, s).map((x) => x.got)).toEqual([true, false, false]);
    s.raid = 2;
    s.book.losses = TOLL;
    expect(starsFor(m, s)).toBe(3);
    expect(starLine(m)).toBe('Stars: win · broken by raid 2 · cost the defender ₹1,000 cr in batteries and fighters.');
    expect(starLine(missionOf('m1')!)).toBe('Stars: win · 85% shield · let nothing through in the last raid.');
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
  it('counts the attack mission as campaign, but grades it as an attack', () => {
    const t = {
      seed: 7,
      front: 'm4',
      frontName: 'War game',
      budget: 'standard-hidden-red',
      budgetName: '2 of 3 stars',
      won: true,
      raid: 2,
      shield: 46,
      down: 60,
      passed: 20,
      shots: 90,
      bonus: 1.2,
      stars: 2,
    };
    const { run } = addAttackRun(t);
    expect([partOf(run), attacked(run), run.defence, run.labels.asset]).toEqual(['campaign', true, 'A', 'Campaign']);
    expect(numbers(run).join(' ')).not.toMatch(/undefined|NaN/);
    expect(linkFor(run)!.front).toBe('m4');
    expect(missionStars()).toEqual({ m4: 2 });
    expect(missionStars([fromRow(toRow(run))!])).toEqual({ m4: 2 });
    expect(bestAttack('m4', t.budget)).toBe(2);
    addAttackRun({ ...t, won: false, raid: 3, stars: 0 });
    expect(missionStars()).toEqual({ m4: 2 });
    expect([attacked(addTheatreRun(result).run), partOf(addAttackRun({ ...t, stars: undefined }).run)]).toEqual([
      false,
      'attack',
    ]);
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
