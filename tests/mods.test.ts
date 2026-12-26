// Changing raids: monsoon, GPS jamming and two fronts.
import { describe, expect, it } from 'vitest';
import {
  FRONTS,
  FRONT_IDS,
  JAM,
  RAIN,
  aimLeft,
  forecast,
  groundOf,
  intel,
  jammed,
  lowRange,
  modsFor,
  newGame,
  place,
  raidPlan,
  shield,
  startRaid,
  step,
  strike,
  strikeSites,
  type Mod,
  type State,
  type ThreatType,
} from '../src/theatre/sim';
import { plan, react } from '../src/theatre/bot';
import { at, dist, placeOf } from '../src/theatre/world';

const delhi = placeOf('delhi').pos;
const RAIDS = [1, 2, 3, 4, 5, 6];
/** A game at a later raid, with these modifiers. */
function later(mods: Mod[], raid = 4, front: (typeof FRONT_IDS)[number] = 'west', seed = 5): State {
  const s = newGame(seed, front, 'standard', 5000, { wild: true });
  s.raid = raid;
  forecast(s, mods);
  return s;
}
const count = (s: Pick<State, 'plan'>, type?: ThreatType) =>
  s.plan.reduce((n, g) => n + (!type || g.type === type ? g.count : 0), 0);
const playAll = (s: State) => {
  while (s.phase !== 'over') {
    plan(s);
    startRaid(s);
    while (s.phase === 'raid') {
      react(s);
      step(s, 1 / 12);
    }
  }
  return s;
};

describe('which raids change', () => {
  it('starts plain, brings each modifier once by raid 5, and two at the end', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const list = RAIDS.map((r) => modsFor(seed, r));
      expect(list[0]).toEqual([]);
      expect(list[1]).toHaveLength(1);
      expect(list.slice(1, 5).flat().sort()).toEqual(['jamming', 'monsoon', 'twofront']);
      expect(new Set(list[5]).size).toBe(2);
      expect(RAIDS.map((r) => modsFor(seed, r))).toEqual(list);
    }
  });
  it('differs from game to game', () => {
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => modsFor(seed, 2)[0])).size).toBe(3);
  });
  it('leaves steady games and the campaign as they were', () => {
    const s = playAll(newGame(2, 'west'));
    expect(s.mods).toEqual([]);
    for (const r of RAIDS) expect(raidPlan('south', 7, r, true, [])).toEqual(raidPlan('south', 7, r, true));
    const m = newGame(2, 'm2', 'standard', 0, { wild: true });
    expect(m.wild).toBe(false);
  });
});

describe('monsoon', () => {
  it('shortens radars near the ground, but not radar aircraft', () => {
    const wet = groundOf(later(['monsoon']));
    expect(lowRange('radar', delhi, [], wet)).toBeCloseTo(lowRange('radar', delhi) * RAIN.low);
    expect(lowRange('aew', delhi, [], wet)).toBe(lowRange('aew', delhi));
  });
  it('spoils the aim of guns and lasers only', () => {
    const s = later(['monsoon']);
    expect(aimLeft(s, 'short', delhi)).toBe(RAIN.guns);
    for (const t of ['medium', 'long', 'bmd', 'cap'] as const) expect(aimLeft(s, t, delhi)).toBe(1);
  });
  it('slows drones down', () => {
    const arrival = (mods: Mod[]) => {
      const s = later(mods);
      s.plan = [
        {
          type: 'drone',
          count: 1,
          axis: { id: 'desert', name: 'Western desert', from: at(67.3, 26.3) },
          city: 'delhi',
        },
      ];
      startRaid(s);
      while (s.phase === 'raid') step(s, 1 / 30);
      return s.time;
    };
    expect(arrival(['monsoon'])).toBeGreaterThan(arrival([]) * 1.1);
  });
});

describe('GPS jamming', () => {
  it('covers the way to one threatened city, and leaves room behind it', () => {
    for (const front of FRONT_IDS)
      for (const seed of [1, 2, 3, 4]) {
        const s = later(['jamming'], 5, front, seed),
          city = placeOf(s.jam!.city).pos,
          g = s.plan.find((x) => x.city === s.jam!.city && x.axis.id === s.jam!.axis)!;
        expect(g).toBeDefined();
        expect(dist(s.jam!.pos, city)).toBeCloseTo(JAM.ahead);
        expect(dist(s.jam!.pos, g.axis.from)).toBeLessThan(dist(city, g.axis.from));
        const back = { x: 2 * city.x - s.jam!.pos.x, y: 2 * city.y - s.jam!.pos.y };
        expect(jammed(s, back)).toBe(false);
      }
  });
  it('hurts missiles fired from inside, and nothing else', () => {
    const s = later(['jamming']),
      inside = s.jam!.pos,
      outside = { x: inside.x + JAM.radius + 1, y: inside.y };
    for (const t of ['medium', 'long', 'cap'] as const) {
      expect(aimLeft(s, t, inside)).toBe(JAM.hit);
      expect(aimLeft(s, t, outside)).toBe(1);
    }
    // radars do not shoot, so their card must not say that they miss
    for (const t of ['short', 'bmd', 'radar', 'aew'] as const) expect(aimLeft(s, t, inside)).toBe(1);
  });
  it('ends when the launch site it comes from is hit, and stays ended after a reload', () => {
    const s = later(['jamming']);
    s.plotted = [s.jam!.axis];
    expect(strikeSites(s).map((a) => a.id)).toEqual([s.jam!.axis]);
    expect(strike(s, s.jam!.axis)).toBe(true);
    expect(s.mods).toEqual(['jamming']);
    expect(s.jam).toBeNull();
    forecast(s, s.mods);
    expect(s.jam).toBeNull();
  });
  it('goes on when another launch site is hit', () => {
    const s = later(['jamming'], 5, 'nation'),
      other = s.plan.find((g) => g.axis.id !== s.jam!.axis)!.axis.id;
    s.plotted = [other];
    expect(strike(s, other)).toBe(true);
    expect(s.jam).not.toBeNull();
  });
});

describe('two fronts', () => {
  it('brings more raiders in two halves, to two cities from two sides', () => {
    for (const front of FRONT_IDS)
      for (const raid of [2, 4, 6])
        for (const seed of [1, 2, 3]) {
          const plain = later([], raid, front, seed),
            s = later(['twofront'], raid, front, seed),
            half = (late: boolean) => s.plan.filter((g) => !!g.late === late);
          expect(count(s)).toBeGreaterThan(count(plain) * 1.15);
          expect(count(s)).toBeLessThan(count(plain) * (FRONTS.force + 0.2));
          for (const list of [half(false), half(true)]) {
            expect(new Set(list.map((g) => g.city)).size).toBe(1);
            expect(new Set(list.map((g) => g.axis.id)).size).toBe(1);
          }
          expect(half(false)[0].city).not.toBe(half(true)[0].city);
          expect(half(false)[0].axis.id).not.toBe(half(true)[0].axis.id);
          expect(Math.abs(count({ plan: half(false) }) - count({ plan: half(true) }))).toBeLessThan(6);
        }
  });
  it('sends the second half later', () => {
    const s = later(['twofront']);
    startRaid(s);
    const first = (late: boolean) => {
      const { city } = s.plan.find((g) => !!g.late === late)!;
      return Math.min(...s.threats.filter((t) => t.type === 'drone' && t.city === city).map((t) => t.delay));
    };
    expect(first(true)).toBeGreaterThan(first(false) + FRONTS.wait - 5);
  });
  it('tells intel the true numbers, and in fog hides decoys in both halves', () => {
    const s = later(['twofront']);
    for (const x of intel(s)) expect(x.lo).toBe(count(s, x.type));
    const fog = raidPlan('west', 5, 4, true, ['twofront']).filter((g) => g.type === 'decoy');
    expect(new Set(fog.map((g) => !!g.late)).size).toBe(2);
  });
});

describe('the balance of changing raids', () => {
  it('is harder than steady raids, and still won with a sensible defence', () => {
    let steady = 0,
      wild = 0,
      wins = 0,
      n = 0;
    for (const front of FRONT_IDS)
      for (let seed = 1; seed <= 5; seed++) {
        steady += shield(playAll(newGame(seed, front)));
        const s = playAll(newGame(seed, front, 'standard', 0, { wild: true }));
        wild += shield(s);
        wins += +s.won;
        n++;
      }
    expect(wins).toBeGreaterThanOrEqual(n - 2);
    expect(wild / n).toBeLessThan(steady / n);
    expect(wild / n).toBeGreaterThan(steady / n - 20);
  });
  it('makes it worth answering the jamming: missiles stand outside it', () => {
    const s = later(['jamming']);
    plan(s);
    const missiles = s.units.filter((u) => u.type === 'medium' || u.type === 'long');
    expect(missiles.length).toBeGreaterThan(0);
    expect(missiles.some((u) => jammed(s, u.pos))).toBe(false);
    expect(place(s, 'medium', s.jam!.pos)).not.toBeUndefined(); // it is a choice, not a rule
  });
});
