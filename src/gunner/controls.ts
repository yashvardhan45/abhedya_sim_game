// Everything the player can aim and fire with: mouse, keyboard, touch and gamepad.
// read() turns whatever happened since the last step into the input the rules understand.
import { fovFor, swipeGain } from './aim';
import type { Device } from './coach';
import { MAX_PITCH, MIN_PITCH, TOOLS, type Input, type Tool } from './sim';

export interface Handlers {
  playing(): boolean;
  /** pause while playing, resume while paused */
  toggle(): void;
  /** the gamepad's A button in a menu */
  confirm(): void;
  zoom(on: boolean): void;
  thermal(on: boolean): void;
  /** H: the line that says what to do, on or off */
  tips?(): void;
  /** N: on to the next part of the lesson */
  skip?(): void;
}

/** A tool picked by hand stays in hand this long after it was last used. */
const HOLD = 8;
const DEAD = 0.16;
/** Stick position to speed: nothing in the middle, then gentle, then fast. */
export function stick(v: number): number {
  const a = Math.abs(v);
  if (!(a > DEAD)) return 0; // also catches NaN from odd pads
  const t = Math.min(1, (a - DEAD) / (1 - DEAD));
  return Math.sign(v) * t * t;
}

export const nextTool = (t: Tool, by = 1): Tool => TOOLS[(TOOLS.indexOf(t) + by + TOOLS.length) % TOOLS.length];

// standard gamepad layout
const PAD = { a: 0, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, start: 9 };

/** Shows that a button felt the finger, whatever it goes on to do. */
export function press(b: HTMLElement): void {
  b.classList.remove('felt');
  void b.offsetWidth; // starts the flash anew
  b.classList.add('felt');
}

export function createControls(canvas: HTMLElement, buttons: HTMLElement, on: Handlers) {
  const keys = new Set<string>();
  let tool: Tool = 'jammer';
  let held = 0; // seconds for which the player's own choice of tool still stands
  let letGo = false; // the fire button counts again once it was released
  let gamepad = false; // the last thing used was a gamepad
  let tx = 0,
    ty = 0; // the same from a finger, already to the scale of the picture
  let dx = 0,
    dy = 0; // aim movement waiting to be read, in radians before sensitivity
  let mouseFire = false,
    touchFire = false,
    padFire = false;
  let reload = false;
  let zoomed = false,
    thermal = false;
  let touch = matchMedia('(pointer: coarse)').matches;
  let padBefore: boolean[] = [];

  const setZoom = (v: boolean) => {
    if (v !== zoomed) on.zoom((zoomed = v));
  };
  const setThermal = (v: boolean) => {
    if (v !== thermal) on.thermal((thermal = v));
  };
  const take = (t: Tool) => {
    tool = t;
    held = HOLD;
  };
  const setTouch = (v: boolean) => {
    touch = v;
    document.body.classList.toggle('touch', v);
  };
  setTouch(touch);

  // ---------- mouse ----------
  addEventListener('mousemove', (e) => {
    if (!on.playing()) return;
    gamepad = false;
    dx += e.movementX * 0.0022;
    dy -= e.movementY * 0.0022;
  });
  canvas.addEventListener('mousedown', (e) => {
    if (!on.playing()) return;
    if (e.button === 0) mouseFire = true;
    if (e.button === 2) setZoom(true);
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) mouseFire = false;
    if (e.button === 2) setZoom(false);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (on.playing() && e.deltaY) take(nextTool(tool, Math.sign(e.deltaY)));
    },
    { passive: false },
  );

  // ---------- keyboard ----------
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) on.toggle();
      return;
    }
    if (!on.playing()) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyR') reload = true; // also when it is let go before the next step
    if (e.code === 'KeyT') setThermal(!thermal);
    if (e.code === 'KeyQ') take(nextTool(tool));
    if (e.code === 'KeyH') on.tips?.();
    if (e.code === 'KeyN') on.skip?.();
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n >= 0) take(TOOLS[n]);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));

  // ---------- touch: drag anywhere to aim, including from the fire button ----------
  const fingers = new Map<number, { x: number; y: number; t: number; speed: number; fire: boolean }>();
  /** The first finger on an empty screen: whatever is still held according to the list was let go unseen. */
  const first = (e: PointerEvent) => {
    if (!e.isPrimary || e.pointerType === 'mouse') return;
    fingers.clear();
    touchFire = false;
  };
  const down = (e: PointerEvent, fire: boolean) => {
    if (e.pointerType === 'mouse') return;
    first(e);
    e.preventDefault(); // no imitation mouse events afterwards
    setTouch(true);
    if (!on.playing()) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp, speed: 0, fire });
    if (fire) touchFire = true;
  };
  canvas.addEventListener('pointerdown', (e) => down(e, false));
  addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const mx = e.clientX - f.x,
      my = e.clientY - f.y,
      ms = Math.max(1, e.timeStamp - f.t);
    f.speed += (Math.hypot(mx, my) / ms - f.speed) * Math.min(1, ms / 40); // smoothed: events come unevenly
    // a slow finger drags the picture along exactly; a swipe turns much farther
    const k = ((2 * Math.tan(fovFor(innerWidth / innerHeight, zoomed) / 2)) / innerHeight) * swipeGain(f.speed);
    tx += mx * k;
    ty -= my * k;
    f.t = e.timeStamp;
    f.x = e.clientX;
    f.y = e.clientY;
  });
  const lift = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    touchFire = [...fingers.values()].some((f) => f.fire);
  };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
  buttons.addEventListener('pointerdown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!b) return;
    press(b);
    first(e);
    const act = b.dataset.act!;
    if (act === 'fire') {
      if (e.pointerType === 'mouse') mouseFire = on.playing();
      return down(e, true);
    }
    e.preventDefault();
    if (act === 'pause') return on.toggle();
    if (!on.playing()) return;
    if (act === 'reload') reload = true;
    else if (act === 'zoom') setZoom(!zoomed);
    else if (act === 'thermal') setThermal(!thermal);
    else if (act === 'skip') on.skip?.();
    else take(act as Tool);
  });

  // ---------- gamepad ----------
  function pad(): Gamepad | null {
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') return p;
    return null;
  }
  /** Call once a frame. The left and right sticks both aim. */
  function pollPad(dt: number): void {
    const p = pad();
    const now = p ? p.buttons.map((b) => b.pressed || b.value > 0.4) : [];
    const hit = (i: number) => now[i] && !padBefore[i];
    if (p) {
      if (now.includes(true) || p.axes.some((a) => stick(a))) gamepad = true;
      if (hit(PAD.start)) on.toggle();
      else if (!on.playing() && hit(PAD.a)) on.confirm();
      else if (on.playing()) {
        const x = stick(p.axes[0]) + stick(p.axes[2]),
          y = stick(p.axes[1]) + stick(p.axes[3]);
        dx += Math.max(-1, Math.min(1, x)) * 2.4 * dt;
        dy -= Math.max(-1, Math.min(1, y)) * 1.7 * dt;
        if (now[PAD.lt] !== !!padBefore[PAD.lt]) setZoom(now[PAD.lt]);
        if (hit(PAD.x)) reload = true;
        if (hit(PAD.y)) setThermal(!thermal);
        if (hit(PAD.lb)) take(nextTool(tool, -1));
        if (hit(PAD.rb)) take(nextTool(tool));
      }
    }
    padFire = !!now[PAD.rt] && on.playing();
    padBefore = now;
  }

  return {
    pollPad,
    get touch() {
      return touch;
    },
    get device(): Device {
      return gamepad ? 'pad' : touch ? 'touch' : 'mouse';
    },
    get zoomed() {
      return zoomed;
    },
    get thermal() {
      return thermal;
    },
    /** A finger is on the screen or a gamepad is connected: aim that deserves some help. */
    get thumbs() {
      return fingers.size > 0 || !!pad();
    },
    /**
     * `speed` is the player's setting; `slow` (0–1) eases thumbs and sticks near a target; `best` is the tool the
     * computer would take, which it does unless the player has just picked one.
     */
    read(input: Input, dt: number, speed: number, slow: number, best?: Tool): void {
      const k = speed * (zoomed ? 0.45 : 1);
      const thumb = fingers.size || pad() ? slow : 1;
      const key = 1.1 * dt;
      if (keys.has('ArrowLeft')) dx -= key;
      if (keys.has('ArrowRight')) dx += key;
      if (keys.has('ArrowUp')) dy += key;
      if (keys.has('ArrowDown')) dy -= key;
      input.yaw += (dx * k + tx * speed) * thumb;
      input.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, input.pitch + (dy * k + ty * speed) * thumb));
      dx = dy = tx = ty = 0;
      input.fire = mouseFire || touchFire || padFire || keys.has('Space');
      input.reload = reload || keys.has('KeyR');
      held = input.fire ? Math.max(held, held > 0 ? HOLD : 0) : held - dt;
      if (best && best !== tool && held <= 0) {
        tool = best;
        letGo = input.fire && best === 'net'; // a button still held for the jammer must not throw all the nets
      }
      letGo &&= input.fire && tool === 'net';
      if (letGo) input.fire = false;
      input.tool = tool;
      input.thermal = thermal;
      reload = false;
    },
    /** Lets go of everything (pause, end). The thermal sight stays as it was. */
    release(): void {
      keys.clear();
      fingers.clear();
      mouseFire = touchFire = padFire = reload = false;
      dx = dy = tx = ty = 0;
      setZoom(false);
    },
    reset(): void {
      tool = 'jammer';
      held = 0;
      setThermal(false);
    },
  };
}
export type Controls = ReturnType<typeof createControls>;
