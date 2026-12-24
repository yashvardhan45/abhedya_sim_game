// The battle screen: moving the sim into the full-window layout and back, the pause menu,
// battle links, and the debrief built from a finished run.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SIM } from '../src/legacy/sim';
import type { SimCompleteDetail } from '../src/core/records';
import { initCareer } from '../src/core/career';
import { enterBattle, exitBattle, initBattle, isBattleActive, parseBattleParam } from '../src/game/battle';
import { renderDebrief, tip } from '../src/game/debrief';

type Snap = { running: boolean; done: boolean; paused: boolean; mode: string };
const snap = () => SIM.snap() as Snap;
const MOVED = [
  'sim-stage',
  'sim-status',
  'sim-actions',
  'sim-roe',
  'view-btns',
  'sim-mags',
  'sim-score',
  'sim-legend',
  'sim-log',
];
const key = (k: string) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

beforeAll(() => {
  SIM.init();
  initCareer();
  initBattle();
});

afterEach(() => {
  exitBattle();
  history.replaceState(null, '', '/');
  vi.useRealTimers();
});

describe('battle screen', () => {
  it('reads battle links', () => {
    expect(parseBattleParam('?battle=full')).toEqual({ mode: 'full', tier: 1, win: false });
    expect(parseBattleParam('?battle=drill&tier=4&win=1')).toEqual({ mode: 'drill', tier: 4, win: true });
    expect(parseBattleParam('?battle=drill&tier=9')!.tier).toBe(5);
    expect(parseBattleParam('?battle=other')).toBeNull();
    expect(parseBattleParam('')).toBeNull();
  });

  it('moves the live panels in, then puts each one back exactly where it was', () => {
    const before = MOVED.map((id) => {
      const el = document.getElementById(id)!;
      return [el.parentElement, el.nextSibling] as const;
    });
    enterBattle('full', 1, { push: true });
    expect(isBattleActive()).toBe(true);
    expect(document.body.classList.contains('in-battle')).toBe(true);
    expect(location.search).toBe('?battle=full');
    for (const id of MOVED) expect(document.getElementById(id)!.closest('#battle'), id).not.toBeNull();
    expect(snap().running).toBe(true);

    exitBattle();
    MOVED.forEach((id, i) => {
      const el = document.getElementById(id)!;
      expect(el.parentElement, id).toBe(before[i][0]);
      expect(el.nextSibling, id).toBe(before[i][1]);
    });
    expect(document.body.classList.contains('in-battle')).toBe(false);
    expect(snap().running).toBe(false); // quitting mid-battle abandons the run
  });

  it('Escape pauses into the menu and resumes from it', () => {
    enterBattle('full');
    key('Escape');
    expect(document.getElementById('bt-menu')!.hidden).toBe(false);
    expect(snap().paused).toBe(true);
    key('Escape');
    expect(document.getElementById('bt-menu')!.hidden).toBe(true);
    expect(snap().paused).toBe(false);
  });

  it('a battle link waits on the ready screen until the player engages', () => {
    enterBattle('drill', 3, { ready: true });
    expect(document.getElementById('bt-ready')!.hidden).toBe(false);
    expect(snap().running).toBe(false);
    (document.querySelector('#bt-ready [data-cmd="engage"]') as HTMLElement).click();
    expect(snap().running).toBe(true);
    expect(snap().mode).toBe('drill');
  });

  it('a finished salvo shows the kill feed, grades and the personal best', () => {
    vi.useFakeTimers();
    enterBattle('full');
    SIM._adv(400);
    expect(snap().done).toBe(true);
    expect(document.querySelectorAll('#battle .bt-feed-item').length).toBeGreaterThan(0);
    vi.advanceTimersByTime(1500);
    const deb = document.getElementById('bt-debrief')!;
    expect(deb.hidden).toBe(false);
    expect(deb.querySelectorAll('.bt-grade')).toHaveLength(2);
    expect(deb.textContent).toContain('Best for this setup');
    expect(deb.querySelector('.bt-xp-gain')!.textContent).toMatch(/^\+\d+ XP$/);
    expect(deb.textContent).toContain('saved on this device');
  });

  it('a finished drill gets a drill debrief', () => {
    vi.useFakeTimers();
    enterBattle('drill', 5);
    SIM._adv(400);
    vi.advanceTimersByTime(1500);
    const deb = document.getElementById('bt-debrief')!;
    expect(deb.hidden).toBe(false);
    expect(deb.textContent).toContain('DRILL COMPLETE');
    expect(deb.querySelectorAll('.bt-grade')).toHaveLength(0);
    expect(deb.textContent).not.toContain('Best for this setup');
    expect(deb.textContent).toMatch(/\+1\d XP|\+20 XP/); // drills earn 10–20
  });
});

describe('debrief', () => {
  const run = (o: Partial<SimCompleteDetail> = {}): SimCompleteDetail => ({
    mode: 'full',
    asset: 'city',
    size: 'ir',
    posture: 'full',
    defence: 'C',
    strike: 'B',
    metrics: { bm: 0.9, cm: 0.9, dr: 0.9, leak: 2, tgt: 5 },
    info: {
      asset: 'CITY',
      pattern: 'Iran pattern',
      posture: 'Layered',
      base: false,
      shots: 40,
      empty: [],
      early: false,
      degraded: [],
      passed: 0,
      down: 30,
      decoys: 0,
      bm: [9, 10],
      drEw: 3,
      dmg: { hits: 2, crit: 1, jets: 0, craters: 0 },
      jets: 0,
      strike: { n: 30, fail: 1, shot: 2, arr: 27, eff: 20 },
      sites: [{ label: 'RADAR/SAM', state: 'destroyed' }],
    },
    ...o,
  });

  it('suggests the most useful fix first', () => {
    expect(tip(run({ info: { ...run().info!, empty: ['Akash-NG / MRSAM'] } }))).toMatch(/^Akash-NG \/ MRSAM ran dry/);
    expect(tip(run({ metrics: { bm: 0.4 } }))).toMatch(/Ballistic missiles got through/);
    expect(tip(run({ mode: 'drill' }))).toMatch(/drill fires one tier/);
  });

  it('escapes text that reaches the page', () => {
    const html = renderDebrief(run({ info: { ...run().info!, asset: '<img src=x onerror=alert(1)>' } }), null, false);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('a pop-out window offers to close instead of a full report', () => {
    const html = renderDebrief(run(), null, true);
    expect(html).toContain('CLOSE WINDOW');
    expect(html).not.toContain('data-cmd="report"');
  });
});
