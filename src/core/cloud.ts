// Online accounts (optional): sign in with Google, or with a link or code sent by email, and sync the
// career. Switched on only when the build has a Supabase project address and publishable key
// (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local). That key is meant to be public:
// row-level security (supabase/schema.sql) lets each player read and write only their own rows.
// The Supabase library loads only when accounts are switched on, so other builds never download it.
import {
  GUEST,
  activeId,
  deleteSlot,
  emptyStats,
  leaveSlot,
  markSynced,
  mergeRemote,
  moveGuestTo,
  onCareer,
  setActive,
  setName,
  summary,
  unsynced,
  type Run,
  type RunSettings,
  type RunStats,
} from './career';
import { isGrade } from './records';
import { load, remove, save } from './storage';

export interface CloudUser {
  id: string;
  email: string | null;
}

/** A row of the `runs` table (see supabase/schema.sql). */
export interface RunRow {
  id: string;
  mode: string;
  kind: string;
  tier: number | null;
  scenario: string;
  asset: string;
  posture: string;
  settings: Record<string, unknown>;
  seed: number | null;
  grades: { defence: string | null; strike: string | null };
  score: number | null;
  xp: number;
  stats: Record<string, unknown>;
  created_at: string;
}

/** The few server calls the game makes. supabaseBackend() implements them; tests pass a fake. */
export interface Backend {
  session(): Promise<CloudUser | null>;
  onAuth(fn: (event: string, user: CloudUser | null) => void): void;
  google(redirectTo: string): Promise<void>;
  emailLink(email: string, redirectTo: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  push(rows: RunRow[]): Promise<void>;
  pull(limit: number): Promise<RunRow[]>;
  /** the best run of each campaign mission, however old: progress is read from these */
  missions(): Promise<RunRow[]>;
  totals(): Promise<{ battles: number; xp: number }>;
  profile(): Promise<{ display_name: string } | null>;
  saveProfile(id: string, name: string): Promise<void>;
  deleteAccount(): Promise<void>;
}

export interface CloudState {
  /** this build has a Supabase project to sign in to */
  configured: boolean;
  /** a development build without one: the sign-in screen is shown greyed out, for layout work */
  preview: boolean;
  /** the sign-in library has loaded and checked for a session */
  ready: boolean;
  user: CloudUser | null;
  syncing: boolean;
  online: boolean;
  /** the last problem, in words for the player */
  error: string | null;
  lastSync: string | null;
}

const ENV_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const ENV_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const PULL_LIMIT = 1000;
const BATCH = 100;
const MOVE_KEY = 'move-guest';

const st: CloudState = {
  configured: false,
  preview: false,
  ready: false,
  user: null,
  syncing: false,
  online: true,
  error: null,
  lastSync: null,
};
const listeners = new Set<(s: CloudState) => void>();
const setUp = new Set<string>(); // accounts already merged on this page load
let backend: Backend | null = null;
let connecting: Promise<boolean> | null = null;
let makeBackend: () => Promise<Backend> = () => supabaseBackend(ENV_URL, ENV_KEY);
let flushing: Promise<void> | null = null;
let flushAgain = false;
let retryTimer = 0;
let wired = false;
// each kind of problem is set and cleared by its own job, so a good download never hides a failed upload
type ErrKind = 'push' | 'pull' | 'profile' | 'load' | 'auth';
const errs: Partial<Record<ErrKind, string>> = {};
function setErr(k: ErrKind, msg: string | null): void {
  if (msg) errs[k] = msg;
  else delete errs[k];
  st.error = errs.push ?? errs.auth ?? errs.pull ?? errs.profile ?? errs.load ?? null;
}

export const cloudState = (): Readonly<CloudState> => st;

export function onCloud(fn: (s: CloudState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(): void {
  for (const f of listeners) f(st);
}

// ---------- rows <-> runs ----------
export function toRow(r: Run): RunRow {
  return {
    id: r.id,
    mode: r.mode,
    kind: r.kind,
    tier: r.tier,
    scenario: r.scenario,
    asset: r.asset,
    posture: r.posture,
    settings: { ...r.settings },
    seed: r.seed,
    grades: { defence: r.defence, strike: r.strike },
    score: r.score,
    xp: r.xp,
    stats: { ...r.stats, labels: r.labels, pb: r.pb, ...(r.legacy ? { legacy: true } : {}) },
    created_at: r.at,
  };
}

const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Reads a row back into a history entry; anything this version cannot show (a future mode) is skipped. */
export function fromRow(row: RunRow): Run | null {
  if (!row || typeof row.id !== 'string' || Number.isNaN(Date.parse(row.created_at))) return null;
  const command = row.mode === 'command' && ['full', 'drill', 'theatre'].includes(row.kind);
  if (!command && !(row.mode === 'gunner' && row.kind === 'gunner')) return null;
  const { labels, pb, legacy, ...rest } = row.stats && typeof row.stats === 'object' ? row.stats : {};
  const lb = (labels && typeof labels === 'object' ? labels : {}) as Record<string, unknown>;
  const p = (pb && typeof pb === 'object' ? pb : {}) as Record<string, unknown>;
  const settings: RunSettings = {};
  for (const [k, v] of Object.entries(row.settings && typeof row.settings === 'object' ? row.settings : {}))
    if (typeof v === 'string' || typeof v === 'boolean') settings[k] = v;
  const g = row.grades && typeof row.grades === 'object' ? row.grades : { defence: null, strike: null };
  const stats: RunStats = { ...emptyStats() };
  for (const k of Object.keys(stats) as (keyof RunStats)[]) {
    const v = rest[k];
    if (k === 'empty') stats.empty = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
    else if (typeof v === 'number' && Number.isFinite(v)) (stats as unknown as Record<string, number | null>)[k] = v;
  }
  for (const k of ['points', 'wave', 'accuracy'] as const) {
    const v = rest[k];
    if (typeof v === 'number' && Number.isFinite(v)) stats[k] = v;
  }
  const scenario = str(row.scenario),
    asset = str(row.asset),
    posture = str(row.posture);
  return {
    id: row.id,
    at: new Date(row.created_at).toISOString(),
    mode: command ? 'command' : 'gunner',
    kind: row.kind as Run['kind'],
    tier: numOrNull(row.tier),
    scenario,
    asset,
    posture,
    labels: { scenario: str(lb.scenario, scenario), asset: str(lb.asset, asset), posture: str(lb.posture, posture) },
    settings,
    seed: numOrNull(row.seed),
    defence: isGrade(g.defence) ? g.defence : null,
    strike: isGrade(g.strike) ? g.strike : null,
    score: numOrNull(row.score),
    xp: Math.max(0, Math.round(Number(row.xp) || 0)),
    pb: { defence: p.defence === true, strike: p.strike === true },
    stats,
    synced: true,
    ...(legacy === true ? { legacy: true } : {}),
  };
}

// ---------- the Supabase side ----------
async function supabaseBackend(url: string, key: string): Promise<Backend> {
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, key, {
    auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
  });
  const who = (s: { user: { id: string; email?: string | null } } | null): CloudUser | null =>
    s ? { id: s.user.id, email: s.user.email ?? null } : null;
  // every call answers { data, error }: turn the error into a throw
  const ok = <R extends { error: Error | null }>(r: R): R => {
    if (r.error) throw r.error;
    return r;
  };
  return {
    async session() {
      const { data } = await sb.auth.getSession();
      return who(data.session);
    },
    onAuth(fn) {
      sb.auth.onAuthStateChange((event, session) => fn(event, who(session)));
    },
    async google(redirectTo) {
      ok(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } }));
    },
    async emailLink(email, redirectTo) {
      ok(await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: true } }));
    },
    async verifyCode(email, token) {
      ok(await sb.auth.verifyOtp({ email, token, type: 'email' }));
    },
    async signOut() {
      await sb.auth.signOut({ scope: 'local' }); // this device only
    },
    async push(rows) {
      // insert-or-skip by id, so a retried upload never duplicates a battle
      ok(await sb.from('runs').upsert(rows, { onConflict: 'id', ignoreDuplicates: true }));
    },
    async pull(limit) {
      return (ok(await sb.from('runs').select('*').order('created_at', { ascending: false }).limit(limit)).data ??
        []) as RunRow[];
    },
    async missions() {
      return (ok(await sb.rpc('my_missions')).data ?? []) as RunRow[];
    },
    async totals() {
      const d = ok(await sb.rpc('my_totals')).data as
        { battles: number; xp: number }[] | { battles: number; xp: number } | null;
      const r = Array.isArray(d) ? d[0] : d;
      return { battles: Number(r?.battles) || 0, xp: Number(r?.xp) || 0 };
    },
    async profile() {
      return ok(await sb.from('profiles').select('display_name').maybeSingle()).data;
    },
    async saveProfile(id, name) {
      ok(await sb.from('profiles').upsert({ id, display_name: name }));
    },
    async deleteAccount() {
      ok(await sb.rpc('delete_my_account')); // removes the user; their profile and battles go with it
      await sb.auth.signOut({ scope: 'local' });
    },
  };
}

// ---------- start-up ----------
/** Starts accounts if this build has them; otherwise everything stays on the device as a guest. */
export async function initCloud(opts: { backend?: Backend; env?: { url: string; key: string } } = {}): Promise<void> {
  const url = opts.env?.url ?? ENV_URL,
    key = opts.env?.key ?? ENV_KEY;
  if (opts.backend) {
    const b = opts.backend;
    makeBackend = () => Promise.resolve(b);
  } else makeBackend = () => supabaseBackend(url, key);
  st.configured = !!opts.backend || !!(url && key);
  st.preview = !st.configured && import.meta.env.DEV;
  st.online = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!wired) {
    wired = true;
    addEventListener('online', () => {
      st.online = true;
      emit();
      if (st.configured) void connect().then(() => flush());
    });
    addEventListener('offline', () => {
      st.online = false;
      emit();
    });
    onCareer((e) => {
      if (e.type === 'run') void flush();
    });
  }
  if (!st.configured) {
    setActive(GUEST); // a build without accounts always plays as the guest
    st.ready = true;
    emit();
    return;
  }
  // until the library answers, the last account's saved history stays on screen (and offline battles
  // keep going into it, to upload later)
  if (!(await connect())) {
    setErr('load', st.online ? 'Sign-in could not load. Your battles are still saved on this device.' : null);
    st.ready = true;
    emit();
  }
}

/** Loads the library and checks for a session. False when it could not load (offline, blocked). */
function connect(): Promise<boolean> {
  if (backend) return Promise.resolve(true);
  connecting ??= (async () => {
    try {
      const b = await makeBackend();
      backend = b;
      b.onAuth((event, user) => {
        setTimeout(() => void onAuth(event, user), 0); // never call back into auth from inside its own callback
      });
      const user = await b.session().catch(() => null);
      setErr('load', null);
      await onAuth('INITIAL_SESSION', user);
      cleanAuthUrl();
      st.ready = true;
      emit();
      return true;
    } catch {
      return false;
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

async function onAuth(_event: string, user: CloudUser | null): Promise<void> {
  if (!user) {
    const was = activeId();
    if (was !== GUEST) leaveSlot(was); // battles still waiting to upload stay for next time
    if (st.user) setUp.delete(st.user.id);
    st.user = null;
    for (const k of ['push', 'pull', 'profile'] as const) setErr(k, null);
    emit();
    return;
  }
  if (st.user?.id !== user.id) setErr('auth', null);
  st.user = user;
  setActive(user.id);
  emit();
  if (!setUp.has(user.id)) {
    setUp.add(user.id);
    if (takeMoveChoice()) moveGuestTo(user.id);
    await syncProfile(user.id);
    await pull(user.id);
  }
  await flush();
}

// ---------- syncing ----------
async function syncProfile(uid: string): Promise<void> {
  if (!backend || !st.online) return;
  try {
    const p = await backend.profile();
    if (p?.display_name) setName(p.display_name, uid);
    else await backend.saveProfile(uid, summary(uid).name);
    setErr('profile', null);
  } catch {
    setErr('profile', 'Could not reach your profile. It will retry.');
    emit();
  }
}

async function pull(uid: string): Promise<void> {
  if (!backend || !st.online || st.user?.id !== uid) return;
  try {
    const [rows, missions, totals] = await Promise.all([
      backend.pull(PULL_LIMIT),
      backend.missions(),
      backend.totals(),
    ]);
    if (st.user?.id !== uid) return;
    mergeRemote(
      uid,
      [...rows, ...missions].map(fromRow).filter((r): r is Run => !!r),
      totals,
    );
    st.lastSync = new Date().toISOString();
    setErr('pull', null);
  } catch {
    setErr('pull', 'Could not download your history. It will retry.');
    scheduleRetry();
  }
  emit();
}

/**
 * Uploads battles waiting on this device. Safe to call any time: one upload runs at once, and a call that
 * arrives mid-upload makes it go round again, so a battle saved in that moment is never left behind.
 */
export function flush(): Promise<void> {
  if (flushing) {
    flushAgain = true;
    return flushing;
  }
  flushing = (async () => {
    try {
      do {
        flushAgain = false;
        await doFlush();
      } while (flushAgain && !errs.push);
    } finally {
      flushing = null; // same tick as the last check: no gap for a new battle to slip through
    }
  })();
  return flushing;
}

async function doFlush(): Promise<void> {
  const u = st.user;
  if (!backend || !u || !st.online) return;
  for (let guard = 0; guard < 50; guard++) {
    const batch = unsynced(u.id).slice(0, BATCH);
    if (!batch.length || st.user?.id !== u.id) break;
    st.syncing = true;
    emit();
    try {
      await backend.push(batch.map(toRow));
      markSynced(
        u.id,
        batch.map((r) => r.id),
      );
      st.lastSync = new Date().toISOString();
      setErr('push', null);
    } catch {
      setErr('push', 'Upload failed. Your battles are safe on this device and will upload later.');
      scheduleRetry();
      break;
    }
  }
  st.syncing = false;
  emit();
}

function scheduleRetry(): void {
  clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => {
    if (st.user) void flush().then(() => st.user && pull(st.user.id));
  }, 30_000);
}

/** Uploads what is waiting, then downloads anything played on other devices. */
export async function syncNow(): Promise<void> {
  const u = st.user;
  if (!u) return;
  await flush();
  await pull(u.id);
}

// ---------- signing in and out ----------
const returnTo = () => location.origin + location.pathname;

function need(): Backend {
  if (!backend) throw new Error('Sign-in is not available right now. Check your connection and try again.');
  return backend;
}

/** Remembers, across the trip to the sign-in page, whether the guest's battles should move to the account. */
function rememberMoveChoice(move: boolean): void {
  save(MOVE_KEY, 1, { move, at: Date.now() });
}
function takeMoveChoice(): boolean {
  const c = load<{ move: boolean; at: number } | null>(MOVE_KEY, 1, null);
  remove(MOVE_KEY);
  return !!c?.move && Date.now() - c.at < 3_600_000;
}

export async function signInWithGoogle(moveGuest: boolean): Promise<void> {
  const b = need();
  rememberMoveChoice(moveGuest);
  await b.google(returnTo()); // the page goes to Google and comes back signed in
}

export async function sendEmailLink(email: string, moveGuest: boolean): Promise<void> {
  const b = need();
  rememberMoveChoice(moveGuest);
  await b.emailLink(email.trim(), returnTo());
}

export async function verifyEmailCode(email: string, code: string, moveGuest: boolean): Promise<void> {
  const b = need();
  rememberMoveChoice(moveGuest);
  await b.verifyCode(email.trim(), code.replace(/\s+/g, ''));
}

export async function signOut(): Promise<void> {
  const u = st.user;
  if (!backend || !u) return;
  await flush().catch(() => {});
  await backend.signOut();
  if (st.user?.id === u.id) await onAuth('SIGNED_OUT', null); // the event may not come while offline
}

/** Deletes the account and everything of it, online and on this device. */
export async function deleteAccount(): Promise<void> {
  const u = st.user,
    b = need();
  if (!u) throw new Error('You are not signed in.');
  await b.deleteAccount();
  setUp.delete(u.id);
  deleteSlot(u.id);
  st.user = null;
  emit();
}

/** Renames the player here and, when signed in, online. */
export async function saveName(name: string): Promise<string> {
  const n = setName(name);
  const u = st.user;
  if (backend && u) {
    try {
      await backend.saveProfile(u.id, n);
      setErr('profile', null);
    } catch {
      setErr('profile', 'The new name is saved on this device; it could not reach your account.');
      emit();
    }
  }
  return n;
}

/** Strips sign-in leftovers from the address bar, and reports a sign-in that was cancelled or failed. */
function cleanAuthUrl(): void {
  const u = new URL(location.href);
  const keys = ['code', 'error', 'error_code', 'error_description'];
  const hashAuth = /(^|[#&])(access_token|error)=/.test(u.hash);
  if (!keys.some((k) => u.searchParams.has(k)) && !hashAuth) return;
  const why = u.searchParams.get('error_description') ?? new URLSearchParams(u.hash.slice(1)).get('error_description');
  keys.forEach((k) => u.searchParams.delete(k));
  if (hashAuth) u.hash = '';
  history.replaceState(history.state, '', u.toString());
  if (why) {
    setErr('auth', `Sign-in did not finish: ${why}`);
    emit();
  }
}

/** Tests only. */
export function _resetCloud(): void {
  Object.assign(st, {
    configured: false,
    preview: false,
    ready: false,
    user: null,
    syncing: false,
    online: true,
    error: null,
    lastSync: null,
  });
  for (const k of Object.keys(errs) as ErrKind[]) delete errs[k];
  listeners.clear();
  setUp.clear();
  backend = null;
  connecting = null;
  flushing = null;
  flushAgain = false;
  clearTimeout(retryTimer);
  wired = false;
  makeBackend = () => supabaseBackend(ENV_URL, ENV_KEY);
}
