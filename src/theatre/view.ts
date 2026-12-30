// Draws the game on a canvas: the tilted map, cover, and the pictures of units, cities and raids. No rules here.
import { IN_STATES, NB_LAND } from '../legacy/geo';
import {
  CAP,
  DEBRIS,
  JAM,
  SCENARIOS,
  SCOUT,
  UNITS,
  afloat,
  along,
  cantPlace,
  groundOf,
  known,
  lowCover,
  raining,
  sighted,
  strikeSites,
  type Flight,
  type State,
  THREATS,
  type Threat,
  type ThreatType,
  type Unit,
  type UnitType,
  quietRoute,
  watched,
} from './sim';
import { imageOf } from './pics';
import { createRelief, type Light, type Relief } from './relief';
import { SCENERY_WIDTH, scenery } from './scenery';
import { put, type Box, type Look, type Put } from './sprites';
import { FLAT, groundAt, heightAt, seenAt } from './tilt';
import { CITIES, RIDGES, atSea, outlines, placeOf, type Pt, ridgeAt } from './world';

export const UNIT_COLOR: Record<UnitType, string> = {
  radar: '#05d5aa',
  aew: '#e2e8f0',
  short: '#b829ff',
  medium: '#fcee09',
  long: '#00f0ff',
  bmd: '#ff9f1c',
};
const RED = '#ff2a6d';
const FONT = '"Share Tech Mono", monospace';

/** A place on the map, and how high above the ground. */
interface Place extends Pt {
  up?: number;
}
/** How high things fly, in map units, and how wide their pictures are on a map of the usual size. */
const FLIGHT: Record<ThreatType | 'fighter' | 'aew', { up: number; wide: number }> = {
  drone: { up: 2.2, wide: 27 },
  decoy: { up: 1.8, wide: 28 },
  cruise: { up: 1.8, wide: 32 },
  hunter: { up: 5, wide: 33 },
  jet: { up: 8, wide: 45 },
  ballistic: { up: 0, wide: 34 },
  fighter: { up: 9, wide: 48 },
  aew: { up: 9, wide: 64 },
};
const NAME_ABOVE = ['bengaluru', 'hyderabad'];
const HEADINGS = 16;
/** Which of the pictures shows it flying this way; they go round from east over north. */
const headed = (dx: number, dy: number) =>
  ((Math.round((Math.atan2(-dy, dx) / (Math.PI * 2)) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;
const between = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface Ghost {
  type: UnitType;
  pos: Pt;
  /** draw a handle round it, big enough for a finger */
  handle?: boolean;
}
/** A campaign mission on the map of the main menu. */
export interface Pin {
  pos: Pt;
  label: string;
  n: number;
  stars: number;
  locked: boolean;
  /** the one to play next */
  next: boolean;
}
interface Mark {
  pos: Place;
  color: string;
  size: number;
  /** with fire and smoke, not only a ring */
  hot: boolean;
  age: number;
}

/** How far a scout flies over the map in a second. */
const SCOUT_SPEED = 55;

export function createView(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d')!;
  const base = document.createElement('canvas'); // the land, redrawn only when the map moves
  const land = (IN_STATES as { d: string }[]).map((s) => new Path2D(s.d));
  const around = new Path2D(NB_LAND);
  const borders = (IN_STATES as { d: string }[]).flatMap((s) => outlines(s.d));
  const cam = { k: 2, x: 0, y: 0 }; // screen = (x, seenAt) * k + (x, y)
  let baseKey = '';
  let hills: Relief | null | undefined; // made at the first drawing, and ready some time later
  let light: Light = 'day';
  let home: { x0: number; y0: number; x1: number; y1: number } = { x0: 0, y0: 0, x1: 600, y1: 700 };
  let marks: Mark[] = [];
  let notes: { pos: Pt; text: string; age: number }[] = []; // what the player did by hand, left on the map for a while
  /** scouts on their way, and how far each has flown; what they are about to find stays off the map until then */
  let scouts: (Flight & { gone: number })[] = [];
  let salvos: { from: Pt; to: Pt; age: number }[] = []; // our own missiles, on their way to a launch site
  let room: [number, number, number, number] | null = null;
  let own: '' | 'game' | 'player' = ''; // who has moved the map since it was last fitted
  let was = { w: 0, h: 0 }; // the size it was fitted to
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const covers = new Map<string, Pt[]>();
  /** new units: the dust settles, and they drop the last bit of the way */
  let dust: { pos: Pt; age: number }[] = [];
  /** what was lost, rising from the place where it happened */
  let bills: { pos: Pt; text: string; age: number }[] = [];
  /** where the pictures of units and cities lie on the screen, for the mouse and the finger */
  let unitBoxes: (Box & { id: number; at: Pt })[] = [];
  let cityBoxes: (Box & { id: string; at: Pt })[] = [];

  const toScreen = (p: Place): Pt => ({ x: p.x * cam.k + cam.x, y: seenAt(p, p.up) * cam.k + cam.y });
  const toWorld = (x: number, y: number): Pt => groundAt((x - cam.x) / cam.k, (y - cam.y) / cam.k);
  /** Pixels for each metre on the pictures: they never get too small to tell apart, nor cover the map. */
  const unitScale = () => between(cam.k * 0.62, canvas.clientWidth < 760 ? 2.1 : 2.5, 5.6);
  const cityScale = () => between(cam.k * 0.32, canvas.clientWidth < 760 ? 1.1 : 1.4, 3.4);
  const flyScale = () => between(cam.k / 3, 0.8, 1.9);

  let red = false;
  /** Room the panels leave free: top, right, bottom, left. */
  function margins(): [number, number, number, number] {
    if (room) return room;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (h < 460) return [58, 34, red ? 124 : 104, w > 700 ? 262 : 34];
    return w < 760 ? [112, 34, red ? 290 : 216, 34] : [66, 20, 196, 262];
  }
  function fit(): void {
    const [t, r, b, l] = margins(),
      w = Math.max(50, canvas.clientWidth - l - r),
      h = Math.max(50, canvas.clientHeight - t - b);
    cam.k = Math.min(w / (home.x1 - home.x0), h / ((home.y1 - home.y0) * FLAT));
    cam.x = l + w / 2 - ((home.x0 + home.x1) / 2) * cam.k;
    cam.y = t + h / 2 - ((home.y0 + home.y1) / 2) * FLAT * cam.k;
    own = '';
    was = { w: canvas.clientWidth, h: canvas.clientHeight };
  }
  /** The window has a new size: what was in the middle stays there, unless the whole front was in view. */
  function resize(): void {
    if (!own) return fit();
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    cam.x += (w - was.w) / 2;
    cam.y += (h - was.h) / 2;
    was = { w, h };
  }
  /** Room that a menu leaves free (top, right, bottom, left); null while a game is on. */
  function setRoom(r: [number, number, number, number] | null): void {
    if (String(r) === String(room)) return; // or the player's own zoom would be lost
    room = r;
    fit();
  }
  /** Frames a front, with its cities and the ways in; null frames the whole country. */
  function setFront(s: State | null): void {
    red = !!s?.red; // its bar at the bottom is taller
    marks = [];
    salvos = [];
    scouts = [];
    dust = [];
    bills = [];
    if (!s) {
      home = { x0: 10, y0: -20, x1: 612, y1: 690 };
      return fit();
    }
    const sc = SCENARIOS[s.scenario],
      pts = [...sc.cities.map((c) => c.pos), ...sc.axes.map((a) => a.from)];
    // more room to the north, where the pictures and the mountains reach up
    home = {
      x0: Math.min(...pts.map((p) => p.x)) - 14,
      y0: Math.min(...pts.map((p) => p.y)) - 30,
      x1: Math.max(...pts.map((p) => p.x)) + 22,
      y1: Math.max(...pts.map((p) => p.y)) + 24,
    };
    covers.clear();
    fit();
  }
  function zoomAt(f: number, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2): void {
    if (!f) return fit();
    const k = Math.max(0.6, Math.min(14, cam.k * f)),
      r = k / cam.k;
    cam.x = x - (x - cam.x) * r;
    cam.y = y - (y - cam.y) * r;
    cam.k = k;
    own = 'player';
  }
  function pan(dx: number, dy: number): void {
    cam.x += dx;
    cam.y += dy;
    own = 'player';
  }
  /** The game moves the map itself, to show something. */
  function nudge(dx: number, dy: number): void {
    const by = own || 'game';
    pan(dx, dy);
    own = by;
  }
  /** What the game wanted to show is over: the whole front again, unless the player has moved the map. */
  function settle(): void {
    if (own === 'game') fit();
  }

  /** Moves the map, no more than it must, until these places are where no panel covers them; `low` is where a card begins. */
  function reveal(places: readonly Pt[], low = Infinity): void {
    if (!places.length) return;
    const [t, r, b, l] = margins(),
      pts = places.map(toScreen),
      shift = (v: number[], from: number, to: number) => {
        const a = Math.min(...v),
          z = Math.max(...v);
        // more than fits: the middle of it goes to the middle
        if (z - a > to - from) return (from + to) / 2 - (a + z) / 2;
        return a < from ? from - a : z > to ? to - z : 0;
      };
    const dx = shift(
        pts.map((p) => p.x),
        l + 30,
        canvas.clientWidth - r - 30,
      ),
      dy = shift(
        pts.map((p) => p.y),
        t + 40,
        Math.min(canvas.clientHeight - b, low) - 40,
      );
    if (dx || dy) nudge(dx, dy);
  }

  function makeRelief(): Relief | null {
    const use = (r: null | undefined) => () => {
      hills = r;
      baseKey = ''; // paint the land again
    };
    return createRelief(
      (g2, own) => {
        if (own) for (const p of land) g2.fill(p);
        else g2.fill(around, 'evenodd');
      },
      use(null),
      use(undefined),
    );
  }

  /** A line that follows the ground between places on the map. */
  function drape(to: CanvasRenderingContext2D | Path2D, line: readonly Pt[], closed = false): void {
    line.forEach((a, i) => {
      const b = line[i + 1] ?? (closed ? line[0] : null),
        p = toScreen(a);
      if (i) to.lineTo(p.x, p.y);
      else to.moveTo(p.x, p.y);
      if (!b) return;
      const parts = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 7);
      for (let k = 1; k < parts; k++) {
        const q = toScreen({ x: a.x + ((b.x - a.x) * k) / parts, y: a.y + ((b.y - a.y) * k) / parts });
        to.lineTo(q.x, q.y);
      }
    });
    if (closed) to.closePath();
  }

  /** The land with its borders, crests, trees and villages; the ground is cleared round `built`. */
  function drawBase(w: number, h: number, dpr: number, names: boolean, built: readonly Pt[]): void {
    if (hills === undefined) hills = makeRelief();
    const relief = hills?.ready() ? hills : null, // painted flat until then
      props = cam.k > 1.7 && imageOf('props'),
      key = [
        light,
        !!relief,
        !!props,
        ...[w, h, dpr, cam.k, cam.x, cam.y, +names].map((v) => v.toFixed(2)),
        ...(props ? built.map((p) => p.x.toFixed(1)) : []),
      ].join();
    if (key === baseKey) return;
    baseKey = key;
    base.width = canvas.width;
    base.height = canvas.height;
    const b = base.getContext('2d')!;
    b.lineCap = b.lineJoin = 'round';
    b.imageSmoothingQuality = 'high'; // or small pictures are grainy
    if (relief) {
      // sharp enough on a phone, and no more work than its graphics chip can do while the map is dragged
      const fine = Math.min(dpr, Math.max(1, Math.sqrt(2.2e6 / (w * h)))),
        pic = relief.paint(
          Math.round(w * fine),
          Math.round(h * fine),
          { k: cam.k * fine, x: cam.x * fine, y: cam.y * fine },
          light,
        );
      b.drawImage(pic, 0, 0, base.width, base.height);
    } else {
      b.fillStyle = '#040b18';
      b.fillRect(0, 0, base.width, base.height);
      b.setTransform(dpr * cam.k, 0, 0, dpr * cam.k * FLAT, dpr * cam.x, dpr * cam.y);
      b.fillStyle = '#0a1220';
      b.fill(around, 'evenodd');
      b.fillStyle = '#10243a';
      for (const p of land) b.fill(p);
    }
    b.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the states
    b.strokeStyle = relief ? (light === 'night' ? '#6fb4e04d' : '#1b120855') : '#2b4a6b';
    b.lineWidth = 1;
    b.beginPath();
    for (const line of borders) {
      line.forEach((p, i) => {
        const q = toScreen(p);
        if (i) b.lineTo(q.x, q.y);
        else b.moveTo(q.x, q.y);
      });
      b.closePath();
    }
    b.stroke();
    // the crests that hide low flyers: a line, so that nobody has to guess
    for (const r of RIDGES) {
      b.beginPath();
      drape(b, r.line);
      if (!relief) {
        b.strokeStyle = '#b08a5a40';
        b.lineWidth = 9 * cam.k;
        b.stroke();
      }
      // a dark band under it, or it would be lost on snow
      b.strokeStyle = '#1208009a';
      b.lineWidth = 3.4;
      b.stroke();
      b.strokeStyle = '#ffd9a0';
      b.lineWidth = 1.4;
      b.setLineDash([5, 5]);
      b.stroke();
      b.setLineDash([]);
    }
    if (props)
      for (const x of scenery()) {
        const p = toScreen(x.pos),
          size = SCENERY_WIDTH * cam.k;
        if (p.x < -size || p.x > w + size || p.y < -size || p.y > h + size * 1.5) continue;
        if (built.some((u) => Math.hypot(u.x - x.pos.x, u.y - x.pos.y) < 5)) continue;
        put(b, x.name, p.x, p.y, size, { light });
      }
    if (!names) return;
    b.fillStyle = '#ffe0b0';
    b.strokeStyle = '#000000b0';
    b.lineWidth = 3;
    b.font = `11px ${FONT}`;
    b.textAlign = 'center';
    for (const r of RIDGES) {
      const p = toScreen(r.line[Math.floor(r.line.length / 2)]);
      b.strokeText(r.name, p.x, p.y + 20);
      b.fillText(r.name, p.x, p.y + 20);
    }
  }

  /** The edge of what a unit sees near the ground, on the map. */
  function coverOf(type: UnitType, pos: Pt, s: State): Pt[] {
    const { tech } = s,
      ground = groundOf(s),
      key = `${type} ${tech.includes('sharp')} ${ground.flat} ${pos.x.toFixed(2)} ${pos.y.toFixed(2)}`;
    let p = covers.get(key);
    if (!p) {
      if (covers.size > 300) covers.clear(); // the ghost leaves many behind
      covers.set(key, (p = lowCover(type, pos, tech, ground)));
    }
    return p;
  }

  /** The tutorial's marker: a pulsing target with an arrow above it. */
  function here(p: Pt, t: number): void {
    const c = toScreen(p),
      bob = 4 * Math.sin(t * 5);
    g.strokeStyle = g.fillStyle = '#fcee09';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(c.x, c.y, 15 + bob, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(c.x, c.y - 24 + bob);
    g.lineTo(c.x - 8, c.y - 38 + bob);
    g.lineTo(c.x + 8, c.y - 38 + bob);
    g.fill();
    g.lineWidth = 1;
  }

  /** A circle on the ground, which follows the hills. */
  function circle(p: Pt, r: number): void {
    const n = r * cam.k < 60 ? 28 : 72;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        q = toScreen({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
      if (i) g.lineTo(q.x, q.y);
      else g.moveTo(q.x, q.y);
    }
    g.closePath();
  }
  function ring(p: Pt, r: number, color: string, dash: number[] = []): void {
    g.setLineDash(dash);
    g.strokeStyle = color;
    circle(p, r);
    g.stroke();
    g.setLineDash([]);
  }
  /** A flat disc of so many pixels on the ground: under a unit, or as the shadow of something that flies. */
  function disc(x: number, y: number, r: number): void {
    g.beginPath();
    g.ellipse(x, y, r, r * FLAT, 0, 0, Math.PI * 2);
  }

  let puff: HTMLCanvasElement | null = null;
  /** Smoke that rises from a place on the screen, over a flickering fire. Each has a `t` of its own, or all would puff
   *  in step. */
  function smoke(x: number, y: number, size: number, t: number, fire: boolean, dark = true): void {
    if (!puff) {
      puff = document.createElement('canvas');
      puff.width = puff.height = 64;
      const c = puff.getContext('2d')!,
        soft = c.createRadialGradient(32, 32, 2, 32, 32, 32);
      soft.addColorStop(0, '#fff');
      soft.addColorStop(0.5, '#ffffff90');
      soft.addColorStop(1, '#ffffff00');
      c.fillStyle = soft;
      c.fillRect(0, 0, 64, 64);
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = '#3a3634';
      c.fillRect(0, 0, 64, 64);
    }
    if (fire) {
      const r = size * (0.42 + (calm ? 0 : 0.05 * Math.sin(t * 7))),
        glow = g.createRadialGradient(x, y - r * 0.3, 0, x, y - r * 0.3, r);
      glow.addColorStop(0, '#fff2b0');
      glow.addColorStop(0.35, '#ff9a3ce0');
      glow.addColorStop(1, '#ff4a1a00');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(x, y - r * 0.3, r, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 5; i++) {
      const k = (i / 5 + (calm ? 0 : t * 0.16)) % 1,
        r = size * (0.22 + 0.55 * k);
      g.globalAlpha = (dark ? 0.6 : 0.35) * (1 - k) * Math.min(1, k * 5);
      g.drawImage(puff, x - r + size * 0.55 * k, y - r - size * 1.7 * k, r * 2, r * 2);
    }
    g.globalAlpha = 1;
  }

  /** The air over a place: flyers do not follow every rock. */
  function airOver(p: Pt): number {
    const r = 5,
      around4 = [
        [r, 0],
        [-r, 0],
        [0, r],
        [0, -r],
      ].map(([x, y]) => heightAt({ x: p.x + x, y: p.y + y }));
    return Math.max(heightAt(p), around4.reduce((a, b) => a + b, 0) / 4) - heightAt(p);
  }
  /** Something that flies towards a point, over its shadow. */
  function flyer(name: string, wide: number, at: Place, dx: number, dy: number, opts: Put = {}): Pt {
    const p = toScreen(at),
      low = toScreen({ x: at.x, y: at.y }),
      width = wide * flyScale();
    g.fillStyle = `rgba(0,0,0,${0.32 * (opts.alpha ?? 1)})`;
    disc(low.x, low.y, width * 0.24);
    g.fill();
    if (name === 'missile' || name === 'ballistic') {
      const a = Math.atan2(dy, dx);
      put(g, name, p.x, p.y, width, { light, ...opts, turn: a || 1e-6 });
    } else put(g, name, p.x, p.y, width, { light, ...opts, frame: headed(dx, dy) });
    return p;
  }

  /** A unit on its spot, as large as a finger can hit. */
  function unit(
    u: Pick<Unit, 'type' | 'sea'> & Partial<Unit> & { pos: Pt },
    t: number,
    opts: { look?: Look; picked?: boolean; alpha?: number; lift?: number; empty?: boolean } = {},
  ): Box {
    const { type, pos, out } = u,
      p = toScreen(pos),
      seed = u.id ?? 0,
      k = unitScale() * (u.sea ? 0.8 : 1),
      r = 7.4 * unitScale(),
      name = u.sea ? `${type}-sea` : type;
    // the disc in the colour of its kind, by which it is known from afar
    g.lineWidth = opts.picked ? 3 : 1.6;
    g.strokeStyle = opts.picked ? '#ffffff' : UNIT_COLOR[type] + (out ? '55' : 'cc');
    g.fillStyle = opts.look === 'no' ? '#ff2a6d55' : opts.look === 'yes' ? '#3df5c855' : UNIT_COLOR[type] + '22';
    disc(p.x, p.y, r * (type === 'aew' ? 0.7 : 1));
    g.fill();
    g.stroke();
    g.lineWidth = 1;
    let box: Box = { x0: p.x - r, y0: p.y - r, x1: p.x + r, y1: p.y + r * 0.7 };
    if (type === 'aew') {
      const a = calm || opts.look ? 0.6 : t * 0.35 + seed * 2,
        far = 7,
        c = { x: pos.x + Math.cos(a) * far, y: pos.y + Math.sin(a) * far };
      const q = flyer('aew', FLIGHT.aew.wide, { ...c, up: FLIGHT.aew.up + airOver(c) }, -Math.sin(a), Math.cos(a), {
          look: opts.look,
          alpha: opts.alpha,
        }),
        w = FLIGHT.aew.wide * flyScale() * 0.45;
      return { x0: Math.min(box.x0, q.x - w), y0: q.y - w * 0.6, x1: Math.max(box.x1, q.x + w), y1: box.y1 };
    }
    const wide = { short: 18.5, medium: 18.5, radar: 21.5, long: 22, bmd: 23 }[type] ?? 20,
      frame = type === 'radar' && !u.sea && !out && !opts.look && !calm ? Math.floor(t * 6 + seed * 5) % 12 : 0;
    box =
      put(g, name, p.x, p.y - (opts.lift ?? 0), (u.sea ? 34 : wide * 0.96) * k, {
        frame,
        light,
        look: out ? 'wreck' : opts.look,
        alpha: opts.alpha,
      }) ?? box;
    if (out) smoke(p.x - r * 0.1, p.y - r * 0.5, r * 0.8, t + seed * 2.3, true);
    if (out || opts.empty) tag(out ? 'OUT' : 'NO ROUNDS', p.x, p.y + r * FLAT + 12, out ? '#ff7a9f' : '#ffb84d');
    return box;
  }

  /** Smoke or a contrail that fades away behind something. */
  function wake(pts: readonly Place[], color: string, width: number): void {
    g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const a = toScreen(pts[i - 1]),
        b = toScreen(pts[i]),
        k = i / pts.length;
      g.globalAlpha = 0.55 * k * k;
      g.strokeStyle = color;
      g.lineWidth = width * (1.6 - 0.9 * k);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.lineWidth = 1;
    g.lineCap = 'butt';
  }
  const trails = new WeakMap<object, Place[]>();
  const launched = new WeakMap<object, Pt>(); // where each shot began
  const dist2 = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  /** Remembers where something has been, and how high. */
  function trail(o: object, now: Place, max: number, gap: number): Place[] {
    let t = trails.get(o);
    if (!t) trails.set(o, (t = [now]));
    const last = t[t.length - 1];
    if (Math.hypot(last.x - now.x, last.y - now.y) > gap) t.push(now);
    if (t.length > max) t.shift();
    return [...t, now];
  }

  /** How high a threat flies where it is now: ballistic missiles go up and come down. */
  function heightOf(x: Threat): number {
    if (x.type !== 'ballistic') return FLIGHT[x.type].up + airOver(x.pos);
    const k = between(x.gone / Math.max(1, x.length), 0, 1);
    return 1 + Math.min(34, x.length * 0.3) * Math.sin(Math.PI * Math.min(1, 0.12 + k * 0.88));
  }
  function threat(x: Threat): void {
    const { type, tracked } = x,
      at = { ...x.pos, up: heightOf(x) },
      ahead = heading(x),
      size = flyScale();
    let dx = ahead.x - x.pos.x,
      dy = ahead.y - x.pos.y;
    if (type === 'ballistic') {
      const past = trail(x, at, 14, 1.6),
        p = toScreen(at),
        before = toScreen(past[Math.max(0, past.length - 3)]),
        r = 9 * size;
      wake(past, '#ffd0a0', 3);
      // it points along its arc on the screen
      dx = p.x - before.x || dx;
      dy = p.y - before.y || dy * FLAT;
      const l = Math.hypot(dx, dy) || 1,
        tail = { x: p.x - (dx / l) * r * 1.4, y: p.y - (dy / l) * r * 1.4 },
        glow = g.createRadialGradient(tail.x, tail.y, 0, tail.x, tail.y, r);
      glow.addColorStop(0, '#fff');
      glow.addColorStop(0.3, '#ff9a4acc');
      glow.addColorStop(1, '#ff2a6d00');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(tail.x, tail.y, r, 0, Math.PI * 2);
      g.fill();
    } else if (type !== 'drone' && tracked) wake(trail(x, at, 9, 1.4), '#ffffff', type === 'jet' ? 1.6 : 1.1);
    const p = flyer(type, FLIGHT[type].wide, at, dx, dy, {
      glow: !tracked ? '' : type === 'hunter' ? '#ff9f1c' : type === 'decoy' ? '#94a3b8' : RED,
      alpha: tracked ? 1 : 0.42,
    });
    // the ones that no sensor sees have a broken ring instead of the red glow
    if (tracked) return;
    g.strokeStyle = '#ff7a9fc0';
    g.setLineDash([3, 4]);
    disc(p.x, p.y, FLIGHT[type].wide * size * 0.52);
    g.stroke();
    g.setLineDash([]);
  }

  /** Fog: a track nobody has identified, L for low or H for high, with a ring that fills as sensors work it out. */
  function unknown(x: Threat, seen: boolean): void {
    const p = toScreen({ ...(seen ? x.pos : x.last!), up: seen ? heightOf(x) : 3 });
    g.save();
    g.translate(p.x, p.y);
    g.globalAlpha = seen ? 1 : Math.max(0, 0.6 - x.ago * 0.15);
    g.fillStyle = '#0b1424';
    g.strokeStyle = '#fcee09';
    g.setLineDash(seen ? [] : [2, 3]);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(9, 0);
    g.lineTo(0, 9);
    g.lineTo(-9, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#fcee09';
    g.font = `bold 10px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(seen ? (THREATS[x.type].low ? 'L' : 'H') : '?', 0, 3.5);
    if (seen) {
      g.beginPath();
      g.arc(0, 0, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * x.ident);
      g.stroke();
    }
    g.restore();
    g.lineWidth = 1;
  }

  /** A label, kept inside the screen. */
  function tag(label: string, x: number, y: number, color: string): void {
    g.font = `bold 12px ${FONT}`;
    g.textAlign = 'center';
    const half = g.measureText(label).width / 2 + 3;
    x = Math.max(half, Math.min(canvas.clientWidth - half, x));
    g.fillStyle = '#030712b0';
    g.fillRect(x - half, y - 11, half * 2, 14);
    g.fillStyle = color;
    g.fillText(label, x, y);
  }

  let way: { key: string; pts: { p: Pt; seen: boolean }[] } | null = null;
  /** Attacking: the launch sites, and the way low flyers would take from the chosen one to the chosen city. */
  function routes(s: State, t: number, from: string, city: string): void {
    const { axes } = SCENARIOS[s.scenario],
      site = axes.find((a) => a.id === from),
      to = placeOf(city).pos;
    if (site) {
      const key = [s.seed, s.raid, from, city, ...sighted(s).map((u) => `${u.id}${u.out}`)].join();
      if (way?.key !== key) way = { key, pts: watched(s, quietRoute(s, site.from, to).path) };
      g.lineWidth = 3;
      g.setLineDash([7, 6]);
      for (const seen of [false, true]) {
        g.strokeStyle = seen ? '#fcee09' : '#e2e8f0';
        g.beginPath();
        for (const [i, x] of way.pts.entries()) {
          if (!i || x.seen !== seen) continue;
          const a = toScreen(way.pts[i - 1].p),
            b = toScreen(x.p);
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
        }
        g.stroke();
      }
      g.setLineDash([]);
      const c = toScreen(to);
      g.strokeStyle = '#fcee09';
      disc(c.x, c.y, 34 * cityScale() * (calm ? 1 : 1 + 0.05 * Math.sin(t * 5)));
      g.stroke();
    }
    for (const a of axes) {
      const p = toScreen(a.from),
        on = a.id === from;
      launchSite(a.from, t);
      g.lineWidth = on ? 3 : 1.6;
      g.strokeStyle = on ? '#fcee09' : RED;
      disc(p.x, p.y, 9 * unitScale());
      g.stroke();
      tag(a.name.toUpperCase(), p.x, p.y + 6 * unitScale() + 14, on ? '#fcee09' : '#ff7a9f');
    }
    g.lineWidth = 1;
  }

  /** A launch site of the enemy: launchers on land, a ship at sea. */
  function launchSite(p: Pt, t: number): void {
    const at = toScreen(p),
      sea = atSea(p);
    put(g, sea ? 'site-sea' : 'site', at.x, at.y, (sea ? 30 : 22) * unitScale(), { light });
    if (!calm && !sea) smoke(at.x + 6, at.y - 14, 11, t + Math.abs(p.x), false, false);
  }

  /** Where the next raid comes from: one arrow for each way in and city. */
  function arrows(s: State, t: number): void {
    const by = new Map<string, { from: Pt; to: Pt; n: number }>();
    for (const group of s.plan) {
      const key = `${group.axis.id} ${group.city}`,
        to = placeOf(group.city).pos;
      const a = by.get(key) ?? { from: group.axis.from, to, n: 0 };
      a.n += group.count;
      by.set(key, a);
    }
    for (const { from, to, n } of by.values()) {
      const a = toScreen(from),
        d = dist2(from, to),
        // it ends in front of the city
        end = Math.max(0.2, 1 - 15 / d),
        last = { x: from.x + (to.x - from.x) * end, y: from.y + (to.y - from.y) * end },
        e = toScreen(last),
        near = toScreen({ x: last.x - (to.x - from.x) / d, y: last.y - (to.y - from.y) / d }),
        l = Math.hypot(e.x - near.x, e.y - near.y) || 1,
        ux = (e.x - near.x) / l,
        uy = (e.y - near.y) / l;
      g.strokeStyle = g.fillStyle = RED;
      g.lineWidth = Math.min(6, 1.5 + n / 6);
      g.globalAlpha = 0.75;
      g.setLineDash([12, 9]);
      g.lineDashOffset = -t * 22;
      g.beginPath();
      drape(g, [from, last]);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.moveTo(e.x + ux * 13, e.y + uy * 13);
      g.lineTo(e.x - uy * 8, e.y + ux * 8);
      g.lineTo(e.x + uy * 8, e.y - ux * 8);
      g.fill();
      g.globalAlpha = 1;
      g.lineWidth = 1;
      if (s.red) tag(String(n), a.x + (e.x - a.x) * 0.4, a.y + (e.y - a.y) * 0.4 + 4, '#fff');
    }
  }

  /** The jammed zone: waves going out from its middle, so that it does not look like a unit's range. */
  function jamming(s: State, t: number): void {
    if (!s.jam) return;
    g.fillStyle = '#ff9f1c3a';
    g.strokeStyle = '#ffb84d';
    g.lineWidth = 2;
    circle(s.jam.pos, JAM.radius);
    g.fill();
    g.setLineDash([3, 5]);
    g.stroke();
    g.setLineDash([]);
    for (const i of [0, 1, 2]) {
      const k = (i / 3 + (calm ? 0 : t * 0.22)) % 1;
      g.globalAlpha = 0.5 * (1 - k);
      circle(s.jam.pos, JAM.radius * k);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.lineWidth = 1;
  }
  /** Monsoon rain over the whole map: a grey veil and streaks. */
  function rain(w: number, h: number, t: number): void {
    g.fillStyle = '#5b7a9a1f';
    g.fillRect(0, 0, w, h);
    if (calm) return;
    const n = Math.min(150, Math.round((w * h) / 7000));
    g.strokeStyle = '#c4d8ea3d';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const speed = 0.9 + ((i * 37) % 60) / 100,
        y = ((i * 0.7549 + t * speed) % 1) * (h + 40) - 30,
        x = ((i * 0.618) % 1) * (w + 60) - y * 0.12;
      g.moveTo(x, y);
      g.lineTo(x - 3, y + 24);
    }
    g.stroke();
  }

  /** Sizes the canvas and draws the land; returns the screen's width, height and pixel ratio. */
  function begin(names = true, built: readonly Pt[] = []): [number, number, number] {
    // a minimised window has no size, and a canvas without one cannot be drawn from
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight),
      dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    drawBase(w, h, dpr, names, built);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    return [w, h, dpr];
  }

  /** The whole country behind the main menu: a radar sweep, the cities, and the campaign. */
  function drawHome(t: number, pins: readonly Pin[]): void {
    const [, , dpr] = begin(false);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingQuality = 'high';
    const tight = cam.k < 0.8, // a phone: no room for every name
      c = toScreen({ x: 228, y: 385 }),
      r = 330 * cam.k,
      a = calm ? -1.2 : (t * 0.55) % (Math.PI * 2);
    // the rings and the beam lie on the ground
    g.save();
    g.translate(0, c.y);
    g.scale(1, FLAT);
    g.translate(0, -c.y);
    g.strokeStyle = '#00f0ff1c';
    for (const k of [0.33, 0.66, 1]) {
      g.beginPath();
      g.arc(c.x, c.y, r * k, 0, Math.PI * 2);
      g.stroke();
    }
    // the beam, fading out behind its leading edge
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(0,240,255,${(0.11 * (14 - i)) / 14})`;
      g.beginPath();
      g.moveTo(c.x, c.y);
      g.arc(c.x, c.y, r, a - (i + 1) * 0.045, a - i * 0.045);
      g.fill();
    }
    g.restore();
    for (const city of CITIES) {
      const p = toScreen(city.pos),
        behind = (a - Math.atan2((p.y - c.y) / FLAT, p.x - c.x) + Math.PI * 4) % (Math.PI * 2), // since the beam passed
        lit = calm ? 0.5 : Math.max(0, 1 - behind / 2.2);
      g.fillStyle = '#05d5aa';
      g.beginPath();
      g.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = lit;
      g.strokeStyle = '#05d5aa';
      g.beginPath();
      g.arc(p.x, p.y, 5 + (1 - lit) * 12, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      if (tight) continue;
      g.fillStyle = '#94a3b8';
      g.font = `11px ${FONT}`;
      // the two southern cities lie side by side
      g.textAlign = city.id === 'bengaluru' ? 'right' : city.id === 'delhi' ? 'center' : 'left';
      const side = { right: -9, center: 0, left: 9 }[g.textAlign];
      g.fillText(city.name.toUpperCase(), p.x + side, p.y + (side ? 4 : -10));
    }
    for (const pin of pins) {
      const p = toScreen(pin.pos),
        col = pin.locked ? '#64748b' : pin.next ? '#fcee09' : '#00f0ff';
      if (pin.next && !calm) {
        g.strokeStyle = col;
        g.globalAlpha = 1 - ((t * 0.8) % 1);
        g.beginPath();
        g.arc(p.x, p.y, 14 + 16 * ((t * 0.8) % 1), 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      }
      g.fillStyle = '#050b18';
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, 14, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.lineWidth = 1;
      g.fillStyle = col;
      g.font = `bold 14px ${FONT}`;
      g.textAlign = 'center';
      g.fillText(String(pin.n), p.x, p.y + 5);
      if (tight && !pin.next) continue;
      tag(pin.label, p.x, p.y + 30, col);
      if (!pin.locked) tag('★'.repeat(pin.stars) + '☆'.repeat(3 - pin.stars), p.x, p.y + 44, '#fcee09');
    }
  }

  /** The launch sites that can be hit now, and the one that was. */
  function sites(s: State, t: number): void {
    for (const a of strikeSites(s)) {
      const p = toScreen(a.from),
        r = 13 + (calm ? 0 : 2 * Math.sin(t * 5));
      g.strokeStyle = '#fcee09';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        g.moveTo(p.x + dx * (r - 5), p.y + dy * (r - 5));
        g.lineTo(p.x + dx * (r + 5), p.y + dy * (r + 5));
      }
      g.stroke();
      g.lineWidth = 1;
    }
    const hit = SCENARIOS[s.scenario].axes.find((a) => a.id === s.struck);
    if (hit) {
      const p = toScreen(hit.from);
      tag('✕ HIT', p.x, p.y + 14, '#05d5aa');
    }
  }

  function draw(
    s: State,
    t: number,
    dt: number,
    ghost: Ghost | null,
    /** the unit or the city whose card is open */
    picked: { unit: number | null; city: string | null },
    aim: Pt | null,
    coach: Pt | null = null,
    /** cities the player could defend by hand now */
    calls: readonly string[] = [],
    /** attacking: the launch site and the city that raiders are added for */
    route: { from: string; city: string } | null = null,
  ): void {
    const units = sighted(s).filter((u) => !scouts.some((f) => f.finds.some((x) => x.id === u.id && x.at > f.gone))),
      [w, h, dpr] = begin(
        true,
        units.map((u) => u.pos),
      );
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineJoin = 'round';

    // what is seen near the ground, as one area, so that overlaps don't add up
    const seen = units.filter((u) => !u.out && UNITS[u.type].low);
    g.strokeStyle = g.fillStyle = '#05d5aa';
    if (seen.length) {
      const area = new Path2D();
      for (const u of seen) drape(area, coverOf(u.type, u.pos, s), true);
      g.globalAlpha = s.phase === 'plan' ? 0.16 : 0.07;
      g.fill(area);
      g.globalAlpha = s.phase === 'plan' ? 0.45 : 0.2;
      g.stroke(area);
    }
    if (ghost && UNITS[ghost.type].low) {
      g.beginPath();
      drape(g, coverOf(ghost.type, ghost.pos, s), true);
      g.globalAlpha = 0.3;
      g.fill();
      g.globalAlpha = 1;
      g.stroke();
    }
    g.globalAlpha = 1;

    for (const u of units)
      if (!u.out && UNITS[u.type].range)
        ring(u.pos, UNITS[u.type].range, UNIT_COLOR[u.type] + (u.id === picked.unit ? 'ff' : '45'));
    const pick = units.find((u) => u.id === picked.unit);
    if (pick) ring(pick.pos, UNITS[pick.type].high, UNIT_COLOR[pick.type] + '99', [4, 5]);
    jamming(s, t);
    if (s.phase === 'plan') arrows(s, t);
    if (SCENARIOS[s.scenario].debris)
      for (const c of s.cities) ring(placeOf(c.id).pos, DEBRIS.reach, '#ffb84de0', [3, 5]);
    if (!route) for (const a of new Set(s.plan.map((x) => x.axis))) launchSite(a.from, t);
    if (route) routes(s, t, route.from, route.city);

    // the cities first and then the units, each from north to south: a battery is never hidden behind a skyline
    const px = cityScale();
    cityBoxes = [];
    for (const c of [...s.cities].sort((a, b) => placeOf(a.id).pos.y - placeOf(b.id).pos.y)) {
      const { pos } = placeOf(c.id),
        p = toScreen(pos),
        threatened = s.phase === 'plan' && s.plan.some((x) => x.city === c.id);
      if (threatened || c.id === picked.city) {
        g.strokeStyle = c.id === picked.city ? '#ffffff' : RED;
        g.lineWidth = 2.5;
        g.globalAlpha = c.id === picked.city || calm ? 0.9 : 0.55 + 0.4 * Math.sin(t * 4);
        disc(p.x, p.y, 32 * px);
        g.stroke();
        g.globalAlpha = 1;
        g.lineWidth = 1;
      }
      const look: Look = c.hp > 85 ? '' : c.hp > 50 ? 'hurt1' : c.hp > 0 ? 'hurt2' : 'hurt3',
        box = put(g, `city-${c.id}`, p.x, p.y, 58 * px, { light, look }) ?? {
          x0: p.x - 28 * px,
          y0: p.y - 24 * px,
          x1: p.x + 28 * px,
          y1: p.y + 16 * px,
        };
      // more fires, the more of it is gone
      const fires = c.hp > 92 ? 0 : c.hp > 70 ? 1 : c.hp > 40 ? 2 : 3;
      for (let i = 0; i < fires; i++)
        smoke(p.x + [-11, 12, 2][i] * px, p.y + [-2, 5, 9][i] * px, 11 * px, t + pos.x + i * 1.7, c.hp > 0);
      cityBoxes.push({ ...box, id: c.id, at: p });
    }
    dust = dust.filter((d) => (d.age += dt * 1.4) < 1);
    unitBoxes = [];
    for (const u of [...units].sort((a, b) => a.pos.y - b.pos.y)) {
      const p = toScreen(u.pos),
        fresh = dust.find((d) => d.pos.x === u.pos.x && d.pos.y === u.pos.y),
        lift = fresh && !calm ? 46 * Math.max(0, 1 - fresh.age / 0.3) ** 2 : 0;
      const box = unit(u, t, {
        picked: u.id === picked.unit,
        lift,
        empty: s.phase === 'raid' && !u.rounds && UNITS[u.type].rounds > 0,
      });
      unitBoxes.push({ ...box, id: u.id, at: p });
      if (fresh && fresh.age > 0.24) {
        const k = (fresh.age - 0.24) / 0.76;
        g.globalAlpha = 0.6 * (1 - k);
        g.fillStyle = '#d9c7a6';
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2,
            far = (5 + 7 * k) * unitScale();
          g.beginPath();
          g.arc(
            p.x + Math.cos(a) * far,
            p.y + Math.sin(a) * far * FLAT - 8 * k,
            (1.6 + 2.6 * k) * unitScale(),
            0,
            Math.PI * 2,
          );
          g.fill();
        }
        g.globalAlpha = 1;
      }
    }
    // names, when there is room for them
    if (cam.k > 7 || pick)
      for (const u of units)
        if ((cam.k > 7 || u === pick) && !u.out) {
          const p = toScreen(u.pos);
          tag(UNITS[u.type].short, p.x, p.y + 7 * unitScale() * FLAT + 13, UNIT_COLOR[u.type]);
        }
    if (route && s.raid > 1)
      for (const u of units)
        if (u.bought === s.raid) {
          const p = toScreen(u.pos);
          tag('NEW', p.x, p.y + 7 * unitScale() * FLAT + 13, '#fcee09');
        }

    // names go on top, or a ring of batteries hides them
    for (const c of s.cities) {
      const city = placeOf(c.id),
        p = toScreen(city.pos),
        box = cityBoxes.find((b) => b.id === c.id)!,
        // the southern cities lie close together: two have their names above
        y = NAME_ABOVE.includes(c.id) ? box.y0 - 10 : p.y + 21 * px + 12,
        col = c.hp > 65 ? '#05d5aa' : c.hp > 30 ? '#fcee09' : RED,
        half = 34;
      tag(`${city.name.toUpperCase()} ${c.hp}%`, p.x, y, '#fff');
      g.fillStyle = '#030712d0';
      g.fillRect(p.x - half - 1, y + 4, half * 2 + 2, 6);
      g.fillStyle = col;
      g.fillRect(p.x - half, y + 5, (half * 2 * c.hp) / 100, 4);
    }
    if (s.phase === 'plan' && !s.red)
      for (const a of new Set(s.plan.map((x) => x.axis))) {
        const p = toScreen(a.from);
        const half = s.mods.includes('twofront') ? (s.plan.find((x) => x.axis === a)!.late ? ' · 2ND' : ' · 1ST') : '';
        tag(a.name.toUpperCase() + half, p.x, p.y + 7 * unitScale() + 12, '#ff7a9f');
      }
    if (s.phase === 'plan') sites(s, t);
    if (s.jam) {
      // on the side away from the city, whose name would hide it
      const p = toScreen(s.jam.pos),
        c = toScreen(placeOf(s.jam.city).pos),
        d = Math.hypot(p.x - c.x, p.y - c.y) || 1,
        r = JAM.radius * cam.k + 16;
      tag('GPS JAMMED', p.x + ((p.x - c.x) / d) * (r + 24), p.y + ((p.y - c.y) / d) * r * FLAT + 4, '#ffb84d');
    }

    if (ghost) {
      const bad = !!cantPlace(s, ghost.type, ghost.pos),
        spec = UNITS[ghost.type];
      if (spec.range) ring(ghost.pos, spec.range, bad ? RED : UNIT_COLOR[ghost.type]);
      if (spec.high > spec.range) ring(ghost.pos, spec.high, '#e2e8f088', [4, 5]);
      const p = toScreen(ghost.pos);
      unit({ type: ghost.type, pos: ghost.pos, sea: afloat(s, ghost.type, ghost.pos) }, t, {
        look: bad ? 'no' : 'yes',
        picked: true,
        alpha: 0.88,
        lift: calm ? 0 : 3 + 2 * Math.sin(t * 4),
      });
      if (ghost.handle) {
        g.strokeStyle = bad ? RED : '#ffffff';
        g.lineWidth = 2;
        g.setLineDash([6, 5]);
        g.beginPath();
        g.arc(p.x, p.y, 34, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.lineWidth = 1;
      }
      if (ghost.type === 'radar' && !bad && ridgeAt(ghost.pos)) {
        const { hill, flat } = groundOf(s),
          farther =
            hill / flat >= 2 ? `${Math.round(hill / flat)}× AS FAR` : `${Math.round((hill / flat - 1) * 100)}% FARTHER`;
        tag(`HILLTOP: SEES ${farther}`, p.x, p.y + 6 * unitScale() + 24, '#ffd9a0');
      }
    }

    for (const x of [...s.threats].sort((a, b) => a.pos.y - b.pos.y)) {
      if (x.delay > 0) continue;
      if (!s.fog || (x.tracked && known(x))) threat(x);
      else if (x.tracked || (x.last && x.ago < 4)) unknown(x, x.tracked);
    }
    for (const sh of s.shots) {
      const color = sh.type === 'cap' ? '#ffffff' : UNIT_COLOR[sh.type],
        goal = s.threats.find((x) => x.id === sh.target);
      // it climbs from its launcher to the height of what it is after
      const start = launched.get(sh) ?? { ...sh.pos };
      launched.set(sh, start);
      const aim = goal?.pos ?? sh.pos,
        top = goal ? heightOf(goal) : 5,
        done = dist2(start, sh.pos) / Math.max(0.1, dist2(start, sh.pos) + dist2(sh.pos, aim)),
        low = sh.type === 'cap' ? FLIGHT.fighter.up : 0.6,
        up = low + (top - low) * done + (sh.type === 'short' || sh.type === 'cap' ? 0 : 4 * Math.sin(Math.PI * done));
      const past = trail(sh, { ...sh.pos, up }, sh.type === 'short' ? 3 : 16, 0.9);
      wake(past, sh.type === 'short' ? '#ffe08a' : '#e8eef6', sh.type === 'short' ? 1.4 : 2.4);
      const p = toScreen(past[past.length - 1]);
      if (sh.type === 'short') {
        g.shadowColor = color;
        g.shadowBlur = 8;
        g.fillStyle = '#fff3c4';
        g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
        g.shadowBlur = 0;
      } else {
        // which way it goes on the screen, up included
        const q = toScreen(past[Math.max(0, past.length - 3)]),
          moved = Math.hypot(p.x - q.x, p.y - q.y) > 0.5,
          to = toScreen({ ...aim, up: top });
        put(g, 'missile', p.x, p.y, 24 * flyScale(), {
          light,
          glow: color,
          turn: (moved ? Math.atan2(p.y - q.y, p.x - q.x) : Math.atan2(to.y - p.y, to.x - p.x)) || 1e-6,
        });
      }
    }
    if (s.cap) {
      const { cap } = s;
      ring(cap.at, CAP.radius, '#ffffff88', [6, 5]);
      const { up, wide } = FLIGHT.fighter,
        height = (p: Pt) => up + airOver(p),
        past = trail(cap, { ...cap.pos, up: height(cap.pos) }, 14, 1.2),
        next = onward(past) ?? cap.at,
        there = Math.hypot(cap.pos.x - cap.at.x, cap.pos.y - cap.at.y) < 1.2,
        r = 6.5;
      if (!there) wake(past, '#ffffff', 2.2);
      for (let k = 0; k < cap.planes; k++) {
        // on the way in formation, on station circling opposite each other
        const a = t * 0.9 + k * Math.PI,
          pos = there
            ? { x: cap.at.x + Math.cos(a) * r, y: cap.at.y + Math.sin(a) * r }
            : { x: cap.pos.x - k * 3.4, y: cap.pos.y + k * 3.4 },
          [dx, dy] = there ? [-Math.sin(a), Math.cos(a)] : [next.x - cap.pos.x, next.y - cap.pos.y];
        flyer('fighter', wide, { ...pos, up: height(pos) }, dx, dy, { glow: '#7fe3ff' });
      }
      const p = toScreen(cap.pos);
      tag(`${cap.missiles} MISSILES`, p.x, p.y + r * cam.k * FLAT + 20, '#fff');
    }
    if (aim) ring(aim, CAP.radius, '#ffffff', [6, 5]);
    if (raining(s)) rain(w, h, t);

    for (const id of calls) {
      // a gunsight round the city: tap it to take over there
      const c = toScreen(placeOf(id).pos),
        r = 30 * px + (calm ? 0 : 3 * Math.sin(t * 6));
      g.strokeStyle = '#fcee09';
      g.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        g.beginPath();
        g.ellipse(c.x, c.y, r, r * FLAT, 0, a - 0.5, a + 0.5);
        g.stroke();
      }
      tag('⌖ DEFEND', c.x, c.y + r * FLAT + (NAME_ABOVE.includes(id) ? 15 : 34), '#fcee09');
    }
    g.lineWidth = 1;
    if (coach) here(coach, t);

    salvos = salvos.filter((x) => (x.age += dt * 0.9) < 1 || void burst(x.to));
    for (const x of salvos)
      for (let i = 0; i < 3; i++) {
        const k = x.age - i * 0.05;
        if (k <= 0) continue;
        const step = (v: number): Place => ({
            x: x.from.x + (x.to.x - x.from.x) * v,
            y: x.from.y + (x.to.y - x.from.y) * v,
            up: 12 * Math.sin(Math.PI * v),
          }),
          p = toScreen(step(k)),
          q = toScreen(step(k + 0.02));
        put(g, 'missile', p.x, p.y, 30 * flyScale(), {
          light,
          glow: '#ffffff',
          turn: Math.atan2(q.y - p.y, q.x - p.x) || 1e-6,
        });
      }
    for (const f of scouts) {
      const was = f.gone;
      f.gone += dt * SCOUT_SPEED;
      const p = along(f.path, Math.min(f.gone, f.flown));
      for (const x of f.finds)
        if (x.at > was && x.at <= f.gone) mark(s.units.find((u) => u.id === x.id)!.pos, '#fcee09', 26, false);
      if (f.gone < f.flown) {
        ring(p, SCOUT.sight, '#ffffffb0', [3, 4]);
        const next = along(f.path, f.gone + 1);
        flyer('drone', 34, { ...p, up: 4 + airOver(p) }, next.x - p.x, next.y - p.y, { glow: '#ffffff' });
      } else if (f.lost) mark({ ...p, up: 4 }, '#ff2a6d', 30, true);
    }
    scouts = scouts.filter((f) => f.gone < f.flown);
    marks = marks.filter((m) => (m.age += dt * 1.6) < 1);
    for (const m of marks) {
      const p = toScreen(m.pos),
        fire = m.size * (0.5 + 0.7 * Math.sqrt(m.age));
      if (m.hot) {
        // a flash, then smoke
        const glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, fire);
        glow.addColorStop(0, `rgba(255,250,225,${1 - m.age})`);
        glow.addColorStop(0.35, `rgba(255,170,60,${0.9 * (1 - m.age)})`);
        glow.addColorStop(0.7, `rgba(120,70,50,${0.55 * (1 - m.age)})`);
        glow.addColorStop(1, 'rgba(60,60,70,0)');
        g.fillStyle = glow;
        g.beginPath();
        g.arc(p.x, p.y, fire, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = m.color;
      g.globalAlpha = 1 - m.age;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, 2 + m.size * m.age, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }
    notes = notes.filter((x) => (x.age += dt) < 6);
    for (const x of notes) {
      const p = toScreen(x.pos);
      g.globalAlpha = Math.min(1, 6 - x.age);
      g.strokeStyle = '#05d5aa';
      g.lineWidth = 3;
      g.beginPath();
      for (const k of [-1, 1]) {
        g.moveTo(p.x - 7, p.y - 7 * k);
        g.lineTo(p.x + 7, p.y + 7 * k);
      }
      g.stroke();
      if (x.text) tag(x.text, p.x, p.y + 24, '#05d5aa');
      g.globalAlpha = 1;
    }
    bills = bills.filter((x) => (x.age += dt) < 3.2);
    for (const x of bills) {
      const p = toScreen(x.pos);
      g.globalAlpha = Math.min(1, 3.2 - x.age);
      g.font = `bold 15px ${FONT}`;
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = '#030712';
      const y = p.y - 34 - (calm ? 0 : 9 * x.age);
      g.strokeText(x.text, p.x, y);
      g.fillStyle = '#ff7a9f';
      g.fillText(x.text, p.x, y);
      g.globalAlpha = 1;
    }
    g.lineWidth = 1;
  }

  const mark = (pos: Place, color: string, size: number, hot = size > 20) =>
    marks.push({ pos: { ...pos }, color, size, hot, age: 0 });
  /** The picture under the pointer whose foot is nearest to it, or the place itself when the picture is small. */
  function under<T extends Box & { at: Pt }>(boxes: readonly T[], x: number, y: number, reach: number): T | null {
    const far = (b: T) => Math.hypot(b.at.x - x, b.at.y - y),
      inside = (b: T) => {
        const rim = (b.x1 - b.x0) * 0.12;
        return x > b.x0 + rim && x < b.x1 - rim && y > b.y0 + rim && y < b.y1;
      };
    return boxes.filter((b) => inside(b) || far(b) < reach).sort((a, b) => far(a) - far(b))[0] ?? null;
  }
  const burst = (p: Pt) => {
    for (const size of [16, 30, 46]) mark(p, '#ff9f1c', size);
  };

  return {
    draw,
    drawHome,
    setFront,
    setRoom,
    salvo: (from: Pt, to: Pt) => salvos.push({ from, to, age: 0 }),
    scout: (f: Flight) => scouts.push({ ...f, gone: 0 }),
    /** Is a scout still in the air? */
    scouting: () => scouts.length > 0,
    zoomAt,
    pan,
    nudge,
    settle,
    reveal,
    fit,
    resize,
    /** The middle of the part of the map that no panel covers. */
    middle: (): Pt => {
      const [t, r, b, l] = margins();
      return toWorld((l + canvas.clientWidth - r) / 2, (t + canvas.clientHeight - b) / 2);
    },
    toWorld,
    toScreen,
    scale: () => cam.k,
    mark,
    /** The unit under a tap or a click. */
    unitAt: (x: number, y: number): number | null => under(unitBoxes, x, y, 18)?.id ?? null,
    cityAt: (x: number, y: number): string | null => under(cityBoxes, x, y, 22)?.id ?? null,
    /** A unit has just been put there. */
    built: (pos: Pt) => dust.push({ pos: { ...pos }, age: 0 }),
    /** What a loss cost, above the place. */
    loss: (pos: Pt, text: string) => bills.push({ pos: { ...pos }, text, age: 0 }),
    /** A cross where the player shot something down. */
    note: (p: Pt, text: string) => notes.push({ pos: { ...p }, text, age: 0 }),
    /** Something was shot down. */
    blast: (p: Pt, type: ThreatType) =>
      mark(
        { x: p.x, y: p.y, up: type === 'ballistic' ? 6 : FLIGHT[type].up },
        type === 'decoy' ? '#94a3b8' : '#05d5aa',
        { drone: 15, decoy: 15, ballistic: 34 }[type as string] ?? 24,
        true,
      ),
    setLight: (l: Light) => void (light = l),
  };
}

/** The next corner of a threat's route, to point it the right way. */
function heading(t: { path: readonly Pt[]; gone: number }): Pt {
  let d = t.gone;
  for (let i = 1; i < t.path.length; i++) {
    const l = Math.hypot(t.path[i].x - t.path[i - 1].x, t.path[i].y - t.path[i - 1].y);
    if (d < l) return t.path[i];
    d -= l;
  }
  return t.path[t.path.length - 1];
}

/** A point ahead of something that left this trail, to point it the right way; null before it has moved. */
export function onward(past: readonly Pt[]): Pt | null {
  const now = past[past.length - 1];
  // the last point on the trail can be the very place it is at
  for (let i = past.length - 2; i >= 0; i--) {
    const dx = now.x - past[i].x,
      dy = now.y - past[i].y;
    if (Math.hypot(dx, dy) > 0.01) return { x: now.x + dx, y: now.y + dy };
  }
  return null;
}
