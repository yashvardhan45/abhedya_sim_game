import { describe, expect, it } from 'vitest';
import { better, recordRun, type Records, type SimCompleteDetail } from '../src/core/records';
import { load, save } from '../src/core/storage';

const run = (defence: SimCompleteDetail['defence'], strike: SimCompleteDetail['strike']): SimCompleteDetail => ({
  mode: 'full', asset: 'city', size: 'ru', posture: 'full', defence, strike, metrics: { leak: 3 },
});

describe('records', () => {
  it('ranks grades', () => {
    expect(better('A', 'B')).toBe(true);
    expect(better('F', 'D')).toBe(false);
    expect(better('C', null)).toBe(true);
    expect(better(null, 'C')).toBe(false);
  });

  it('first run sets the best without calling it an improvement', () => {
    const r = recordRun({ runs: [], best: {} }, run('C', 'B'));
    expect(r.best).toEqual({ defence: 'C', strike: 'B', runs: 1 });
    expect(r.improved).toEqual({ defence: false, strike: false });
  });

  it('keeps the better grade of each kind and flags improvements', () => {
    let rec: Records = { runs: [], best: {} };
    rec = recordRun(rec, run('C', 'B')).records;
    const r = recordRun(rec, run('A', 'D'));
    expect(r.best).toEqual({ defence: 'A', strike: 'B', runs: 2 });
    expect(r.improved).toEqual({ defence: true, strike: false });
    expect(r.records.runs).toHaveLength(2);
  });
});

describe('storage', () => {
  it('round-trips and ignores other versions', () => {
    save('t', 1, { a: 1 });
    expect(load('t', 1, null)).toEqual({ a: 1 });
    expect(load('t', 2, 'fallback')).toBe('fallback');
  });
});
