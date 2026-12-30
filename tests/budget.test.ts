// The defence budget: what comes in, what a loss takes off it, and what repairs cost.
import { describe, expect, it } from 'vitest';
import {
  FRONT_IDS,
  LOSS,
  NO_MONEY,
  RAIDS,
  UNITS,
  cantPlace,
  damage,
  endSortie,
  lossOf,
  mend,
  mending,
  newGame,
  place,
  raidsIn,
  refund,
  repairAll,
  repairCost,
  rupees,
  scramble,
  sell,
  startRaid,
  step,
  type AirCall,
  type Entry,
  type GameEvent,
  type State,
} from '../src/theatre/sim';
import { MISSIONS } from '../src/theatre/campaign';
import { plan, react } from '../src/theatre/bot';
import { at, placeOf } from '../src/theatre/world';

const balanced = ({ book, funds }: State) =>
  book.granted - (['units', 'strikes', 'losses', 'repairs'] as Entry[]).reduce((n, k) => n + book[k], 0) === funds;
const hp = (s: State, id: string) => s.cities.find((c) => c.id === id)!;
const fly = (s: State, r: Partial<Parameters<typeof endSortie>[2]>): GameEvent[] => {
  const call: AirCall = { bogeys: [], city: 'delhi', missiles: 8 };
  return endSortie(s, call, { down: [], passed: [], lost: false, missiles: 8, ...r });
};

describe('the defence budget', () => {
  it('is written the Indian way', () => {
    expect(rupees(12500)).toBe('₹12,500 cr');
    expect(rupees(125000)).toBe('₹1,25,000 cr');
    expect(rupees(-1100)).toBe('−₹1,100 cr');
  });

  it('adds up through whole games on every front', () => {
    for (const front of FRONT_IDS) {
      const s = newGame(5, front);
      expect(s.funds).toBe(s.book.granted);
      while (s.phase !== 'over') {
        plan(s, true);
        expect(balanced(s), `${front} raid ${s.raid} planned`).toBe(true);
        expect(s.funds).toBeGreaterThanOrEqual(0);
        startRaid(s);
        while (s.phase === 'raid') {
          react(s);
          step(s, 1 / 15);
        }
        expect(balanced(s), `${front} raid ${s.raid} over`).toBe(true);
      }
    }
  });

  it('buys units and takes them back', () => {
    const s = newGame(1, 'west'),
      had = s.funds,
      u = place(s, 'radar', at(75.9, 28.8))!;
    expect(s.funds).toBe(had - UNITS.radar.cost);
    expect(refund(s, u)).toBe(UNITS.radar.cost);
    sell(s, u.id);
    expect(s.funds).toBe(had);
    expect(s.book.units).toBe(0);
    s.funds = 100;
    expect(cantPlace(s, 'radar', at(75.9, 28.8))).toBe(NO_MONEY);
  });

  it('goes down at once when a radar is destroyed, and can go below zero', () => {
    const s = newGame(1, 'west'),
      u = place(s, 'radar', at(75.9, 28.8))!;
    s.funds = 100;
    startRaid(s);
    s.threats = [
      {
        ...s.threats[0],
        type: 'hunter',
        unit: u.id,
        path: [at(75.8, 28.8), u.pos],
        pos: at(75.8, 28.8),
        length: 0.1,
        gone: 0,
        delay: 0,
      },
      { ...s.threats[0], delay: 99 }, // the raid goes on, so no new grant comes yet
    ];
    const events: GameEvent[] = [];
    for (let i = 0; i < 30 && !u.out; i++) events.push(...step(s, 1 / 30));
    expect(u.out).toBe(true);
    expect(lossOf(s, u)).toBe(UNITS.radar.cost * LOSS.unit);
    expect(events).toContainEqual({ type: 'out', unit: 'radar', pos: u.pos, cost: lossOf(s, u) });
    expect(s.book.losses).toBe(lossOf(s, u));
    expect(s.funds).toBe(100 - lossOf(s, u));
  });

  it('goes down when a fighter is hit, and more when it is shot down', () => {
    const s = newGame(1, 'west');
    startRaid(s);
    scramble(s, at(74, 27));
    const had = s.funds;
    expect(fly(s, {})).toEqual([]);
    expect(s.funds).toBe(had);
    expect(fly(s, { hurt: 40 })).toMatchObject([{ type: 'fighter', down: false, cost: 40 * LOSS.scratch }]);
    expect(s.funds).toBe(had - 200);
    expect(s.cap).not.toBeNull();
    expect(fly(s, { lost: true, hurt: 100 })).toMatchObject([{ type: 'fighter', down: true, cost: LOSS.fighter }]);
    expect(s.funds).toBe(had - 200 - LOSS.fighter);
    expect(s.cap).toBeNull();
  });
});

describe('repairs', () => {
  it('a city costs money by its size, as far as the budget goes', () => {
    const s = newGame(1, 'west');
    hp(s, 'delhi').hp = 60;
    hp(s, 'ahmedabad').hp = 60;
    expect(mending(s, 'delhi').cost).toBeGreaterThan(mending(s, 'ahmedabad').cost);
    expect(mending(s, 'mumbai')).toEqual({ points: 0, cost: 0, whole: 0 });
    s.funds = mending(s, 'delhi').whole / 2;
    expect(mend(s, 'delhi')).toBe(true);
    expect(hp(s, 'delhi').hp).toBe(80);
    expect(s.funds).toBe(0);
    expect(mend(s, 'delhi')).toBe(false);
  });

  it('nothing heals by itself, and a city that is gone stays gone', () => {
    const s = newGame(3, 'west');
    s.funds = 1e6;
    plan(s);
    hp(s, 'delhi').hp = 70;
    startRaid(s);
    s.threats = [];
    s.plan = [];
    while (s.phase === 'raid') step(s, 1 / 15);
    expect(hp(s, 'delhi').hp).toBe(70);
    hp(s, 'mumbai').hp = 0;
    expect(mend(s, 'mumbai')).toBe(false);
  });

  it('REPAIR ALL costs what the button says, radars first when money is short', () => {
    const s = newGame(1, 'west'),
      gun = place(s, 'short', at(76.5, 28.1))!,
      radar = place(s, 'radar', at(75.9, 28.8))!;
    gun.out = radar.out = true;
    hp(s, 'delhi').hp = 50;
    const bill = damage(s),
      had = s.funds;
    expect(repairAll(s)).toBe(bill);
    expect(s.funds).toBe(had - bill);
    expect(damage(s)).toBe(0);
    gun.out = radar.out = true;
    s.funds = repairCost(s, radar);
    repairAll(s);
    expect([radar.out, gun.out]).toEqual([false, true]);
  });
});

describe('where units stand', () => {
  it('not among the houses of a city, except for radar aircraft', () => {
    const s = newGame(1, 'west'),
      delhi = placeOf('delhi').pos;
    expect(cantPlace(s, 'short', delhi)).toMatch(/houses/);
    expect(cantPlace(s, 'aew', delhi)).toBeNull();
  });
});

describe('length', () => {
  it('every front and every mission has three raids', () => {
    expect(RAIDS).toBe(3);
    for (const id of [...FRONT_IDS, ...MISSIONS.map((m) => m.id)]) expect(raidsIn(id)).toBe(3);
  });
});
