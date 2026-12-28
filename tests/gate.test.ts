import { describe, expect, it } from 'vitest';
import { createGate } from '../src/world3d/gate';

/** A page that asks for a picture `fps` times a second, and a chip that needs `ms` for each and does one at a time. */
function run(ms: number, seconds: number, fps = 60) {
  let t = 0,
    free = 0, // when the chip is through with everything ordered
    drawn = 0,
    longest = 0;
  const gate = createGate(
    () => {
      const ready = (free = Math.max(free, t) + ms);
      return () => t >= ready;
    },
    () => t,
  );
  for (; t < seconds * 1000; t += 1000 / fps) {
    if (!gate.open()) continue;
    gate.sent();
    drawn++;
    longest = Math.max(longest, free - t);
  }
  return { fps: drawn / seconds, longest };
}

describe('the gate before the graphics chip', () => {
  it('lets a fast chip draw every frame', () => {
    expect(run(8, 5).fps).toBeGreaterThan(58);
    expect(run(14, 5).fps).toBeGreaterThan(55);
  });
  it('never lets pictures pile up on a slow one', () => {
    for (const ms of [40, 120, 800]) expect(run(ms, 20).longest).toBeLessThanOrEqual(ms * 2);
  });
  it('leaves a slow chip time for the rest of the page', () => {
    const { fps } = run(200, 20);
    expect((fps * 200) / 1000).toBeLessThan(0.85);
    expect(fps).toBeGreaterThan(2.5);
  });
  it('goes on when the chip never answers', () => {
    let t = 0;
    const gate = createGate(
      () => () => false,
      () => t,
    );
    gate.sent();
    gate.sent();
    expect(gate.open()).toBe(false);
    t = 5000;
    gate.open(); // gives up on them
    t = 5200;
    expect(gate.open()).toBe(true);
  });
});
