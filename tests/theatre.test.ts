import { beforeEach, describe, expect, it } from 'vitest';
import {
  raidsIn,
  SCENARIOS,
  FRONT_IDS,
  UNITS,
  cantPlace,
  exposure,
  lowCover,
  nearestSpot,
  newGame,
  place,
  raidPlan,
  refund,
  repair,
  repairCost,
  scramble,
  sell,
  shield,
  startRaid,
  step,
  unitSees,
  type State,
} from '../src/theatre/sim';
import { plan, react } from '../src/theatre/bot';
import { CITIES, PLACES, at, dist, onLand, outlines, ridgeAt, sightLimit } from '../src/theatre/world';
import { addTheatreRun, bestShield, theatreGrade, theatreXp, type TheatreResult } from '../src/core/career';
import { fromRow, toRow } from '../src/core/cloud';
import { onward } from '../src/theatre/view';

const fight = (s: State, smart = true) => {
  startRaid(s);
  let n = 0;
  while (s.phase === 'raid' && n++ < 30 * 300) {
    if (smart) react(s);
    step(s, 1 / 30);
  }
};
const playAll = (s: State) => {
  while (s.phase !== 'over') {
    plan(s);
    fight(s);
  }
  return s;
};
const west = at(74, 27.3); // the plain west of the Aravalli
const east = at(75.8, 26); // and east of it

describe('map', () => {
  it('knows Indian soil from sea and neighbours', () => {
    for (const c of PLACES) expect(onLand(c.pos), c.name).toBe(true);
    expect(onLand(at(70, 15))).toBe(false);
    expect(onLand(at(84, 28))).toBe(false);
  });
  it('reads relative and absolute outlines', () => {
    expect(outlines('m1,1 2,0 0,2z')).toEqual(outlines('M1 1L3 1L3 3Z'));
  });
  it('hides what is behind a ridge, except from on top of it', () => {
    expect(ridgeAt(west)).toBeNull();
    expect(sightLimit(west, east)).toBeLessThan(1);
    const top = at(75, 27);
    expect(ridgeAt(top)?.name).toBe('Aravalli');
    expect(sightLimit(top, east)).toBe(1);
  });
});

describe('sensors', () => {
  const radar = { type: 'radar' as const, pos: west, out: false };
  it('ground radar sees high flyers over a ridge but not low ones; an aircraft sees both', () => {
    expect(unitSees(radar, east, false)).toBe(true);
    expect(unitSees(radar, east, true)).toBe(false);
    expect(unitSees({ ...radar, type: 'aew' }, east, true)).toBe(true);
    expect(unitSees({ ...radar, out: true }, east, false)).toBe(false);
  });
  it('draws cover that stops at the ridge', () => {
    const reach = lowCover('radar', west).map((p) => dist(p, west));
    expect(Math.max(...reach)).toBeCloseTo(UNITS.radar.low);
    expect(Math.min(...reach)).toBeLessThan(UNITS.radar.low * 0.8);
  });
  it('measures how much of a route is watched', () => {
    const route = [at(70, 27), at(77, 28)];
    expect(exposure([], route)).toBe(0);
    const s = newGame(1, 'west');
    place(s, 'radar', west);
    expect(exposure(s.units, route)).toBeGreaterThan(0.2);
  });
});

describe('building', () => {
  it('spends the budget and refuses bad spots', () => {
    const s = newGame(1, 'west');
    expect(cantPlace(s, 'radar', at(66, 20))).toMatch(/soil/);
    expect(place(s, 'radar', west)).not.toBeNull();
    expect(s.funds).toBe(SCENARIOS.west.funds - UNITS.radar.cost);
    expect(cantPlace(s, 'radar', west)).toMatch(/close/);
    s.funds = 10;
    expect(place(s, 'radar', east)).toBeNull();
    expect(s.units).toHaveLength(1);
  });
  it('finds the nearest free spot when a finger lands beside one', () => {
    const s = newGame(1, 'west');
    expect(nearestSpot(s, 'radar', west)).toBe(west);
    place(s, 'radar', west);
    const by = nearestSpot(s, 'short', west)!;
    expect(cantPlace(s, 'short', by)).toBeNull();
    expect(dist(by, west)).toBeLessThan(9);
    expect(nearestSpot(s, 'short', at(66, 15))).toBeNull(); // far out at sea
    s.funds = 0;
    expect(nearestSpot(s, 'short', east)).toBeNull();
  });
  it('allows two radar aircraft', () => {
    const s = newGame(1, 'nation');
    place(s, 'aew', west);
    place(s, 'aew', east);
    expect(cantPlace(s, 'aew', at(77, 20))).toMatch(/2/);
  });
  it('returns the full price until the next raid, then half, and nothing for a wreck', () => {
    const s = newGame(1, 'west');
    const u = place(s, 'medium', west)!;
    expect(refund(s, u)).toBe(UNITS.medium.cost);
    s.raid = 2;
    expect(refund(s, u)).toBe(UNITS.medium.cost / 2);
    u.out = true;
    expect(refund(s, u)).toBe(0);
    const had = s.funds;
    expect(repair(s, u.id)).toBe(true);
    expect(s.funds).toBe(had - repairCost(s, u));
    expect(sell(s, u.id)).toBe(true);
    expect(s.units).toHaveLength(0);
  });
  it('locks building during a raid', () => {
    const s = newGame(1, 'west');
    const u = place(s, 'radar', west)!;
    startRaid(s);
    expect(cantPlace(s, 'radar', east)).toMatch(/between raids/);
    expect(sell(s, u.id)).toBe(false);
  });
});

describe('raids', () => {
  it('are the same for a seed, grow, and bring new threats', () => {
    for (const id of FRONT_IDS) {
      expect(raidPlan(id, 5, 3)).toEqual(raidPlan(id, 5, 3));
      const size = (r: number) => raidPlan(id, 5, r).reduce((n, g) => n + g.count, 0);
      for (let r = 2; r <= raidsIn(id); r++) expect(size(r)).toBeGreaterThan(size(r - 1));
      // two theatres are the exception: one is all about ballistic missiles, the other has none
      expect(raidPlan(id, 5, 1).some((g) => g.type === 'ballistic')).toBe(id === 'space');
      expect(raidPlan(id, 5, raidsIn(id)).some((g) => g.type === 'ballistic')).toBe(id !== 'himalaya');
    }
  });
  it('replay exactly from the same start', () => {
    const run = () => playAll(newGame(12, 'west'));
    expect(run()).toEqual(run());
  });
  it('lets a scrambled patrol fight once, without any radar', () => {
    const s = newGame(3, 'west');
    startRaid(s);
    while (!s.threats.some((t) => t.length - t.gone < 40)) step(s, 1 / 30);
    const c = CITIES.find((x) => x.id === s.plan[0].city)!.pos;
    expect(scramble(s, c)).toBe(true);
    expect(scramble(s, c)).toBe(false);
    while (s.phase === 'raid') step(s, 1 / 30);
    expect(s.down).toBeGreaterThan(0);
  });
  it('knocks out an undefended radar, not a city', () => {
    const s = newGame(3, 'west');
    place(s, 'radar', west);
    s.plan = [{ type: 'hunter', count: 1, axis: SCENARIOS.west.axes[0], city: 'delhi' }];
    fight(s, false);
    expect(s.units[0].out).toBe(true);
    expect(shield(s)).toBe(100);
  });
  it('is lost without a defence and won with a sensible one, on every front and budget', () => {
    for (const id of FRONT_IDS) {
      const idle = newGame(1, id);
      while (idle.phase !== 'over') fight(idle, false);
      expect(idle.won).toBe(false);
      for (const budget of ['generous', 'standard', 'lean'] as const) {
        const wins = [1, 2, 3, 4, 5, 6].filter((seed) => playAll(newGame(seed, id, budget)).won).length;
        expect(wins, `${id} ${budget}`).toBeGreaterThanOrEqual(4);
      }
    }
  }, 60000);
});

describe('career', () => {
  beforeEach(() => localStorage.clear());
  const result: TheatreResult = {
    seed: 7,
    front: 'west',
    frontName: 'Western front',
    budget: 'lean',
    budgetName: 'Lean budget',
    won: true,
    cleared: 6,
    shield: 90,
    down: 170,
    passed: 4,
    shots: 250,
    bonus: 1.3,
  };
  it('grades the shield and never passes a lost defence', () => {
    expect([96, 90, 80, 55].map((n) => theatreGrade(true, n))).toEqual(['A', 'B', 'C', 'D']);
    expect(theatreGrade(false, 49)).toBe('F');
  });
  it('pays more for harder fronts and better shields', () => {
    expect(theatreXp(result)).toBeGreaterThan(theatreXp({ ...result, bonus: 1 }));
    expect(theatreXp(result)).toBeGreaterThan(theatreXp({ ...result, won: false, cleared: 3 }));
  });
  it('stores a run, and finds the best win for that front and budget', () => {
    const before = bestShield('west', 'lean');
    expect(addTheatreRun(result).run).toMatchObject({ mode: 'command', kind: 'theatre', defence: 'B', score: 90 });
    expect(bestShield('west', 'lean')).toBe(Math.max(before, 90));
    expect(addTheatreRun({ ...result, shield: 97 }).newBest).toBe(true);
    expect(addTheatreRun({ ...result, won: false, shield: 99 }).best).toBe(97);
    expect(bestShield('west', 'standard')).toBe(0);
  });
  it('comes back from the online account unchanged', () => {
    const { run } = addTheatreRun(result);
    const back = fromRow({ ...toRow(run), created_at: run.at });
    expect(back).toMatchObject({ kind: 'theatre', scenario: 'west', defence: 'B', score: 90, xp: run.xp });
  });
});

describe('what a missile on the map points at', () => {
  it('is the way it flies, also when its trail has just been added to', () => {
    const here = { x: 5, y: 8 };
    expect(onward([{ x: 3, y: 9 }, here, { ...here }])).toEqual({ x: 7, y: 7 });
    expect(onward([{ x: 4, y: 8 }, here])).toEqual({ x: 6, y: 8 });
    expect(onward([here, { ...here }])).toBeNull(); // not moved yet
  });
});

describe('radar hunters with nothing on the ground to hunt', () => {
  it('do no harm and do not cost the bonus for a clean raid', () => {
    const s = newGame(3, 'west');
    place(s, 'aew', at(75.9, 28.8));
    s.plan = [
      { type: 'hunter', count: 2, axis: { id: 'desert', name: 'Western desert', from: at(67.3, 26.3) }, city: 'delhi' },
    ];
    startRaid(s);
    const seen: string[] = [];
    while (s.phase === 'raid') seen.push(...step(s, 1 / 30).map((e) => e.type));
    expect(seen).toEqual(['raidOver']);
    expect(s).toMatchObject({ passed: 0, leaksThisRaid: 0 });
  });
});
