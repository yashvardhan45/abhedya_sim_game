// The campaign: three missions with a story, tutorial steps and stars. Their raids and budgets are in sim.ts.
// Everything here is worked out from the game state, so a saved game carries on with the right tip.
import { SCENARIOS, gunCall, nextWave, shield, strikeSites, type MissionId, type State, type UnitType } from './sim';
import { at, dist, onLand, type Pt } from './world';

export interface TutorialStep {
  id: string;
  raid: number;
  phase: 'plan' | 'raid';
  text: string;
  /** a unit card to light up, and where on the map to point */
  unit?: UnitType;
  spot?: Pt | ((s: State) => Pt | null);
  /** light up the fighters button or the start button */
  button?: 'cap' | 'go' | 'rule' | 'strike' | 'take' | 'route' | 'force' | 'wave' | 'scout';
  /** wait for this before showing the step */
  when?: (s: State) => boolean;
  /** the step is over; without it, the player presses GOT IT */
  done?: (s: State) => boolean;
  /** freeze the raid while the step is on screen */
  hold?: boolean;
}

export interface Mission {
  id: MissionId;
  briefing: string;
  won: string;
  lost: string;
  /** the third star */
  goal: string;
  met: (s: State) => boolean;
  steps: readonly TutorialStep[];
}

const count = (s: State, type: UnitType) => s.units.filter((u) => u.type === type).length;
/** Points at a spot until a unit of that type stands near it (or enough of them stand anywhere). */
const build = (id: string, raid: number, unit: UnitType, n: number, spot: Pt, text: string): TutorialStep => ({
  id,
  raid,
  phase: 'plan',
  unit,
  spot,
  text,
  done: (s) => count(s, unit) >= n,
});
const say = (id: string, raid: number, text: string, extra: Partial<TutorialStep> = {}): TutorialStep => ({
  id,
  raid,
  phase: 'plan',
  text,
  ...extra,
});
/** The threat closest to its target, and how far it still has to fly. */
const leader = (s: State) =>
  s.threats.filter((t) => t.delay <= 0).sort((a, b) => a.length - a.gone - (b.length - b.gone))[0];
const AHEAD = 22;

export const MISSIONS: readonly Mission[] = [
  {
    id: 'm1',
    briefing:
      'Before dawn, listening posts in the desert pick up engines where there should be none. A nameless enemy, ' +
      'Red Force, is testing the border with cheap drones. You have a handful of units and an hour to place them. ' +
      'Your controller, call sign Lotus, will talk you through it.',
    won:
      'The last drone falls in the scrub west of Delhi. Lotus: “They were not trying to win, Commander. They were ' +
      'counting our radars. Next time they will come where we are not looking.”',
    lost: 'Every city that is named in the intel needs a radar and guns of its own. Jets need medium missiles.',
    goal: 'Let nothing through in the last raid',
    met: (s) => s.leaksThisRaid === 0,
    steps: [
      say(
        'intel',
        1,
        'Lotus here. Intel lists what is coming next and the red arrow shows its way in: drones, from the desert to Delhi.',
      ),
      build(
        'radar',
        1,
        'radar',
        1,
        at(75.9, 28.8),
        'Guns cannot hit what nobody sees. Buy a RADAR and put it on the marker, west of Delhi. The green area is where it sees drones.',
      ),
      build(
        'guns',
        1,
        'short',
        1,
        at(76.5, 28.4),
        'Now GUNS, on the marker. They reach only a short way, so stand them close to the city, in the path of the arrow.',
      ),
      say('go', 1, 'That will do for a first raid. Keep some credits for later and START RAID.', {
        button: 'go',
        done: () => false,
      }),
      say('watch', 1, 'Hollow red squares are drones nobody sees yet. They fill in once your radar finds them.', {
        phase: 'raid',
      }),
      say(
        'gun',
        1,
        'They are in reach. Defend Delhi yourself: take the AA GUN, or the DRONE KIT with its jammer. Or skip, and leave it to the crews.',
        { phase: 'raid', hold: true, button: 'take', when: (s) => !!gunCall(s), done: (s) => s.gunDown > 0 },
      ),
      say(
        'income',
        2,
        'Well held. Credits arrive after each raid, and more if nothing gets through. This time they go for two cities.',
      ),
      build(
        'radar2',
        2,
        'radar',
        2,
        at(71.7, 23.4),
        'Ahmedabad is blind. Give it a RADAR of its own on the western side.',
      ),
      build('guns2', 2, 'short', 2, at(72, 23.2), 'And GUNS beside it for the drones.'),
      build(
        'medium',
        2,
        'medium',
        1,
        at(76.7, 29),
        'Two jets are heading for Delhi and guns cannot touch them. MEDIUM missiles can.',
      ),
      say('last', 3, 'Last raid: more of everything, at both cities. Look at the arrows, then spend what you have.'),
      say(
        'undo',
        3,
        'Changed your mind? Tap a unit to remove it. What you bought since the last raid comes back in full.',
      ),
    ],
  },
  {
    id: 'm2',
    briefing:
      'Lotus was right. Cruise missiles are coming in from the sea, low enough to hide behind the Western Ghats. ' +
      'By the time a radar in Bengaluru sees them, it is too late. New here: long-range missiles, a radar aircraft, ' +
      'and a pair of fighters on call.',
    won:
      'Wreckage smokes on the slopes of the Ghats, on the seaward side. Lotus: “They flew into our eyes. But we ' +
      'have a picture from the north, Commander. Big launchers, on the move. That is not a test.”',
    lost: 'Cruise missiles take the way you watch least. One radar aircraft sees low flyers on both sides of the hills.',
    goal: 'Let at most 4 through in the whole mission',
    met: (s) => s.passed <= 4,
    steps: [
      say(
        'hills',
        1,
        'The dashed line is a ridge of hills. Drones and cruise missiles fly low, and no radar sees them through it.',
      ),
      build(
        'top',
        1,
        'radar',
        1,
        at(75.6, 12.35),
        'So put the RADAR on top of the ridge. From up there it sees both sides, and 50% farther.',
      ),
      build(
        'medium',
        1,
        'medium',
        1,
        at(76.9, 12.75),
        'MEDIUM missiles near Bengaluru can now fire at anything that radar sees: all your units share one picture.',
      ),
      say('fighters', 1, 'Your fighters are ready. START RAID, and I will tell you when to send them.', {
        button: 'go',
        done: () => false,
      }),
      say(
        'cap',
        1,
        'Now! Press SCRAMBLE FIGHTERS, then the marker ahead of the missiles. Once they are up you can fly one yourself, or leave it to the pilots.',
        {
          phase: 'raid',
          button: 'cap',
          hold: true,
          when: (s) => !!leader(s) && leader(s).length - leader(s).gone < 48,
          done: (s) => s.capUsed,
          spot: (s) => {
            const t = leader(s);
            if (!t) return null;
            const to = t.path[t.path.length - 1],
              d = Math.hypot(to.x - t.pos.x, to.y - t.pos.y) || 1,
              k = Math.min(1, AHEAD / d);
            return { x: t.pos.x + (to.x - t.pos.x) * k, y: t.pos.y + (to.y - t.pos.y) * k };
          },
        },
      ),
      say(
        'gap',
        2,
        'Cruise missiles look for the gap in the green and go through it. Hyderabad has no cover at all, and drones are after Chennai.',
      ),
      say(
        'aew',
        2,
        'A radar aircraft (AEW) looks down over every ridge. It costs three radars, but between Hyderabad and Chennai it covers both.',
        { unit: 'aew', spot: at(79, 15.4), done: (s) => count(s, 'aew') > 0 || count(s, 'radar') > 2 },
      ),
      say(
        'strike',
        3,
        'Your sensors traced where that raid was launched. STRIKE BACK at one of the marked sites, and a third fewer will come from there next time.',
        { button: 'strike', when: (s) => strikeSites(s).length > 0, done: (s) => s.struck !== null },
      ),
      say(
        'long',
        3,
        'Jets in numbers. LONG-range missiles reach them well before the city, but carry only 14 rounds.',
        {
          unit: 'long',
        },
      ),
      say(
        'guard',
        4,
        'Last raid, from every side. Check each city in the intel: is it seen low, and does something in reach shoot?',
      ),
    ],
  },
  {
    id: 'm3',
    briefing:
      'The launchers are in place. Red Force has stopped hiding: ballistic missiles for the cities, hunters for your ' +
      'radars, and everything else behind them. The whole country is yours to defend, and you cannot be strong ' +
      'everywhere. The missile shield has been released to you.',
    won:
      'The sky over seven cities goes quiet, and stays quiet. By noon the launch sites are empty. Lotus: “Nothing ' +
      'left on my screen, Commander. They have a word for this shield now. Abhedya. It cannot be broken.”',
    lost: 'A shield in the wrong city stops nothing: follow the intel each raid. Guard radars, and repair what is knocked out.',
    goal: 'End with every unit working',
    met: (s) => s.units.length > 0 && s.units.every((u) => !u.out),
    steps: [
      say(
        'bmd',
        1,
        'Ballistic missiles, straight at Delhi. Only the missile shield (BMD) stops them. It finds its own targets, so it needs no radar.',
        { unit: 'bmd', spot: at(77, 28.2), done: (s) => count(s, 'bmd') > 0 },
      ),
      say(
        'rest',
        1,
        'The drones are after Kolkata. You know what that needs. No more markers from me: this is your shield.',
      ),
      say(
        'hunters',
        2,
        'Radar hunters. They ignore cities and dive on radars. Keep MEDIUM missiles near each one, or a second radar in reserve.',
      ),
      say('repair', 2, 'A unit was knocked out. Tap it to repair it for 40% of its price.', {
        when: (s) => s.units.some((u) => u.out),
        done: (s) => s.units.every((u) => !u.out),
      }),
      say('sell', 3, 'A battery in a quiet corner is worth half its price. Sometimes that is the better use of it.'),
      say('final', 5, 'This is all they have left. Hold this one, Commander, and it is over.'),
    ],
  },
];
// a repair can be needed before any later raid too
const m3 = MISSIONS[2].steps as TutorialStep[];
const fix = m3.find((x) => x.id === 'repair')!;
for (const raid of [3, 4, 5]) m3.push({ ...fix, id: `repair${raid}`, raid });

export const missionOf = (id: string): Mission | undefined => MISSIONS.find((m) => m.id === id);

const mystery = (s: State) => s.threats.find((t) => t.tracked && t.ident < 1);
/** Tips for the first game in fog of war. */
export const FOG_STEPS: readonly TutorialStep[] = [
  say(
    'fog',
    1,
    'Fog of war. You see only what your sensors see, and intel can only guess the numbers. Where you have no radar, you have no warning.',
  ),
  say(
    'unknown',
    1,
    'A track, but of what? L is low, H is high. The ring fills while your sensors identify it. Until then your batteries may spend long-range missiles on a cheap drone, or on a decoy.',
    {
      phase: 'raid',
      hold: true,
      when: (s) => !!mystery(s),
      spot: (s) => mystery(s)?.pos ?? null,
    },
  ),
  say(
    'rule',
    1,
    'This button decides it. FIRE ON SIGHT is quick and wasteful. IDENTIFIED ONLY saves rounds, but gives the enemy a few seconds.',
    { phase: 'raid', hold: true, button: 'rule', when: (s) => !!mystery(s) },
  ),
  say(
    'eyes',
    2,
    'Two radars on the same track identify it faster than one. A radar aircraft needs half the time, and fighters know at a glance.',
  ),
];

/** The launch site a game as Red Force starts with: the nearest one to the biggest city. */
const siteFor = (s: State): Pt => {
  const { cities, axes } = SCENARIOS[s.scenario],
    { pos } = [...cities].sort((a, b) => b.value - a.value)[0];
  return [...axes].sort((a, b) => dist(a.from, pos) - dist(b.from, pos))[0].from;
};
/** Tips for the first game as Red Force. */
export const RED_STEPS: readonly TutorialStep[] = [
  say(
    'red-route',
    1,
    'You are Red Force now: find the hole in the shield. Tap a launch site and a city on the map, or pick them in the lit box. The dashed line is the way your cruise missiles will take, yellow where a radar sees them.',
    { button: 'route', spot: (s) => siteFor(s) },
  ),
  say('red-force', 1, 'Add raiders. One city hit hard is worth more than three that are scratched.', {
    button: 'force',
    done: (s) => s.plan.length > 0,
  }),
  say(
    'red-waves',
    1,
    'A raid can fly in three waves. Send decoys as wave 1 to draw fire, and radar hunters as soon as you have them. Once the radars are out, wave 2 finds the gap.',
    { button: 'route' },
  ),
  say('red-wave', 1, 'Wave 2 waits for your order. Send it when the first one has done its work.', {
    phase: 'raid',
    button: 'wave',
    when: (s) => nextWave(s) !== null && s.time > 6,
    done: (s) => nextWave(s) === null,
  }),
  say(
    'red-learns',
    2,
    'The defender has spent its money, first of all where you hit it. NEW marks what was added. Hit the same city again, or go where it is thin now?',
  ),
];

/** The same against a hidden shield: the scouts come first. */
export const SCOUT_STEPS: readonly TutorialStep[] = [
  say(
    'scout-first',
    1,
    'You are Red Force, and the batteries are hidden. Tap a launch site and a city, then SCOUT. The drone shows what it passes and what shoots at it.',
    { button: 'scout', spot: (s) => siteFor(s), done: (s) => !!s.red?.hidden?.flown.length },
  ),
  say(
    'scout-way',
    1,
    'The dashed line is the way your cruise missiles will take. They steer clear of the radars you have found, and of no others. A scout from another launch site sees another side.',
    { button: 'route' },
  ),
  ...RED_STEPS.filter((x) => x.id !== 'red-route' && x.id !== 'red-learns'),
  say(
    'scout-again',
    2,
    'Batteries that fired are on your map now. Radars stay dark until a scout or a radar hunter finds them. The defender has built more, first of all where you hit it: scout again.',
    { button: 'scout' },
  ),
];

/** The tip to show now, if any. `read` holds the ids the player has already pressed GOT IT on. */
export function currentStep(s: State, read: ReadonlySet<string>): TutorialStep | null {
  if (s.phase === 'over') return null;
  return (
    (s.red ? (s.red.hidden ? SCOUT_STEPS : RED_STEPS) : s.fog ? FOG_STEPS : missionOf(s.scenario)?.steps)?.find(
      (x) => x.raid === s.raid && x.phase === s.phase && !read.has(x.id) && !x.done?.(s) && (!x.when || x.when(s)),
    ) ?? null
  );
}
export const spotOf = (x: TutorialStep, s: State): Pt | null =>
  typeof x.spot === 'function' ? x.spot(s) : (x.spot ?? null);

// ---------- stars ----------
export const GOOD_SHIELD = 85;
export const STAR_CREDITS = 30;
/** What each star is for, and whether it was earned. */
export function starList(m: Mission, s: State): { text: string; got: boolean }[] {
  return [
    { text: 'Win the mission', got: s.won },
    { text: `Finish with at least ${GOOD_SHIELD}% shield`, got: s.won && shield(s) >= GOOD_SHIELD },
    { text: m.goal, got: s.won && m.met(s) },
  ];
}
export const starsFor = (m: Mission, s: State): number => starList(m, s).filter((x) => x.got).length;

export type Stars = Partial<Record<string, number>>;
/** The first mission is open; each win opens the next. */
export const unlocked = (stars: Stars, id: MissionId): boolean => {
  const i = MISSIONS.findIndex((m) => m.id === id);
  return i === 0 || (stars[MISSIONS[i - 1].id] ?? 0) > 0;
};
/** Extra starting credits: every star from the missions before this one. */
export const starBonus = (stars: Stars, id: MissionId): number =>
  MISSIONS.slice(
    0,
    MISSIONS.findIndex((m) => m.id === id),
  ).reduce((n, m) => n + (stars[m.id] ?? 0), 0) * STAR_CREDITS;

export const missionName = (id: MissionId): string => SCENARIOS[id].name;
/** For tests: every fixed marker must be a place where the unit can stand. */
export const badSpots = (): string[] =>
  MISSIONS.flatMap((m) =>
    m.steps.filter((x) => x.spot && typeof x.spot !== 'function' && !onLand(x.spot)).map((x) => `${m.id} ${x.id}`),
  );
