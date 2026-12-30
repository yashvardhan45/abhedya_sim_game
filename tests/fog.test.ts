import { describe, expect, it } from 'vitest';
import {
  BLIND,
  FRONT_IDS,
  UNITS,
  canScramble,
  costOf,
  hitChance,
  intel,
  known,
  lowRange,
  newGame,
  place,
  raidPlan,
  raidsIn,
  repairCost,
  roundsOf,
  scramble,
  shield,
  startRaid,
  step,
  type State,
  type ThreatType,
} from '../src/theatre/sim';
import { FOG_STEPS, currentStep } from '../src/theatre/campaign';
import {
  POINT_XP,
  TECHS,
  TOTAL_COST,
  cantResearch,
  pointsFor,
  spent,
  techOf,
  toggleTech,
  validTech,
  type TechId,
} from '../src/theatre/research';
import { plan, react } from '../src/theatre/bot';
import { CITIES, at, dist } from '../src/theatre/world';

const delhi = CITIES.find((c) => c.id === 'delhi')!.pos;
const ALL = TECHS.map((t) => t.id);
const foggy = (tech: TechId[] = []) => newGame(3, 'west', 'standard', 0, { fog: true, tech });
/** One kind of raider from the desert to Delhi, with a radar in its way. */
function duel(type: ThreatType, s = foggy(), count = 1): State {
  s.funds = 5000;
  place(s, 'radar', at(75.9, 28.8));
  s.plan = [{ type, count, axis: { id: 'desert', name: 'Western desert', from: at(67.3, 26.3) }, city: 'delhi' }];
  return s;
}
const until = (s: State, ok: () => boolean) => {
  for (let i = 0; i < 30 * 200 && s.phase === 'raid' && !ok(); i++) step(s, 1 / 30);
};
const playAll = (s: State) => {
  while (s.phase !== 'over') {
    plan(s);
    startRaid(s);
    while (s.phase === 'raid') {
      react(s);
      step(s, 1 / 30);
    }
  }
  return s;
};

describe('fog of war', () => {
  it('adds decoys to the raids and changes nothing else', () => {
    for (const id of FRONT_IDS)
      for (let r = 1; r <= raidsIn(id); r++) {
        const fog = raidPlan(id, 9, r, true);
        expect(fog.filter((g) => g.type !== 'decoy')).toEqual(raidPlan(id, 9, r));
        expect(fog.some((g) => g.type === 'decoy')).toBe(true);
      }
  });
  it('leaves the missions clear', () => {
    expect(newGame(1, 'm1', 'standard', 0, { fog: true }).fog).toBe(false);
  });
  it('gives a true range, hides decoys among cruise missiles, and stays the same when asked again', () => {
    for (const id of FRONT_IDS)
      for (let raid = 1; raid <= raidsIn(id); raid++) {
        const s = { ...newGame(4, id, 'standard', 0, { fog: true }), raid, plan: raidPlan(id, 4, raid, true) };
        const lines = intel(s);
        expect(intel(s)).toEqual(lines);
        expect(lines.some((x) => x.type === 'decoy')).toBe(false);
        for (const x of lines) {
          const n = s.plan
            .filter((g) => g.type === x.type || (x.type === 'cruise' && g.type === 'decoy'))
            .reduce((sum, g) => sum + g.count, 0);
          expect(x.lo).toBeLessThanOrEqual(n);
          expect(x.hi).toBeGreaterThanOrEqual(n);
        }
        const exact = intel({ ...s, tech: ['sharp', 'listening'] });
        expect(exact.every((x) => x.lo === x.hi)).toBe(true);
        expect(exact.some((x) => x.type === 'decoy')).toBe(true);
      }
  });
  it('identifies a track over time, twice as fast with the library, and never what no sensor sees', () => {
    const time = (tech: TechId[]) => {
      const s = duel('cruise', foggy(tech));
      startRaid(s);
      until(s, () => s.threats[0].tracked);
      expect(known(s.threats[0])).toBe(false);
      const t = s.time;
      until(s, () => known(s.threats[0]));
      return s.time - t;
    };
    const slow = time([]);
    expect(slow).toBeGreaterThan(2);
    expect(time(['library'])).toBeLessThan(slow * 0.65);
    const blind = duel('cruise');
    blind.units = [];
    startRaid(blind);
    until(blind, () => blind.threats[0].length - blind.threats[0].gone < 5);
    expect(blind.threats[0].ident).toBe(0);
    expect(blind.threats[0].last).toBeNull();
  });
  it('knows a ballistic missile at once', () => {
    const s = duel('ballistic');
    startRaid(s);
    until(s, () => s.threats[0].tracked);
    expect(known(s.threats[0])).toBe(true);
  });
  it('holds fire until the track is identified, if told to', () => {
    const first = (free: boolean) => {
      const s = duel('drone');
      place(s, 'medium', at(76, 28.3));
      s.free = free;
      startRaid(s);
      until(s, () => s.fired > 0);
      return s.threats[0].ident;
    };
    expect(first(true)).toBeLessThan(1);
    expect(first(false)).toBe(1);
    expect(BLIND).toBeLessThan(1);
  });
  it('never fires at a known decoy, and lets it through without harm', () => {
    const s = duel('decoy', foggy(), 3);
    place(s, 'medium', at(76.5, 28.4));
    s.free = false;
    startRaid(s);
    until(s, () => false);
    expect(s).toMatchObject({ fired: 0, down: 0, passed: 0, leaksThisRaid: 0, raid: 2 });
    expect(shield(s)).toBe(100);
  });
  it('lets fighters identify what is around them', () => {
    const s = duel('cruise');
    s.units = [];
    startRaid(s);
    until(s, () => s.threats[0].length - s.threats[0].gone < 60);
    scramble(s, at(75.5, 28.2));
    until(s, () => s.down > 0 || !s.threats.length || known(s.threats[0]));
    expect(s.down > 0 || known(s.threats[0])).toBe(true);
  });
  it('explains itself once, and freezes the raid at the first unknown track', () => {
    const s = duel('cruise'),
      read = new Set(['fog']);
    expect(currentStep(s, new Set())?.id).toBe('fog');
    startRaid(s);
    expect(currentStep(s, read)).toBeNull();
    until(s, () => s.threats[0].tracked);
    expect(currentStep(s, read)).toMatchObject({ id: 'unknown', hold: true });
    expect(currentStep(s, new Set(FOG_STEPS.map((x) => x.id)))).toBeNull();
  });
  it('can be won everywhere, and costs more rounds than a clear picture', () => {
    for (const id of FRONT_IDS) {
      let fog = 0,
        clear = 0,
        won = 0;
      for (const seed of [1, 2, 3]) {
        const s = playAll(newGame(seed, id, 'standard', 0, { fog: true }));
        won += Number(s.won);
        fog += s.fired;
        clear += playAll(newGame(seed, id)).fired;
      }
      expect(won, id).toBeGreaterThanOrEqual(2);
      expect(fog).toBeGreaterThan(clear * 1.2);
    }
  }, 60000);
});

describe('research tree', () => {
  it('is well formed', () => {
    expect(new Set(ALL).size).toBe(TECHS.length);
    for (const t of TECHS)
      if (t.needs) {
        expect(techOf(t.needs)?.branch, t.id).toBe(t.branch);
        expect(ALL.indexOf(t.needs)).toBeLessThan(ALL.indexOf(t.id));
      }
    expect(spent(ALL)).toBe(TOTAL_COST);
  });
  it('earns a point for each step of XP, up to the whole tree', () => {
    expect([0, POINT_XP - 1, POINT_XP, POINT_XP * 2.5].map(pointsFor)).toEqual([0, 0, 1, 2]);
    expect(pointsFor(1e6)).toBe(TOTAL_COST);
  });
  it('needs the step before and the points', () => {
    expect(cantResearch([], 'library', 9)).toMatch(/Sharper radars/);
    expect(cantResearch(['sharp'], 'library', 2)).toMatch(/1 more point needed/);
    expect(toggleTech(['sharp'], 'library', 2)).toEqual(['sharp']);
    expect(toggleTech(['sharp'], 'library', 3)).toEqual(['sharp', 'library']);
  });
  it('gives back a step together with what was built on it', () => {
    expect(toggleTech(['sharp', 'library', 'wing', 'chest'], 'sharp', 20)).toEqual(['chest']);
  });
  it('cleans up a saved choice', () => {
    expect(validTech('nonsense', 9)).toEqual([]);
    expect(validTech(['wing', 'nope', 'sharp', 'sharp', 'library'], 3)).toEqual(['sharp', 'library']);
  });
  it('changes what it says it changes', () => {
    const base = newGame(1, 'west'),
      s = newGame(1, 'west', 'standard', 0, { tech: ALL });
    expect(s.funds - base.funds).toBe(600);
    expect(costOf(s, 'aew')).toBe(UNITS.aew.cost * 0.8);
    expect(roundsOf(s, 'bmd')).toBe(15);
    expect(lowRange('radar', delhi, ALL)).toBeCloseTo(UNITS.radar.low * 1.15);
    expect(hitChance(s, 'short', 'drone')).toBeCloseTo(0.75);
    expect(hitChance(s, 'medium', 'jet')).toBeCloseTo(0.65);
    expect(hitChance(s, 'bmd', 'ballistic')).toBeCloseTo(0.82);
    expect(hitChance(s, 'bmd', 'drone')).toBe(0); // no bonus where there is nothing to add to
    s.funds = base.funds = 20000;
    const u = place(s, 'medium', { x: delhi.x + 12, y: delhi.y })!;
    expect(repairCost(s, u)).toBe(repairCost(base, u) / 2);
    for (const lon of [74, 76, 78]) expect(place(s, 'aew', at(lon, 25))).not.toBeNull();
    expect(dist(s.units[1].pos, s.units[2].pos)).toBeGreaterThan(4);
  });
  it('allows a second patrol, but one at a time', () => {
    const s = duel('drone', newGame(1, 'west', 'standard', 0, { tech: ['chest', 'workshops', 'patrol'] }));
    startRaid(s);
    expect(scramble(s, delhi)).toBe(true);
    expect(canScramble(s)).toBe(false);
    until(s, () => !s.cap);
    expect(scramble(s, delhi)).toBe(true);
    until(s, () => !s.cap);
    expect(canScramble(s)).toBe(false);
  });
});
