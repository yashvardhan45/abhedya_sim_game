// The career store: XP, ranks, bests, history entries, the first save format, and guest/account slots.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NAME,
  GUEST,
  MAX_RUNS,
  NO_FILTER,
  PRESET,
  _resetCareer,
  activeId,
  addRun,
  bests,
  challenge,
  cleanName,
  clearGuest,
  deleteSlot,
  filterRuns,
  leaveSlot,
  markSynced,
  mergeRemote,
  moveGuestTo,
  rankFor,
  runFromDetail,
  runs,
  setActive,
  setName,
  summary,
  unsynced,
  uuid,
  xpFor,
  type Run,
} from '../src/core/career';
import { load, save } from '../src/core/storage';
import { SIM } from '../src/legacy/sim';
import { CITY, detail, drill } from './fixtures';

beforeEach(() => {
  localStorage.clear();
  _resetCareer();
});

describe('XP and ranks', () => {
  it('ranks climb with XP', () => {
    expect(rankFor(0)).toMatchObject({ i: 0, name: 'RECRUIT', next: 150, nextName: 'OPERATOR', progress: 0 });
    expect(rankFor(149).name).toBe('RECRUIT');
    expect(rankFor(150)).toMatchObject({ name: 'OPERATOR', progress: 0 });
    expect(rankFor(275).progress).toBeCloseTo(0.5);
    expect(rankFor(99999)).toMatchObject({ name: 'ABHEDYA', next: null, progress: 1 });
  });

  it('rewards grades and the challenge, and maxing the shield never pays', () => {
    const run = (o: Partial<Run>) => ({
      kind: 'full' as const,
      scenario: 'raid',
      asset: 'city',
      posture: 'full',
      settings: CITY,
      defence: 'B' as const,
      strike: 'C' as const,
      score: 90,
      ...o,
    });
    expect(challenge(run({}))).toBe(1);
    expect(xpFor(run({}))).toBe(95); // 30 for the battle + 50 for B + 15 for C
    const maxed = run({ defence: 'A', strike: 'A', settings: { 'sim-bmd': '4', 'sim-sam': '4', 'sim-cuas': '4' } });
    expect(challenge(maxed)).toBe(0.6);
    expect(xpFor(maxed)).toBeLessThan(xpFor(run({})));
    const hard = run({
      scenario: 'us',
      asset: 'base',
      posture: 'thin',
      defence: 'F',
      strike: 'F',
      settings: { 'sim-bmd': '0.5', 'sim-sam': '1.5', 'sim-cuas': '2' },
    });
    expect(challenge(hard)).toBe(2.45); // 1.7 pattern × 1.1 airbase × 1.3 thin magazines
    expect(xpFor(hard)).toBe(74);
    expect(xpFor(run({}), { defence: true, strike: true })).toBe(95 + 20 + 10);
    expect(xpFor({ ...run({}), kind: 'drill', score: 85 })).toBe(19);
  });

  it("uses the same shield presets as the sim's PRESET button", () => {
    SIM.init();
    const asset = document.getElementById('sim-asset') as HTMLSelectElement;
    for (const k of Object.keys(PRESET)) {
      asset.value = k;
      asset.dispatchEvent(new Event('change'));
      const sliders = ['sim-bmd', 'sim-sam', 'sim-cuas'].map((id) =>
        Number((document.getElementById(id) as HTMLInputElement).value),
      );
      expect(sliders, k).toEqual(PRESET[k]);
    }
  });
});

describe('history entries', () => {
  it('a salvo keeps its grades, numbers, setup and seed', () => {
    const r = runFromDetail(detail(), { ...CITY, 'sim-speed': '1' }, new Date('2026-12-25T10:00:00Z'), 'x');
    expect(r).toMatchObject({
      id: 'x',
      at: '2026-12-25T10:00:00.000Z',
      mode: 'command',
      kind: 'full',
      tier: null,
      scenario: 'raid',
      asset: 'city',
      defence: 'B',
      strike: 'C',
      score: 90,
      seed: 12,
      labels: { scenario: 'Raid (baseline)', asset: 'CITY' },
    });
    expect(r.stats).toMatchObject({ shield: 0.9, leak: 2, shots: 40, decoys: 2, tgt: 4, hits: 1, empty: ['Akash'] });
    expect(r.settings['sim-bmd']).toBe('2');
  });

  it('a drill records the share of tracks it stopped', () => {
    const r = runFromDetail(drill(5, 15), {}, new Date(), 'd');
    expect(r).toMatchObject({ kind: 'drill', tier: 3, defence: null, strike: null, score: 75 });
    expect(r.stats.shield).toBeNull();
  });

  it('the first salvo sets the best quietly; a better grade is flagged and earns a bonus', () => {
    const first = addRun(detail({ defence: 'C' }), CITY);
    expect(first.best).toEqual({ defence: 'C', strike: 'C', runs: 1 });
    expect(first.improved).toEqual({ defence: false, strike: false });
    const second = addRun(detail({ defence: 'A', strike: 'D' }), CITY);
    expect(second.improved).toEqual({ defence: true, strike: false });
    expect(second.best).toEqual({ defence: 'A', strike: 'C', runs: 2 });
    expect(second.run.xp).toBe(30 + 70 + 8 + 20);
    expect(second.xp.before).toBe(first.run.xp);
    expect(second.xp.after).toBe(first.run.xp + second.run.xp);
    expect(runs().map((r) => r.defence)).toEqual(['A', 'C']); // newest first
  });

  it('keeps the history newest first even if the clock was set back', () => {
    addRun(detail({ defence: 'A' }), CITY, new Date('2026-12-25T10:00:00Z'));
    addRun(detail({ defence: 'C' }), CITY, new Date('2026-12-20T10:00:00Z'));
    addRun(detail({ defence: 'B' }), CITY, new Date('2026-12-22T10:00:00Z'));
    expect(runs().map((r) => r.defence)).toEqual(['A', 'B', 'C']);
  });

  it('drills join the history but not the bests', () => {
    const res = addRun(drill(0, 20));
    expect(res.best).toBeNull();
    expect(bests()).toEqual({});
    expect(summary()).toMatchObject({ battles: 1, drills: 1, salvos: 0, xp: 20 });
  });

  it('reports a rank-up', () => {
    let res = addRun(detail({ defence: 'A', strike: 'A' }), CITY); // 130 XP
    expect(res.rankUp).toBe(false);
    res = addRun(detail({ defence: 'D', strike: 'F' }), CITY); // +45 → 175
    expect(res.rankUp).toBe(true);
    expect(res.rank.name).toBe('OPERATOR');
  });

  it('keeps bests and XP when old battles are trimmed', () => {
    const old: Run[] = Array.from({ length: MAX_RUNS }, (_, i) => ({
      ...runFromDetail(drill(0, 20), {}, new Date(Date.UTC(2026, 0, 1, 0, i)), `old-${i}`),
      xp: 20,
      pb: { defence: false, strike: false },
      synced: false,
    })).reverse();
    save('career', 1, {
      active: GUEST,
      slots: {
        [GUEST]: {
          name: 'Ace',
          runs: old,
          best: { 'city|raid|full': { defence: 'A', strike: 'B', runs: 4 } },
          xpBase: 0,
          battlesBase: 0,
          pulledAt: null,
        },
      },
    });
    _resetCareer();
    const before = summary();
    addRun(drill(0, 20));
    const after = summary();
    expect(runs()).toHaveLength(MAX_RUNS);
    expect(after.battles).toBe(before.battles + 1);
    expect(after.xp).toBe(before.xp + 20);
    expect(bests()['city|raid|full'].defence).toBe('A');
    expect(runs().some((r) => r.id === 'old-0')).toBe(false); // the oldest went
  });

  it('carries over the first save format', () => {
    save('records', 1, {
      runs: [
        {
          at: '2026-12-20T10:00:00.000Z',
          asset: 'city',
          size: 'raid',
          posture: 'full',
          defence: 'A',
          strike: 'B',
          leak: 1,
        },
      ],
      best: { 'city|raid|full': { defence: 'A', strike: 'B', runs: 3 } },
    });
    _resetCareer();
    const list = runs();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ legacy: true, defence: 'A', strike: 'B', scenario: 'raid' });
    expect(list[0].stats.leak).toBe(1);
    expect(summary()).toMatchObject({ battles: 3, xp: list[0].xp + 2 * 30 });
    expect(bests()['city|raid|full']).toEqual({ defence: 'A', strike: 'B', runs: 3 });
    expect(load('records', 1, null)).toBeNull();
  });

  it('filters by kind, pattern, place and date', () => {
    const now = new Date('2026-12-25T12:00:00');
    addRun(detail(), CITY, new Date('2026-12-25T09:00:00'));
    addRun(detail({ size: 'ru', asset: 'base' }), {}, new Date('2026-12-10T09:00:00'));
    addRun(drill(1, 9), {}, new Date('2026-12-24T09:00:00'));
    const all = runs();
    expect(filterRuns(all, NO_FILTER, now)).toHaveLength(3);
    expect(filterRuns(all, { ...NO_FILTER, kind: 'drill' }, now)).toHaveLength(1);
    expect(filterRuns(all, { ...NO_FILTER, scenario: 'ru' }, now)).toHaveLength(1);
    expect(filterRuns(all, { ...NO_FILTER, asset: 'city' }, now)).toHaveLength(2);
    expect(filterRuns(all, { ...NO_FILTER, period: 'day' }, now)).toHaveLength(1);
    expect(filterRuns(all, { ...NO_FILTER, period: 'week' }, now)).toHaveLength(2);
  });
});

describe('guest and account slots', () => {
  it('guest battles move into an account; signing out keeps only what never uploaded', () => {
    setName('Ace');
    addRun(detail(), CITY);
    addRun(detail({ defence: 'A' }), CITY);
    expect(moveGuestTo('u1')).toBe(2);
    expect(runs(GUEST)).toHaveLength(0);
    setActive('u1');
    expect(summary()).toMatchObject({ name: 'Ace', battles: 2, pending: 2, guest: false });
    expect(bests()['city|raid|full'].defence).toBe('A');
    markSynced('u1', [runs()[0].id]);
    expect(unsynced('u1')).toHaveLength(1);
    leaveSlot('u1');
    expect(activeId()).toBe(GUEST);
    expect(runs('u1')).toHaveLength(1); // waits on this device for the next sign-in
    expect(runs('u1')[0].synced).toBe(false);
  });

  it("merging the server's copy marks uploads done and keeps XP exact", () => {
    setActive('u1');
    const mine = addRun(detail(), CITY).run;
    const other: Run = {
      ...runFromDetail(detail({ defence: 'A' }), CITY, new Date('2026-12-01T10:00:00Z'), 'other'),
      xp: 100,
      pb: { defence: false, strike: false },
      synced: true,
    };
    mergeRemote('u1', [{ ...mine, synced: true }, other], { battles: 7, xp: 900 });
    expect(runs().every((r) => r.synced)).toBe(true);
    expect(runs().map((r) => r.id)).toEqual([mine.id, 'other']);
    expect(summary()).toMatchObject({ battles: 7, xp: 900, pending: 0 });
    expect(bests()['city|raid|full']).toMatchObject({ defence: 'A', runs: 2 });
  });

  it('deleting an account forgets it; clearing the guest keeps the name', () => {
    setActive('u1');
    addRun(detail(), CITY);
    deleteSlot('u1');
    expect(activeId()).toBe(GUEST);
    expect(runs('u1')).toHaveLength(0);
    setName('Ace');
    addRun(detail(), CITY);
    clearGuest();
    expect(summary()).toMatchObject({ name: 'Ace', battles: 0, xp: 0 });
  });

  it('cleans display names and makes v4 ids', () => {
    expect(cleanName('  Ace\u0007  <of> spades ')).toBe('Ace of spades');
    expect(cleanName('   ')).toBe(DEFAULT_NAME);
    expect(cleanName('x'.repeat(40))).toHaveLength(24);
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
