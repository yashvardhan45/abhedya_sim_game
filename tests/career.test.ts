// The career store: XP, ranks, bests, history entries, the first save format, and guest/account slots.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NAME,
  GUEST,
  MAX_RUNS,
  NO_FILTER,
  _resetCareer,
  activeId,
  cleanName,
  clearGuest,
  deleteSlot,
  filterRuns,
  leaveSlot,
  markSynced,
  mergeRemote,
  moveGuestTo,
  rankFor,
  runs,
  salvoXp,
  saveRun,
  setActive,
  setName,
  summary,
  unsynced,
  uuid,
  type Run,
} from '../src/core/career';
import { load, save } from '../src/core/storage';
import { addGame, drill, salvo } from './fixtures';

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

  it('credits the salvos of the first version for grades and difficulty', () => {
    expect(salvoXp(salvo())).toBe(95); // 30 for the battle + 50 for B + 15 for C
    expect(salvoXp(salvo({ scenario: 'us', asset: 'base', posture: 'thin', defence: 'F', strike: 'F' }))).toBe(74);
  });
});

describe('history entries', () => {
  it('keeps the history newest first even if the clock was set back', () => {
    saveRun(salvo({ defence: 'A' }, new Date('2026-12-25T10:00:00Z')));
    saveRun(salvo({ defence: 'C' }, new Date('2026-12-20T10:00:00Z')));
    saveRun(salvo({ defence: 'B' }, new Date('2026-12-22T10:00:00Z')));
    expect(runs().map((r) => r.defence)).toEqual(['A', 'B', 'C']);
  });

  it('reports a rank-up', () => {
    expect(saveRun(salvo({ xp: 130 })).rankUp).toBe(false);
    expect(saveRun(salvo({ xp: 45 }))).toMatchObject({
      rankUp: true,
      before: 130,
      after: 175,
      rank: { name: 'OPERATOR' },
    });
  });

  it('keeps XP when old battles are trimmed', () => {
    const old: Run[] = Array.from({ length: MAX_RUNS }, (_, i) => ({
      ...drill(0, 20, new Date(Date.UTC(2026, 0, 1, 0, i))),
      id: `old-${i}`,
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
          xpBase: 0,
          battlesBase: 0,
          pulledAt: null,
        },
      },
    });
    _resetCareer();
    const before = summary();
    saveRun(drill(0, 20));
    const after = summary();
    expect(runs()).toHaveLength(MAX_RUNS);
    expect(after.battles).toBe(before.battles + 1);
    expect(after.xp).toBe(before.xp + 20);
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
    expect(load('records', 1, null)).toBeNull();
  });

  it('filters by part of the game and by date', () => {
    const now = new Date('2026-12-25T12:00:00');
    addGame({}, new Date('2026-12-25T09:00:00'));
    addGame({ front: 'm1', stars: 2 }, new Date('2026-12-24T09:00:00'));
    saveRun(salvo({}, new Date('2026-12-10T09:00:00')));
    const count = (f: object) => filterRuns(runs(), { ...NO_FILTER, ...f }, now).length;
    expect(count({})).toBe(3);
    for (const part of ['campaign', 'free', 'old']) expect(count({ part }), part).toBe(1);
    expect(count({ part: 'range' })).toBe(0);
    expect(count({ period: 'day' })).toBe(1);
    expect(count({ period: 'week' })).toBe(2);
    expect(summary()).toMatchObject({ battles: 3, missions: 1, free: 1, range: 0 });
  });
});

describe('guest and account slots', () => {
  it('guest battles move into an account; signing out keeps only what never uploaded', () => {
    setName('Ace');
    saveRun(salvo());
    saveRun(salvo({ defence: 'A' }));
    expect(moveGuestTo('u1')).toBe(2);
    expect(runs(GUEST)).toHaveLength(0);
    setActive('u1');
    expect(summary()).toMatchObject({ name: 'Ace', battles: 2, pending: 2, guest: false });
    markSynced('u1', [runs()[0].id]);
    expect(unsynced('u1')).toHaveLength(1);
    leaveSlot('u1');
    expect(activeId()).toBe(GUEST);
    expect(runs('u1')).toHaveLength(1); // waits on this device for the next sign-in
    expect(runs('u1')[0].synced).toBe(false);
  });

  it("merging the server's copy marks uploads done and keeps XP exact", () => {
    setActive('u1');
    const mine = saveRun(salvo()).run;
    const other: Run = {
      ...salvo({ defence: 'A', id: 'other' }, new Date('2026-12-01T10:00:00Z')),
      xp: 100,
      pb: { defence: false, strike: false },
      synced: true,
    };
    mergeRemote('u1', [{ ...mine, synced: true }, other], { battles: 7, xp: 900 });
    expect(runs().every((r) => r.synced)).toBe(true);
    expect(runs().map((r) => r.id)).toEqual([mine.id, 'other']);
    expect(summary()).toMatchObject({ battles: 7, xp: 900, pending: 0 });
  });

  it('deleting an account forgets it; clearing the guest keeps the name', () => {
    setActive('u1');
    saveRun(salvo());
    deleteSlot('u1');
    expect(activeId()).toBe(GUEST);
    expect(runs('u1')).toHaveLength(0);
    setName('Ace');
    saveRun(salvo());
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
