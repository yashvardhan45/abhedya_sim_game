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
} from './sim';
import { markOf, worthFiring } from './aim';
import { createView, type Quality } from './scene';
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
  pace: string;
  sens: string;
  /** the first swarm of a raid explains itself */
  briefed: boolean;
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
let briefed = prefs.briefed === true;
const tellMap = (news: DutyNews) => window.parent.postMessage(news, location.origin);
/** The player's own choices; the daily challenge shows its own in the same controls. */
const own = {
  role: prefs.role ?? 'aa',
  site: prefs.site ?? 'outpost',
  time: prefs.time ?? 'dusk',
  weather: prefs.weather ?? 'clear',
  pace: prefs.pace ?? (matchMedia('(pointer: coarse)').matches ? 'relaxed' : 'normal'),
};
choose(modeSel, link.get('mode') ?? (link.has('site') ? 'swarm' : prefs.mode));
// a link to a past daily replays that day; one to a day still to come is ignored
const linkDay = link.get('day');
const day = (): string => (isDay(linkDay) && linkDay < utcDay() ? linkDay : utcDay());
if (modeSel.value !== 'daily')
  for (const k of ['role', 'site', 'time', 'weather'] as const) own[k] = link.get(k) ?? own[k];
const fitted: Prefs['upgrade'] = { ...prefs.upgrade };
choose(qualitySel, prefs.quality);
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

const controls = createControls(canvas, $('g-touch'), {
  playing: () => mode === 'playing',
  toggle: () => (mode === 'playing' ? pause() : mode === 'paused' && resume()),
  confirm: () => $('g-go').click(),
  zoom: (on) => view.zoom(on),
  thermal: (on) => view.setThermal(on),
});

function seed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] >>> 1; // fits the database's signed integer column
}

function banner(text: string, seconds = 2.2): void {
  $('g-banner').textContent = text;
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
function showMenu(title: string, text: string, go: string, restart: boolean): void {
  $('g-title').textContent = title;
  $('g-text').textContent = text;
  $('g-go').textContent = go;
  $('g-restart').hidden = !restart;
  menu.hidden = false;
  $('g-go').focus();
}

function resume(): void {
  unlock();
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

function start(): void {
  const setup = readSetup(),
    { xp } = summary();
  playedDay = setup.mode === 'daily' ? day() : undefined;
  state = playedDay
    ? newGame(daily(playedDay).seed, setup)
    : newGame(duty?.seed ?? seed(), setup, upgradeFor(upgradeSel.value, setup.role, xp));
  view.setTracer(tracerFor(tracerSel.value, xp).color);
  view.reset();
  view.setConditions(state.setup);
  controls.reset();
  input.yaw = state.yaw;
  input.pitch = state.pitch;
  $('g-feed').textContent = '';
  savePrefs();
  const { site, time, weather } = state.setup;
  banner(
    `${SITES[site].name.toUpperCase()} · ${time.toUpperCase()}${weather === 'clear' ? '' : ` · ${weather.toUpperCase()}`}`,
    2.4,
  );
  if (state.setup.jammed && state.setup.role === 'cuav') feed('GPS jammed: interceptors need longer to lock on', true);
  if (time === 'night') feed(`Too dark? ${controls.touch ? 'THERMAL' : 'T'} switches the thermal sight on`);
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
  if (mode === 'playing') release();
  const fought = mode !== 'ready' && state.wave > 0;
  tellMap({
    abhedya: 'gun-done',
    fought,
    down: fought ? state.down : 0,
    passed: fought ? state.passed : 0,
    muted: isMuted(),
  });
  duty = null;
  mode = 'ready';
  menu.hidden = true;
}
/** The game has handed over a swarm. The first one ever is explained; after that the player is in at once. */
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
  if (briefed) return start();
  briefed = true;
  setupChanged();
  showMenu(
    `SWARM OVER ${d.place.toUpperCase()}`,
    `Every drone you stop is gone from the map. Every one that gets past you hits ${d.place}. The raid waits.`,
    d.role === 'cuav' ? '▶ TAKE THE KIT' : '▶ TAKE THE GUN',
    true,
  );
}

function end(won: boolean): void {
  mode = 'over';
  release();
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
  const unlocked = newlyUnlocked(res.before, res.after);
  play(won || (endless() && res.newBest) ? 'win' : 'lose');
  showMenu(
    won ? 'THE SHIELD HELD' : endless() ? `YOU HELD UNTIL WAVE ${state.wave}` : 'SITE LOST',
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
      play('gun', { x: 500 });
      break;
    case 'hit':
      view.blast(e.pos, 2);
      break;
    case 'kill':
      view.blast(e.pos, e.drone === 'fpv' ? 7 : e.drone === 'carrier' ? 26 : 11);
      play(e.drone === 'decoy' ? 'killDecoy' : e.drone === 'carrier' ? 'killBig' : 'killDrone', { x: x(e.pos) });
      feed(
        e.drone === 'decoy' ? 'DECOY — wasted effort' : `${SPECS[e.drone].name} down +${e.points}`,
        e.drone === 'decoy',
      );
      break;
    case 'leak':
      view.blast(e.pos, 14);
      play('damage', { x: x(e.pos) });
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

function applyQuality(): void {
  const q = qualitySel.value;
  view.setQuality(q === 'auto' ? (controls.touch ? 'medium' : 'high') : (q as Quality));
}
let slowFor = 0; // -1 once it has stepped down
/** Auto quality steps down once if the game stays under 40 frames a second for three seconds. */
function watchSpeed(dt: number): void {
  if (qualitySel.value !== 'auto' || slowFor < 0) return;
  slowFor = dt > 1 / 40 ? slowFor + dt : Math.max(0, slowFor - dt);
  if (slowFor < 3) return;
  view.setQuality('low');
  slowFor = -1;
}
function savePrefs(): void {
  save('gunner', 1, {
    ...own,
    mode: modeSel.value,
    upgrade: fitted,
    tracer: tracerSel.value,
    quality: qualitySel.value,
    assist: assist.checked,
    auto: auto.checked,
    sens: sens.value,
    briefed,
  } satisfies Prefs);
}
/** Shows what the chosen setup means, and the sky behind the menu before the first game. */
function setupChanged(): void {
  menu.dataset.role = role();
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
  if (e.target === qualitySel) {
    slowFor = 0;
    applyQuality();
  }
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
addEventListener('keydown', (e) => {
  if (e.code === 'KeyG' && !e.repeat && duty && mode === 'playing') backToMap();
});
$('g-restart').addEventListener('click', () => (duty ? backToMap() : start()));
mute.checked = isMuted();
mute.addEventListener('change', () => setMuted(mute.checked));
setFrame(0, 1000, 500);

// ---------- loop ----------
const seen = (d: Drone) => d.delay <= 0 && distance(d) <= sight(state.setup, input.thermal);

/** Close enough to say what it is. The thermal sight shows heat, not markings, so it needs a nearer look. */
const known = (d: Drone) => seen(d) && (!input.thermal || distance(d) < 130);

/** Speed of whatever the player would fire now; the jammer and interceptors need no aiming ahead. */
function shotSpeed(): number | null {
  if (state.setup.role === 'aa') return GUN.shellSpeed;
  return state.tool === 'net' ? state.kit.net.speed : null;
}

/** Thumbs and sticks slow down near the point to aim at, when the aiming help is on. */
function friction(): number {
  if (!assist.checked) return 1;
  const m = markOf(state, seen, shotSpeed());
  return m && m.off < 0.06 ? (controls.touch ? 0.7 : 0.5) : 1;
}

/** On a touch screen: the aim is drawn gently to a target it is almost on, and the weapon fires by itself. */
function help(dt: number): void {
  // the turret turns slower than a swipe; do not let it go on turning long after the finger stopped
  const ahead = Math.atan2(Math.sin(input.yaw - state.yaw), Math.cos(input.yaw - state.yaw));
  input.yaw = state.yaw + Math.max(-LEAD, Math.min(LEAD, ahead));
  const m = markOf(state, seen, shotSpeed());
  if (m && assist.checked && controls.thumbs && m.off < 0.08) {
    input.yaw += m.yaw * Math.min(1, 1.5 * dt);
    input.pitch += m.pitch * Math.min(1, 1.5 * dt);
  }
  if (auto.checked && worthFiring(state, m)) input.fire = true;
}
const LEAD = 1.2;

function tick(dt: number, slow = 1): void {
  if (import.meta.env.DEV && dev === 'auto') Object.assign(input, bot(state));
  else {
    controls.read(input, dt, Number(sens.value), slow);
    if (controls.touch) help(dt);
  }
  for (const e of step(state, input, dt)) react(e);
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
  const speed = shotSpeed(),
    kit = state.setup.role === 'cuav';
  for (const d of state.drones) {
    if (!seen(d)) continue;
    const p = view.project(d.pos, w, h);
    if (!p) continue;
    const range = distance(d);
    const size = Math.max(9, Math.min(48, (d.type === 'carrier' ? 6000 : 2600) / range));
    const named = known(d);
    g.strokeStyle = g.fillStyle = named ? COLOR[d.type] : '#ffffff';
    g.lineWidth = 1.2;
    g.strokeRect(p.x - size, p.y - size, size * 2, size * 2);
    g.fillText(`${named ? SPECS[d.type].name : 'CONTACT'} ${Math.round(range)}m`, p.x, p.y - size - 5);
    if (kit) {
      const held = state.lock?.id === d.id ? state.lock.held / state.kit.interceptor.lock : 0;
      const part = state.tool === 'interceptor' ? held : d.jam / SPECS[d.type].jam;
      if (part > 0) {
        g.strokeStyle = part >= 1 ? '#05d5aa' : '#00f0ff';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(p.x, p.y, size + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, part));
        g.stroke();
        g.lineWidth = 1.2;
      }
      if (state.tool === 'net' && range > state.kit.net.range + 40) continue;
    }
    if (assist.checked && speed && !(named && d.type === 'decoy')) {
      const l = view.project(leadPoint(d, speed), w, h);
      if (!l) continue;
      g.strokeStyle = '#fcee09';
      g.beginPath();
      g.arc(l.x, l.y, 6, 0, Math.PI * 2);
      g.moveTo(p.x, p.y);
      g.lineTo(l.x, l.y);
      g.stroke();
    }
  }
  // sight
  g.strokeStyle = state.overheated || (kit && state.flat && state.tool === 'jammer') ? '#ff2a6d' : '#00f0ff';
  g.lineWidth = 1.5;
  g.beginPath();
  // the kit's circle is the real size of the jammer's beam or the interceptor's lock zone
  const cone =
    !kit || state.tool === 'net' ? 0 : state.tool === 'jammer' ? state.kit.jammer.cone : state.kit.interceptor.cone;
  const ring = cone ? (Math.tan(cone) / Math.tan(view.fov() / 2)) * (h / 2) : 16;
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
  text('g-wave', duty ? `${left()} LEFT` : endless() ? `WAVE ${state.wave}` : `WAVE ${state.wave} / ${WAVES.length}`);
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
  for (const b of document.querySelectorAll<HTMLElement>('#g-touch [data-tool]'))
    b.setAttribute('aria-pressed', String(b.dataset.act === t));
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
    return !state.lock ? 'NO TARGET' : state.lock.held >= state.kit.interceptor.lock ? 'LOCKED — FIRE' : 'LOCKING…';
  }
  return input.thermal ? 'THERMAL' : '';
}

function draw(dt: number): void {
  view.sync(state, dt);
  view.render();
  drawHud();
  drawRadar();
  drawText();
}

view.engine.runRenderLoop(() => {
  if (standby && !duty) return; // waiting behind the map: draw nothing
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  controls.pollPad(dt);
  if (mode === 'playing') {
    watchSpeed(dt);
    const slow = friction();
    acc += dt;
    while (acc >= STEP && mode === 'playing') {
      acc -= STEP;
      tick(STEP, slow);
    }
    setIntensity(state.drones.filter((d) => d.delay <= 0).length / 14);
    if ((bannerLeft -= dt) <= 0) text('g-banner', '');
  }
  draw(mode === 'playing' ? dt : 0);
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
tellMap({ abhedya: 'gun-ready' });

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
        for (let t = 0; t < seconds && mode === 'playing'; t += STEP) tick(STEP);
      },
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
