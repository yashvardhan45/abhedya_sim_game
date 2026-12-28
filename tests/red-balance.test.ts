// Attack mode: every front is about as hard to break as the others. Two plain plans are played on each of them.
import { describe, expect, it } from 'vitest';
import {
  BUDGETS,
  FOE_MONEY,
  FRONT_IDS,
  SCENARIOS,
  newGame,
  sendWave,
  startRaid,
  step,
  type BudgetId,
  type FrontId,
} from '../src/theatre/sim';
import { book, cantBook, defend, nearestAxis } from '../src/theatre/attack';
import { react } from '../src/theatre/bot';

/** A mix at one city after another, with hunters and decoys ahead of it or all at once. */
function wins(front: FrontId, seed: number, ahead: boolean): number {
  const s = newGame(seed, front, 'standard', 0, { red: true });
  while (s.phase !== 'over') {
    defend(s);
    const left = s.cities.filter((c) => c.hp > 0),
      city = left[(s.raid + seed) % left.length].id,
      from = nearestAxis(s, city);
    if (ahead) for (const t of ['hunter', 'decoy', 'hunter', 'decoy'] as const) book(s, t, from, city, 1);
    for (let i = 0; i < 40; i++)
      for (const t of ['cruise', 'ballistic', 'drone', 'jet'] as const) book(s, t, from, city, 2);
    startRaid(s);
    for (let t = 0; s.phase === 'raid'; t += 1 / 12) {
      react(s);
      step(s, 1 / 12);
      if (t > 14 && sendWave(s)) t = 0;
    }
  }
  return Number(s.won);
}

describe('the fronts in attack mode', () => {
  it('can all be broken by a plain plan, and none falls to it every time', () => {
    const won = FRONT_IDS.map((front) => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) n += wins(front, seed, true) + wins(front, seed, false);
      return [front, n] as const;
    });
    for (const [front, n] of won) {
      expect(n, `${front} of ${won.join(' ')}`).toBeGreaterThanOrEqual(2);
      expect(n, `${front} of ${won.join(' ')}`).toBeLessThanOrEqual(11);
    }
  }, 180000);

  it('pay the defender by front and by strength, and leave a player who defends alone', () => {
    for (const front of FRONT_IDS)
      for (const budget of ['lean', 'standard', 'generous'] as BudgetId[]) {
        const { credits, war } = SCENARIOS[front];
        const own = newGame(1, front, budget).credits;
        expect(Math.abs(own - credits * BUDGETS[budget].factor)).toBeLessThanOrEqual(5);
        const red = newGame(1, front, budget, 0, { red: true }).credits;
        expect(Math.abs(red - credits * FOE_MONEY[budget] * (war?.foe ?? 1))).toBeLessThanOrEqual(5);
      }
  });

  it('have enough raiders on sale: a full purse is never left over', () => {
    for (const front of FRONT_IDS) {
      const s = newGame(1, front, 'standard', 0, { red: true }),
        city = s.cities[0].id;
      for (let raid = 1; raid <= 6; raid++) {
        s.raid = raid;
        s.plan = [];
        for (let i = 0; i < 40; i++)
          for (const t of ['hunter', 'cruise', 'ballistic', 'jet', 'drone', 'decoy'] as const)
            if (!cantBook(s, t)) book(s, t, nearestAxis(s, city), city);
        expect(s.red!.credits, `${front}, raid ${raid}`).toBeLessThan(60);
      }
    }
  });
});
