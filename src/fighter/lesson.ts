// Learning to fly: one thing at a time, and the next only when the last one worked. Nothing here can go wrong for good.
import { surface } from '../world3d/terrain';
import { advise, type Hint, type Keys } from './coach';
import { BURNER, attack, bearing, spawn, threat, wrap, type GameEvent, type State, type Vec, type Weapon } from './sim';

/** A place as seen from the cockpit: so far away, so far round to the right, so much higher. */
function from(s: State, far: number, turn: number, up: number): Vec {
  const a = bearing(s.dir) + turn,
    x = s.pos.x + Math.sin(a) * far,
    z = s.pos.z + Math.cos(a) * far;
  return { x, y: Math.max(s.pos.y + up, surface(s.setup.land, x, z) + 500), z };
}
interface Part {
  weapon?: Weapon;
  enter?(s: State): void;
  /** what to do now */
  say(s: State, k: Keys, steer: string): Hint;
  done(s: State, ev: GameEvent[], since: Memory): boolean;
  /** said when it worked */
  well: string;
}
interface Memory {
  yaw: number;
  y: number;
  time: number;
}
const killed = (_: State, ev: GameEvent[]) => ev.some((e) => e.type === 'kill');
const PARTS: Part[] = [
  {
    say: (_, __, steer) => ({
      text: 'TURN RIGHT',
      more: `${steer} to the right and keep it there`,
      tone: 'steer',
      side: 'right',
    }),
    done: (s, _, m) => wrap(bearing(s.dir) - m.yaw) > 0.7,
    well: 'GOOD TURN',
  },
  {
    say: (_, __, steer) => ({ text: 'CLIMB', more: `${steer} up until you are 250 metres higher`, tone: 'steer' }),
    done: (s, _, m) => s.pos.y - m.y > 250,
    well: 'YOU ARE CLIMBING',
  },
  {
    say: (_, k) => ({
      text: `FULL SPEED · ${k.faster}`,
      more: 'The computer looks after your speed. This is for when you want more',
      tone: 'steer',
    }),
    done: (s) => s.throttle > BURNER,
    well: 'THAT IS THE AFTERBURNER',
  },
  {
    enter: (s) => void spawn(s, 'drone', from(s, 6500, -1, 100)),
    say: (s, k) => {
      const h = advise(s, k);
      return h ?? { text: 'FIND THE DRONE', tone: 'steer' };
    },
    done: killed,
    well: 'DRONE SHOT DOWN',
  },
  {
    weapon: 'gun',
    enter: (s) => void spawn(s, 'drone', from(s, 3200, 0.1, 40)),
    say: (s, k) => {
      const h = advise(s, k);
      return h
        ? { ...h, more: h.more ?? (h.side ? undefined : 'Now the gun: put the cross on the green ring') }
        : { text: 'FIND THE DRONE', tone: 'steer' };
    },
    done: killed,
    well: 'DRONE SHOT DOWN WITH THE GUN',
  },
  {
    enter: (s) => attack(s, from(s, 9000, 0.6, 200)),
    say: (s, k) => {
      const h = threat(s) && advise(s, k);
      return (
        h || {
          text: 'A MISSILE IS COMING AT YOU',
          more: `The red arrow shows from where. Get ready to ${k.flare.toLowerCase()}`,
          tone: 'danger',
        }
      );
    },
    done: (_, ev) => ev.some((e) => e.type === 'miss' && !e.mine),
    well: 'YOU DODGED IT',
  },
];

export function createLesson(s: State) {
  let at = -1,
    wait = 0,
    said = '',
    memory: Memory = { yaw: 0, y: 0, time: 0 };
  function begin(): void {
    at++;
    said = '';
    memory = { yaw: bearing(s.dir), y: s.pos.y, time: s.time };
    s.arms = { radar: 4, heat: 4 };
    s.rounds = 420;
    s.flares = 20;
    s.bogeys = [];
    PARTS[at]?.enter?.(s);
  }
  begin();
  const pass = () => {
    said = PARTS[at].well;
    wait = 2;
  };
  return {
    total: PARTS.length,
    get at() {
      return at;
    },
    get over() {
      return at >= PARTS.length;
    },
    get weapon() {
      return PARTS[at]?.weapon;
    },
    /** On to the next part, whether this one worked or not. */
    skip(): void {
      if (at < PARTS.length && !wait) begin();
    },
    step(ev: GameEvent[], dt: number): void {
      if (at >= PARTS.length) return;
      if (wait > 0) {
        if ((wait -= dt) > 0) return;
        wait = 0;
        if (said === PARTS[at].well) return begin();
        said = '';
        return PARTS[at].enter?.(s); // once more
      }
      if (PARTS[at].done(s, ev, memory)) return pass();
      if (ev.some((e) => e.type === 'hurt' && e.by === 'missile')) {
        said = 'IT HIT YOU · NO HARM IN A LESSON';
        wait = 2.5;
      }
    },
    hint(keys: Keys, steer: string): Hint | null {
      if (at >= PARTS.length) return null;
      if (said)
        return { text: said, more: said === PARTS[at].well ? undefined : 'Here comes another one', tone: 'wait' };
      return PARTS[at].say(s, keys, steer);
    },
  };
}
export type Lesson = ReturnType<typeof createLesson>;
