// The game: the main menu over the map of India, placing units, the raid loop, the gun, and saving the result.
// Rules are in sim.ts, the map in world.ts, drawing in view.ts.
import { ambient, isMuted, play, setFrame, setIntensity, setMuted, unlock } from '../game/audio';
import { addTheatreRun, bestShield, initCareer, missionStars, onCareer, summary } from '../core/career';
import { lightOf, orderOf, readNews, readSeed, sortieOf, type Duty, type Sortie } from '../core/duty';
import { load, remove, save } from '../core/storage';
import { closeLayer, openLayer, openSheet, sheetOpen, swapLayer } from '../game/layers';
import {
  BUDGETS,
  CAP,
  FOG_BONUS,
  PACE,
  SCENARIOS,
  FRONT_IDS,
  THREATS,
  UNITS,
  UNIT_TYPES,
  airCall,
  canBuy,
  canScramble,
  cantPlace,
  cleared,
  costOf,
  endGun,
  endSortie,
  gunCalls,
  intel,
  nearestSpot,
  newGame,
  place,
  planOf,
  raidsIn,
  refund,
  repair,
  repairCost,
  roundsOf,
  scramble,
  sell,
  shield,
  startRaid,
  step,
  strike,
  strikeCost,
  strikeSaves,
  strikeSites,
  unitNear,
  type AirCall,
  type BudgetId,
  type FrontId,
  type GameEvent,
  type GunCall,
  type MissionId,
  type State,
  type UnitType,
} from './sim';
import {
  BRANCHES,
  POINT_XP,
  TECHS,
  TOTAL_COST,
  cantResearch,
  pointsFor,
  spent,
  techOf,
  toggleTech,
  validTech,
  type TechId,
} from './research';
import {
  FOG_STEPS,
  GOOD_SHIELD,
  MISSIONS,
  currentStep,
  missionOf,
  spotOf,
  starBonus,
  starList,
  starsFor,
  unlocked,
  type TutorialStep,
} from './campaign';
import { UNIT_COLOR, createView } from './view';
import { CITIES, at, landAt, ridgeAt, type Pt } from './world';
import * as planner from './bot';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STEP = 1 / 30;
const canvas = $<HTMLCanvasElement>('t-map');
const menu = $('t-menu');
const cityName = (id: string) => CITIES.find((c) => c.id === id)?.name ?? id;
const small = () => innerWidth <= 760 || innerHeight <= 460;
const fmt = (n: number) => n.toLocaleString('en-IN');

initCareer();
const view = createView(canvas);

// ---------- setup and saved game ----------
interface Prefs {
  front: string;
  budget: string;
  tips: boolean;
  fog: boolean;
  /** the fog tips have been shown */
  fogSeen: boolean;
}
const SAVE = 'theatre-game';
const prefs = load<Partial<Prefs>>('theatre', 1, {});
const isFront = (v: unknown): v is FrontId => FRONT_IDS.includes(v as FrontId);
const isMissionId = (v: unknown): v is MissionId => MISSIONS.some((m) => m.id === v);
const isBudget = (v: unknown): v is BudgetId => typeof v === 'string' && Object.keys(BUDGETS).includes(v);
let front: FrontId = isFront(prefs.front) ? prefs.front : 'west';
let budget: BudgetId = isBudget(prefs.budget) ? prefs.budget : 'standard';
let fog = prefs.fog === true;
let fogSeen = prefs.fogSeen === true;
const budgetKey = (b: BudgetId, f: boolean) => (f ? `${b}-fog` : b);
const points = () => pointsFor(summary().xp);
/** The chosen research, less anything the career can no longer pay for. */
const tech = (): TechId[] => validTech(load<unknown>('research', 1, []), points());
/** The first mission not yet won, or the last one. */
const nextMission = (): MissionId => (MISSIONS.find((m) => !missionStars()[m.id]) ?? MISSIONS[MISSIONS.length - 1]).id;
let mission: MissionId = nextMission();
/** What a new game would be. */
let tab: 'campaign' | 'free' = 'campaign';
const fresh = (seed: number): State =>
  tab === 'campaign'
    ? newGame(seed, mission, 'standard', starBonus(missionStars(), mission), { tech: tech() })
    : newGame(seed, front, budget, 0, { fog, tech: tech() });
/** "Play again" in the record brings the seed, so the same raids come once more. */
let linkSeed: number | null = null;
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;

/** The game as it stood before the last raid, so closing the page loses at most one raid. */
function savedGame(): State | null {
  const s = load<State | null>(SAVE, 1, null);
  if (
    !s ||
    !(isFront(s.scenario) || isMissionId(s.scenario)) ||
    !isBudget(s.budget) ||
    s.phase !== 'plan' ||
    !Array.isArray(s.units)
  )
    return null;
  if (!s.units.every((u) => u.type in UNITS)) return null;
  if (!(s.raid >= 1 && s.raid <= raidsIn(s.scenario))) return null;
  // games saved before there was fog or research
  s.fog = s.fog === true;
  s.free = s.free !== false;
  s.tech = validTech(s.tech, TOTAL_COST);
  s.gunDown ??= 0;
  s.airDown ??= 0;
  s.plotted = Array.isArray(s.plotted) ? s.plotted : [];
  s.struck ??= null;
  s.plan = planOf(s);
  return s;
}

let state: State = fresh(newSeed());
view.setFront(state);
type Mode = 'menu' | 'playing' | 'paused' | 'gun' | 'range' | 'over';
let mode: Mode = 'menu';
function setMode(m: Mode): void {
  mode = m;
  document.body.dataset.mode = m;
}
let speed = 1;
let acc = 0;
let last = 0;
let buying: UnitType | null = null;
let ghost: Pt | null = null;
let picked: number | null = null;
let aiming = false;
let striking = false; // the list of launch sites is open
let touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);
let bannerLeft = 0;
let dirty = true; // the panels need drawing again

// ---------- messages ----------
function banner(text: string, seconds = 2.4): void {
  $('t-banner').textContent = text;
  bannerLeft = seconds;
}
function feed(text: string, kind = ''): void {
  const li = document.createElement('li');
  li.textContent = text;
  li.className = kind;
  const list = $('t-feed');
  list.prepend(li);
  while (list.children.length > 5) list.lastElementChild?.remove();
  setTimeout(() => li.remove(), 5000);
}
function tip(text: string, bad = false): void {
  const el = $('t-tip');
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('bad', bad);
}

// ---------- menu ----------
function choices(
  box: HTMLElement,
  name: string,
  items: { id: string; name: string; about: string }[],
  cur: string,
): void {
  for (const i of items) {
    const l = document.createElement('label');
    l.className = 'choice';
    const input = document.createElement('input');
    Object.assign(input, { type: 'radio', name, value: i.id, checked: i.id === cur });
    const text = document.createElement('span'),
      b = document.createElement('b');
    b.textContent = i.name.toUpperCase();
    text.append(b, i.about);
    l.append(input, text);
    box.append(l);
  }
}
choices(
  $('t-fronts'),
  'front',
  FRONT_IDS.map((id) => ({
    id,
    name: SCENARIOS[id].name,
    about: `${SCENARIOS[id].about} XP ×${SCENARIOS[id].bonus}`,
  })),
  front,
);
choices(
  $('t-budgets'),
  'budget',
  [
    {
      id: 'generous',
      name: BUDGETS.generous.name,
      about: `A quarter more money, to learn with. XP ×${BUDGETS.generous.bonus}`,
    },
    { id: 'standard', name: BUDGETS.standard.name, about: 'The credits each front was planned for.' },
    { id: 'lean', name: BUDGETS.lean.name, about: `A fifth less money. XP ×${BUDGETS.lean.bonus}` },
  ],
  budget,
);

choices(
  $('t-pictures'),
  'picture',
  [
    { id: 'clear', name: 'Clear picture', about: 'You see every raider and what it is.' },
    {
      id: 'fog',
      name: 'Fog of war',
      about: `Unknown tracks, decoys and rough intel. XP ×${FOG_BONUS}`,
    },
  ],
  fog ? 'fog' : 'clear',
);

const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);

// ---------- research ----------
function drawLab(): void {
  const have = points(),
    mine = tech(),
    left = have - spent(mine),
    box = $('t-lab');
  text('t-nav-points', left ? `${left} point${left === 1 ? '' : 's'} to spend` : 'better units');
  if (page !== 'research') return;
  const focus = (document.activeElement as HTMLElement | null)?.dataset.tech;
  const intro = document.createElement('p');
  intro.textContent =
    `${left} point${left === 1 ? '' : 's'} to spend. ` +
    (have < TOTAL_COST ? `Next one at ${fmt((have + 1) * POINT_XP)} XP.` : 'You have earned them all.');
  const columns = BRANCHES.map((branch) => {
    const col = document.createElement('div'),
      h = document.createElement('h2');
    h.textContent = branch.toUpperCase();
    col.append(h);
    for (const t of TECHS.filter((x) => x.branch === branch)) {
      const on = mine.includes(t.id),
        why = on ? null : cantResearch(mine, t.id, have),
        b = document.createElement('button'),
        name = document.createElement('b'),
        cost = document.createElement('i'),
        note = document.createElement('small');
      b.type = 'button';
      b.className = 'tech';
      b.dataset.tech = t.id;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-disabled', String(!!why));
      cost.textContent = on ? '✓' : `${t.cost} pt`;
      name.append(t.name, cost);
      note.textContent = [t.fogOnly && 'Fog of war only', why].filter(Boolean).join(' · ');
      b.append(name, t.about, note);
      col.append(b);
    }
    return col;
  });
  box.replaceChildren(intro, ...columns);
  if (focus) box.querySelector<HTMLElement>(`[data-tech=${focus}]`)?.focus({ preventScroll: true });
}
$('t-lab').addEventListener('click', (e) => {
  const id = techOf((e.target as HTMLElement).closest<HTMLElement>('[data-tech]')?.dataset.tech)?.id;
  if (!id) return;
  const mine = tech(),
    next = toggleTech(mine, id, points());
  if (next.length === mine.length) return play('empty');
  save('research', 1, next);
  play('click');
  menuNote();
});

/** Draws the part of the menu that depends on the page, the mission and the career. */
function menuNote(): void {
  const stars = missionStars(),
    me = summary(),
    waiting = savedGame(),
    total = Object.values(stars).reduce((a, b) => a + b, 0);
  if (!unlocked(stars, mission)) mission = nextMission(); // another career may have been switched to
  for (const [name, value] of [
    ['front', front],
    ['budget', budget],
    ['picture', fog ? 'fog' : 'clear'],
  ])
    document.querySelector<HTMLInputElement>(`input[name=${name}][value=${value}]`)!.checked = true;
  for (const el of menu.querySelectorAll<HTMLElement>('[data-on]'))
    el.hidden = !el.dataset.on!.split(' ').includes(page);
  $('t-tips-opt').hidden = !(page === 'campaign' || page === 'paused' || (page === 'free' && fog && !fogSeen));
  drawLab();

  if (page === 'home') {
    const c = $('t-continue');
    c.hidden = !waiting;
    c.classList.toggle('go', !!waiting);
    menu.querySelector('[data-go=campaign]')!.classList.toggle('go', !waiting);
    if (waiting) c.querySelector('i')!.textContent = where(waiting);
    text('t-nav-stars', total ? `${total} of ${MISSIONS.length * 3} stars` : 'start here');
    text('t-nav-battles', me.battles ? `${fmt(me.battles)} battle${me.battles === 1 ? '' : 's'}` : 'rank and history');
  }
  for (const [i, m] of MISSIONS.entries()) {
    const input = document.querySelector<HTMLInputElement>(`input[name=mission][value=${m.id}]`)!,
      label = input.closest('label')!,
      open = unlocked(stars, m.id);
    input.disabled = !open;
    input.checked = m.id === mission;
    label.classList.toggle('locked', !open);
    const line = label.querySelector('.stars')!;
    line.textContent = open ? starText(stars[m.id] ?? 0) : `Win mission ${i} to open`;
    line.setAttribute('aria-label', open ? `${stars[m.id] ?? 0} of 3 stars` : line.textContent);
  }
  const notes: string[] = [];
  if (page === 'campaign') {
    const extra = starBonus(stars, mission);
    $('t-brief').textContent = missionOf(mission)!.briefing;
    notes.push(`Stars: win · ${GOOD_SHIELD}% shield · ${missionOf(mission)!.goal.toLowerCase()}.`);
    if (extra) notes.push(`Your stars bring ${extra} extra credits.`);
  } else if (page === 'free') {
    const best = bestShield(front, budgetKey(budget, fog));
    if (best) notes.push(`Your best here: ${best}% shield.`);
  }
  if (waiting && (page === 'campaign' || page === 'free')) notes.push(`This gives up your game: ${where(waiting)}.`);
  $('t-best').textContent = notes.join(' ');
  fitMenu();
}
const where = (s: State) => `${SCENARIOS[s.scenario].name}, raid ${s.raid} of ${raidsIn(s.scenario)}`;
choices(
  $('t-missions'),
  'mission',
  MISSIONS.map((m, i) => ({ id: m.id, name: `${i + 1}. ${SCENARIOS[m.id].name}`, about: SCENARIOS[m.id].about })),
  mission,
);
for (const span of document.querySelectorAll('#t-missions label > span')) {
  const line = document.createElement('div');
  line.className = 'stars';
  span.append(line);
}
/** Shows the chosen front on the map beside the menu. */
function preview(): void {
  linkSeed = null;
  state = fresh(state.seed);
  view.setFront(state);
  dirty = true;
  menuNote();
}
menu.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.name === 'front' && isFront(el.value)) front = el.value;
  else if (el.name === 'budget' && isBudget(el.value)) budget = el.value;
  else if (el.name === 'picture') fog = el.value === 'fog';
  else if (el.name === 'mission' && isMissionId(el.value)) mission = el.value;
  else return;
  preview();
});

type Page = 'home' | 'campaign' | 'free' | 'research' | 'training' | 'paused' | 'over';
let page: Page = 'home';
const TITLES = {
  home: 'ABHEDYA',
  campaign: 'CAMPAIGN',
  free: 'FREE PLAY',
  research: 'RESEARCH',
  training: 'TRAINING',
  paused: 'PAUSED',
};
/** The map keeps clear of the menu: beside it on a wide screen, above it on a phone. */
function fitMenu(): void {
  if (mode !== 'menu' && mode !== 'over') return view.setRoom(null);
  const r = menu.getBoundingClientRect();
  view.setRoom(
    r.width < innerWidth * 0.6
      ? [20, 30, 20, r.right + 50]
      : [12, 12, Math.min(innerHeight - r.top + 8, innerHeight * 0.75), 12],
  );
}
function openPage(p: Page, title = p === 'over' ? '' : TITLES[p], body = ''): void {
  page = p;
  $('t-title').textContent = title;
  $('t-text').textContent = body;
  $('t-stars').hidden = true;
  menu.hidden = false;
  menu.scrollTop = 0;
  menu.dataset.page = p;
  if (p === 'home' || p === 'research' || p === 'training') {
    view.setLight('night');
    view.setFront(null);
    menuNote();
  } else if (p === 'campaign' || p === 'free') {
    tab = p;
    $('t-start').textContent = '▶ START';
    preview();
  } else menuNote();
  const first = {
    home: '.nav.go',
    campaign: '#t-start',
    free: '#t-start',
    research: '#t-back',
    training: '#t-train .nav',
    paused: '#t-resume',
    over: '#t-start',
  };
  menu.querySelector<HTMLElement>(first[p])?.focus({ preventScroll: true });
}
/** A page under the main menu; Back returns to it. */
function goTo(p: 'campaign' | 'free' | 'research' | 'training'): void {
  openPage(p);
  openLayer(() => openPage('home'));
}
$('t-back').addEventListener('click', () => {
  closeLayer();
  openPage('home');
});
$('t-nav').addEventListener('click', (e) => {
  const go = (e.target as Element).closest<HTMLElement>('[data-go]')?.dataset.go;
  if (!go) return;
  play('click');
  if (go === 'continue') {
    const s = savedGame();
    if (s) begin(s);
  } else if (go === 'armory' || go === 'career') openSheet(go);
  else goTo(go as 'campaign' | 'free' | 'research' | 'training');
});

const savePrefs = () => save('theatre', 1, { front, budget, tips, fog, fogSeen } satisfies Prefs);
/** Points the menu at the game being played, so that what it offers next follows from it. */
function follow(s: State): void {
  if (isMissionId(s.scenario)) {
    tab = 'campaign';
    mission = s.scenario;
  } else {
    tab = 'free';
    front = s.scenario;
    budget = s.budget;
    fog = s.fog;
  }
}
function begin(s: State): void {
  unlock();
  state = s;
  follow(s);
  read.clear();
  if (fogSeen) for (const x of FOG_STEPS) read.add(x.id);
  savePrefs();
  for (const b of document.querySelectorAll<HTMLElement>('.card'))
    b.hidden = !canBuy(s.scenario, b.dataset.unit as UnitType);
  $('t-feed').textContent = '';
  choose(null);
  picked = null;
  aiming = striking = false;
  menu.hidden = true;
  // a game takes the place of the menu page it was started from; Back pauses it
  if (page === 'home') openLayer(back);
  else swapLayer(back);
  setMode('playing');
  view.setRoom(null);
  view.setFront(state);
  planPhase();
  banner(`${SCENARIOS[s.scenario].name.toUpperCase()} · PLACE YOUR UNITS`);
  canvas.focus({ preventScroll: true });
}
$('t-start').addEventListener('click', () => {
  const seed = linkSeed ?? newSeed();
  linkSeed = null;
  begin(fresh(seed));
});
function resume(): void {
  if (mode !== 'paused') return;
  menu.hidden = true;
  setMode('playing');
  last = performance.now();
  if (state.phase === 'raid') ambient(true);
  canvas.focus({ preventScroll: true });
}
$('t-resume').addEventListener('click', resume);
function pause(): void {
  if (mode !== 'playing') return;
  setMode('paused');
  ambient(false);
  openPage(
    'paused',
    undefined,
    `${where(state)}.${state.phase === 'raid' ? ' Leaving now starts this raid over next time.' : ' Your game is saved.'}`,
  );
}
$('t-pause').addEventListener('click', pause);
/** The browser's Back: pauses a game, and leaves one that is paused or over. */
function back(): void {
  if (mode === 'playing') {
    pause();
    openLayer(back);
  } else goHome();
}
function goHome(): void {
  for (const q of SEATS) dropSeat(q);
  closeAlert();
  aiming = striking = false;
  picked = null;
  setMode('menu');
  document.body.dataset.phase = 'plan';
  openPage('home');
}
$('t-quit').addEventListener('click', () => {
  closeLayer();
  goHome();
});
document.addEventListener(
  'visibilitychange',
  () => document.hidden && mode === 'playing' && state.phase === 'raid' && pause(),
);
const mute = $<HTMLInputElement>('t-mute');
mute.checked = isMuted();
mute.addEventListener('change', () => setMuted(mute.checked));

// ---------- tutorial ----------
let tips = prefs.tips !== false;
const read = new Set<string>(); // tips the player has pressed GOT IT on
let tipNow: TutorialStep | null = null;
const tipsBox = $<HTMLInputElement>('t-tips');
tipsBox.checked = tips;
function setTips(on: boolean): void {
  tips = tipsBox.checked = on;
  savePrefs();
}
tipsBox.addEventListener('change', () => setTips(tipsBox.checked));
$('t-coach-ok').addEventListener('click', () => {
  if (tipNow) read.add(tipNow.id);
  canvas.focus({ preventScroll: true });
});
$('t-coach-off').addEventListener('click', () => {
  setTips(false);
  feed('Tips are off. Turn them on again in the menu.');
});
function coach(): void {
  const next = tips && mode === 'playing' ? currentStep(state, read) : null;
  if (next === tipNow) return;
  tipNow = next;
  dirty = true; // the take-over card makes room for a tip, and comes back after it
  $('t-coach').hidden = !next;
  if (next) {
    text('t-coach-text', next.text);
    // steps that wait for an action can still be skipped
    text('t-coach-ok', next.done ? 'SKIP' : 'GOT IT');
    play('click');
  }
  for (const el of document.querySelectorAll('.lit')) el.classList.remove('lit');
  if (next?.unit) {
    const card = document.querySelector<HTMLElement>(`.card[data-unit=${next.unit}]`)!;
    card.classList.add('lit');
    $('t-shop').scrollTo({ left: card.offsetLeft - 20 });
  }
  if (next?.button) $(`t-${next.button}`).classList.add('lit');
  // on a small screen the panel can lie over the very place it talks about
  const spot = next && spotOf(next, state);
  if (spot) {
    const box = $('t-coach').getBoundingClientRect(),
      p = view.toScreen(spot);
    if (p.x > box.left - 20 && p.x < box.right + 20 && p.y > box.top - 20 && p.y < box.bottom + 45)
      view.pan(0, box.bottom + 60 - p.y);
  }
}

// ---------- planning ----------
function planPhase(): void {
  document.body.dataset.phase = 'plan';
  setIntensity(0);
  ambient(false);
  save(SAVE, 1, state);
  dirty = true;
}
function changed(): void {
  save(SAVE, 1, state);
  dirty = true;
}

const LIFT = 56; // a dragged marker floats this far above the finger, or the finger would hide it
let dropped = -1e9; // when a unit was last dragged off its card
/** Touch: pull a unit off its card, up onto the map, and let go where it should stand. */
function dragCard(card: HTMLElement, type: UnitType): void {
  let from: Pt | null = null,
    out = false;
  const done = (e: PointerEvent) => {
    if (out) {
      dropped = performance.now();
      const over = e.type === 'pointerup' && e.clientY < $('t-bottom').getBoundingClientRect().top;
      if (over) tryPlace();
      choose(null); // back on the cards, or nowhere to stand: nothing was bought
    }
    from = null;
    out = false;
  };
  card.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && mode === 'playing') from = { x: e.clientX, y: e.clientY };
  });
  card.addEventListener('pointermove', (e) => {
    if (!from) return;
    if (!out && from.y - e.clientY > 14) {
      ghost = null;
      choose(type);
      out = buying === type;
      if (!out) from = null;
    }
    if (out) ghost = view.toWorld(e.clientX, e.clientY - LIFT);
  });
  card.addEventListener('pointerup', done);
  card.addEventListener('pointercancel', done);
}

for (const [i, t] of UNIT_TYPES.entries()) {
  const u = UNITS[t],
    b = document.createElement('button');
  b.type = 'button';
  b.className = 'card';
  b.dataset.unit = t;
  b.style.setProperty('--c', UNIT_COLOR[t]);
  b.title = `${u.name} (${i + 1}): ${u.about}`;
  b.innerHTML = `<b>${u.short}<i>${u.cost}</i></b><span>${u.about}</span>`;
  b.addEventListener('click', () => {
    if (performance.now() - dropped > 400) choose(buying === t ? null : t); // not the click that ends a drag
  });
  dragCard(b, t);
  $('t-shop').append(b);
}

function choose(t: UnitType | null): void {
  buying = t && state.phase === 'plan' && canBuy(state.scenario, t) && state.credits >= costOf(state, t) ? t : null;
  if (buying) picked = null;
  // touch and keyboard start from the middle of the map; the mouse brings its own place
  ghost = buying ? (ghost ?? view.middle()) : null;
  dirty = true;
}

function tryPlace(): void {
  if (!buying || !ghost) return;
  const type = buying;
  if (touch) ghost = nearestSpot(state, type, ghost) ?? ghost; // a finger is not that exact
  const why = cantPlace(state, type, ghost);
  if (why) {
    play('empty');
    tip(why, true);
    return;
  }
  place(state, type, ghost);
  play('thud', { vol: 0.7 });
  if (touch) feed(`${UNITS[type].name} placed`, 'good');
  // on touch the marker would be left lying on the new unit, so put it away
  if (touch || cantPlace(state, type, { x: -999, y: -999 }) === 'Not enough credits') choose(null);
  changed();
}

function go(): void {
  if (mode !== 'playing' || state.phase !== 'plan') return;
  save(SAVE, 1, state); // a reload goes back to just before this raid
  choose(null);
  picked = null;
  striking = false;
  if (small()) $<HTMLDetailsElement>('t-intel').open = false;
  startRaid(state);
  if (!speed) speed = 1; // left paused in an earlier game
  document.body.dataset.phase = 'raid';
  acc = 0;
  called.clear();
  askedAir = false;
  closeAlert();
  if (state.plan.some((x) => x.type === 'drone')) standBy(GUN_SEAT);
  play('alarm');
  ambient(true);
  banner(`RAID ${state.raid} INBOUND`);
  dirty = true;
}
$('t-go').addEventListener('click', go);
$('t-place').addEventListener('click', tryPlace);
$('t-cancel').addEventListener('click', () => {
  choose(null);
  aiming = false;
});
function aimCap(byKey = false): void {
  if (mode !== 'playing' || !canScramble(state)) return;
  aiming = !aiming;
  ghost = aiming && byKey ? view.middle() : null; // the mouse and a finger bring their own place
  if (aiming) standBy(JET_SEAT); // it has time to load while the player picks the place
  dirty = true;
}
/** Sends the patrol to a place. */
function sendCap(p: Pt): void {
  aiming = false;
  ghost = null;
  dirty = true;
  if (!scramble(state, p)) return;
  play('act', { k: 'cap' });
  if (!airCall(state)) feed('Fighters on their way. Nothing in sight for them yet');
}
$('t-cap').addEventListener('click', () => (state.cap ? takeOver('fly') : aimCap()));
function flipRule(): void {
  if (!state.fog || mode !== 'playing') return;
  state.free = !state.free;
  play('click');
  dirty = true;
}
$('t-rule').addEventListener('click', flipRule);

// ---------- strike back ----------
/** Opens or closes the list of launch sites that can be hit. */
function showSites(): void {
  if (mode !== 'playing' || !strikeSites(state).length) return;
  striking = !striking;
  choose(null);
  picked = null;
  dirty = true;
}
$('t-strike').addEventListener('click', showSites);
function hitSite(id: string): void {
  const site = strikeSites(state).find((a) => a.id === id),
    fewer = strikeSaves(state, id);
  if (!site || !strike(state, id)) return play('empty');
  striking = false;
  const near = [...state.cities].map((c) => cityPos(c.id)).sort((a, b) => far(a, site.from) - far(b, site.from))[0];
  view.salvo(near, site.from);
  play('strike', { x: 500 });
  setTimeout(() => play('impact', { x: 500 }), 1100);
  banner(`${site.name.toUpperCase()} HIT · ${state.fog ? 'FEWER' : `${fewer} FEWER`} COMING`, 3);
}
const cityPos = (id: string) => CITIES.find((c) => c.id === id)!.pos;
const far = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- fight by hand: the gun or the counter-drone kit of a city, and the cockpit ----------
type Hand = 'aa' | 'cuav' | 'fly';
let offers: GunCall[] = []; // cities the player could defend by hand now
let sortie: AirCall | null = null; // what the patrol in the air would meet
let alert: { kind: 'gun'; city: string } | { kind: 'air' } | null = null; // the question on the screen
const called = new Set<string>(); // cities whose swarm the player has been told about this raid
let askedAir = false; // the same for the patrol in the air
let think = 0; // seconds of slow motion left to decide in
const THINK = { seconds: 7, pace: 0.08 };

function ask(next: NonNullable<typeof alert>): void {
  alert = next;
  if (speed > 1) speed = 1;
  think = THINK.seconds;
  play('alarm');
  panels();
  // the card must not lie over the place it is about
  const spot = next.kind === 'gun' ? cityPos(next.city) : state.cap?.at,
    p = spot && view.toScreen(spot),
    top = $('t-alert').getBoundingClientRect().top;
  if (p && p.y > top - 50) view.pan(0, top - 50 - p.y);
}
/** Looks for a fight the player could take over, and says so once for each city and each patrol. */
function watchHands(): void {
  // a pause, or a tip that holds the raid, leaves the question as it was
  if (mode === 'paused' || (mode === 'playing' && held())) return;
  const key = () => [offers.map((o) => o.city + o.drones.length), sortie?.bogeys.length].join(),
    was = key(),
    free = mode === 'playing';
  offers = free ? gunCalls(state) : [];
  sortie = free ? airCall(state) : null;
  if (!state.cap) askedAir = false;
  if (key() !== was) dirty = true;
  // the question goes when there is nothing left to decide
  if (alert && !(alert.kind === 'air' ? sortie : offers.some((o) => o.city === (alert as { city: string }).city)))
    closeAlert();
  if (alert && think > 0) return; // one at a time
  if (sortie && !askedAir) {
    askedAir = true;
    return ask({ kind: 'air' });
  }
  const swarm = offers.find((o) => !called.has(o.city) && o.drones.length > 2);
  if (!swarm) return;
  called.add(swarm.city);
  ask({ kind: 'gun', city: swarm.city });
}
/** A tip has stopped the raid, and is about something else than taking over. */
const held = () => !!tipNow?.hold && tipNow.button !== 'take';
function closeAlert(): void {
  alert = null;
  think = 0;
  dirty = true;
}
/** "Leave it to them": no more questions this raid, but the buttons and the markers stay. */
function leaveIt(): void {
  if (alert?.kind === 'gun') for (const c of state.cities) called.add(c.id);
  closeAlert();
}
function alertCard(): void {
  const box = $('t-alert');
  box.hidden = !alert || mode !== 'playing' || held();
  if (!alert) return;
  box.dataset.kind = alert.kind;
  const leave = box.querySelector('[data-do=leave]')!;
  if (alert.kind === 'gun') {
    const { city } = alert,
      n = offers.find((o) => o.city === city)?.drones.length ?? 0;
    // in fog, how many are coming stays a guess
    text(
      't-alert-title',
      `${state.fog ? 'DRONES' : `${n} DRONE${n === 1 ? '' : 'S'}`} CLOSING ON ${cityName(city).toUpperCase()}`,
    );
    text('t-alert-text', 'Defend it yourself? The raid waits for you.');
    leave.textContent = 'LEAVE IT TO THE CREWS';
  } else {
    const n = sortie?.bogeys.length ?? 0;
    text('t-alert-title', `FIGHTERS AIRBORNE · ${n} BOGEY${n === 1 ? '' : 'S'} AHEAD`);
    text('t-alert-text', 'Take command of the lead jet? The raid waits for you.');
    leave.textContent = 'LEAVE IT TO THE PILOTS';
  }
}
$('t-alert').addEventListener('click', (e) => {
  const what = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
  if (!what) return;
  if (what === 'leave') {
    leaveIt();
    play('click');
    canvas.focus({ preventScroll: true });
  } else takeOver(what as Hand);
});

// Each 3D view lives in a frame of its own behind the map, loaded ahead of time so that taking over is instant.
interface Seat {
  page: string;
  title: string;
  wait: string;
  frame: HTMLIFrameElement | null;
  ready: boolean;
}
const GUN_SEAT: Seat = { page: 'gunner', title: 'The gun', wait: 'Climbing into the gun…', frame: null, ready: false };
const JET_SEAT: Seat = {
  page: 'fighter',
  title: 'The cockpit',
  wait: 'Strapping into the cockpit…',
  frame: null,
  ready: false,
};
const SEATS = [GUN_SEAT, JET_SEAT];
const seatBox = $('t-gun');
let seat: Seat | null = null; // the one the player is in
let fight: { drones: GunCall; role: 'aa' | 'cuav' } | { air: AirCall } | null = null;
function loadSeat(q: Seat, query: string): void {
  dropSeat(q);
  q.frame = document.createElement('iframe');
  q.frame.title = q.title;
  q.frame.allow = 'fullscreen; gamepad';
  q.frame.src = `./${q.page}.html?${query}`;
  seatBox.append(q.frame);
}
function dropSeat(q: Seat): void {
  q.frame?.remove();
  q.frame = null;
  q.ready = false;
}
const standBy = (q: Seat) => void (q.frame ?? loadSeat(q, 'standby'));

/** Shows a 3D view over the map, or the map again; the map dives towards the place, or comes back from it. */
function showSeat(q: Seat | null, place?: Pt): void {
  seat = q;
  const p = place && view.toScreen(place);
  if (p) canvas.style.transformOrigin = `${p.x}px ${p.y}px`;
  for (const x of SEATS) x.frame?.classList.toggle('on', x === q);
  if (q) text('t-gun-text', q.wait);
  document.body.classList.toggle('in-gun', !!q);
  for (const el of seatBox.parentElement!.children) if (el !== seatBox) (el as HTMLElement).inert = !!q;
  if (q) (q.ready ? q.frame! : $('t-gun-back')).focus();
  else canvas.focus({ preventScroll: true });
}
const seedNow = () => (state.seed + state.raid * 7919 + state.down) >>> 1;
function sendOrder(): void {
  if (!fight || !seat?.ready) return;
  seat.frame!.focus();
  const order =
    'air' in fight
      ? sortieOf(sortieFor(fight.air), isMuted())
      : orderOf(
          {
            drones: fight.drones.drones.length,
            raid: state.raid,
            seed: seedNow(),
            place: cityName(fight.drones.city),
            site: siteFor(fight.drones),
            time: lightOf(state.raid),
            role: fight.role,
          },
          isMuted(),
        );
  seat.frame!.contentWindow!.postMessage(order, location.origin);
}
function siteFor(call: GunCall): Duty['site'] {
  const pos = call.unit?.pos ?? cityPos(call.city);
  return ridgeAt(pos) ? 'mountain' : landAt(pos) === 'desert' ? 'outpost' : 'rooftop';
}
function sortieFor(call: AirCall): Sortie {
  const home = cityPos(call.city),
    n = call.bogeys.length,
    dx = call.bogeys.reduce((v, t) => v + t.pos.x, 0) / n - home.x,
    dy = call.bogeys.reduce((v, t) => v + t.pos.y, 0) / n - home.y;
  return {
    bogeys: call.bogeys.map((t) => (t.type === 'hunter' || t.type === 'ballistic' ? 'jet' : t.type)),
    raid: state.raid,
    seed: seedNow(),
    place: cityName(call.city),
    land: landAt(state.cap?.at ?? home),
    time: lightOf(state.raid),
    arms: call.missiles,
    course: (Math.round((Math.atan2(dx, -dy) * 180) / Math.PI) + 360) % 360,
  };
}
/** The player takes over: the raid waits, and the 3D view opens where the fight is. */
function takeOver(as: Hand): void {
  if (mode !== 'playing') return;
  const city = alert?.kind === 'gun' ? alert.city : null,
    drones = offers.find((o) => o.city === city) ?? offers[0];
  if (as === 'fly' ? !sortie : !drones) return play('empty');
  if (tipNow?.button === 'take' && as !== 'fly') read.add(tipNow.id);
  fight = as === 'fly' ? { air: sortie! } : { drones, role: as };
  fingers.clear(); // the frame takes over, so a finger still down would never be seen lifting
  closeAlert();
  aiming = false;
  ghost = null;
  setMode('gun');
  ambient(false);
  const q = as === 'fly' ? JET_SEAT : GUN_SEAT;
  standBy(q);
  showSeat(q, as === 'fly' ? state.cap!.pos : cityPos(drones.city));
  openLayer(stopFight);
  sendOrder();
}
/** Back was pressed in the 3D view: it answers with what the player did so far. */
function stopFight(): void {
  openLayer(stopFight); // comeBack closes it
  if (seat?.ready) seat.frame!.contentWindow!.postMessage({ abhedya: 'gun-stop' }, location.origin);
  else comeBack(() => []);
}
/** Back on the map, with what the player did there. */
function comeBack(result: () => GameEvent[], said = ''): void {
  if (mode !== 'gun' || !fight) return;
  setMode('playing');
  showSeat(null);
  closeLayer();
  last = performance.now();
  ambient(true);
  dirty = true;
  let hurt = 0,
    where = '';
  const events = result();
  fight = null;
  for (const e of events) {
    if (e.type === 'kill') view.blast(e.pos, e.threat);
    else if (e.type === 'leak') {
      view.mark(e.pos, '#ff2a6d', 34);
      hurt += e.damage;
      where = cityName(e.city);
    }
  }
  if (events.length) play(hurt ? 'leakBig' : 'kill', { x: 500 });
  if (hurt) feed(`${where} hit −${hurt}%`, 'bad');
  if (said) banner(said);
}
const score = (down: number, passed: number) =>
  down || passed ? `YOU STOPPED ${down}${passed ? ` · ${passed} GOT THROUGH` : ''}` : '';
$('t-take').addEventListener('click', () => takeOver('aa'));
$('t-kit').addEventListener('click', () => takeOver('cuav'));
$('t-gun-back').addEventListener('click', () => (mode === 'range' ? leaveRange() : comeBack(() => [])));

/** Training: the same gun, kit or cockpit, with fights of its own, from the main menu. */
function openRange(q: Seat, query: string): void {
  unlock();
  const inside = page === 'training';
  setMode('range');
  loadSeat(q, query);
  showSeat(q);
  if (inside) swapLayer(closeRange);
  else openLayer(closeRange);
}
function closeRange(): void {
  if (mode !== 'range') return;
  showSeat(null);
  goHome();
}
function leaveRange(): void {
  closeLayer();
  closeRange();
}
$('t-train').addEventListener('click', (e) => {
  const what = (e.target as Element).closest<HTMLElement>('[data-train]')?.dataset.train;
  if (!what) return;
  play('click');
  if (what === 'fighter') openRange(JET_SEAT, 'training');
  else openRange(GUN_SEAT, `range&role=${what}`);
});
addEventListener('message', (e) => {
  const q = SEATS.find((x) => x.frame && x.frame.contentWindow === e.source);
  if (!q || e.origin !== location.origin) return;
  const news = readNews(e.data);
  if (!news) return;
  if (news.abhedya === 'gun-ready') {
    q.ready = true;
    q.frame!.classList.add('ready');
    if (q !== seat) return;
    if (mode === 'gun') sendOrder();
    else if (mode === 'range') q.frame!.focus();
    return;
  }
  if (q !== seat) return;
  setMuted(news.muted);
  mute.checked = news.muted;
  if (news.abhedya === 'gun-exit') return leaveRange();
  const now = fight;
  if (!now) return;
  if (!news.fought) comeBack(() => []);
  else if (news.abhedya === 'air-done' && 'air' in now) {
    comeBack(
      () => endSortie(state, now.air, { ...news, missiles: news.arms }),
      news.lost ? `YOU EJECTED · ${news.down.length} SHOT DOWN` : score(news.down.length, news.passed.length),
    );
  } else if (news.abhedya === 'gun-done' && 'drones' in now)
    comeBack(() => endGun(state, now.drones, news.down, news.passed), score(news.down, news.passed));
});
$('t-speed').addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).dataset.speed;
  if (v === undefined) return;
  speed = Number(v);
  think = 0;
  dirty = true;
});
$('t-zoom').addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).dataset.zoom;
  if (v !== undefined) view.zoomAt(Number(v));
});

// ---------- mouse, touch and pen ----------
const fingers = new Map<number, Pt>();
let moved = 0;
const slop = () => (touch ? 14 : 6); // a tap may wobble this many pixels
let grab: Pt | null = null; // where the finger held the ghost, relative to it
/** The launch site or the mission under a tap, if any. */
const siteAt = (x: number, y: number) => strikeSites(state).find((a) => far(view.toScreen(a.from), { x, y }) < 26);
/** The city under a tap that could be defended by hand. */
const swarmAt = (x: number, y: number) => offers.find((o) => far(view.toScreen(cityPos(o.city)), { x, y }) < 34)?.city;
const near = (x: number, y: number) => unitNear(state, view.toWorld(x, y), 16 / view.scale());

addEventListener(
  'pointerdown',
  (e) => {
    touch = e.pointerType !== 'mouse';
    document.body.classList.toggle('touch', touch);
  },
  true,
);
// on the main menu, a mission can be picked straight from the map
canvas.addEventListener('click', (e) => {
  if (mode !== 'menu' || page !== 'home') return;
  const pin = pins().find((p) => far(view.toScreen(p.pos), { x: e.clientX, y: e.clientY }) < 34);
  if (!pin || pin.locked) return;
  play('click');
  mission = pin.id;
  goTo('campaign');
});
canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'playing') return;
  if (e.button === 2) return;
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* a made-up pointer in tests */
  }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 1) {
    moved = 0;
    const p = ghost && view.toScreen(ghost);
    // on touch the marker moves only when it is itself dragged, so the map can still be moved
    grab =
      touch && p && Math.hypot(p.x - e.clientX, p.y - e.clientY) < 56
        ? { x: p.x - e.clientX, y: p.y - e.clientY }
        : null;
  }
});
canvas.addEventListener('pointermove', (e) => {
  const was = fingers.get(e.pointerId);
  if (e.pointerType === 'mouse' && (buying || aiming)) ghost = view.toWorld(e.clientX, e.clientY);
  if (!was) return;
  const dx = e.clientX - was.x,
    dy = e.clientY - was.y;
  if (fingers.size >= 2) {
    const other = [...fingers].find(([id]) => id !== e.pointerId)![1];
    const f =
      Math.hypot(e.clientX - other.x, e.clientY - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
    view.pan(dx / 2, dy / 2);
    view.zoomAt(f || 1, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2);
    moved = 99;
  } else {
    moved += Math.hypot(dx, dy);
    if (moved > slop() && grab) {
      grab.y = Math.max(Math.min(grab.y, -LIFT), grab.y - Math.hypot(dx, dy)); // rises out from under the finger
      ghost = view.toWorld(e.clientX + grab.x, e.clientY + grab.y);
    } else if (moved > slop()) view.pan(dx, dy);
  }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dirty = true;
});
function up(e: PointerEvent): void {
  if (!fingers.delete(e.pointerId) || e.type === 'pointercancel' || moved > slop() || mode !== 'playing') return;
  const p = view.toWorld(e.clientX, e.clientY);
  if (aiming) sendCap(p);
  else if (buying) {
    if (!grab) ghost = touch ? (nearestSpot(state, buying, p) ?? p) : p;
    if (!touch || grab) tryPlace(); // a tap on the marker itself places it
  } else if (state.phase === 'raid' && swarmAt(e.clientX, e.clientY))
    ask({ kind: 'gun', city: swarmAt(e.clientX, e.clientY)! });
  else {
    picked = near(e.clientX, e.clientY)?.id ?? null;
    striking = picked === null && !!siteAt(e.clientX, e.clientY);
    if (picked !== null || striking) play('click');
  }
  dirty = true;
}
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', up);
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  choose(null);
  aiming = false;
});
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    view.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
  },
  { passive: false },
);

// ---------- keyboard ----------
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && !sheetOpen() && !document.querySelector('dialog[open]')) {
    if (mode === 'paused') return resume();
    if (mode === 'menu' && page !== 'home') return $('t-back').click();
  }
  if (mode !== 'playing') return;
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  const onButton = e.target instanceof HTMLButtonElement;
  if (/^[1-6]$/.test(e.key) && state.phase === 'plan') {
    choose(UNIT_TYPES[Number(e.key) - 1]);
    canvas.focus({ preventScroll: true });
  } else if (arrow) {
    const d = (e.shiftKey ? 30 : 8) / view.scale();
    if ((buying || aiming) && ghost) ghost = { x: ghost.x + arrow[0] * d, y: ghost.y + arrow[1] * d };
    else view.pan(-arrow[0] * 40, -arrow[1] * 40);
    dirty = true;
  } else if (e.key === 'Enter' && !onButton && buying) tryPlace();
  else if (e.key === 'Enter' && !onButton && aiming && ghost) sendCap(ghost);
  else if (e.key === 'Escape') {
    if (alert) leaveIt();
    else if (buying || aiming || striking || picked !== null) {
      choose(null);
      aiming = striking = false;
      picked = null;
    } else pause();
  } else if (e.key === ' ' && !onButton && state.phase === 'raid') {
    speed = speed ? 0 : 1;
    think = 0;
  } else if (e.key === 'f' || e.key === 'F') {
    aimCap(true);
    canvas.focus({ preventScroll: true }); // or Enter would press the button that was used last
  } else if (e.key === 'v' || e.key === 'V') takeOver('fly');
  else if (e.key === 'c' || e.key === 'C') takeOver('cuav');
  else if (e.key === 'r' || e.key === 'R') flipRule();
  else if (e.key === 'g' || e.key === 'G') takeOver('aa');
  else if (e.key === 'b' || e.key === 'B') showSites();
  else return;
  e.preventDefault();
  dirty = true;
});

// ---------- what happened in a step ----------
function react(e: GameEvent): void {
  const x = (p: Pt) => Math.max(0, Math.min(1000, (view.toScreen(p).x / Math.max(1, canvas.clientWidth)) * 1000));
  switch (e.type) {
    case 'shot':
      play(e.by === 'short' ? 'gun' : e.by === 'cap' ? 'aam' : e.by === 'bmd' ? 'launchBig' : 'launch', {
        x: x(e.pos),
      });
      if (picked !== null) dirty = true; // its card counts the rounds
      break;
    case 'kill':
      view.blast(e.pos, e.threat);
      if (picked !== null) dirty = true;
      if (e.threat === 'decoy') feed('That was a decoy');
      play(e.threat === 'drone' ? 'killDrone' : e.threat === 'ballistic' ? 'killBig' : 'kill', { x: x(e.pos) });
      break;
    case 'miss':
      view.mark(e.pos, '#94a3b8', 7);
      break;
    case 'leak':
      view.mark(e.pos, '#ff2a6d', 34);
      play(e.threat === 'drone' ? 'leak' : 'leakBig', { x: x(e.pos) });
      feed(`${cityName(e.city)} hit −${e.damage}%`, 'bad');
      dirty = true;
      break;
    case 'out':
      view.mark(e.pos, '#ff9f1c', 30);
      play('damage', { x: x(e.pos) });
      feed(`${UNITS[e.unit].name} knocked out`, 'bad');
      dirty = true;
      break;
    case 'empty':
      play('empty', { x: x(e.pos) });
      feed(`${UNITS[e.unit].name} out of rounds`, 'bad');
      break;
    case 'raidOver':
      aiming = false;
      ghost = null;
      play('stage', { k: String(e.raid % 4) });
      banner(`RAID ${e.raid} BEATEN · +${e.income} CREDITS`, 3.2);
      if (e.clean) feed('Nothing got through: 15% extra', 'good');
      if (e.traced) feed(`Launch sites traced: strike back before raid ${e.raid + 1}`, 'good');
      if (state.units.some((u) => u.out)) feed('Tap a crossed-out unit to repair it', 'bad');
      if (state.fog && e.raid === 2 && !fogSeen) {
        fogSeen = true;
        savePrefs();
      }
      planPhase();
      break;
    case 'over':
      end(e.won);
      break;
  }
}

const byHand = () => {
  const did = [
    state.gunDown && `${state.gunDown} from the ground`,
    state.airDown && `${state.airDown} from the cockpit`,
  ].filter(Boolean);
  return did.length ? `You stopped ${did.join(' and ')} yourself. ` : '';
};
function end(won: boolean): void {
  closeAlert();
  setMode('over');
  aiming = striking = false;
  ghost = null;
  ambient(false);
  remove(SAVE);
  document.body.dataset.phase = 'over';
  const pct = shield(state),
    m = missionOf(state.scenario),
    stars = m && starsFor(m, state),
    raid = state.raid,
    had = points();
  const res = addTheatreRun({
    seed: state.seed,
    front: state.scenario,
    frontName: SCENARIOS[state.scenario].name,
    budget: budgetKey(state.budget, state.fog),
    budgetName:
      stars === undefined ? BUDGETS[state.budget].name + (state.fog ? ' · fog of war' : '') : `${stars} of 3 stars`,
    won,
    cleared: cleared(state),
    shield: pct,
    down: state.down,
    passed: state.passed,
    shots: state.fired,
    bonus: SCENARIOS[state.scenario].bonus * BUDGETS[state.budget].bonus * (state.fog ? FOG_BONUS : 1),
    stars,
  });
  play(won ? 'win' : 'lose');
  const gained = points() - had;
  const facts =
    `Shield ${pct}%${res.newBest ? ', a new best' : ''}. ${state.down} stopped, ${state.passed} got through. ` +
    `${byHand()}+${res.run.xp} XP · ${res.rank.name}${res.rankUp ? ' (rank up!)' : ''}.` +
    (gained ? ` ${gained} new research point${gained === 1 ? '' : 's'}.` : '');
  if (!m)
    return showEnd(
      won ? `THE SHIELD HELD · GRADE ${res.run.defence}` : `DEFENCE FAILED IN RAID ${raid}`,
      facts,
      '▶ PLAY AGAIN',
    );

  const i = MISSIONS.indexOf(m),
    next = won ? MISSIONS[i + 1] : undefined;
  if (next) mission = next.id;
  showEnd(
    won ? (next ? `MISSION ${i + 1} WON` : 'CAMPAIGN WON') : `MISSION ${i + 1} LOST IN RAID ${raid}`,
    `${won ? m.won : m.lost}\n${facts}`,
    next ? '▶ NEXT MISSION' : won ? '▶ PLAY AGAIN' : '▶ TRY AGAIN',
  );
  $('t-stars').hidden = !won;
  $('t-stars').replaceChildren(
    ...starList(m, state).map((x) => {
      const li = document.createElement('li');
      li.className = x.got ? 'got' : '';
      li.textContent = `${x.got ? '★' : '☆'} ${x.text}${x.got ? '' : ' (not this time)'}`;
      return li;
    }),
  );
}

function showEnd(title: string, body: string, again: string): void {
  openPage('over', title, body);
  $('t-start').textContent = again;
}

// ---------- panels ----------
function text(id: string, v: string): void {
  const el = $(id);
  if (el.textContent !== v) el.textContent = v;
}

function panels(): void {
  dirty = false;
  view.setLight(lightOf(state.raid));
  document.body.dataset.fog = state.fog ? 'on' : 'off';
  const pct = shield(state),
    planning = state.phase === 'plan';
  text('t-raid', `${state.raid} / ${raidsIn(state.scenario)}`);
  text('t-shield', `${pct}%`);
  $('t-shield').classList.toggle('bad', pct < 65);
  text('t-credits', fmt(state.credits));
  for (const b of document.querySelectorAll<HTMLButtonElement>('.card')) {
    const t = b.dataset.unit as UnitType;
    b.disabled = !planning || state.credits < costOf(state, t);
    b.querySelector('i')!.textContent = String(costOf(state, t));
    b.setAttribute('aria-pressed', String(buying === t));
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('#t-speed button'))
    b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed));
  $('t-place').hidden = !buying;
  $('t-cancel').hidden = !buying && !aiming;
  const cap = $<HTMLButtonElement>('t-cap');
  cap.disabled = state.cap ? !sortie : !canScramble(state);
  cap.classList.toggle('call', !!sortie);
  cap.textContent = state.cap
    ? sortie
      ? '✈ FLY THE FIGHTER'
      : '✈ FIGHTERS IN THE AIR'
    : !state.capLeft
      ? '✈ FIGHTERS USED'
      : aiming
        ? '✈ PICK A POINT ON THE MAP'
        : '✈ SCRAMBLE FIGHTERS';
  for (const [id, name] of [
    ['t-take', '⌖ AA GUN'],
    ['t-kit', '⌁ C-UAS'],
  ]) {
    const b = $<HTMLButtonElement>(id);
    b.disabled = !offers.length;
    b.classList.toggle('call', !!offers.length);
    const where = document.createElement('small');
    where.textContent = offers.length ? `defend ${cityName(offers[0].city)}` : 'no drones in reach yet';
    b.replaceChildren(name, where);
  }
  alertCard();
  const sites = strikeSites(state);
  $('t-strike').hidden = !planning || !sites.length;
  $('t-strike').setAttribute('aria-pressed', String(striking));
  text('t-rule', state.free ? 'FIRE: ON SIGHT' : 'FIRE: IDENTIFIED ONLY');
  text('t-intel-title', planning ? 'INTEL · NEXT RAID' : 'INTEL · THIS RAID');
  $('t-groups').replaceChildren(
    ...intel(state).map((x) => {
      const li = document.createElement('li'),
        n = document.createElement('b'),
        where = document.createElement('small'),
        exact = x.lo === x.hi;
      n.textContent = exact ? String(x.lo) : `${x.lo}–${x.hi}`;
      where.textContent =
        x.cities.map((c) => `${cityName(c.id)}${exact && x.cities.length > 1 ? ` ${c.count}` : ''}`).join(' · ') +
        (x.unsure ? ' · some may be decoys' : '');
      li.append(n, `${THREATS[x.type].name}${THREATS[x.type].low ? ' · low' : ''}`, where);
      return li;
    }),
  );
  unitCard();
}

function unitCard(): void {
  const box = $('t-unit'),
    u = state.units.find((x) => x.id === picked);
  box.hidden = !u && !striking;
  if (striking) return siteCard(box);
  if (!u) return;
  const spec = UNITS[u.type],
    h = document.createElement('h2'),
    row = document.createElement('div');
  h.textContent = spec.name;
  row.className = 'row';
  const lines = [spec.about];
  if (spec.rounds) lines.push(`${u.rounds} of ${roundsOf(state, u.type)} rounds · ${u.kills} stopped`);
  if (u.out) lines.push('Knocked out by a radar hunter.');
  const button = (label: string, ok: boolean, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'b';
    b.textContent = label;
    b.disabled = !ok;
    b.addEventListener('click', () => {
      fn();
      play('click');
      changed();
    });
    row.append(b);
  };
  if (state.phase === 'plan') {
    if (u.out)
      button(`REPAIR −${repairCost(state, u)}`, state.credits >= repairCost(state, u), () => repair(state, u.id));
    button(`REMOVE +${refund(state, u)}`, true, () => {
      sell(state, u.id);
      picked = null;
    });
  }
  box.replaceChildren(
    h,
    ...lines.map((t) => {
      const p = document.createElement('p');
      p.textContent = t;
      return p;
    }),
    row,
  );
}

/** The launch sites the sensors traced, and what hitting each one is worth. */
function siteCard(box: HTMLElement): void {
  const h = document.createElement('h2'),
    p = document.createElement('p'),
    row = document.createElement('div');
  h.textContent = 'STRIKE BACK';
  p.textContent = 'Hit one launch site before the next raid.';
  row.className = 'row';
  for (const a of strikeSites(state)) {
    const b = document.createElement('button'),
      cost = strikeCost(state, a.id);
    b.type = 'button';
    b.className = 'b site';
    b.textContent = `${a.name} · ${state.fog ? 'a third' : strikeSaves(state, a.id)} fewer · −${cost}`;
    b.disabled = state.credits < cost;
    b.addEventListener('click', () => {
      hitSite(a.id);
      changed();
    });
    row.append(b);
  }
  box.replaceChildren(h, p, row);
}

function hint(): void {
  if (mode !== 'playing') return tip('');
  if (buying && ghost) {
    const why = cantPlace(state, buying, ghost);
    if (why) return tip(why, true);
    const about = small() ? `${UNITS[buying].name}: ${UNITS[buying].about} ` : ''; // the cards have no room for it there
    return tip(about + (touch ? 'Drag the marker, then tap it to place' : 'Click to place · Esc to stop'));
  }
  if (aiming && !tipNow)
    return tip(
      `Pick where to patrol: about ${Math.round(CAP.seconds / PACE)} seconds on station, ${CAP.missiles} missiles, so wait until they are close`,
    );
  tip(state.phase === 'plan' && !state.units.length && !tipNow ? 'Choose a unit below, then place it on the map' : '');
}

// ---------- loop ----------
function advance(dt: number): void {
  acc += dt;
  while (acc >= STEP && state.phase === 'raid') {
    acc -= STEP;
    for (const e of step(state, STEP)) react(e);
  }
}
/** The campaign on the map of the main menu. */
const PLACES: Record<MissionId, Pt> = { m1: at(74.6, 26.6), m2: at(76.4, 16.2), m3: at(80.6, 22.4) };
function pins() {
  const stars = missionStars();
  return MISSIONS.map((m, i) => ({
    id: m.id,
    pos: PLACES[m.id],
    label: SCENARIOS[m.id].name.toUpperCase(),
    n: i + 1,
    stars: stars[m.id] ?? 0,
    locked: !unlocked(stars, m.id),
    next: m.id === nextMission() && !stars[m.id],
  }));
}
let flying = false;
function frame(now: number): void {
  requestAnimationFrame(frame); // first, so that one bad frame cannot stop the game
  // a frame's time can lie just before the moment the game was resumed
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000 || 0));
  last = now;
  if (mode === 'gun' || mode === 'range') return;
  if (mode === 'menu' && (page === 'home' || page === 'research' || page === 'training')) {
    if (!sheetOpen()) view.drawHome(now / 1000, page === 'home' ? pins() : []);
    return;
  }
  coach();
  if (mode === 'playing' && state.phase === 'raid' && !tipNow?.hold) {
    advance(dt * speed * (think > 0 ? THINK.pace : PACE));
    if (speed) think -= dt;
    setIntensity(Math.min(1, state.threats.filter((t) => t.delay <= 0).length / 25));
  }
  if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) text('t-banner', '');
  watchHands();
  if (flying !== !!state.cap) {
    flying = !!state.cap;
    dirty = true; // the fighters left or came home
  }
  if (dirty) panels();
  hint();
  view.draw(
    state,
    now / 1000,
    dt * Math.max(speed, 0.5),
    buying && ghost ? { type: buying, pos: ghost, handle: touch } : null,
    picked,
    aiming ? ghost : null,
    mode === 'playing' && tipNow ? spotOf(tipNow, state) : null,
    offers.map((o) => o.city),
  );
}
addEventListener('resize', () => {
  fitMenu();
  view.resize();
});
onCareer(menuNote);
setFrame(0, 1000, 500);
if (small()) $<HTMLDetailsElement>('t-intel').open = false;

/** "Play again" in the record, and links: ?front=west&budget=lean-fog&seed=1, ?range&mode=daily, or ?flight. */
function openLink(q: URLSearchParams): void {
  const want = q.get('front');
  if (q.has('range')) return openRange(GUN_SEAT, q.toString());
  if (q.has('flight')) return openRange(JET_SEAT, q.toString());
  if (isMissionId(want) && unlocked(missionStars(), want)) {
    mission = want;
    goTo('campaign');
  } else if (isFront(want)) {
    front = want;
    // the career stores the budget and the picture together: 'lean' or 'lean-fog'
    const [b, f] = (q.get('budget') ?? '').split('-');
    if (isBudget(b)) {
      budget = b;
      fog = f === 'fog';
    }
    goTo('free');
  } else return;
  linkSeed = readSeed(q.get('seed'));
}
addEventListener('game:open', (e) => openLink((e as CustomEvent<URLSearchParams>).detail));
openPage('home');
if (location.search) {
  const q = new URLSearchParams(location.search);
  if (['range', 'flight', 'front'].some((k) => q.has(k))) {
    history.replaceState(null, '', location.pathname); // so that a reload does not open it again
    openLink(q);
  }
}
requestAnimationFrame(frame);

if (import.meta.env.DEV)
  Object.assign(window, {
    theatreDev: {
      get state() {
        return state;
      },
      get mode() {
        return mode;
      },
      get offers() {
        return offers;
      },
      get sortie() {
        return sortie;
      },
      get seat() {
        return seat?.frame?.contentWindow;
      },
      view,
      go,
      /** Lets the test planner spend the credits. */
      plan() {
        planner.plan(state);
        changed();
      },
      /** Runs game time without waiting for frames. */
      advance(seconds: number) {
        advance(seconds);
        acc = 0;
      },
    },
  });
