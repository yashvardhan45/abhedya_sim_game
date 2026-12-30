// Attack mode: the player plans the raids, the computer defends.
import { beforeEach, describe, expect, it } from 'vitest';
import {
  FRONT_IDS,
  NO_MONEY,
  RAIDS,
  SCENARIOS,
  SCOUT,
  THREATS,
  UNITS,
  airCall,
  cantScout,
  gunCalls,
  newGame,
  nextWave,
  place,
  quietRoute,
  redIncome,
  scout,
  scramble,
  sendWave,
  shield,
  sighted,
  startRaid,
  step,
  strikeSites,
  unitNear,
  type FrontId,
  type GameEvent,
  type State,
  type ThreatType,
} from '../src/theatre/sim';
import {
  PACKS,
  RAIDERS,
  book,
  booked,
  cantBook,
  comesIn,
  defend,
  expected,
  nearestAxis,
  packPrice,
  stock,
  unbook,
} from '../src/theatre/attack';
import { react } from '../src/theatre/bot';
import { RED_STEPS, SCOUT_STEPS, currentStep, spotOf } from '../src/theatre/campaign';
import { placeOf } from '../src/theatre/world';
import {
  addAttackRun,
  addTheatreRun,
  attackGrade,
  attackXp,
  bestAttack,
  bestShield,
  clearGuest,
  partOf,
  runs,
  summary,
} from '../src/core/career';
import { linkFor, numbers } from '../src/game/career-page';

const attack = (front: FrontId = 'west', seed = 3): State => {
  const s = newGame(seed, front, 'standard', 0, { red: true });
  defend(s);
  return s;
};
/** Fights the raid; each waiting wave gets its order `wait` seconds after the last one. */
function fight(s: State, wait = 12): GameEvent[] {
  const ev: GameEvent[] = [];
  startRaid(s);
  for (let t = 0; s.phase === 'raid'; t += 1 / 12) {
    react(s);
    ev.push(...step(s, 1 / 12));
    if (t > wait && sendWave(s)) t = 0;
  }
  return ev;
}
const rich = (s: State) => void (s.red!.funds = 1e5);

describe('planning a raid', () => {
  it('starts with the computer in place, and leaves the tools of the defender out', () => {
    for (const front of FRONT_IDS) {
      const s = attack(front);
      expect(s.units.length, front).toBeGreaterThan(4);
      expect(s.plan).toEqual([]);
      expect(s.red).toEqual({ funds: redIncome(front, 1), wave: 0, last: [] });
      book(s, 'drone', nearestAxis(s, s.cities[0].id), s.cities[0].id);
      startRaid(s);
      scramble(s, placeOf(s.cities[0].id).pos);
      for (let i = 0; i < 400 && s.phase === 'raid'; i++) {
        step(s, 1 / 12);
        expect(gunCalls(s)).toEqual([]);
        expect(airCall(s)).toBeNull();
      }
      expect(strikeSites(s)).toEqual([]);
    }
    expect(newGame(3, 'west').red).toBeNull();
  });

  it('sells raiders in packs, merges them, and gives all of the money back', () => {
    const s = attack(),
      had = s.red!.funds;
    expect(book(s, 'drone', 'desert', 'delhi', 1)).toBe(true);
    expect(book(s, 'drone', 'desert', 'delhi', 1)).toBe(true);
    expect(book(s, 'drone', 'desert', 'delhi', 2)).toBe(true);
    expect(s.plan.map((g) => [g.type, g.count, g.wave])).toEqual([
      ['drone', 8, 1],
      ['drone', 4, 2],
    ]);
    expect(s.red!.funds).toBe(had - 3 * packPrice('drone'));
    while (s.plan.length) unbook(s, s.plan[0]);
    expect(s.red!.funds).toBe(had);
  });

  it('refuses what there is no money, no stock or no place for', () => {
    const s = attack();
    expect(cantBook(s, 'ballistic')).toBe('Ready from raid 2');
    expect(cantBook(attack('himalaya'), 'ballistic')).toBe('Not used on this front');
    expect(book(s, 'drone', 'nowhere', 'delhi')).toBe(false);
    expect(book(s, 'drone', 'desert', 'chennai')).toBe(false);
    expect(book(s, 'drone', 'desert', 'delhi', 4)).toBe(false);
    s.red!.funds = 1;
    expect(cantBook(s, 'drone')).toBe(NO_MONEY);
    rich(s);
    while (book(s, 'drone', 'desert', 'delhi'));
    expect(booked(s, 'drone')).toBe(stock(s, 'drone'));
    expect(cantBook(s, 'drone')).toMatch(/All of them/);
    startRaid(s);
    expect(cantBook(s, 'decoy')).toMatch(/between raids/);
  });

  it('never offers enough ballistic missiles to finish a city in the first raid', () => {
    for (const front of FRONT_IDS) {
      const s = attack(front);
      expect(stock(s, 'ballistic') * THREATS.ballistic.damage, front).toBeLessThan(100);
      for (const t of RAIDERS) {
        expect(stock(s, t) % PACKS[t]!.count, `${front} ${t}`).toBe(0);
        if (stock(s, t)) expect(comesIn(front, t)).toBe(1);
      }
    }
  });
});

describe('waves', () => {
  const two = (first: ThreatType) => {
    const s = attack();
    rich(s);
    book(s, first, 'desert', 'delhi', 1);
    book(s, 'cruise', 'desert', 'delhi', 2);
    startRaid(s);
    return s;
  };
  it('holds the later ones until the order', () => {
    const s = two('drone');
    expect(s.threats.every((t) => t.type === 'drone')).toBe(true);
    expect(nextWave(s)).toBe(2);
    expect(sendWave(s)).toBe(true);
    expect(s.threats.filter((t) => t.type === 'cruise')).toHaveLength(2);
    expect(nextWave(s)).toBeNull();
    expect(sendWave(s)).toBe(false);
  });
  it('sends them by itself only once the sky is empty, decoys included', () => {
    for (const first of ['drone', 'decoy'] as const) {
      const s = two(first);
      step(s, 1 / 12);
      expect(nextWave(s), first).toBe(2);
      while (nextWave(s) !== null) {
        expect(s.phase).toBe('raid');
        if (!s.threats.length) expect(s.shots).toEqual([]);
        step(s, 1 / 12);
      }
      expect(s.time, first).toBeGreaterThan(10);
      expect(s.threats.filter((t) => t.type === 'cruise')).toHaveLength(2);
    }
  });
  it('starts with the first wave that has raiders', () => {
    const s = attack();
    book(s, 'drone', 'desert', 'delhi', 3);
    startRaid(s);
    expect(s.red!.wave).toBe(3);
    expect(s.threats).toHaveLength(4);
  });
  it('finds a way round that opens when a radar is out', () => {
    const s = newGame(1, 'west', 'standard', 0, { red: true }),
      { pos } = placeOf('ahmedabad'),
      { from } = SCENARIOS.west.axes[1];
    const u = place(s, 'radar', { x: pos.x + 10, y: pos.y })!,
      before = quietRoute(s, from, pos).seen;
    u.out = true;
    expect(before).toBeGreaterThan(0.1);
    expect(quietRoute(s, from, pos).seen).toBe(0);
  });
  it('is worth it: hunters and decoys ahead of the rest do more damage than all at once', () => {
    const harm = (first: number, then: number) => {
      let sum = 0;
      for (let seed = 1; seed <= 6; seed++)
        for (const front of ['west', 'south', 'sea'] as const) {
          const s = attack(front, seed),
            city = s.cities[seed % s.cities.length].id,
            from = nearestAxis(s, city);
          s.raid = 3; // hunters are there
          s.red!.funds = 620;
          for (let i = 0; i < 2; i++) for (const t of ['hunter', 'decoy'] as const) book(s, t, from, city, first);
          for (let i = 0; i < 40; i++) book(s, 'cruise', from, city, then);
          for (let i = 0; i < 40; i++) book(s, 'drone', from, city, then);
          fight(s, 14);
          sum += s.passed;
        }
      return sum;
    };
    expect(harm(1, 2)).toBeGreaterThan(harm(1, 1));
  });
});

describe('the computer as defender', () => {
  const layout = (s: State) => JSON.stringify(s.units.map((u) => [u.type, u.pos]));
  it('builds a front differently in every game, but the same way for the same seed', () => {
    for (const front of FRONT_IDS) {
      const seeds = Array.from({ length: 12 }, (_, i) => i * 31 + 5);
      expect(new Set(seeds.map((n) => layout(attack(front, n)))).size, front).toBe(seeds.length);
      expect(layout(attack(front, 5))).toBe(layout(attack(front, 5)));
    }
    // not only a few steps to the side: another city is the strong one
    const first = Array.from({ length: 12 }, (_, i) => expected(attack('west', i))[0].city);
    expect(new Set(first).size).toBeGreaterThan(1);
  });
  it('spends missiles on decoys, which do no harm', () => {
    const s = attack();
    for (let i = 0; i < 3; i++) book(s, 'decoy', 'northwest', 'delhi');
    const ev = fight(s);
    expect(s.fired).toBeGreaterThan(0);
    expect(ev.some((e) => e.type === 'leak')).toBe(false);
    expect(shield(s)).toBe(100);
  });
  it('strengthens what was hit last time, and gives up what is lost', () => {
    const s = attack();
    s.red!.last = [{ type: 'cruise', count: 6, axis: SCENARIOS.west.axes[2], city: 'mumbai', wave: 1 }];
    expect(expected(s)[0].city).toBe('mumbai');
    expect(expected(s).find((g) => g.city === 'mumbai' && g.type === 'cruise')!.axis.id).toBe('arabian');
    s.cities.find((c) => c.id === 'mumbai')!.hp = 0;
    expect(expected(s).some((g) => g.city === 'mumbai')).toBe(false);
  });
  it('does not sit on its money, however strong and however late', () => {
    for (const front of FRONT_IDS) {
      const s = newGame(5, front, 'generous', 0, { red: true });
      for (defend(s); s.phase !== 'over'; defend(s)) {
        expect(s.funds, `${front}, raid ${s.raid}`).toBeLessThan(UNITS.medium.cost);
        book(s, 'decoy', nearestAxis(s, s.cities[0].id), s.cities[0].id);
        fight(s);
      }
    }
  }, 30000);
  it('is paid like a player who defends, and builds again before the next raid', () => {
    const s = attack(),
      had = s.units.length;
    book(s, 'drone', 'desert', 'delhi');
    const over = fight(s).find((e) => e.type === 'raidOver')!;
    expect(over).toMatchObject({ raid: 1, income: redIncome('west', 2) });
    expect(s.funds).toBeGreaterThanOrEqual(SCENARIOS.west.grant);
    expect(s.plan).toEqual([]);
    expect(s.red!.last).toHaveLength(1);
    defend(s);
    expect(s.units.length).toBeGreaterThan(had);
    expect(s.funds).toBeGreaterThanOrEqual(0);
  });
});

describe('a hidden shield', () => {
  const veiled = (front: FrontId = 'west', seed = 3): State => {
    const s = newGame(seed, front, 'standard', 0, { red: true, hidden: true });
    defend(s);
    return s;
  };
  it('shows nothing at first, and the same defence as in the open', () => {
    const s = veiled();
    expect(sighted(s)).toEqual([]);
    expect(unitNear(s, s.units[0].pos, 50)).toBeUndefined();
    expect(s.units).toEqual(attack().units);
    expect(sighted(attack())).toHaveLength(s.units.length);
  });
  it('sends scouts that cost money, three before each raid, and none in the open', () => {
    const s = veiled(),
      had = s.red!.funds;
    expect(scout(s, 'nowhere', 'delhi')).toBeNull();
    expect(scout(s, 'desert', 'chennai')).toBeNull();
    for (let i = 0; i < SCOUT.raid; i++) expect(scout(s, 'desert', 'delhi')).not.toBeNull();
    expect(s.red!.funds).toBe(had - SCOUT.raid * SCOUT.cost);
    expect(cantScout(s)).toMatch(/Only 3/);
    expect(scout(s, 'desert', 'delhi')).toBeNull();
    book(s, 'decoy', 'desert', 'delhi');
    fight(s);
    expect(s.red!.hidden!.flown).toEqual([]);
    s.red!.funds = SCOUT.cost - 1;
    expect(cantScout(s)).toBe(NO_MONEY);
    expect(cantScout(attack())).not.toBeNull();
  });
  it('is found by what a scout passes and by what shoots at it, but no further than it got', () => {
    const s = newGame(1, 'west', 'standard', 0, { red: true, hidden: true }),
      { pos } = placeOf('ahmedabad'),
      from = SCENARIOS.west.axes.find((a) => a.id === 'arabian')!.from;
    s.funds = 99999;
    const radar = place(s, 'radar', { x: pos.x + 10, y: pos.y })!;
    const free = scout(s, 'arabian', 'ahmedabad')!;
    expect(free.lost).toBe(false); // nothing shoots
    expect(free.finds.map((x) => x.id)).toEqual([radar.id]);
    expect(free.path[0]).toEqual(from);

    s.red!.hidden = { found: [], flown: [] };
    const guns = [0, 1, 2].map((i) => place(s, 'medium', { x: pos.x + 10, y: pos.y - 7 * (i + 1) })!);
    const shot = scout(s, 'arabian', 'ahmedabad')!;
    expect(shot.lost).toBe(true);
    expect(shot.flown).toBeLessThan(free.flown);
    expect(guns.some((u) => sighted(s).includes(u))).toBe(true);
    for (const x of shot.finds) expect(x.at).toBeLessThanOrEqual(shot.flown);
  });
  it('finds out about half of what guards a city with one scout, not all of it', () => {
    let found = 0,
      all = 0;
    for (const front of FRONT_IDS)
      for (let seed = 1; seed <= 6; seed++) {
        const s = veiled(front, seed),
          { id, pos } = { id: s.cities[0].id, pos: placeOf(s.cities[0].id).pos };
        scout(s, nearestAxis(s, id), id);
        const near = (list: readonly { pos: { x: number; y: number } }[]) =>
          list.filter((u) => Math.hypot(u.pos.x - pos.x, u.pos.y - pos.y) < 45).length;
        found += near(sighted(s));
        all += near(s.units);
      }
    expect(found / all).toBeGreaterThan(0.4);
    expect(found / all).toBeLessThan(0.8);
  });
  it('gives away what shoots and what hunters hit, and all of it in the end', () => {
    const s = veiled();
    book(s, 'drone', 'northwest', 'delhi');
    const ev = fight(s),
      loud = sighted(s);
    expect(loud.length).toBeGreaterThan(0);
    expect(loud.length).toBeLessThan(s.units.length);
    for (const u of loud) expect(UNITS[u.type].range).toBeGreaterThan(0); // no radar: it does not shoot
    expect(ev.some((e) => e.type === 'shot')).toBe(true);

    s.raid = 3; // hunters are there
    rich(s);
    s.units = s.units.filter((u) => u.type === 'radar');
    book(s, 'hunter', 'northwest', 'delhi');
    fight(s);
    expect(sighted(s).some((u) => u.type === 'radar' && u.out)).toBe(true);
    s.phase = 'over';
    expect(sighted(s)).toBe(s.units);
  });
  it('sends cruise missiles round the radars that are known, and no others', () => {
    const s = newGame(1, 'west', 'standard', 0, { red: true, hidden: true }),
      { pos } = placeOf('ahmedabad'),
      { from } = SCENARIOS.west.axes[1];
    const u = place(s, 'radar', { x: pos.x - 25, y: pos.y - 5 })!;
    expect(quietRoute(s, from, pos)).toMatchObject({ bend: 0, seen: 0 });
    s.red!.hidden!.found.push(u.id);
    const now = quietRoute(s, from, pos);
    expect(now.seen).toBeGreaterThan(0);
    expect(now.bend).not.toBe(0);
  });
  it('has tips of its own', () => {
    const s = veiled(),
      read = new Set<string>();
    expect(currentStep(s, read)?.id).toBe('scout-first');
    scout(s, 'northwest', 'delhi');
    expect(currentStep(s, read)?.id).toBe('scout-way');
    expect(SCOUT_STEPS.map((x) => x.id)).not.toContain('red-route');
  });
});

describe('winning', () => {
  it('is breaking the shield', () => {
    const s = attack();
    s.units = [];
    for (const c of s.cities) c.hp = 51;
    rich(s);
    for (let i = 0; i < 4; i++) for (const t of ['jet', 'drone'] as const) book(s, t, 'northwest', 'delhi');
    expect(fight(s).at(-1)).toEqual({ type: 'over', won: true });
    expect(s.won).toBe(true);
  });
  it('is not outlasting it: after the last raid the shield has held', () => {
    const s = attack();
    s.raid = RAIDS;
    book(s, 'decoy', 'northwest', 'delhi');
    expect(fight(s).at(-1)).toEqual({ type: 'over', won: false });
  });
  it('takes more than one kind of raider: each alone seldom breaks a shield, a mix often does', () => {
    const won = (kinds: ThreatType[], front: FrontId, seed: number) => {
      const s = attack(front, seed);
      while (s.phase !== 'over') {
        if (s.raid > 1) defend(s);
        const city = s.cities.filter((c) => c.hp > 0)[(s.raid + seed) % s.cities.filter((c) => c.hp > 0).length].id,
          from = nearestAxis(s, city);
        if (kinds.length > 1)
          for (const t of ['hunter', 'decoy', 'hunter', 'decoy'] as const) book(s, t, from, city, 1);
        for (let i = 0; i < 40; i++) for (const t of kinds) book(s, t, from, city, 2);
        if (!s.plan.length) book(s, 'decoy', from, city);
        fight(s, 14);
      }
      return Number(s.won);
    };
    const games = FRONT_IDS.flatMap((f) => [1, 2, 3].map((n) => [f, n] as const)),
      sum = (kinds: ThreatType[]) => games.reduce((n, [f, seed]) => n + won(kinds, f, seed), 0);
    for (const t of ['drone', 'jet', 'cruise', 'ballistic'] as const) expect(sum([t]), t).toBeLessThanOrEqual(3);
    expect(sum(['cruise', 'ballistic', 'drone', 'jet'])).toBeGreaterThanOrEqual(8);
  }, 90000);
  it('takes a plan: raiders spread at random lose on every front', () => {
    for (const front of FRONT_IDS) {
      const s = attack(front, 2);
      while (s.phase !== 'over') {
        if (s.raid > 1) defend(s);
        for (let i = 0; i < 120; i++) {
          const city = s.cities[i % s.cities.length].id;
          book(s, RAIDERS[i % RAIDERS.length], nearestAxis(s, city), city);
        }
        fight(s);
      }
      expect(s.won, `${front} ${shield(s)}`).toBe(false);
    }
  }, 60000);
});

describe('tips and record', () => {
  beforeEach(() => clearGuest());
  it('teaches the route, the raiders and the waves', () => {
    const s = attack(),
      read = new Set<string>();
    expect(currentStep(s, read)?.id).toBe('red-route');
    expect(spotOf(RED_STEPS[0], s)).toEqual(SCENARIOS.west.axes[0].from);
    // the tip speaks of hunters "as soon as you have them"
    for (const f of FRONT_IDS) expect(comesIn(f, 'hunter'), f).toBeLessThanOrEqual(2);
    expect(RED_STEPS.find((x) => x.id === 'red-waves')!.text).toContain('Send decoys as wave 1');
    read.add('red-route');
    expect(currentStep(s, read)?.id).toBe('red-raiders');
    book(s, 'drone', 'desert', 'delhi');
    expect(currentStep(s, read)?.id).toBe('red-waves');
  });
  const result = {
    seed: 5,
    front: 'west',
    frontName: 'Western front',
    budget: 'standard-red',
    budgetName: 'Standard shield',
    won: true,
    raid: 3,
    shield: 44,
    down: 80,
    passed: 21,
    shots: 120,
    bonus: 1,
  };
  it('grades by speed, and pays more for a broken shield than for a scratched one', () => {
    expect([1, 2].map((r) => attackGrade(true, r, 45)).join('')).toBe('AA');
    expect([30, 40, 45].map((left) => attackGrade(true, 3, left)).join('')).toBe('BBC');
    expect(attackGrade(false, 3, 60)).toBe('F');
    const xp = (won: boolean, raid: number, left: number) => attackXp({ won, raid, shield: left, bonus: 1 });
    expect(xp(true, 2, 45)).toBe(118);
    expect(xp(true, 3, 49)).toBe(88);
    expect(xp(false, 3, 51)).toBe(42);
    expect(xp(false, 3, 100)).toBe(10);
  });
  it('is kept apart from the defences', () => {
    addAttackRun(result);
    addTheatreRun({ ...result, budget: 'standard', cleared: 3, shield: 90 });
    expect(runs().map(partOf)).toEqual(expect.arrayContaining(['attack', 'free']));
    expect(summary()).toMatchObject({ battles: 2, free: 1, attack: 1, missions: 0 });
    expect(bestAttack('west', 'standard-red')).toBe(3);
    expect(bestShield('west', 'standard')).toBe(90);
    expect(addAttackRun({ ...result, raid: 2 }).newBest).toBe(true);
    expect(addAttackRun({ ...result, raid: 3, won: false }).newBest).toBe(false);
    expect(bestAttack('west', 'standard-red')).toBe(2);
    // a hidden shield has a best of its own
    expect(bestAttack('west', 'standard-hidden-red')).toBe(0);
    addAttackRun({ ...result, budget: 'standard-hidden-red', raid: 3 });
    expect(bestAttack('west', 'standard-hidden-red')).toBe(3);
    expect(bestAttack('west', 'standard-red')).toBe(2);
  });
  it('can be read and played again from the record', () => {
    const { run } = addAttackRun(result);
    expect(numbers(run)).toEqual(['Shield left 44%', 'Broken in 3 raids', 'Got through 21', 'Stopped 80']);
    expect(linkFor(run)).toEqual({ front: 'west', budget: 'standard-red', seed: '5' });
  });
});
