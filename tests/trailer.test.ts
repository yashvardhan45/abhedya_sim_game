import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BURNER,
  DOME_HITS,
  GAME_AT,
  GUN_HITS,
  KILL,
  LENGTH,
  LINES,
  LIT,
  SALVO,
  SHOTS,
  THROUGH,
  TITLE_AT,
  lineAt,
  shotAt,
} from '../src/trailer/cues';
import { playTrailer } from '../src/trailer/play';
import { wantsTrailer } from '../src/trailer/when';

const lasts = (id: string) => {
  const i = SHOTS.findIndex((s) => s.id === id);
  return (SHOTS[i + 1]?.from ?? LENGTH) - SHOTS[i].from;
};

describe('the running order', () => {
  it('is ten seconds of shots, one after the other, cut on the beat', () => {
    expect(LENGTH).toBe(10);
    expect(SHOTS[0].from).toBe(0);
    SHOTS.forEach((s, i) => {
      if (i) expect(s.from).toBeGreaterThan(SHOTS[i - 1].from);
      expect(s.from % 0.5).toBe(0);
    });
  });
  it('finds the shot for a moment', () => {
    expect(shotAt(0)).toEqual({ id: 'map', since: 0, left: 2 });
    expect(shotAt(2).id).toBe('swarm');
    expect(shotAt(5.4999).id).toBe('salvo');
    expect(shotAt(99).id).toBe('title');
  });
  it('shows one line at a time, and none over the title', () => {
    LINES.forEach((l, i) => {
      expect(l.to).toBeGreaterThan(l.from);
      if (i) expect(l.from).toBeGreaterThanOrEqual(LINES[i - 1].to);
      expect(shotAt(l.from).id).toBe(shotAt(l.to - 0.01).id);
      expect(l.to).toBeLessThanOrEqual(TITLE_AT);
      expect(lineAt(l.from)).toBe(l);
    });
    expect(lineAt(TITLE_AT)).toBeNull();
  });
  it('keeps every event inside its shot', () => {
    for (const [id, at] of [
      ['gun', GUN_HITS],
      ['salvo', SALVO],
      ['chase', [BURNER]],
      ['strike', [LIT, KILL, THROUGH]],
      ['title', DOME_HITS],
    ] as const)
      for (const t of at) expect(t, id).toBeLessThan(lasts(id));
  });
  it('starts the game under the title, before the end', () => {
    expect(GAME_AT).toBeGreaterThan(TITLE_AT);
    expect(GAME_AT).toBeLessThan(LENGTH);
  });
});

describe('when it plays', () => {
  const wants = (search = '', hash = '', still = false) => wantsTrailer({ search, hash }, still);
  it('plays on the plain link, also with the marks of a shared one', () => {
    expect(wants()).toBe(true);
    expect(wants('?fbclid=abc&utm_source=x')).toBe(true);
  });
  it('does not stand in the way of a link into a game', () => {
    for (const q of ['?front=m1', '?range', '?range&mode=storm', '?flight&enemy=ace', '?menu'])
      expect(wants(q)).toBe(false);
  });
  it('does not play on the way back from signing in', () => {
    expect(wants('?code=abc')).toBe(false);
    expect(wants('?error=access_denied&error_code=1')).toBe(false);
    expect(wants('', '#access_token=abc&type=x')).toBe(false);
    expect(wants('', '#error=denied')).toBe(false);
  });
  it('respects a wish for less movement', () => expect(wants('', '', true)).toBe(false));
});

// there are no 3D pictures and no sound here, as on a very old device: the title has to carry it alone
describe('playing it', () => {
  const trailer = () => document.getElementById('trailer');
  const pen = document.createElement('canvas').getContext('2d');
  beforeEach(() => {
    const get = (kind: string) => (kind === '2d' ? pen : null);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(get as HTMLCanvasElement['getContext']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => setTimeout(() => f(performance.now()), 16));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  });
  afterEach(async () => {
    await vi.runAllTimersAsync();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows the title, starts the game under it, and leaves', async () => {
    const start = vi.fn(() => Promise.resolve());
    const over = playTrailer(start);
    await vi.advanceTimersByTimeAsync(300);
    expect(trailer()!.querySelector<HTMLElement>('.tr-card')!.hidden).toBe(false);
    expect(start).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2500);
    expect(start).toHaveBeenCalledTimes(1);
    await over;
    expect(trailer()).toBeNull();
  });
  it('goes straight to the game with SKIP', async () => {
    const start = vi.fn(() => Promise.resolve());
    void playTrailer(start);
    await vi.advanceTimersByTimeAsync(100);
    trailer()!.querySelector<HTMLElement>('.tr-skip')!.click();
    await vi.advanceTimersByTimeAsync(150);
    expect(start).toHaveBeenCalledTimes(1);
    expect(trailer()!.className).toContain('out');
  });
  it('goes with Escape, and keeps that key from the page', async () => {
    const start = vi.fn(() => Promise.resolve()),
      page = vi.fn();
    addEventListener('keydown', page);
    void playTrailer(start);
    await vi.advanceTimersByTimeAsync(100);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.advanceTimersByTimeAsync(150);
    removeEventListener('keydown', page);
    expect(start).toHaveBeenCalledTimes(1);
    expect(page).not.toHaveBeenCalled();
  });
  it('does not run twice at once', async () => {
    void playTrailer(() => Promise.resolve());
    void playTrailer(() => Promise.resolve());
    await vi.advanceTimersByTimeAsync(50);
    expect(document.querySelectorAll('#trailer')).toHaveLength(1);
  });
  it('makes way for the loading screen when the game cannot be loaded', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {});
    await Promise.all([playTrailer(() => Promise.reject(new Error('offline'))), vi.advanceTimersByTimeAsync(2500)]);
    expect(trailer()).toBeNull();
    expect(said).toHaveBeenCalled();
    said.mockRestore();
  });
  it('waits for a slow game under the title, but not for ever', async () => {
    void playTrailer(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(5000);
    expect(trailer()!.className).not.toContain('out');
    await vi.advanceTimersByTimeAsync(8000);
    expect(trailer()).toBeNull();
  });
});
