// My Record: profile and rank, campaign stars and best shields, grades over time and the battle history.
import type { Grade } from '../core/records';
import {
  NO_FILTER,
  RANKS,
  attackXp,
  bestPoints,
  bestShield,
  filterRuns,
  gunnerXp,
  missionStars,
  onCareer,
  bestAttack,
  isAttack,
  partOf,
  runs,
  summary,
  theatreXp,
  type Part,
  type Run,
  type RunFilter,
} from '../core/career';
import { cloudState, onCloud, syncNow } from '../core/cloud';
import { MISSIONS } from '../theatre/campaign';
import { POINT_XP } from '../theatre/research';
import { BUDGETS, FRONT_IDS, SCENARIOS, type BudgetId } from '../theatre/sim';
import { GRADE_C, emblem, gradeChart } from './chart';
import { askClear, askDelete, askSignOut, openSignIn, rename } from './account';
import { closeSheet, sheetOpen } from './layers';
import { esc } from './html';

const PAGE = 20;
const CHART_RUNS = 40;
const PART: Record<Part, string> = {
  campaign: 'CAMPAIGN',
  free: 'DEFENCE',
  attack: 'ATTACK',
  range: 'GUN RANGE',
  old: 'OLD SALVO',
};

const $ = (id: string) => document.getElementById(id);
const fmt = (n: number) => n.toLocaleString('en-IN');
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

let filter: RunFilter = { ...NO_FILTER };
let shown = PAGE;
let editing = false;
let dirty = true;
let chartW = 0;

export function when(iso: string, now = new Date()): { short: string; full: string } {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(now) - day(d)) / 864e5);
  const date = d.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
  return {
    short: ago === 0 ? `Today ${time}` : ago === 1 ? `Yesterday ${time}` : `${date} ${time}`,
    full: d.toLocaleString(),
  };
}

const gradeTag = (k: string, g: Grade | null) =>
  g ? `<span class="car-g" style="--g:${GRADE_C[g]}"><small>${k}</small>${g}</span>` : '';

/** The key numbers for one battle, shortest first. */
export function numbers(r: Run): string[] {
  const s = r.stats,
    out: string[] = [];
  if (r.legacy) return s.leak === null ? [] : [`Leakers ${s.leak}`];
  if (isAttack(r))
    out.push(
      `Shield left ${r.score ?? 0}%`,
      `${r.defence === 'F' ? 'Held for' : 'Broken in'} ${plural(s.wave ?? 0, 'raid')}`,
      `Got through ${s.passed}`,
      `Stopped ${s.down}`,
    );
  else if (r.kind === 'theatre')
    out.push(
      `Shield ${r.score ?? 0}%`,
      `Raids held ${s.wave ?? 0}`,
      `Stopped ${s.down}`,
      `Passed ${s.passed}`,
      `Interceptors ${s.shots}`,
    );
  else if (r.kind === 'gunner') {
    out.push(
      `Points ${fmt(s.points ?? 0)}`,
      `Wave ${s.wave ?? 0}${r.scenario === 'survival' ? '' : '/5'}`,
      `Downed ${s.down}`,
      `Passed ${s.passed}`,
    );
    out.push(`Accuracy ${Math.round((s.accuracy ?? 0) * 100)}%`);
  } else if (r.kind === 'full') {
    if (s.shield !== null) out.push(`Shield ${Math.round(s.shield * 100)}%`);
    if (s.leak !== null) out.push(`Leakers ${s.leak}`);
    out.push(`Interceptors ${s.shots}`);
    if (s.tgt !== null) out.push(`Targets ${s.tgt}/7`);
  } else out.push(`Stopped ${s.down}`, `Passed ${s.passed}`, `Interceptors ${s.shots}`);
  if (s.decoys) out.push(`On decoys ${s.decoys}`);
  return out;
}

// ---------- playing it again ----------
/** Asks the game to open a setup, once this page has closed. */
function open(q: Record<string, string>): void {
  closeSheet();
  dispatchEvent(new CustomEvent('game:open', { detail: new URLSearchParams(q) }));
}
export function linkFor(r: Run): Record<string, string> | null {
  if (r.kind === 'gunner') {
    const q: Record<string, string> = { range: '', mode: r.scenario, site: r.asset, role: r.posture };
    for (const k of ['time', 'weather', 'day'] as const) {
      const v = r.settings[`gun-${k}`];
      if (typeof v === 'string') q[k] = v;
    }
    return q;
  }
  if (r.kind === 'theatre') return { front: r.scenario, budget: r.posture, seed: String(r.seed ?? '') };
  return null; // the salvos of the first version are no longer played
}

// ---------- profile ----------
function profileHtml(): string {
  const s = summary(),
    c = cloudState(),
    r = s.rank;
  const toNext =
    r.next === null ? 'Top rank reached' : `${fmt(s.xp - r.min)} / ${fmt(r.next - r.min)} XP to ${r.nextName}`;
  const name = editing
    ? `<form class="car-rename" data-form="rename"><label class="sr-only" for="car-name">Display name</label>
        <input id="car-name" class="sel" maxlength="24" value="${s.named ? esc(s.name) : ''}" autocomplete="nickname" spellcheck="false">
        <button class="btn" type="submit">SAVE</button><button class="btn" type="button" data-cmd="rename-cancel">CANCEL</button></form>`
    : `<div class="car-name">${s.named ? `<b>${esc(s.name)}</b>` : ''}<button class="car-link" type="button" data-cmd="rename" aria-label="Change your display name">✎ ${s.named ? 'RENAME' : 'ADD YOUR NAME'}</button></div>`;

  let acct: string;
  if (s.guest) {
    const can = c.configured || c.preview;
    acct =
      `<p class="car-acct-line"><i class="car-dot" aria-hidden="true"></i>Saved on this device${can ? ' only' : ''}.</p>` +
      (can
        ? `<button class="btn car-signin" type="button" data-cmd="signin">SIGN IN</button><span class="car-acct-hint">Keep your career on any device. No password.</span>`
        : '<span class="car-acct-hint">Online accounts arrive in a later update.</span>');
  } else {
    const st = !c.online
      ? 'Offline: battles upload when the connection returns.'
      : c.syncing
        ? 'Syncing…'
        : s.pending
          ? `${plural(s.pending, 'battle')} waiting to upload.`
          : c.lastSync
            ? `Synced ${when(c.lastSync).short.replace('Today ', 'at ')}.`
            : 'Synced.';
    acct = `<p class="car-acct-line"><i class="car-dot" data-state="${c.error ? 'err' : s.pending || c.syncing ? 'wait' : 'ok'}" aria-hidden="true"></i>Signed in${c.user?.email ? ` as <b>${esc(c.user.email)}</b>` : ''}.</p>
      <p class="car-acct-sub">${esc(c.error ?? st)}</p>
      <button class="btn" type="button" data-cmd="sync" ${c.syncing || !c.online ? 'disabled' : ''}>⟳ SYNC NOW</button>
      <button class="btn" type="button" data-cmd="signout">SIGN OUT</button>`;
  }
  const danger = s.guest
    ? s.battles
      ? '<button class="car-link car-danger" type="button" data-cmd="clear">Clear battle history on this device</button>'
      : ''
    : '<button class="car-link car-danger" type="button" data-cmd="delete">Delete account and all data</button>';

  return `<div class="car-prof">
      <div class="car-emb">${emblem(r.i, 64)}</div>
      <div class="car-id">${name}
        <div class="car-rank">${esc(r.name)}</div>
        <div class="car-xpbar" role="progressbar" aria-label="Progress to the next rank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r.progress * 100)}"><i style="width:${(r.progress * 100).toFixed(1)}%"></i></div>
        <div class="car-xptxt">${toNext} · <b>${fmt(s.xp)} XP</b></div>
      </div>
    </div>
    <dl class="car-stats">
      <div><dt>BATTLES</dt><dd>${fmt(s.battles)}</dd></div>
      <div><dt>CAMPAIGN</dt><dd>${fmt(s.missions)}</dd></div>
      <div><dt>DEFENCE</dt><dd>${fmt(s.free)}</dd></div>
      <div><dt>ATTACK</dt><dd>${fmt(s.attack)}</dd></div>
      <div><dt>GUN RANGE</dt><dd>${fmt(s.range)}</dd></div>
    </dl>
    <div class="car-acct">${acct}</div>
    ${danger ? `<div class="car-dz">${danger}</div>` : ''}`;
}

// ---------- ranks ----------
/** Every rank, what it takes to get there, and where the XP comes from. */
function ranksHtml(): string {
  const { xp, rank } = summary(),
    game = theatreXp({ won: true, cleared: 3, shield: 90, bonus: 1 });
  const ranks = RANKS.map((k, i) => {
    const left = k.xp - xp,
      games = Math.ceil(left / game),
      state =
        i < rank.i
          ? 'Reached'
          : i === rank.i
            ? 'You are here'
            : `${fmt(left)} XP to go<br>about ${plural(games, 'won game')}`;
    return `<li class="${i < rank.i ? 'past' : i === rank.i ? 'on' : ''}"${i === rank.i ? ' aria-current="step"' : ''}>${emblem(i, 38)}
      <b>${esc(k.name)}</b><span>${k.xp ? `${fmt(k.xp)} XP` : 'Where everyone starts'}</span><small>${state}</small></li>`;
  }).join('');
  const ways: [string, string][] = [
    [
      'Win a mission or a defence',
      `${theatreXp({ won: true, cleared: 3, shield: 80, bonus: 1 })} to ${theatreXp({ won: true, cleared: 3, shield: 100, bonus: 1 })} XP, more with more shield left`,
    ],
    ['Lose one', `${theatreXp({ won: false, cleared: 0, shield: 0, bonus: 1 })} XP, and 16 for each raid you held`],
    [
      'Break a shield as the attacker',
      `${attackXp({ won: true, raid: 3, shield: 49, bonus: 1 })} to ${attackXp({ won: true, raid: 2, shield: 30, bonus: 1 })} XP, more if you need fewer raids`,
    ],
    ['Make it harder', 'A thin budget, fog of war, changing raids, a strong or hidden shield: each multiplies the XP'],
    ['Train on the gun range', `up to ${gunnerXp({ cleared: 5, won: true, accuracy: 1, bonus: 1 })} XP for five waves`],
  ];
  return `<div class="car-kicker">RANKS</div>
    <h3 class="car-h">${rank.next === null ? 'You hold the highest rank' : `${fmt(rank.next - xp)} XP to ${esc(rank.nextName)}`}</h3>
    <div class="car-xpbar" role="progressbar" aria-label="Progress to the next rank" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(rank.progress * 100)}"><i style="width:${(rank.progress * 100).toFixed(1)}%"></i></div>
    <ol class="car-ranks">${ranks}</ol>
    <details class="car-ways"${xp ? '' : ' open'}><summary>HOW TO EARN XP</summary><dl>${ways.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    <p>Every ${POINT_XP} XP also bring one research point, to spend under Armory &amp; Research.</p></details>`;
}

// ---------- bests ----------
function bestsHtml(): string {
  const stars = missionStars(),
    total = MISSIONS.reduce((n, m) => n + (stars[m.id] ?? 0), 0);
  const missions = MISSIONS.map((m, i) => {
    const n = stars[m.id] ?? 0;
    return `<li><span>${i + 1}. ${esc(SCENARIOS[m.id].name)}</span><b aria-label="${n} of 3 stars">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</b></li>`;
  }).join('');
  const budgets = Object.keys(BUDGETS) as BudgetId[];
  const grade = (v: number): Grade => (v >= 95 ? 'A' : v >= 88 ? 'B' : v >= 78 ? 'C' : 'D');
  const rows = FRONT_IDS.map((f) => {
    const cells = budgets
      .map((b) => {
        const v = Math.max(...['', '-fog', '-wild', '-fog-wild'].map((x) => bestShield(f, b + x))),
          what = `${SCENARIOS[f].name}, ${BUDGETS[b].name} budget: ${v ? `best shield ${v}%` : 'not won yet'}. Play it.`;
        return `<td><button type="button" class="car-cell${v ? '' : ' empty'}" data-setup="${f}|${b}"${v ? ` style="--g:${GRADE_C[grade(v)]}"` : ''} aria-label="${esc(what)}">${v ? `<b>${v}<small>%</small></b>` : '+'}</button></td>`;
      })
      .join('');
    return `<tr><th scope="row">${esc(SCENARIOS[f].name)}</th>${cells}</tr>`;
  }).join('');
  const gun = (['aa', 'cuav'] as const)
    .map((role) => {
      const best = Math.max(bestPoints({ role, mode: 'swarm' }), bestPoints({ role, mode: 'survival' }));
      return best ? `${role === 'aa' ? 'autocannon' : 'counter-drone kit'} ${fmt(best)}` : '';
    })
    .filter(Boolean);
  const broken = FRONT_IDS.map((f) => {
    const best = budgets
      .flatMap((b) => [`${b}-red`, `${b}-hidden-red`])
      .map((b) => bestAttack(f, b))
      .filter(Boolean);
    return best.length ? `${SCENARIOS[f].name} in ${plural(Math.min(...best), 'raid')}` : '';
  }).filter(Boolean);
  return `<div class="car-kicker">BESTS</div>
    <h3 class="car-h">CAMPAIGN · ${total} of ${MISSIONS.length * 3} stars</h3>
    <ul class="car-stars">${missions}</ul>
    <h3 class="car-h">DEFENCE · best shield</h3>
    <div class="car-grid-wrap"><table class="car-grid"><thead><tr><td></td>${budgets.map((b) => `<th scope="col">${esc(BUDGETS[b].name.toUpperCase())}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
    ${broken.length ? `<p class="car-note">Shields broken: ${esc(broken.join(' · '))}</p>` : ''}
    ${gun.length ? `<p class="car-note">Gun range best: ${gun.join(' · ')}</p>` : ''}`;
}

// ---------- chart ----------
/** Missions and free play, the only battles with a grade today, oldest first. */
const chartRuns = (): Run[] =>
  runs()
    .filter((r) => r.kind === 'theatre')
    .slice(0, CHART_RUNS)
    .reverse();

function chartSvg(box: HTMLElement): string {
  const w = box.clientWidth || 760;
  chartW = w;
  return gradeChart(
    chartRuns(),
    { w, h: w < 520 ? 170 : 210 },
    (r) =>
      `${when(r.at).short} · ${r.labels.scenario} · shield ${isAttack(r) ? 'left ' : ''}${r.score ?? 0}%, grade ${r.defence ?? '—'}`,
  );
}

function chartHtml(): string {
  const n = chartRuns().length;
  return `<div class="car-kicker">GRADES OVER TIME</div>
    <h3 class="car-h">${n ? `Your last ${plural(n, 'game')}` : 'Finish a mission and its grade appears here'}</h3>
    <div class="car-chart-box" id="car-chart-box"></div>`;
}

// ---------- history ----------
function rowHtml(r: Run): string {
  const t = when(r.at),
    signedIn = !summary().guest;
  const part = partOf(r),
    drill = r.kind === 'drill';
  const kind = drill ? 'OLD DRILL' : PART[part];
  const grades = r.defence
    ? `${gradeTag(part === 'attack' ? 'A' : 'D', r.defence)}${gradeTag('S', r.strike)}`
    : `<span class="car-pct">${r.score ?? '—'}<small>%</small></span><span class="car-pct-l">stopped</span>`;
  const tags = [r.pb.defence && 'NEW BEST', !r.pb.defence && r.pb.strike && 'BEST STRIKE'].filter(Boolean)[0];
  return `<li class="car-run ${part}">
    <div class="car-when" title="${esc(t.full)}">${esc(t.short)}</div>
    <div class="car-what"><span class="car-kind">${kind}</span><b>${esc(r.labels.scenario)}</b><small>${esc([part === 'campaign' || part === 'free' || part === 'attack' ? '' : r.labels.asset, r.labels.posture.toLowerCase()].filter(Boolean).join(' · '))}</small></div>
    <div class="car-grades">${grades}</div>
    <div class="car-nums">${esc(numbers(r).join(' · '))}</div>
    <div class="car-xp"><b>+${fmt(r.xp)} XP</b>${tags ? `<em>${tags}</em>` : ''}${signedIn && !r.synced ? '<i title="Waiting to upload" aria-label="Waiting to upload">⟳</i>' : ''}</div>
    ${linkFor(r) ? `<button type="button" class="btn car-again" data-again="${esc(r.id)}" aria-label="Play again: ${esc(r.labels.scenario)}">▶ PLAY AGAIN</button>` : ''}
  </li>`;
}

function historyHtml(): string {
  const all = runs(),
    list = filterRuns(all, filter),
    on = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  const opt = (v: string, t: string, cur: string) =>
    `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`;
  const sel = (f: keyof RunFilter, lbl: string, items: string) =>
    `<label class="car-f"><span>${lbl}</span><select class="sel" data-f="${f}">${items}</select></label>`;
  const parts = (Object.keys(PART) as Part[]).filter((p) => p !== 'old' || all.some((r) => partOf(r) === 'old'));
  const filters = `<div class="car-filters">
    ${sel('part', 'BATTLES', opt('all', 'All battles', filter.part) + parts.map((p) => opt(p, PART[p], filter.part)).join(''))}
    ${sel('period', 'WHEN', opt('all', 'All time', filter.period) + opt('day', 'Today', filter.period) + opt('week', 'Last 7 days', filter.period) + opt('month', 'Last 30 days', filter.period))}
    <span class="car-count" aria-live="polite">${plural(list.length, 'battle')}${on ? ` of ${fmt(all.length)}` : ''}</span>
    ${on ? '<button type="button" class="btn" data-cmd="reset">RESET</button>' : ''}</div>`;
  let body: string;
  if (!all.length)
    body = `<div class="car-empty"><p><b>No battles yet.</b> Every game you finish lands here, with XP towards your next rank.</p>
      <button type="button" class="btn" data-cmd="first">▶ START THE CAMPAIGN</button></div>`;
  else if (!list.length)
    body =
      '<div class="car-empty"><p>No battles match these filters.</p><button type="button" class="btn" data-cmd="reset">RESET FILTERS</button></div>';
  else
    body =
      `<ol class="car-list">${list.slice(0, shown).map(rowHtml).join('')}</ol>` +
      (list.length > shown
        ? `<button type="button" class="btn car-more" data-cmd="more">SHOW ${Math.min(PAGE, list.length - shown)} MORE</button>`
        : '');
  return `<div class="car-kicker">BATTLE HISTORY</div>${filters}${body}`;
}

// ---------- rendering ----------
const visible = () => sheetOpen() === 'career';

function renderChart(): void {
  const host = $('car-chart');
  if (!host) return;
  host.innerHTML = chartHtml();
  const box = $('car-chart-box');
  if (box) box.innerHTML = chartSvg(box);
}

export function renderCareer(force = false): void {
  if (!force && !visible()) {
    dirty = true;
    return;
  }
  dirty = false;
  const typing = editing ? ($('car-name') as HTMLInputElement | null)?.value : undefined; // survive a sync mid-rename
  const s = summary(),
    c = cloudState();
  const where = $('car-where');
  if (where)
    where.textContent = s.guest
      ? 'Guest · saved on this device'
      : `Signed in · ${c.online ? 'synced' : 'offline, uploads later'}`;
  const k = $('car-ranks');
  if (k) k.innerHTML = ranksHtml();
  const p = $('car-profile'),
    b = $('car-bests'),
    h = $('car-history');
  if (p) p.innerHTML = profileHtml();
  if (b) b.innerHTML = bestsHtml();
  renderChart();
  if (h) h.innerHTML = historyHtml();
  const input = editing ? ($('car-name') as HTMLInputElement | null) : null;
  if (input) {
    if (typing !== undefined) input.value = typing;
    input.focus();
  }
}

function onClick(e: Event): void {
  const t = e.target as Element;
  const again = t.closest<HTMLElement>('[data-again]');
  if (again) {
    const r = runs().find((x) => x.id === again.dataset.again);
    const q = r && linkFor(r);
    if (q) open(q);
    return;
  }
  const cell = t.closest<HTMLElement>('[data-setup]');
  if (cell) {
    const [front, budget] = cell.dataset.setup!.split('|');
    return open({ front, budget });
  }
  const b = t.closest<HTMLElement>('[data-cmd]');
  switch (b?.dataset.cmd) {
    case 'rename':
      editing = true;
      return renderCareer(true);
    case 'rename-cancel':
      editing = false;
      return renderCareer(true);
    case 'signin':
      return openSignIn();
    case 'signout':
      return void askSignOut();
    case 'sync':
      return void syncNow();
    case 'delete':
      return void askDelete();
    case 'clear':
      return void askClear();
    case 'reset':
      filter = { ...NO_FILTER };
      shown = PAGE;
      return renderCareer(true);
    case 'more':
      shown += PAGE;
      return renderCareer(true);
    case 'first':
      return open({ front: 'm1' });
  }
}

export function initCareerPage(): void {
  const tab = $('tab-career');
  if (!tab) return;
  tab.addEventListener('click', onClick);
  tab.addEventListener('change', (e) => {
    const s = e.target as HTMLSelectElement;
    const f = s.dataset?.f as keyof RunFilter | undefined;
    if (!f) return;
    filter = { ...filter, [f]: s.value };
    shown = PAGE;
    renderCareer(true);
    tab.querySelector<HTMLElement>(`[data-f="${f}"]`)?.focus();
  });
  tab.addEventListener('submit', (e) => {
    const form = e.target as HTMLFormElement;
    if (form.dataset.form !== 'rename') return;
    e.preventDefault();
    const v = (form.querySelector('input') as HTMLInputElement).value;
    editing = false;
    void rename(v).then(() => renderCareer(true));
  });
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && editing) {
      editing = false;
      renderCareer(true);
    }
  });
  addEventListener('sheet:open', (e) => {
    if ((e as CustomEvent<string>).detail === 'career' && dirty) renderCareer(true);
  });
  onCareer(() => renderCareer());
  onCloud(() => renderCareer());
  if ('ResizeObserver' in window)
    new ResizeObserver(() => {
      const box = $('car-chart-box');
      if (box && visible() && Math.abs(box.clientWidth - chartW) > 8) box.innerHTML = chartSvg(box);
    }).observe(tab);
  renderCareer();
}
