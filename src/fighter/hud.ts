// What the pilot reads: the head-up display drawn over the view, and the three screens in the panel.
import {
  ARMS,
  BURNER,
  SPECS,
  add,
  bankOf,
  chasing,
  cross,
  dot,
  height,
  inSight,
  leadPoint,
  len,
  nose,
  right,
  scale,
  seeker,
  sub,
  threat,
  unit,
  type Bogey,
  type BogeyType,
  type State,
  type Vec,
} from './sim';
import { GOOD } from './coach';
import { SCREEN, type View } from './scene';

const FONT = '"Share Tech Mono", monospace';
const GREEN = '#5dff9b';
const COLOR: Record<BogeyType, string> = { jet: '#ff5a72', cruise: '#ffb03b', drone: '#ffe45c', decoy: '#b9c6d2' };
const deg = (a: number) => (a * 180) / Math.PI;
const KNOTS = 1.944,
  FEET = 3.281;
export const compass = (d: Vec, course: number) => ((Math.round(deg(Math.atan2(d.x, d.z)) + course) % 360) + 360) % 360;
/** A decoy looks like a cruise missile until the pilot is near enough to see it. */
export const seenAs = (s: State, b: Bogey): BogeyType =>
  b.type === 'decoy' && len(sub(b.pos, s.pos)) > 2500 ? 'cruise' : b.type;

/** Something that just happened, written where it happened. */
export interface Note {
  pos: Vec;
  text: string;
  color: string;
  age: number;
}
export interface HudOpts {
  course: number;
  place: string;
  /** where the mouse holds the stick, when flying help is off */
  stick: { x: number; y: number } | null;
  /** where the mouse points the aircraft */
  aim: Vec | null;
  notes: readonly Note[];
  /** the line below the view says what to do, so the warnings need no words here */
  coached: boolean;
  strain: number;
  time: number;
}

export function drawHud(canvas: HTMLCanvasElement, view: View, s: State, o: HudOpts): void {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const f = h / 2 / Math.tan(view.fov() / 2),
    small = Math.min(1, Math.max(0.95, f / 620)); // smaller than this cannot be read on a phone
  const at = (d: Vec) => {
    const p = view.local(d);
    return p.z < 0.05 ? null : { x: w / 2 + (p.x / p.z) * f, y: h / 2 - (p.y / p.z) * f };
  };
  const font = (px: number, bold = false) => (g.font = `${bold ? 'bold ' : ''}${Math.round(px * small)}px ${FONT}`);

  if (s.setup.rain) rain();

  // the grey and black at the edges in a long hard turn, and red when hurt
  if (o.strain > 0.02) {
    const v = g.createRadialGradient(
      w / 2,
      h / 2,
      h * (0.75 - 0.6 * o.strain),
      w / 2,
      h / 2,
      h * (1.15 - 0.45 * o.strain),
    );
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(0,0,0,${Math.min(0.96, o.strain * 1.3)})`);
    g.fillStyle = v;
    g.fillRect(0, 0, w, h);
  }

  const n = nose(s),
    c = at(n);
  g.lineWidth = 1.4;
  g.shadowColor = '#02180c';
  g.shadowBlur = 3;
  if (c) headUp(c);
  marks();
  const goal = o.aim && at(o.aim);
  if (goal) {
    // the aircraft follows this ring
    g.strokeStyle = '#ffffff';
    g.beginPath();
    g.arc(goal.x, goal.y, 15 * small, 0, Math.PI * 2);
    g.stroke();
  }
  warnings();
  if (o.stick) {
    // a small cross in a ring: how far the stick is over
    const r = 26 * small,
      x = r + 18,
      y = h - r - 18;
    g.strokeStyle = '#5dff9b66';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = GREEN;
    g.beginPath();
    g.arc(x + o.stick.x * r, y - o.stick.y * r, 3.5, 0, Math.PI * 2);
    g.fill();
  }
  g.shadowBlur = 0;

  /** Drops rush past from ahead, seen through the glass only: none over the dashboard. */
  function rain(): void {
    const n = nose(s),
      r = right(s),
      u = cross(n, r);
    const drop = (turn: number, off: number) => {
      const side = Math.cos(turn) * Math.sin(off),
        up = Math.sin(turn) * Math.sin(off),
        ahead = Math.cos(off);
      if (up < -0.11 - 0.2 * Math.abs(side)) return null;
      return at(add(add(scale(n, ahead), r, side), u, up));
    };
    g.strokeStyle = '#d4e4f266';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 160; i++) {
      const turn = i * 2.39996,
        k = (i * 0.7549 + s.time * 1.9) % 1,
        off = 0.1 + 1.3 * k * k,
        from = drop(turn, off),
        to = drop(turn, off + 0.015 + 0.08 * k);
      if (!from || !to) continue;
      g.moveTo(from.x, from.y);
      g.lineTo(to.x, to.y);
    }
    g.stroke();
  }

  /** Fixed to the aircraft: it moves out of view when the pilot looks away. */
  function headUp({ x: cx, y: cy }: { x: number; y: number }): void {
    const R = f * 0.265;
    g.strokeStyle = g.fillStyle = GREEN;
    g.save();
    g.beginPath();
    g.arc(cx, cy + R * 0.12, R, 0, Math.PI * 2);
    g.clip();
    // pitch ladder: every line is where that angle really is outside
    const hdg = Math.atan2(n.x, n.z),
      side: Vec = { x: Math.cos(hdg), y: 0, z: -Math.sin(hdg) },
      p0 = deg(Math.asin(n.y));
    font(11);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let a = Math.max(-85, Math.ceil((p0 - 20) / 5) * 5); a <= Math.min(85, p0 + 20); a += 5) {
      const t = (a * Math.PI) / 180,
        mid: Vec = { x: Math.sin(hdg) * Math.cos(t), y: Math.sin(t), z: Math.cos(hdg) * Math.cos(t) };
      const pt = (k: number) => at({ x: mid.x + side.x * k, y: mid.y, z: mid.z + side.z * k });
      const wide = a === 0 ? 0.6 : 0.105;
      for (const k of [-1, 1]) {
        const p = pt(k * 0.042),
          q = pt(k * wide);
        if (!p || !q) continue;
        g.setLineDash(a < 0 ? [5, 4] : []);
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(q.x, q.y);
        g.stroke();
        if (!a) continue;
        const e = pt(k * (wide + 0.022));
        if (e) g.fillText(String(Math.abs(a)), e.x, e.y);
      }
    }
    g.setLineDash([]);
    g.restore();

    // where the aircraft is really going
    const v = at(s.dir);
    if (v) {
      g.beginPath();
      g.arc(v.x, v.y, 6 * small, 0, Math.PI * 2);
      for (const [x, y] of [
        [-1, 0],
        [1, 0],
        [0, -1],
      ]) {
        g.moveTo(v.x + x * 6 * small, v.y + y * 6 * small);
        g.lineTo(v.x + x * 14 * small, v.y + y * 14 * small);
      }
      g.stroke();
    }
    // gun cross
    g.beginPath();
    for (const [x, y] of [
      [-1, 0],
      [1, 0],
      [0, 1],
      [0, -1],
    ]) {
      g.moveTo(cx + x * 3, cy + y * 3);
      g.lineTo(cx + x * 10, cy + y * 10);
    }
    g.stroke();

    // speed on the left, height on the right, in the units pilots use
    const bx = f * 0.3,
      box = (x: number, text: string, right: boolean) => {
        font(16, true);
        const bw = 62 * small,
          bh = 22 * small;
        g.strokeRect(right ? x : x - bw, cy - bh / 2, bw, bh);
        g.textAlign = 'right';
        g.textBaseline = 'middle';
        g.fillText(text, right ? x + bw - 6 : x - 6, cy + 1);
      };
    box(cx - bx, String(Math.round(s.speed * KNOTS)), false);
    box(cx + bx, (Math.round((s.pos.y * FEET) / 10) * 10).toLocaleString('en-US'), true);
    font(12);
    g.textAlign = 'right';
    const lines = (x: number, list: string[], y0: number) =>
      list.forEach((t, i) => g.fillText(t, x, y0 + i * 15 * small));
    lines(
      cx - bx - 4,
      [
        `G ${s.g.toFixed(1)}`,
        `M ${(s.speed / 330).toFixed(2)}`,
        s.throttle > BURNER ? 'BURNER' : `THR ${Math.round((s.throttle / BURNER) * 100)}`,
      ],
      cy + 26 * small,
    );
    const land = height(s) * FEET;
    lines(
      cx + bx + 58 * small,
      [land < 5000 ? `R ${Math.round(land / 10) * 10}` : '', `FLR ${s.flares}`],
      cy + 26 * small,
    );
    // heading tape
    const y = cy - R * 0.86,
      here = compass(n, o.course);
    g.textAlign = 'center';
    for (let d = -25; d <= 25; d++) {
      const a = (here + d + 360) % 360;
      if (a % 5) continue;
      const x = cx + (d / 25) * R * 0.72;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y - (a % 10 ? 4 : 8) * small);
      g.stroke();
      font(11);
      if (a % 10 === 0) g.fillText(String(a / 10).padStart(2, '0'), x, y - 16 * small);
    }
    font(13, true);
    g.fillText(`▲ ${String(here).padStart(3, '0')}`, cx, y + 11 * small);
    // the chosen weapon under the cross
    const kind = s.weapon,
      left = kind === 'gun' ? s.rounds : s.arms[kind];
    font(14, true);
    g.fillText(`${{ radar: 'RADAR MSL', heat: 'HEAT MSL', gun: 'GUN' }[kind]}  ${left}`, cx, cy + R * 0.84);
    if (kind === 'heat') {
      g.beginPath();
      g.arc(cx, cy, Math.tan(ARMS.heat.cone * 0.62) * f, 0, Math.PI * 2);
      g.globalAlpha = 0.4;
      g.stroke();
      g.globalAlpha = 1;
    }
  }

  /** Shown inside the visor, wherever the pilot looks. */
  function marks(): void {
    const chosen = s.lock?.id ?? null,
      seekers = s.weapon === 'gun' ? [] : inSight(s);
    for (const b of s.bogeys) {
      const v = sub(b.pos, s.pos),
        far = len(v),
        d = unit(v),
        p = at(d),
        as = seenAs(s, b),
        mine = b.id === chosen;
      if (!p || p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40) {
        if (mine || (chosen === null && b === s.bogeys[0]))
          arrow(d, mine ? GREEN : COLOR[as], `${SPECS[as].name} ${(far / 1000).toFixed(1)}`);
        continue;
      }
      const r = Math.max(9, Math.min(34, (14 * f) / far)) * (mine ? 1.25 : 1);
      g.strokeStyle = g.fillStyle = COLOR[as];
      g.lineWidth = mine ? 2 : 1.2;
      g.globalAlpha = mine || seekers.includes(b) ? 1 : 0.8;
      if (b.mind !== 'in') {
        // a jet that has turned on the player
        g.beginPath();
        g.moveTo(p.x, p.y - r * 1.3);
        g.lineTo(p.x + r * 1.2, p.y + r * 0.8);
        g.lineTo(p.x - r * 1.2, p.y + r * 0.8);
        g.closePath();
        g.stroke();
      } else g.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
      font(12, mine);
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(`${SPECS[as].name} ${(far / 1000).toFixed(1)} km`, p.x, p.y - r * 1.3 - 5);
      if (b.hp < SPECS[b.type].hp)
        // hits so far, and hits still needed
        for (let i = 0; i < SPECS[b.type].hp; i++) {
          g.fillStyle = i < b.hp ? '#ffffff' : '#ff2a4d';
          g.fillRect(p.x - SPECS[b.type].hp * 4 + i * 8 + 1, p.y + r * 1.3 + 4, 6, 4);
        }
      if (mine) {
        const rail = s.weapon === 'gun' || !s.arms[s.weapon] ? null : seeker(s.setup, s.weapon),
          part = rail && s.lock ? Math.min(1, s.lock.held / rail.lock) : 0;
        if (rail) {
          g.strokeStyle = GREEN;
          g.beginPath();
          g.arc(p.x, p.y, r * 1.75, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * part);
          g.stroke();
          if (part >= 1 && far < GOOD[s.weapon as 'radar' | 'heat'] && !chasing(s, b.id)) {
            font(16, true);
            g.fillStyle = Math.sin(o.time * 14) > -0.3 ? GREEN : '#ffffff';
            g.fillText('SHOOT', p.x, p.y + r * 1.75 + 17);
          }
        }
        if (far < 3200) {
          // hold the gun cross on this ring and the shells will meet the target
          const l = at(unit(sub(leadPoint(s, b), s.pos)));
          if (l) {
            g.strokeStyle = far < ARMS.gun.range ? GREEN : '#5dff9b88';
            g.lineWidth = 2;
            g.beginPath();
            g.arc(l.x, l.y, 9 * small, 0, Math.PI * 2);
            g.moveTo(p.x, p.y);
            g.lineTo(l.x, l.y);
            g.stroke();
            g.fillStyle = GREEN;
            g.fillRect(l.x - 1.5, l.y - 1.5, 3, 3);
          }
        }
      }
      g.globalAlpha = 1;
      g.lineWidth = 1.4;
    }
    // the player's own missiles, and how long they still need
    for (const m of s.missiles) {
      const goal = m.mine && m.target ? s.bogeys.find((b) => b.id === m.target) : null,
        p = goal && at(unit(sub(m.pos, s.pos))),
        q = goal && at(unit(sub(goal.pos, s.pos)));
      if (!p || !q || !goal) continue;
      g.strokeStyle = g.fillStyle = '#ffffff';
      g.globalAlpha = 0.8;
      g.setLineDash([3, 5]);
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(q.x, q.y);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.moveTo(p.x, p.y - 6);
      g.lineTo(p.x + 6, p.y);
      g.lineTo(p.x, p.y + 6);
      g.lineTo(p.x - 6, p.y);
      g.fill();
      g.globalAlpha = 1;
    }
    for (const x of o.notes) {
      const p = at(unit(sub(x.pos, s.pos)));
      if (!p) continue;
      g.globalAlpha = Math.min(1, (2.6 - x.age) * 1.5);
      g.fillStyle = x.color;
      g.textAlign = 'center';
      font(18, true);
      g.fillText(x.text, p.x, p.y - 18 - x.age * 14);
      g.globalAlpha = 1;
    }
    // the city behind the fight
    const home = sub({ x: 0, y: s.pos.y - height(s) + 60, z: 0 }, s.pos),
      p = at(unit(home));
    if (p) {
      g.fillStyle = '#8fdcff';
      font(12);
      g.textAlign = 'center';
      g.fillText(`◆ ${o.place.toUpperCase()} ${(len(home) / 1000).toFixed(0)} km`, p.x, p.y);
    }
  }
  /** Points to something outside the view: which way to turn the head, or the aircraft. */
  function arrow(d: Vec, color: string, label: string): void {
    const q = view.local(d),
      a = Math.atan2(q.x, q.y),
      r = Math.min(w, h) * 0.33,
      x = w / 2 + Math.sin(a) * r,
      y = h / 2 - Math.cos(a) * r;
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, -13);
    g.lineTo(9, 7);
    g.lineTo(-9, 7);
    g.closePath();
    g.fill();
    g.restore();
    font(12, true);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, w / 2 + Math.sin(a) * (r - 24), h / 2 - Math.cos(a) * (r - 24));
  }

  function warnings(): void {
    const t = threat(s),
      blink = Math.sin(o.time * 16) > -0.2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (t) {
      arrow(unit(sub(t.missile.pos, s.pos)), '#ff2a4d', `${(t.far / 1000).toFixed(1)}`);
      if (blink && !o.coached) {
        font(20, true);
        g.fillStyle = '#ff2a4d';
        g.fillText(t.far < 2500 ? 'MISSILE — FLARES + HARD TURN' : 'MISSILE — TURN ACROSS IT', w / 2, h * 0.27);
      }
    }
    if (s.saved && blink && !o.coached) {
      font(24, true);
      g.fillStyle = '#ffb03b';
      g.fillText('PULL UP', w / 2, h * 0.62);
    }
    if (s.speed < 120) {
      font(16, true);
      g.fillStyle = '#ffb03b';
      g.fillText('SLOW — MORE THROTTLE', w / 2, h * 0.67);
    }
  }
}

/** The three screens in the panel: radar, attitude, stores. */
export function drawScreens(g: CanvasRenderingContext2D, s: State, course: number): void {
  const S = SCREEN,
    label = (x: number, y: number, t: string, c = '#5dff9b', px = 15, a: CanvasTextAlign = 'left') => {
      g.font = `bold ${px}px ${FONT}`;
      g.fillStyle = c;
      g.textAlign = a;
      g.fillText(t, x, y);
    };
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#020a08';
  g.fillRect(0, 0, S * 3, S);

  // radar: the aircraft at the bottom, looking ahead
  const reach = Math.max(8000, Math.min(32000, Math.max(0, ...s.bogeys.map((b) => len(sub(b.pos, s.pos)))) * 1.15)),
    k = (S - 46) / reach,
    ox = S / 2,
    oy = S - 20,
    flat = unit({ x: s.dir.x, y: 0, z: s.dir.z }),
    side = { x: flat.z, y: 0, z: -flat.x };
  g.save();
  g.beginPath();
  g.rect(0, 0, S, S);
  g.clip();
  g.strokeStyle = '#1d6b48';
  g.lineWidth = 1.5;
  for (const q of [1 / 3, 2 / 3, 1]) {
    g.beginPath();
    g.arc(ox, oy, reach * q * k, -Math.PI * 0.86, -Math.PI * 0.14);
    g.stroke();
  }
  for (const a of [-1, 0, 1]) {
    g.beginPath();
    g.moveTo(ox, oy);
    g.lineTo(ox + Math.sin(a * 0.6) * reach * k, oy - Math.cos(a * 0.6) * reach * k);
    g.stroke();
  }
  const spot = (p: Vec) => {
    const v = sub(p, s.pos);
    return { x: ox + dot(v, side) * k, y: oy - dot(v, flat) * k };
  };
  for (const b of s.bogeys) {
    const p = spot(b.pos),
      as = seenAs(s, b);
    g.fillStyle = COLOR[as];
    const z = as === 'jet' ? 6 : 4.5;
    g.fillRect(p.x - z, p.y - z, z * 2, z * 2);
    if (b.id === s.lock?.id) {
      g.strokeStyle = '#ffffff';
      g.beginPath();
      g.arc(p.x, p.y, 12, 0, Math.PI * 2);
      g.stroke();
      label(p.x + 16, p.y + 5, `${(len(sub(b.pos, s.pos)) / 1000).toFixed(1)}`, '#ffffff', 14);
    }
  }
  for (const m of s.missiles) {
    const p = spot(m.pos);
    g.fillStyle = m.mine ? '#ffffff' : '#ff2a4d';
    g.beginPath();
    g.arc(p.x, p.y, m.mine ? 2.5 : 5, 0, Math.PI * 2);
    g.fill();
  }
  const home = spot({ x: 0, y: 0, z: 0 });
  label(Math.max(20, Math.min(S - 20, home.x)), Math.max(30, Math.min(S - 6, home.y)), '◆', '#8fdcff', 18, 'center');
  label(8, 18, `RDR ${Math.round(reach / 1000)} KM`);
  label(S - 8, 18, `${s.bogeys.length} TGT`, '#5dff9b', 15, 'right');
  g.restore();

  // attitude: sky and ground that stay level while the aircraft leans
  g.save();
  g.beginPath();
  g.rect(S, 0, S, S);
  g.clip();
  const cx = S * 1.5,
    cy = S * 0.47,
    R = S * 0.36,
    pitch = Math.asin(s.dir.y);
  g.save();
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.clip();
  g.translate(cx, cy);
  g.rotate(-bankOf(s));
  g.fillStyle = '#1f6fb8';
  g.fillRect(-S, -S, S * 2, S * 2);
  g.fillStyle = '#70492a';
  g.fillRect(-S, pitch * 150, S * 2, S * 2);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2;
  for (let a = -60; a <= 60; a += 10) {
    const y = pitch * 150 - ((a * Math.PI) / 180) * 150,
      q = a ? (a % 20 ? 12 : 24) : S;
    g.beginPath();
    g.moveTo(-q, y);
    g.lineTo(q, y);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = '#ffcc33';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx - 44, cy);
  g.lineTo(cx - 16, cy);
  g.lineTo(cx, cy + 10);
  g.lineTo(cx + 16, cy);
  g.lineTo(cx + 44, cy);
  g.stroke();
  label(cx, S - 10, `HDG ${String(compass(s.dir, course)).padStart(3, '0')}`, '#ffffff', 17, 'center');
  g.restore();

  // stores and state
  const x0 = S * 2;
  g.strokeStyle = '#2d8a60';
  g.lineWidth = 2;
  g.beginPath();
  const top: [number, number][] = [
    [128, 24],
    [137, 62],
    [142, 100],
    [206, 150],
    [206, 164],
    [145, 160],
    [143, 184],
    [166, 204],
    [166, 212],
    [128, 206],
  ];
  top.forEach(([x, y], i) => (i ? g.lineTo(x0 + x, y) : g.moveTo(x0 + x, y)));
  [...top].reverse().forEach(([x, y]) => g.lineTo(x0 + 256 - x, y));
  g.stroke();
  const rails: [number, 'radar' | 'heat', number][] = [];
  for (let i = 0; i < 4; i++)
    rails.push(
      [128 + (i % 2 ? -1 : 1) * (28 + Math.floor(i / 2) * 18), 'radar', i],
      [128 + (i % 2 ? -1 : 1) * (64 + Math.floor(i / 2) * 14), 'heat', i],
    );
  for (const [x, kind, i] of rails) {
    const there = i < s.arms[kind];
    g.fillStyle = there ? (kind === s.weapon ? '#ffffff' : '#5dff9b') : '#143c2b';
    g.fillRect(x0 + x - 3, 122 + Math.abs(x - 128) * 0.25, 6, 26);
  }
  label(x0 + 8, 18, `RDR ${s.arms.radar}  HEAT ${s.arms.heat}`);
  label(x0 + S - 8, 18, `GUN ${s.rounds}`, s.rounds ? '#5dff9b' : '#ff2a4d', 15, 'right');
  label(x0 + 8, S - 28, `FLARES ${s.flares}`, s.flares ? '#5dff9b' : '#ff2a4d');
  label(x0 + S - 8, S - 28, `HULL ${Math.max(0, Math.round(s.hp))}%`, s.hp > 60 ? '#5dff9b' : '#ff2a4d', 15, 'right');
  g.fillStyle = '#143c2b';
  g.fillRect(x0 + 8, S - 18, S - 16, 9);
  g.fillStyle = s.throttle > BURNER ? '#ff9a2e' : '#5dff9b';
  g.fillRect(x0 + 8, S - 18, (S - 16) * s.throttle, 9);
  g.strokeStyle = '#1d6b48';
  for (const x of [S, S * 2]) g.strokeRect(x - 1, 0, 2, S);
}
