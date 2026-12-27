// Aiming on a touch screen: how far a thumb turns the view, and when the weapon may fire by itself.
import { GUN, SPECS, anglesTo, distance, leadPoint, type Drone, type DroneType, type Input, type State } from './sim';

const FOV = 1.05;
const FOV_ZOOM = 0.45;
/** At least this much is seen from side to side: a phone held upright would otherwise see a narrow slit. */
const MIN_ACROSS = 0.8;
const MAX_FOV = 1.45;
/** The field of view from top to bottom, for a screen that is `aspect` times as wide as it is high. */
export function fovFor(aspect: number, zoomed: boolean): number {
  const wide = Math.min(MAX_FOV, Math.max(FOV, 2 * Math.atan(Math.tan(MIN_ACROSS / 2) / Math.max(0.1, aspect))));
  if (!zoomed) return wide;
  return 2 * Math.atan((Math.tan(wide / 2) * Math.tan(FOV_ZOOM / 2)) / Math.tan(FOV / 2));
}

const SLOW = 0.25,
  FAST = 1.3; // finger speed in pixels per millisecond
/** How many times faster than the picture the view turns: exact for small corrections, quick for a swipe. */
export function swipeGain(speed: number): number {
  const t = Math.max(0, Math.min(1, (speed - SLOW) / (FAST - SLOW)));
  return 1 + 1.8 * t;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export interface Mark {
  drone: Drone;
  /** how far the weapon still has to turn */
  yaw: number;
  pitch: number;
  off: number;
}
/** The target closest to the line of aim, among those the gunner can see. */
export function markOf(s: State, seen: (d: Drone) => boolean, shot: number | null): Mark | null {
  let best: Mark | null = null;
  for (const d of s.drones) {
    if (d.type === 'decoy' || d.hp <= 0 || !seen(d)) continue;
    const a = anglesTo(shot ? leadPoint(d, shot) : d.pos),
      yaw = wrap(a.yaw - s.yaw),
      pitch = a.pitch - s.pitch,
      off = Math.hypot(yaw, pitch);
    if (!best || off < best.off) best = { drone: d, yaw, pitch, off };
  }
  return best;
}

/** Muzzle speed of what the player would fire now; the jammer and interceptors need no aiming ahead. */
export function shotSpeed(s: State): number | null {
  if (s.setup.role === 'aa') return GUN.shellSpeed;
  return s.tool === 'net' ? s.kit.net.speed : null;
}

/** How far the weapon may be ahead of the turret: it must not go on turning long after the hand has stopped. */
const LEAD = 1.2;
/** The aiming help: from how near it works (radians), and how firmly (per second). */
const HELP = { near: 0.1, pull: 4 };
/** Holds the aim near the turret and, given a target it is almost on, draws it gently there: a hand is never that exact. */
export function steady(s: State, input: Input, m: Mark | null, dt: number): void {
  input.yaw = s.yaw + Math.max(-LEAD, Math.min(LEAD, wrap(input.yaw - s.yaw)));
  if (!m || m.off > HELP.near) return;
  const k = Math.min(1, HELP.pull * dt);
  input.yaw += m.yaw * k;
  input.pitch += m.pitch * k;
}

/** From farther away shells mostly miss: the small ones weave out of the way while the shell is flying. */
export const goodRange = (type: DroneType): number => (type === 'fpv' ? 230 : type === 'jamproof' ? 270 : 420);
/** Whether firing now is worth it, so that a thumb is free to aim. */
export function worthFiring(s: State, m: Mark | null, extra = 0): boolean {
  if (!m) return false;
  const far = distance(m.drone);
  if (s.setup.role === 'aa')
    return far < goodRange(m.drone.type) + extra && m.off < Math.max(0.014, (SPECS[m.drone.type].radius * 1.6) / far);
  const { jammer, net, interceptor } = s.kit;
  if (s.tool === 'jammer')
    return !s.flat && far <= jammer.range && m.off <= jammer.cone && SPECS[m.drone.type].jam < Infinity;
  if (s.tool === 'net') return far < net.range * 0.9 && m.off < net.touch / far;
  return s.lock?.id === m.drone.id && s.lock.held >= interceptor.lock;
}
