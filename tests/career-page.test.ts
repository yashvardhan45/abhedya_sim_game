// My Record and the chip on the main menu: history rows, filters, paging, "play again", the bests,
// renaming, clearing the device, and the sign-in screen of a build without online accounts.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { RANKS, addGunnerRun, clearGuest, initCareer, runs, saveRun, setName, summary } from '../src/core/career';
import { cloudState, initCloud } from '../src/core/cloud';
import { initAccount } from '../src/game/account';
import { initCareerPage, linkFor, numbers, when } from '../src/game/career-page';
import { closeSheet, initLayers, openSheet, sheetOpen } from '../src/game/layers';
import { addGame, drill, salvo } from './fixtures';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const rows = () => document.querySelectorAll('#car-history .car-run');
/** What the page asks the game to open. */
let asked: Record<string, string>[] = [];

beforeAll(async () => {
  localStorage.clear();
  initLayers();
  initCareer();
  initAccount();
  initCareerPage();
  await initCloud({ env: { url: '', key: '' } });
  addEventListener('game:open', (e) => asked.push(Object.fromEntries((e as CustomEvent<URLSearchParams>).detail)));
});

beforeEach(() => {
  asked = [];
  clearGuest();
  setName('');
  openSheet('career');
});

afterEach(async () => {
  closeSheet();
  await new Promise((r) => setTimeout(r, 20)); // the step back in the browser's history
});

describe('my record', () => {
  it('covers the menu while it is open, and the browser Back closes it', async () => {
    expect($('#t-root').inert).toBe(true);
    history.back();
    await vi.waitFor(() => expect(sheetOpen()).toBeNull());
    expect($('#tab-career').hidden).toBe(true);
    expect($('#t-root').inert).toBe(false);
  });

  it('an empty record points the way to the campaign', () => {
    expect($('#car-history').textContent).toContain('No battles yet');
    expect($('#car-profile').textContent).toContain('RECRUIT');
    $<HTMLButtonElement>('[data-cmd="first"]').click();
    expect(asked).toEqual([{ front: 'm1' }]);
    expect(sheetOpen()).toBeNull();
  });

  it('shows one rank, and every rank with what it takes', () => {
    // nobody was ever asked for the name "Commander", which is also a rank
    expect(setName('Commander')).toBe(summary().name);
    expect(summary().named).toBe(false);
    expect($('#acct-name').textContent).toBe('RECRUIT');
    addGame();
    const { xp } = summary(),
      list = [...document.querySelectorAll('#car-ranks .car-ranks li')];
    expect(list.map((li) => li.querySelector('b')!.textContent)).toEqual(RANKS.map((r) => r.name));
    for (const [i, r] of RANKS.entries())
      if (r.xp > xp) expect(list[i].textContent.replace(/,/g, '')).toContain(`${r.xp - xp} XP to go`);
    expect(document.querySelectorAll('#car-ranks [aria-current="step"]')).toHaveLength(1);
    expect($('.car-ways').textContent).toContain('Win a mission or a defence');
    setName('Asha');
    expect($('#acct-name').textContent).toBe(`Asha · ${summary().rank.name}`);
  });

  it('a finished game lands in the history, the chart, the bests and the chip', () => {
    addGame();
    addGame({ front: 'm1', frontName: 'First light', budgetName: '2 of 3 stars', stars: 2, shield: 96 });
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toMatch(/CAMPAIGNFirst light.*2 of 3 stars/s);
    expect(rows()[1].textContent).toMatch(/DEFENCEWestern front.*Shield 93%.*\+\d+ XP/s);
    expect($('[data-setup="west|standard"]').textContent).toBe('93%');
    expect($('.car-stars').textContent).toContain('First light★★☆');
    expect(document.querySelectorAll('#car-chart-box svg circle')).toHaveLength(2);
    expect($('#acct-sub').textContent).toMatch(/\d+ XP/);
    expect($('#car-profile').textContent).toContain(`${summary().xp} XP`);
  });

  it('filters narrow the list and reset brings everything back', () => {
    addGame();
    saveRun(drill(2, 18));
    const part = $<HTMLSelectElement>('#car-history select[data-f="part"]');
    part.value = 'old';
    part.dispatchEvent(new Event('change', { bubbles: true }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('OLD DRILL');
    expect($('.car-count').textContent).toBe('1 battle of 2');
    $<HTMLButtonElement>('#car-history [data-cmd="reset"]').click();
    expect(rows()).toHaveLength(2);
  });

  it('shows 20 battles at a time', () => {
    for (let i = 0; i < 25; i++) saveRun(drill(1, 9));
    expect(rows()).toHaveLength(20);
    const more = $<HTMLButtonElement>('[data-cmd="more"]');
    expect(more.textContent).toBe('SHOW 5 MORE');
    more.click();
    expect(rows()).toHaveLength(25);
  });

  it('play again asks for the same front, budget and raids', () => {
    addGame({ budget: 'lean-fog', seed: 99 });
    $<HTMLButtonElement>('[data-again]').click();
    expect(asked).toEqual([{ front: 'west', budget: 'lean-fog', seed: '99' }]);
    expect(sheetOpen()).toBeNull();
  });

  it('a cell of the bests opens that front and budget', () => {
    $<HTMLButtonElement>('[data-setup="south|lean"]').click();
    expect(asked).toEqual([{ front: 'south', budget: 'lean' }]);
  });

  it('gun range games open the range again; old salvos are only kept', () => {
    const gun = addGunnerRun({
      seed: 1,
      won: true,
      cleared: 5,
      wave: 5,
      points: 900,
      accuracy: 0.5,
      down: 40,
      passed: 2,
      shots: 300,
      decoys: 0,
      hp: 80,
      mode: 'swarm',
      site: 'rooftop',
      siteName: 'City rooftop',
      role: 'aa',
      time: 'night',
      weather: 'rain',
      bonus: 1.5,
    }).run;
    expect(linkFor(gun)).toEqual({
      range: '',
      mode: 'swarm',
      site: 'rooftop',
      role: 'aa',
      time: 'night',
      weather: 'rain',
    });
    saveRun(salvo({}, new Date('2026-01-01')));
    expect(rows()).toHaveLength(2);
    expect(document.querySelectorAll('[data-again]')).toHaveLength(1);
  });

  it('renaming updates the profile and the header chip', async () => {
    $<HTMLButtonElement>('[data-cmd="rename"]').click();
    const input = $<HTMLInputElement>('#car-name');
    input.value = '  Night   Owl ';
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(summary().name).toBe('Night Owl');
    expect($('#acct-name').textContent).toBe('Night Owl · RECRUIT');
    expect($('#car-profile .car-name b').textContent).toBe('Night Owl');
  });

  it('clearing the device history asks first', async () => {
    addGame();
    $<HTMLButtonElement>('[data-cmd="clear"]').click();
    const conf = $('#acct-confirm');
    expect(conf.hasAttribute('open')).toBe(true);
    expect(conf.textContent).toContain('cannot be undone');
    $<HTMLButtonElement>('#acct-confirm [data-cmd="cancel"]').click();
    await new Promise((r) => setTimeout(r, 0));
    expect(runs()).toHaveLength(1);
    $<HTMLButtonElement>('[data-cmd="clear"]').click();
    $('#acct-confirm form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(runs()).toHaveLength(0);
    expect(rows()).toHaveLength(0);
  });

  it('escapes names that come back from storage', () => {
    addGame({ frontName: '<img src=x onerror=alert(1)>' });
    const list = $('#car-history');
    expect(list.querySelector('img')).toBeNull(); // shown as text, never turned into an element
    expect(list.querySelector('.car-what b')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('a development build without a project shows sign-in as a greyed-out preview', () => {
    expect(cloudState()).toMatchObject({ configured: false, preview: true });
    const btn = $<HTMLButtonElement>('#acct-signin');
    expect(btn.hidden).toBe(false);
    btn.click();
    const dlg = $('#acct-dialog');
    expect(dlg.hasAttribute('open')).toBe(true);
    expect(dlg.textContent).toContain('PREVIEW');
    expect($<HTMLButtonElement>('#acct-dialog [data-cmd="google"]').disabled).toBe(true);
    $<HTMLButtonElement>('#acct-dialog [data-cmd="close"]').click();
    expect(dlg.hasAttribute('open')).toBe(false);
  });
});

describe('history text', () => {
  it('shows the key numbers for every kind of battle', () => {
    expect(numbers(salvo())).toEqual(['Shield 90%', 'Leakers 2', 'Interceptors 40', 'Targets 4/7', 'On decoys 2']);
    expect(numbers(drill(5, 15))).toEqual(['Stopped 15', 'Passed 5', 'Interceptors 40', 'On decoys 2']);
    expect(numbers(addGame())).toEqual(['Shield 93%', 'Raids held 6', 'Stopped 30', 'Passed 1', 'Interceptors 50']);
  });

  it('says today and yesterday', () => {
    const now = new Date('2026-12-25T12:00:00');
    expect(when('2026-12-25T09:30:00', now).short).toMatch(/^Today /);
    expect(when('2026-12-24T23:59:00', now).short).toMatch(/^Yesterday /);
    expect(when('2026-12-01T10:00:00', now).short).toMatch(/1 Dec|Dec 1/);
  });
});
