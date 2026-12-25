// The Career tab: profile and rank, best grades per setup, grades over time and the battle history.
import { switchTab } from '../legacy/app';
import { applySettings, persistSettings, type SimSettings } from '../core/settings';
import { setupKey, type Grade } from '../core/records';
import { NO_FILTER, RANKS, bests, filterRuns, onCareer, runs, summary, type Run, type RunFilter } from '../core/career';
import { cloudState, onCloud, syncNow } from '../core/cloud';
import { enterBattle } from './battle';
import { GRADE_C, emblem, gradeChart, type Series } from './chart';
import { askClear, askDelete, askSignOut, openSignIn, rename } from './account';
import { esc } from './html';

const PAGE = 20;
const CHART_RUNS = 40;
const ASSET_SHORT: Record<string, string> = { city: 'CITY', base: 'AIRBASE' };
const POSTURE_SHORT: Record<string, string> = { full: 'FULL MAGS', thin: 'THIN MAGS' };

const $ = (id: string) => document.getElementById(id);
const fmt = (n: number) => n.toLocaleString('en-IN');
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

let filter: RunFilter = { ...NO_FILTER };
let shown = PAGE;
let series: Series = 'defence';
let editing = false;
let dirty = true;
let chartW = 0;

// ---------- labels from the sim's own setup lists ----------
function options(id: string): { v: string; t: string }[] {
  const sel = $(id);
  return sel instanceof HTMLSelectElement
    ? [...sel.options].map((o) => ({ v: o.value, t: (o.textContent ?? '').split(':')[0].trim() }))
    : [];
}
const label = (id: string, v: string, fallback: string) => options(id).find((o) => o.v === v)?.t || fallback || v;
const patternName = (r: Pick<Run, 'scenario' | 'labels'>) => label('sim-size', r.scenario, r.labels.scenario);
const assetName = (r: Pick<Run, 'asset' | 'labels'>) => ASSET_SHORT[r.asset] ?? r.labels.asset.toUpperCase();
const postureName = (r: Pick<Run, 'posture' | 'labels'>) => label('sim-posture', r.posture, r.labels.posture);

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
  if (r.kind === 'gunner') {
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

// ---------- playing a setup again ----------
function play(kind: 'full' | 'drill', tier: number, settings: SimSettings): void {
  const s = { ...settings };
  delete s['sim-speed']; // speed is a preference, not part of the setup
  applySettings(s);
  persistSettings();
  enterBattle(kind, tier, { push: true, ready: true }); // the ready card shows what was loaded
}

export function playAgain(r: Run): void {
  if (r.kind === 'gunner') {
    const q = new URLSearchParams({ mode: r.scenario, site: r.asset, role: r.posture });
    for (const k of ['time', 'weather', 'day'] as const) {
      const v = r.settings[`gun-${k}`];
      if (v) q.set(k, v);
    }
    return location.assign(`./gunner.html?${q}`);
  }
  // what the sim reported fighting wins over the settings snapshot, should the two ever disagree
  const base: SimSettings = { 'sim-asset': r.asset, 'sim-size': r.scenario, 'sim-posture': r.posture };
  play(r.kind, r.tier ?? 1, { ...r.settings, ...base });
}

// ---------- profile ----------
function profileHtml(): string {
  const s = summary(),
    c = cloudState(),
    r = s.rank;
  const toNext =
    r.next === null ? 'Top rank reached' : `${fmt(s.xp - r.min)} / ${fmt(r.next - r.min)} XP to ${r.nextName}`;
  const aGrades = Object.values(bests()).filter((b) => b.defence === 'A').length;
  const name = editing
    ? `<form class="car-rename" data-form="rename"><label class="sr-only" for="car-name">Display name</label>
        <input id="car-name" class="sel" maxlength="24" value="${esc(s.name)}" autocomplete="nickname" spellcheck="false">
        <button class="btn" type="submit">SAVE</button><button class="btn" type="button" data-cmd="rename-cancel">CANCEL</button></form>`
    : `<div class="car-name"><b>${esc(s.name)}</b><button class="car-link" type="button" data-cmd="rename" aria-label="Change your display name">✎ RENAME</button></div>`;
  const ladder = RANKS.map(
    (k, i) =>
      `<li class="${i < r.i ? 'past' : i === r.i ? 'on' : ''}" title="${esc(k.name)} · ${fmt(k.xp)} XP">${emblem(i, 22)}</li>`,
  ).join('');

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
    <ol class="car-ladder" aria-label="Ranks">${ladder}</ol>
    <dl class="car-stats">
      <div><dt>BATTLES</dt><dd>${fmt(s.battles)}</dd></div>
      <div><dt>SALVOS</dt><dd>${fmt(s.salvos)}</dd></div>
      <div><dt>DRILLS</dt><dd>${fmt(s.drills)}</dd></div>
      <div><dt>GUNNER</dt><dd>${fmt(s.gunner)}</dd></div>
      <div><dt>A DEFENCES</dt><dd>${fmt(aGrades)}</dd></div>
    </dl>
    <div class="car-acct">${acct}</div>
    ${danger ? `<div class="car-dz">${danger}</div>` : ''}
    <p class="car-note">XP grows with grades and with the challenge: harder patterns, the airbase, thin magazines and a smaller shield than the preset all earn more.</p>`;
}

// ---------- best grades ----------
function bestsHtml(): string {
  const pats = options('sim-size'),
    assets = options('sim-asset'),
    posts = options('sim-posture');
  if (!pats.length || !assets.length || !posts.length) return '';
  const b = bests();
  let fought = 0,
    aces = 0;
  const cols = assets.flatMap((a) => posts.map((p) => ({ a, p })));
  const rows = pats
    .map((z) => {
      const cells = cols
        .map(({ a, p }) => {
          const k = setupKey({ asset: a.v, size: z.v, posture: p.v }),
            x = b[k];
          const where = `${ASSET_SHORT[a.v] ?? a.t}, ${p.t.toLowerCase()}, ${z.t}`;
          if (!x)
            return `<td><button type="button" class="car-cell empty" data-setup="${esc(k)}" aria-label="${esc(where)}: not fought yet. Fight this setup.">+</button></td>`;
          fought++;
          if (x.defence === 'A') aces++;
          const tip = `${where}: best defence ${x.defence}${x.strike ? `, strike ${x.strike}` : ''} over ${plural(x.runs, 'salvo')}. Fight it again.`;
          return `<td><button type="button" class="car-cell" data-setup="${esc(k)}" style="--g:${GRADE_C[x.defence]}" title="${esc(tip)}" aria-label="${esc(tip)}"><b>${x.defence}</b>${x.strike ? `<small style="color:${GRADE_C[x.strike]}">${x.strike}</small>` : ''}</button></td>`;
        })
        .join('');
      return `<tr><th scope="row">${esc(z.t)}</th>${cells}</tr>`;
    })
    .join('');
  const head1 = assets
    .map((a) => `<th colspan="${posts.length}" scope="colgroup">${esc(ASSET_SHORT[a.v] ?? a.t)}</th>`)
    .join('');
  const head2 = cols.map(({ p }) => `<th scope="col">${esc(POSTURE_SHORT[p.v] ?? p.t)}</th>`).join('');
  return `<div class="car-kicker">BEST GRADES</div>
    <h3 class="car-h">${fought} of ${cols.length * pats.length} setups fought${aces ? ` · ${aces} with an A` : ''}</h3>
    <div class="car-grid-wrap"><table class="car-grid"><thead><tr><td></td>${head1}</tr><tr><td></td>${head2}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="car-note">Big letter: best defence. Small letter: best strike. Tap a setup to fight it.</p>`;
}

// ---------- chart ----------
function chartRuns(): Run[] {
  return filterRuns(runs(), { ...filter, kind: 'full' })
    .slice(0, CHART_RUNS)
    .reverse();
}

function chartSvg(box: HTMLElement): string {
  const w = box.clientWidth || 760;
  chartW = w;
  const tipFor = (r: Run) =>
    `${when(r.at).short} · ${patternName(r)} · ${assetName(r)} · defence ${r.defence ?? '—'}${r.strike ? `, strike ${r.strike}` : ''}`;
  return gradeChart(chartRuns(), { w, h: w < 520 ? 170 : 210, series }, tipFor);
}

function chartHtml(): string {
  const n = chartRuns().length;
  const btn = (s: Series, t: string) =>
    `<button type="button" class="btn" data-series="${s}" aria-pressed="${series === s}">${t}</button>`;
  return `<div class="car-chart-head"><div><div class="car-kicker">GRADES OVER TIME</div>
      <h3 class="car-h">${n ? `Your last ${plural(n, 'salvo')}${filter.scenario !== 'all' || filter.asset !== 'all' || filter.period !== 'all' ? ' matching the filters' : ''}` : 'No salvos to plot yet'}</h3></div>
      <div class="car-seg" role="group" aria-label="Grade shown">${btn('defence', 'DEFENCE')}${btn('strike', 'STRIKE')}</div></div>
    <div class="car-chart-box" id="car-chart-box"></div>
    <p class="car-note">${n ? 'Each dot is one salvo, oldest on the left. Higher is better; the coloured bands are the grades.' : 'Fight a full salvo and your grades appear here.'}</p>`;
}

// ---------- history ----------
function rowHtml(r: Run): string {
  const t = when(r.at),
    signedIn = !summary().guest;
  const kind = r.kind === 'full' ? 'SALVO' : r.kind === 'gunner' ? 'GUNNER' : `DRILL T${r.tier ?? 1}`;
  const grades =
    r.kind === 'full'
      ? `${gradeTag('D', r.defence)}${gradeTag('S', r.strike)}`
      : `<span class="car-pct">${r.score ?? '—'}<small>%</small></span><span class="car-pct-l">stopped</span>`;
  const tags = [r.pb.defence && 'NEW BEST', !r.pb.defence && r.pb.strike && 'BEST STRIKE'].filter(Boolean)[0];
  return `<li class="car-run${r.kind === 'drill' ? ' drill' : ''}">
    <div class="car-when" title="${esc(t.full)}">${esc(t.short)}</div>
    <div class="car-what"><span class="car-kind">${kind}</span><b>${esc(patternName(r))}</b><small>${esc(assetName(r))} · ${esc(postureName(r).toLowerCase())}</small></div>
    <div class="car-grades">${grades}</div>
    <div class="car-nums">${esc(numbers(r).join(' · '))}</div>
    <div class="car-xp"><b>+${fmt(r.xp)} XP</b>${tags ? `<em>${tags}</em>` : ''}${signedIn && !r.synced ? '<i title="Waiting to upload" aria-label="Waiting to upload">⟳</i>' : ''}</div>
    <button type="button" class="btn car-again" data-again="${esc(r.id)}" aria-label="Play again: ${esc(kind.toLowerCase())}, ${esc(patternName(r))}, ${esc(assetName(r).toLowerCase())}">▶ PLAY AGAIN</button>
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
  const filters = `<div class="car-filters">
    ${sel('kind', 'BATTLES', opt('all', 'All battles', filter.kind) + opt('full', 'Salvos', filter.kind) + opt('drill', 'Drills', filter.kind) + opt('gunner', 'Gunner', filter.kind))}
    ${sel(
      'scenario',
      'PATTERN',
      opt('all', 'All patterns', filter.scenario) +
        options('sim-size')
          .map((o) => opt(o.v, o.t, filter.scenario))
          .join(''),
    )}
    ${sel(
      'asset',
      'DEFENDING',
      opt('all', 'Anywhere', filter.asset) +
        options('sim-asset')
          .map((o) => opt(o.v, ASSET_SHORT[o.v] ?? o.t, filter.asset))
          .join(''),
    )}
    ${sel('period', 'WHEN', opt('all', 'All time', filter.period) + opt('day', 'Today', filter.period) + opt('week', 'Last 7 days', filter.period) + opt('month', 'Last 30 days', filter.period))}
    <span class="car-count" aria-live="polite">${plural(list.length, 'battle')}${on ? ` of ${fmt(all.length)}` : ''}</span>
    ${on ? '<button type="button" class="btn" data-cmd="reset">RESET</button>' : ''}</div>`;
  let body: string;
  if (!all.length)
    body = `<div class="car-empty"><p><b>No battles yet.</b> Launch a salvo or a drill and every result lands here, with XP towards your next rank.</p>
      <button type="button" class="btn" data-cmd="go-sim">▶ GO TO SALVO SIM</button></div>`;
  else if (!list.length)
    body =
      '<div class="car-empty"><p>No battles match these filters.</p><button type="button" class="btn" data-cmd="reset">RESET FILTERS</button></div>';
  else
    body =
      `<ol class="car-list">${list.slice(0, shown).map(rowHtml).join('')}</ol>` +
      (list.length > shown
        ? `<button type="button" class="btn car-more" data-cmd="more">SHOW ${Math.min(PAGE, list.length - shown)} MORE</button>`
        : '');
  return `<div class="car-kicker">BATTLE HISTORY</div><h3 class="car-h">Every battle, newest first</h3>${filters}${body}`;
}

// ---------- rendering ----------
const visible = () => !$('tab-career')?.classList.contains('hidden');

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
      ? `Playing as a guest · saved on this device`
      : `Signed in · ${c.online ? 'synced to your account' : 'offline, uploads later'}`;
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
    if (r) playAgain(r);
    return;
  }
  const cell = t.closest<HTMLElement>('[data-setup]');
  if (cell) {
    const [asset, size, posture] = (cell.dataset.setup ?? '').split('|');
    return play('full', 1, { 'sim-asset': asset, 'sim-size': size, 'sim-posture': posture });
  }
  const ser = t.closest<HTMLElement>('[data-series]');
  if (ser) {
    series = ser.dataset.series === 'strike' ? 'strike' : 'defence';
    return renderChart();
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
    case 'go-sim':
      return switchTab('sim');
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
  addEventListener('tab:change', (e) => {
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
