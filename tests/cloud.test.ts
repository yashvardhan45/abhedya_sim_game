// Online accounts against a fake server: sign-in, moving guest battles, uploads, offline queueing,
// sign-out, account deletion, and converting rows. The real Supabase calls are not exercised here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GUEST,
  MAX_RUNS,
  _resetCareer,
  activeId,
  addTheatreRun,
  saveRun,
  missionStars,
  runs,
  setName,
  summary,
  unsynced,
} from '../src/core/career';
import {
  _resetCloud,
  cloudState,
  deleteAccount,
  fromRow,
  initCloud,
  saveName,
  signOut,
  toRow,
  verifyEmailCode,
  type Backend,
  type CloudUser,
  type RunRow,
} from '../src/core/cloud';
import { save } from '../src/core/storage';
import { drill, salvo } from './fixtures';

const NO_ENV = { url: '', key: '' };

function fakeServer(start: CloudUser | null = null) {
  let user = start;
  let authFn: ((e: string, u: CloudUser | null) => void) | null = null;
  const s = {
    rows: [] as RunRow[],
    profile: null as { display_name: string } | null,
    down: false, // pretend the network is gone
    pushes: 0,
  };
  const b: Backend = {
    async session() {
      return user;
    },
    onAuth(fn) {
      authFn = fn;
    },
    async google() {},
    async emailLink() {
      if (s.down) throw new Error('Failed to fetch');
    },
    async verifyCode(email, code) {
      if (code !== '123456') throw new Error('Token has expired or is invalid');
      user = { id: 'u1', email };
      authFn?.('SIGNED_IN', user);
    },
    async signOut() {
      user = null;
      authFn?.('SIGNED_OUT', null);
    },
    async push(rows) {
      s.pushes++;
      if (s.down) throw new Error('Failed to fetch');
      for (const r of rows) if (!s.rows.some((x) => x.id === r.id)) s.rows.push(structuredClone(r));
    },
    async pull(limit) {
      if (s.down) throw new Error('Failed to fetch');
      return [...s.rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
    },
    // the same rule as my_missions() in schema.sql
    async missions() {
      const best = new Map<string, RunRow>();
      for (const r of s.rows) {
        if (r.kind !== 'theatre' || r.asset !== 'campaign') continue;
        const had = best.get(r.scenario);
        if (!had || Number(r.stats.points) > Number(had.stats.points)) best.set(r.scenario, r);
      }
      return [...best.values()];
    },
    async totals() {
      return { battles: s.rows.length, xp: s.rows.reduce((a, r) => a + r.xp, 0) };
    },
    async profile() {
      return s.profile;
    },
    async saveProfile(_id, name) {
      s.profile = { display_name: name };
    },
    async deleteAccount() {
      s.rows = [];
      s.profile = null;
      user = null;
      authFn?.('SIGNED_OUT', null);
    },
  };
  return { s, b };
}

beforeEach(() => {
  localStorage.clear();
  _resetCareer();
  _resetCloud();
});
afterEach(() => vi.useRealTimers());

describe('accounts', () => {
  it('a build without a project stays a guest', async () => {
    await initCloud({ env: NO_ENV });
    expect(cloudState()).toMatchObject({ configured: false, ready: true, user: null });
    expect(activeId()).toBe(GUEST);
  });

  it('signing in with the emailed code moves guest battles in, uploads them and creates the profile', async () => {
    const { s, b } = fakeServer();
    setName('Ace');
    saveRun(salvo());
    saveRun(drill(2, 18));
    await initCloud({ backend: b });
    expect(cloudState()).toMatchObject({ configured: true, ready: true, user: null });
    await verifyEmailCode('ace@example.com', '123 456', true);
    await vi.waitFor(() => expect(s.rows).toHaveLength(2));
    await vi.waitFor(() => expect(unsynced('u1')).toHaveLength(0));
    expect(activeId()).toBe('u1');
    expect(cloudState().user?.email).toBe('ace@example.com');
    expect(runs(GUEST)).toHaveLength(0);
    expect(summary()).toMatchObject({ name: 'Ace', battles: 2, pending: 0 });
    expect(s.profile).toEqual({ display_name: 'Ace' });
  });

  it('can leave the guest battles on the device', async () => {
    const { b } = fakeServer();
    saveRun(salvo());
    await initCloud({ backend: b });
    await verifyEmailCode('ace@example.com', '123456', false);
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    expect(runs(GUEST)).toHaveLength(1);
    expect(runs('u1')).toHaveLength(0);
  });

  it('a wrong code is reported and nothing changes', async () => {
    const { b } = fakeServer();
    await initCloud({ backend: b });
    await expect(verifyEmailCode('ace@example.com', '000000', true)).rejects.toThrow(/expired or is invalid/);
    expect(activeId()).toBe(GUEST);
  });

  it('a session already on the device comes back on load without moving guest battles', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: 'ace@example.com' });
    s.profile = { display_name: 'Falcon' };
    saveRun(salvo()); // a guest battle on this device
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(summary().name).toBe('Falcon'));
    expect(activeId()).toBe('u1');
    expect(runs(GUEST)).toHaveLength(1);
  });

  it('battles fought offline wait, then upload when the connection returns', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(cloudState().ready).toBe(true));
    s.down = true;
    saveRun(salvo());
    await vi.waitFor(() => expect(cloudState().error).toMatch(/Upload failed/));
    expect(unsynced('u1')).toHaveLength(1);
    expect(s.rows).toHaveLength(0);
    s.down = false;
    dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(unsynced('u1')).toHaveLength(0));
    expect(s.rows).toHaveLength(1);
    expect(cloudState().error).toBeNull();
  });

  it('battles from other devices download, with exact XP', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    const elsewhere = { ...toRow({ ...saveRun(salvo({ defence: 'A' })).run }), id: 'from-phone' };
    localStorage.clear();
    _resetCareer();
    s.rows.push({ ...elsewhere, xp: 150 });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(runs('u1')).toHaveLength(1));
    expect(summary()).toMatchObject({ battles: 1, xp: 150 });
  });

  it('mission stars older than the battles downloaded still arrive, with exact XP', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    const mission = (front: string, stars: number, day: number) =>
      toRow(
        addTheatreRun(
          {
            seed: 7,
            front,
            frontName: front,
            budget: 'standard',
            budgetName: '',
            won: true,
            cleared: 3,
            shield: 93,
            down: 30,
            passed: 1,
            shots: 50,
            bonus: 0.6,
            stars,
          },
          new Date(Date.UTC(2026, 0, day)),
        ).run,
      );
    const old = [mission('m1', 3, 1), mission('m1', 1, 2), mission('m2', 2, 3)];
    const one = toRow(saveRun(salvo()).run);
    localStorage.clear();
    _resetCareer();
    const later = Array.from({ length: MAX_RUNS + 5 }, (_, i) => ({
      ...one,
      id: `later-${i}`,
      created_at: new Date(Date.UTC(2026, 1, 1, 0, i)).toISOString(),
    }));
    s.rows.push(...old, ...later);
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(cloudState().lastSync).not.toBeNull());
    expect(missionStars()).toEqual({ m1: 3, m2: 2 });
    expect(runs()).toHaveLength(MAX_RUNS + 2);
    expect(summary()).toMatchObject({ battles: s.rows.length, xp: s.rows.reduce((a, r) => a + r.xp, 0) });
  });

  it('signing out keeps only battles that never uploaded, and they upload at the next sign-in', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    saveRun(salvo());
    await vi.waitFor(() => expect(s.rows).toHaveLength(1));
    s.down = true;
    saveRun(salvo({ defence: 'A' })); // never reaches the server
    await vi.waitFor(() => expect(cloudState().error).toBeTruthy());
    await signOut();
    expect(activeId()).toBe(GUEST);
    expect(runs('u1')).toHaveLength(1);
    expect(runs('u1')[0].defence).toBe('A');
    s.down = false;
    await verifyEmailCode('ace@example.com', '123456', false);
    await vi.waitFor(() => expect(s.rows).toHaveLength(2));
  });

  it('deleting the account removes it online and on this device', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    saveRun(salvo());
    await vi.waitFor(() => expect(s.rows).toHaveLength(1));
    await deleteAccount();
    expect(s.rows).toHaveLength(0);
    expect(activeId()).toBe(GUEST);
    expect(runs('u1')).toHaveLength(0);
    expect(cloudState().user).toBeNull();
  });

  it('renaming saves here and online', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    expect(await saveName('  Night   Owl ')).toBe('Night Owl');
    expect(s.profile).toEqual({ display_name: 'Night Owl' });
  });

  it('a stale choice to move guest battles is ignored', async () => {
    const { b } = fakeServer({ id: 'u1', email: null });
    save('move-guest', 1, { move: true, at: Date.now() - 2 * 3_600_000 });
    saveRun(salvo());
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    expect(runs(GUEST)).toHaveLength(1);
  });
});

describe('rows', () => {
  it('a battle survives the trip to the server and back', () => {
    const run = saveRun(salvo()).run;
    const back = fromRow(structuredClone(toRow(run)));
    expect(back).toEqual({ ...run, synced: true });
  });

  it('skips rows this version cannot show, and tidies junk', () => {
    const row = toRow(saveRun(drill(1, 9)).run);
    expect(fromRow({ ...row, mode: 'gunner' })).toBeNull();
    expect(fromRow({ ...row, kind: 'survival' })).toBeNull();
    expect(fromRow({ ...row, created_at: 'not a date' })).toBeNull();
    const junk = fromRow({
      ...row,
      grades: { defence: 'Z', strike: 'A' },
      settings: { 'sim-asset': 'city', evil: { x: 1 } },
      xp: -5,
      stats: { shots: 'many', empty: [1, 'Akash'] },
    });
    expect(junk).toMatchObject({ defence: null, strike: 'A', xp: 0, settings: { 'sim-asset': 'city' } });
    expect(junk!.stats.shots).toBe(0);
    expect(junk!.stats.empty).toEqual(['Akash']);
  });
});
