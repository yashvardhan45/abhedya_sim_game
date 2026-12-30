import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVERY, HOLD, pressAndHold } from '../src/theatre/hold';

describe('press and hold', () => {
  let button: HTMLButtonElement, key: (e: KeyboardEvent) => void, done: number, room: number;
  beforeEach(() => {
    vi.useFakeTimers();
    button = document.body.appendChild(document.createElement('button'));
    button.releasePointerCapture = () => {}; // jsdom has no pointers
    done = 0;
    room = 100;
    key = pressAndHold(button, () => {
      if (done >= room) return false;
      done++;
      return true;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    button.remove();
  });
  const pointer = (
    type: string,
    {
      on = button,
      id = 1,
      by = 'touch',
      which = 0,
    }: { on?: EventTarget; id?: number; by?: string; which?: number } = {},
  ) =>
    on.dispatchEvent(
      Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, button: which }), {
        pointerId: id,
        pointerType: by,
      }),
    );
  const press = (at: number, repeat: boolean, to: (e: KeyboardEvent) => void = key) => {
    const e = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'timeStamp', { value: at });
    to(e);
    return e;
  };

  it('does it once for a tap', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD - 50);
    pointer('pointerup');
    button.click();
    vi.advanceTimersByTime(3000);
    expect(done).toBe(1);
  });
  it('does it again and again while it is held, and the click at the end adds nothing', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD + 4 * EVERY);
    expect(done).toBe(5);
    expect(button.classList.contains('held')).toBe(true);
    pointer('pointerup');
    button.click();
    vi.advanceTimersByTime(3000);
    expect(done).toBe(5);
    expect(button.classList.contains('held')).toBe(false);
    button.click(); // from a screen reader, say, which sends no pointer
    expect(done).toBe(6);
  });
  it('counts a tap right after a hold', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD);
    pointer('pointerup');
    button.click();
    vi.advanceTimersByTime(80);
    pointer('pointerdown');
    vi.advanceTimersByTime(60);
    pointer('pointerup');
    button.click();
    expect(done).toBe(2);
  });
  it('ends when no more can be added, and says so only once', () => {
    room = 3;
    const act = vi.fn(() => done++ < room),
      other = document.body.appendChild(document.createElement('button'));
    other.releasePointerCapture = () => {};
    pressAndHold(other, act);
    pointer('pointerdown', { on: other });
    vi.advanceTimersByTime(5000);
    pointer('pointerup', { on: other });
    other.click();
    expect(act).toHaveBeenCalledTimes(4); // three went in, the fourth was refused
    other.remove();
  });
  it.each([
    ['the finger slides off', () => pointer('pointerleave')],
    ['the finger scrolls the cards', () => pointer('pointercancel')],
    ['it is let go somewhere else', () => pointer('pointerup', { on: window })],
    ['the window loses the focus', () => window.dispatchEvent(new Event('blur'))],
  ])('stops when %s', (_, stop) => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD + EVERY);
    stop();
    vi.advanceTimersByTime(5000);
    expect(done).toBe(2);
    // and the next press works as ever
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD);
    expect(done).toBe(3);
  });
  it('sets the finger free from the part of the button it touched, so that it can slide off', () => {
    const text = button.appendChild(document.createElement('b')),
      free = vi.fn();
    text.releasePointerCapture = free;
    pointer('pointerdown', { on: text, id: 7 });
    expect(free).toHaveBeenCalledWith(7);
    pointer('pointercancel', { id: 7 });
  });
  it('keeps to the finger that pressed first', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(HOLD);
    pointer('pointerdown', { id: 2 });
    pointer('pointerup', { id: 2 });
    vi.advanceTimersByTime(EVERY);
    expect(done).toBe(2);
    pointer('pointerup');
    vi.advanceTimersByTime(5000);
    expect(done).toBe(2);
  });
  it('leaves the right button of the mouse alone, and opens no menu under a long press', () => {
    pointer('pointerdown', { by: 'mouse', which: 2 });
    expect(pointer('contextmenu', { by: 'mouse', which: 2 })).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(done).toBe(0);
    pointer('pointerdown');
    expect(pointer('contextmenu')).toBe(false); // prevented
    vi.advanceTimersByTime(HOLD);
    expect(done).toBe(1);
  });
  it('keeps the same pace for a key that is held, and ends with it', () => {
    room = 4;
    press(1000, false);
    for (let t = 1500; t < 1500 + 2 * EVERY; t += 30) press(t, true); // the keyboard repeats much faster
    expect(done).toBe(3);
    for (let t = 2000; t < 4000; t += 30) press(t, true);
    expect(done).toBe(4);
    room = 9;
    press(4010, true); // it was refused: only a new press starts again
    expect(done).toBe(4);
    press(4020, false);
    expect(done).toBe(5);
  });
  it('does it once for Enter, which clicks no more', () => {
    const e = press(1000, false, (x) => button.dispatchEvent(x));
    expect(done).toBe(1);
    expect(e.defaultPrevented).toBe(true);
  });
});
