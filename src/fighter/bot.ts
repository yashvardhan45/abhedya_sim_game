// A steady pilot: the tests and dev builds use it to check that whole sorties play through.
import {
  ARMS,
  SPECS,
  dot,
  inSight,
  leadPoint,
  len,
  locked,
  nose,
  right,
  sub,
  threat,
  unit,
  type Input,
  type State,
} from './sim';

export function bot(s: State): Input {
  const out: Input = { pitch: 0, roll: 0, throttle: 0.85, assist: true };
  const danger = threat(s);
  if (danger && danger.far < 3800) {
    // break across it, with flares as it comes close
    out.roll = danger.bearing > 0 ? 1 : -1;
    out.pitch = 0.8;
    out.throttle = 1;
    out.flare = danger.far < 2400;
    return out;
  }
  const goal = [...s.bogeys].sort((a, b) => urgency(s, a.id) - urgency(s, b.id))[0];
  if (!goal) return out;
  const far = len(sub(goal.pos, s.pos)),
    guns = far < 1500 || s.arms.radar + s.arms.heat === 0;
  const at = guns ? leadPoint(s, goal) : goal.pos,
    v = unit(sub(at, s.pos)),
    n = nose(s),
    side = dot(v, right(s)),
    level = dot(v, s.up),
    ahead = dot(v, n);
  if (ahead < 0) {
    out.roll = side > 0 ? 1 : -1;
    out.pitch = 0.6;
  } else {
    out.roll = Math.max(-1, Math.min(1, side * 3.2));
    const up = level - dot(n, s.up);
    out.pitch = Math.max(-1, Math.min(1, up * 5));
  }
  if (goal.type === 'drone' && far < 2500) out.throttle = s.speed > 170 ? 0 : 0.5;
  const chasing = s.missiles.some((m) => m.mine && m.target === goal.id);
  out.weapon = guns ? 'gun' : far < 4500 && s.arms.heat ? 'heat' : s.arms.radar ? 'radar' : 'heat';
  if (guns)
    out.gun = far < ARMS.gun.range && dot(v, n) > Math.cos(Math.max(0.006, (SPECS[goal.type].radius / far) * 0.9));
  else if (!chasing && s.weapon === out.weapon && locked(s) && s.lock!.id === goal.id) out.launch = far < 11000;
  else if (s.lock && s.lock.id !== goal.id && inSight(s).some((b) => b.id === goal.id))
    out.next = Math.round(s.time * 60) % 20 === 0;
  return out;
}
const urgency = (s: State, id: number) => {
  const b = s.bogeys.find((x) => x.id === id)!;
  return len(sub(b.pos, s.pos)) / 260 + Math.hypot(b.pos.x, b.pos.z) / b.speed + (b.type === 'decoy' ? 40 : 0);
};
