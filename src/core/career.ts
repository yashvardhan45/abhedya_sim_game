// The player's career: every battle, personal bests, XP and rank.
// Local-first: a finished battle is saved on this device straight away. Guests have one slot on the
// device; each signed-in account gets its own slot, a cache of its history plus battles still waiting
// to upload (cloud.ts does the syncing). Bests and XP survive trimming old battles from a slot.
import { load, remove, save } from './storage';
import { isGrade, type Grade } from './records';

export type GameMode = 'command' | 'gunner';
/** 'full' and 'drill' are the salvo battles of the game's first version: kept in the history, no longer played. */
export type RunKind = 'full' | 'drill' | 'gunner' | 'theatre';
/** How a gun range battle was set up ('gun-time', 'gun-weather', 'gun-day'), or an old salvo ('sim-…'). */
export type RunSettings = Record<string, string | boolean>;

export interface RunStats {
  /** defence score 0–1: the SHIELD % on the battle screen (salvos only) */
  shield: number | null;
  leak: number | null;
  passed: number;
  down: number;
  shots: number;
  decoys: number;
  bm: number | null;
  cm: number | null;
  dr: number | null;
  tgt: number | null;
  hits: number;
  crit: number;
  jets: number;
  jetsLost: number;
  craters: number;
  empty: string[];
  /** Gunner mode: points; campaign missions: stars, 0–3 */
  points?: number;
  /** Gunner mode: the wave reached; map defence: raids survived */
  wave?: number;
  accuracy?: number;
}

export interface Run {
  id: string;
  at: string;
  mode: GameMode;
  kind: RunKind;
  tier: number | null;
  scenario: string;
  asset: string;
  posture: string;
  /** names as the game showed them when the battle was fought */
  labels: { scenario: string; asset: string; posture: string };
  settings: RunSettings;
  seed: number | null;
  defence: Grade | null;
  strike: Grade | null;
  /** SHIELD % for a salvo, share of tracks stopped for a drill */
  score: number | null;
  xp: number;
  pb: { defence: boolean; strike: boolean };
  stats: RunStats;
  /** uploaded to the signed-in account (always false for guests) */
  synced: boolean;
  /** moved over from the first save format, which kept only grades and leakers */
  legacy?: boolean;
}

export interface Slot {
  name: string;
  /** newest first */
  runs: Run[];
  /** XP and battles no longer listed here (trimmed, or kept only online) */
  xpBase: number;
  battlesBase: number;
  pulledAt: string | null;
}

interface Store {
  active: string;
  slots: Record<string, Slot>;
}

export interface RankInfo {
  i: number;
  name: string;
  min: number;
  next: number | null;
  nextName: string | null;
  /** 0–1 through the current rank */
  progress: number;
}

export type CareerEvent = { type: 'run'; run: Run } | { type: 'change' };

export const GUEST = 'guest';
/** Shown until the player picks a name. Not a rank: it used to be "Commander", beside the rank of a recruit. */
export const DEFAULT_NAME = 'Player';
const OLD_DEFAULT = 'Commander'; // nobody can be called that any more
export const MAX_RUNS = 1000;
const KEY = 'career';
const VERSION = 1;

// ---------- XP and ranks ----------
export const RANKS: readonly { name: string; xp: number }[] = [
  { name: 'RECRUIT', xp: 0 },
  { name: 'OPERATOR', xp: 150 },
  { name: 'CONTROLLER', xp: 400 },
  { name: 'BATTERY CHIEF', xp: 900 },
  { name: 'SECTOR CHIEF', xp: 1800 },
  { name: 'COMMANDER', xp: 3500 },
  { name: 'MARSHAL', xp: 6500 },
  { name: 'ABHEDYA', xp: 12000 },
];

const BATTLE_XP = 30;
const DEF_XP: Record<Grade, number> = { A: 70, B: 50, C: 30, D: 15, F: 0 };
const STR_XP: Record<Grade, number> = { A: 30, B: 22, C: 15, D: 8, F: 0 };
const PATTERN_X: Record<string, number> = { raid: 1, mass: 1.15, ru: 1.25, ir: 1.4, ua: 1.6, us: 1.7 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** What a salvo from the first save format, which stored no XP, is worth: grades, times how hard it was. */
export function salvoXp(r: Pick<Run, 'scenario' | 'asset' | 'posture' | 'defence' | 'strike'>): number {
  const x = (PATTERN_X[r.scenario] ?? 1) * (r.asset === 'base' ? 1.1 : 1) * (r.posture === 'thin' ? 1.3 : 1);
  const base = BATTLE_XP + (r.defence ? DEF_XP[r.defence] : 0) + (r.strike ? STR_XP[r.strike] : 0);
  return Math.round((base * Math.round(clamp(x, 0.5, 3) * 20)) / 20);
}

export function rankFor(xp: number): RankInfo {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const min = RANKS[i].xp,
    next = RANKS[i + 1];
  return {
    i,
    name: RANKS[i].name,
    min,
    next: next?.xp ?? null,
    nextName: next?.name ?? null,
    progress: next ? clamp((xp - min) / (next.xp - min), 0, 1) : 1,
  };
}

// ---------- building runs ----------
export function uuid(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  // plain-http pages (a phone testing over the LAN) have no randomUUID; getRandomValues still works there
  const b = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const emptyStats = (): RunStats => ({
  shield: null,
  leak: null,
  passed: 0,
  down: 0,
  shots: 0,
  decoys: 0,
  bm: null,
  cm: null,
  dr: null,
  tgt: null,
  hits: 0,
  crit: 0,
  jets: 0,
  jetsLost: 0,
  craters: 0,
  empty: [],
});

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// ---------- the store ----------
let store: Store | null = null;
const subs = new Set<(e: CareerEvent) => void>();

// eslint-disable-next-line no-control-regex -- control characters are exactly what a display name must not keep
const NAME_JUNK = /[\u0000-\u001f\u007f<>]/g;

export function cleanName(s: string): string {
  const t = String(s ?? '')
    .replace(NAME_JUNK, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  return t && t !== OLD_DEFAULT ? t : DEFAULT_NAME;
}

function newSlot(name = DEFAULT_NAME): Slot {
  return { name, runs: [], xpBase: 0, battlesBase: 0, pulledAt: null };
}

const isRun = (r: unknown): r is Run =>
  !!r &&
  typeof (r as Run).id === 'string' &&
  typeof (r as Run).at === 'string' &&
  typeof (r as Run).xp === 'number' &&
  !!(r as Run).stats;

function normSlot(s: Partial<Slot> | undefined): Slot {
  return {
    name: cleanName(typeof s?.name === 'string' ? s.name : ''),
    runs: Array.isArray(s?.runs) ? s.runs.filter(isRun) : [],
    xpBase: Math.max(0, Number(s?.xpBase) || 0),
    battlesBase: Math.max(0, Number(s?.battlesBase) || 0),
    pulledAt: typeof s?.pulledAt === 'string' ? s.pulledAt : null,
  };
}

interface RunV1 {
  at: string;
  asset: string;
  size: string;
  posture: string;
  defence: Grade;
  strike: Grade | null;
  leak: number | null;
}
interface RecordsV1 {
  runs: RunV1[];
  /** per setup: its best grades, and how many battles it has seen */
  best: Record<string, { runs: number }>;
}

/** The first save format kept the last 50 salvos and counted them all per setup; carry both over. */
export function migrateV1(v1: RecordsV1): Slot {
  const slot = newSlot();
  const old = Array.isArray(v1?.runs) ? v1.runs : [];
  slot.runs = old
    .filter((r) => r && isGrade(r.defence) && typeof r.at === 'string')
    .map((r) => {
      const base = {
        kind: 'full' as const,
        scenario: String(r.size),
        asset: String(r.asset),
        posture: String(r.posture),
        settings: {},
        defence: r.defence,
        strike: isGrade(r.strike) ? r.strike : null,
        score: null,
      };
      return {
        ...base,
        id: uuid(),
        at: r.at,
        mode: 'command' as const,
        tier: null,
        labels: { scenario: base.scenario, asset: base.asset, posture: base.posture },
        seed: null,
        xp: salvoXp(base),
        pb: { defence: false, strike: false },
        stats: { ...emptyStats(), leak: num(r.leak) },
        synced: false,
        legacy: true,
      };
    });
  // bests also count salvos older than the 50 that were kept: credit those with the base battle XP
  const counted = Object.values(v1?.best ?? {}).reduce((a, b) => a + (Number(b?.runs) || 0), 0);
  slot.battlesBase = Math.max(0, counted - slot.runs.length);
  slot.xpBase = slot.battlesBase * BATTLE_XP;
  return slot;
}

function db(): Store {
  if (store) return store;
  const saved = load<Partial<Store> | null>(KEY, VERSION, null);
  const slots: Record<string, Slot> = {};
  if (saved?.slots && typeof saved.slots === 'object')
    for (const [id, s] of Object.entries(saved.slots)) slots[id] = normSlot(s);
  store = { active: typeof saved?.active === 'string' ? saved.active : GUEST, slots };
  if (!saved) {
    const v1 = load<RecordsV1 | null>('records', 1, null);
    if (v1) {
      store.slots[GUEST] = migrateV1(v1);
      persist();
      remove('records');
    }
  }
  return store;
}

function slotOf(id: string): Slot {
  const s = db();
  return (s.slots[id] ??= newSlot(id === GUEST ? DEFAULT_NAME : (s.slots[GUEST]?.name ?? DEFAULT_NAME)));
}

/** Drops the oldest battles past `max`, keeping their XP; a signed-in slot never drops one not yet uploaded. */
function trim(slot: Slot, guest: boolean, max = MAX_RUNS): void {
  if (slot.runs.length <= max) return;
  const keep: Run[] = [],
    stars = bestMissions(slot.runs); // campaign progress is read from these
  for (const [i, r] of slot.runs.entries()) {
    if (i < max || (!guest && !r.synced) || stars.get(r.scenario) === r) keep.push(r);
    else {
      slot.xpBase += r.xp;
      slot.battlesBase += 1;
    }
  }
  slot.runs = keep;
}

function persist(): void {
  const s = db();
  if (save(KEY, VERSION, s)) return;
  // storage is full: keep fewer old battles (bests and XP stay), then try once more
  for (const [id, sl] of Object.entries(s.slots)) trim(sl, id === GUEST, 300);
  save(KEY, VERSION, s);
}

function emit(e: CareerEvent): void {
  for (const f of subs) f(e);
}
const changed = () => {
  persist();
  emit({ type: 'change' });
};

export function onCareer(fn: (e: CareerEvent) => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}

export const activeId = () => db().active;
export const isGuest = () => db().active === GUEST;
export const runs = (id = activeId()): readonly Run[] => slotOf(id).runs;
export const guestRuns = (): number => db().slots[GUEST]?.runs.length ?? 0;

/** Switches whose career is shown: GUEST, or a signed-in account's id. */
export function setActive(id: string): void {
  const s = db();
  slotOf(id);
  if (s.active === id) return;
  s.active = id;
  changed();
}

export interface Summary {
  id: string;
  guest: boolean;
  name: string;
  /** the player has picked a name */
  named: boolean;
  xp: number;
  battles: number;
  missions: number;
  free: number;
  attack: number;
  range: number;
  /** battles not yet uploaded to the account */
  pending: number;
  rank: RankInfo;
}

export function summary(id = activeId()): Summary {
  const s = slotOf(id);
  const xp = s.xpBase + sum(s.runs.map((r) => r.xp));
  return {
    id,
    guest: id === GUEST,
    name: s.name,
    named: s.name !== DEFAULT_NAME,
    xp,
    battles: s.battlesBase + s.runs.length,
    missions: s.runs.filter((r) => partOf(r) === 'campaign').length,
    free: s.runs.filter((r) => partOf(r) === 'free').length,
    attack: s.runs.filter((r) => partOf(r) === 'attack').length,
    range: s.runs.filter((r) => partOf(r) === 'range').length,
    pending: id === GUEST ? 0 : s.runs.filter((r) => !r.synced).length,
    rank: rankFor(xp),
  };
}

/** Stores a finished battle in the active career and reports the rank it brought. */
export function saveRun(run: Run) {
  const s = db(),
    slot = slotOf(s.active),
    before = summary().xp;
  // newest first; normally it goes on top, but a clock that was set back must not scramble the history
  const at = slot.runs.findIndex((r) => r.at <= run.at);
  slot.runs.splice(at < 0 ? slot.runs.length : at, 0, run);
  trim(slot, s.active === GUEST);
  persist();
  emit({ type: 'run', run });
  const after = before + run.xp,
    rank = rankFor(after);
  return { run, xp: run.xp, before, after, rank, rankUp: rank.i > rankFor(before).i };
}

/** What a finished game on the gun range reports. */
export interface GunnerResult {
  seed: number;
  won: boolean;
  /** waves fully cleared, 0–5 */
  cleared: number;
  wave: number;
  points: number;
  /** 0–1 */
  accuracy: number;
  down: number;
  passed: number;
  shots: number;
  decoys: number;
  hp: number;
  mode: 'swarm' | 'survival' | 'daily';
  /** the date of a daily challenge, YYYY-MM-DD */
  day?: string;
  site: string;
  siteName: string;
  role: 'aa' | 'cuav';
  time: string;
  weather: string;
  /** score and XP multiplier for the conditions */
  bonus: number;
}

/** Best gun range score for one role and mode (they play too differently to compare), or for one day's challenge. */
export const bestPoints = (g: Pick<GunnerResult, 'role' | 'mode' | 'day'>, list: readonly Run[] = runs()): number =>
  list.reduce(
    (m, r) =>
      r.kind === 'gunner' && r.posture === g.role && r.scenario === g.mode && r.settings['gun-day'] === g.day
        ? Math.max(m, r.stats.points ?? 0)
        : m,
    0,
  );

/** Extra XP for the first try at today's challenge. */
export const DAILY_XP = 25;
export const utcDay = (now = new Date()): string => now.toISOString().slice(0, 10);

/**
 * 10 for playing, 8 a wave cleared (5 after the fifth, up to 25), 20 for winning, up to 20 for accuracy,
 * all times the conditions; 10 more for a new best score.
 */
export const gunnerXp = (r: Pick<GunnerResult, 'cleared' | 'won' | 'accuracy' | 'bonus'>, newBest = false): number =>
  Math.round(
    (10 +
      8 * clamp(r.cleared, 0, 5) +
      5 * clamp(r.cleared - 5, 0, 20) +
      (r.won ? 20 : 0) +
      clamp(r.accuracy, 0, 1) * 20) *
      clamp(r.bonus, 1, 2),
  ) + (newBest ? 10 : 0);

/** Stores a finished gun range game in the active career. */
export function addGunnerRun(g: GunnerResult, now = new Date(), id = uuid()) {
  const best = bestPoints(g);
  const firstDaily =
    g.mode === 'daily' &&
    g.day === utcDay(now) &&
    !runs().some((r) => r.kind === 'gunner' && r.settings['gun-day'] === g.day);
  const what = { swarm: 'Drone swarm', survival: 'Survival', daily: `Daily ${g.day ?? ''}` }[g.mode];
  const newBest = best > 0 && g.points > best;
  const tracks = g.down + g.passed;
  const run: Run = {
    id,
    at: now.toISOString(),
    mode: 'gunner',
    kind: 'gunner',
    tier: null,
    scenario: g.mode,
    asset: g.site,
    posture: g.role,
    labels: {
      scenario: `${what} · ${g.time}${g.weather === 'clear' ? '' : `, ${g.weather}`}`,
      asset: g.siteName,
      posture: g.role === 'aa' ? 'Twin autocannon' : 'Counter-drone kit',
    },
    settings: { 'gun-time': g.time, 'gun-weather': g.weather, ...(g.day ? { 'gun-day': g.day } : {}) },
    seed: g.seed,
    defence: null,
    strike: null,
    score: tracks ? Math.round((g.down / tracks) * 100) : 0,
    xp: gunnerXp(g, newBest) + (firstDaily ? DAILY_XP : 0),
    pb: { defence: newBest, strike: false },
    stats: {
      ...emptyStats(),
      down: g.down,
      passed: g.passed,
      shots: g.shots,
      decoys: g.decoys,
      points: g.points,
      wave: g.wave,
      accuracy: g.accuracy,
    },
    synced: false,
  };
  return { ...saveRun(run), newBest, best: Math.max(best, g.points), firstDaily };
}

/** What a finished campaign mission or free play game reports. */
export interface TheatreResult {
  seed: number;
  front: string;
  frontName: string;
  budget: string;
  budgetName: string;
  won: boolean;
  /** raids survived, 0–6 */
  cleared: number;
  /** weighted health of the cities, 0–100 */
  shield: number;
  down: number;
  passed: number;
  shots: number;
  /** XP multiplier for the front and budget */
  bonus: number;
  /** campaign missions only: stars earned, 0–3 */
  stars?: number;
}
/** The run with the most stars for each campaign mission. */
function bestMissions(list: readonly Run[]): Map<string, Run> {
  const best = new Map<string, Run>();
  for (const r of list)
    if (isMission(r) && (r.stats.points ?? 0) > (best.get(r.scenario)?.stats.points ?? 0)) best.set(r.scenario, r);
  return best;
}
export const isMission = (r: Pick<Run, 'kind' | 'asset'>): boolean => r.kind === 'theatre' && r.asset === 'campaign';
/** Campaign progress: the most stars earned in each mission. */
export const missionStars = (list: readonly Run[] = runs()): Record<string, number> =>
  Object.fromEntries([...bestMissions(list)].map(([id, r]) => [id, r.stats.points ?? 0]));
/** The salvo grades, on the health of the cities; a failed defence is always F. */
export const theatreGrade = (won: boolean, shield: number): Grade =>
  !won ? 'F' : shield >= 95 ? 'A' : shield >= 88 ? 'B' : shield >= 78 ? 'C' : 'D';
/** Best shield % held to the end of a front with one budget; 0 if never won. */
export const bestShield = (front: string, budget: string, list: readonly Run[] = runs()): number =>
  list.reduce(
    (m, r) =>
      r.kind === 'theatre' && r.scenario === front && r.posture === budget && r.defence !== 'F'
        ? Math.max(m, r.score ?? 0)
        : m,
    0,
  );
/** 10 for playing, 8 a raid survived, up to 60 for the grade, all times the front and budget; 15 more for a new best. */
export const theatreXp = (r: Pick<TheatreResult, 'won' | 'cleared' | 'shield' | 'bonus'>, newBest = false): number =>
  Math.round(
    (10 + 16 * clamp(r.cleared, 0, 3) + { A: 60, B: 45, C: 30, D: 15, F: 0 }[theatreGrade(r.won, r.shield)]) *
      clamp(r.bonus, 0.5, 3),
  ) + (newBest ? 15 : 0);

/** Stores a finished mission or free play game in the active career. */
export function addTheatreRun(t: TheatreResult, now = new Date(), id = uuid()) {
  const best = bestShield(t.front, t.budget),
    newBest = t.won && best > 0 && t.shield > best;
  const run: Run = {
    id,
    at: now.toISOString(),
    mode: 'command',
    kind: 'theatre',
    tier: null,
    scenario: t.front,
    asset: t.stars === undefined ? 'map' : 'campaign',
    posture: t.budget,
    labels: { scenario: t.frontName, asset: t.stars === undefined ? 'Defence' : 'Campaign', posture: t.budgetName },
    settings: {},
    seed: t.seed,
    defence: theatreGrade(t.won, t.shield),
    strike: null,
    score: t.shield,
    xp: theatreXp(t, newBest),
    pb: { defence: newBest, strike: false },
    stats: {
      ...emptyStats(),
      down: t.down,
      passed: t.passed,
      shots: t.shots,
      wave: t.cleared,
      ...(t.stars !== undefined && { points: t.stars }),
    },
    synced: false,
  };
  return { ...saveRun(run), newBest, best: t.won ? Math.max(best, t.shield) : best };
}

// ---------- attacking ----------
export interface AttackResult {
  seed: number;
  front: string;
  frontName: string;
  /** how strong the defender was, ending in '-red' so that it is never taken for a defence */
  budget: string;
  budgetName: string;
  won: boolean;
  /** the raid it ended in */
  raid: number;
  /** what is left of the defender's shield */
  shield: number;
  /** raiders that were stopped, and that got through */
  down: number;
  passed: number;
  /** what the defender fired */
  shots: number;
  bonus: number;
  /** the campaign's attack mission only: stars earned, 0–3 */
  stars?: number;
}
export const isAttack = (r: Pick<Run, 'kind' | 'asset'>): boolean => r.kind === 'theatre' && r.asset === 'red';
/** Did the player attack, in free play or in the campaign? The shield that is left is then the enemy's. */
export const attacked = (r: Pick<Run, 'kind' | 'posture'>): boolean =>
  r.kind === 'theatre' && r.posture.endsWith('-red');
/** The sooner the shield breaks, the better; a shield that held is always F. */
/** A for breaking the shield before the last raid; after that it counts how much of it is left. */
export const attackGrade = (won: boolean, raid: number, shield: number): Grade =>
  !won ? 'F' : raid < 3 ? 'A' : shield <= 40 ? 'B' : 'C';
/** Fewest raids needed to break a shield; 0 if it never broke. */
export const bestAttack = (front: string, budget: string, list: readonly Run[] = runs()): number =>
  list
    .filter((r) => attacked(r) && r.scenario === front && r.posture === budget && r.defence !== 'F')
    .reduce((m, r) => (m ? Math.min(m, r.stats.wave ?? m) : (r.stats.wave ?? 0)), 0);
/** 10 for playing, up to 48 for the damage done, up to 60 for the grade, all times the bonus; 15 more for a new best. */
export const attackXp = (r: Pick<AttackResult, 'won' | 'raid' | 'shield' | 'bonus'>, newBest = false): number =>
  Math.round(
    (10 +
      (r.won ? 48 : 8 * clamp(Math.floor((100 - r.shield) / 10), 0, 5)) +
      { A: 60, B: 45, C: 30, D: 15, F: 0 }[attackGrade(r.won, r.raid, r.shield)]) *
      clamp(r.bonus, 0.5, 3),
  ) + (newBest ? 15 : 0);

/** Stores a finished attack in the active career. */
export function addAttackRun(t: AttackResult, now = new Date(), id = uuid()) {
  const best = bestAttack(t.front, t.budget),
    newBest = t.won && best > 0 && t.raid < best;
  const run: Run = {
    id,
    at: now.toISOString(),
    mode: 'command',
    kind: 'theatre',
    tier: null,
    scenario: t.front,
    asset: t.stars === undefined ? 'red' : 'campaign',
    posture: t.budget,
    labels: { scenario: t.frontName, asset: t.stars === undefined ? 'Attack' : 'Campaign', posture: t.budgetName },
    settings: {},
    seed: t.seed,
    defence: attackGrade(t.won, t.raid, t.shield),
    strike: null,
    score: t.shield,
    xp: attackXp(t, newBest),
    pb: { defence: newBest, strike: false },
    stats: {
      ...emptyStats(),
      down: t.down,
      passed: t.passed,
      shots: t.shots,
      wave: t.raid,
      ...(t.stars !== undefined && { points: t.stars }),
    },
    synced: false,
  };
  return { ...saveRun(run), newBest };
}

/** Another tab or the gun's frame saved a battle: read storage again instead of overwriting it. */
function reload(): void {
  store = null;
  emit({ type: 'change' });
}

export function setName(name: string, id = activeId()): string {
  const slot = slotOf(id),
    n = cleanName(name);
  if (slot.name !== n) {
    slot.name = n;
    changed();
  }
  return n;
}

/** Moves the guest's battles into an account (they upload with the next sync). Returns how many moved. */
export function moveGuestTo(uid: string): number {
  const s = db(),
    g = s.slots[GUEST];
  if (!g?.runs.length || uid === GUEST) return 0;
  const u = slotOf(uid),
    have = new Set(u.runs.map((r) => r.id));
  const moved = g.runs.filter((r) => !have.has(r.id)).map((r) => ({ ...r, synced: false }));
  u.runs = [...moved, ...u.runs].sort((a, b) => b.at.localeCompare(a.at));
  s.slots[GUEST] = newSlot(g.name);
  trim(u, false);
  changed();
  return moved.length;
}

/**
 * Merges an account's battles from the server into its slot. `totals` (all battles online, which may be
 * more than were downloaded) keeps XP and the battle count exact.
 */
export function mergeRemote(
  uid: string,
  remote: Run[],
  totals?: { battles: number; xp: number },
  now = new Date(),
): void {
  const u = slotOf(uid),
    byId = new Map(u.runs.map((r) => [r.id, r]));
  for (const r of remote) {
    const mine = byId.get(r.id);
    if (mine) {
      mine.synced = true;
      continue;
    }
    byId.set(r.id, { ...r, synced: true });
  }
  u.runs = [...byId.values()].sort((a, b) => b.at.localeCompare(a.at));
  trim(u, false);
  if (totals) {
    const listed = u.runs.filter((r) => r.synced);
    u.xpBase = Math.max(0, totals.xp - sum(listed.map((r) => r.xp)));
    u.battlesBase = Math.max(0, totals.battles - listed.length);
  }
  u.pulledAt = now.toISOString();
  changed();
}

export const unsynced = (uid: string): Run[] => (uid === GUEST ? [] : slotOf(uid).runs.filter((r) => !r.synced));

export function markSynced(uid: string, ids: string[]): void {
  const set = new Set(ids);
  let n = 0;
  for (const r of slotOf(uid).runs) {
    if (!set.has(r.id) || r.synced) continue;
    r.synced = true;
    n++;
  }
  if (n) changed();
}

/** After signing out: forget the account's history on this device, except battles still waiting to upload. */
export function leaveSlot(uid: string): void {
  const s = db(),
    u = s.slots[uid];
  if (!u || uid === GUEST) return;
  const keep = u.runs.filter((r) => !r.synced);
  if (!keep.length) delete s.slots[uid];
  else {
    const rest = newSlot(u.name);
    rest.runs = keep;
    s.slots[uid] = rest;
  }
  if (s.active === uid) s.active = GUEST;
  changed();
}

/** After deleting the account: remove everything of it from this device. */
export function deleteSlot(uid: string): void {
  const s = db();
  if (uid === GUEST) return;
  delete s.slots[uid];
  if (s.active === uid) s.active = GUEST;
  changed();
}

/** Clears the guest history on this device (the name stays). */
export function clearGuest(): void {
  const s = db();
  s.slots[GUEST] = newSlot(s.slots[GUEST]?.name ?? DEFAULT_NAME);
  changed();
}

// ---------- browsing the history ----------
export type Part = 'campaign' | 'free' | 'attack' | 'range' | 'old';
/** Which part of the game a battle belongs to; 'old' are the salvos of the first version. */
export const partOf = (r: Pick<Run, 'kind' | 'asset'>): Part =>
  isMission(r)
    ? 'campaign'
    : isAttack(r)
      ? 'attack'
      : r.kind === 'theatre'
        ? 'free'
        : r.kind === 'gunner'
          ? 'range'
          : 'old';

export interface RunFilter {
  part: 'all' | Part;
  period: 'all' | 'day' | 'week' | 'month';
}
export const NO_FILTER: RunFilter = { part: 'all', period: 'all' };

export function filterRuns(list: readonly Run[], f: RunFilter, now = new Date()): Run[] {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const since = { all: 0, day: day.getTime(), week: now.getTime() - 7 * 864e5, month: now.getTime() - 30 * 864e5 }[
    f.period
  ];
  return list.filter((r) => (f.part === 'all' || partOf(r) === f.part) && (!since || Date.parse(r.at) >= since));
}

// ---------- wiring ----------
export function initCareer(): void {
  db(); // loads, and carries over the first save format
  addEventListener('storage', (e) => {
    if (e.key === 'scg:career') reload();
  });
  addEventListener('pageshow', (e) => {
    if (e.persisted) reload(); // brought back from the browser's page cache
  });
}

/** Tests only: forget the loaded store so the next call reads storage again. */
export function _resetCareer(): void {
  store = null;
  subs.clear();
}
