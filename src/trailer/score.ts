// The trailer's sound: ten seconds of music and blasts, worked out in the background into recordings. That way
// it can start at any moment, as browsers allow sound only after a first tap, which may come halfway through.
import { BURNER, DOME_HITS, GUN_HITS, KILL, LENGTH, LIT, SALVO, SHOTS, THROUGH, TITLE_AT, type ShotId } from './cues';

const RATE = 32000,
  TAIL = 1.6; // seconds of echo after the end
const from = Object.fromEntries(SHOTS.map((s) => [s.id, s.from])) as Record<ShotId, number>;

/** Semitones above the A of 55 Hz. */
const note = (n: number) => 55 * 2 ** (n / 12);

/**
 * Worked out in pieces, side by side: everything that begins between two of these moments. The first piece is short, so
 * that it is there when the trailer starts.
 */
export const PIECES = [0, from.swarm - 0.01, from.chase - 0.01, LENGTH] as const;

let seed = 9;
/** Chance, but the same one every time. */
const luck = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;

/** What all pieces are made with: the echo of a wide valley, and two kinds of noise. */
function makeStock() {
  const make = (channels: number, seconds: number) =>
    new AudioBuffer({ numberOfChannels: channels, length: Math.floor(RATE * seconds), sampleRate: RATE });
  const valley = make(2, 2.4),
    white = make(1, 3),
    brown = make(1, 3);
  for (let ch = 0; ch < 2; ch++) {
    const d = valley.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / RATE;
      low += (luck() * 2 - 1 - low) * Math.max(0.05, 0.6 - t * 0.3);
      d[i] = low * Math.exp(-t * 2.3) * Math.min(1, t * 60);
    }
  }
  const w = white.getChannelData(0),
    b = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < w.length; i++) {
    w[i] = luck() * 2 - 1;
    last = (last + 0.03 * w[i]) / 1.03;
    b[i] = last * 4;
  }
  return { valley, white, brown };
}

/** One piece, on a tape that starts at 0 like the trailer. */
export function renderPiece(n: number, { valley, white, brown } = makeStock()): Promise<AudioBuffer> {
  const [begin, stop] = PIECES.slice(n, n + 2),
    c = new OfflineAudioContext(2, Math.ceil((stop + (stop < LENGTH ? 2.6 : TAIL)) * RATE), RATE);
  const mine = (t: number) => t >= begin && t < stop;

  // ---------- the desk ----------
  const out = c.createDynamicsCompressor();
  out.threshold.value = -4;
  out.ratio.value = 18;
  out.attack.value = 0.002;
  out.release.value = 0.12;
  const level = c.createGain();
  level.gain.value = 0.62;
  level.connect(out).connect(c.destination);
  const echo = c.createConvolver(),
    toEcho = c.createGain(),
    back = c.createGain();
  echo.buffer = valley;
  back.gain.value = 0.5;
  toEcho.connect(echo).connect(back).connect(level);
  const dirt = c.createWaveShaper();
  dirt.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(((i - 256) / 256) * 3.2) * 0.9);
  dirt.connect(level);
  const dirtEcho = c.createGain();
  dirtEcho.gain.value = 0.35;
  dirt.connect(dirtEcho).connect(toEcho);

  // ---------- the parts everything is made of ----------
  /** Up in `a` seconds, down again over `d`. */
  function shape(p: AudioParam, t: number, a: number, peak: number, d: number, hold = 0): void {
    p.setValueAtTime(0.0001, t);
    p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
    p.setValueAtTime(Math.max(peak, 0.0002), t + a + hold);
    p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
  }
  /** A place between left (-1) and right (1), with this much echo. There are only a few, and the sounds share them. */
  const places = new Map<string, AudioNode>();
  function place(pan: number, wet: number): AudioNode {
    const x = Math.round(pan * 4) / 4,
      y = Math.round(wet * 5) / 5,
      known = places.get(`${x} ${y}`);
    if (known) return known;
    const p = c.createStereoPanner(),
      w = c.createGain();
    p.pan.value = x;
    w.gain.value = y;
    p.connect(level);
    p.connect(w).connect(toEcho);
    places.set(`${x} ${y}`, p);
    return p;
  }
  /** Moves once in 128 samples and not with every one: a tenth of the work, and it sounds the same. */
  function filter(kind: BiquadFilterType, q: number): BiquadFilterNode {
    const f = c.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    try {
      f.frequency.automationRate = f.Q.automationRate = f.gain.automationRate = f.detune.automationRate = 'k-rate';
    } catch {
      /* a browser with its own idea of it */
    }
    return f;
  }
  function tone(
    kind: OscillatorType,
    f0: number,
    f1: number,
    t: number,
    a: number,
    d: number,
    vol: number,
    to: AudioNode,
    bend = d,
  ): void {
    if (!mine(t)) return;
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = kind;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + bend);
    shape(g.gain, t, a, vol, d);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + a + d + 0.02);
  }
  function hiss(
    src: AudioBuffer,
    kind: BiquadFilterType,
    f0: number,
    f1: number,
    q: number,
    t: number,
    a: number,
    d: number,
    vol: number,
    to: AudioNode,
    hold = 0,
  ): void {
    if (!mine(t)) return;
    const n = c.createBufferSource(),
      f = filter(kind, q),
      g = c.createGain();
    n.buffer = src;
    n.loop = true;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + a + hold + d);
    shape(g.gain, t, a, vol, d, hold);
    n.connect(f).connect(g).connect(to);
    n.start(t, luck() * 2);
    n.stop(t + a + hold + d + 0.02);
  }

  // ---------- instruments ----------
  const boom = (t: number, vol: number, long = 1): void => {
    const p = place(0, 0.5);
    tone('sine', 105, 30, t, 0.004, 0.9 * long, vol, p, 0.4);
    tone('triangle', 62, 36, t, 0.006, 0.5 * long, vol * 0.5, p, 0.3);
    hiss(white, 'lowpass', 2600, 90, 0.4, t, 0.003, 0.5 * long, vol * 0.42, p);
  };
  /** The big brass of every trailer. */
  const braam = (t: number, n: number, long: number, vol: number): void => {
    if (!mine(t)) return;
    const f = filter('lowpass', 1.4),
      g = c.createGain();
    f.frequency.setValueAtTime(140, t);
    f.frequency.exponentialRampToValueAtTime(2100, t + 0.09);
    f.frequency.exponentialRampToValueAtTime(260, t + long);
    shape(g.gain, t, 0.03, vol, long * 0.75, long * 0.25);
    f.connect(g).connect(dirt);
    for (const [step, v] of [
      [0, 1],
      [12, 0.8],
      [19, 0.5],
      [24, 0.42],
      [31, 0.2],
    ])
      for (const off of [-11, 0, 9]) {
        const o = c.createOscillator(),
          v2 = c.createGain();
        o.type = 'sawtooth';
        o.frequency.value = note(n + step);
        o.detune.setValueAtTime(off - 30, t);
        o.detune.linearRampToValueAtTime(off, t + 0.08);
        v2.gain.value = v * 0.16;
        o.connect(v2).connect(f);
        o.start(t);
        o.stop(t + long + 0.05);
      }
  };
  const drum = (t: number, vol: number, pan = 0): void => {
    const p = place(pan, 0.35);
    tone('sine', 170, 52, t, 0.002, 0.26, vol, p, 0.1);
    hiss(white, 'bandpass', 420, 180, 0.8, t, 0.002, 0.12, vol * 0.6, p);
  };
  const tick = (t: number, vol: number): void =>
    hiss(white, 'highpass', 6500, 8000, 0.5, t, 0.001, 0.045, vol, place(luck() * 0.8 - 0.4, 0.1));
  const string = (t: number, n: number, vol: number, pan: number): void => {
    const f = filter('lowpass', 2);
    f.frequency.setValueAtTime(3400, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.12);
    f.connect(place(pan, 0.3));
    for (const off of [-0.09, 0, 0.08]) tone('sawtooth', note(n + off), note(n + off), t, 0.004, 0.13, vol / 3, f);
  };
  const blast = (t: number, vol: number, pan = 0): void => {
    const p = place(pan, 0.55);
    hiss(white, 'lowpass', 5200, 160, 0.3, t, 0.002, 0.6, vol, p);
    hiss(brown, 'lowpass', 420, 60, 0.3, t, 0.01, 1, vol * 0.9, p);
    tone('sine', 88, 32, t, 0.003, 0.5, vol * 0.8, p, 0.25);
  };
  /** Something passes: loudest at `mid`. */
  const pass = (t: number, mid: number, end: number, vol: number, f: number, left: number, right: number): void => {
    if (!mine(t)) return;
    const n = c.createBufferSource(),
      b = filter('bandpass', 0.9),
      g = c.createGain(),
      p = c.createStereoPanner(),
      w = c.createGain();
    n.buffer = white;
    n.loop = true;
    b.frequency.setValueAtTime(f * 0.7, t);
    b.frequency.exponentialRampToValueAtTime(f * 1.7, mid);
    b.frequency.exponentialRampToValueAtTime(f * 0.35, end);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, mid);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    p.pan.setValueAtTime(left, t);
    p.pan.linearRampToValueAtTime(right, end);
    w.gain.value = 0.3;
    n.connect(b).connect(g).connect(p).connect(level);
    p.connect(w).connect(toEcho);
    n.start(t, luck() * 2);
    n.stop(end + 0.02);
  };

  // ---------- 1: quiet, then the alarm ----------
  boom(0.02, 0.8, 1.3);
  hiss(brown, 'lowpass', 90, 300, 0.7, 0, 0.8, 1.3, 0.34, place(0, 0.3));
  for (const [t, v] of [
    [0.3, 0.3],
    [0.8, 0.36],
  ]) {
    tone('sine', 1244, 1230, t, 0.004, 0.5, v, place(0.2, 0.9));
    tone('sine', 2489, 2460, t, 0.004, 0.16, v * 0.3, place(0.2, 0.9));
  }
  for (let i = 0; i < 4; i++) {
    const t = 1 + i * 0.25;
    tone('square', 392, 392, t, 0.004, 0.09, 0.09 + i * 0.025, place(-0.3, 0.5));
    tone('square', 311, 311, t + 0.11, 0.004, 0.09, 0.09 + i * 0.025, place(0.3, 0.5));
  }
  pass(1.1, 1.97, 2.06, 0.5, 900, 0, 0);

  // ---------- the chase of strings and drums under everything that flies ----------
  const root = (t: number) => (t < from.gun ? 5 : t < from.salvo ? 8 : t < from.chase ? 3 : t < from.strike ? 1 : 0);
  const figure = [0, 0, 7, 0, 12, 0, 7, 3];
  for (let i = 0, t = from.swarm; t < from.space - 0.06; i++, t = from.swarm + i * 0.125) {
    const up = (t - from.swarm) / 5.5,
      loud = i % 4 === 0 ? 1.35 : 1;
    string(t, root(t) + 24 + figure[i % 8], (0.24 + 0.2 * up) * loud, i % 2 ? 0.45 : -0.45);
    if (t >= from.chase) string(t, root(t) + 36 + figure[(i + 4) % 8], 0.17, i % 2 ? -0.6 : 0.6);
    if (i % 4 === 0) drum(t, 0.85 + 0.35 * up);
    else if (t >= from.gun && i % 4 === 3) drum(t, 0.55, 0.3);
    else if (t >= from.chase && i % 2 === 0) drum(t, 0.65, -0.3);
    if (t >= from.gun) tick(t, 0.09 + 0.08 * up);
  }
  for (const [id, n, long] of [
    ['swarm', 5, 1.5],
    ['gun', 8, 1],
    ['salvo', 3, 1],
    ['chase', 1, 1],
    ['strike', 0, 0.9],
  ] as const) {
    braam(from[id], n - 12, long, 0.52);
    boom(from[id], 0.75, 0.8);
  }

  // ---------- 2: hundreds of small engines ----------
  if (mine(from.swarm)) {
    const g = c.createGain(),
      f = filter('bandpass', 0.7),
      end = from.gun;
    f.frequency.setValueAtTime(500, from.swarm);
    f.frequency.exponentialRampToValueAtTime(1500, end - 0.12);
    g.gain.setValueAtTime(0.0001, from.swarm);
    g.gain.exponentialRampToValueAtTime(0.16, from.swarm + 0.5);
    g.gain.exponentialRampToValueAtTime(0.42, end - 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
    f.connect(g).connect(place(0, 0.2));
    for (let i = 0; i < 9; i++) {
      const o = c.createOscillator(),
        f0 = 88 + luck() * 75;
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0, from.swarm);
      o.frequency.linearRampToValueAtTime(f0 * 1.12, end - 0.15);
      o.frequency.linearRampToValueAtTime(f0 * 0.8, end + 0.05);
      o.connect(f);
      o.start(from.swarm);
      o.stop(end + 0.06);
    }
  }
  for (const [t, pan] of [
    [2.55, -0.8],
    [2.95, 0.8],
    [3.3, -0.4],
  ])
    pass(t - 0.22, t, t + 0.3, 0.3, 700, pan, -pan);
  hiss(brown, 'lowpass', 900, 90, 0.4, 2.7, 0.03, 0.9, 0.5, place(0.4, 0.8)); // thunder

  // ---------- 3 and 4: the gun, and the missiles ----------
  for (let t = from.gun + 0.01, i = 0; t < from.salvo - 0.02; t += 0.042, i++) {
    const p = place(i % 2 ? 0.28 : -0.28, 0.16);
    hiss(white, 'lowpass', 3600, 500, 0.6, t, 0.001, 0.055, 0.62, p);
    tone('square', 128, 58, t, 0.001, 0.045, 0.42, p);
  }
  for (const at of GUN_HITS) blast(from.gun + at, 0.62, luck() - 0.5);
  SALVO.forEach((at, i) => {
    const t = Math.max(from.salvo + 0.01, from.salvo + at),
      p = place((i % 3) * 0.6 - 0.6, 0.35);
    hiss(white, 'bandpass', 480, 1500, 0.5, t, 0.03, 0.75, 0.55, p, 0.1);
    hiss(brown, 'lowpass', 700, 200, 0.4, t, 0.02, 0.8, 0.75, p);
  });
  for (const [t, v] of [
    [4.72, 0.24],
    [4.95, 0.2],
    [5.12, 0.26],
    [5.33, 0.24],
  ])
    blast(t, v, luck() * 1.6 - 0.8);

  // ---------- 5 and 6: the jet ----------
  const lit = from.chase + BURNER;
  hiss(brown, 'lowpass', 500, 2600, 0.5, from.chase, 0.12, 0.35, 0.85, place(0, 0.15), 0.6);
  hiss(white, 'bandpass', 700, 1700, 0.7, lit, 0.03, 0.4, 0.36, place(0, 0.15), 0.5);
  blast(lit, 0.34);
  tone('sine', 72, 40, lit, 0.005, 0.5, 0.6, place(0, 0.2));
  pass(from.strike + LIT, from.strike + 0.31, from.strike + 0.48, 0.55, 1900, 0.4, -0.9);
  hiss(white, 'highpass', 900, 2600, 0.4, from.strike + LIT, 0.01, 0.3, 0.2, place(0.2, 0.2));
  const kill = from.strike + KILL;
  blast(kill, 0.85);
  boom(kill, 0.85, 0.7);
  blast(kill + 0.07, 0.4, -0.5);
  pass(from.strike + THROUGH - 0.12, from.space - 0.05, from.space + 0.16, 0.75, 1300, 0.1, -0.2);

  // ---------- 7: nothing but a heart, and something rising ----------
  for (const t of [from.space + 0.06, from.space + 0.56])
    for (const [d, v] of [
      [0, 1.1],
      [0.15, 0.75],
    ])
      tone('sine', 66, 40, t + d, 0.008, 0.18, v, place(0, 0.3));
  for (const [n, off] of [
    [36, 0],
    [36, 0.12],
    [43, -0.08],
    [48, 0.05],
  ])
    tone('sawtooth', note(n + off), note(n + off + 5), from.space, 0.8, 0.08, 0.07, place(off * 4, 0.6), 0.88);
  hiss(white, 'bandpass', 300, 5200, 1.1, from.space, 0.8, 0.05, 0.3, place(0, 0.4));
  // and a held breath before the blow

  // ---------- 8: the name ----------
  boom(TITLE_AT, 1, 2);
  blast(TITLE_AT, 0.7);
  braam(TITLE_AT, -7, 2.2, 0.75);
  braam(TITLE_AT, 5, 1.8, 0.4);
  const slam = TITLE_AT + 0.16;
  for (const [f, v, d] of [
    [523, 0.2, 1.1],
    [1177, 0.16, 0.9],
    [1866, 0.11, 0.7],
    [2794, 0.08, 0.5],
    [4122, 0.05, 0.35],
  ])
    tone('sine', f, f * 0.997, slam, 0.001, d, v, place(0, 0.7));
  drum(slam, 1);
  for (const [i, n] of [17, 24, 29, 33, 36].entries())
    for (const off of [-0.07, 0.07]) {
      const f = filter('lowpass', 1);
      f.frequency.setValueAtTime(400, TITLE_AT);
      f.frequency.linearRampToValueAtTime(2300, TITLE_AT + 0.9);
      f.connect(place(i % 2 ? 0.5 : -0.5, 0.8));
      tone('sawtooth', note(n + off), note(n + off), TITLE_AT + 0.05, 0.4, 2, 0.13, f);
    }
  for (const at of DOME_HITS) {
    const t = TITLE_AT + at;
    tone('sine', 1760, 1244, t, 0.002, 0.5, 0.17, place(luck() - 0.5, 0.9));
    hiss(white, 'bandpass', 2600, 700, 1.2, t, 0.002, 0.22, 0.26, place(luck() - 0.5, 0.6));
    drum(t, 0.6);
  }
  return c.startRendering();
}

/** Plays the recording in step with the picture, from the moment the browser lets it. */
export function createSound(volume: number, onReady: () => void) {
  const Ctx = window.AudioContext as typeof AudioContext | undefined;
  if (!Ctx || typeof OfflineAudioContext === 'undefined') return null;
  let c: AudioContext, gain: GainNode;
  try {
    c = new Ctx({ latencyHint: 'playback' });
    gain = c.createGain();
    gain.gain.value = volume;
    gain.connect(c.destination);
  } catch {
    return null; // no way to play sound here
  }
  const tapes: AudioBuffer[] = [],
    running = new Map<AudioBuffer, AudioBufferSourceNode>();
  let zero = 0, // when the trailer began, on the clock of the speakers
    on = true;
  const stock = makeStock();
  (function next(n: number): void {
    if (n > PIECES.length - 2 || c.state === 'closed') return;
    renderPiece(n, stock).then(
      (tape) => {
        tapes.push(tape);
        onReady();
      },
      () => {
        /* this one stays silent */
      },
    );
    setTimeout(next, 0, n + 1); // the page has other things to do in between
  })(0);
  const halt = () => {
    for (const src of running.values()) src.stop();
    running.clear();
  };
  c.addEventListener('statechange', onReady);
  return {
    /** Whether the browser still waits for a tap. */
    get blocked() {
      return c.state !== 'running';
    },
    get on() {
      return on;
    },
    set on(v: boolean) {
      on = v;
      if (!on) halt();
    },
    allow: () => void c.resume().catch(() => {}),
    /** Called with every picture: starts each tape where the picture is, or sets them right when they have drifted apart. */
    follow(t: number): void {
      if (!on || c.state !== 'running') return;
      if (Math.abs(c.currentTime - zero - t) > 0.12) {
        halt();
        zero = c.currentTime - t;
      }
      const at = c.currentTime - zero;
      for (const tape of tapes) {
        if (running.has(tape) || at < 0 || at >= tape.duration) continue;
        const src = c.createBufferSource();
        src.buffer = tape;
        src.connect(gain);
        src.start(0, at);
        running.set(tape, src);
      }
    },
    halt,
    /** Fades out over `s` seconds and lets go of the speakers. */
    end(s: number): void {
      gain.gain.setTargetAtTime(0, c.currentTime, s / 4);
      setTimeout(() => {
        halt();
        void c.close().catch(() => {});
      }, s * 1000);
    },
  };
}
