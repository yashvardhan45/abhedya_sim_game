// Learning the gun or the drone kit: one thing at a time, and the next only when the last one worked.
import { type Hint, type Keys } from './coach';
import { spawn, type DroneType, type GameEvent, type State, type Tool, type Vec } from './sim';

/** A place as seen from the gun: so far away, so far round to the right, so high. */
function from(s: State, far: number, turn: number, y: number): Vec {
  const a = s.yaw + turn;
  return { x: Math.sin(a) * far, y, z: Math.cos(a) * far };
}
interface Part {
  tool?: Tool;
  /** the drones of this part: what, how far, how far round to the right, how high */
  drones?: [DroneType, number, number, number][];
  enter?(s: State): void;
  /** what this part is about, below the line */
  more?: string;
  say?(k: Keys): Hint;
  /** the part is over when this happened; otherwise when all its drones are down */
  done?(ev: GameEvent[]): boolean;
  /** said when it worked */
  well: string;
}
const GUN: Part[] = [
  { drones: [['scout', 330, 1.9, 60]], well: 'DRONE SHOT DOWN' },
  {
    enter: (s) => void (s.belt = 30),
    say: (k) => ({
      text: `RELOAD · ${k.reload}`,
      more: 'It also reloads by itself when the belt is empty. Do it early, while the sky is quiet',
      tone: 'steer',
      act: 'reload',
    }),
    done: (ev) => ev.some((e) => e.type === 'reload'),
    well: 'GOOD',
  },
  {
    drones: [
      ['fpv', 330, -0.8, 30],
      ['fpv', 345, -0.72, 26],
      ['fpv', 360, -0.86, 34],
    ],
    more: 'These are small and quick. Let them come near, then follow the ring',
    well: 'ALL THREE STOPPED',
  },
];
const KIT: Part[] = [
  {
    tool: 'jammer',
    drones: [['scout', 260, 1.9, 60]],
    more: 'The jammer drops ordinary drones. It runs on the battery',
    well: 'DRONE JAMMED',
  },
  {
    tool: 'interceptor',
    drones: [['jamproof', 330, -0.9, 40]],
    more: 'Interceptors stop drones that the jammer cannot',
    well: 'INTERCEPTED',
  },
  {
    tool: 'net',
    drones: [['jamproof', 230, 0.8, 22]],
    more: 'Nets are for the last hundred metres. They need no battery',
    well: 'CAUGHT IN THE NET',
  },
  {
    drones: [
      ['fpv', 340, -0.7, 30],
      ['jamproof', 390, 0.5, 30],
    ],
    more: 'Now both kinds. The right tool is picked for you',
    well: 'BOTH STOPPED',
  },
];

export function createLesson(s: State) {
  const parts = s.setup.role === 'aa' ? GUN : KIT;
  let at = -1,
    wait = 0,
    said = '',
    again = false;
  function enter(): void {
    const p = parts[at];
    s.drones = [];
    s.chasers = [];
    s.belt = s.setup.role === 'aa' ? s.gun.belt : s.kit.net.magazine;
    s.reserve = s.setup.role === 'aa' ? s.gun.reserve : s.kit.net.reserve;
    s.reloading = 0;
    s.interceptors = s.kit.interceptor.stock;
    s.battery = s.kit.battery;
    p?.enter?.(s);
    for (const [type, far, turn, y] of p?.drones ?? []) spawn(s, type, from(s, far, turn, y));
  }
  const say = (text: string, seconds: number, once: boolean) => {
    said = text;
    wait = seconds;
    again = once;
  };
  const next = () => {
    at++;
    said = '';
    enter();
  };
  next();
  return {
    total: parts.length,
    get at() {
      return at;
    },
    get over() {
      return at >= parts.length;
    },
    get tool() {
      return parts[at]?.tool;
    },
    /** On to the next part, whether this one worked or not. */
    skip(): void {
      wait = 0;
      if (at < parts.length) next();
    },
    step(ev: GameEvent[], dt: number): void {
      if (at >= parts.length) return;
      if (wait > 0) {
        if ((wait -= dt) > 0) return;
        if (!again) return next();
        said = '';
        return enter(); // once more
      }
      const p = parts[at];
      if (ev.some((e) => e.type === 'leak')) say('IT GOT PAST YOU · NO HARM IN A LESSON', 2.5, true);
      else if (p.done ? p.done(ev) : !s.drones.length)
        // a scout that got bored and left was not shot down
        if (p.done || ev.some((e) => e.type === 'kill')) say(p.well, 2, false);
        else say('IT GOT AWAY', 2, true);
    },
    /** `now` is what the line would say in a real fight. */
    hint(keys: Keys, now: Hint | null): Hint | null {
      const p = parts[at];
      if (!p) return null;
      if (said) return { text: said, more: again ? 'Here it comes once more' : undefined, tone: 'wait' };
      const h = p.say?.(keys) ?? now;
      return h && { ...h, more: h.tone === 'danger' || h.tone === 'fire' ? h.more : (p.more ?? h.more) };
    },
  };
}
export type Lesson = ReturnType<typeof createLesson>;
