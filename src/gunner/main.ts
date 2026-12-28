// The gun, always in a frame of the game (index.html): either a swarm handed over in the middle of a raid,
// or the gun range, with its own menu and score. Rules are in sim.ts, drawing in scene.ts, input in controls.ts.
import '@fontsource/orbitron/800.css';
import '@fontsource/share-tech-mono/400.css';
import '../styles/gunner.css';
import { ambient, isMuted, play, setFrame, setIntensity, setMuted, unlock } from '../game/audio';
import { DAILY_XP, addGunnerRun, bestPoints, initCareer, onCareer, summary, utcDay } from '../core/career';
import { readOrder, type Duty, type DutyNews } from '../core/duty';
import { load, save } from '../core/storage';
import {
  GUN,
  KIT,
  MODES,
  SITES,
  SITE_IDS,
  SPECS,
  TIMES,
  WAVES,
  WEATHERS,
  accuracy,
  conditionBonus,
  daily,
  distance,
  finalScore,
  isDay,
  leadPoint,
  newGame,
  sight,
  step,
  type Drone,
  type DroneType,
  type GameEvent,
  type Input,
  type Setup,
  type State,
  type Tool,
  type Vec,
} from './sim';
import { goodRange, markOf, shotSpeed, steady, worthFiring } from './aim';
import { KEYS, advise, focus, markFor, pickTool, type Hint } from './coach';
import { createLesson, type Lesson } from './lesson';
import { COARSE, createView, type Quality } from './scene';
import { LITE, createDetail, sharpest } from '../world3d/detail';
import { rehearse, stopWaiting, whenReady } from '../world3d/warm';
import { TRACERS, UPGRADES, newlyUnlocked, tracerFor, upgradeFor } from './gear';
import { createControls } from './controls';
import { bot } from './bot';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STEP = 1 / 120;
const canvas = $<HTMLCanvasElement>('gun-3d');
const hud = $<HTMLCanvasElement>('gun-hud');
const radar = $<HTMLCanvasElement>('g-radar');
const menu = $('g-menu');
const assist = $<HTMLInputElement>('g-assist');
const mute = $<HTMLInputElement>('g-mute');
const sens = $<HTMLInputElement>('g-sens');
const auto = $<HTMLInputElement>('g-auto');
const tips = $<HTMLInputElement>('g-tips');
const arm = $<HTMLInputElement>('g-arm');

const modeSel = $<HTMLSelectElement>('g-mode');
const siteSel = $<HTMLSelectElement>('g-site');
const upgradeSel = $<HTMLSelectElement>('g-upgrade');
const tracerSel = $<HTMLSelectElement>('g-tracer');
const timeSel = $<HTMLSelectElement>('g-time');
const weatherSel = $<HTMLSelectElement>('g-weather');
const paceSel = $<HTMLSelectElement>('g-pace');
const qualitySel = $<HTMLSelectElement>('g-quality');
const roleInputs = [...document.querySelectorAll<HTMLInputElement>('input[name="g-role"]')];

initCareer();
const view = createView(canvas);

const TOOL_NAME: Record<Tool, string> = { jammer: 'JAMMER', net: 'NET GUN', interceptor: 'INTERCEPTORS' };
const GREEN = '#5dff9b',
  YELLOW = '#fcee09',
  RED = '#ff5a72';
const COLOR: Record<DroneType, string> = {
  fpv: '#ff2a6d',
  loiterer: '#ff2a6d',
  carrier: '#ff2a6d',
  jamproof: '#ff9a2e',
  scout: '#94d8ff',
  decoy: '#94d8ff',
};

// ---------- setup: remembered between visits; the record's PLAY AGAIN can ask for one ----------
interface Prefs {
  mode: string;
  site: string;
  upgrade: Partial<Record<Setup['role'], string>>;
  tracer: string;
  role: string;
  time: string;
  weather: string;
  quality: string;
  assist: boolean;
  /** fire by itself on a touch screen */
  auto: boolean;
  /** once called `pace`; renamed when everybody was put on the gentle one */
  speed: string;
  sens: string;
  /** the line that says what to do */
  tips: boolean;
  /** pick the counter-drone tool */
  arm: boolean;
  /** which weapons have been explained in a raid, and which lessons are done */
  told: string[];
  taught: string[];
}
const link = new URLSearchParams(location.search);
const prefs = load<Partial<Prefs>>('gunner', 1, {});
function choose(sel: HTMLSelectElement, v: string | null | undefined): void {
  if (v && [...sel.options].some((o) => o.value === v)) sel.value = v;
}
/** Waiting behind a raid for swarms, rather than running the gun range. */
const standby = link.has('standby');
/** The swarm being fought for the map; null on the range and while waiting. */
let duty: Duty | null = null;
const told = new Set(prefs.told),
  taught = new Set(prefs.taught);
const tellMap = (news: DutyNews) => window.parent.postMessage(news, location.origin);
/** The player's own choices; the daily challenge shows its own in the same controls. */
const own = {
  role: prefs.role ?? 'aa',
  site: prefs.site ?? 'outpost',
  time: prefs.time ?? 'dusk',
  weather: prefs.weather ?? 'clear',
  pace: prefs.speed ?? 'relaxed',
};
choose(modeSel, link.get('mode') ?? (link.has('site') ? 'swarm' : prefs.mode));
// a link to a past daily replays that day; one to a day still to come is ignored
const linkDay = link.get('day');
const day = (): string => (isDay(linkDay) && linkDay < utcDay() ? linkDay : utcDay());
if (modeSel.value !== 'daily')
  for (const k of ['role', 'site', 'time', 'weather'] as const) own[k] = link.get(k) ?? own[k];
const fitted: Prefs['upgrade'] = { ...prefs.upgrade };
choose(qualitySel, prefs.quality);
tips.checked = prefs.tips ?? true;
arm.checked = prefs.arm ?? true;
if (typeof prefs.assist === 'boolean') assist.checked = prefs.assist;
if (typeof prefs.auto === 'boolean') auto.checked = prefs.auto;
if (prefs.sens) sens.value = prefs.sens;

const role = (): Setup['role'] => (roleInputs.find((r) => r.checked)?.value === 'cuav' ? 'cuav' : 'aa');
const gameMode = () => (duty ? 'swarm' : (MODES.find((m) => m === modeSel.value) ?? 'swarm'));
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
/** What the menu asks for, with "surprise me" drawn now. */
function readSetup(): Setup {
  if (duty)
    return {
      mode: 'duty',
      duty: { drones: duty.drones, raid: duty.raid },
      site: duty.site,
      role: role(),
      time: duty.time,
      weather: duty.rain ? 'rain' : 'clear',
      jammed: duty.jammed,
      relaxed: paceSel.value === 'relaxed',
    };
  if (gameMode() === 'daily') return daily(day()).setup;
  return {
    mode: gameMode(),
    site: SITE_IDS.find((s) => s === siteSel.value) ?? pick(SITE_IDS),
    role: role(),
    time: TIMES.find((t) => t === timeSel.value) ?? pick(TIMES),
    weather: WEATHERS.find((w) => w === weatherSel.value) ?? pick(WEATHERS),
    relaxed: paceSel.value === 'relaxed',
  };
}
/** The view behind the menu before the first game. */
function previewSetup(): Setup {
  if (duty) return readSetup();
  return {
    mode: gameMode(),
    site: SITE_IDS.find((s) => s === siteSel.value) ?? 'outpost',
    role: role(),
    time: TIMES.find((t) => t === timeSel.value) ?? 'dusk',
    weather: WEATHERS.find((w) => w === weatherSel.value) ?? 'clear',
    relaxed: paceSel.value === 'relaxed',
  };
}

/** Puts the daily's setup, or the player's own, into the controls. The daily's can't be changed. */
function fillSetup(): void {
  const fixed = gameMode() === 'daily';
  const c = fixed ? daily(day()).setup : own;
  for (const r of roleInputs) {
    r.checked = r.value === c.role;
    r.disabled = fixed;
  }
  choose(siteSel, c.site);
  choose(timeSel, c.time);
  choose(weatherSel, c.weather);
  paceSel.value = fixed ? 'normal' : own.pace;
  paceSel.disabled = fixed;
  siteSel.disabled = timeSel.disabled = weatherSel.disabled = fixed;
}
/** Lists the upgrades and tracers, with what the locked ones need. */
function fillGear(): void {
  const { xp } = summary();
  const list = (sel: HTMLSelectElement, items: readonly { id: string; text: string; xp: number }[], value: string) => {
    sel.replaceChildren(
      ...items.map((i) => {
        const o = new Option(i.xp > xp ? `🔒 ${i.text} — ${i.xp.toLocaleString('en-IN')} XP` : i.text, i.id);
        o.disabled = i.xp > xp;
        return o;
      }),
    );
    sel.value = value;
  };
  const fair = gameMode() === 'daily';
  list(
    upgradeSel,
    [
      { id: '', text: 'None', xp: 0 },
      ...UPGRADES.filter((u) => u.role === role()).map((u) => ({ id: u.id, text: u.name, xp: u.xp })),
    ],
    fair ? '' : (upgradeFor(fitted[role()], role(), xp)?.id ?? ''),
  );
  upgradeSel.disabled = fair;
  list(
    tracerSel,
    TRACERS.map((t) => ({ ...t, text: t.name })),
    tracerFor(tracerSel.value || prefs.tracer, xp).id,
  );
}
fillSetup();
fillGear();

let state: State = newGame(seed(), previewSetup());
view.setConditions(state.setup);
let mode: 'ready' | 'playing' | 'paused' | 'over' = 'ready';
const input: Input = { yaw: state.yaw, pitch: state.pitch, fire: false };
let playedDay: string | undefined; // the date of the daily challenge being played
let acc = 0;
let last = 0;
let bannerLeft = 0;
let dev: 'off' | 'auto' = 'off';
let lesson: Lesson | null = null;
/** The drone the line is about. */
let goal: Drone | null = null;
let missed = 0; // shells since the last one that hit
/** Words that stay where something happened, and where the last blow came from. */
let notes: { pos: Vec; text: string; color: string; left: number }[] = [];
let hurt: { pos: Vec; left: number } | null = null;

const controls = createControls(canvas, $('g-touch'), {
  playing: () => mode === 'playing',
  toggle: () => (mode === 'playing' ? pause() : mode === 'paused' && resume()),
  confirm: () => $('g-go').click(),
  zoom: (on) => view.zoom(on),
  thermal: (on) => view.setThermal(on),
  tips: () => {
    tips.checked = !tips.checked;
    savePrefs();
  },
  skip: () => lesson?.skip(),
});

function seed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1; // fits the database's signed integer column
}

function banner(text: string, seconds = 2.2, bad = false): void {
  $('g-banner').textContent = text;
  $('g-banner').classList.toggle('bad', bad);
  bannerLeft = seconds;
}

function feed(text: string, pink = false): void {
  const li = document.createElement('li');
  li.textContent = text;
  if (pink) li.className = 'pink';
  const list = $('g-feed');
  list.prepend(li);
  while (list.children.length > 5) list.lastElementChild?.remove();
  setTimeout(() => li.remove(), 4000);
}

// ---------- start, pause, end ----------
function offerLesson(): void {
  $('g-learn').hidden = mode === 'paused';
  $('g-learn').classList.toggle('first', !taught.has(role()));
}
function showMenu(title: string, text: string, go: string, restart: boolean): void {
  $('g-title').textContent = title;
  $('g-text').textContent = text;
  $('g-go').textContent = go;
  $('g-restart').hidden = !restart;
  offerLesson();
  menu.classList.toggle('mid', mode === 'paused' && (!!duty || !!lesson)); // too late to choose something else
  menu.hidden = false;
  $('g-go').focus();
}

function resume(): void {
  unlock();
  whenReady(view.scene, go);
}
function go(): void {
  menu.hidden = true;
  mode = 'playing';
  last = performance.now();
  ambient(true);
  // hides the cursor where the browser allows it; aiming by moving the mouse works either way
  if (controls.touch) return;
  try {
    void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  } catch {
    /* not supported */
  }
}

/** A fresh sky and a fresh gun for the game in `state`. */
function prepare(): void {
  lesson = null;
  goal = null;
  missed = 0;
  notes = [];
  hurt = null;
  view.setTracer(tracerFor(tracerSel.value, summary().xp).color);
  view.reset();
  view.setConditions(state.setup);
  controls.reset();
  input.yaw = state.yaw;
  input.pitch = state.pitch;
  $('g-feed').textContent = '';
  savePrefs();
}

/** A minute of practice, one thing at a time; nothing counts. */
function learn(): void {
  const { site } = readSetup();
  state = newGame(1, { mode: 'swarm', site, role: role(), time: 'day', weather: 'clear', relaxed: true, drill: true });
  prepare();
  lesson = createLesson(state);
  resume();
}
function learned(): void {
  taught.add(state.setup.role);
  savePrefs();
  mode = 'ready';
  lesson = null;
  release();
  play('win');
  if (duty) return brief(duty, 'YOU ARE READY');
  setupChanged();
  showMenu(
    'YOU ARE READY',
    'That was everything. Now the real thing. The yellow line stays with you.',
    '▶ START',
    false,
  );
}

function start(): void {
  const setup = readSetup(),
    { xp } = summary();
  playedDay = setup.mode === 'daily' ? day() : undefined;
  state = playedDay
    ? newGame(daily(playedDay).seed, setup)
    : newGame(duty?.seed ?? seed(), setup, upgradeFor(upgradeSel.value, setup.role, xp));
  prepare();
  const { site, time, weather } = state.setup;
  banner(
    `${SITES[site].name.toUpperCase()} · ${time.toUpperCase()}${weather === 'clear' ? '' : ` · ${weather.toUpperCase()}`}`,
    2.4,
  );
  if (state.setup.jammed && state.setup.role === 'cuav') feed('GPS jammed: interceptors need longer to lock on', true);
  resume();
}

function release(): void {
  controls.release();
  ambient(false);
  if (document.pointerLockElement) document.exitPointerLock();
}

const endless = () => state.setup.mode === 'survival';
function pause(): void {
  if (mode !== 'playing') return;
  mode = 'paused';
  release();
  if (lesson) return showMenu('PAUSED', 'The lesson waits. Nothing counts here.', '▶ RESUME', true);
  if (duty)
    return showMenu(
      'PAUSED',
      `${left()} still coming. Hand the gun back and the battery deals with them; what you stopped stays stopped.`,
      '▶ RESUME',
      true,
    );
  showMenu('PAUSED', `Wave ${state.wave}${endless() ? '' : ` of ${WAVES.length}`}. The swarm waits.`, '▶ RESUME', true);
}

/** Drones of the swarm not yet stopped or through. */
const left = () => (duty ? duty.drones - state.down - state.passed : 0);
function backToMap(): void {
  if (!duty) return;
  stopWaiting();
  if (mode === 'playing') release();
  const fought = mode !== 'ready' && state.wave > 0 && !state.setup.drill;
  tellMap({
    abhedya: 'gun-done',
    fought,
    down: fought ? state.down : 0,
    passed: fought ? state.passed : 0,
    muted: isMuted(),
  });
  duty = null;
  lesson = null;
  mode = 'ready';
  menu.hidden = true;
}
/** The game has handed over a swarm. The first one with each weapon is explained; after that the player is in at once. */
function takeOver(d: Duty): void {
  duty = d;
  mode = 'ready';
  mute.checked = isMuted();
  // the player's own pace and upgrade, also when the range last showed a daily challenge or the other weapon
  fillSetup();
  for (const r of roleInputs) r.checked = r.value === d.role;
  fillGear();
  view.resize();
  $('g-kicker').textContent = `RAID ${d.raid}`;
  if (told.has(d.role)) return start();
  told.add(d.role);
  brief(d);
}
function brief(d: Duty, title = `SWARM OVER ${d.place.toUpperCase()}`): void {
  setupChanged();
  showMenu(
    title,
    `Every drone you stop is gone from the map. Every one that gets past you hits ${d.place}. The raid waits.`,
    d.role === 'cuav' ? '▶ TAKE THE KIT' : '▶ TAKE THE GUN',
    true,
  );
}

function end(won: boolean): void {
  mode = 'over';
  release();
  banner('');
  if (duty) {
    const { passed } = state;
    play(passed ? 'lose' : 'win');
    banner(passed ? `${passed} GOT THROUGH` : 'SWARM STOPPED', 9);
    const over = duty;
    setTimeout(() => duty === over && backToMap(), 1500); // straight back into the raid
    return;
  }
  const points = finalScore(state);
  const { setup } = state;
  if (setup.mode === 'duty') return;
  const res = addGunnerRun({
    seed: state.seed,
    won,
    cleared: won ? WAVES.length : Math.max(0, state.wave - 1),
    wave: state.wave,
    points,
    accuracy: accuracy(state),
    down: state.down,
    passed: state.passed,
    shots: state.shots,
    decoys: state.decoys,
    hp: state.hp,
    ...setup,
    mode: setup.mode,
    siteName: SITES[setup.site].name,
    day: playedDay,
    bonus: conditionBonus(state.setup),
  });
  // one thing to do better, by what went wrong
  const advice = won
    ? ''
    : setup.role === 'aa' && accuracy(state) < 0.12
      ? 'Next time: fire only while the ring is green, and let the small ones come near. '
      : !setup.relaxed && setup.mode !== 'daily'
        ? 'Too fast? The gentle pace has slower drones. '
        : 'Next time: deal with the nearest drones first; the yellow line and the ring on the radar show which. ';
  const unlocked = newlyUnlocked(res.before, res.after);
  play(won || (endless() && res.newBest) ? 'win' : 'lose');
  showMenu(
    won ? 'THE SHIELD HELD' : endless() ? `YOU HELD UNTIL WAVE ${state.wave}` : 'SITE LOST',
    advice +
      `${playedDay ? `Daily challenge ${playedDay}. ` : ''}Score ${points.toLocaleString('en-IN')}${res.newBest ? ' — new best!' : ` · best ${res.best.toLocaleString('en-IN')}`} · ` +
      `${state.down} downed, ${state.passed} got through, accuracy ${Math.round(accuracy(state) * 100)}%, ` +
      `${conditionBonus(state.setup) > 1 ? `conditions ×${conditionBonus(state.setup)}, ` : ''}` +
      `best combo ×${state.bestCombo} · +${res.xp} XP${res.firstDaily ? ` (${DAILY_XP} for today's challenge)` : ''} · ${res.rank.name}${res.rankUp ? ' (rank up!)' : ''}. ` +
      `${unlocked.length ? `Unlocked: ${unlocked.join(', ')}. ` : ''}Saved to your career.`,
    '▶ PLAY AGAIN',
    false,
  );
}

// ---------- what happened in a step ----------
function react(e: GameEvent): void {
  const x = (p: { x: number; z: number }) => 500 + 500 * Math.sin(Math.atan2(p.x, p.z) - state.yaw);
  switch (e.type) {
    case 'shot':
      view.fired();
      missed++;
      play('gun', { x: 500 });
      break;
    case 'hit':
      missed = 0;
      note(e.pos, 'HIT', '#ffffff', 0.7);
      view.blast(e.pos, 2);
      break;
    case 'kill':
      missed = 0;
      if (e.drone === 'decoy') note(e.pos, 'ONLY A DECOY', '#94d8ff');
      else note(e.pos, `✕ ${SPECS[e.drone].name} DOWN`, GREEN);
      view.blast(e.pos, e.drone === 'fpv' ? 7 : e.drone === 'carrier' ? 26 : 11);
      play(e.drone === 'decoy' ? 'killDecoy' : e.drone === 'carrier' ? 'killBig' : 'killDrone', { x: x(e.pos) });
      feed(
        e.drone === 'decoy' ? 'DECOY — wasted effort' : `${SPECS[e.drone].name} down +${e.points}`,
        e.drone === 'decoy',
      );
      break;
    case 'leak':
      view.blast(e.pos, 5); // it is right in front of you: a big one would hide the others
      play('damage', { x: x(e.pos) });
      hurt = { pos: e.pos, left: 1.6 };
      if (!lesson) banner(duty ? 'ONE GOT PAST YOU' : `YOU WERE HIT · ${Math.round(state.hp)}% LEFT`, 1.6, true);
      if (!lesson)
        feed(duty ? `${SPECS[e.drone].name} got past you` : `${SPECS[e.drone].name} hit the site −${e.damage}%`, true);
      break;
    case 'net':
      play('thud', { x: 500, vol: 0.6 });
      break;
    case 'launch':
      play('idrone', { x: 500 });
      break;
    case 'jam':
      play('ew', { x: 500 });
      break;
    case 'locked':
      play('click');
      break;
    case 'release':
      feed('CARRIER released a drone', true);
      break;
    case 'flat':
    case 'overheat':
      play('empty');
      break;
    case 'reload':
      play('click');
      break;
    case 'wave':
      play('stage', { k: String(e.wave % 4) });
      banner(
        duty
          ? `SWARM OVER ${duty.place.toUpperCase()}`
          : `WAVE ${e.wave}${state.drones.some((d) => d.type === 'carrier') ? ' — CARRIER INBOUND' : ''}${e.reinforced ? ' — SCOUTS CALLED REINFORCEMENTS' : ''}`,
      );
      if (endless() && e.wave > 1) feed('Resupplied and patched up');
      if (state.setup.role === 'cuav' && e.wave > 1) feed(`+${KIT.interceptor.perWave} interceptors`);
      break;
    case 'over':
      end(e.won);
      break;
  }
}

// leaving pointer lock (Esc) pauses, as does switching away
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) pause();
});
document.addEventListener('visibilitychange', () => document.hidden && pause());
addEventListener('blur', pause);

const detail = createDetail('gun', COARSE, (scale) => view.setQuality('high', scale));
function applyQuality(): void {
  const q = qualitySel.value;
  if (q === 'auto') return detail.start(LITE ? 1.3 : sharpest(innerWidth, innerHeight, devicePixelRatio));
  detail.stop();
  view.setQuality(q as Quality);
}
function savePrefs(): void {
  save('gunner', 1, {
    role: own.role,
    site: own.site,
    time: own.time,
    weather: own.weather,
    speed: own.pace,
    mode: modeSel.value,
    upgrade: fitted,
    tracer: tracerSel.value,
    quality: qualitySel.value,
    assist: assist.checked,
    auto: auto.checked,
    sens: sens.value,
    tips: tips.checked,
    arm: arm.checked,
    told: [...told],
    taught: [...taught],
  } satisfies Prefs);
}
/** Shows what the chosen setup means, and the sky behind the menu before the first game. */
function setupChanged(): void {
  menu.dataset.role = role();
  offerLesson();
  const known = ![siteSel, timeSel, weatherSel].some((s) => s.value === 'random');
  const b = conditionBonus(previewSetup());
  $('g-bonus').textContent = known
    ? `Score and XP ×${b}`
    : `Score and XP up to ×${conditionBonus({ time: 'night', weather: 'fog', site: 'rooftop', relaxed: paceSel.value === 'relaxed' })}`;
  const m = gameMode();
  $('g-mission').textContent =
    m === 'daily'
      ? `${day() === utcDay() ? "Today's" : 'Past'} challenge, ${day()}: same mission for everyone.`
      : m === 'survival'
        ? 'Endless waves. How long can you hold?'
        : '';
  const best = bestPoints({ role: role(), mode: m, day: m === 'daily' ? day() : undefined });
  $('g-best').textContent = best ? `Your best here: ${best.toLocaleString('en-IN')}` : '';
  const up = UPGRADES.find((u) => u.id === upgradeSel.value);
  upgradeSel.title = up ? up.about : '';
  $('g-gear').textContent = up ? `${up.name}: ${up.about}.` : '';
  if (mode === 'ready') {
    state = newGame(state.seed, previewSetup());
    view.setConditions(state.setup);
  }
}
menu.addEventListener('change', (e) => {
  if (e.target === modeSel) fillSetup();
  else if (gameMode() !== 'daily')
    Object.assign(own, {
      role: duty ? own.role : role(), // the raid chose this one
      site: siteSel.value,
      time: timeSel.value,
      weather: weatherSel.value,
      pace: paceSel.value,
    });
  if (e.target === upgradeSel) fitted[role()] = upgradeSel.value;
  fillGear();
  if (e.target === qualitySel) applyQuality();
  savePrefs();
  setupChanged();
});
applyQuality();
setupChanged();
// a sign-in, a sync or a finished game can unlock gear and change the best score
onCareer(() => {
  if (mode === 'playing') return;
  fillGear();
  setupChanged();
});
$('g-full').hidden = !document.fullscreenEnabled;
$('g-full').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
});

$('g-go').addEventListener('click', () => {
  if (mode === 'paused') resume();
  else start();
});
$('g-exit').addEventListener('click', () => tellMap({ abhedya: 'gun-exit', muted: isMuted() }));
$('g-leave').addEventListener('click', backToMap);
// while the other thumb aims, a browser makes no click of a tap
$('g-leave').addEventListener('touchend', (e) => {
  e.preventDefault();
  backToMap();
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyG' && !e.repeat && duty && mode === 'playing') backToMap();
});
$('g-restart').addEventListener('click', () => (duty ? backToMap() : lesson ? learn() : start()));
$('g-learn').addEventListener('click', learn);
mute.checked = isMuted();
mute.addEventListener('change', () => setMuted(mute.checked));
setFrame(0, 1000, 500);

// ---------- loop ----------
const seen = (d: Drone) => d.delay <= 0 && distance(d) <= sight(state.setup, input.thermal);

/** Close enough to say what it is. The thermal sight shows heat, not markings, so it needs a nearer look. */
const known = (d: Drone) => seen(d) && (!input.thermal || distance(d) < 130);

/** Thumbs and sticks slow down near the point to aim at, when the aiming help is on. */
function friction(): number {
  if (!assist.checked) return 1;
  const m = markOf(state, seen, shotSpeed(state));
  return m && m.off < 0.06 ? (controls.touch ? 0.7 : 0.5) : 1;
}

/** Draws the aim to a target it is almost on, and on a touch screen the weapon fires by itself. */
function help(dt: number): void {
  const m = markOf(state, seen, shotSpeed(state));
  steady(state, input, assist.checked ? m : null, dt);
  if (selfFiring() && worthFiring(state, m)) input.fire = true;
}
const selfFiring = () => controls.touch && auto.checked;

function tick(dt: number, slow = 1): void {
  if (import.meta.env.DEV && dev === 'auto') Object.assign(input, bot(state));
  else {
    const best = lesson?.tool ?? (arm.checked ? pickTool(state, goal) : undefined);
    controls.read(input, dt, Number(sens.value), slow, best);
    help(dt);
  }
  const ev = step(state, input, dt);
  for (const e of ev) react(e);
  lesson?.step(ev, dt);
  if (lesson?.over) learned();
}

/** Rain streaks or blown dust across the view. */
function drawWeather(g: CanvasRenderingContext2D, w: number, h: number): void {
  const { weather } = state.setup;
  if (weather !== 'rain' && weather !== 'dust') return;
  const rain = weather === 'rain',
    t = state.time,
    n = qualitySel.value === 'low' ? 40 : 110;
  g.strokeStyle = rain ? '#b8d0e633' : '#d9b27a26';
  g.lineWidth = rain ? 1 : 2;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    // each streak loops on its own path; turning the view slides them sideways
    const speed = 0.7 + ((i * 37) % 60) / 100;
    const a = (i * 0.618 + t * (rain ? 0.05 : speed * 0.9) - state.yaw * 0.9) % 1,
      b = (i * 0.381 + t * (rain ? speed * 1.8 : 0.04) + state.pitch * 0.5) % 1;
    const x = (a < 0 ? a + 1 : a) * w,
      y = (b < 0 ? b + 1 : b) * h;
    g.moveTo(x, y);
    g.lineTo(x + (rain ? 3 : 26), y + (rain ? 22 : 2));
  }
  g.stroke();
}

function note(pos: Vec, text: string, color: string, left = 1.8): void {
  notes = [...notes.slice(-7), { pos: { ...pos }, text, color, left }];
}
/** Text that can be read in front of anything. */
function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, px: number): void {
  g.font = `${px}px "Share Tech Mono", monospace`;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.strokeStyle = '#020617cc';
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}
/** At the edge of the picture: which way to turn to the drone, and how far it is. */
function arrow(g: CanvasRenderingContext2D, w: number, h: number, d: Drone): void {
  const m = markFor(state, d, null),
    // straight behind counts as sideways: that is the way to turn
    a = Math.atan2(-m.pitch, Math.abs(m.yaw) > 1.2 ? Math.sign(m.yaw) * 3 : m.yaw),
    x = w / 2 + Math.cos(a) * w * 0.36,
    y = h * 0.4 + Math.sin(a) * h * 0.26;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.fillStyle = YELLOW;
  g.strokeStyle = '#020617cc';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(26, 0);
  g.lineTo(-8, -17);
  g.lineTo(0, 0);
  g.lineTo(-8, 17);
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
  label(g, `${Math.round(distance(d))} m`, x, y + 36, YELLOW, 14);
}
/** A red arc round the sight, on the side the blow came from. */
function drawHurt(g: CanvasRenderingContext2D, w: number, h: number, from: { pos: Vec; left: number }): void {
  const a = Math.atan2(from.pos.x, from.pos.z) - state.yaw - Math.PI / 2;
  g.globalAlpha = Math.min(1, from.left);
  g.strokeStyle = RED;
  g.lineWidth = 9;
  g.beginPath();
  g.arc(w / 2, h / 2, Math.min(w, h) * 0.2, a - 0.45, a + 0.45);
  g.stroke();
  g.lineWidth = 14;
  g.strokeRect(0, 0, w, h);
  g.globalAlpha = 1;
}

function drawHud(): void {
  const w = hud.clientWidth,
    h = hud.clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (hud.width !== Math.round(w * dpr) || hud.height !== Math.round(h * dpr)) {
    hud.width = Math.round(w * dpr);
    hud.height = Math.round(h * dpr);
  }
  const g = hud.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = '11px "Share Tech Mono", monospace';
  drawWeather(g, w, h);
  g.textAlign = 'center';
  const speed = shotSpeed(state),
    kit = state.setup.role === 'cuav',
    taken: { x: number; y: number }[] = []; // where a name stands already
  // the kit's circle is the real size of the jammer's beam or the interceptor's lock zone
  const cone =
    !kit || state.tool === 'net' ? 0 : state.tool === 'jammer' ? state.kit.jammer.cone : state.kit.interceptor.cone;
  const ring = cone ? (Math.tan(cone) / Math.tan(view.fov() / 2)) * (h / 2) : 16;
  // the one to deal with now comes first, so that its name is always there
  for (const d of [...state.drones].sort((a, b) => +(b.id === goal?.id) - +(a.id === goal?.id))) {
    if (d.delay > 0) continue;
    const first = d.id === goal?.id,
      p = view.project(d.pos, w, h);
    if (!p || p.x < 0 || p.x > w || p.y < 0 || p.y > h) {
      if (first) arrow(g, w, h, d);
      continue;
    }
    if (!seen(d)) continue;
    const range = distance(d);
    const size = Math.max(9, Math.min(48, (d.type === 'carrier' ? 6000 : 2600) / range));
    const named = known(d);
    const color = named ? COLOR[d.type] : '#ffffff';
    g.strokeStyle = color;
    g.lineWidth = first ? 2.4 : 1.2;
    g.strokeRect(p.x - size, p.y - size, size * 2, size * 2);
    // a name stands clear of the sight
    const inSight = Math.abs(p.x - w / 2) < ring + 44 && Math.abs(p.y - h / 2) < ring + 44;
    const at = { x: p.x, y: Math.min(p.y - size - 6, inSight ? h / 2 - Math.max(56, ring + 10) : h) };
    if (!taken.some((o) => Math.abs(o.x - at.x) < 110 && Math.abs(o.y - at.y) < 16)) {
      taken.push(at);
      label(g, `${named ? SPECS[d.type].name : 'CONTACT'} ${Math.round(range)} m`, at.x, at.y, color, first ? 15 : 12);
    }
    if (kit) {
      const held = state.lock?.id === d.id ? state.lock.held / state.kit.interceptor.lock : 0;
      const part = state.tool === 'interceptor' ? held : d.jam / SPECS[d.type].jam;
      if (part > 0) {
        g.strokeStyle = part >= 1 ? '#05d5aa' : '#00f0ff';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(p.x, p.y, size + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, part));
        g.stroke();
      }
      if (state.chasers.some((c) => c.target === d.id))
        label(g, 'INTERCEPTOR COMING', p.x, inSight ? h / 2 + ring + 20 : p.y + size + 16, GREEN, 13);
    }
    // the ring to aim at: only on the drone in question and what is near the sight, or the sky fills with rings
    const m = markFor(state, d, speed);
    if (!assist.checked || !speed || (named && d.type === 'decoy') || (!first && m.off > 0.12)) continue;
    if (range > (kit ? state.kit.net.range + 40 : goodRange(d.type) * 1.15)) continue;
    const l = view.project(leadPoint(d, speed), w, h);
    if (!l) continue;
    g.strokeStyle = worthFiring(state, m) ? GREEN : YELLOW;
    g.lineWidth = first ? 3 : 1.5;
    g.beginPath();
    g.moveTo(p.x, p.y);
    g.lineTo(l.x, l.y);
    g.stroke();
    g.beginPath();
    g.arc(l.x, l.y, first ? 11 : 7, 0, Math.PI * 2);
    g.stroke();
  }
  for (const n of notes) {
    const p = view.project(n.pos, w, h);
    if (!p) continue;
    g.globalAlpha = Math.min(1, n.left * 2);
    label(g, n.text, p.x, p.y - 18, n.color, 16);
    g.globalAlpha = 1;
  }
  if (hurt) drawHurt(g, w, h, hurt);
  // sight
  g.strokeStyle =
    state.overheated || (kit && state.flat && state.tool === 'jammer')
      ? RED
      : hint?.tone === 'fire'
        ? GREEN
        : '#00f0ff';
  g.beginPath();
  g.arc(w / 2, h / 2, ring, 0, Math.PI * 2);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    g.moveTo(w / 2 + dx * 8, h / 2 + dy * 8);
    g.lineTo(w / 2 + dx * 28, h / 2 + dy * 28);
  }
  // a dark edge, so that it shows against a bright sky
  const color = g.strokeStyle;
  g.strokeStyle = '#02061799';
  g.lineWidth = 5;
  g.stroke();
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.stroke();
}

function drawRadar(): void {
  const g = radar.getContext('2d')!;
  g.clearRect(0, 0, 200, 200);
  g.fillStyle = '#020617cc';
  g.strokeStyle = '#00f0ff66';
  g.beginPath();
  g.arc(100, 100, 96, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  for (const r of [32, 64]) {
    g.beginPath();
    g.arc(100, 100, r, 0, Math.PI * 2);
    g.stroke();
  }
  // where drones can come from, if the place limits it
  g.strokeStyle = '#fcee09aa';
  g.lineWidth = 4;
  for (const p of SITES[state.setup.site].passes ?? []) {
    const a = p - state.yaw - Math.PI / 2;
    g.beginPath();
    g.arc(100, 100, 94, a - 0.16, a + 0.16);
    g.stroke();
  }
  g.lineWidth = 1;
  // the wedge shows where you are looking
  g.fillStyle = '#00f0ff22';
  g.beginPath();
  g.moveTo(100, 100);
  g.arc(100, 100, 96, -Math.PI / 2 - 0.65, -Math.PI / 2 + 0.65);
  g.fill();
  for (const d of state.drones) {
    if (d.delay > 0) continue;
    const rel = Math.atan2(d.pos.x, d.pos.z) - state.yaw;
    const r = Math.min(92, (Math.hypot(d.pos.x, d.pos.z) / 450) * 96);
    const z = d.type === 'carrier' ? 6 : 3;
    g.fillStyle = known(d) ? COLOR[d.type] : '#e2e8f0';
    g.fillRect(100 + Math.sin(rel) * r - z, 100 - Math.cos(rel) * r - z, z * 2, z * 2);
    if (d.id !== goal?.id) continue;
    g.strokeStyle = YELLOW;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(100 + Math.sin(rel) * r, 100 - Math.cos(rel) * r, 9, 0, Math.PI * 2);
    g.stroke();
  }
}

function text(id: string, v: string): void {
  const el = $(id);
  if (el.textContent !== v) el.textContent = v;
}

function drawText(): void {
  $('g-hp').style.width = `${state.hp}%`;
  $('g-hp-bar').classList.toggle('bad', state.hp <= 35);
  text('g-hp-txt', `${state.hp}%`);
  text('g-site-lbl', duty ? 'YOUR LINE' : SITES[state.setup.site].name.toUpperCase());
  text('g-score', state.points.toLocaleString('en-IN'));
  text('g-combo', state.combo > 1 ? `COMBO ×${Math.min(5, state.combo)}` : '');
  text(
    'g-part',
    lesson && !lesson.over ? `LESSON ${lesson.at + 1} OF ${lesson.total}${controls.touch ? '' : ' · N SKIPS IT'}` : '',
  );
  text(
    'g-wave',
    lesson ? '' : duty ? `${left()} LEFT` : endless() ? `WAVE ${state.wave}` : `WAVE ${state.wave} / ${WAVES.length}`,
  );
  const cuav = state.setup.role === 'cuav',
    t = state.tool;
  document.body.dataset.role = state.setup.role;
  text('g-ammo-lbl', cuav ? TOOL_NAME[t] : 'AMMO');
  const count =
    !cuav || t === 'net' ? state.belt : t === 'interceptor' ? state.interceptors : Math.round(state.battery);
  text('g-belt', String(count));
  text('g-reserve', !cuav || t === 'net' ? String(state.reserve) : t === 'jammer' ? '%' : 'LEFT');
  text('g-heat-lbl', cuav ? 'BATTERY' : 'BARREL HEAT');
  $('g-heat').style.width = `${cuav ? state.battery : state.heat * 100}%`;
  $('g-heat').parentElement!.classList.toggle('bad', cuav ? state.flat : state.overheated);
  text('g-status', status(cuav, t));
  if (!cuav) return;
  const n = {
    jammer: `${Math.round(state.battery)}%`,
    net: state.reloading > 0 ? '…' : String(state.belt),
    interceptor: String(state.interceptors),
  };
  for (const b of document.querySelectorAll<HTMLElement>('[data-tool]')) {
    const tool = b.dataset.tool as Tool,
      left = b.querySelector('i')!;
    b.setAttribute('aria-pressed', String(tool === t));
    if (left.textContent !== n[tool]) left.textContent = n[tool];
  }
}

/** The one line that says what to do now. */
let hint: Hint | null = null;
let shown = '',
  shownFor = 0;
function coach(dt: number): void {
  goal = focus(state, goal?.id);
  const keys = KEYS[controls.device],
    high = view.fov() / 2,
    wide = Math.atan(Math.tan(high) * (canvas.clientWidth / Math.max(1, canvas.clientHeight))),
    now = advise(
      state,
      goal && markFor(state, goal, shotSpeed(state)),
      { thermal: !!input.thermal, wide, high, auto: selfFiring(), missed },
      keys,
    ),
    next = lesson ? lesson.hint(keys, now) : tips.checked ? now : null;
  // a line stays long enough to be read, unless something more pressing comes up
  shownFor += dt;
  const kind = next ? next.text.replace(/\d+/g, '') : '';
  const done = !!hint?.act && next?.tone === 'wait'; // what it asked for has been done
  if (kind === shown || shownFor > 0.45 || next?.act || next?.tone === 'danger' || done) {
    if (kind !== shown) shownFor = 0;
    shown = kind;
    hint = next;
  }
  const box = $('g-coach');
  box.hidden = !hint;
  if (hint) {
    text('g-say', hint.text);
    text('g-more', hint.more ?? '');
    box.dataset.tone = hint.tone;
    box.dataset.side = hint.side ?? '';
  }
  $('g-skip').hidden = !lesson;
  for (const b of document.querySelectorAll<HTMLElement>('[data-act]'))
    b.classList.toggle('now', !!hint?.act && b.dataset.act === hint.act);
}

function status(cuav: boolean, t: Tool): string {
  const loads = !cuav || t === 'net';
  if (state.overheated) return 'OVERHEATED';
  if (cuav && t === 'jammer' && state.flat) return 'BATTERY FLAT';
  if (loads && state.reloading > 0) return 'RELOADING…';
  if (loads && !state.belt && !state.reserve) return 'OUT OF AMMO';
  if (cuav && t === 'interceptor') {
    if (!state.interceptors) return 'NONE LEFT';
    if (state.battery < state.kit.interceptor.cost) return 'BATTERY LOW';
    if (!state.lock && state.chasers.length) return 'ON ITS WAY';
    return !state.lock ? 'NO TARGET' : state.lock.held >= state.kit.interceptor.lock ? 'LOCKED — FIRE' : 'LOCKING…';
  }
  return input.thermal ? 'THERMAL' : '';
}

function draw(dt: number): void {
  coach(dt);
  drawText();
  picture(dt);
}
/** The 3D view and what is drawn over it. */
function picture(dt: number): void {
  for (const n of notes) n.left -= dt;
  notes = notes.filter((n) => n.left > 0);
  if (hurt && (hurt.left -= dt) <= 0) hurt = null;
  view.sync(state, dt);
  view.render();
  drawHud();
  drawRadar();
}

let drawn = 0, // when the last picture was ordered
  waited = 0; // game time since then
view.engine.runRenderLoop(() => {
  if (standby && !duty) return; // waiting behind the map: draw nothing
  const now = performance.now(),
    dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  controls.pollPad(dt);
  if (mode === 'playing') {
    const slow = friction();
    acc += dt;
    while (acc >= STEP && mode === 'playing') {
      acc -= STEP;
      tick(STEP, slow);
    }
    setIntensity(state.drones.filter((d) => d.delay <= 0).length / 14);
    if ((bannerLeft -= dt) <= 0) text('g-banner', '');
  }
  const playing = mode === 'playing';
  coach(playing ? dt : 0);
  drawText();
  if (playing) waited += dt;
  // a slow chip gets a new picture when it is through with the last; behind a menu a few a second are plenty
  if (!view.ready() || (!playing && now - drawn < 150)) return;
  if (playing) detail.frame(now - drawn);
  drawn = now;
  picture(waited);
  waited = 0;
});
addEventListener('resize', () => view.resize());

if (standby) {
  document.body.classList.add('duty');
  menu.hidden = true;
  $('g-restart').textContent = '◀ BACK TO THE MAP';
  addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== location.origin) return;
    if ((e.data as { abhedya?: unknown } | null)?.abhedya === 'gun-stop') return backToMap(); // Back was pressed
    const o = readOrder(e.data);
    if (!o) return;
    setMuted(o.muted);
    takeOver(o.duty);
  });
}
// everything is compiled and drawn once before the map may show it
whenReady(view.scene, () =>
  rehearse(
    view.scene,
    () => draw(0),
    () => tellMap({ abhedya: 'gun-ready' }),
  ),
);

if (import.meta.env.DEV)
  Object.assign(window, {
    gunnerDev: {
      get state() {
        return state;
      },
      get mode() {
        return mode;
      },
      backToMap,
      auto: (on: boolean) => (dev = on ? 'auto' : 'off'),
      start,
      pause,
      resume,
      /** Runs game time without waiting for frames. */
      advance(seconds: number) {
        for (let t = 0; t < seconds && mode === 'playing'; t += STEP) {
          goal = focus(state, goal?.id);
          tick(STEP);
        }
      },
      get hint() {
        return hint;
      },
      get lesson() {
        return lesson;
      },
      learn,
      input,
      controls,
      /** Average milliseconds of work to draw one frame. */
      frameMs(n = 60) {
        const t = performance.now();
        for (let i = 0; i < n; i++) draw(0);
        return (performance.now() - t) / n;
      },
      aim: (yaw: number, pitch: number) => Object.assign(input, { yaw, pitch }),
      draw,
      view,
      muzzle: GUN.muzzle,
    },
  });
