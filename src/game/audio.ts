// Battle sound, synthesised with the Web Audio API: nothing to download or license.
//
// What makes it a battlefield rather than a set of beeps:
// - Space: a generated outdoor reverb (a long, dark tail with valley echoes) on a send bus.
// - Position: sounds are panned to where they happen, and far-off or high-altitude events are
//   quieter, duller and wetter than impacts at the defended asset.
// - Layers: explosions are a crack, a falling body, a sub thump, debris crackle and rolling rumble;
//   rockets roar and flutter as they climb away; the gun buzzes at its fire rate.
// - Variation: every instance is slightly detuned and re-levelled, so a swarm never machine-guns.
// - Mixing: a priority voice budget and ducking keep leaks and alarms clear in a 200-drone swarm.
// - Ambience: wind, ground rumble, a radar ping and a tension drone that swells with the threat.
// Browsers block audio until a user gesture: call unlock() from a click or key handler.
import { load, save } from '../core/storage';

export type Sfx =
  | 'launch'
  | 'launchBig'
  | 'aam'
  | 'gun'
  | 'beam'
  | 'idrone'
  | 'kill'
  | 'killDrone'
  | 'killDecoy'
  | 'killBig'
  | 'miss'
  | 'ew'
  | 'leak'
  | 'leakBig'
  | 'thud'
  | 'damage'
  | 'empty'
  | 'strike'
  | 'impact'
  | 'target'
  | 'alarm'
  | 'stage'
  | 'act'
  | 'click'
  | 'pause'
  | 'win'
  | 'lose';

export interface PlayOpts {
  /** Battlefield x (0 west … 1000 east): stereo position and distance from the defended asset. */
  x?: number;
  /** Where a missile is heading: the sound pans toward it. */
  tx?: number;
  /** Altitude in km: higher is farther away. */
  alt?: number;
  /** Level, 0–1. */
  vol?: number;
  /** Variant: commander action key, stage index, 'resume', 'cl' (cluster), 'surge'. */
  k?: string;
}

interface AudioPrefs {
  muted: boolean;
  volume: number;
}

const KEY = 'audio';
const VERSION = 1;
let prefs: AudioPrefs = load<AudioPrefs>(KEY, VERSION, { muted: false, volume: 0.7 });

// 1 = small and frequent (skipped first when busy), 2 = notable, 3 = always heard.
const PRI: Record<Sfx, 1 | 2 | 3> = {
  launch: 1,
  aam: 1,
  gun: 1,
  idrone: 1,
  kill: 1,
  killDrone: 1,
  killDecoy: 1,
  miss: 1,
  ew: 1,
  launchBig: 2,
  beam: 2,
  killBig: 2,
  thud: 2,
  strike: 2,
  impact: 2,
  leak: 3,
  leakBig: 3,
  damage: 3,
  empty: 3,
  target: 3,
  alarm: 3,
  stage: 3,
  act: 3,
  click: 3,
  pause: 3,
  win: 3,
  lose: 3,
};
// Minimum gap per sound (ms). Small sounds also thin out at faster battle speeds.
const GAP: Partial<Record<Sfx, number>> = {
  launch: 90,
  aam: 130,
  gun: 180,
  idrone: 160,
  kill: 75,
  killDrone: 65,
  killDecoy: 110,
  miss: 120,
  ew: 130,
  launchBig: 140,
  beam: 260,
  killBig: 90,
  thud: 170,
  strike: 160,
  impact: 140,
  leak: 90,
  damage: 120,
};
const BUSY_SMALL = 14; // voices sounding: from here, small sounds are skipped
const BUSY_ALL = 24; //   from here, only priority-3 sounds play
const DUCK: ReadonlySet<Sfx> = new Set<Sfx>(['leak', 'leakBig', 'damage', 'alarm', 'stage', 'empty']);
const STAGE_ROOT = [55, 49, 61.74, 46.25]; // A1, G1, B1, F#1: each stage swell has its own colour

interface Bus {
  c: BaseAudioContext;
  out: GainNode; // master volume, after the limiter
  main: GainNode;
  detail: GainNode; // small sounds: ducked under big ones
  amb: GainNode;
  verb: GainNode; // reverb send
  white: AudioBuffer;
  brown: AudioBuffer;
  crackle: AudioBuffer;
}

type Bank = Partial<Record<Sfx, AudioBuffer[]>>;

interface Mixer {
  bus: Bus;
  last: Partial<Record<Sfx, number>>;
  ends: number[]; // when each sounding voice ends (context time)
  bank: Bank; // baked variants of the frequent sounds
}

interface Place {
  pan: number;
  pan1: number;
  near: number; // 1 at the defended asset, toward 0 far away
}

let live: Mixer | null = null;
let unlocked = false; // set by the first user gesture
let speedK = 1;
let intensity = 0;
let bed: { stop: () => void; tension: GainNode; tone: BiquadFilterNode } | null = null;
const frame = { x0: 0, x1: 1000, ax: 760 };
const HERE: Place = { pan: 0, pan1: 0, near: 1 };

const level = () => (prefs.muted ? 0 : prefs.volume);
const vr = (amt: number) => 1 + (Math.random() * 2 - 1) * amt; // ± random variation
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Filter sweeps update once per 128-sample block instead of every sample: far cheaper, sounds the same. */
const kRate = (p: AudioParam) => {
  try {
    p.automationRate = 'k-rate';
  } catch {
    /* a browser that fixes this parameter's rate */
  }
};

// ---------- the mixing desk ----------
function noiseBuf(c: BaseAudioContext, kind: 'white' | 'brown' | 'crackle'): AudioBuffer {
  const len = Math.floor(c.sampleRate * (kind === 'brown' ? 4 : 2));
  const buf = c.createBuffer(1, len, c.sampleRate),
    d = buf.getChannelData(0);
  let last = 0,
    amp = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w;
    else if (kind === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else {
      // crackle: sparse, sharp pops (debris, fire, a rocket motor)
      if (Math.random() < 0.0011) amp = 0.35 + Math.random() * 0.65;
      d[i] = amp * w;
      amp *= 0.94;
    }
  }
  return buf;
}

/** An outdoor reverb: a long, dark tail (air soaks up the highs) with a few valley echoes. */
function impulse(c: BaseAudioContext): AudioBuffer {
  const rate = c.sampleRate,
    len = Math.floor(rate * 2.5),
    pre = Math.floor(rate * 0.02);
  const ir = c.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / rate,
        a = Math.min(0.985, 0.35 + t * 0.4);
      lp += (Math.random() * 2 - 1 - lp) * (1 - a);
      d[i] = lp * Math.exp(-t * 2.4) * (1 + t * 1.5);
    }
    for (const [s, g] of [
      [0.031, 0.5],
      [0.057, 0.36],
      [0.143, 0.3],
      [0.29, 0.2],
      [0.47, 0.12],
    ]) {
      const at = pre + Math.floor((s + ch * 0.007) * rate);
      for (let j = 0; j < 64 && at + j < len; j++) d[at + j] += g * (Math.random() * 2 - 1) * Math.exp(-j / 14);
    }
  }
  return ir;
}

function buildBus(c: BaseAudioContext, volume: number): Bus {
  const out = c.createGain();
  out.gain.value = volume;
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -18;
  glue.knee.value = 10;
  glue.ratio.value = 3;
  glue.attack.value = 0.008;
  glue.release.value = 0.3;
  const limit = c.createDynamicsCompressor();
  limit.threshold.value = -3;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0.001;
  limit.release.value = 0.12;
  const mix = c.createGain();
  mix.connect(glue).connect(limit).connect(out).connect(c.destination);
  const main = c.createGain(),
    detail = c.createGain(),
    amb = c.createGain();
  main.connect(mix);
  detail.connect(mix);
  amb.connect(mix);
  // reverb send: high-passed so the low end stays dry and tight
  const verb = c.createGain(),
    hp = c.createBiquadFilter(),
    conv = c.createConvolver(),
    ret = c.createGain();
  hp.type = 'highpass';
  hp.frequency.value = 170;
  conv.buffer = impulse(c);
  ret.gain.value = 0.6;
  verb.connect(hp).connect(conv).connect(ret).connect(mix);
  return {
    c,
    out,
    main,
    detail,
    amb,
    verb,
    white: noiseBuf(c, 'white'),
    brown: noiseBuf(c, 'brown'),
    crackle: noiseBuf(c, 'crackle'),
  };
}

/** Where a sound sits: stereo from battlefield x, distance from the defended asset and altitude. */
function where(o: PlayOpts): Place {
  const w = Math.max(1, frame.x1 - frame.x0);
  const px = (x: number) => clamp(((x - frame.x0) / w) * 2 - 1, -1, 1) * 0.85;
  const x = o.x ?? frame.ax;
  const up = 55 * Math.log2(1 + Math.max(0, o.alt ?? 0)); // km → battlefield units, compressed like the sky scale
  return { pan: px(x), pan1: px(o.tx ?? x), near: 1 / (1 + Math.hypot(x - frame.ax, up) / 280) };
}

/** One sound's channel strip: level → distance filter → pan → (dry bus, reverb send). */
function strip(b: Bus, t: number, p: Place, vol: number, len: number, small: boolean, wet = 0): AudioNode {
  const c = b.c,
    g = c.createGain(),
    lp = c.createBiquadFilter(),
    send = c.createGain();
  g.gain.value = vol * (0.25 + 0.75 * p.near);
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.value = 650 + 17500 * p.near * p.near;
  send.gain.value = wet || 0.14 + 0.6 * (1 - p.near);
  g.connect(lp);
  let tail: AudioNode = lp;
  if (typeof c.createStereoPanner === 'function') {
    const pan = c.createStereoPanner();
    pan.pan.setValueAtTime(p.pan, t);
    if (p.pan1 !== p.pan) pan.pan.linearRampToValueAtTime(p.pan1, t + len);
    lp.connect(pan);
    tail = pan;
  }
  tail.connect(small ? b.detail : b.main);
  tail.connect(send).connect(b.verb);
  return g;
}

/** Big moments push the small sounds and the ambience down for a beat. */
function duck(b: Bus, t: number): void {
  for (const [p, depth] of [
    [b.detail.gain, 0.4],
    [b.amb.gain, 0.6],
  ] as const) {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(depth, t, 0.02);
    p.setTargetAtTime(1, t + 0.25, 0.35);
  }
}

// ---------- building blocks ----------
function env(p: AudioParam, t: number, a: number, peak: number, d: number, hold = 0): void {
  const pk = Math.max(0.0002, peak);
  p.setValueAtTime(0.0001, t);
  p.exponentialRampToValueAtTime(pk, t + a);
  if (hold > 0) p.setValueAtTime(pk, t + a + hold);
  p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
}

/** An oscillator with a pitch glide and an envelope. */
function tone(
  b: Bus,
  to: AudioNode,
  type: OscillatorType,
  f0: number,
  f1: number,
  t: number,
  d: number,
  peak: number,
  a = 0.005,
  hold = 0,
): void {
  const o = b.c.createOscillator(),
    g = b.c.createGain(),
    end = t + a + hold + d;
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), end);
  env(g.gain, t, a, peak, d, hold);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(end + 0.05);
}

/** Filtered noise with a sweeping filter and an envelope. */
function noise(
  b: Bus,
  to: AudioNode,
  buf: AudioBuffer,
  t: number,
  d: number,
  peak: number,
  type: BiquadFilterType,
  f0: number,
  f1: number,
  q = 0.7,
  a = 0.006,
  hold = 0,
): void {
  const c = b.c,
    s = c.createBufferSource(),
    f = c.createBiquadFilter(),
    g = c.createGain(),
    end = t + a + hold + d;
  s.buffer = buf;
  s.loop = true;
  f.type = type;
  f.Q.value = q;
  if (f1 !== f0) kRate(f.frequency);
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), end);
  env(g.gain, t, a, peak, d, hold);
  s.connect(f).connect(g).connect(to);
  s.start(t, Math.random() * (buf.duration - 0.2));
  s.stop(end + 0.05);
}

/** A gain that wobbles at `rate` Hz: rocket flutter, a gun's fire rate. */
function wobble(b: Bus, to: AudioNode, t: number, len: number, rate: number, depth: number): AudioNode {
  const c = b.c,
    g = c.createGain(),
    lfo = c.createOscillator(),
    d = c.createGain();
  lfo.frequency.value = rate;
  d.gain.value = depth;
  lfo.connect(d).connect(g.gain);
  g.connect(to);
  lfo.start(t);
  lfo.stop(t + len + 0.1);
  return g;
}

/** A layered explosion: size ~0.2 (a drone popping) … 1.5 (a warhead at the gate). Returns its length. */
function boom(b: Bus, to: AudioNode, t: number, size: number): number {
  const s = size,
    k = vr(0.08),
    body = (0.28 + 0.8 * s) * vr(0.1);
  noise(b, to, b.white, t, 0.01 + 0.02 * s, 0.18 + 0.1 * s, 'highpass', 2400 * k, 2400 * k, 0.7, 0.001); // crack
  noise(b, to, b.white, t, body, 0.3 * Math.sqrt(s), 'lowpass', (1200 + 2400 * s) * k, 100, 0.6, 0.003); // body
  tone(b, to, 'sine', 64 * k, 30, t, 0.2 + 0.45 * s, 0.32 * s, 0.003); // sub thump
  if (s >= 0.4) noise(b, to, b.crackle, t + 0.04, 0.3 + 0.8 * s, 0.24 * s, 'bandpass', 2600 * k, 1400, 0.6, 0.02); // debris
  if (s >= 0.75) noise(b, to, b.brown, t + 0.03, 1 + 1.2 * s, 0.26 * s, 'lowpass', 240, 80, 0.5, 0.08); // rolling rumble
  return Math.max(body, s >= 0.75 ? 1.1 + 1.2 * s : 0.3 + 0.8 * s) + 0.15;
}

/** A missile leaving the rail: ignition pop, then a roar that flutters and darkens as it climbs away. */
function rocket(b: Bus, to: AudioNode, t: number, len: number, big: boolean, lvl = 1): void {
  const k = vr(0.07);
  noise(b, to, b.white, t, 0.05, (big ? 0.26 : 0.16) * lvl, 'bandpass', 950 * k, 520, 0.8, 0.002); // ignition
  const fl = wobble(b, to, t, len, (big ? 16 : 22) * k, 0.35);
  noise(
    b,
    fl,
    b.white,
    t + 0.01,
    len * 0.75,
    (big ? 0.3 : 0.17) * lvl,
    'bandpass',
    (big ? 1150 : 1750) * k,
    big ? 230 : 420,
    0.55,
    0.04,
    len * 0.2,
  ); // roar
  noise(b, to, b.brown, t, len * 0.85, (big ? 0.32 : 0.12) * lvl, 'lowpass', big ? 230 : 330, 80, 0.5, 0.03); // body
  if (big) noise(b, to, b.crackle, t + 0.05, len * 0.8, 0.14 * lvl, 'bandpass', 3300 * k, 1700, 0.7, 0.1); // motor crackle
}

/** A rotary cannon burst: a buzz at the fire rate, a crack per round, the mount's thump. */
function gunBurst(b: Bus, to: AudioNode, t: number): number {
  const c = b.c,
    len = 0.38 + Math.random() * 0.3,
    rate = 68 + Math.random() * 14;
  const o = c.createOscillator(),
    f = c.createBiquadFilter(),
    g = c.createGain();
  o.type = 'sawtooth';
  o.frequency.value = rate;
  f.type = 'bandpass';
  f.frequency.value = 650;
  f.Q.value = 0.9;
  env(g.gain, t, 0.01, 0.06, 0.08, len);
  o.connect(f).connect(g).connect(to);
  o.start(t);
  o.stop(t + len + 0.15);
  const gate = wobble(b, to, t, len, rate, 0.8);
  noise(b, gate, b.white, t, 0.06, 0.05, 'highpass', 2300, 2300, 0.7, 0.004, len); // a crack per round
  noise(b, to, b.brown, t, 0.12, 0.09, 'lowpass', 170, 120, 0.5, 0.01, len); // the mount
  return len + 0.3;
}

/** The laser: a charge-up whine, then an FM shimmer with plasma sizzle. */
function laser(b: Bus, to: AudioNode, t: number): number {
  const c = b.c,
    k = vr(0.05),
    on = t + 0.18;
  tone(b, to, 'sine', 240 * k, 1700 * k, t, 0.2, 0.04, 0.01);
  const car = c.createOscillator(),
    mod = c.createOscillator(),
    mg = c.createGain(),
    f = c.createBiquadFilter(),
    g = c.createGain();
  car.frequency.value = 820 * k;
  mod.frequency.value = 57;
  mg.gain.setValueAtTime(40, on);
  mg.gain.linearRampToValueAtTime(260, on + 0.6);
  mod.connect(mg).connect(car.frequency);
  f.type = 'bandpass';
  f.frequency.value = 1300 * k;
  f.Q.value = 1.4;
  env(g.gain, on, 0.04, 0.06, 0.25, 0.4);
  car.connect(f).connect(g).connect(to);
  car.start(on);
  mod.start(on);
  car.stop(on + 0.8);
  mod.stop(on + 0.8);
  const fizz = wobble(b, to, on, 0.7, 31, 0.6);
  noise(b, fizz, b.white, on, 0.2, 0.03, 'bandpass', 5200, 4200, 3, 0.03, 0.4);
  return 1.05;
}

/** An interceptor drone: an electric motor whine with vibrato. */
function drone(b: Bus, to: AudioNode, t: number): number {
  const c = b.c,
    o = c.createOscillator(),
    v = c.createOscillator(),
    vd = c.createGain(),
    f = c.createBiquadFilter(),
    g = c.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(210 * vr(0.08), t);
  o.frequency.exponentialRampToValueAtTime(520, t + 0.5);
  v.frequency.value = 11;
  vd.gain.value = 14;
  v.connect(vd).connect(o.frequency);
  f.type = 'lowpass';
  f.frequency.value = 2200;
  f.Q.value = 2;
  env(g.gain, t, 0.05, 0.035, 0.25, 0.3);
  o.connect(f).connect(g).connect(to);
  o.start(t);
  v.start(t);
  o.stop(t + 0.7);
  v.stop(t + 0.7);
  return 0.75;
}

/** Air rushing past: a band of noise that rises and falls. */
function whoosh(b: Bus, to: AudioNode, t: number, len: number, peak: number, f0: number, f1: number, f2: number): void {
  const c = b.c,
    s = c.createBufferSource(),
    f = c.createBiquadFilter(),
    g = c.createGain(),
    mid = t + len * 0.45;
  s.buffer = b.white;
  s.loop = true;
  f.type = 'bandpass';
  f.Q.value = 1.5;
  kRate(f.frequency);
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(f1, mid);
  f.frequency.exponentialRampToValueAtTime(f2, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, mid);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(to);
  s.start(t, Math.random());
  s.stop(t + len + 0.05);
}

/** Jamming: random digital blips over static. */
function glitch(b: Bus, to: AudioNode, t: number, n: number, peak: number): number {
  let at = t;
  for (let i = 0; i < n; i++) {
    const f = 180 + Math.random() * 2300,
      d = 0.012 + Math.random() * 0.022;
    tone(b, to, 'square', f, f * (0.6 + Math.random() * 0.8), at, d, peak, 0.002);
    at += d + 0.006 + Math.random() * 0.018;
  }
  noise(b, to, b.white, t, at - t, peak * 0.7, 'bandpass', 3000, 1400, 2, 0.004);
  return at - t + 0.1;
}

/** Struck metal: inharmonic partials that ring and die. */
function metal(b: Bus, to: AudioNode, t: number, peak: number): void {
  const k = vr(0.04);
  for (const [f, d] of [
    [523, 1],
    [1371, 0.65],
    [2213, 0.45],
    [3107, 0.3],
    [4021, 0.22],
  ])
    tone(b, to, 'sine', f * k, f * k * 0.99, t, d, peak, 0.002);
}

/** Radio: a squelch burst and a click. */
function squelch(b: Bus, to: AudioNode, t: number): void {
  noise(b, to, b.white, t, 0.07, 0.045, 'bandpass', 2500, 1900, 1.2, 0.002);
  tone(b, to, 'square', 1800, 1800, t + 0.075, 0.012, 0.018, 0.001);
}

const beep = (b: Bus, to: AudioNode, t: number, f: number, d = 0.07, peak = 0.045) =>
  tone(b, to, 'sine', f, f, t, d, peak, 0.004);

/** An air-raid siren wail. */
function siren(b: Bus, to: AudioNode, t: number): number {
  const c = b.c,
    f = c.createBiquadFilter(),
    g = c.createGain();
  f.type = 'lowpass';
  f.frequency.value = 1600;
  f.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + 0.7);
  g.gain.setValueAtTime(0.05, t + 1.9);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3.3);
  for (const det of [0, 5]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(230 + det, t);
    o.frequency.exponentialRampToValueAtTime(620 + det, t + 1.1);
    o.frequency.setValueAtTime(620 + det, t + 1.8);
    o.frequency.exponentialRampToValueAtTime(280 + det, t + 3.3);
    o.connect(f);
    o.start(t);
    o.stop(t + 3.4);
  }
  f.connect(g).connect(to);
  return 3.4;
}

/** A cinematic brass swell for stage changes. */
function braam(b: Bus, to: AudioNode, t: number, root: number): number {
  const c = b.c,
    f = c.createBiquadFilter(),
    g = c.createGain();
  f.type = 'lowpass';
  f.Q.value = 2.5;
  kRate(f.frequency);
  f.frequency.setValueAtTime(150, t);
  f.frequency.exponentialRampToValueAtTime(1300, t + 0.35);
  f.frequency.exponentialRampToValueAtTime(260, t + 1.7);
  env(g.gain, t, 0.07, 0.055, 1.2, 0.35);
  for (const [m, det] of [
    [1, -7],
    [1, 7],
    [1.5, 0],
    [2, -4],
  ]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = root * m;
    o.detune.value = det;
    o.connect(f);
    o.start(t);
    o.stop(t + 1.8);
  }
  f.connect(g).connect(to);
  tone(b, to, 'sine', root, root, t, 1.1, 0.09, 0.05, 0.3);
  return 1.9;
}

/** Jets passing over: a swelling roar with turbine whine. */
function flyby(b: Bus, to: AudioNode, t: number): number {
  noise(b, to, b.white, t, 1.4, 0.16, 'bandpass', 650, 360, 0.9, 0.9);
  noise(b, to, b.brown, t, 1.5, 0.28, 'lowpass', 170, 90, 0.5, 0.8);
  tone(b, to, 'sine', 2300, 1700, t, 1.2, 0.012, 0.8);
  return 2.5;
}

// ---------- the sounds ----------
// Frequent sounds are pre-rendered ("baked") once into a few variants each, then played back as
// samples through the live channel strip: every layer, but about five audio nodes per sound, so a
// swarm stays light on phones. Until the bake finishes (about a second) they synthesise live.
const BAKE: Partial<Record<Sfx, readonly [number, number]>> = {
  // sound: [variants, slot length in seconds]
  launch: [3, 1.2],
  launchBig: [2, 2.5],
  aam: [2, 0.7],
  gun: [2, 1],
  beam: [1, 1.1],
  idrone: [2, 0.8],
  kill: [3, 0.9],
  killDrone: [3, 0.6],
  killDecoy: [2, 0.4],
  killBig: [2, 2.7],
  miss: [2, 0.5],
  ew: [2, 0.5],
  thud: [2, 1.3],
  impact: [2, 2.1],
  strike: [2, 2],
};
const STRIKE: Place = { pan: 0.35, pan1: -0.7, near: 0.6 }; // our missiles leave from the east and head west

/** The dry sound of anything bakeable. Returns its length (s). */
function dry(b: Bus, name: Sfx, to: AudioNode, t: number, o: PlayOpts): number {
  switch (name) {
    case 'launch': {
      const len = 0.95 * vr(0.15);
      rocket(b, to, t, len, false, 0.65);
      return len + 0.2;
    }
    case 'launchBig': {
      const len = 2.1 * vr(0.1);
      rocket(b, to, t, len, true, 0.68);
      boom(b, to, t, 0.3);
      return len + 0.3;
    }
    case 'aam':
      whoosh(b, to, t, 0.6, 0.14, 2600, 1500, 700);
      noise(b, to, b.white, t, 0.04, 0.12, 'bandpass', 1500, 900, 0.8, 0.002);
      return 0.7;
    case 'gun':
      return gunBurst(b, to, t);
    case 'beam':
      return laser(b, to, t);
    case 'idrone':
      return drone(b, to, t);
    case 'kill':
      return boom(b, to, t, 0.42);
    case 'killDrone':
      return boom(b, to, t, 0.22 * vr(0.2));
    case 'killDecoy':
      boom(b, to, t, 0.15);
      tone(b, to, 'triangle', 640, 420, t + 0.03, 0.09, 0.03);
      return 0.35;
    case 'killBig':
      tone(b, to, 'sine', 2400 * vr(0.05), 1900, t, 0.25, 0.03, 0.002); // the flash of a clean hit
      boom(b, to, t, 1.05);
      for (const [d, g] of [
        [0.35, 0.16],
        [0.8, 0.11],
        [1.4, 0.07],
      ])
        noise(b, to, b.brown, t + d * vr(0.2), 0.9, g, 'lowpass', 200, 70, 0.5, 0.12); // rolling thunder
      return 2.6;
    case 'miss':
      whoosh(b, to, t, 0.42, 0.085, 700, 2900, 900);
      return 0.5;
    case 'ew':
      return glitch(b, to, t, o.k === 'surge' ? 9 : 5, o.k === 'surge' ? 0.05 : 0.032);
    case 'thud':
      return boom(b, to, t, 0.5);
    case 'impact':
      return boom(b, to, t, 0.75);
    case 'strike': {
      const len = 1.6 * vr(0.1);
      rocket(b, to, t, len, true, 0.62);
      return len + 0.3;
    }
    default:
      return 0;
  }
}

/** Renders every bakeable sound's variants in one offline pass, then slices them into buffers. */
async function bake(b: Bus): Promise<Bank> {
  const rate = b.c.sampleRate,
    jobs: { name: Sfx; at: number; slot: number }[] = [];
  let at = 0.02;
  for (const [name, [n, slot]] of Object.entries(BAKE) as [Sfx, readonly [number, number]][]) {
    for (let i = 0; i < n; i++) {
      jobs.push({ name, at, slot });
      at += slot;
    }
  }
  const c = new OfflineAudioContext(1, Math.ceil((at + 0.1) * rate), rate);
  const ob: Bus = { ...b, c }; // baking only uses the context and the noise buffers
  for (const j of jobs) dry(ob, j.name, c.destination, j.at, {});
  const d = (await c.startRendering()).getChannelData(0),
    bank: Bank = {};
  for (const j of jobs) {
    const s0 = Math.round(j.at * rate);
    let n = Math.round(j.slot * rate);
    while (n > 1 && Math.abs(d[s0 + n - 1]) < 1e-4) n--; // trim the silent tail
    const buf = b.c.createBuffer(1, n, rate);
    buf.copyToChannel(d.subarray(s0, s0 + n), 0);
    (bank[j.name] ??= []).push(buf);
  }
  return bank;
}

/** Builds one sound into the graph at time t. Returns how long it lasts (s). */
function render(b: Bus, bank: Bank, name: Sfx, o: PlayOpts, t: number): number {
  const v = (o.vol ?? 1) * vr(0.1),
    p = where(o),
    small = PRI[name] === 1;
  const S = (len: number, wet = 0, place: Place = p) => strip(b, t, place, v, len, small, wet);
  const spec = BAKE[name];
  if (spec) {
    const place = name === 'strike' ? STRIKE : p,
      vars = bank[name];
    if (vars?.length && !(name === 'ew' && o.k === 'surge')) {
      const buf = vars[Math.floor(Math.random() * vars.length)],
        src = b.c.createBufferSource(),
        rate = vr(0.05),
        len = buf.duration / rate;
      src.buffer = buf;
      src.playbackRate.value = rate; // a touch of pitch and length variation
      src.connect(S(len, 0, place));
      src.start(t);
      return len;
    }
    return dry(b, name, S(spec[1], 0, place), t, o);
  }
  switch (name) {
    case 'leak': {
      const to = S(2.4);
      let len = boom(b, to, t, 0.9);
      if (o.k === 'cl')
        for (let i = 0; i < 5; i++)
          len = Math.max(len, 0.2 + i * 0.12 + boom(b, to, t + (0.2 + i * 0.12) * vr(0.3), 0.3));
      return len;
    }
    case 'leakBig': {
      const to = S(3.6);
      boom(b, to, t, 1.4);
      boom(b, to, t + 0.34 * vr(0.15), 0.75); // secondary blast
      noise(b, to, b.crackle, t + 0.1, 2.2, 0.12, 'highpass', 4200, 3000, 0.7, 0.05); // glass and debris
      noise(b, to, b.brown, t + 0.2, 3, 0.22, 'lowpass', 150, 60, 0.5, 0.3);
      return 3.6;
    }
    case 'damage': {
      const to = S(1.4, 0, o.x == null ? HERE : p);
      boom(b, to, t, 0.55);
      metal(b, to, t + 0.01, 0.025);
      noise(b, to, b.white, t, 0.3, 0.1, 'bandpass', 1800, 900, 1.1, 0.003);
      return 1.4;
    }
    case 'empty': {
      const to = S(0.7, 0.15, HERE);
      noise(b, to, b.white, t, 0.05, 0.16, 'lowpass', 900, 500, 0.7, 0.002); // mechanical clunk
      tone(b, to, 'sine', 140, 85, t, 0.09, 0.14);
      tone(b, to, 'square', 880, 880, t + 0.15, 0.08, 0.05, 0.004);
      tone(b, to, 'square', 880, 880, t + 0.32, 0.08, 0.05, 0.004);
      return 0.7;
    }
    case 'target': {
      boom(b, S(2.4), t, 1);
      const ui = S(1, 0.35, HERE);
      beep(b, ui, t + 0.25, 880, 0.1, 0.05);
      beep(b, ui, t + 0.38, 1320, 0.28, 0.05);
      return 2.4;
    }
    case 'alarm': {
      const to = S(3.5, 0.55, HERE);
      squelch(b, to, t);
      return siren(b, to, t + 0.1) + 0.1;
    }
    case 'stage': {
      const to = S(2, 0.4, HERE);
      squelch(b, to, t);
      beep(b, to, t + 0.1, 1200);
      beep(b, to, t + 0.2, 1600);
      return braam(b, to, t + 0.05, STAGE_ROOT[Number(o.k ?? 0) % STAGE_ROOT.length]) + 0.05;
    }
    case 'act': {
      const to = S(2.5, 0.25, HERE);
      squelch(b, to, t);
      beep(b, to, t + 0.1, 1100);
      beep(b, to, t + 0.19, 1500);
      switch (o.k) {
        case 'cap':
          return flyby(b, S(2.6, 0, { pan: 0.7, pan1: -0.7, near: 0.8 }), t + 0.15) + 0.15;
        case 'dark':
          tone(b, to, 'sine', 820, 55, t + 0.15, 0.9, 0.05);
          tone(b, to, 'square', 120, 120, t + 0.15, 0.6, 0.012);
          return 1.2;
        case 'ew':
          tone(b, to, 'sawtooth', 110, 2100, t + 0.15, 0.6, 0.03, 0.01);
          return glitch(b, to, t + 0.75, 6, 0.025) + 0.75;
        case 'now':
          noise(b, to, b.brown, t + 0.15, 1.5, 0.28, 'lowpass', 260, 90, 0.5, 0.4);
          rocket(b, to, t + 0.3, 1.6, true, 0.7);
          return 2.3;
        default:
          return 0.4;
      }
    }
    case 'click':
      tone(b, S(0.1, 0.05, HERE), 'sine', 1250, 1000, t, 0.03, 0.04);
      return 0.1;
    case 'pause': {
      const up = o.k === 'resume';
      tone(b, S(0.3, 0.1, HERE), 'sine', up ? 260 : 720, up ? 720 : 200, t, 0.2, 0.06);
      return 0.3;
    }
    case 'win': {
      const to = S(2.2, 0.45, HERE);
      [261.6, 329.6, 392, 523.3].forEach((f, i) => {
        tone(b, to, 'triangle', f, f, t + i * 0.09, 1.3, 0.05, 0.03, 0.15);
        tone(b, to, 'sine', f * 2, f * 2, t + i * 0.09, 0.9, 0.012, 0.03);
      });
      return 2.2;
    }
    case 'lose': {
      const to = S(2.8, 0.45, HERE);
      [220, 174.6, 146.8].forEach((f, i) => tone(b, to, 'triangle', f, f * 0.985, t + i * 0.28, 0.9, 0.05, 0.02, 0.2));
      tone(b, to, 'sawtooth', 55, 52, t, 2.2, 0.02, 0.4);
      return 2.8;
    }
    default:
      return 0;
  }
}

/** Gates a sound (gap per sound, voice budget by priority), renders it, ducks for big moments. */
function trigger(m: Mixer, name: Sfx, o: PlayOpts, nowMs: number, t: number): boolean {
  const pri = PRI[name];
  if (nowMs - (m.last[name] ?? -1e9) < (GAP[name] ?? 40) * (pri === 1 ? speedK : 1)) return false;
  m.ends = m.ends.filter((e) => e > t);
  const busy = m.ends.length;
  if ((pri === 1 && busy >= BUSY_SMALL) || (pri < 3 && busy >= BUSY_ALL)) return false;
  m.last[name] = nowMs;
  m.ends.push(t + render(m.bus, m.bank, name, o, t));
  if (DUCK.has(name)) duck(m.bus, t);
  return true;
}

// ---------- public API ----------
type AudioCtor = typeof AudioContext;
const ctxOf = (m: Mixer) => m.bus.c as AudioContext;

function ensure(): Mixer | null {
  if (live) return live;
  const AC: AudioCtor | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
  if (!AC) return null;
  try {
    live = { bus: buildBus(new AC(), level()), last: {}, ends: [], bank: {} };
  } catch {
    return null;
  }
  const m = live;
  bake(m.bus)
    .then((bank) => {
      m.bank = bank;
    })
    .catch(() => {
      /* keep synthesising live */
    });
  return live;
}

/** Call from a click or key handler: creates or resumes the audio context. */
export function unlock(): void {
  const m = ensure();
  unlocked = !!m;
  if (m && ctxOf(m).state === 'suspended')
    void ctxOf(m)
      .resume()
      .catch(() => {});
}

export const isMuted = () => prefs.muted;

export function setMuted(muted: boolean): void {
  prefs = { ...prefs, muted };
  save(KEY, VERSION, prefs);
  if (live) live.bus.out.gain.setTargetAtTime(level(), live.bus.c.currentTime, 0.03);
  if (muted) ambient(false);
}

/** What the camera shows (for stereo) and where the defended asset stands (for distance). */
export function setFrame(x0: number, x1: number, ax: number): void {
  if (x1 > x0) {
    frame.x0 = x0;
    frame.x1 = x1;
  }
  if (Number.isFinite(ax)) frame.ax = ax;
}

/** Battle speed: small sounds thin out when the battle runs faster. */
export function setSpeed(v: number): void {
  speedK = Math.max(1, v || 1);
}

/** Plays one sound. Silent when muted or before the first gesture. */
export function play(name: Sfx, o: PlayOpts = {}): void {
  if (prefs.muted || !unlocked || !live) return;
  const c = ctxOf(live);
  if (c.state === 'closed') return;
  trigger(live, name, o, performance.now(), c.currentTime + 0.01);
}

/** 0 = calm … 1 = the sky is full: drives the tension drone under the battle. */
export function setIntensity(x: number): void {
  intensity = clamp(x || 0, 0, 1);
  applyIntensity();
}

function applyIntensity(): void {
  if (!bed || !live) return;
  const t = live.bus.c.currentTime;
  bed.tension.gain.setTargetAtTime(0.0001 + 0.05 * intensity ** 1.5, t, 1.2);
  bed.tone.frequency.setTargetAtTime(140 + 850 * intensity, t, 1.2);
}

/** The battlefield bed: wind, ground rumble, a radar ping and the tension drone. Off when paused, muted or done. */
export function ambient(on: boolean): void {
  if (!on) {
    bed?.stop();
    bed = null;
    return;
  }
  if (bed || prefs.muted || !unlocked || !live || ctxOf(live).state === 'closed') return;
  const b = live.bus,
    c = b.c,
    t = c.currentTime,
    srcs: AudioScheduledSourceNode[] = [];
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(1, t + 2.5);
  out.connect(b.amb);
  const lfo = (rate: number, depth: number, param: AudioParam) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.value = rate;
    g.gain.value = depth;
    o.connect(g).connect(param);
    srcs.push(o);
  };
  const loop = (buf: AudioBuffer) => {
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    srcs.push(s);
    return s;
  };
  // wind: a band of noise that drifts and gusts
  const wf = c.createBiquadFilter(),
    wg = c.createGain();
  wf.type = 'bandpass';
  wf.frequency.value = 420;
  wf.Q.value = 0.6;
  wg.gain.value = 0.045;
  lfo(0.07, 160, wf.frequency);
  lfo(0.11, 0.02, wg.gain);
  loop(b.white).connect(wf).connect(wg).connect(out);
  // ground rumble
  const rf = c.createBiquadFilter(),
    rg = c.createGain();
  rf.type = 'lowpass';
  rf.frequency.value = 110;
  rg.gain.value = 0.07;
  loop(b.brown).connect(rf).connect(rg).connect(out);
  // tension: a detuned low drone whose level and brightness follow the threat
  const tf = c.createBiquadFilter(),
    tg = c.createGain();
  tf.type = 'lowpass';
  tf.frequency.value = 140;
  tf.Q.value = 1.2;
  tg.gain.value = 0.0001;
  for (const [f, det] of [
    [55, -8],
    [55, 8],
    [82.4, 0],
  ]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = det;
    o.connect(tf);
    srcs.push(o);
  }
  tf.connect(tg).connect(out);
  srcs.forEach((s) => s.start(t));
  // a radar ping now and then; distant fighting when the threat is high
  let n = 0;
  const timer = window.setInterval(() => {
    const now = c.currentTime + 0.05;
    if (++n % 2 === 0)
      tone(
        b,
        strip(b, now, { pan: 0, pan1: 0, near: 0.5 }, 1, 1.5, true, 0.6),
        'sine',
        1250,
        1240,
        now,
        0.14,
        0.012,
        0.004,
      );
    if (intensity > 0.35 && Math.random() < intensity * 0.6) {
      const pan = Math.random() * 1.6 - 0.8;
      boom(
        b,
        strip(b, now, { pan, pan1: pan, near: 0.15 }, 0.8, 2, true),
        now + Math.random() * 0.8,
        0.5 + Math.random() * 0.4,
      );
    }
  }, 1900);
  bed = {
    tension: tg,
    tone: tf,
    stop: () => {
      clearInterval(timer);
      const s = c.currentTime;
      out.gain.cancelScheduledValues(s);
      out.gain.setTargetAtTime(0.0001, s, 0.3);
      srcs.forEach((o) => o.stop(s + 1.5));
    },
  };
  applyIntensity();
}

/** What the pilot hears: engine and wind, the seeker's growl, and the warning of a missile. */
export interface CockpitSound {
  /** 0 to 1, above 0.92 with the afterburner */
  throttle: number;
  /** metres a second */
  speed: number;
  g: number;
  /** seeker: 0 nothing, 0.5 searching on a target, 1 locked */
  seek: number;
  /** 0 to 1: how near a missile is */
  warn: number;
}
let cabin: { set(o: CockpitSound): void; stop(): void } | null = null;
export function cockpit(on: boolean): void {
  if (!on) {
    cabin?.stop();
    cabin = null;
    return;
  }
  if (cabin || prefs.muted || !unlocked || !live || ctxOf(live).state === 'closed') return;
  const b = live.bus,
    c = b.c,
    t0 = c.currentTime,
    srcs: AudioScheduledSourceNode[] = [];
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(1, t0 + 0.8);
  out.connect(b.amb);
  const noiseBand = (buf: AudioBuffer, type: BiquadFilterType, f: number, q: number) => {
    const s = c.createBufferSource(),
      fl = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = buf;
    s.loop = true;
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    g.gain.value = 0.0001;
    s.connect(fl).connect(g).connect(out);
    srcs.push(s);
    return { f: fl.frequency, g: g.gain };
  };
  const osc = (type: OscillatorType, f: number) => {
    const o = c.createOscillator(),
      g = c.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.value = 0.0001;
    o.connect(g).connect(out);
    srcs.push(o);
    return { f: o.frequency, g: g.gain, node: g };
  };
  const roar = noiseBand(b.brown, 'lowpass', 220, 0.4),
    hiss = noiseBand(b.white, 'bandpass', 900, 0.5),
    burner = noiseBand(b.brown, 'lowpass', 90, 0.8),
    whine = osc('sine', 1500),
    growl = osc('sawtooth', 190),
    alert = osc('square', 1040);
  // the growl rattles, the alert beeps faster the nearer the missile is
  const beat = c.createOscillator(),
    beatGain = c.createGain();
  beat.type = 'square';
  beat.frequency.value = 5;
  beatGain.gain.value = 0;
  beat.connect(beatGain).connect(alert.g);
  srcs.push(beat);
  srcs.forEach((s) => s.start(t0));
  cabin = {
    set(o) {
      const t = c.currentTime,
        to = (p: AudioParam, v: number, k = 0.12) => p.setTargetAtTime(v, t, k),
        lit = o.throttle > 0.92 ? 1 : 0;
      to(roar.g, 0.16 + 0.22 * o.throttle);
      to(roar.f, 160 + 260 * o.throttle);
      to(burner.g, 0.5 * lit);
      to(hiss.g, Math.min(0.09, (o.speed / 400) ** 2 * 0.05 + Math.max(0, Math.abs(o.g) - 3) * 0.009));
      to(hiss.f, 500 + o.speed * 2.6);
      to(whine.g, 0.004 + 0.004 * o.throttle);
      to(whine.f, 1100 + 900 * o.throttle, 0.4);
      to(growl.g, o.seek > 0 ? 0.012 + 0.012 * o.seek : 0.0001, 0.04);
      to(growl.f, o.seek >= 1 ? 620 : 170, 0.03);
      const loud = o.warn > 0 ? 0.022 : 0;
      to(alert.g, loud, 0.02);
      beatGain.gain.setTargetAtTime(loud, t, 0.02);
      to(beat.frequency, 4 + o.warn * 12, 0.05);
    },
    stop() {
      const s = c.currentTime;
      out.gain.cancelScheduledValues(s);
      out.gain.setTargetAtTime(0.0001, s, 0.12);
      srcs.forEach((o) => o.stop(s + 0.8));
    },
  };
}
export const setCockpit = (o: CockpitSound): void => cabin?.set(o);

/** Tuning aid: renders sounds offline (no speakers needed) and reports peak and loudness. */
export async function renderOffline(
  list: { name: Sfx; at: number; o?: PlayOpts }[],
  seconds: number,
  rate = 24000,
  baked = true,
): Promise<{ played: number; peak: number; rms: number; loudest: number }> {
  const c = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const m: Mixer = { bus: buildBus(c, 0.7), last: {}, ends: [], bank: {} };
  if (baked) m.bank = await bake(m.bus);
  let played = 0;
  for (const e of [...list].sort((a, z) => a.at - z.at)) if (trigger(m, e.name, e.o ?? {}, e.at * 1000, e.at)) played++;
  const buf = await c.startRendering();
  const L = buf.getChannelData(0),
    R = buf.getChannelData(1),
    win = Math.round(rate * 0.1);
  let peak = 0,
    sum = 0,
    loudest = 0,
    acc = 0;
  for (let i = 0; i < L.length; i++) {
    const e = (L[i] * L[i] + R[i] * R[i]) / 2;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
    sum += e;
    acc += e;
    if ((i + 1) % win === 0) {
      loudest = Math.max(loudest, Math.sqrt(acc / win));
      acc = 0;
    }
  }
  return { played, peak, rms: Math.sqrt(sum / L.length), loudest };
}
