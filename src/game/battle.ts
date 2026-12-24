// The battle screen: briefing room → full-window battle → debrief.
// The sim keeps its own markup. Entering a battle moves its canvas and live panels into this
// full-window layout; leaving puts each one back exactly where it was.
import { SIM } from '../legacy/sim';
import { COL, STAGES } from '../legacy/data';
import { switchTab } from '../legacy/app';
import { persistSettings } from '../core/settings';
import type { RecordSaved, SimCompleteDetail } from '../core/records';
import { ambient, isMuted, play, setFrame, setIntensity, setMuted, setSpeed as setSoundSpeed, unlock } from './audio';
import { createFeedback, type Feedback, type FxEvent } from './feedback';
import { renderDebrief } from './debrief';

export type BattleMode = 'full' | 'drill';

interface TierSnap {
  n: number;
  left: number;
  cap: number;
  inf: boolean;
  deg: number;
  roe: string;
  dark: boolean;
  c: string;
}
interface Snap {
  running: boolean;
  done: boolean;
  paused: boolean;
  mode: string;
  tier?: number;
  T: number;
  clock: string;
  stage: number;
  act: number;
  def: number;
  grade: string;
  leak: number;
  down: number;
  inbound: number;
  passed: number;
  tgt: number;
  tiers: TierSnap[];
  asset: string;
  pattern: string;
  base: boolean;
  dmg: { hits: number; crit: number; jets: number; craters: number };
  jets: number;
  speed: number;
  vx0: number;
  vx1: number;
  ax: number;
}

// Sim elements that move into the battle layout (each has a matching data-slot below).
const MOVE = [
  'sim-stage',
  'sim-status',
  'sim-actions',
  'sim-roe',
  'view-btns',
  'sim-mags',
  'sim-score',
  'sim-legend',
  'sim-log',
];
const SPEEDS = ['0.5', '1', '2', '4'];
const ACTS = ['cap', 'dark', 'ew', 'now'];
const TIER_NAME = ['', 'ABM', 'S-400', 'MRSAM', 'QRSAM', 'SHORAD'];
const KEYS = 'Esc pause · 1–4 commander actions · [ ] speed · C camera · F full screen · M sound · I intel';
const GRADE_C: Record<string, string> = { A: COL.gr, B: COL.gr, C: COL.ye, D: COL.or, F: COL.cr };

const $ = (id: string) => document.getElementById(id);
const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const snap = () => SIM.snap() as Snap | null;

let root: HTMLElement;
let fb: Feedback;
let active = false;
let mode: BattleMode = 'full';
let tier = 1;
let pushed = false; // we added a history entry, so Back leaves the battle
let popout = false; // running in a window opened by "New window"
let scrollY = 0;
let afterExit: (() => void) | null = null;
let unsub: (() => void) | null = null;
let hudTimer = 0;
let debriefTimer = 0;
let detail: SimCompleteDetail | null = null;
let saved: RecordSaved | null = null;
let rotateDismissed = false;
const marks = new Map<HTMLElement, Comment>();
const portraitPhone = matchMedia('(orientation: portrait) and (max-width: 760px)');

// ---------- URL: ?battle=full | ?battle=drill&tier=3 (&win=1 in a pop-out) ----------
export function parseBattleParam(search = location.search): { mode: BattleMode; tier: number; win: boolean } | null {
  const q = new URLSearchParams(search),
    b = q.get('battle');
  if (b !== 'full' && b !== 'drill') return null;
  return { mode: b, tier: Math.min(5, Math.max(1, Math.round(Number(q.get('tier'))) || 1)), win: q.get('win') === '1' };
}
function battleUrl(m: BattleMode, t: number, win = false): string {
  const u = new URL(location.href);
  u.hash = '';
  u.searchParams.set('battle', m);
  if (m === 'drill') u.searchParams.set('tier', String(t));
  else u.searchParams.delete('tier');
  if (win) u.searchParams.set('win', '1');
  else u.searchParams.delete('win');
  return u.toString();
}
function cleanUrl(): string {
  const u = new URL(location.href);
  ['battle', 'tier', 'win'].forEach((k) => u.searchParams.delete(k));
  return u.toString();
}

// ---------- markup ----------
function template(): string {
  const stages = STAGES.map(
    (s, i) => `<li data-i="${i}" style="--c:${s.c}"><span>0${i + 1}</span>${esc(s.k)}</li>`,
  ).join('');
  const speeds = SPEEDS.map((v) => `<button class="bt-btn" data-speed="${v}" aria-pressed="false">${v}×</button>`).join(
    '',
  );
  const ammo = [1, 2, 3, 4, 5]
    .map(
      (n) =>
        `<div class="bt-am" data-n="${n}"><span class="t">T${n}</span><span class="nm">${TIER_NAME[n]}</span><span class="bar"><i></i></span><span class="v"></span></div>`,
    )
    .join('');
  return `
  <header class="bt-top">
    <button class="bt-btn" data-cmd="menu" aria-label="Pause and open the menu" title="Menu (Esc)">◀<span class="bt-lbl">&nbsp;MENU</span></button>
    <div class="bt-id"><div class="bt-brand">ABHEDYA</div><div class="bt-scn" id="bt-scn"></div></div>
    <ol class="bt-stages" aria-label="Battle stages">${stages}</ol>
    <div class="bt-status" data-slot="sim-status"></div>
    <div class="bt-tools">
      <button class="bt-btn bt-cam bt-cam-top" data-cmd="cam" aria-label="Camera view, tap to change" title="Camera (C)"><small>CAMERA</small><b>AUTO</b></button>
      <div class="bt-speed" role="group" aria-label="Battle speed">${speeds}</div>
      <button class="bt-btn bt-speed-cycle" data-cmd="speed" aria-label="Battle speed, tap to change"></button>
      <button class="bt-btn bt-ico" data-cmd="pause" aria-label="Pause" title="Pause (Esc)">⏸</button>
      <button class="bt-btn bt-ico" data-cmd="sound" title="Sound (M)"></button>
      <button class="bt-btn bt-ico" data-cmd="full" aria-label="Full screen" title="Full screen (F)">⛶</button>
      <button class="bt-btn" data-cmd="intel" aria-expanded="false" aria-controls="bt-intel" title="Intel panel (I)">☰<span class="bt-lbl">&nbsp;INTEL</span></button>
    </div>
  </header>
  <div class="bt-main">
    <div class="bt-stage">
      <div class="bt-canvas-slot" data-slot="sim-stage"></div>
      <div class="bt-flash" aria-hidden="true"></div>
      <div class="bt-banner" aria-hidden="true"></div>
      <div class="bt-right">
        <div class="bt-hud" aria-hidden="true">
          <div class="bt-shield"><span>SHIELD</span><b data-h="def">100%</b><i data-h="grade">A</i></div>
          <div class="bt-counts"><span><em data-h="leakLbl">LEAKERS</em> <b data-h="leak">0</b></span><span>DOWN <b data-h="down">0</b></span><span>INBOUND <b data-h="in">0</b></span></div>
          <div class="bt-asset" data-h="asset"></div>
          <div class="bt-ammo">${ammo}</div>
        </div>
        <div class="bt-feed" aria-hidden="true"></div>
      </div>
      <div class="bt-rotate" id="bt-rotate" hidden>
        <div class="bt-phone" aria-hidden="true"></div>
        <p>Turn your phone sideways for the full battle view.</p>
        <button class="bt-big" data-cmd="upright">Play upright</button>
      </div>
    </div>
    <aside class="bt-intel" id="bt-intel" aria-label="Intel">
      <div class="bt-tabs" role="tablist">
        <button role="tab" data-pane="mags" aria-selected="true">MAGAZINES</button>
        <button role="tab" data-pane="score" aria-selected="false">SCORE</button>
        <button role="tab" data-pane="log" aria-selected="false">LOG</button>
      </div>
      <div class="bt-pane" data-pane="mags" role="tabpanel"><div data-slot="sim-mags"></div></div>
      <div class="bt-pane" data-pane="score" role="tabpanel" hidden><div data-slot="sim-score"></div><div class="bt-legend" data-slot="sim-legend"></div></div>
      <div class="bt-pane" data-pane="log" role="tabpanel" hidden><div class="bt-logslot" data-slot="sim-log"></div></div>
    </aside>
  </div>
  <footer class="bt-bottom">
    <div class="bt-actions" data-slot="sim-actions"></div>
    <div class="bt-rules" data-slot="sim-roe"></div>
    <button class="bt-btn bt-cam" data-cmd="cam" aria-label="Camera view, tap to change" title="Camera (C)"><small>CAMERA</small><b>AUTO</b></button>
    <div class="bt-view" data-slot="view-btns" hidden></div>
  </footer>
  <div class="bt-layer" id="bt-ready" role="dialog" aria-modal="true" aria-labelledby="bt-ready-h" hidden></div>
  <div class="bt-layer" id="bt-menu" role="dialog" aria-modal="true" aria-labelledby="bt-menu-h" hidden></div>
  <div class="bt-layer" id="bt-debrief" role="dialog" aria-modal="true" aria-labelledby="bt-debrief-h" hidden></div>`;
}

// ---------- enter / leave ----------
export function enterBattle(m: BattleMode, t = 1, opts: { push?: boolean; ready?: boolean } = {}): void {
  if (active || !root) return;
  active = true;
  mode = m;
  tier = t;
  if ($('tab-sim')?.classList.contains('hidden')) switchTab('sim');
  scrollY = window.scrollY;
  for (const id of MOVE) {
    const el = $(id),
      slot = root.querySelector(`[data-slot="${id}"]`);
    if (!el || !slot) continue;
    const mark = document.createComment(`battle:${id}`);
    el.before(mark);
    marks.set(el, mark);
    slot.append(el);
  }
  document.body.classList.add('in-battle');
  root.hidden = false;
  root.classList.toggle('drill', m === 'drill');
  root.classList.toggle('intel-open', window.innerWidth >= 1280);
  SIM.setFill(true);
  unsub = SIM.onFx(onFx);
  syncSpeed();
  syncSound();
  syncFull();
  syncIntel();
  syncCam();
  hudTimer = window.setInterval(updateHud, 250);
  if (opts.push) {
    history.pushState({ abhedya: 'battle' }, '', battleUrl(m, t));
    pushed = true;
  }
  root.focus({ preventScroll: true });
  if (opts.ready) showReady();
  else launch();
}

function launch(): void {
  unlock();
  hideLayers();
  fb.clear();
  detail = null;
  saved = null;
  clearTimeout(debriefTimer);
  SIM.start(mode, mode === 'drill' ? tier : undefined);
  if (!snap()?.running) {
    // the sim refused to start (Monte Carlo trials still running): go back to the briefing
    requestExit();
    return;
  }
  ($('bt-scn') as HTMLElement).textContent = scenarioLabel();
  updateHud();
  checkRotate();
}

function requestExit(after?: () => void): void {
  afterExit = after ?? null;
  if (popout) return closePopout();
  if (pushed && history.state?.abhedya === 'battle') {
    history.back(); // the popstate handler finishes the exit
    return;
  }
  exitBattle();
  if (parseBattleParam()) history.replaceState(null, '', cleanUrl());
}

function closePopout(): void {
  try {
    window.opener?.focus();
  } catch {
    /* opener gone or cross-origin */
  }
  window.close();
  // a window the browser won't close just falls back to its own briefing room
  setTimeout(() => {
    if (window.closed) return;
    popout = false;
    exitBattle();
    history.replaceState(null, '', cleanUrl());
  }, 200);
}

export function exitBattle(): void {
  if (!active) return;
  active = false;
  pushed = false;
  if (snap()?.running) SIM.reset(); // leaving mid-battle abandons the run
  clearInterval(hudTimer);
  clearTimeout(debriefTimer);
  unsub?.();
  unsub = null;
  fb.clear();
  hideLayers();
  ($('bt-rotate') as HTMLElement).hidden = true;
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  root.hidden = true;
  document.body.classList.remove('in-battle');
  for (const [el, mark] of marks) mark.replaceWith(el);
  marks.clear();
  SIM.setFill(false);
  window.scrollTo(0, scrollY);
  const f = afterExit;
  afterExit = null;
  if (f) f();
  else $('sim-go')?.focus({ preventScroll: true });
}

export const isBattleActive = () => active;

// ---------- overlays ----------
function layers(): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('.bt-layer')];
}
function openLayerId(): string | null {
  return layers().find((l) => !l.hidden)?.id ?? null;
}
function openLayer(id: string): void {
  for (const l of layers()) l.hidden = l.id !== id;
  for (const sel of ['.bt-top', '.bt-main', '.bt-bottom']) root.querySelector(sel)?.setAttribute('inert', '');
  root.querySelector<HTMLElement>(`#${id} .bt-big`)?.focus({ preventScroll: true });
}
function hideLayers(): void {
  for (const l of layers()) l.hidden = true;
  for (const sel of ['.bt-top', '.bt-main', '.bt-bottom']) root.querySelector(sel)?.removeAttribute('inert');
}

function selText(id: string): string {
  return ($(id) as HTMLSelectElement | null)?.selectedOptions[0]?.textContent?.trim() ?? '';
}
function scenarioLabel(): string {
  const s = snap();
  return s ? `${s.asset} · ${s.pattern}${mode === 'drill' ? ` · TIER ${tier} DRILL` : ''}` : '';
}
const exitLabel = (quit = false) => (popout ? '✕ CLOSE WINDOW' : quit ? '◀ QUIT TO BRIEFING' : '◀ BRIEFING ROOM');

function showReady(): void {
  ($('bt-scn') as HTMLElement).textContent = [selText('sim-asset'), selText('sim-size').split(':')[0]]
    .filter(Boolean)
    .join(' · ');
  $('bt-ready')!.innerHTML = `<div class="bt-card cyber-panel">
    <div class="bt-kicker">${mode === 'drill' ? `TIER ${tier} DRILL` : 'INCOMING SALVO'}</div>
    <h2 id="bt-ready-h" class="bt-h">READY, COMMANDER?</h2>
    <dl class="bt-dl"><dt>DEFENDING</dt><dd>${esc(selText('sim-asset'))}</dd><dt>ATTACK</dt><dd>${esc(selText('sim-size'))}</dd><dt>MAGAZINES</dt><dd>${esc(selText('sim-posture'))}</dd></dl>
    <button class="bt-big primary" data-cmd="engage">▶ ENGAGE <small>${mode === 'drill' ? `only Tier ${tier} fires` : 'the salvo is already on its way'}</small></button>
    <button class="bt-big" data-cmd="brief">${exitLabel()}</button>
    <p class="bt-keys">${KEYS}</p></div>`;
  openLayer('bt-ready');
}

function openMenu(): void {
  const s = snap();
  if (s?.running) SIM.setPaused(true);
  const over = !!s?.done;
  $('bt-menu')!.innerHTML = `<div class="bt-card cyber-panel">
    <div class="bt-kicker">${esc(scenarioLabel())}${s?.running ? ` · ${esc(s.clock)}` : ''}</div>
    <h2 id="bt-menu-h" class="bt-h">${over ? 'BATTLE OVER' : 'PAUSED'}</h2>
    ${over && detail ? '<button class="bt-big primary" data-cmd="debrief">▤ AFTER-ACTION REPORT</button>' : '<button class="bt-big primary" data-cmd="resume">▶ RESUME <small>Esc</small></button>'}
    <button class="bt-big" data-cmd="retry">↻ RESTART <small>same setup, new random draw</small></button>
    <button class="bt-big" data-cmd="setup">⚙ CHANGE SETUP <small>back to the briefing room</small></button>
    <button class="bt-big" data-cmd="brief">${exitLabel(!over)}</button>
    <div class="bt-menu-opts"><button class="bt-btn" data-cmd="sound"></button>${document.fullscreenEnabled ? '<button class="bt-btn" data-cmd="full">⛶ FULL SCREEN</button>' : ''}</div>
    <p class="bt-keys">${KEYS}</p></div>`;
  syncSound();
  openLayer('bt-menu');
}

function resume(): void {
  hideLayers();
  if (!($('bt-rotate') as HTMLElement).hidden) return; // still waiting for the phone to turn
  SIM.setPaused(false);
}

function showDebrief(): void {
  if (!active || !detail) return;
  $('bt-debrief')!.innerHTML = renderDebrief(detail, saved, popout);
  openLayer('bt-debrief');
  const good = detail.mode === 'drill' || 'ABC'.includes(detail.defence);
  play(good ? 'win' : 'lose');
}

function checkRotate(): void {
  const el = $('bt-rotate') as HTMLElement,
    show = active && portraitPhone.matches && !rotateDismissed;
  if (show === !el.hidden) return;
  el.hidden = !show;
  if (!snap()?.running) return;
  if (show) SIM.setPaused(true);
  else if (!openLayerId()) SIM.setPaused(false);
}

function openSetup(): void {
  const d = $('sim-setup') as HTMLDetailsElement | null;
  if (!d) return;
  d.open = true;
  window.scrollTo({ top: d.getBoundingClientRect().top + window.scrollY - 80 });
  d.querySelector('summary')?.focus({ preventScroll: true });
}
function showReport(): void {
  const el = $('sim-summary');
  if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80 });
}

// ---------- toolbar ----------
function speedSelect(): HTMLSelectElement | null {
  return $('sim-speed') as HTMLSelectElement | null;
}
function setSpeed(v: string): void {
  const sel = speedSelect();
  if (!sel || !SPEEDS.includes(v)) return;
  if (sel.value !== v) {
    sel.value = v;
    sel.dispatchEvent(new Event('change', { bubbles: true })); // the sim and saved settings both follow
  }
  syncSpeed();
}
function stepSpeed(dir: number, wrap = false): void {
  const i = SPEEDS.indexOf(speedSelect()?.value ?? '1') + dir;
  setSpeed(SPEEDS[wrap ? (i + SPEEDS.length) % SPEEDS.length : Math.max(0, Math.min(SPEEDS.length - 1, i))]);
}
function syncSpeed(): void {
  const v = speedSelect()?.value ?? '1';
  root
    .querySelectorAll<HTMLElement>('[data-speed]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.speed === v)));
  const c = root.querySelector<HTMLElement>('[data-cmd="speed"]');
  if (c) c.textContent = `${v}×`;
}

function toggleSound(): void {
  setMuted(!isMuted());
  if (!isMuted()) {
    unlock();
    play('click');
    const s = snap();
    if (s?.running && !s.paused) ambient(true);
  }
  syncSound();
}
function syncSound(): void {
  const on = !isMuted();
  root.querySelectorAll<HTMLElement>('[data-cmd="sound"]').forEach((b) => {
    b.textContent = (on ? '🔊' : '🔇') + (b.closest('.bt-menu-opts') ? (on ? ' SOUND ON' : ' SOUND OFF') : '');
    b.setAttribute('aria-label', on ? 'Sound on, press to mute' : 'Sound off, press to unmute');
  });
}

async function toggleFull(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (matchMedia('(pointer: coarse)').matches) await o.lock?.('landscape').catch(() => {});
    }
  } catch {
    /* the browser said no: stay as we are */
  }
}
function syncFull(): void {
  root.querySelectorAll<HTMLElement>('.bt-top [data-cmd="full"]').forEach((b) => {
    b.hidden = !document.fullscreenEnabled;
    b.setAttribute('aria-pressed', String(!!document.fullscreenElement));
  });
}

function toggleIntel(): void {
  root.classList.toggle('intel-open');
  syncIntel();
}
function syncIntel(): void {
  root
    .querySelectorAll('[data-cmd="intel"]')
    .forEach((b) => b.setAttribute('aria-expanded', String(root.classList.contains('intel-open'))));
}
function showPane(p: string): void {
  root
    .querySelectorAll<HTMLElement>('[role="tab"]')
    .forEach((t) => t.setAttribute('aria-selected', String(t.dataset.pane === p)));
  root.querySelectorAll<HTMLElement>('.bt-pane').forEach((x) => (x.hidden = x.dataset.pane !== p));
  const log = $('sim-log');
  if (p === 'log' && log) log.scrollTop = log.scrollHeight;
}

// ---------- camera: one button cycles AUTO → DEFENCE → STRIKE → ALL ----------
function cycleCam(): void {
  const btns = [...document.querySelectorAll<HTMLElement>('#view-btns [data-v]')];
  if (!btns.length) return;
  const i = btns.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
  btns[(i + 1) % btns.length].click();
  syncCam();
}

function syncCam(): void {
  const on = document.querySelector('#view-btns [aria-pressed="true"]');
  for (const lbl of root.querySelectorAll('.bt-cam b')) lbl.textContent = on?.textContent ?? 'AUTO'; // bottom bar, or top bar on phones
}

// ---------- live HUD ----------
function updateHud(): void {
  const s = snap();
  if (!s || !active) return;
  const set = (k: string, v: string) => {
    const el = root.querySelector<HTMLElement>(`[data-h="${k}"]`);
    if (el && el.textContent !== v) el.textContent = v;
  };
  const drill = s.mode === 'drill';
  set('def', `${Math.round(s.def * 100)}%`);
  set('grade', s.grade);
  root.querySelector<HTMLElement>('[data-h="grade"]')!.style.color = GRADE_C[s.grade] ?? '#fff';
  set('leakLbl', drill ? 'PASSED' : 'LEAKERS');
  set('leak', String(drill ? s.passed : s.leak));
  root.querySelector('[data-h="leak"]')!.classList.toggle('bad', (drill ? s.passed : s.leak) > 0);
  set('down', String(s.down));
  set('in', String(s.inbound));
  const dmg = s.base
    ? `JETS LOST ${s.dmg.jets}/${s.jets} · RUNWAY ${s.dmg.craters >= 3 ? 'CLOSED' : 'OPEN'}`
    : `CITY IMPACTS ${s.dmg.hits} · CRITICAL ${s.dmg.crit}`;
  set('asset', drill ? 'TIER DRILL · misses pass inward' : s.stage >= 2 ? `${dmg} · TARGETS ${s.tgt}/7` : dmg);
  for (const t of s.tiers) {
    const row = root.querySelector<HTMLElement>(`.bt-am[data-n="${t.n}"]`);
    if (!row) continue;
    const f = t.cap ? t.left / t.cap : t.inf ? 1 : 0;
    const flag = t.dark
      ? 'DARK'
      : t.deg
        ? t.deg < 0.3
          ? 'BLIND'
          : 'HIT'
        : t.roe !== 'free'
          ? t.roe.toUpperCase()
          : '';
    const col = t.deg || t.dark ? COL.or : t.roe === 'hold' ? '#64748b' : f <= 0 && !t.inf ? COL.cr : t.c;
    row.style.setProperty('--c', col);
    row.classList.toggle('on', s.act === t.n);
    row.classList.toggle('flag', !!flag);
    (row.querySelector('.bar i') as HTMLElement).style.width = `${Math.round(f * 100)}%`;
    const nm = row.querySelector('.nm')!,
      v = row.querySelector('.v')!;
    const nmT = flag || TIER_NAME[t.n],
      vT = t.cap ? `${t.left}${t.inf ? '+∞' : ''}` : t.inf ? '∞' : '0';
    if (nm.textContent !== nmT) nm.textContent = nmT;
    if (v.textContent !== vT) v.textContent = vT;
  }
  root.querySelectorAll<HTMLElement>('.bt-stages li').forEach((li, i) => {
    li.classList.toggle('on', i === s.stage);
    li.classList.toggle('past', i < s.stage);
  });
  // sound: stereo follows the camera; the tension drone follows how full the sky is
  setFrame(s.vx0, s.vx1, s.ax);
  setSoundSpeed(s.speed);
  setIntensity(s.running && !s.paused ? Math.min(1, s.inbound / 22) * (s.stage === 0 ? 1 : 0.65) : 0);
}

function onFx(k: string, d: FxEvent): void {
  if (!active) return;
  fb.handle(k, d);
  if (k === 'end') {
    clearTimeout(debriefTimer);
    debriefTimer = window.setTimeout(showDebrief, 1100);
  }
  if (k === 'stage' || k === 'act' || k === 'pause' || k === 'kill' || k === 'leak') updateHud();
}

// ---------- pop-out window ----------
function popOut(): void {
  persistSettings(); // the new window reads the setup from saved settings
  const w = Math.min(1600, screen.availWidth - 40),
    h = Math.min(960, screen.availHeight - 60);
  const win = window.open(battleUrl('full', 1, true), 'abhedya-battle', `popup=yes,width=${w},height=${h}`);
  if (win) win.focus();
  else enterBattle('full', 1, { push: true }); // pop-ups blocked: play here instead
}

// ---------- wiring ----------
export function initBattle(): void {
  root = document.createElement('div');
  root.id = 'battle';
  root.className = 'battle';
  root.tabIndex = -1;
  root.hidden = true;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Battle screen');
  root.innerHTML = template();
  document.body.append(root);
  // we restore the briefing's scroll ourselves; the browser's own restore would undo "Full report"
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  fb = createFeedback(
    root.querySelector('.bt-stage') as HTMLElement,
    root.querySelector('.bt-feed') as HTMLElement,
    root.querySelector('.bt-banner') as HTMLElement,
    root.querySelector('.bt-flash') as HTMLElement,
  );

  // the briefing room's launch buttons now open the battle screen
  const go = $('sim-go'),
    drill = $('sim-drill'),
    pop = $('sim-popout');
  if (go) go.onclick = () => enterBattle('full', 1, { push: true });
  if (drill) drill.onclick = () => enterBattle('drill', SIM.tierFocus(), { push: true });
  if (pop) {
    const roomy = matchMedia('(pointer: fine) and (min-width: 1024px)');
    const sync = () => pop.classList.toggle('hidden', !roomy.matches);
    roomy.addEventListener?.('change', sync);
    sync();
    pop.onclick = popOut;
  }

  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-cmd],[data-speed],[role="tab"]');
    if (!b || !root.contains(b)) return;
    if (b.dataset.speed) return setSpeed(b.dataset.speed);
    if (b.getAttribute('role') === 'tab') return showPane(b.dataset.pane ?? 'mags');
    switch (b.dataset.cmd) {
      case 'menu':
      case 'pause':
        return openMenu();
      case 'resume':
        return resume();
      case 'retry':
      case 'engage':
        return launch();
      case 'setup':
        return requestExit(openSetup);
      case 'report':
        return requestExit(showReport);
      case 'brief':
        return requestExit();
      case 'career':
        return requestExit(() => switchTab('career'));
      case 'debrief':
        return showDebrief();
      case 'view':
        return hideLayers();
      case 'speed':
        return stepSpeed(1, true);
      case 'sound':
        return toggleSound();
      case 'full':
        return void toggleFull();
      case 'intel':
        return toggleIntel();
      case 'cam':
        return cycleCam();
      case 'upright':
        rotateDismissed = true;
        return checkRotate();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (!active || e.ctrlKey || e.metaKey || e.altKey) return;
    const open = openLayerId();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (open === 'bt-menu') resume();
      else if (open === 'bt-debrief') hideLayers();
      else if (!open) openMenu();
      return;
    }
    if (open) return; // menus use Tab and Enter like any dialog
    const k = e.key.toLowerCase();
    if (k === 'p') openMenu();
    else if (k >= '1' && k <= '4') SIM.act(ACTS[Number(k) - 1]);
    else if (k === 'f' && document.fullscreenEnabled) void toggleFull();
    else if (k === 'm') toggleSound();
    else if (k === 'i') toggleIntel();
    else if (k === 'c') cycleCam();
    else if (k === ']' || k === '=' || k === '+') stepSpeed(1);
    else if (k === '[' || k === '-') stepSpeed(-1);
    else return;
    e.preventDefault();
  });

  addEventListener('sim:complete', (e) => {
    if (active) detail = (e as CustomEvent<SimCompleteDetail>).detail;
  });
  addEventListener('records:saved', (e) => {
    if (active) saved = (e as CustomEvent<RecordSaved>).detail;
  });
  addEventListener('popstate', () => {
    const p = parseBattleParam();
    if (active && !p) exitBattle();
    else if (!active && p) enterBattle(p.mode, p.tier, { ready: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active && snap()?.running && !openLayerId()) openMenu();
  });
  document.addEventListener('fullscreenchange', syncFull);
  portraitPhone.addEventListener?.('change', checkRotate);
  if ('ResizeObserver' in window)
    new ResizeObserver(() => active && SIM.wake()).observe(root.querySelector('.bt-stage') as HTMLElement);

  // a battle link (or a pop-out window) opens straight onto the battle screen
  const p = parseBattleParam();
  if (p) {
    popout = p.win && !!window.opener;
    enterBattle(p.mode, p.tier, { ready: true });
  }
}
