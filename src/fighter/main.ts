// The cockpit, always in a frame of the game (index.html): either a sortie handed over in the middle of a raid, or a
// training flight with a menu of its own. Rules are in sim.ts, drawing in scene.ts and hud.ts, input in controls.ts.
import '@fontsource/orbitron/800.css';
import '@fontsource/share-tech-mono/400.css';
import '../styles/gunner.css';
import '../styles/fighter.css';
import { cockpit, isMuted, play, setCockpit, setFrame, setMuted, unlock } from '../game/audio';
import { readSortie, type AirDone, type DutyNews, type Sortie } from '../core/duty';
import { load, save } from '../core/storage';
import type { Land } from '../world3d/terrain';
import {
  BURNER,
  JET,
  SPECS,
  dot,
  len,
  locked,
  newSortie,
  nose,
  right,
  step,
  sub,
  threat,
  unit,
  cross,
  type BogeyType,
  type GameEvent,
  type Input,
  type State,
  type Vec,
} from './sim';
import { bot } from './bot';
import { createControls } from './controls';
import { compass, drawHud, drawScreens } from './hud';
import { REST, createView, type Quality } from './scene';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STEP = 1 / 60;
const canvas = $<HTMLCanvasElement>('f-3d');
const hud = $<HTMLCanvasElement>('f-hud');
const menu = $('f-menu');
const box = (id: string) => $<HTMLInputElement>(id);
const pickOf = (id: string) => $<HTMLSelectElement>(id);

interface Prefs {
  assist: boolean;
  back: boolean;
  easy: boolean;
  sens: string;
  quality: string;
  /** the first sortie of a raid explains the controls */
  briefed: boolean;
}
const prefs = load<Partial<Prefs>>('fighter', 1, {});
box('f-assist').checked = prefs.assist ?? true;
box('f-back').checked = prefs.back ?? false;
box('f-easy').checked = prefs.easy ?? matchMedia('(pointer: coarse)').matches;
box('f-sens').value = prefs.sens ?? '1';
if ([...pickOf('f-quality').options].some((o) => o.value === prefs.quality)) pickOf('f-quality').value = prefs.quality!;
let briefed = prefs.briefed === true;
function savePrefs(): void {
  save('fighter', 1, {
    assist: box('f-assist').checked,
    back: box('f-back').checked,
    easy: box('f-easy').checked,
    sens: box('f-sens').value,
    quality: pickOf('f-quality').value,
    briefed,
  } satisfies Prefs);
}

const link = new URLSearchParams(location.search);
/** Waiting behind a raid for a scramble, rather than running a training flight. */
const standby = link.has('standby');
let duty: Sortie | null = null;
const tellMap = (news: DutyNews) => window.parent.postMessage(news, location.origin);

const view = createView(canvas);
let mode: 'ready' | 'playing' | 'paused' | 'over' = 'ready';
let state: State = newSortie(1, { bogeys: ['jet'], land: 'mountain', raid: 1, missiles: 8 });
const input: Input = { pitch: 0, roll: 0, throttle: 0.8, assist: true };
let auto = false;
let pace = STEP, // the time a frame takes, evened out
  last = 0,
  clock = 0,
  bannerLeft = 0,
  strain = 0,
  screenAge = 1;
/** a pause for breath after the fight ends, before going back */
let leaving = 0;

const controls = createControls(canvas, $('f-touch'), {
  playing: () => mode === 'playing',
  toggle: () => (mode === 'playing' ? pause() : mode === 'paused' && resume()),
  confirm: () => $('f-go').click(),
  grab,
  leave: () => duty && backToMap(),
});

function banner(text: string, seconds = 2.4, bad = false): void {
  $('f-banner').textContent = text;
  $('f-banner').classList.toggle('bad', bad);
  bannerLeft = seconds;
}
function feed(text: string, bad = false): void {
  const li = document.createElement('li');
  li.textContent = text;
  if (bad) li.className = 'pink';
  const list = $('f-feed');
  list.prepend(li);
  while (list.children.length > 4) list.lastElementChild?.remove();
  setTimeout(() => li.remove(), 4000);
}

// ---------- start, pause, end ----------
function showMenu(title: string, text: string, go: string, restart: boolean): void {
  $('f-title').textContent = title;
  $('f-text').textContent = text;
  $('f-go').textContent = go;
  $('f-restart').hidden = !restart;
  menu.hidden = false;
  $('f-go').focus();
}
function resume(): void {
  unlock();
  menu.hidden = true;
  mode = 'playing';
  last = performance.now();
  pace = STEP;
  cockpit(true);
  if (!controls.touch) grab();
}
function grab(): void {
  try {
    void Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  } catch {
    /* not supported */
  }
}
const landPick = () => (duty ? duty.land : (pickOf('f-land').value as Land));
const timePick = () => (duty ? duty.time : (pickOf('f-time').value as Sortie['time']));
/** Sets up the fight and the world around it, without starting it. */
function prepare(): void {
  state = newSortie(duty?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, {
    bogeys: duty?.bogeys ?? (pickOf('f-who').value.split(',') as BogeyType[]),
    land: landPick(),
    raid: duty?.raid ?? 2,
    missiles: duty?.arms ?? 8,
    relaxed: box('f-easy').checked,
    rain: duty?.rain,
    jammed: duty?.jammed,
  });
  view.reset();
  view.setPlace(landPick(), timePick(), state.pos, duty?.rain);
  controls.reset();
  strain = 0;
  leaving = 0;
}
function start(): void {
  prepare();
  mode = 'ready';
  $('f-feed').textContent = '';
  savePrefs();
  const n = state.bogeys.length;
  banner(duty ? `${n} BOGEY${n > 1 ? 'S' : ''} AHEAD · DEFEND ${duty.place.toUpperCase()}` : 'WEAPONS FREE', 3);
  if (duty?.jammed) feed('Jamming: radar missiles need longer to lock on', true);
  if (duty?.rain) feed('Rain: heat seekers see less far', true);
  play('alarm');
  resume();
}
function release(): void {
  controls.release();
  cockpit(false);
  if (document.pointerLockElement) document.exitPointerLock();
}
function pause(): void {
  if (mode !== 'playing') return;
  if (state.over) return;
  mode = 'paused';
  release();
  showMenu(
    'PAUSED',
    duty
      ? `${state.bogeys.length} still in the air. Hand the jet back and its pilots carry on; what you shot down stays down.`
      : 'Everything waits.',
    '▶ RESUME',
    true,
  );
}
function backToMap(): void {
  if (!duty) return;
  if (mode === 'playing') release();
  const fought = mode !== 'ready',
    place = (ids: number[]) => (fought ? ids.map((id) => id - 1) : []);
  const news: AirDone = {
    abhedya: 'air-done',
    fought,
    down: place(state.down),
    passed: place(state.passed),
    lost: fought && !!state.over?.lost,
    arms: fought ? state.arms.radar + state.arms.heat : duty.arms,
    muted: isMuted(),
  };
  duty = null;
  mode = 'ready';
  menu.hidden = true;
  tellMap(news);
}
/** The game has handed over the jet. The first time the controls are explained; after that the player is in at once. */
function takeOver(d: Sortie): void {
  duty = d;
  mode = 'ready';
  box('f-mute').checked = isMuted();
  view.resize();
  $('f-kicker').textContent = `RAID ${d.raid} · ${d.bogeys.length} BOGEY${d.bogeys.length > 1 ? 'S' : ''}`;
  if (briefed) return start();
  briefed = true;
  prepare();
  showMenu(
    `DEFEND ${d.place.toUpperCase()}`,
    'You have the jet. Whatever you shoot down is gone from the map; whatever gets past you hits the city. The raid waits.',
    '▶ TAKE THE STICK',
    true,
  );
}
function finish(): void {
  if (duty) return backToMap();
  const { over } = state;
  mode = 'over';
  release();
  showMenu(
    over?.lost ? 'YOU EJECTED' : over?.won ? 'SKY CLEAR' : 'SOME GOT THROUGH',
    `${state.down.length} shot down, ${state.passed.length} got through, in ${Math.round(state.time)} seconds. ${state.shots} shots.`,
    '▶ FLY AGAIN',
    false,
  );
}

// ---------- what happened in a step ----------
const zero = { x: 0, y: 0, z: 0 };
function react(e: GameEvent): void {
  const x = (p: Vec) => 500 + 450 * dot(unit(sub(p, state.pos)), right(state)),
    vol = (p: Vec) => Math.max(0.15, Math.min(1, 1500 / len(sub(p, state.pos))));
  switch (e.type) {
    case 'shot':
      play('gun', { x: 500 });
      view.shake(0.12);
      break;
    case 'launch':
      play(e.mine ? 'launchBig' : 'launch', { x: 500 });
      if (e.mine) feed(e.kind === 'radar' ? 'FOX THREE: radar missile away' : 'FOX TWO: heat seeker away');
      break;
    case 'incoming':
      feed('Missile launched at you!', true);
      play('alarm');
      break;
    case 'locked':
      play('click');
      break;
    case 'hit':
      view.spark(e.pos);
      break;
    case 'kill':
      view.burst(e.pos, e.bogey, e.vel);
      play(e.bogey === 'jet' ? 'killBig' : 'kill', { x: x(e.pos), vol: vol(e.pos) });
      banner(e.bogey === 'decoy' ? 'ONLY A DECOY' : `SPLASH ONE · ${state.bogeys.filter((b) => b.hp > 0).length} LEFT`);
      feed(`${SPECS[e.bogey].name} shot down`);
      break;
    case 'miss':
      if (len(sub(e.pos, state.pos)) < 6000) view.burst(e.pos, 'missile');
      feed(e.mine ? 'Your missile missed' : 'You shook the missile off', e.mine);
      break;
    case 'hurt':
      play(e.by === 'gun' ? 'thud' : 'damage', { x: 500 });
      view.shake(e.by === 'gun' ? 0.8 : 3);
      feed(e.by === 'gun' ? 'Gun hits on you!' : 'You are hit!', true);
      break;
    case 'flare':
      view.flare(e.pos, e.vel);
      if (e.pos === state.pos || len(sub(e.pos, state.pos)) < 30) play('thud', { x: 500, vol: 0.5 });
      break;
    case 'passed':
      feed(`${SPECS[e.bogey].name} reached the city`, true);
      play('leak', { x: 500 });
      break;
    case 'empty':
      play('empty');
      if (state.weapon === 'gun') feed('Gun empty', true);
      else if (!state.arms[state.weapon])
        feed(state.weapon === 'heat' ? 'No heat seekers left' : 'No radar missiles left', true);
      else if (!locked(state)) feed(state.lock ? 'Wait for SHOOT' : 'No target: point the nose at a box', true);
      break;
    case 'over':
      banner(
        e.lost ? 'EJECTED · YOU ARE SAFE' : e.won ? 'SKY CLEAR' : `${state.passed.length} GOT THROUGH`,
        9,
        e.lost || !e.won,
      );
      if (e.lost) {
        view.burst(state.pos, 'jet', zero);
        view.shake(6);
      }
      play(e.won ? 'win' : 'lose');
      leaving = 2.6;
      break;
  }
}

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) pause();
});
document.addEventListener('visibilitychange', () => document.hidden && pause());
addEventListener('blur', pause);

// ---------- settings ----------
function applyQuality(): void {
  const q = pickOf('f-quality').value;
  view.setQuality(q === 'auto' ? (controls.touch ? 'medium' : 'high') : (q as Quality));
}
let slowFor = 0; // -1 once it has stepped down
function watchSpeed(dt: number): void {
  if (pickOf('f-quality').value !== 'auto' || slowFor < 0) return;
  slowFor = dt > 1 / 38 ? slowFor + dt : Math.max(0, slowFor - dt);
  if (slowFor < 3) return;
  view.setQuality('low');
  slowFor = -1;
}
menu.addEventListener('change', (e) => {
  savePrefs();
  if (e.target === pickOf('f-quality')) {
    slowFor = 0;
    applyQuality();
  }
  if (mode === 'ready' && !duty && ['f-land', 'f-time', 'f-who'].includes((e.target as HTMLElement).id)) prepare();
});
$('f-full').hidden = !document.fullscreenEnabled;
$('f-full').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
});
$('f-go').addEventListener('click', () => (mode === 'paused' ? resume() : start()));
$('f-restart').addEventListener('click', () => (duty ? backToMap() : start()));
$('f-exit').addEventListener('click', () => tellMap({ abhedya: 'gun-exit', muted: isMuted() }));
$('f-leave').addEventListener('click', backToMap);
box('f-mute').checked = isMuted();
box('f-mute').addEventListener('change', () => setMuted(box('f-mute').checked));
setFrame(0, 1000, 500);

// ---------- loop ----------
function tick(dt: number): void {
  if (auto)
    Object.assign(input, { gun: false, launch: false, flare: false, next: false, weapon: undefined }, bot(state));
  else {
    const help = box('f-assist').checked;
    controls.read(input, dt, box('f-back').checked, Number(box('f-sens').value), help ? state : null);
  }
  input.assist = auto || box('f-assist').checked;
  for (const e of step(state, input, dt)) react(e);
  controls.setWeapon(state.weapon);
}

/** Turns the head: with the target, back to the front, or wherever the player looks. */
function turnHead(dt: number): void {
  const { head } = controls;
  if (controls.looking) return;
  let yaw = 0,
    pitch = 0;
  const b = state.bogeys.find((x) => x.id === state.lock?.id) ?? state.bogeys[0],
    m = threat(state);
  const at = m && m.far < 2500 ? m.missile.pos : b?.pos;
  if (controls.follow && at) {
    const n = nose(state),
      r = right(state),
      u = unit(cross(n, r)),
      v = unit(sub(at, state.pos));
    yaw = Math.max(-2.6, Math.min(2.6, Math.atan2(dot(v, r), dot(v, n))));
    pitch = Math.max(-0.8, Math.min(1.3, Math.asin(Math.max(-1, Math.min(1, dot(v, u)))) - REST - 0.08));
  }
  const k = Math.min(1, dt * (controls.follow ? 6 : 4));
  head.yaw += (yaw - head.yaw) * k;
  head.pitch += (pitch - head.pitch) * k;
}

function draw(dt: number): void {
  clock += dt;
  turnHead(dt);
  view.sync(state, input, controls.head, dt);
  // a hard turn drains the blood from the head after a while, and it comes back slowly
  strain = Math.max(0, Math.min(1, strain + (state.g > 7.2 ? (state.g - 7) * 0.13 : -0.45) * dt));
  if ((screenAge += dt) > 1 / 12 || dt === 0) {
    screenAge = 0;
    drawScreens(view.screens.getContext() as unknown as CanvasRenderingContext2D, state, duty?.course ?? 0);
    view.screens.update();
  }
  view.render();
  const t = controls.thumb;
  drawHud(hud, view, state, {
    course: duty?.course ?? 0,
    place: duty?.place ?? 'base',
    stick: controls.touch || input.assist ? null : { x: input.roll, y: input.pitch },
    aim: controls.aim,
    strain,
    time: clock,
  });
  // the buttons that change
  const text = { radar: 'RADAR', heat: 'HEAT', gun: 'GUN' }[state.weapon];
  if ($('f-arm').textContent !== text) $('f-arm').textContent = text;
  document.querySelector<HTMLElement>('[data-act="look"]')!.setAttribute('aria-pressed', String(controls.follow));
  $('f-gas').querySelector('i')!.style.height = `${controls.throttle * 100}%`;
  const s = $('f-stick');
  s.hidden = !t;
  if (t) {
    s.style.left = `${t.base.x}px`;
    s.style.top = `${t.base.y}px`;
    (s.firstElementChild as HTMLElement).style.transform = `translate(${t.x * 46}px, ${-t.y * 46}px)`;
  }
}

view.engine.runRenderLoop(() => {
  if (standby && !duty) return; // waiting behind the map: draw nothing
  const now = performance.now(),
    real = Math.min(0.1, (now - last) / 1000 || 0);
  last = now;
  // Every frame moves the world by its own time, evened out. Steps of a fixed length would leave some frames without
  // one and give others two, and the view would shudder.
  pace += (real - pace) * 0.2;
  const dt = pace;
  controls.pollPad(dt);
  if (mode === 'playing') {
    watchSpeed(dt);
    const n = Math.max(1, Math.round(dt / STEP));
    for (let i = 0; i < n && !state.over; i++) tick(dt / n);
    if (state.over && (leaving -= dt) <= 0) finish();
    if ((bannerLeft -= dt) <= 0) $('f-banner').textContent = '';
    const m = threat(state);
    setCockpit({
      throttle: state.throttle,
      speed: state.speed,
      g: state.g,
      seek: state.weapon === 'gun' || !state.arms[state.weapon] || !state.lock ? 0 : locked(state) ? 1 : 0.5,
      warn: m ? Math.max(0.1, 1 - m.far / 7000) : 0,
    });
  }
  draw(mode === 'playing' ? dt : 0);
});
addEventListener('resize', () => view.resize());

applyQuality();
if (standby) {
  document.body.classList.add('duty');
  menu.hidden = true;
  $('f-restart').textContent = '◀ BACK TO THE MAP';
  addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== location.origin) return;
    if ((e.data as { abhedya?: unknown } | null)?.abhedya === 'gun-stop') return backToMap(); // Back was pressed
    const o = readSortie(e.data);
    if (!o) return;
    setMuted(o.muted);
    takeOver(o.sortie);
  });
} else {
  const who = link.get('who'),
    pick = (id: string, v: string | null) => {
      if (v && [...pickOf(id).options].some((o) => o.value === v)) pickOf(id).value = v;
    };
  pick('f-who', who);
  pick('f-land', link.get('land'));
  pick('f-time', link.get('time'));
  prepare();
}
tellMap({ abhedya: 'gun-ready' });

if (import.meta.env.DEV)
  Object.assign(window, {
    fighterDev: {
      get state() {
        return state;
      },
      get mode() {
        return mode;
      },
      start,
      pause,
      resume,
      backToMap,
      auto: (on: boolean) => (auto = on),
      /** Runs game time without waiting for frames; the picture gets one step a frame's worth. */
      advance(seconds: number) {
        for (let t = 0; t < seconds && mode === 'playing' && !state.over; t += STEP) {
          tick(STEP);
          view.sync(state, input, controls.head, STEP);
        }
      },
      draw,
      view,
      controls,
      input,
      frameMs(n = 30) {
        const t = performance.now();
        for (let i = 0; i < n; i++) draw(0);
        return (performance.now() - t) / n;
      },
      heading: () => compass(state.dir, duty?.course ?? 0),
      BURNER,
      JET,
    },
  });
