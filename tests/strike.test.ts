// Striking back between raids: only at traced launch sites, once, at a fair price.
import { describe, expect, it } from 'vitest';
import {
  BUDGETS,
  FRONT_IDS,
  forecast,
  newGame,
  raidPlan,
  shield,
  startRaid,
  step,
  strike,
  strikeCost,
  strikeSaves,
  strikeSites,
  type BudgetId,
  type FrontId,
  type State,
} from '../src/theatre/sim';
import { plan, react } from '../src/theatre/bot';

const fight = (s: State) => {
  startRaid(s);
  while (s.phase === 'raid') {
    react(s);
    step(s, 1 / 30);
  }
};
/** A game just after its first raid. */
function afterOne(front: FrontId = 'west', seed = 4): State {
  const s = newGame(seed, front);
  plan(s);
  fight(s);
  return s;
}
const total = (s: State) => s.plan.reduce((n, g) => n + g.count, 0);

describe('striking back', () => {
  it('needs a raid whose launch site was traced', () => {
    const s = newGame(4, 'west');
    expect(strikeSites(s)).toEqual([]);
    fight(s); // with no sensor at all, nothing is learned
    expect(s.plotted).toEqual([]);
    expect(strikeSites(s)).toEqual([]);
    const seen = afterOne();
    expect(seen.plotted.length).toBeGreaterThan(0);
    for (const a of strikeSites(seen)) expect(seen.plan.some((g) => g.axis.id === a.id)).toBe(true);
  });

  it('thins out what comes from there, costs credits, and works once', () => {
    const s = afterOne();
    s.credits = 1000;
    const [site] = strikeSites(s),
      fewer = strikeSaves(s, site.id),
      cost = strikeCost(s, site.id),
      before = total(s);
    expect(fewer).toBeGreaterThan(0);
    expect(strike(s, 'nowhere')).toBe(false);
    expect(strike(s, site.id)).toBe(true);
    expect(total(s)).toBe(before - fewer);
    expect(s.credits).toBe(1000 - cost);
    expect(strikeSites(s)).toEqual([]);
    expect(strike(s, site.id)).toBe(false);
    // the same after a reload, which works the plan out again
    const now = structuredClone(s.plan);
    forecast(s);
    expect(s.plan).toEqual(now);
    fight(s);
    expect(s.struck).toBeNull();
    if (s.phase === 'plan') expect(s.plan).toEqual(raidPlan(s.scenario, s.seed, s.raid, s.fog));
  });

  it('cannot be paid for with money that is not there', () => {
    const s = afterOne(),
      [site] = strikeSites(s);
    s.credits = strikeCost(s, site.id) - 1;
    expect(strike(s, site.id)).toBe(false);
    expect(s.struck).toBeNull();
  });

  it('is left out of the first mission', () => {
    const s = newGame(1, 'm1');
    plan(s);
    fight(s);
    expect(s.plotted.length).toBeGreaterThan(0);
    expect(strikeSites(s)).toEqual([]);
  });

  it('helps, without replacing a defence', () => {
    const play = (front: FrontId, budget: BudgetId, seed: number, hitBack: boolean, build = true) => {
      const s = newGame(seed, front, budget);
      while (s.phase !== 'over') {
        if (build) plan(s, hitBack);
        else for (const a of strikeSites(s)) strike(s, a.id);
        fight(s);
      }
      return s.won ? shield(s) : 0;
    };
    let withIt = 0,
      without = 0,
      n = 0;
    for (const front of FRONT_IDS)
      for (const budget of Object.keys(BUDGETS) as BudgetId[])
        for (const seed of [1, 2, 3]) {
          withIt += play(front, budget, seed, true);
          without += play(front, budget, seed, false);
          n++;
        }
    expect(withIt / n).toBeGreaterThan(without / n - 1);
    expect(withIt / n).toBeLessThan(without / n + 12);
    expect(play('west', 'standard', 1, true, false)).toBe(0);
  });
});
