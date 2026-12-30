// Attack mode: every front is about as hard to break as the others. Two plain plans are played on each of them.
import { describe, expect, it } from 'vitest';
import {
  BUDGETS,
  FOE_MONEY,
  FRONT_IDS,
  RAIDS,
  SCENARIOS,
  newGame,
  sendWave,
  startRaid,
  step,
  type BudgetId,
  type FrontId,
  type ThreatType,
} from '../src/theatre/sim';
import { book, cantBook, defend, nearestAxis } from '../src/theatre/attack';
import { react } from '../src/theatre/bot';

/** A mix at as many cities as must fall in each raid, with hunters and decoys ahead of it or all at once. */
function wins(front: FrontId, seed: number, ahead: boolean): number {
  const s = newGame(seed, front, 'standard', 0, { red: true });
  while (s.phase !== 'over') {
    defend(s);
    const left = s.cities.filter((c) => c.hp > 0),
      gone = s.cities.length - left.length,
      n = Math.max(1, Math.ceil((s.cities.length / 2 - gone) / (RAIDS + 1 - s.raid))),
      targets = Array.from({ length: n }, (_, i) => left[(s.raid + seed + i) % left.length].id);
    const send = (t: ThreatType, wave: number) => {
      for (const city of targets) book(s, t, nearestAxis(s, city), city, wave);
    };
    if (ahead) for (const t of ['hunter', 'decoy', 'hunter', 'decoy'] as const) send(t, 1);
    for (let i = 0; i < 40; i++) for (const t of ['cruise', 'ballistic', 'drone', 'jet'] as const) send(t, 2);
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
        const { funds, war } = SCENARIOS[front];
        const own = newGame(1, front, budget).funds;
        expect(Math.abs(own - funds * BUDGETS[budget].factor)).toBeLessThanOrEqual(50);
        const red = newGame(1, front, budget, 0, { red: true }).funds;
        expect(Math.abs(red - funds * FOE_MONEY[budget] * (war?.foe ?? 1))).toBeLessThanOrEqual(50);
      }
  });

  it('have enough raiders on sale: a full purse is never left over', () => {
    for (const front of FRONT_IDS) {
      const s = newGame(1, front, 'standard', 0, { red: true }),
        city = s.cities[0].id;
      for (let raid = 1; raid <= RAIDS; raid++) {
        s.raid = raid;
        s.plan = [];
        for (let i = 0; i < 40; i++)
          for (const t of ['hunter', 'cruise', 'ballistic', 'jet', 'drone', 'decoy'] as const)
            if (!cantBook(s, t)) book(s, t, nearestAxis(s, city), city);
        expect(s.red!.funds, `${front}, raid ${raid}`).toBeLessThan(60);
      }
    }
  });
});
