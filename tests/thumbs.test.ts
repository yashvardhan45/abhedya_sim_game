import { beforeEach, describe, expect, it } from 'vitest';
import { trigger } from '../src/fighter/coach';
import { createControls } from '../src/fighter/controls';
import { newSortie, step, type Input } from '../src/fighter/sim';

const canvas = document.body.appendChild(document.createElement('canvas'));
const pad = document.body.appendChild(document.createElement('div'));
pad.innerHTML = '<button data-act="fire">FIRE</button><button data-act="arm">RADAR</button>';
const controls = createControls(canvas, pad, {
  playing: () => true,
  toggle: () => {},
  confirm: () => {},
  grab: () => {},
  leave: () => {},
});
const touch = (type: string, id: number, x: number, y: number, on: EventTarget = canvas, primary = id === 1) =>
  on.dispatchEvent(
    Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }), {
      pointerId: id,
      pointerType: 'touch',
      isPrimary: primary,
    }),
  );
const read = () => {
  const i: Input = { pitch: 0, roll: 0, throttle: 0.8, assist: true };
  controls.read(i, 1 / 60, false, 1);
  return i;
};
const act = (name: string) => pad.querySelector(`[data-act=${name}]`)!;

describe('flying with two thumbs', () => {
  beforeEach(() => {
    controls.reset();
    Object.assign(window, { innerWidth: 844, innerHeight: 390 });
  });
  it('turns fully left even from close to the left edge', () => {
    touch('pointerdown', 1, 45, 250);
    touch('pointermove', 1, 8, 250);
    expect(read().roll).toBe(-1);
  });
  it('turns the other way at once, however far the thumb has slid', () => {
    touch('pointerdown', 1, 100, 250);
    touch('pointermove', 1, 390, 250);
    expect(read().roll).toBe(1);
    touch('pointermove', 1, 290, 250);
    expect(read().roll).toBeLessThan(0);
  });
  it('fires and changes the weapon while the other thumb steers', () => {
    touch('pointerdown', 1, 150, 250);
    touch('pointermove', 1, 50, 250);
    touch('pointerdown', 2, 750, 340, act('fire'));
    const i = read();
    expect([i.launch, i.gun, i.roll]).toEqual([true, true, -1]);
    touch('pointerup', 2, 750, 340);
    touch('pointerdown', 3, 700, 200, act('arm'), false);
    expect(read()).toMatchObject({ gun: false, weapon: 'heat', roll: -1 });
  });
  it('still steers after a thumb that lifted without a word', () => {
    touch('pointerdown', 1, 150, 250);
    touch('pointermove', 1, 200, 250); // and then the browser never says that it has gone
    touch('pointerdown', 7, 150, 250, canvas, true);
    expect(read().roll).toBe(0);
    touch('pointermove', 7, 60, 250);
    expect(read().roll).toBe(-1);
  });
});

describe('the fire button', () => {
  it('says why a missile cannot go yet, and when it can', () => {
    const s = newSortie(3, { bogeys: ['jet'], land: 'plain', raid: 2, missiles: 8, relaxed: true });
    expect(trigger(s)).toEqual({ ready: false, why: 'TOO FAR' });
    const seen = new Set<string>();
    for (let t = 0; t < 60 && !trigger(s).ready; t += 1 / 60) {
      const b = s.bogeys[0],
        d = { x: b.pos.x - s.pos.x, y: b.pos.y - s.pos.y, z: b.pos.z - s.pos.z },
        l = Math.hypot(d.x, d.y, d.z);
      step(s, { pitch: 0, roll: 0, throttle: 1, aim: { x: d.x / l, y: d.y / l, z: d.z / l } }, 1 / 60);
      seen.add(trigger(s).why);
    }
    expect([...seen]).toEqual(['TOO FAR', 'AIMING', 'READY']);
    step(s, { pitch: 0, roll: 0, throttle: 1, launch: true }, 1 / 60);
    expect(trigger(s)).toEqual({ ready: false, why: 'ON ITS WAY' });
  });
});
