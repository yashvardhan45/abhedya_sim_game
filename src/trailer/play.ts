// Shows the trailer over the page: picture, words, sound, and the way out of it. The game is loaded behind it and starts
// up under the title, so that the ten seconds also hide the wait.
import { load } from '../core/storage';
import { GAME_AT, LENGTH, TITLE_AT, lineAt, type Line } from './cues';
import { createSound } from './score';
import { createShots } from './shots';
import { createStage, type Stage } from './stage';

const PATIENCE = 3500, // milliseconds the graphics driver gets to prepare the shaders
  GIVE_UP = 8; // seconds the title waits for the game before the plain loading screen takes over again
// two pictures and not one with moving parts: the browser can turn those while the page is busy
const EMBLEM = `<div class="tr-emblem" aria-hidden="true">
  <svg class="tr-rim" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="30" stroke-dasharray="2 5.85" /><circle cx="32" cy="32" r="24" stroke-dasharray="6 4" /></svg>
  <svg class="tr-disc" viewBox="0 0 64 64" fill="none"><circle cx="32" cy="32" r="14" /><path d="M32 2 36 10H28ZM32 62 36 54H28ZM2 32 10 36V28ZM62 32 54 36V28Z" />
  <path d="M32 18V8M32 46v10M18 32H8M46 32h10M22 22l-7-7M42 42l7 7M42 22l7-7M22 42l-7 7" /><circle class="tr-hub" cx="32" cy="32" r="4" /></svg></div>`;
const PAGE = `<canvas class="tr-film"></canvas><p class="tr-say" aria-live="off"></p>
  <div class="tr-card" hidden>${EMBLEM}<canvas class="tr-name" role="img" aria-label="Abhedya"></canvas><p>The shield that cannot be broken</p></div>
  <button type="button" class="tr-sound" hidden></button><button type="button" class="tr-skip">SKIP »</button>`;

/**
 * Paints the name once, glow and all. As text, the browser would paint it anew at every size while it flies in, which
 * takes half a second in all, just when the title should hit.
 */
function paintName(el: HTMLCanvasElement): void {
  const c = el.getContext('2d');
  if (!c) return;
  const em = Math.min(200, Math.max(90, innerWidth * 0.124 * Math.min(2, devicePixelRatio || 1))),
    font = `800 ${em}px Orbitron, sans-serif`,
    gap = em * 0.06,
    edge = em * 0.4; // room for the glow
  c.font = font;
  const wide = [...'ABHEDYA'].map((l) => c.measureText(l).width);
  el.width = Math.ceil(wide.reduce((a, b) => a + b + gap, -gap) + 2 * edge);
  el.height = Math.ceil(em * 0.74 + 2 * edge);
  const foot = edge + em * 0.73,
    fill = c.createLinearGradient(0, edge, 0, foot);
  for (const [at, colour] of [
    [0.2, '#ffffff'],
    [0.5, '#9fe9ff'],
    [0.58, '#1b9fd0'],
    [0.95, '#e8fbff'],
  ] as const)
    fill.addColorStop(at, colour);
  c.font = font; // a new size has cleared it
  c.fillStyle = fill;
  const word = (colour: string, blur: number, down: number) => {
    c.shadowColor = colour;
    c.shadowBlur = blur;
    c.shadowOffsetY = down;
    let x = edge;
    [...'ABHEDYA'].forEach((l, i) => {
      c.fillText(l, x, foot);
      x += wide[i] + gap;
    });
  };
  word('#000000', em * 0.1, em * 0.04);
  word('#00b8ffb0', em * 0.26, 0);
  word('#00b8ff60', em * 0.1, 0);
}

let running = false;

/** `start` brings up the page underneath. Done when the trailer is gone, whether it ran, was skipped or failed. */
export async function playTrailer(start: () => Promise<unknown>): Promise<void> {
  if (running) return;
  running = true;
  try {
    await show(start);
  } finally {
    running = false;
  }
}

function show(start: () => Promise<unknown>): Promise<void> {
  const root = document.createElement('div');
  root.id = 'trailer';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Trailer');
  root.innerHTML = PAGE;
  const find = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const canvas = find<HTMLCanvasElement>('.tr-film'),
    say = find('.tr-say'),
    card = find('.tr-card'),
    soundButton = find<HTMLButtonElement>('.tr-sound');
  // the game's own setting (see game/audio.ts, which is too large to load for this)
  const { muted, volume } = load<{ muted: boolean; volume: number }>('audio', 1, { muted: false, volume: 0.7 });

  let t = 0,
    last = 0,
    raf = 0,
    over = false,
    skipped = false,
    game: 'later' | 'coming' | 'there' = 'later',
    waited = 0,
    line: Line | null = null,
    stage: Stage | null = null,
    draw: ((t: number) => void) | null = null;
  let sound: ReturnType<typeof createSound> = null;

  function label(): void {
    if (!sound) return;
    soundButton.hidden = false;
    const waiting = sound.on && sound.blocked;
    soundButton.textContent = waiting ? '♪ TAP FOR SOUND' : sound.on ? '♪ SOUND ON' : '♪ SOUND OFF';
    soundButton.classList.toggle('ask', waiting);
  }
  function bring(): void {
    if (game !== 'later') return;
    game = 'coming';
    // a moment later, so that the title is on the screen before the page is busy
    setTimeout(() => {
      start().then(
        () => (game = 'there'),
        (e) => {
          console.error(e);
          leave(); // the loading screen says what to do
        },
      );
    }, 60);
  }

  // ---------- how sharp: as sharp as the graphics chip can keep up with ----------
  const thumb = matchMedia('(pointer: coarse)').matches;
  let share = 1,
    drawn = 0,
    busy = 0, // times the chip was still at the last picture
    since = 0.4; // the very first pictures are always slow
  function fit(): void {
    stale = false;
    if (!stage) return;
    const w = canvas.clientWidth || innerWidth,
      h = canvas.clientHeight || innerHeight,
      most = thumb ? 620e3 : 1300e3,
      k = Math.min(devicePixelRatio || 1, Math.sqrt(most / (w * h))) * share;
    stage.resize(w * k, h * k, share > 0.7);
  }
  let stale = false; // a new size clears the picture, so it waits for the moment the next one is drawn
  const resized = () => (stale = true);
  function judge(): void {
    if (t < since) drawn = busy = 0;
    if (t - since < 0.5 || t >= TITLE_AT) return; // under the title it is the game that keeps the page busy
    const rate = drawn / (t - since),
      late = busy / Math.max(1, busy + drawn);
    drawn = busy = 0;
    since = t;
    if (late > 0.3 && share > 0.45) {
      share = Math.max(0.45, share * (late > 0.6 ? 0.6 : 0.8));
      stale = true;
    } else if (late > 0.5 && rate < 6 && t > 1.5 && t < TITLE_AT) t = TITLE_AT; // a slide show: straight to the title
  }

  function picture(now: number): void {
    if (over) return;
    raf = requestAnimationFrame(picture);
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;
    if (document.hidden) return;
    t += dt;
    if (t >= GAME_AT || skipped) bring();
    if (t >= TITLE_AT && card.hidden) card.hidden = false;
    const next = lineAt(t);
    if (next !== line) {
      line = next;
      // a new element, so that its movement starts afresh
      say.replaceChildren();
      if (line) {
        const s = document.createElement('span');
        s.textContent = line.text;
        s.className = line.foe ? 'tr-foe' : '';
        s.style.animationDuration = `${line.to - line.from}s`;
        say.append(s);
      }
    }
    if (game === 'there' && (t >= LENGTH || skipped)) return leave();
    if (t >= LENGTH || skipped) {
      waited += dt;
      if (waited > GIVE_UP) return leave();
    }
    sound?.follow(t);
    if (!draw || !stage || skipped) return;
    judge();
    if (!stage.open()) return void busy++;
    try {
      if (stale) fit();
      draw(t);
      drawn++;
    } catch (e) {
      console.error(e);
      draw = null; // the words and the title carry on alone
    }
  }
  function skip(): void {
    if (skipped || over) return;
    skipped = true;
    sound?.end(0.25);
    root.classList.add('skipped');
    card.hidden = false;
    say.replaceChildren();
    bring();
  }

  // ---------- keys and taps ----------
  function key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['Escape', 'Enter', ' '].includes(e.key) && !(e.target === soundButton && e.key !== 'Escape')) {
      e.preventDefault();
      e.stopPropagation();
      skip();
    } else if (sound?.on) sound.allow();
  }
  root.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (b?.className === 'tr-skip') return skip();
    if (!sound) return;
    if (b && !(sound.on && sound.blocked)) sound.on = !sound.on;
    sound.allow();
    label();
  });
  const seen = () => document.hidden && sound?.halt();
  const outside = () => skip();

  let done!: () => void;
  const gone = new Promise<void>((r) => (done = r));
  function leave(): void {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    removeEventListener('keydown', key, true);
    removeEventListener('resize', resized);
    removeEventListener('trailer:skip', outside);
    document.removeEventListener('visibilitychange', seen);
    if (!skipped) sound?.end(1.4);
    root.classList.add('out');
    setTimeout(() => {
      root.remove();
      stage?.end();
    }, 550);
    done();
  }

  addEventListener('keydown', key, true);
  addEventListener('resize', resized);
  addEventListener('trailer:skip', outside);
  document.addEventListener('visibilitychange', seen);
  document.body.append(root);
  const name = () => paintName(find<HTMLCanvasElement>('.tr-name'));
  // in the plain letters of the system until its own have arrived
  void (document.fonts?.load('800 40px Orbitron') ?? Promise.resolve()).then(name, name);

  const go = () => {
    if (over) return;
    root.classList.add('on');
    label();
    last = performance.now();
    raf = requestAnimationFrame(picture);
  };
  try {
    stage = createStage(canvas);
  } catch (e) {
    console.error(e);
  }
  // while the graphics driver is at work
  sound = createSound(volume, label);
  if (sound && muted) sound.on = false;
  const began = performance.now();
  /** Waits for the shaders without holding up the page. */
  (function prepare() {
    if (over) return;
    try {
      if (stage && !stage.ready() && performance.now() - began < PATIENCE && !skipped)
        return void setTimeout(prepare, 16);
      if (stage?.ready() && !skipped) {
        fit();
        draw = createShots(stage, thumb ? 0.6 : 1);
        // the chip takes longest over the first pictures; the clock waits until it has them
        draw(0);
        draw(0);
        const sent = performance.now();
        return void (function warm() {
          if (over) return;
          if (stage.open() || skipped || performance.now() - sent > PATIENCE) go();
          else setTimeout(warm, 8);
        })();
      }
    } catch (e) {
      console.error(e);
      draw = null;
    }
    // without 3D pictures there is only the title to show
    if (!draw) t = TITLE_AT;
    go();
  })();
  return gone;
}
