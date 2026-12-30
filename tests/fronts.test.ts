// The theatres with a rule of their own: open ground, valleys and crests, ships, falling debris.
import { describe, expect, it } from 'vitest';
import {
  DEBRIS,
  FRONT_IDS,
  SCENARIOS,
  SHIPS,
  UNITS,
  afloat,
  cantPlace,
  costAt,
  groundOf,
  lowRange,
  newGame,
  place,
  raidPlan,
  refund,
  repairCost,
  shield,
  startRaid,
  step,
  type FrontId,
  type GameEvent,
  type State,
} from '../src/theatre/sim';
import { plan, react } from '../src/theatre/bot';
import { CITIES, PLACES, RIDGES, at, atSea, dist, landAt, onLand, placeOf } from '../src/theatre/world';

const OWN = FRONT_IDS.filter((id) => SCENARIOS[id].rule);
function playAll(s: State, naive = false): State {
  while (s.phase !== 'over') {
    plan(s, false, naive);
    startRaid(s);
    while (s.phase === 'raid') {
      react(s);
      step(s, 1 / 12);
    }
  }
  return s;
}

describe('the map of the new theatres', () => {
  it('has four, each with a rule, a frame of its own and launch sites off Indian soil', () => {
    expect(OWN).toEqual(['desert', 'himalaya', 'sea', 'space']);
    for (const id of FRONT_IDS) for (const a of SCENARIOS[id].axes) expect(onLand(a.from), `${id} ${a.id}`).toBe(false);
    expect(new Set(PLACES.map((c) => c.id)).size).toBe(PLACES.length);
  });
  it('leaves All India with its seven cities and seven ways in', () => {
    expect(SCENARIOS.nation.cities).toEqual(CITIES);
    expect(CITIES).toHaveLength(7);
    expect(SCENARIOS.nation.axes).toHaveLength(7);
    expect(SCENARIOS.m3.axes).toHaveLength(7);
  });
  it('gives every place time to react: no launch site is next to a city', () => {
    for (const id of FRONT_IDS)
      for (const c of SCENARIOS[id].cities)
        for (const a of SCENARIOS[id].axes) expect(dist(c.pos, a.from), `${id} ${c.id} ${a.id}`).toBeGreaterThan(60);
  });
  it('tells sea from land, ours and that of others', () => {
    for (const [lon, lat] of [
      [70, 15],
      [89, 14],
      [79, 5],
    ])
      expect(atSea(at(lon, lat)), `${lon} ${lat}`).toBe(true);
    for (const [lon, lat] of [
      [77.2, 28.6], // Delhi
      [68, 28], // across the western border
      [80.7, 7.5], // the island in the south
      [85, 33], // the plateau
    ])
      expect(atSea(at(lon, lat)), `${lon} ${lat}`).toBe(false);
  });
  it('looks right from a cockpit', () => {
    expect(['srinagar', 'leh', 'jaisalmer', 'kochi', 'lakshadweep'].map((id) => landAt(placeOf(id).pos))).toEqual([
      'mountain',
      'mountain',
      'desert',
      'coast',
      'coast',
    ]);
  });
});

describe('open ground and high mountains', () => {
  const reach = (id: FrontId, pos: { x: number; y: number }) => lowRange('radar', pos, [], groundOf(newGame(1, id)));
  it('changes what radars see near the ground', () => {
    const crest = RIDGES.find((r) => r.name === 'Zanskar')!.line[1],
      { low } = UNITS.radar;
    expect(reach('west', placeOf('delhi').pos)).toBe(low);
    expect(reach('desert', placeOf('jodhpur').pos)).toBeCloseTo(low * 1.3);
    expect(reach('himalaya', placeOf('leh').pos)).toBeCloseTo(low * 0.5);
    expect(reach('himalaya', crest)).toBeCloseTo(low * 2);
  });
  it('adds to the monsoon', () => {
    const s = newGame(1, 'himalaya');
    s.mods = ['monsoon'];
    expect(groundOf(s).flat).toBeLessThan(0.5);
  });
  it('has the raids it promises', () => {
    const n = (id: FrontId, raid: number, type: string) =>
      raidPlan(id, 5, raid).reduce((sum, g) => sum + (g.type === type ? g.count : 0), 0);
    expect(n('desert', 3, 'drone')).toBeGreaterThan(2 * n('west', 3, 'drone'));
    expect(n('desert', 1, 'hunter')).toBeGreaterThan(0);
    expect(n('himalaya', 1, 'cruise')).toBeGreaterThan(0);
    expect(n('space', 1, 'ballistic')).toBeGreaterThan(0);
    expect(n('space', 3, 'ballistic')).toBeGreaterThan(n('west', 3, 'ballistic'));
  });
});

describe('ships', () => {
  const off = at(71.6, 18.6), // off Mumbai
    ashore = { x: placeOf('goa').pos.x + 12, y: placeOf('goa').pos.y };
  it('carry units near the cities of the seaboard only, and cost more', () => {
    const s = newGame(1, 'sea');
    expect(afloat(s, 'medium', off)).toBe(true);
    expect(costAt(s, 'medium', off)).toBe(Math.round((UNITS.medium.cost * SHIPS.cost) / 50) * 50);
    const had = s.funds,
      u = place(s, 'medium', off)!;
    expect(u.sea).toBe(true);
    expect(had - s.funds).toBe(costAt(s, 'medium', off));
    expect(refund(s, u)).toBe(costAt(s, 'medium', off));
    expect(repairCost(s, u)).toBeGreaterThan(UNITS.medium.cost * 0.4);
    expect(cantPlace(s, 'medium', at(68, 13))).toMatch(/ship near a city/);
    expect(cantPlace(newGame(1, 'west'), 'medium', off)).toMatch(/soil/);
  });
  it('costs nothing extra on land, or for a radar aircraft', () => {
    const s = newGame(1, 'sea');
    expect(costAt(s, 'medium', ashore)).toBe(UNITS.medium.cost);
    expect(costAt(s, 'aew', off)).toBe(UNITS.aew.cost);
    expect(cantPlace(s, 'aew', off)).toBeNull();
  });
  it('says what is missing when only a place on land can be paid for', () => {
    const s = newGame(1, 'sea');
    s.funds = UNITS.medium.cost;
    expect(cantPlace(s, 'medium', off)).toMatch(/On a ship it costs/);
    expect(cantPlace(s, 'medium', ashore)).toBeNull();
  });
});

describe('falling debris', () => {
  /** One ballistic missile at Nagpur, and a missile shield that never misses, this far in front (or behind). */
  function duel(id: FrontId, out: number) {
    const s = newGame(1, id, 'standard', 9000),
      axis = SCENARIOS[id].axes[0],
      city = SCENARIOS[id].cities[1],
      d = dist(axis.from, city.pos),
      ev: GameEvent[] = [];
    place(s, 'bmd', {
      x: city.pos.x + ((axis.from.x - city.pos.x) * out) / d,
      y: city.pos.y + ((axis.from.y - city.pos.y) * out) / d,
    });
    s.plan = [{ type: 'ballistic', count: 1, axis, city: city.id }];
    startRaid(s);
    while (s.phase === 'raid') {
      for (const sh of s.shots) sh.hit = 1;
      ev.push(...step(s, 1 / 30));
    }
    return { s, ev, hp: s.cities.find((c) => c.id === city.id)!.hp };
  }
  it('harms the city when the missile is stopped too close, and costs the bonus for a clean raid', () => {
    const { s, ev } = duel('space', -14);
    expect(s.down).toBe(1);
    expect(ev.filter((e) => e.type === 'leak')).toMatchObject([{ debris: true, damage: DEBRIS.damage }]);
    expect(ev.find((e) => e.type === 'raidOver')).toMatchObject({ clean: false });
  });
  it('falls on empty land when the shield stands in front', () => {
    const { s, ev, hp } = duel('space', 28);
    expect(s.down).toBe(1);
    expect(ev.some((e) => e.type === 'leak')).toBe(false);
    expect(hp).toBe(100);
  });
  it('is a rule of that theatre only', () => {
    expect(duel('west', -14).ev.some((e) => e.type === 'leak')).toBe(false);
  });
});

describe('the rules of the theatres matter', () => {
  it('a planner that follows them keeps a better shield than one that does not', () => {
    for (const id of ['himalaya', 'space'] as const) {
      let wise = 0,
        naive = 0;
      for (const seed of [1, 2, 3, 4]) {
        const opts = { fog: id === 'himalaya' };
        wise += shield(playAll(newGame(seed, id, 'standard', 0, opts)));
        naive += shield(playAll(newGame(seed, id, 'standard', 0, opts), true));
      }
      expect(wise, id).toBeGreaterThan(naive + 12);
    }
  }, 60000);
});
