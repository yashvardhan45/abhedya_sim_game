// Tells the pilot what to do next, in plain words and one thing at a time, and picks the weapon that fits.
import {
  ARMS,
  SPECS,
  chasing,
  dot,
  leadPoint,
  len,
  locked,
  mark,
  nose,
  right,
  seeker,
  sub,
  threat,
  unit,
  type Bogey,
  type State,
  type Weapon,
} from './sim';

/** What the player's own controls are called. */
export interface Keys {
  fire: string;
  hold: string;
  flare: string;
  next: string;
  faster: string;
}
export const KEYS: Record<'mouse' | 'touch' | 'pad', Keys> = {
  mouse: { fire: 'CLICK', hold: 'HOLD THE MOUSE BUTTON', flare: 'PRESS E', next: 'PRESS T', faster: 'HOLD W' },
  touch: { fire: 'TAP FIRE', hold: 'HOLD FIRE', flare: 'TAP DODGE', next: 'TAP NEXT', faster: 'PUSH THE BAR UP' },
  pad: { fire: 'PRESS A', hold: 'HOLD RT', flare: 'PRESS B', next: 'PRESS Y', faster: 'HOLD RB' },
};
export interface Hint {
  text: string;
  /** a smaller line below: why, or what comes next */
  more?: string;
  tone: 'steer' | 'wait' | 'fire' | 'danger';
  /** the control to light up */
  act?: 'fire' | 'flare';
  /** which way to turn */
  side?: 'left' | 'right';
}
/** From here a missile usually arrives; from farther away they have time to dodge it. */
export const GOOD: Record<'radar' | 'heat', number> = { radar: 9000, heat: 4200 };
export const km = (m: number) => `${(m / 1000).toFixed(1)} km`;

/** The enemy to deal with first: the locked one, or else the one that needs the least turning and time. */
export function target(s: State): Bogey | null {
  const chosen = s.bogeys.find((b) => b.id === s.lock?.id);
  if (chosen) return chosen;
  const n = nose(s),
    cost = (b: Bogey) => {
      const v = sub(b.pos, s.pos),
        d = len(v);
      return d / 300 + Math.acos(Math.max(-1, Math.min(1, dot(n, v) / d))) * 9 + (chasing(s, b.id) ? 30 : 0);
    };
  return [...s.bogeys].sort((a, b) => cost(a) - cost(b))[0] ?? null;
}

/** The weapon for this moment: radar from far, heat seekers nearer, the gun close in or with nothing else left. */
export function pick(s: State): Weapon {
  const b = target(s),
    far = b ? len(sub(b.pos, s.pos)) : Infinity,
    { radar, heat } = s.arms;
  if ((!radar && !heat) || (s.rounds > 0 && far < (s.weapon === 'gun' ? 2100 : 1500))) return 'gun';
  if (heat && (!radar || far < (s.weapon === 'heat' ? 5000 : 4000))) return 'heat';
  return radar ? 'radar' : 'heat';
}

/** The throttle for this moment. Too fast and the jet turns in circles kilometres wide; too slow and it has no lift. */
export function pace(s: State): number {
  const b = target(s),
    v = b && sub(b.pos, s.pos),
    far = v ? len(v) : 0,
    ahead = !!v && dot(v, s.dir) / far > 0.85;
  let want = 260;
  if (threat(s)) want = 290;
  else if (ahead && far > 6000) want = 330;
  else if (b && ahead && far < 3200 && b.speed < 120) want = 185; // time to aim at something slow
  return Math.max(0, Math.min(1, 0.6 + (want - s.speed) * 0.02));
}

/** Which way to turn to face something, in words; null when it is ahead. */
export function way(s: State, at: Bogey['pos']): Pick<Hint, 'text' | 'side'> | null {
  const v = unit(sub(at, s.pos)),
    flat = unit({ x: s.dir.x, y: 0, z: s.dir.z }),
    ahead = v.x * flat.x + v.z * flat.z,
    across = v.x * flat.z - v.z * flat.x,
    turn = Math.atan2(across, ahead),
    rise = Math.asin(v.y) - Math.asin(s.dir.y);
  if (Math.abs(turn) > 0.3) {
    const side = turn > 0 ? 'right' : 'left',
      where = Math.abs(turn) > 2 ? 'BEHIND YOU' : `ON YOUR ${side.toUpperCase()}`;
    return { text: `${where} · TURN ${side.toUpperCase()}`, side };
  }
  if (Math.abs(rise) > 0.3) return { text: rise > 0 ? 'ABOVE YOU · CLIMB' : 'BELOW YOU · DIVE' };
  return null;
}

/** Whether it is inside the tightest turn the jet can fly: turning towards it would only circle round it. */
export function inside(s: State, at: Bogey['pos']): boolean {
  const v = sub(at, s.pos),
    flat = unit({ x: s.dir.x, y: 0, z: s.dir.z }),
    ahead = v.x * flat.x + v.z * flat.z,
    across = Math.abs(v.x * flat.z - v.z * flat.x),
    radius = (s.speed ** 2 / (5.5 * 9.81)) * 1.25;
  return len(v) < 4500 && Math.atan2(across, ahead) > 0.45 && Math.hypot(ahead, across - radius) < radius;
}

export function advise(s: State, keys: Keys): Hint | null {
  const m = threat(s);
  if (s.dodge && m) return { text: 'DODGING · HOLD ON', more: `Missile ${km(m.far)} away`, tone: 'danger' };
  if (m && m.far < 3600)
    return {
      text: `MISSILE! ${keys.flare} NOW`,
      more: 'Drops flares and turns hard to dodge it',
      tone: 'danger',
      act: 'flare',
    };
  if (s.saved) return { text: 'TOO LOW · CLIMBING FOR YOU', tone: 'danger' };
  const b = target(s);
  if (!b) return null;
  const name = SPECS[b.type === 'decoy' ? 'cruise' : b.type].name,
    far = len(sub(b.pos, s.pos)),
    mine = chasing(s, b.id),
    more = m ? `A missile is coming, ${km(m.far)} away. Get ready to ${keys.flare.toLowerCase()}` : undefined;
  if (mine) {
    const left = Math.max(1, Math.round(len(sub(mine.pos, b.pos)) / (mine.speed + 100)));
    return {
      text: `MISSILE ON ITS WAY · ${left}`,
      more:
        more ?? (s.bogeys.length > 1 ? `Wait for it, or ${keys.next.toLowerCase()} for another enemy` : 'Wait for it'),
      tone: 'wait',
    };
  }
  if (inside(s, b.pos))
    return {
      text: 'TOO CLOSE TO TURN · FLY STRAIGHT ON',
      more: more ?? 'Get some distance, then turn back',
      tone: 'steer',
    };
  const turn = way(s, b.pos);
  if (turn && s.lock?.id !== b.id) return { ...turn, text: `${name} ${turn.text}`, more, tone: 'steer' };
  if (s.weapon === 'gun') {
    if (far > ARMS.gun.range * 0.9) return { text: `FLY AT THE ${name} · ${km(far)}`, more, tone: 'steer' };
    const to = unit(sub(leadPoint(s, b), s.pos)),
      off = Math.acos(Math.min(1, dot(to, nose(s))));
    if (off < Math.max(0.008, (SPECS[b.type].radius * 1.3) / far))
      return { text: `FIRE! ${keys.hold}`, more, tone: 'fire', act: 'fire' };
    return { text: 'STEER THE CROSS ONTO THE GREEN RING', more, tone: 'steer' };
  }
  if (far > seeker(s.setup, s.weapon).range) return { text: `FLY AT THE ${name} · ${km(far)}`, more, tone: 'steer' };
  if (far > GOOD[s.weapon])
    return {
      text: `GET CLOSER · ${km(far)}`,
      more: more ?? `Fire from ${GOOD[s.weapon] / 1000} km or less`,
      tone: 'steer',
    };
  if (locked(s)) return { text: `${keys.fire} TO SHOOT`, more, tone: 'fire', act: 'fire' };
  return { text: `AIMING AT THE ${name} · HOLD IT AHEAD`, more, tone: 'wait' };
}

/** What FIRE would do now, for the button itself: a missile that cannot go yet should not look as if it could. */
export function trigger(s: State): { ready: boolean; why: string } {
  if (s.weapon === 'gun') return s.rounds > 0 ? { ready: true, why: 'GUN' } : { ready: false, why: 'EMPTY' };
  if (!s.arms[s.weapon]) return { ready: false, why: 'EMPTY' };
  const b = target(s);
  if (!b) return { ready: false, why: 'NO ENEMY' };
  if (chasing(s, b.id)) return { ready: false, why: 'ON ITS WAY' };
  if (locked(s)) return { ready: true, why: 'READY' };
  if (s.lock) return { ready: false, why: 'AIMING' };
  return { ready: false, why: len(sub(b.pos, s.pos)) > seeker(s.setup, s.weapon).range ? 'TOO FAR' : 'TURN' };
}

/** How well the nose is on the target, for whoever steers by the picture: to the right and up, in radians. */
export function offset(s: State): { x: number; y: number } | null {
  const b = target(s),
    to = mark(s) ?? (b && unit(sub(b.pos, s.pos)));
  if (!to) return null;
  const n = nose(s),
    r = right(s);
  return { x: Math.atan2(dot(to, r), dot(to, n)), y: Math.asin(to.y) - Math.asin(n.y) };
}
