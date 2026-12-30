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
import { LITE, createDetail, sharpest } from '../world3d/detail';
import { rehearse, stopWaiting, whenReady } from '../world3d/warm';
import {
  BURNER,
  JET,
  SPECS,
  dot,
  inSight,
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
import { KEYS, advise, pick, trigger, type Hint } from './coach';
import { press } from '../gunner/controls';
import { createControls } from './controls';
import { compass, drawHud, drawScreens, type Note } from './hud';
import { createLesson, type Lesson } from './lesson';
import { COARSE, REST, createView, type Quality } from './scene';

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
  gentle: boolean;
  guide: boolean;
  arm: boolean;
  tips: boolean;
  sens: string;
  quality: string;
  /** the first sortie of a raid explains the controls */
  told: boolean;
  /** the lesson has been flown */
  taught: boolean;
}
const prefs = load<Partial<Prefs>>('fighter', 1, {});
box('f-assist').checked = prefs.assist ?? true;
box('f-back').checked = prefs.back ?? false;
box('f-easy').checked = prefs.gentle ?? true;
box('f-guide').checked = prefs.guide ?? true;
box('f-auto').checked = prefs.arm ?? true;
box('f-tips').checked = prefs.tips ?? true;
box('f-sens').value = prefs.sens ?? '1';
if ([...pickOf('f-quality').options].some((o) => o.value === prefs.quality)) pickOf('f-quality').value = prefs.quality!;
let told = prefs.told === true,
  taught = prefs.taught === true;
function savePrefs(): void {
  save('fighter', 1, {
    assist: box('f-assist').checked,
    back: box('f-back').checked,
    gentle: box('f-easy').checked,
    guide: box('f-guide').checked,
    arm: box('f-auto').checked,
    tips: box('f-tips').checked,
    sens: box('f-sens').value,
    quality: pickOf('f-quality').value,
    told,
    taught,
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
let lesson: Lesson | null = null;
let notes: Note[] = []; // what just happened, written where it happened
/** The player has chosen a weapon: the computer leaves it alone for this target, and in any case for a while. */
let ownPick: { target: number; left: number } | null = null;
const KEEP = 10; // seconds

const controls = createControls(canvas, $('f-touch'), {
  playing: () => mode === 'playing',
  toggle: () => (mode === 'playing' ? pause() : mode === 'paused' && resume()),
  confirm: () => $('f-go').click(),
  grab,
  pixel: () => 1 / (innerHeight / 2 / Math.tan(view.fov() / 2)),
  tips: () => {
    box('f-tips').checked = !box('f-tips').checked;
    savePrefs();
  },
  skip: () => lesson?.skip(),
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
  $('f-learn').hidden = mode === 'paused';
  $('f-learn').classList.toggle('first', !taught);
  menu.hidden = false;
  $('f-go').focus();
}
function resume(): void {
  unlock();
  whenReady(view.scene, go);
}
function go(): void {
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
function prepare(learn = false): void {
  state = newSortie(duty?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, {
    bogeys: learn ? [] : (duty?.bogeys ?? (pickOf('f-who').value.split(',') as BogeyType[])),
    land: landPick(),
    raid: duty?.raid ?? 2,
    missiles: learn ? 8 : (duty?.arms ?? 8),
    drill: learn,
    relaxed: box('f-easy').checked,
    rain: duty?.rain,
    jammed: duty?.jammed,
  });
  view.reset();
  view.setPlace(landPick(), timePick(), state.pos, duty?.rain);
  controls.reset();
  early = 0;
  strain = 0;
  leaving = 0;
  notes = [];
  ownPick = null;
  lesson = learn ? createLesson(state) : null;
}
function learn(): void {
  prepare(true);
  mode = 'ready';
  $('f-feed').textContent = '';
  savePrefs();
  banner('', 0);
  resume();
}
/** The lesson is flown: back to the menu, or to the sortie that has been waiting. */
function learned(): void {
  taught = true;
  savePrefs();
  release();
  play('win');
  lesson = null;
  mode = 'ready';
  if (duty) return brief(duty, 'YOU CAN FLY');
  pickOf('f-who').value = 'jet';
  showMenu(
    'YOU CAN FLY',
    'Turn, climb, shoot, dodge: that is all of it. Now try one enemy jet. The yellow line goes on helping you.',
    '▶ FLY AGAINST A JET',
    false,
  );
}
function start(): void {
  prepare();
  mode = 'ready';
  $('f-feed').textContent = '';
  savePrefs();
  const n = state.bogeys.length;
  banner(duty ? `${n} ENEM${n > 1 ? 'IES' : 'Y'} AHEAD · DEFEND ${duty.place.toUpperCase()}` : 'WEAPONS FREE', 3);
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
  if (lesson) return showMenu('PAUSED', 'The lesson waits.', '▶ RESUME', true);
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
  stopWaiting();
  if (mode === 'playing') release();
  const fought = mode !== 'ready' && !lesson,
    place = (ids: number[]) => (fought ? ids.map((id) => id - 1) : []);
  const news: AirDone = {
    abhedya: 'air-done',
    fought,
    down: place(state.down),
    passed: place(state.passed),
    lost: fought && !!state.over?.lost,
    hurt: fought ? Math.round(100 - Math.max(0, state.hp)) : 0,
    arms: fought ? state.arms.radar + state.arms.heat : duty.arms,
    muted: isMuted(),
  };
  duty = lesson = null;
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
  $('f-kicker').textContent = `RAID ${d.raid} · ${d.bogeys.length} ENEM${d.bogeys.length > 1 ? 'IES' : 'Y'}`;
  if (told) return start();
  told = true;
  prepare();
  brief(d);
}
function brief(d: Sortie, title = `DEFEND ${d.place.toUpperCase()}`): void {
  const n = d.bogeys.length;
  showMenu(
    title,
    `${n === 1 ? 'One enemy is' : `${n} enemies are`} ahead. What you shoot down is gone from the map, what gets past you hits ${d.place}. Others in the raid may still be on their way. The raid waits while you fly.`,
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
const note = (pos: Vec, text: string, color: string) => notes.push({ pos: { ...pos }, text, color, age: 0 });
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
      if (e.mine) feed(e.kind === 'radar' ? 'Radar missile fired' : 'Heat seeker fired');
      break;
    case 'incoming':
      banner('MISSILE FIRED AT YOU', 1.6, true);
      play('alarm');
      break;
    case 'locked':
      play('click');
      break;
    case 'hit':
      view.spark(e.pos);
      play('click');
      note(e.pos, 'HIT', '#ffffff');
      break;
    case 'kill':
      view.burst(e.pos, e.bogey, e.vel);
      play(e.bogey === 'jet' ? 'killBig' : 'kill', { x: x(e.pos), vol: vol(e.pos) });
      note(e.pos, `✕ ${SPECS[e.bogey].name} DOWN`, '#5dff9b');
      if (!lesson) {
        const left = state.bogeys.filter((b) => b.hp > 0).length;
        banner(
          e.bogey === 'decoy'
            ? 'IT WAS ONLY A DECOY'
            : `YOU SHOT DOWN A ${SPECS[e.bogey].name}${left ? ` · ${left} LEFT` : ''}`,
        );
      }
      break;
    case 'miss':
      if (len(sub(e.pos, state.pos)) < 6000) view.burst(e.pos, 'missile');
      if (lesson && !e.mine) break; // the lesson says it
      banner(e.mine ? 'YOUR MISSILE MISSED' : 'YOU DODGED IT', 2, e.mine);
      break;
    case 'hurt':
      play(e.by === 'gun' ? 'thud' : 'damage', { x: 500 });
      view.shake(e.by === 'gun' ? 0.8 : 3);
      if (!lesson) banner(`YOU ARE HIT · ${Math.max(0, Math.round(state.hp))}% LEFT`, 2, true);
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
      else if (!locked(state))
        feed(state.lock ? 'Not yet: wait until it says SHOOT' : 'Nothing ahead to shoot at', true);
      break;
    case 'busy':
      feed('Your missile is still on its way');
      break;
    case 'over':
      banner(
        e.lost ? 'SHOT DOWN · YOU EJECTED SAFELY' : e.won ? 'ALL SHOT DOWN' : `${state.passed.length} GOT THROUGH`,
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
const detail = createDetail('jet', COARSE, (scale) => view.setQuality(LITE || scale >= COARSE ? 'low' : 'high', scale));
function applyQuality(): void {
  const q = pickOf('f-quality').value;
  if (q === 'auto') return detail.start(LITE ? 1.4 : sharpest(innerWidth, innerHeight, devicePixelRatio));
  detail.stop();
  view.setQuality(q as Quality);
}
menu.addEventListener('change', (e) => {
  savePrefs();
  if (e.target === pickOf('f-quality')) applyQuality();
  if (mode === 'ready' && !duty && ['f-land', 'f-time', 'f-who'].includes((e.target as HTMLElement).id)) prepare();
});
$('f-full').hidden = !document.fullscreenEnabled;
$('f-full').addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
});
$('f-go').addEventListener('click', () => (mode === 'paused' ? resume() : start()));
$('f-learn').addEventListener('click', learn);
$('f-restart').addEventListener('click', () => (duty ? backToMap() : lesson ? learn() : start()));
$('f-exit').addEventListener('click', () => tellMap({ abhedya: 'gun-exit', muted: isMuted() }));
$('f-leave').addEventListener('click', backToMap);
// while the other thumb steers, a browser makes no click of a tap
$('f-leave').addEventListener('touchend', (e) => {
  e.preventDefault();
  press($('f-leave'));
  backToMap();
});
box('f-mute').checked = isMuted();
box('f-mute').addEventListener('change', () => setMuted(box('f-mute').checked));
setFrame(0, 1000, 500);

// ---------- loop ----------
let early = 0; // seconds for which a press of FIRE still counts
/** On a phone FIRE is often tapped a moment too soon: the missile then goes as soon as it can. */
function keepTrigger(dt: number): void {
  early = input.launch && state.weapon !== 'gun' ? 4 : Math.max(0, early - dt);
  if (!early) return;
  const { ready, why } = trigger(state);
  input.launch = ready;
  if (ready || why === 'ON ITS WAY') early = 0;
  if (!ready && early === 4)
    banner(why === 'ON ITS WAY' ? 'YOUR MISSILE IS STILL ON ITS WAY' : `NOT YET · ${WHY[why] ?? 'WAIT FOR IT'}`, 2);
}
/** Every button says what it did, or why it could do nothing. */
function answer(): void {
  if (input.next) {
    const seen = inSight(state);
    if (seen.length < 2) feed(seen.length ? 'No other enemy in sight' : 'No enemy in reach yet');
    else feed('Next enemy');
  }
  if (input.flare && !threat(state)) feed('Flares dropped. No missile is after you');
  if (input.weapon) {
    const n = input.weapon === 'gun' ? state.rounds : state.arms[input.weapon];
    feed(`${{ radar: 'Radar missiles', heat: 'Heat seekers', gun: 'Gun' }[input.weapon]}: ${n} left`);
  }
}
const WHY: Record<string, string> = {
  'TOO FAR': 'THE ENEMY IS TOO FAR AWAY',
  AIMING: 'IT FIRES WHEN IT HAS LOCKED ON',
  TURN: 'TURN TOWARDS THE ENEMY',
  'NO ENEMY': 'NOBODY TO SHOOT AT',
  EMPTY: 'NO MISSILES LEFT',
};
function tick(dt: number): void {
  if (auto)
    Object.assign(input, { gun: false, launch: false, flare: false, next: false, weapon: undefined }, bot(state));
  else {
    const help = box('f-assist').checked;
    controls.read(
      input,
      dt,
      box('f-back').checked,
      Number(box('f-sens').value),
      help ? state : null,
      box('f-guide').checked,
      box('f-auto').checked ? state : null,
    );
    if (controls.touch) keepTrigger(dt);
    if (input.weapon) ownPick = { target: state.lock?.id ?? 0, left: KEEP };
    if (ownPick && (ownPick.left -= dt) <= 0 && ownPick.target !== (state.lock?.id ?? 0)) ownPick = null;
    answer();
    if (lesson?.weapon) input.weapon = lesson.weapon;
    else if (box('f-auto').checked && !ownPick) input.weapon = pick(state);
  }
  input.assist = auto || box('f-assist').checked;
  const events = step(state, input, dt);
  for (const e of events) react(e);
  lesson?.step(events, dt);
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

/** Writes only what has changed: this runs every frame. */
function put(id: string, text: string): void {
  const el = $(id);
  if (el.textContent !== text) el.textContent = text;
}
/** The one line that says what to do now, and the score. */
let shown = '',
  shownFor = 0;
let hint: Hint | null = null;
function coach(dt: number): void {
  const keys = KEYS[controls.device],
    steer = { mouse: 'Move the mouse', touch: 'Put your left thumb down and slide it', pad: 'Push the left stick' }[
      controls.device
    ];
  const next = state.over
    ? null
    : lesson
      ? lesson.hint(keys, steer)
      : box('f-tips').checked
        ? advise(state, keys)
        : null;
  // a line stays long enough to be read, unless something more pressing comes up
  shownFor += dt;
  const kind = next ? next.text.replace(/[\d.]+/g, '') : '';
  if (kind === shown || shownFor > 0.5 || next?.act || next?.tone === 'danger') {
    if (kind !== shown) shownFor = 0;
    shown = kind;
    hint = next;
  }
  const box_ = $('f-coach');
  box_.hidden = !hint;
  if (hint) {
    put('f-say', hint.text);
    put('f-more', hint.more ?? '');
    box_.dataset.tone = hint.tone;
    box_.dataset.side = hint.side ?? '';
  }
  put('f-part', lesson && !lesson.over ? `LESSON ${lesson.at + 1} OF ${lesson.total}` : '');
  $('f-skip').hidden = !lesson;
  for (const act of ['fire', 'flare'])
    document.querySelector(`[data-act="${act}"]`)!.classList.toggle('now', hint?.act === act);
  const n = state.bogeys.length;
  put('f-score', lesson ? '' : `✕ ${state.down.length} DOWN   ◇ ${n} LEFT   ♥ ${Math.max(0, Math.round(state.hp))}%`);
  $('f-score').classList.toggle('bad', state.hp <= 50);
}

function draw(dt: number): void {
  panel(dt);
  picture(dt);
}
/** The 3D view and what is drawn over it. */
function picture(dt: number): void {
  notes = notes.filter((x) => (x.age += dt) < 2.6);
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
  drawHud(hud, view, state, {
    course: duty?.course ?? 0,
    place: duty?.place ?? 'base',
    stick: controls.touch || input.assist ? null : { x: input.roll, y: input.pitch },
    aim: controls.aim,
    notes,
    coached: !!hint,
    strain,
    time: clock,
  });
}
/** The words and the buttons: they keep up even where the picture cannot. */
function panel(dt: number): void {
  clock += dt;
  coach(dt);
  const text = { radar: 'RADAR', heat: 'HEAT', gun: 'GUN' }[state.weapon];
  if ($('f-arm').textContent !== text) $('f-arm').textContent = text;
  document.querySelector<HTMLElement>('[data-act="look"]')!.setAttribute('aria-pressed', String(controls.follow));
  $('f-gas').querySelector('i')!.style.height = `${controls.throttle * 100}%`;
  const t = controls.thumb,
    s = $('f-stick');
  // it rests where the thumb should go, and moves under it
  s.classList.toggle('held', !!t);
  s.style.left = t ? `${t.base.x}px` : '';
  s.style.top = t ? `${t.base.y}px` : '';
  (s.lastElementChild as HTMLElement).style.transform = t ? `translate(${t.x * 46}px, ${-t.y * 46}px)` : '';
  const { ready, why } = trigger(state);
  put('f-why', why);
  document.querySelector('[data-act="fire"]')!.classList.toggle('off', !ready);
}

let drawn = 0, // when the last picture was ordered
  waited = 0; // game time since then
view.engine.runRenderLoop(() => {
  if (standby && !duty) return; // waiting behind the map: draw nothing
  const now = performance.now(),
    took = now - last,
    real = Math.min(0.1, took / 1000 || 0);
  last = now;
  // Every frame moves the world by its own time, evened out. Steps of a fixed length would leave some frames without
  // one and give others two, and the view would shudder.
  pace += (real - pace) * 0.2;
  const dt = pace;
  controls.pollPad(dt);
  if (mode === 'playing') {
    const n = Math.max(1, Math.round(dt / STEP));
    for (let i = 0; i < n && !state.over; i++) tick(dt / n);
    if (lesson?.over) learned();
    else if (state.over && (leaving -= dt) <= 0) finish();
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
  const playing = mode === 'playing';
  panel(playing ? dt : 0);
  if (playing) waited += dt;
  // a slow chip gets a new picture when it is through with the last; behind a menu a few a second are plenty
  if (!view.ready() || (!playing && now - drawn < 150)) return;
  if (playing) detail.frame(now - drawn);
  drawn = now;
  picture(waited);
  waited = 0;
});
addEventListener('resize', () => view.resize());

applyQuality();
$('f-learn').classList.toggle('first', !taught);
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
// everything is compiled and drawn once before the map may show it
if (standby) prepare();
whenReady(view.scene, () =>
  rehearse(
    view.scene,
    () => draw(0),
    () => tellMap({ abhedya: 'gun-ready' }),
  ),
);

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
      learn,
      get lesson() {
        return lesson;
      },
      get hint() {
        return hint;
      },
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
