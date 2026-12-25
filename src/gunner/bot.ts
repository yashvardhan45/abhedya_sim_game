// A simple player with perfect aim: the tests and dev builds use it to check that whole games play through.
import { GUN, anglesTo, distance, leadPoint, type Input, type State } from './sim';

const off = (s: State, a: { yaw: number; pitch: number }) =>
  Math.hypot(Math.atan2(Math.sin(a.yaw - s.yaw), Math.cos(a.yaw - s.yaw)), a.pitch - s.pitch);

export function bot(s: State): Input {
  const targets = s.drones
    .filter((d) => d.delay <= 0 && d.type !== 'decoy')
    .sort((a, b) => Math.hypot(a.pos.x, a.pos.z) - Math.hypot(b.pos.x, b.pos.z));
  const still: Input = { yaw: s.yaw, pitch: s.pitch, fire: false, thermal: true, tool: s.tool };
  if (s.setup.role === 'aa') {
    if (!targets.length) return still;
    const a = anglesTo(leadPoint(targets[0], GUN.shellSpeed));
    return { ...still, ...a, fire: off(s, a) < 0.012 };
  }
  const hard = (t: string) => t === 'jamproof' || t === 'carrier';
  const close = targets.find((d) => distance(d) < 85 && s.belt > 0 && !s.reloading);
  if (close) {
    const a = anglesTo(leadPoint(close, s.kit.net.speed));
    return { ...still, ...a, tool: 'net', fire: off(s, a) < 0.03 };
  }
  const tough = targets.find(
    (d) => hard(d.type) && d.hp > s.kit.interceptor.damage * s.chasers.filter((c) => c.target === d.id).length,
  );
  if (tough && s.interceptors > 0 && s.battery >= s.kit.interceptor.cost)
    return { ...still, ...anglesTo(tough.pos), tool: 'interceptor', fire: s.lock?.id === tough.id };
  const soft = targets.find((d) => !hard(d.type) && distance(d) < s.kit.jammer.range);
  if (soft) return { ...still, ...anglesTo(soft.pos), tool: 'jammer', fire: true };
  return still;
}
