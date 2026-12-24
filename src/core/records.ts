// Keeps a run history and personal bests per setup, fed by the sim's 'sim:complete' event.
import { load, save } from './storage';

const KEY = 'records';
const VERSION = 1;
const MAX_RUNS = 50;

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F';
const ORDER: Grade[] = ['A', 'B', 'C', 'D', 'F'];

export interface SimCompleteDetail {
  mode: 'full' | 'drill';
  tier?: number;
  asset: string;
  size: string;
  posture: string;
  defence: Grade;
  strike: Grade | null;
  metrics: { leak?: number | null; tgt?: number | null; def?: number | null };
}

export interface RunRecord {
  at: string;
  asset: string;
  size: string;
  posture: string;
  defence: Grade;
  strike: Grade | null;
  leak: number | null;
}

export interface Best {
  defence: Grade;
  strike: Grade | null;
  runs: number;
}

export interface Records {
  runs: RunRecord[];
  best: Record<string, Best>;
}

const empty = (): Records => ({ runs: [], best: {} });

export const setupKey = (d: Pick<SimCompleteDetail, 'asset' | 'size' | 'posture'>) =>
  `${d.asset}|${d.size}|${d.posture}`;

/** True when grade a is better than grade b (a missing b always loses). */
export function better(a: Grade | null, b: Grade | null): boolean {
  if (a === null) return false;
  if (b === null) return true;
  return ORDER.indexOf(a) < ORDER.indexOf(b);
}

/** Pure update: returns the new records and which bests this run improved. */
export function recordRun(rec: Records, d: SimCompleteDetail, now = new Date()) {
  const k = setupKey(d);
  const prev = rec.best[k];
  const run: RunRecord = {
    at: now.toISOString(),
    asset: d.asset,
    size: d.size,
    posture: d.posture,
    defence: d.defence,
    strike: d.strike,
    leak: d.metrics.leak ?? null,
  };
  const newDef = !prev || better(d.defence, prev.defence);
  const newStr = !prev || better(d.strike, prev.strike);
  const best: Best = {
    defence: newDef ? d.defence : prev.defence,
    strike: newStr ? d.strike : prev.strike,
    runs: (prev?.runs ?? 0) + 1,
  };
  return {
    records: { runs: [run, ...rec.runs].slice(0, MAX_RUNS), best: { ...rec.best, [k]: best } },
    improved: { defence: !!prev && newDef, strike: !!prev && newStr && d.strike !== null },
    best,
  };
}

export const loadRecords = () => load<Records>(KEY, VERSION, empty());

export function initRecords(): void {
  addEventListener('sim:complete', (e) => {
    const d = (e as CustomEvent<SimCompleteDetail>).detail;
    if (!d || d.mode !== 'full') return; // tier drills don't count towards records
    const { records, improved, best } = recordRun(loadRecords(), d);
    save(KEY, VERSION, records);
    const el = document.getElementById('sim-summary');
    if (!el) return;
    const line = document.createElement('div');
    line.className = 'mt-2 border-t border-slate-800 pt-2 text-[#FCEE09]';
    const tags = [improved.defence && 'NEW BEST DEFENCE', improved.strike && 'NEW BEST STRIKE'].filter(Boolean);
    line.textContent =
      `Personal best for this setup: defence ${best.defence}` +
      (best.strike ? ` · strike ${best.strike}` : '') +
      ` · ${best.runs} run${best.runs === 1 ? '' : 's'}` +
      (tags.length ? ` — ${tags.join(' · ')}!` : '');
    el.appendChild(line);
  });
}
