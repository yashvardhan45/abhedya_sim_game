import { beforeEach, describe, expect, it } from 'vitest';
import { bot } from '../src/gunner/bot';
import { TRACERS, UPGRADES, newlyUnlocked, tracerFor, upgradeFor } from '../src/gunner/gear';
import {
  DEFAULT_SETUP,
  GUN,
  KIT,
  SITES,
  SITE_IDS,
  WAVES,
  conditionBonus,
  daily,
  isDay,
  newGame,
  pace,
  step,
  wavePlan,
  type Input,
  type Setup,
  type State,
} from '../src/gunner/sim';
import { DAILY_XP, _resetCareer, addGunnerRun, bestPoints, gunnerXp, type GunnerResult } from '../src/core/career';
import { fromRow, toRow } from '../src/core/cloud';

const DT = 1 / 120;
const game = (seed: number, setup: Partial<Setup> = {}) => newGame(seed, { ...DEFAULT_SETUP, ...setup });
function run(s: State, seconds: number, input: (s: State) => Input = bot): State {
  for (let i = 0; i < seconds * 120 && !s.over; i++) step(s, input(s), DT);
  return s;
}
const total = (w: number) => Object.values(wavePlan('survival', w)).reduce((a, b) => a + b, 0);

describe('survival', () => {
  it('goes on past the fifth wave, resupplied, and ends only when the site falls', () => {
    const s = run(game(1, { mode: 'survival' }), 2000);
    expect(s.over).toEqual({ won: false });
    expect(s.wave).toBeGreaterThan(WAVES.length);
  });

  it('keeps growing, with a carrier every fifth wave', () => {
    expect(wavePlan('survival', 2)).toEqual(WAVES[1]);
    expect(total(12)).toBeGreaterThan(total(6));
    expect(wavePlan('survival', 10).carrier).toBeGreaterThan(0);
    expect(wavePlan('survival', 11).carrier).toBe(0);
    expect(pace('survival', 5)).toBe(1);
    expect(pace('survival', 15)).toBeCloseTo(1.3);
    expect(pace('swarm', 15)).toBe(1);
  });
});

describe('places', () => {
  it('sends drones to the mountain post only through its passes', () => {
    const s = game(3, { site: 'mountain' });
    run(s, 4, () => ({ yaw: 0, pitch: 0, fire: false }));
    expect(s.drones.length).toBeGreaterThan(0);
    for (const d of game3Bearings()) expect(d).toBeLessThan(0.3);
  });
  /** How far each drone of a fresh wave is from the nearest pass, in radians. */
  function game3Bearings(): number[] {
    const s = game(3, { site: 'mountain' });
    while (!s.drones.length) step(s, { yaw: 0, pitch: 0, fire: false }, DT);
    return s.drones.map((d) =>
      Math.min(
        ...SITES.mountain.passes!.map((p) => {
          const a = Math.atan2(d.pos.x, d.pos.z) - p;
          return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        }),
      ),
    );
  }

  it('can be held everywhere by a perfect aim, with either kit', () => {
    for (const site of SITE_IDS)
      for (const role of ['aa', 'cuav'] as const)
        expect(run(game(2, { site, role }), 600).over, `${site} ${role}`).toEqual({ won: true });
  }, 60_000);

  it('pays more for the harder ones', () => {
    expect(conditionBonus({ time: 'day', weather: 'clear', site: 'rooftop' })).toBeGreaterThan(1);
  });
});

describe('daily challenge', () => {
  it('is the same all day and differs between days', () => {
    expect(daily('2026-12-25')).toEqual(daily('2026-12-25'));
    const month = Array.from({ length: 30 }, (_, i) => daily(`2026-11-${String(i + 1).padStart(2, '0')}`));
    expect(new Set(month.map((d) => d.seed)).size).toBe(30);
    expect(new Set(month.map((d) => d.setup.role)).size).toBe(2);
    expect(new Set(month.map((d) => d.setup.site)).size).toBe(3);
  });

  it('sends the same drones however you shoot', () => {
    const first = (fire: boolean) => {
      const s = game(9);
      let i = 0;
      // hold a shot into the ground, or not, until wave 1 appears
      while (!s.drones.length) step(s, { yaw: 0, pitch: -0.2, fire: fire && i++ % 2 === 0 }, DT);
      return s.drones.map((d) => [d.type, d.pos.x, d.pos.z, d.delay]);
    };
    expect(first(true)).toEqual(first(false));
  });

  it('accepts only real dates from links', () => {
    expect(isDay('2026-12-25')).toBe(true);
    for (const v of ['2026-13-40', 'today', '', null]) expect(isDay(v)).toBe(false);
  });
});

describe('unlocks', () => {
  it('needs the XP and the right kit', () => {
    expect(upgradeFor('flak', 'aa', 1799)).toBeNull();
    expect(upgradeFor('flak', 'aa', 1800)?.id).toBe('flak');
    expect(upgradeFor('flak', 'cuav', 9999)).toBeNull();
    expect(tracerFor('green', 0)).toBe(TRACERS[0]);
  });

  it('changes that game only', () => {
    const before = JSON.stringify([GUN, KIT]);
    for (const u of UPGRADES) {
      const s = newGame(1, { ...DEFAULT_SETUP, role: u.role }, u);
      expect(JSON.stringify([s.gun, s.kit]), u.id).not.toBe(before);
    }
    expect(JSON.stringify([GUN, KIT])).toBe(before);
  });

  it('names what an XP gain unlocked', () => {
    expect(newlyUnlocked(100, 160)).toEqual([
      'Cooler barrels (AA gunner)',
      'Extra cells (counter-drone)',
      'cyan tracers',
    ]);
    expect(newlyUnlocked(160, 170)).toEqual([]);
  });
});

describe('saving the new modes', () => {
  const now = new Date('2026-12-25T10:00:00Z');
  const base: GunnerResult = {
    mode: 'daily',
    day: '2026-12-25',
    site: 'rooftop',
    siteName: 'City rooftop',
    role: 'cuav',
    time: 'night',
    weather: 'fog',
    bonus: 1.58,
    seed: 7,
    won: true,
    cleared: 5,
    wave: 5,
    points: 5000,
    accuracy: 0.5,
    down: 40,
    passed: 1,
    shots: 90,
    decoys: 0,
    hp: 80,
  };
  beforeEach(() => {
    localStorage.clear();
    _resetCareer();
  });

  it('pays the daily bonus once, and only on the day itself', () => {
    const xp = gunnerXp(base);
    expect(addGunnerRun(base, now)).toMatchObject({ firstDaily: true, xp: xp + DAILY_XP });
    expect(addGunnerRun(base, now)).toMatchObject({ firstDaily: false, xp });
    expect(addGunnerRun({ ...base, day: '2026-12-24' }, now)).toMatchObject({ firstDaily: false, xp });
  });

  it('keeps bests apart by mission and day, and survives the database', () => {
    const { run: saved } = addGunnerRun(base, now);
    addGunnerRun({ ...base, mode: 'survival', day: undefined, points: 90000, wave: 11, cleared: 10, won: false }, now);
    expect(bestPoints(base)).toBe(5000);
    expect(bestPoints({ role: 'cuav', mode: 'survival' })).toBe(90000);
    expect(bestPoints({ role: 'cuav', mode: 'swarm' })).toBe(0);
    expect(fromRow(toRow(saved))).toEqual({ ...saved, synced: true });
    expect(saved.labels).toMatchObject({ scenario: 'Daily 2026-12-25 · night, fog', asset: 'City rooftop' });
  });
});
