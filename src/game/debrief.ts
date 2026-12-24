// The after-action screen shown over the battlefield when a run ends.
import { COL } from '../legacy/data';
import type { Grade, RecordSaved, SimCompleteDetail } from '../core/records';
import { PB_XP } from '../core/career';

const GC: Record<Grade, string> = { A: COL.gr, B: COL.gr, C: COL.ye, D: COL.or, F: COL.cr };

const VERDICT: Record<Grade, [string, string]> = {
  A: ['SHIELD HELD', 'Textbook defence: almost nothing got through.'],
  B: ['SHIELD HELD', 'A few leakers, but the defended area stands.'],
  C: ['SHIELD BENT', 'Real damage taken. Tighten the layers.'],
  D: ['SHIELD BREACHED', 'Heavy leaks. Rethink magazines and rules.'],
  F: ['SHIELD BROKEN', 'The salvo overwhelmed the defence.'],
};

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)}%`);

/** One concrete thing to try next, picked from what went wrong (mechanics as the sim models them). */
export function tip(d: SimCompleteDetail): string {
  const m = d.metrics,
    i = d.info;
  if (d.mode === 'drill')
    return 'A drill fires one tier only, and anything it misses passes inward. Launch the full salvo to see the layers cover each other.';
  if (!i) return '';
  if (i.empty.length)
    return `${i.empty[0]} ran dry. Raise the matching shield slider, or set that tier to TIGHT so fewer rounds go into decoys.`;
  if (i.decoys >= 4)
    return `${i.decoys} interceptors went into decoys. TIGHT rules skip likely decoys, at the cost of about 1 real track in 8.`;
  if ((m.bm ?? 1) < 0.7)
    return 'Ballistic missiles got through. Raise BMD, or fire 2 shots per missile for a better kill chance.';
  if ((m.dr ?? 1) < 0.75)
    return 'The drone swarm leaked. Boost counter-drone, and fire EW SURGE as the swarm closes in.';
  if ((m.cm ?? 1) < 0.8)
    return 'Cruise missiles slipped through. Scramble CAP early: fighters thin them out before the SAMs must.';
  if (i.degraded.length)
    return `${i.degraded.join(', ')} took hits. RADARS DARK makes anti-radiation missiles lose their target.`;
  if (d.strike === 'D' || d.strike === 'F')
    return 'Weak counter-strike. STRIKE NOW catches launchers before they move, though its fixes are rougher.';
  return 'Clean work. Try a harder attack pattern or thinner magazines.';
}

/** XP earned, how it was worked out, and progress to the next rank. */
function xpHtml(pb: RecordSaved, popout: boolean): string {
  const { xp, rank } = pb,
    x = Math.round(xp.challenge * 100) / 100;
  const how =
    pb.run.kind === 'drill'
      ? 'drill: one tier, so a small reward'
      : (x === 1 ? `${xp.base} for the grades` : `${xp.base} for the grades × ${x} challenge`) +
        (pb.improved.defence ? ` + ${PB_XP.defence} new best` : '') +
        (pb.improved.strike ? ` + ${PB_XP.strike} best strike` : '');
  const to =
    rank.next === null ? 'Top rank' : `${xp.after - rank.min} / ${rank.next - rank.min} XP to ${rank.nextName}`;
  return `<div class="bt-xp">
    <div class="bt-xp-top"><b class="bt-xp-gain">+${xp.gain} XP</b><span class="bt-xp-how">${esc(how)}</span></div>
    <div class="bt-xp-rank"><b>${esc(rank.name)}</b>${pb.rankUp ? '<em>RANK UP</em>' : ''}<span class="bt-xp-bar"><i style="width:${(rank.progress * 100).toFixed(1)}%"></i></span><small>${esc(to)}</small></div>
    <div class="bt-xp-foot"><span class="bt-saved">${pb.account ? '✓ saved · uploads to your account' : '✓ saved on this device'}</span>${popout ? '' : '<button type="button" class="bt-link" data-cmd="career">CAREER &amp; HISTORY ▸</button>'}</div>
  </div>`;
}

export function renderDebrief(d: SimCompleteDetail, pb: RecordSaved | null, popout: boolean): string {
  const i = d.info,
    m = d.metrics,
    full = d.mode === 'full';
  const title = full ? 'AFTER-ACTION REPORT' : `TIER ${d.tier} DRILL`;
  const sub = i ? [i.asset, i.pattern, i.posture].filter(Boolean).join(' · ') : '';
  const [verdict, line] = full ? VERDICT[d.defence] : ['DRILL COMPLETE', ''];
  const grade = (label: string, g: Grade, best: boolean) =>
    `<div class="bt-grade" style="--g:${GC[g]}"><span>${label}</span><b>${g}</b>${best ? '<em>NEW BEST</em>' : ''}</div>`;
  const tile = (label: string, value: string, color = '#fff', note = '') =>
    `<div class="bt-tile"><span>${label}</span><b style="color:${color}">${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;

  const tiles: string[] = [];
  if (full) {
    tiles.push(tile('BALLISTIC STOPPED', pct(m.bm), '#fff', i ? `${i.bm[0]} of ${i.bm[1]}` : ''));
    tiles.push(tile('CRUISE · ARM · BOMBS', pct(m.cm)));
    tiles.push(tile('DRONES STOPPED', pct(m.dr), '#fff', i?.drEw ? `${i.drEw} jammed` : ''));
    tiles.push(tile('LEAKERS', String(m.leak ?? '—'), m.leak ? COL.cr : COL.gr));
    tiles.push(tile('TARGETS HIT', `${m.tgt ?? 0}/7`, COL.gr, i?.early ? 'launched on warning' : ''));
    if (i) tiles.push(tile('INTERCEPTORS FIRED', String(i.shots), '#fff', i.decoys ? `${i.decoys} on decoys` : ''));
    if (i)
      tiles.push(
        i.base
          ? tile(
              'JETS LOST',
              `${i.dmg.jets}/${i.jets}`,
              i.dmg.jets ? COL.cr : COL.gr,
              `runway ${i.dmg.craters >= 3 ? 'closed' : 'open'}`,
            )
          : tile(
              'CITY IMPACTS',
              String(i.dmg.hits),
              i.dmg.hits ? COL.cr : COL.gr,
              `${i.dmg.crit} critical site${i.dmg.crit === 1 ? '' : 's'}`,
            ),
      );
    if (i) tiles.push(tile('STRIKE WEAPONS', `${i.strike.eff}/${i.strike.n}`, '#fff', 'effective / released'));
  } else if (i) {
    tiles.push(tile('STOPPED', String(i.down), COL.gr));
    tiles.push(tile('PASSED INWARD', String(i.passed), i.passed ? COL.or : COL.gr));
    tiles.push(tile('INTERCEPTORS FIRED', String(i.shots), '#fff', i.decoys ? `${i.decoys} on decoys` : ''));
    tiles.push(tile('MAGAZINES', i.empty.length ? 'RAN DRY' : 'OK', i.empty.length ? COL.cr : COL.gr));
  }

  const notes: string[] = [];
  if (i?.empty.length) notes.push(`<span style="color:${COL.cr}">Ran dry: ${esc(i.empty.join(', '))}.</span>`);
  if (i?.degraded.length) notes.push(`<span style="color:${COL.or}">Hit: ${esc(i.degraded.join(', '))}.</span>`);
  if (full && i)
    notes.push(
      `Strike: ${i.sites.map((s) => `<span title="${esc(s.state)}" style="color:${s.state === 'destroyed' || s.state === 'sealed' ? COL.gr : s.state === 'intact' ? COL.cr : COL.ye}">${esc(s.label)}${s.state === 'destroyed' || s.state === 'sealed' ? ' ✔' : ''}</span>`).join(' · ')}`,
    );

  const best =
    full && pb?.best
      ? `<div class="bt-pb">Best for this setup: defence <b style="color:${GC[pb.best.defence]}">${pb.best.defence}</b>${pb.best.strike ? ` · strike <b style="color:${GC[pb.best.strike]}">${pb.best.strike}</b>` : ''} · ${pb.best.runs} run${pb.best.runs === 1 ? '' : 's'}</div>`
      : '';
  const xp = pb ? xpHtml(pb, popout) : '';
  const t = tip(d);

  return `<div class="bt-card bt-debrief cyber-panel">
    <div class="bt-card-head">
      <div><div class="bt-kicker">${esc(title)}</div><h2 id="bt-debrief-h" class="bt-h">${esc(verdict)}</h2>${line ? `<p class="bt-sub">${esc(line)}</p>` : ''}${sub ? `<p class="bt-scn2">${esc(sub)}</p>` : ''}</div>
      <button class="bt-btn" data-cmd="view" aria-label="Close and view the battlefield" title="View the battlefield">✕</button>
    </div>
    ${full ? `<div class="bt-grades">${grade('DEFENCE', d.defence, !!pb?.improved.defence)}${d.strike ? grade('STRIKE', d.strike, !!pb?.improved.strike) : ''}</div>` : ''}
    <div class="bt-tiles">${tiles.join('')}</div>
    ${notes.length ? `<p class="bt-notes">${notes.join(' ')}</p>` : ''}
    ${t ? `<p class="bt-tip"><b>NEXT TIME</b> ${esc(t)}</p>` : ''}
    ${best}
    ${xp}
    <div class="bt-row">
      <button class="bt-big primary" data-cmd="retry">↻ RETRY <small>same setup, new random draw</small></button>
      <button class="bt-big" data-cmd="setup">⚙ CHANGE SETUP</button>
      ${popout ? '' : '<button class="bt-big" data-cmd="report">▤ FULL REPORT <small>impact plots, model vs real data</small></button>'}
      <button class="bt-big" data-cmd="brief">${popout ? '✕ CLOSE WINDOW' : '◀ BRIEFING ROOM'}</button>
    </div>
  </div>`;
}
