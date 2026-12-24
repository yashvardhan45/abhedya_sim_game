// Grades over time as a small SVG chart: one dot per salvo, placed inside A–F bands, plus the rank emblem.
// Plain SVG strings, sized in pixels by the caller, so text stays readable on a phone.
import { COL } from '../legacy/data';
import type { Grade } from '../core/records';
import type { Run } from '../core/career';

export type Series = 'defence' | 'strike';

export const GRADE_C: Record<Grade, string> = { A: COL.gr, B: COL.gr, C: COL.ye, D: COL.or, F: COL.cr };
const BANDS: Grade[] = ['F', 'D', 'C', 'B', 'A']; // bottom to top
// the sim's grade cut-offs: defence on the shield score (0–1), strike on targets destroyed (of 7)
const DEF_CUTS = [0, 0.65, 0.78, 0.88, 0.95, 1];
const STR_CUTS = [0, 3, 4, 5, 6, 8];

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Height on the band scale, 0 (bottom of F) to 5 (top of A); null when the run has no grade of that kind. */
export function bandPos(r: Run, s: Series): number | null {
  const g = s === 'defence' ? r.defence : r.strike;
  if (!g) return null;
  const i = BANDS.indexOf(g);
  const v = s === 'defence' ? r.stats.shield : r.stats.tgt;
  if (v === null) return i + 0.5; // saved before scores were kept: middle of its band
  const cuts = s === 'defence' ? DEF_CUTS : STR_CUTS;
  const lo = cuts[i],
    hi = cuts[i + 1];
  // targets are whole numbers: centre each one in its slice of the band
  const f = s === 'defence' ? (v - lo) / (hi - lo) : (v - lo + 0.5) / (hi - lo);
  return i + Math.min(0.94, Math.max(0.06, f));
}

/**
 * runs: salvos oldest first. label(run) is the tooltip for its dot.
 * Returns an <svg> sized w × h pixels, or '' when no run has a grade to plot.
 */
export function gradeChart(
  runs: Run[],
  o: { w: number; h: number; series: Series },
  label: (r: Run) => string,
): string {
  const pts = runs.map((r) => ({ r, p: bandPos(r, o.series) })).filter((x): x is { r: Run; p: number } => x.p !== null);
  if (!pts.length) return '';
  const w = Math.max(200, Math.round(o.w)),
    h = Math.max(120, Math.round(o.h));
  const pad = { l: 26, r: 12, t: 8, b: 22 },
    pw = w - pad.l - pad.r,
    ph = h - pad.t - pad.b,
    bh = ph / 5;
  const x = (i: number) => pad.l + (pts.length === 1 ? pw / 2 : (i * pw) / (pts.length - 1));
  const y = (p: number) => pad.t + ph - p * bh;
  const font = `font-family="Share Tech Mono, ui-monospace, monospace" font-size="11"`;

  const bands = BANDS.map((g, i) => {
    const top = pad.t + (4 - i) * bh;
    return (
      `<rect x="${pad.l}" y="${top.toFixed(1)}" width="${pw}" height="${bh.toFixed(1)}" fill="${GRADE_C[g]}" fill-opacity="${i % 2 ? 0.07 : 0.035}"/>` +
      `<text x="${pad.l - 9}" y="${(top + bh / 2 + 4).toFixed(1)}" text-anchor="middle" fill="${GRADE_C[g]}" ${font} font-weight="bold">${g}</text>`
    );
  }).join('');
  const line =
    pts.length > 1
      ? `<polyline points="${pts.map((q, i) => `${x(i).toFixed(1)},${y(q.p).toFixed(1)}`).join(' ')}" fill="none" stroke="#00F0FF" stroke-opacity=".55" stroke-width="1.5" stroke-linejoin="round"/>`
      : '';
  const dots = pts
    .map((q, i) => {
      const g = (o.series === 'defence' ? q.r.defence : q.r.strike)!;
      return `<circle cx="${x(i).toFixed(1)}" cy="${y(q.p).toFixed(1)}" r="${pts.length > 60 ? 3 : 4.5}" fill="${GRADE_C[g]}" stroke="#020617" stroke-width="1.5"><title>${esc(label(q.r))}</title></circle>`;
    })
    .join('');
  const day = (r: Run) => new Date(r.at).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const axis =
    `<text x="${pad.l}" y="${h - 6}" fill="#64748b" ${font}>${esc(day(pts[0].r))}</text>` +
    (pts.length > 1
      ? `<text x="${w - pad.r}" y="${h - 6}" text-anchor="end" fill="#64748b" ${font}>${esc(day(pts[pts.length - 1].r))}</text>`
      : '');
  const last = pts[pts.length - 1].r,
    lastG = o.series === 'defence' ? last.defence : last.strike;
  const aria = `${o.series === 'defence' ? 'Defence' : 'Strike'} grade over your last ${pts.length} salvo${pts.length === 1 ? '' : 's'}; latest ${lastG}.`;
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(aria)}">${bands}${line}${dots}${axis}</svg>`;
}

/** Rank badge: a hexagon holding chevrons (ranks 1–3), stars (4–6) or the chakra (top rank). */
export function emblem(i: number, size = 28): string {
  const c = i >= 7 ? COL.ye : i >= 4 ? COL.cy : COL.gr;
  const hex = `<path d="M16 1.8 L28.4 9 L28.4 23 L16 30.2 L3.6 23 L3.6 9 Z" fill="#020617" stroke="${c}" stroke-width="1.6"/>`;
  const chev = (yy: number) =>
    `<path d="M10 ${yy + 3.5} L16 ${yy} L22 ${yy + 3.5}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  const star = (cx: number, cy: number) =>
    `<path d="M${cx} ${cy - 3.4} L${cx + 1} ${cy - 1} L${cx + 3.4} ${cy - 1} L${cx + 1.5} ${cy + 0.6} L${cx + 2.2} ${cy + 3.2} L${cx} ${cy + 1.7} L${cx - 2.2} ${cy + 3.2} L${cx - 1.5} ${cy + 0.6} L${cx - 3.4} ${cy - 1} L${cx - 1} ${cy - 1} Z" fill="${c}"/>`;
  let inner = '';
  if (i <= 0) inner = `<circle cx="16" cy="16" r="2.8" fill="${c}"/>`;
  else if (i <= 3) inner = Array.from({ length: i }, (_, k) => chev(16 - (i * 4.5) / 2 + k * 4.5)).join('');
  else if (i <= 6) {
    const n = i - 3;
    inner = Array.from({ length: n }, (_, k) => star(16 + (k - (n - 1) / 2) * 7.5, 13)).join('') + chev(19.5);
  } else {
    const spokes = Array.from({ length: 8 }, (_, k) => {
      const a = (k * Math.PI) / 4;
      return `<line x1="${(16 + Math.cos(a) * 3).toFixed(2)}" y1="${(16 + Math.sin(a) * 3).toFixed(2)}" x2="${(16 + Math.cos(a) * 7.5).toFixed(2)}" y2="${(16 + Math.sin(a) * 7.5).toFixed(2)}" stroke="${c}" stroke-width="1.4"/>`;
    }).join('');
    inner = `<circle cx="16" cy="16" r="8.5" fill="none" stroke="${c}" stroke-width="1.6"/>${spokes}<circle cx="16" cy="16" r="2" fill="${c}"/>`;
  }
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">${hex}${inner}</svg>`;
}
