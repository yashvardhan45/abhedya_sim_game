import { describe, expect, it } from 'vitest';
import { isGrade } from '../src/core/records';
import { load, save } from '../src/core/storage';

describe('storage', () => {
  it('round-trips and ignores other versions', () => {
    save('t', 1, { a: 1 });
    expect(load('t', 1, null)).toEqual({ a: 1 });
    expect(load('t', 2, 'fallback')).toBe('fallback');
  });

  it('knows a grade when it reads one', () => {
    expect(isGrade('B')).toBe(true);
    expect(isGrade('E')).toBe(false);
    expect(isGrade(null)).toBe(false);
  });
});
