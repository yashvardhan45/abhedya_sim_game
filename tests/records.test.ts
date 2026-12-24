import { describe, expect, it } from 'vitest';
import { better, isGrade, setupKey } from '../src/core/records';
import { load, save } from '../src/core/storage';

describe('grades', () => {
  it('ranks grades', () => {
    expect(better('A', 'B')).toBe(true);
    expect(better('F', 'D')).toBe(false);
    expect(better('C', null)).toBe(true);
    expect(better(null, 'C')).toBe(false);
  });

  it('knows a grade and builds setup keys', () => {
    expect(isGrade('B')).toBe(true);
    expect(isGrade('E')).toBe(false);
    expect(isGrade(null)).toBe(false);
    expect(setupKey({ asset: 'city', size: 'ru', posture: 'thin' })).toBe('city|ru|thin');
  });
});

describe('storage', () => {
  it('round-trips and ignores other versions', () => {
    save('t', 1, { a: 1 });
    expect(load('t', 1, null)).toEqual({ a: 1 });
    expect(load('t', 2, 'fallback')).toBe('fallback');
  });
});
