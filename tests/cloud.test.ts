// Online accounts against a fake server: sign-in, moving guest battles, uploads, offline queueing,
// sign-out, account deletion, and converting rows. The real Supabase calls are not exercised here.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GUEST, _resetCareer, activeId, addRun, runs, setName, summary, unsynced } from '../src/core/career';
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
import { CITY, detail, drill } from './fixtures';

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
    async pull() {
      if (s.down) throw new Error('Failed to fetch');
      return [...s.rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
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
    addRun(detail(), CITY);
    addRun(drill(2, 18));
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
    addRun(detail(), CITY);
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
    addRun(detail(), CITY); // a guest battle on this device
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
    addRun(detail(), CITY);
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
    const elsewhere = { ...toRow({ ...addRun(detail({ defence: 'A' }), CITY).run }), id: 'from-phone' };
    localStorage.clear();
    _resetCareer();
    s.rows.push({ ...elsewhere, xp: 150 });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(runs('u1')).toHaveLength(1));
    expect(summary()).toMatchObject({ battles: 1, xp: 150 });
  });

  it('signing out keeps only battles that never uploaded, and they upload at the next sign-in', async () => {
    const { s, b } = fakeServer({ id: 'u1', email: null });
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    addRun(detail(), CITY);
    await vi.waitFor(() => expect(s.rows).toHaveLength(1));
    s.down = true;
    addRun(detail({ defence: 'A' }), CITY); // never reaches the server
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
    addRun(detail(), CITY);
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
    addRun(detail(), CITY);
    await initCloud({ backend: b });
    await vi.waitFor(() => expect(activeId()).toBe('u1'));
    expect(runs(GUEST)).toHaveLength(1);
  });
});

describe('rows', () => {
  it('a battle survives the trip to the server and back', () => {
    const run = addRun(detail(), CITY).run;
    const back = fromRow(structuredClone(toRow(run)));
    expect(back).toEqual({ ...run, synced: true });
  });

  it('skips rows this version cannot show, and tidies junk', () => {
    const row = toRow(addRun(drill(1, 9)).run);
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
