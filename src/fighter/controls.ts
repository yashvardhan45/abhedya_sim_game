// Flying with a mouse, a keyboard, a thumb or a gamepad. read() turns it all into the input the rules understand.
import { press, stick as curve } from '../gunner/controls';
import { pace, target } from './coach';
import { WEAPONS, bearing, mark, nose, sub, unit, wrap, type Input, type State, type Vec, type Weapon } from './sim';

export interface Handlers {
  playing(): boolean;
  toggle(): void;
  confirm(): void;
  /** takes hold of the mouse */
  grab(): void;
  /** how many radians one pixel in the middle of the view is */
  pixel?(): number;
  /** shows or hides the instructions, and goes on to the next part of the lesson */
  tips?(): void;
  skip?(): void;
  /** back to the map */
  leave(): void;
}
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, l3: 10, r3: 11 };

/** Aiming help: how near the ring or the nose must be to a target, and how little the stick may be held over. */
const CATCH = { ring: 0.1, nose: 0.24, stick: 0.12, turn: 0.35 };

export function createControls(canvas: HTMLElement, buttons: HTMLElement, on: Handlers) {
  const keys = new Set<string>();
  const stick = { x: 0, y: 0 }; // where the mouse or the thumb holds it
  const mouse = { x: 0, y: 0 }; // moved since the last step
  const edge = { x: 0, y: 0 }; // where a mouse that could not be caught pushes against the side of the window
  let aim: { yaw: number; pitch: number } | null = null; // with flying help, the mouse points where to fly
  let still = 0; // seconds since the mouse last moved
  let was = 0; // the course a step ago
  let caught = false; // the ring is on a target
  const arrows = { x: 0, y: 0 }; // keys move the stick smoothly rather than at once
  const head = { yaw: 0, pitch: 0 };
  let throttle = 0.8;
  let looking = false;
  let follow = false; // the head keeps the target in view
  let fire = false,
    padFire = false;
  let once: Pick<Input, 'launch' | 'flare' | 'next' | 'weapon'> = {};
  let weapon: Weapon = 'radar';
  let touch = matchMedia('(pointer: coarse)').matches;
  let padBefore: boolean[] = [];
  let padOn = false;
  let padLast = false; // the gamepad was used last, so the hints name its buttons
  const setTouch = (v: boolean) => {
    touch = v;
    document.body.classList.toggle('touch', v);
  };
  setTouch(touch);
  const clampStick = () => {
    const l = Math.hypot(stick.x, stick.y);
    if (l > 1) {
      stick.x /= l;
      stick.y /= l;
    }
  };
  const pull = () => {
    fire = true;
    once.launch = true;
  };
  const cycle = (by = 1) => (once.weapon = WEAPONS[(WEAPONS.indexOf(weapon) + by + 3) % 3]);
  const turnHead = (dx: number, dy: number) => {
    follow = false;
    head.yaw = Math.max(-2.7, Math.min(2.7, head.yaw + dx));
    head.pitch = Math.max(-0.9, Math.min(1.3, head.pitch + dy));
  };

  // ---------- mouse ----------
  addEventListener('mousemove', (e) => {
    if (!on.playing() || touch) return;
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) padLast = false;
    if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return; // some browsers report wild jumps
    if (looking) return turnHead(e.movementX * 0.0032, -e.movementY * 0.0032);
    const push = (at: number, size: number) => (at < size * 0.04 ? -1 : at > size * 0.96 ? 1 : 0),
      free = !document.pointerLockElement;
    edge.x = free ? push(e.clientX, innerWidth) : 0;
    edge.y = free ? push(e.clientY, innerHeight) : 0;
    mouse.x += e.movementX;
    mouse.y += e.movementY;
  });
  canvas.addEventListener('mousedown', (e) => {
    if (!on.playing() || touch) return;
    if (!document.pointerLockElement) on.grab(); // refused right after Escape: a click tries again
    if (e.button === 0) pull();
    if (e.button === 2) looking = true;
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) fire = false;
    if (e.button === 2) looking = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (on.playing() && e.deltaY) throttle = Math.max(0, Math.min(1, throttle - Math.sign(e.deltaY) * 0.07));
    },
    { passive: false },
  );

  // ---------- keyboard ----------
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) on.toggle();
      return;
    }
    if (!on.playing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Space') once.launch = true;
      if (e.code === 'KeyE' || e.code === 'KeyF') once.flare = true;
      if (e.code === 'KeyT' || e.code === 'Tab') once.next = true;
      if (e.code === 'KeyQ') cycle();
      if (e.code === 'KeyV') follow = !follow;
      if (e.code === 'KeyG' || e.code === 'KeyM') return on.leave();
      if (e.code === 'KeyH') on.tips?.();
      if (e.code === 'KeyN') on.skip?.();
      const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
      if (n >= 0) once.weapon = WEAPONS[n];
    }
    keys.add(e.code);
    padLast = false;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));

  // ---------- touch: the left thumb is the stick, the right thumb looks round ----------
  interface Finger {
    x: number;
    y: number;
    use: 'stick' | 'look' | 'fire' | 'gas';
  }
  const fingers = new Map<number, Finger>();
  let base: { x: number; y: number } | null = null;
  const REACH = () => Math.min(80, innerHeight * 0.2);
  /** Close to the edge of the screen there is less room for the thumb, so less of it is enough for full stick. */
  const room = (space: number) => Math.max(28, Math.min(REACH(), space - 10));
  const dropFingers = () => {
    if (base) stick.x = stick.y = 0; // the thumb may have lifted unseen
    fingers.clear();
    base = null;
    fire = false;
  };
  /** The first finger on an empty screen: whatever is still held according to the list was let go unseen. */
  const first = (e: PointerEvent) => {
    if (e.isPrimary && e.pointerType !== 'mouse') dropFingers();
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return setTouch(false); // a laptop with a touch screen has both
    e.preventDefault();
    setTouch(true);
    first(e);
    if (!on.playing()) return;
    const left = e.clientX < innerWidth * 0.5;
    if (left && !base) {
      base = { x: e.clientX, y: e.clientY };
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, use: 'stick' });
    } else fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, use: 'look' });
  });
  const gasTo = (el: HTMLElement, y: number) => {
    const r = el.getBoundingClientRect();
    throttle = Math.max(0, Math.min(1, 1 - (y - r.top) / Math.max(1, r.height)));
  };
  addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (f.use === 'stick' && base) {
      // the ring comes along when the thumb slides past its edge, so that turning back answers at once
      const far = Math.hypot(e.clientX - base.x, e.clientY - base.y),
        over = Math.max(0, 1 - REACH() / Math.max(1, far));
      base.x += (e.clientX - base.x) * over;
      base.y += (e.clientY - base.y) * over;
      const x = e.clientX - base.x,
        y = e.clientY - base.y;
      stick.x = x / room(x < 0 ? base.x : Infinity);
      stick.y = -y / room(y > 0 ? innerHeight - base.y : base.y);
      clampStick();
    } else if (f.use === 'look') turnHead((e.clientX - f.x) * 0.006, -(e.clientY - f.y) * 0.006);
    else if (f.use === 'gas') gasTo(document.getElementById('f-gas')!, e.clientY);
    f.x = e.clientX;
    f.y = e.clientY;
  });
  const lift = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    fingers.delete(e.pointerId);
    if (f.use === 'stick') {
      base = null;
      stick.x = stick.y = 0;
    }
    if (f.use === 'fire') fire = false;
  };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
  buttons.addEventListener('pointerdown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-act]');
    if (!b) return;
    e.preventDefault();
    first(e);
    press(b);
    const act = b.dataset.act!;
    if (act === 'pause') return on.toggle();
    if (!on.playing()) return;
    if (act === 'fire') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, use: 'fire' });
      pull();
    } else if (act === 'gas') {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, use: 'gas' });
      gasTo(b, e.clientY);
    } else if (act === 'flare') once.flare = true;
    else if (act === 'next') once.next = true;
    else if (act === 'arm') cycle();
    else if (act === 'look') follow = !follow;
    else if (act === 'skip') on.skip?.();
  });

  // ---------- gamepad ----------
  function pollPad(dt: number): void {
    let p: Gamepad | null = null;
    for (const x of navigator.getGamepads?.() ?? []) if (x?.connected && x.mapping === 'standard') p = x;
    const now = p ? p.buttons.map((b) => b.pressed || b.value > 0.4) : [],
      hit = (i: number) => now[i] && !padBefore[i];
    padOn = false;
    padGas = 0;
    if (now.some(Boolean)) padLast = true;
    if (p) {
      if (hit(PAD.start)) on.toggle();
      else if (!on.playing() && hit(PAD.a)) on.confirm();
      else if (on.playing()) {
        const x = curve(p.axes[0]),
          y = -curve(p.axes[1]);
        if (x || y) {
          stick.x = x;
          stick.y = y;
          padOn = padLast = true;
        } else if (padWas) stick.x = stick.y = 0;
        const lx = curve(p.axes[2]),
          ly = curve(p.axes[3]);
        if (lx || ly) turnHead(lx * 2.6 * dt, -ly * 2 * dt);
        if (hit(PAD.rt) || hit(PAD.a)) once.launch = true;
        if (hit(PAD.b) || hit(PAD.x)) once.flare = true;
        if (hit(PAD.y)) once.next = true;
        if (hit(PAD.lt)) cycle();
        if (hit(PAD.r3)) follow = !follow;
        padGas = (now[PAD.rb] ? 1 : 0) - (now[PAD.lb] ? 1 : 0);
      }
    }
    padWas = padOn;
    padFire = !!now[PAD.rt] && on.playing();
    padBefore = now;
  }
  let padWas = false;
  let padGas = 0; // the shoulder buttons: faster or slower

  return {
    pollPad,
    head,
    get touch() {
      return touch;
    },
    get device(): 'mouse' | 'touch' | 'pad' {
      return padLast ? 'pad' : touch ? 'touch' : 'mouse';
    },
    /** what the head should turn to when it follows the target */
    get follow() {
      return follow;
    },
    get looking() {
      return looking || [...fingers.values()].some((f) => f.use === 'look');
    },
    /** the on-screen stick: where it was put down, and where the thumb holds it */
    get thumb() {
      return base && { base, x: stick.x, y: stick.y, reach: REACH() };
    },
    stick,
    /** where the mouse points the aircraft, while it does */
    get aim(): Vec | null {
      if (!aim) return null;
      const c = Math.cos(aim.pitch);
      return { x: Math.sin(aim.yaw) * c, y: Math.sin(aim.pitch), z: Math.cos(aim.yaw) * c };
    },
    get throttle() {
      return throttle;
    },
    /** `back`: pulling back climbs, as on a real stick. With `helped`, the aircraft whose flying help is on, the mouse
     *  points where to fly; without it, the mouse holds the stick. `guide`: near a target, the nose finds it by itself.
     *  `cruise`: the computer looks after the speed whenever the player does not. */
    read(
      input: Input,
      dt: number,
      back: boolean,
      sens: number,
      helped: State | null = null,
      guide = false,
      cruise: State | null = null,
    ): void {
      const more = keys.has('KeyW') || padGas > 0,
        less = keys.has('KeyS') || padGas < 0,
        own = [...fingers.values()].some((f) => f.use === 'gas');
      if (more || less) throttle = Math.max(0, Math.min(1, throttle + (more ? 0.9 : -0.9) * dt));
      else if (cruise && !own) throttle += Math.max(-dt, Math.min(dt, pace(cruise) - throttle)); // the computer's choice
      const want = {
        x: (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0),
        y: (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0),
      };
      // a tap is a nudge; only a key that stays down goes all the way
      for (const k of ['x', 'y'] as const) {
        const by = want[k] - arrows[k],
          most = (want[k] && want[k] * arrows[k] >= 0 ? 1.3 : 6) * dt;
        arrows[k] += Math.max(-most, Math.min(most, by));
      }
      const near = helped && guide ? target(helped) : null,
        goal = helped && near ? (mark(helped) ?? unit(sub(near.pos, helped.pos))) : null;
      if (!document.pointerLockElement && !touch) {
        mouse.x += edge.x * 500 * dt;
        mouse.y += edge.y * 500 * dt;
      }
      if (helped && !touch && !padOn) {
        const { dir } = helped,
          path = Math.asin(Math.max(-1, Math.min(1, dir.y))),
          px = on.pixel?.() ?? 0.0012; // the ring moves just as far as a mouse pointer would
        still = mouse.x || mouse.y ? 0 : still + dt;
        const now = bearing(dir),
          // held far over to the side, the ring goes round with the jet, so that it keeps turning
          round = aim && Math.abs(wrap(aim.yaw - was)) > CATCH.turn;
        if (aim && round && !caught) aim.yaw += wrap(now - was);
        was = now;
        if (want.x || want.y) aim = null;
        else if (mouse.x || mouse.y) {
          aim ??= { yaw: bearing(dir), pitch: path };
          aim.yaw += mouse.x * px * sens;
          aim.pitch += mouse.y * px * sens * (back ? 1 : -1);
        }
        // left alone, it comes back to level flight by itself
        if (aim && still > 0.8) aim.pitch *= Math.exp(-dt * 0.4);
        caught = false;
        if (aim && goal && still > 0.1) {
          // the ring slides onto a target close to it, and stays on it
          const dx = wrap(bearing(goal) - aim.yaw),
            dy = Math.asin(goal.y) - aim.pitch;
          caught = Math.hypot(dx, dy) < CATCH.ring;
          if (caught) {
            const k = Math.min(1, dt * 7);
            aim.yaw += dx * k;
            aim.pitch += dy * k;
          }
        }
        if (aim) {
          // never so far off that it leaves the view
          aim.yaw = bearing(dir) + Math.max(-0.7, Math.min(0.7, wrap(aim.yaw - bearing(dir))));
          aim.pitch = Math.max(-1, path - 0.45, Math.min(1, path + 0.45, aim.pitch));
        }
      } else {
        aim = null;
        if (!touch && (mouse.x || mouse.y)) {
          stick.x += mouse.x * 0.0052;
          stick.y -= mouse.y * 0.0052;
          clampStick();
        }
      }
      mouse.x = mouse.y = 0;
      // a mouse has no spring, so the stick drifts back to the middle by itself
      if (!base && !padOn && !touch) {
        const d = Math.exp(-dt * 0.18);
        stick.x *= d;
        stick.y *= d;
      }
      // a thumb is coarse: the middle of its circle is gentler than the edge
      const soft = (v: number) => Math.sign(v) * Math.min(1, Math.abs(v) * sens) ** (touch ? 1.7 : 1.3);
      const y = soft(stick.y) + arrows.y;
      input.roll = Math.max(-1, Math.min(1, soft(stick.x) + arrows.x));
      input.pitch = Math.max(-1, Math.min(1, back ? -y : y));
      input.throttle = throttle;
      input.aim = this.aim ?? undefined;
      if (goal && helped && !input.aim && Math.hypot(input.roll, input.pitch) < CATCH.stick) {
        // let go near a target, and the nose goes on to it
        const n = nose(helped);
        if (n.x * goal.x + n.y * goal.y + n.z * goal.z > Math.cos(CATCH.nose)) input.aim = goal;
      }
      input.gun = fire || padFire || keys.has('Space');
      input.launch = once.launch;
      input.flare = once.flare;
      input.next = once.next;
      input.weapon = once.weapon;
      once = {};
    },
    /** The weapon now in use, so that the next press goes on from it. */
    setWeapon(w: Weapon): void {
      weapon = w;
    },
    release(): void {
      keys.clear();
      dropFingers();
      padFire = looking = false;
      mouse.x = mouse.y = edge.x = edge.y = 0;
      once = {};
    },
    reset(): void {
      this.release();
      stick.x = stick.y = arrows.x = arrows.y = 0;
      head.yaw = head.pitch = 0;
      aim = null;
      throttle = 0.8;
      follow = false;
    },
  };
}
export type Controls = ReturnType<typeof createControls>;
