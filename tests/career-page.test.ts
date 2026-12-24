// The Career tab and the header chip: history rows, filters, paging, "play again", the best-grades grid,
// renaming, clearing the device, and the sign-in screen of a build without online accounts.
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SIM } from '../src/legacy/sim';
import { switchTab } from '../src/legacy/app';
import { addRun, clearGuest, initCareer, runs, setName, summary } from '../src/core/career';
import { cloudState, initCloud } from '../src/core/cloud';
import { initAccount } from '../src/game/account';
import { initCareerPage, numbers, when } from '../src/game/career-page';
import { exitBattle, initBattle, isBattleActive } from '../src/game/battle';
import { CITY, detail, drill } from './fixtures';
import type { SimCompleteDetail } from '../src/core/records';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const rows = () => document.querySelectorAll('#car-history .car-run');
const finish = (d: SimCompleteDetail) => dispatchEvent(new CustomEvent('sim:complete', { detail: d }));
const pick = (id: string, v: string) => {
  const s = document.getElementById(id) as HTMLSelectElement;
  s.value = v;
  s.dispatchEvent(new Event('change', { bubbles: true }));
};

beforeAll(async () => {
  localStorage.clear();
  SIM.init();
  initCareer();
  initAccount();
  initCareerPage();
  initBattle();
  await initCloud({ env: { url: '', key: '' } });
  switchTab('career');
});

beforeEach(() => {
  clearGuest();
  setName('Commander');
});

afterEach(() => {
  exitBattle();
  history.replaceState(null, '', '/');
  switchTab('career');
});

describe('career tab', () => {
  it('an empty career points the way to the sim', () => {
    expect($('#car-history').textContent).toContain('No battles yet');
    expect($('#car-profile').textContent).toContain('RECRUIT');
    ($('[data-cmd="go-sim"]') as HTMLButtonElement).click();
    expect($('#tab-sim').classList.contains('hidden')).toBe(false);
    expect($('#tab-career').classList.contains('hidden')).toBe(true);
  });

  it('a finished battle lands in the history, the chart, the bests grid and the header chip', () => {
    finish(detail());
    expect(rows()).toHaveLength(1);
    const row = rows()[0].textContent!;
    expect(row).toContain('SALVO');
    expect(row).toContain('Raid (baseline)');
    expect(row).toContain('Shield 90%');
    expect(row).toMatch(/\+\d+ XP/);
    expect($('[data-setup="city|raid|full"]').textContent).toContain('B');
    expect(document.querySelectorAll('#car-chart-box svg circle')).toHaveLength(1);
    expect($('#acct-sub').textContent).toMatch(/RECRUIT · \d+ XP/);
    expect($('#car-profile').textContent).toContain(`${summary().xp} XP`);
  });

  it('filters narrow the list and reset brings everything back', () => {
    finish(detail());
    finish(drill(2, 18));
    expect(rows()).toHaveLength(2);
    const kind = $('#car-history select[data-f="kind"]') as HTMLSelectElement;
    kind.value = 'drill';
    kind.dispatchEvent(new Event('change', { bubbles: true }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('DRILL T3');
    expect($('.car-count').textContent).toBe('1 battle of 2');
    ($('#car-history [data-cmd="reset"]') as HTMLButtonElement).click();
    expect(rows()).toHaveLength(2);
  });

  it('shows 20 battles at a time', () => {
    for (let i = 0; i < 25; i++) addRun(drill(1, 9));
    expect(rows()).toHaveLength(20);
    const more = $('[data-cmd="more"]') as HTMLButtonElement;
    expect(more.textContent).toBe('SHOW 5 MORE');
    more.click();
    expect(rows()).toHaveLength(25);
  });

  it('play again restores the setup and waits on the ready screen', () => {
    pick('sim-size', 'ru');
    finish(detail({ size: 'ru' }));
    pick('sim-size', 'mass');
    ($('[data-again]') as HTMLButtonElement).click();
    expect((document.getElementById('sim-size') as HTMLSelectElement).value).toBe('ru');
    expect(isBattleActive()).toBe(true);
    expect($('#bt-ready').hidden).toBe(false);
    expect($('#bt-ready').textContent).toContain('Russia');
  });

  it('a best-grades cell fights that setup', () => {
    finish(detail());
    ($('[data-setup="base|us|thin"]') as HTMLButtonElement).click();
    const val = (id: string) => (document.getElementById(id) as HTMLSelectElement).value;
    expect([val('sim-asset'), val('sim-size'), val('sim-posture')]).toEqual(['base', 'us', 'thin']);
    expect($('#bt-ready').hidden).toBe(false);
  });

  it('renaming updates the profile and the header chip', async () => {
    ($('[data-cmd="rename"]') as HTMLButtonElement).click();
    const input = $('#car-name') as HTMLInputElement;
    input.value = '  Night   Owl ';
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(summary().name).toBe('Night Owl');
    expect($('#acct-name').textContent).toBe('Night Owl');
    expect($('#car-profile .car-name b').textContent).toBe('Night Owl');
  });

  it('clearing the device history asks first', async () => {
    finish(detail());
    ($('[data-cmd="clear"]') as HTMLButtonElement).click();
    const conf = $('#acct-confirm');
    expect(conf.hasAttribute('open')).toBe(true);
    expect(conf.textContent).toContain('cannot be undone');
    ($('#acct-confirm [data-cmd="cancel"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(runs()).toHaveLength(1);
    ($('[data-cmd="clear"]') as HTMLButtonElement).click();
    $('#acct-confirm form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(runs()).toHaveLength(0);
    expect(rows()).toHaveLength(0);
  });

  it('escapes names that come back from storage', () => {
    addRun(detail({ size: 'zz', info: { ...detail().info!, pattern: '<img src=x onerror=alert(1)>' } }), CITY);
    const list = $('#car-history');
    expect(list.querySelector('img')).toBeNull(); // shown as text, never turned into an element
    expect(list.querySelector('.car-what b')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('a development build without a project shows sign-in as a greyed-out preview', () => {
    expect(cloudState()).toMatchObject({ configured: false, preview: true });
    const btn = $('#acct-signin') as HTMLButtonElement;
    expect(btn.hidden).toBe(false);
    btn.click();
    const dlg = $('#acct-dialog');
    expect(dlg.hasAttribute('open')).toBe(true);
    expect(dlg.textContent).toContain('PREVIEW');
    expect(($('#acct-dialog [data-cmd="google"]') as HTMLButtonElement).disabled).toBe(true);
    ($('#acct-dialog [data-cmd="close"]') as HTMLButtonElement).click();
    expect(dlg.hasAttribute('open')).toBe(false);
  });
});

describe('history text', () => {
  it('shows the key numbers for salvos and drills', () => {
    const salvo = addRun(detail(), CITY).run;
    expect(numbers(salvo)).toEqual(['Shield 90%', 'Leakers 2', 'Interceptors 40', 'Targets 4/7', 'On decoys 2']);
    const d = addRun(drill(5, 15)).run;
    expect(numbers(d)).toEqual(['Stopped 15', 'Passed 5', 'Interceptors 40', 'On decoys 2']);
  });

  it('says today and yesterday', () => {
    const now = new Date('2026-12-25T12:00:00');
    expect(when('2026-12-25T09:30:00', now).short).toMatch(/^Today /);
    expect(when('2026-12-24T23:59:00', now).short).toMatch(/^Yesterday /);
    expect(when('2026-12-01T10:00:00', now).short).toMatch(/1 Dec|Dec 1/);
  });
});
