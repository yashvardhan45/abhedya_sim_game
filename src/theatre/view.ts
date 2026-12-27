// Draws the game on a canvas: the map, hills, cover, units, raids. No rules here.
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
  type UnitType,
  quietRoute,
  watched,
} from './sim';
import { createRelief, type Light, type Relief } from './relief';
import { CITIES, RIDGES, placeOf, type Pt, ridgeAt } from './world';

export const UNIT_COLOR: Record<UnitType, string> = {
  radar: '#05d5aa',
  aew: '#e2e8f0',
  short: '#b829ff',
  medium: '#fcee09',
  long: '#00f0ff',
  bmd: '#ff9f1c',
};
const LETTER: Record<UnitType, string> = { radar: 'R', aew: 'A', short: 'G', medium: 'M', long: 'L', bmd: 'B' };
const RED = '#ff2a6d';
const FONT = '"Share Tech Mono", monospace';

// Seen from above, nose to the right, about 16 pixels long.
const poly = (...pts: [number, number][]): string =>
  `M${[...pts, ...[...pts].reverse().map(([x, y]) => [x, -y])].map((p) => p.join(' ')).join('L')}Z`;
const outline = (d: string) => (typeof Path2D === 'undefined' ? (null as unknown as Path2D) : new Path2D(d));
const SHAPES: Record<ThreatType | 'fighter' | 'missile', Path2D> = {
  // a flying triangle with a propeller at the back
  drone: outline(poly([6, 0.4], [-3.4, 5.6], [-5, 5.6], [-3.6, 1])),
  cruise: outline(
    poly(
      [9, 0],
      [7.4, 1.1],
      [1.4, 1.1],
      [-0.6, 5.6],
      [-2, 5.6],
      [-1.6, 1.1],
      [-6.4, 1.1],
      [-7.8, 3],
      [-8.8, 3],
      [-8.4, 0],
    ),
  ),
  decoy: outline(poly([8, 0], [6.6, 1], [1, 1], [-0.6, 4.4], [-1.8, 4.4], [-1.4, 1], [-7, 1], [-7.6, 0])),
  jet: outline(
    poly(
      [11, 0],
      [7, 1.2],
      [3.5, 1.7],
      [-4, 7.6],
      [-6, 7.6],
      [-4.8, 2],
      [-7.2, 2],
      [-9.4, 4.4],
      [-10.4, 4.4],
      [-9.6, 0],
    ),
  ),
  fighter: outline(
    poly(
      [11, 0],
      [7.4, 1.1],
      [5.4, 2.8],
      [4.4, 2.8],
      [4.2, 1.5],
      [2, 1.7],
      [-6.4, 7.2],
      [-7.6, 7.2],
      [-7.2, 1.8],
      [-9.2, 1.5],
      [-9.2, 0],
    ),
  ),
  hunter: outline(
    poly([8.4, 0], [6.6, 1], [0.8, 1], [-1.6, 4], [-3, 4], [-3, 1], [-7, 1], [-8.4, 2.8], [-9.2, 2.8], [-8.6, 0]),
  ),
  ballistic: outline(poly([7, 0], [2.4, 1.8], [-4.6, 2.2], [-6.2, 3.8], [-6.8, 0])),
  missile: outline(poly([7, 0], [5.4, 0.9], [-3.6, 0.9], [-5.6, 2.8], [-6.6, 2.8], [-6, 0])),
};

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
  pos: Pt;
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
  const cam = { k: 2, x: 0, y: 0 }; // screen = world * k + (x, y)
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
  let own = false; // the player has moved the map since it was last fitted
  let was = { w: 0, h: 0 }; // the size it was fitted to
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const covers = new Map<string, Path2D>();

  const toScreen = (p: Pt): Pt => ({ x: p.x * cam.k + cam.x, y: p.y * cam.k + cam.y });
  const toWorld = (x: number, y: number): Pt => ({ x: (x - cam.x) / cam.k, y: (y - cam.y) / cam.k });

  let red = false;
  /** Room the panels leave free: top, right, bottom, left. */
  function margins(): [number, number, number, number] {
    if (room) return room;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (h < 460) return [58, 10, red ? 116 : 74, w > 700 ? 262 : 10];
    return w < 760 ? [112, 10, red ? 250 : 138, 10] : [66, 20, red ? 130 : 118, 262];
  }
  function fit(): void {
    const [t, r, b, l] = margins(),
      w = Math.max(50, canvas.clientWidth - l - r),
      h = Math.max(50, canvas.clientHeight - t - b);
    cam.k = Math.min(w / (home.x1 - home.x0), h / (home.y1 - home.y0));
    cam.x = l + w / 2 - ((home.x0 + home.x1) / 2) * cam.k;
    cam.y = t + h / 2 - ((home.y0 + home.y1) / 2) * cam.k;
    own = false;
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
    if (!s) {
      home = { x0: 10, y0: 0, x1: 612, y1: 690 };
      return fit();
    }
    const sc = SCENARIOS[s.scenario],
      pts = [...sc.cities.map((c) => c.pos), ...sc.axes.map((a) => a.from)];
    home = {
      x0: Math.min(...pts.map((p) => p.x)) - 14,
      y0: Math.min(...pts.map((p) => p.y)) - 14,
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
    own = true;
  }
  function pan(dx: number, dy: number): void {
    cam.x += dx;
    cam.y += dy;
    own = true;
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
    if (dx || dy) pan(dx, dy);
  }

  function makeRelief(): Relief | null {
    const use = (r: null | undefined) => () => {
      hills = r;
      baseKey = ''; // paint the land again
    };
    return createRelief(
      (g2) => {
        g2.fill(around, 'evenodd');
        for (const p of land) g2.fill(p);
      },
      use(null),
      use(undefined),
    );
  }

  function drawBase(w: number, h: number, dpr: number, names: boolean): void {
    if (hills === undefined) hills = makeRelief();
    const relief = hills?.ready() ? hills : null; // painted flat until then
    const key = [light, !!relief, ...[w, h, dpr, cam.k, cam.x, cam.y, +names].map((v) => v.toFixed(2))].join();
    if (key === baseKey) return;
    baseKey = key;
    base.width = canvas.width;
    base.height = canvas.height;
    const b = base.getContext('2d')!;
    const onMap = () => b.setTransform(dpr * cam.k, 0, 0, dpr * cam.k, dpr * cam.x, dpr * cam.y),
      onScreen = () => b.setTransform(dpr, 0, 0, dpr, 0, 0);
    b.lineCap = b.lineJoin = 'round';
    if (relief) {
      onScreen();
      b.drawImage(relief.paint('sea', w, h, cam, light), 0, 0, w, h);
      const ground = relief.paint('land', w, h, cam, light);
      // other countries, then our own, brighter
      b.save();
      onMap();
      b.clip(around, 'evenodd');
      onScreen();
      b.drawImage(ground, 0, 0, w, h);
      b.fillStyle = '#060b16a0';
      b.fillRect(0, 0, w, h);
      b.restore();
      const ours = new Path2D();
      for (const p of land) ours.addPath(p);
      onMap();
      b.shadowColor = '#000';
      b.shadowBlur = 14 * dpr;
      b.fillStyle = '#0a0f12';
      b.fill(ours);
      b.shadowBlur = 0;
      b.save();
      b.clip(ours);
      onScreen();
      b.drawImage(ground, 0, 0, w, h);
      b.restore();
      onMap();
      if (light === 'night') {
        b.strokeStyle = '#6fb4e066';
        b.lineWidth = 2.6 / cam.k;
        b.stroke(ours);
      }
      b.strokeStyle = '#0006';
      b.lineWidth = 0.9 / cam.k;
      for (const p of land) b.stroke(p);
    } else {
      b.fillStyle = '#040b18';
      b.fillRect(0, 0, base.width, base.height);
      onMap();
      b.fillStyle = '#0a1220';
      b.fill(around, 'evenodd');
      b.fillStyle = '#10243a';
      b.strokeStyle = '#2b4a6b';
      b.lineWidth = 0.8 / cam.k;
      for (const p of land) {
        b.fill(p);
        b.stroke(p);
      }
    }
    // the crests that hide low flyers: a soft band and a line, so that nobody has to guess
    for (const r of RIDGES) {
      b.beginPath();
      r.line.forEach((p, i) => (i ? b.lineTo(p.x, p.y) : b.moveTo(p.x, p.y)));
      if (!relief) {
        b.strokeStyle = '#b08a5a40';
        b.lineWidth = 9;
        b.stroke();
      }
      if (relief) {
        // a dark band under it, or it would be lost on snow
        b.strokeStyle = '#1208009a';
        b.lineWidth = 4 / cam.k;
        b.stroke();
      }
      b.strokeStyle = relief ? '#ffd9a0' : '#b08a5a';
      b.lineWidth = relief ? 1.4 / cam.k : 1.1;
      if (relief) b.setLineDash([5 / cam.k, 4 / cam.k]);
      b.stroke();
      b.setLineDash([]);
    }
    if (!names) return;
    onScreen();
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

  function coverPath(type: UnitType, pos: Pt, s: State): Path2D {
    const { tech } = s,
      ground = groundOf(s),
      key = `${type} ${tech.includes('sharp')} ${ground.flat} ${pos.x.toFixed(2)} ${pos.y.toFixed(2)}`;
    let p = covers.get(key);
    if (!p) {
      if (covers.size > 300) covers.clear(); // the ghost leaves many behind
      p = new Path2D();
      const pts = lowCover(type, pos, tech, ground);
      pts.forEach((q, i) => (i ? p!.lineTo(q.x, q.y) : p!.moveTo(q.x, q.y)));
      p.closePath();
      covers.set(key, p);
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

  function ring(p: Pt, r: number, color: string, dash: number[] = []): void {
    const c = toScreen(p);
    g.setLineDash(dash);
    g.strokeStyle = color;
    g.beginPath();
    g.arc(c.x, c.y, r * cam.k, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }

  /** The hull under a unit at sea, bow to the west, where the raids come from, and its wake. */
  function ship(p: Pt): void {
    const c = toScreen(p);
    g.fillStyle = '#5d7286';
    g.strokeStyle = '#dbe7f2';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(c.x - 27, c.y);
    g.quadraticCurveTo(c.x - 17, c.y - 8, c.x - 7, c.y - 8);
    g.lineTo(c.x + 18, c.y - 7);
    g.lineTo(c.x + 18, c.y + 7);
    g.lineTo(c.x - 7, c.y + 8);
    g.quadraticCurveTo(c.x - 17, c.y + 8, c.x - 27, c.y);
    g.fill();
    g.stroke();
    g.strokeStyle = '#ffffff55';
    g.beginPath();
    for (const y of [-4, 0, 4]) {
      g.moveTo(c.x + 21, c.y + y);
      g.lineTo(c.x + 31 - Math.abs(y), c.y + y * 1.6);
    }
    g.stroke();
    g.lineWidth = 1;
  }

  function chip(
    type: UnitType,
    p: Pt,
    opts: { out?: boolean; picked?: boolean; empty?: boolean; sea?: boolean } = {},
  ): void {
    const c = toScreen(p),
      r = 9;
    if (opts.sea) ship(p);
    g.fillStyle = '#050b18';
    g.strokeStyle = opts.out ? '#64748b' : UNIT_COLOR[type];
    g.lineWidth = opts.picked ? 3 : 1.8;
    g.beginPath();
    if (UNITS[type].range) g.rect(c.x - r, c.y - r, r * 2, r * 2);
    else g.arc(c.x, c.y, r + 0.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = opts.out ? '#64748b' : UNIT_COLOR[type];
    g.font = `bold 12px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(LETTER[type], c.x, c.y + 4);
    if (opts.out || opts.empty) {
      g.strokeStyle = opts.out ? RED : '#ff9f1c';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(c.x - r, c.y + r);
      g.lineTo(c.x + r, c.y - r);
      g.stroke();
    }
    g.lineWidth = 1;
  }

  /** Smoke or a contrail that fades away behind something. */
  function wake(pts: readonly Pt[], color: string, width: number): void {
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
  const trails = new WeakMap<object, Pt[]>();
  /** Remembers where something has been. */
  function trail(o: { pos: Pt }, max: number, gap: number): Pt[] {
    let t = trails.get(o);
    if (!t) trails.set(o, (t = [{ ...o.pos }]));
    const last = t[t.length - 1];
    if (Math.hypot(last.x - o.pos.x, last.y - o.pos.y) > gap) t.push({ ...o.pos });
    if (t.length > max) t.shift();
    return [...t, o.pos];
  }

  /** A shape seen from above, nose to the right, drawn at a point and turned towards another. */
  function craft(shape: Path2D, at: Pt, ahead: Pt, size: number, color: string, solid = true): void {
    const p = toScreen(at);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(Math.atan2(ahead.y - at.y, ahead.x - at.x));
    g.scale(size, size);
    if (solid) {
      g.shadowColor = color;
      g.shadowBlur = 9;
      g.fillStyle = color;
      g.fill(shape);
      g.shadowBlur = 0;
      g.strokeStyle = '#ffffffb0';
      g.lineWidth = 0.9 / size;
    } else {
      g.fillStyle = '#0008';
      g.fill(shape);
      g.strokeStyle = color;
      g.lineWidth = 1.5 / size;
    }
    g.stroke(shape);
    g.restore();
  }
  function threat(x: Threat): void {
    const { type, tracked } = x,
      size = Math.max(0.85, Math.min(1.5, cam.k / 3)),
      color = type === 'hunter' ? '#ff9f1c' : type === 'decoy' ? '#94a3b8' : RED;
    if (type === 'ballistic') {
      wake(trail(x, 14, 1.6), '#ffd0a0', 3);
      const p = toScreen(x.pos),
        r = 13 * size,
        glow = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      glow.addColorStop(0, '#fff');
      glow.addColorStop(0.3, '#ff9a4acc');
      glow.addColorStop(1, '#ff2a6d00');
      g.fillStyle = glow;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      g.fill();
    } else if (type !== 'drone' && tracked) wake(trail(x, 9, 1.4), '#ffffff', type === 'jet' ? 1.6 : 1.1);
    craft(SHAPES[type], x.pos, heading(x), size, color, tracked);
  }

  /** Fog: a track nobody has identified, L for low or H for high, with a ring that fills as sensors work it out. */
  function unknown(x: Threat, seen: boolean): void {
    const p = toScreen(seen ? x.pos : x.last!);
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
      g.beginPath();
      g.arc(c.x, c.y, 24 + (calm ? 0 : 2 * Math.sin(t * 5)), 0, Math.PI * 2);
      g.stroke();
    }
    for (const a of axes) {
      const p = toScreen(a.from),
        on = a.id === from;
      g.lineWidth = 2;
      g.fillStyle = on ? '#fcee09' : '#050b18';
      g.strokeStyle = on ? '#fcee09' : RED;
      g.beginPath();
      g.moveTo(p.x, p.y - 9);
      g.lineTo(p.x + 9, p.y + 7);
      g.lineTo(p.x - 9, p.y + 7);
      g.closePath();
      g.fill();
      g.stroke();
      tag(a.name.toUpperCase(), p.x, p.y + 23, on ? '#fcee09' : '#ff7a9f');
    }
    g.lineWidth = 1;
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
        b = toScreen(to),
        d = Math.hypot(b.x - a.x, b.y - a.y),
        ux = (b.x - a.x) / d,
        uy = (b.y - a.y) / d;
      const e = { x: b.x - ux * 26, y: b.y - uy * 26 };
      g.strokeStyle = g.fillStyle = RED;
      g.lineWidth = Math.min(6, 1.5 + n / 6);
      g.globalAlpha = 0.65;
      g.setLineDash([12, 9]);
      g.lineDashOffset = -t * 22;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(e.x, e.y);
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
    const p = toScreen(s.jam.pos),
      r = JAM.radius * cam.k;
    g.fillStyle = '#ff9f1c3a';
    g.strokeStyle = '#ffb84d';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(p.x, p.y, r, 0, Math.PI * 2);
    g.fill();
    g.setLineDash([3, 5]);
    g.stroke();
    g.setLineDash([]);
    for (const i of [0, 1, 2]) {
      const k = (i / 3 + (calm ? 0 : t * 0.22)) % 1;
      g.globalAlpha = 0.5 * (1 - k);
      g.beginPath();
      g.arc(p.x, p.y, r * k, 0, Math.PI * 2);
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
  function begin(names = true): [number, number, number] {
    // a minimised window has no size, and a canvas without one cannot be drawn from
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight),
      dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    drawBase(w, h, dpr, names);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(base, 0, 0);
    return [w, h, dpr];
  }

  /** The whole country behind the main menu: a radar sweep, the cities, and the campaign. */
  function drawHome(t: number, pins: readonly Pin[]): void {
    const [, , dpr] = begin(false);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tight = cam.k < 0.8, // a phone: no room for every name
      c = toScreen({ x: 228, y: 385 }),
      r = 330 * cam.k,
      a = calm ? -1.2 : (t * 0.55) % (Math.PI * 2);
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
    for (const city of CITIES) {
      const p = toScreen(city.pos),
        behind = (a - Math.atan2(p.y - c.y, p.x - c.x) + Math.PI * 4) % (Math.PI * 2), // since the beam passed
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
    picked: number | null,
    aim: Pt | null,
    coach: Pt | null = null,
    /** cities the player could defend by hand now */
    calls: readonly string[] = [],
    /** attacking: the launch site and the city that raiders are added for */
    route: { from: string; city: string } | null = null,
  ): void {
    const [w, h, dpr] = begin();
    const units = sighted(s).filter((u) => !scouts.some((f) => f.finds.some((x) => x.id === u.id && x.at > f.gone)));

    // what is seen near the ground, merged into one tint so overlaps don't add up
    const seen = units.filter((u) => !u.out && UNITS[u.type].low);
    g.setTransform(dpr * cam.k, 0, 0, dpr * cam.k, dpr * cam.x, dpr * cam.y);
    g.strokeStyle = '#05d5aa';
    g.lineWidth = 1 / cam.k;
    for (const u of seen) {
      const p = coverPath(u.type, u.pos, s);
      g.globalAlpha = s.phase === 'plan' ? 0.13 : 0.06;
      g.fillStyle = '#05d5aa';
      g.fill(p);
      g.globalAlpha = s.phase === 'plan' ? 0.5 : 0.2;
      g.stroke(p);
    }
    if (ghost && UNITS[ghost.type].low) {
      const p = coverPath(ghost.type, ghost.pos, s);
      g.globalAlpha = 0.3;
      g.fillStyle = '#05d5aa';
      g.fill(p);
      g.globalAlpha = 1;
      g.stroke(p);
    }
    g.globalAlpha = 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineWidth = 1;

    for (const u of units)
      if (!u.out && UNITS[u.type].range)
        ring(u.pos, UNITS[u.type].range, UNIT_COLOR[u.type] + (u.id === picked ? 'ff' : '38'));
    const pick = units.find((u) => u.id === picked);
    if (pick) ring(pick.pos, UNITS[pick.type].high, UNIT_COLOR[pick.type] + '99', [4, 5]);
    jamming(s, t);
    if (s.phase === 'plan') arrows(s, t);
    if (route) routes(s, t, route.from, route.city);
    if (SCENARIOS[s.scenario].debris)
      for (const c of s.cities) ring(placeOf(c.id).pos, DEBRIS.reach, '#ffb84de0', [3, 5]);

    for (const c of s.cities) {
      const city = placeOf(c.id),
        p = toScreen(city.pos),
        r = 8 + city.value,
        col = c.hp > 65 ? '#05d5aa' : c.hp > 30 ? '#fcee09' : RED;
      const threatened = s.phase === 'plan' && s.plan.some((x) => x.city === c.id);
      if (threatened) {
        g.strokeStyle = RED;
        g.globalAlpha = 0.5 + 0.4 * Math.sin(t * 4);
        g.beginPath();
        g.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      }
      g.fillStyle = '#e2e8f022';
      g.strokeStyle = '#334155';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.strokeStyle = col;
      g.beginPath();
      g.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * c.hp) / 100);
      g.stroke();
      g.lineWidth = 1;
    }
    for (const u of units)
      chip(u.type, u.pos, {
        out: u.out,
        picked: u.id === picked,
        sea: u.sea,
        empty: s.phase === 'raid' && !u.rounds && UNITS[u.type].rounds > 0,
      });

    if (route && s.raid > 1)
      for (const u of units)
        if (u.bought === s.raid) {
          const p = toScreen(u.pos);
          g.font = `bold 10px ${FONT}`;
          g.textAlign = 'center';
          g.fillStyle = '#fcee09';
          g.fillText('NEW', p.x, p.y + 19);
        }

    // names go on top, or a ring of batteries hides them
    for (const c of s.cities) {
      const city = placeOf(c.id),
        p = toScreen(city.pos);
      tag(
        `${city.name.toUpperCase()} ${c.hp}%`,
        p.x,
        p.y + (c.id === 'bengaluru' ? city.value + 23 : -city.value - 15),
        '#fff',
      );
    }
    if (s.phase === 'plan' && !s.red)
      for (const a of new Set(s.plan.map((x) => x.axis))) {
        const p = toScreen(a.from);
        const half = s.mods.includes('twofront') ? (s.plan.find((x) => x.axis === a)!.late ? ' · 2ND' : ' · 1ST') : '';
        tag(a.name.toUpperCase() + half, p.x, p.y - 8 - (s.plotted.includes(a.id) ? 14 : 0), '#ff7a9f');
      }
    if (s.phase === 'plan') sites(s, t);
    if (s.jam) {
      // on the side away from the city, whose name would hide it
      const p = toScreen(s.jam.pos),
        c = toScreen(placeOf(s.jam.city).pos),
        d = Math.hypot(p.x - c.x, p.y - c.y) || 1,
        r = JAM.radius * cam.k + 16;
      tag('GPS JAMMED', p.x + ((p.x - c.x) / d) * (r + 24), p.y + ((p.y - c.y) / d) * r + 4, '#ffb84d');
    }

    if (ghost) {
      const bad = !!cantPlace(s, ghost.type, ghost.pos),
        spec = UNITS[ghost.type];
      if (spec.range) ring(ghost.pos, spec.range, bad ? RED : UNIT_COLOR[ghost.type]);
      if (spec.high > spec.range) ring(ghost.pos, spec.high, '#e2e8f088', [4, 5]);
      g.globalAlpha = bad ? 0.5 : 1;
      if (ghost.handle) {
        const p = toScreen(ghost.pos);
        g.fillStyle = '#ffffff1f';
        g.strokeStyle = bad ? RED : '#ffffff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(p.x, p.y, 30, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      chip(ghost.type, ghost.pos, { out: bad, picked: true, sea: afloat(s, ghost.type, ghost.pos) });
      g.globalAlpha = 1;
      if (ghost.type === 'radar' && !bad && ridgeAt(ghost.pos)) {
        const { hill, flat } = groundOf(s),
          farther =
            hill / flat >= 2 ? `${Math.round(hill / flat)}× AS FAR` : `${Math.round((hill / flat - 1) * 100)}% FARTHER`;
        const p = toScreen(ghost.pos);
        tag(`HILLTOP: SEES ${farther}`, p.x, p.y + 28, '#ffd9a0');
      }
    }

    for (const x of s.threats) {
      if (x.delay > 0) continue;
      if (!s.fog || (x.tracked && known(x))) threat(x);
      else if (x.tracked || (x.last && x.ago < 4)) unknown(x, x.tracked);
    }
    for (const sh of s.shots) {
      const color = sh.type === 'cap' ? '#ffffff' : UNIT_COLOR[sh.type],
        past = trail(sh, sh.type === 'short' ? 3 : 16, 0.9);
      wake(past, sh.type === 'short' ? '#ffe08a' : '#e8eef6', sh.type === 'short' ? 1.4 : 2.4);
      const p = toScreen(sh.pos);
      g.shadowColor = color;
      g.shadowBlur = 8;
      if (sh.type === 'short') {
        g.fillStyle = '#fff3c4';
        g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
      } else {
        const ahead = onward(past) ?? s.threats.find((x) => x.id === sh.target)?.pos ?? sh.pos;
        craft(SHAPES.missile, sh.pos, ahead, 0.8, color);
      }
      g.shadowBlur = 0;
    }
    if (s.cap) {
      const { cap } = s;
      ring(cap.at, CAP.radius, '#ffffff88', [6, 5]);
      const past = trail(cap, 14, 1.2),
        next = onward(past) ?? cap.at,
        there = Math.hypot(cap.pos.x - cap.at.x, cap.pos.y - cap.at.y) < 1.2,
        r = 5.5,
        size = Math.max(0.95, Math.min(1.6, cam.k / 2.7));
      if (!there) wake(past, '#ffffff', 2.2);
      for (const k of [0, 1]) {
        // on the way in formation, on station circling opposite each other
        const a = t * 0.9 + k * Math.PI,
          pos = there
            ? { x: cap.at.x + Math.cos(a) * r, y: cap.at.y + Math.sin(a) * r }
            : { x: cap.pos.x - k * 2.2, y: cap.pos.y + k * 2.2 },
          ahead = there
            ? { x: pos.x - Math.sin(a), y: pos.y + Math.cos(a) }
            : { x: pos.x + next.x - cap.pos.x, y: pos.y + next.y - cap.pos.y };
        craft(SHAPES.fighter, pos, ahead, size, '#7fe3ff');
      }
      const p = toScreen(cap.pos);
      tag(`${cap.missiles} MISSILES`, p.x, p.y + r * cam.k + 20, '#fff');
    }
    if (aim) ring(aim, CAP.radius, '#ffffff', [6, 5]);
    if (raining(s)) rain(w, h, t);

    for (const id of calls) {
      // a gunsight round the city: tap it to take over there
      const c = toScreen(placeOf(id).pos),
        r = 24 + (calm ? 0 : 3 * Math.sin(t * 6));
      g.strokeStyle = '#fcee09';
      g.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        g.beginPath();
        g.arc(c.x, c.y, r, a - 0.5, a + 0.5);
        g.stroke();
      }
      tag('⌖ DEFEND', c.x, c.y + r + 15, '#fcee09');
    }
    g.lineWidth = 1;
    if (coach) here(coach, t);

    salvos = salvos.filter((x) => (x.age += dt * 0.9) < 1 || void burst(x.to));
    for (const x of salvos)
      for (let i = 0; i < 3; i++) {
        const k = x.age - i * 0.05;
        if (k <= 0) continue;
        const p = toScreen({ x: x.from.x + (x.to.x - x.from.x) * k, y: x.from.y + (x.to.y - x.from.y) * k });
        g.fillStyle = i ? '#ffffff88' : '#fff';
        g.fillRect(p.x - 3, p.y - 3, 6, 6);
      }
    for (const f of scouts) {
      const was = f.gone;
      f.gone += dt * SCOUT_SPEED;
      const p = along(f.path, Math.min(f.gone, f.flown));
      for (const x of f.finds)
        if (x.at > was && x.at <= f.gone) mark(s.units.find((u) => u.id === x.id)!.pos, '#fcee09', 26, false);
      if (f.gone < f.flown) {
        ring(p, SCOUT.sight, '#ffffffb0', [3, 4]);
        craft(SHAPES.drone, p, along(f.path, f.gone + 1), 1.4, '#ffffff');
      } else if (f.lost) mark(p, '#ff2a6d', 30, true);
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
    g.lineWidth = 1;
  }

  const mark = (pos: Pt, color: string, size: number, hot = size > 20) =>
    marks.push({ pos: { ...pos }, color, size, hot, age: 0 });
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
    /** A cross where the player shot something down. */
    note: (p: Pt, text: string) => notes.push({ pos: { ...p }, text, age: 0 }),
    /** Something was shot down. */
    blast: (p: Pt, type: ThreatType) =>
      mark(
        p,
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
