// Tells the gunner what to do next, in plain words and one thing at a time, and picks the tool that fits.
import { goodRange, worthFiring, type Mark } from './aim';
import { SPECS, anglesTo, distance, leadPoint, sight, type Drone, type DroneType, type State, type Tool } from './sim';

/** What the player's own controls are called. */
export interface Keys {
  fire: string;
  hold: string;
  reload: string;
  thermal: string;
  tool: Record<Tool, string>;
  /** how to look round */
  aim: string;
}
export type Device = 'mouse' | 'touch' | 'pad';
export const KEYS: Record<Device, Keys> = {
  mouse: {
    fire: 'CLICK',
    hold: 'HOLD THE MOUSE BUTTON',
    reload: 'PRESS R',
    thermal: 'PRESS T',
    tool: { jammer: 'PRESS 1', net: 'PRESS 2', interceptor: 'PRESS 3' },
    aim: 'Move the mouse',
  },
  touch: {
    fire: 'TAP FIRE',
    hold: 'HOLD FIRE',
    reload: 'TAP RELOAD',
    thermal: 'TAP THERMAL',
    tool: { jammer: 'TAP JAMMER', net: 'TAP NET', interceptor: 'TAP INTERCEPT' },
    aim: 'Drag a finger',
  },
  pad: {
    fire: 'PRESS RT',
    hold: 'HOLD RT',
    reload: 'PRESS X',
    thermal: 'PRESS Y',
    tool: { jammer: 'PRESS LB OR RB', net: 'PRESS LB OR RB', interceptor: 'PRESS LB OR RB' },
    aim: 'Push the stick',
  },
};
export interface Hint {
  text: string;
  /** a smaller line below: why, or what comes next */
  more?: string;
  tone: 'steer' | 'wait' | 'fire' | 'danger';
  /** the control to light up */
  act?: 'fire' | 'reload' | 'thermal' | Tool;
  /** which way to turn */
  side?: 'left' | 'right';
}
/** What the player sees and has switched on. */
export interface Eyes {
  thermal: boolean;
  /** half of the picture, in radians */
  wide: number;
  high: number;
  /** the weapon fires by itself when it is on target */
  auto: boolean;
  /** shells fired since the last one that hit */
  missed: number;
}

const ABOUT: Partial<Record<DroneType, string>> = {
  scout: 'It does not attack, but calls more drones if it gets away',
  loiterer: 'It circles, then dives at you',
  jamproof: 'The jammer does not work on this one',
  carrier: 'It keeps dropping small drones and takes many hits',
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const flying = (s: State) => s.drones.filter((d) => d.delay <= 0 && d.hp > 0);
/** Whether the interceptors already on their way will stop it. */
const covered = (s: State, d: Drone) =>
  s.chasers.filter((c) => c.target === d.id).length * s.kit.interceptor.damage >= d.hp;

/** Seconds until a drone does harm, roughly. */
function due(d: Drone): number {
  const travel = distance(d) / (SPECS[d.type].speed * d.pace);
  if (d.type === 'scout') return Math.max(8, 34 - d.age);
  if (d.type === 'carrier') return Math.min(12, travel);
  return travel + (d.type === 'loiterer' && !d.diving ? d.orbit : 0);
}
/** The drone to deal with first: soon here and quickly aimed at. `keep` is the last one, so that it does not flicker. */
export function focus(s: State, keep: number | null = null): Drone | null {
  let best: Drone | null = null,
    least = Infinity;
  for (const d of flying(s)) {
    if (d.type === 'decoy' || covered(s, d)) continue;
    const a = anglesTo(d.pos),
      cost = due(d) + Math.hypot(wrap(a.yaw - s.yaw), a.pitch - s.pitch) * 4 - (d.id === keep ? 2.5 : 0);
    if (cost < least) {
      least = cost;
      best = d;
    }
  }
  return best;
}

/** The tool for this drone: the jammer where it works, interceptors for the rest, the net close in or when all else is spent. */
export function pickTool(s: State, d: Drone | null): Tool {
  if (!d) return s.tool;
  // what is in the beam already is finished first
  if (s.jamming && flying(s).some((x) => x.jam > 0 && markFor(s, x, null).off <= s.kit.jammer.cone)) return 'jammer';
  const far = distance(d),
    { interceptor } = s.kit,
    net = s.belt > 0 || s.reserve > 0,
    chase = s.interceptors > 0 && s.battery >= interceptor.cost;
  if (SPECS[d.type].jam === Infinity) {
    if (net && (!chase || (d.type !== 'carrier' && far < (s.tool === 'net' ? 75 : 60)))) return 'net';
    return 'interceptor';
  }
  return s.flat && net && far < 110 ? 'net' : 'jammer';
}

/** Which way to turn to get it into the picture; null when it is there. */
function way(s: State, d: Drone, e: Eyes): Pick<Hint, 'text' | 'side'> | null {
  const a = anglesTo(d.pos),
    turn = wrap(a.yaw - s.yaw),
    rise = a.pitch - s.pitch;
  // straight overhead, "left" and "right" mean nothing
  if (Math.abs(turn) * Math.cos(a.pitch) > e.wide * 0.85) {
    const side = turn > 0 ? 'right' : 'left';
    return {
      text: `${Math.abs(turn) > 2.3 ? 'BEHIND YOU ' : ''}· TURN ${side.toUpperCase()}`,
      side,
    };
  }
  if (Math.abs(rise) > e.high * 0.85) return { text: rise > 0 ? 'ABOVE YOU · AIM UP' : 'BELOW YOU · AIM DOWN' };
  return null;
}

/** `m` is the drone being dealt with and how far the aim is off (see aim.ts). */
export function advise(s: State, m: Mark | null, e: Eyes, k: Keys): Hint | null {
  if (s.over) return null;
  const aa = s.setup.role === 'aa',
    loads = aa || s.tool === 'net',
    size = aa ? s.gun.belt : s.kit.net.magazine;
  if (!m) {
    if (s.chasers.length) return { text: 'INTERCEPTOR ON ITS WAY', tone: 'wait' };
    if (loads && s.reloading > 0) return { text: 'RELOADING', tone: 'wait' };
    if (loads && s.belt < size * 0.6 && s.reserve > 0)
      return { text: `QUIET NOW, RELOAD · ${k.reload}`, tone: 'steer', act: 'reload' };
    if (s.drones.some((d) => d.delay > 0)) return { text: 'MORE DRONES ON THE WAY', tone: 'wait' };
    if (s.drones.length) return { text: 'ONLY DECOYS LEFT · LET THEM GO', tone: 'wait' };
    if (s.setup.drill) return null;
    return {
      text: s.wave ? `WAVE ${s.wave} CLEARED` : 'GET READY',
      more: `The next drones come in ${Math.max(1, Math.ceil(s.breakLeft))}`,
      tone: 'wait',
    };
  }
  const d = m.drone,
    far = distance(d),
    seen = far <= sight(s.setup, e.thermal),
    name = seen && (!e.thermal || far < 130) ? SPECS[d.type].name : 'DRONE',
    more = name === 'DRONE' ? undefined : ABOUT[d.type];
  // what stops the weapon comes first, but turning is never wasted
  const turn = way(s, d, e);
  if (turn) return { ...turn, text: `${name} ${turn.text}`, more, tone: 'steer' };
  if (aa && s.overheated) return { text: 'GUN TOO HOT · WAIT', more: 'Shorter bursts keep it cool', tone: 'danger' };
  if (loads && s.reloading > 0) return { text: 'RELOADING', more: 'Keep aiming at it', tone: 'wait' };
  if (loads && !s.belt && !s.reserve)
    return aa
      ? { text: 'OUT OF SHELLS', tone: 'danger' }
      : { text: `NO NETS LEFT · ${k.tool.interceptor}`, tone: 'danger', act: 'interceptor' };
  if (!seen) {
    const how = Math.round(far);
    if (s.setup.time === 'night' && !e.thermal && far <= sight(s.setup, true))
      return { text: `TOO DARK TO SEE IT · ${k.thermal}`, more: 'The thermal sight', tone: 'steer', act: 'thermal' };
    return { text: `DRONE AHEAD · ${how} m`, more: 'Wait until you can see it', tone: 'wait' };
  }
  const onIt = worthFiring(s, m, aa && s.heat > 0 ? 30 : 0),
    shoot = (text: string, then: string | undefined = more): Hint =>
      e.auto
        ? { text: 'ON TARGET · KEEP IT THERE', more: then, tone: 'fire' }
        : { text, more: then, tone: 'fire', act: 'fire' };
  if (aa) {
    // once the shooting has begun, a weave outwards does not call it off
    if (far > goodRange(d.type) + (s.heat > 0 ? 30 : 0))
      return { text: `LET IT COME CLOSER · ${Math.round(far)} m`, more, tone: 'wait' };
    if (onIt)
      return shoot(
        `FIRE! ${k.hold}`,
        s.heat > 0.7 ? 'Gun getting hot: let go for a moment' : e.missed > 12 ? 'Follow the ring as it moves' : more,
      );
    return {
      text: 'PUT THE CROSS ON THE YELLOW RING',
      more: e.missed > 12 ? 'Shells need time to fly: aim at the ring, not at the drone' : more,
      tone: 'steer',
    };
  }
  const { jammer, net, interceptor } = s.kit;
  if (s.tool === 'jammer') {
    if (SPECS[d.type].jam === Infinity)
      return {
        text: `THE JAMMER CANNOT STOP IT · ${k.tool.interceptor}`,
        more: 'Interceptors and nets can',
        tone: 'steer',
        act: 'interceptor',
      };
    if (s.flat)
      return { text: `BATTERY EMPTY · ${k.tool.net}`, more: 'It recharges by itself', tone: 'danger', act: 'net' };
    if (far > jammer.range) return { text: `LET IT COME CLOSER · ${Math.round(far)} m`, more, tone: 'wait' };
    if (!onIt) return { text: 'PUT THE CIRCLE OVER THE DRONE', more, tone: 'steer' };
    if (s.jamming) return { text: 'JAMMING · KEEP THE CIRCLE ON IT', more, tone: 'fire' };
    return shoot(`${k.hold} TO JAM IT`);
  }
  if (s.tool === 'net') {
    if (far > net.range * 0.9)
      return {
        text: `WAIT · NETS REACH ${Math.round(net.range * 0.9)} m`,
        more: `It is ${Math.round(far)} m away`,
        tone: 'wait',
      };
    if (onIt) return shoot(`${k.fire} TO THROW THE NET`);
    return { text: 'PUT THE CROSS ON THE YELLOW RING', more: more ?? 'Nets fly slowly: aim ahead', tone: 'steer' };
  }
  if (!s.interceptors) return { text: `NO INTERCEPTORS LEFT · ${k.tool.net}`, tone: 'danger', act: 'net' };
  if (s.battery < interceptor.cost) return { text: 'BATTERY LOW · WAIT', more: 'It recharges by itself', tone: 'wait' };
  if (s.lock?.id !== d.id) return { text: 'PUT THE CIRCLE OVER THE DRONE', more, tone: 'steer' };
  if (s.lock.held < interceptor.lock) return { text: 'KEEP IT IN THE CIRCLE · LOCKING', more, tone: 'wait' };
  return shoot(`LOCKED · ${k.fire} TO LAUNCH`);
}

/** Where the weapon in hand must point to meet this drone. */
export function markFor(s: State, d: Drone, shot: number | null): Mark {
  const a = anglesTo(shot ? leadPoint(d, shot) : d.pos),
    yaw = wrap(a.yaw - s.yaw),
    pitch = a.pitch - s.pitch;
  return { drone: d, yaw, pitch, off: Math.hypot(yaw, pitch) };
}
