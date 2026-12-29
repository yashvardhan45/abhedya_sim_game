// A small 3D renderer of the trailer's own (WebGL 2). The engine of the gun and the cockpit is ten times the size of the
// whole trailer, and nothing may stand between the click on the link and the first picture.
import type { M4, V3 } from '../world3d/matrix';
import type { Shape } from '../world3d/shape';
import { createGate } from '../world3d/gate';
import * as G from './glsl';

/** Light and air of a shot. Colours are linear and may be brighter than 1. */
export interface Look {
  /** toward the sun or the moon */
  sun: V3;
  sunCol: V3;
  /** light from the sky and from the ground */
  above: V3;
  under: V3;
  zenith: V3;
  horizon: V3;
  below: V3;
  fog: V3;
  /** how much a metre of air hides */
  haze: number;
  disc?: number;
  stars?: number;
  clouds?: number;
  strike?: number;
  planet?: boolean;
  snow?: number;
}
export interface Camera {
  eye: V3;
  at: V3;
  /** top to bottom, in degrees, on a wide screen; taller ones see more */
  fov: number;
  roll?: number;
  near?: number;
  far?: number;
}
export interface Finish {
  /** rush toward the middle, split of colours, white and black: 0 to 1 */
  rush?: number;
  split?: number;
  white?: number;
  black?: number;
  tone?: V3;
  expose?: number;
}
export interface Copy {
  at: M4;
  tint?: V3;
  luck?: number;
}
export interface House {
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  /** below 0: the ground and its streets */
  luck: number;
}
export type Model = { vao: WebGLVertexArrayObject; count: number };
type Rgb = readonly [number, number, number];

const GLOW = 0,
  SMOKE = 1,
  FIRE = 2,
  RING = 3,
  LINE = 4,
  FLAME = 5;
const SOFT = 16, // numbers for one soft thing
  MOST = 4000,
  COPIES = 160,
  MIPS = 5;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Null where the browser has no WebGL 2. */
export function createStage(canvas: HTMLCanvasElement) {
  const found = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  });
  if (!found) return null;
  const gl = found;
  // light brighter than white needs more than eight bits a colour
  const bright = !!gl.getExtension('EXT_color_buffer_float');
  const deep = bright ? gl.R11F_G11F_B10F : gl.RGBA8;
  const fine = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number);
  const together = gl.getExtension('KHR_parallel_shader_compile');

  // ---------- programs: all are handed over at once, so that the driver can work on them side by side ----------
  interface Program {
    p: WebGLProgram;
    at: Record<string, WebGLUniformLocation | null>;
  }
  const waiting: { program: Program; shaders: WebGLShader[] }[] = [];
  function program(vs: string, fs: string): Program {
    const p = gl.createProgram();
    const shaders = ([gl.VERTEX_SHADER, gl.FRAGMENT_SHADER] as const).map((kind, i) => {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, i ? fs : vs);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    const made: Program = { p, at: {} };
    waiting.push({ program: made, shaders });
    return made;
  }
  const P = {
    sky: program(G.FULL_VS, G.SKY_FS),
    model: program(G.MODEL_VS, G.MODEL_FS),
    land: program(G.LAND_VS, G.LAND_FS),
    city: program(G.CITY_VS, G.CITY_FS),
    dome: program(G.DOME_VS, G.DOME_FS),
    soft: program(G.SOFT_VS, G.SOFT_FS),
    down: program(G.FULL_VS, G.DOWN_FS),
    up: program(G.FULL_VS, G.UP_FS),
    streak: program(G.FULL_VS, G.STREAK_FS),
    finish: program(G.FULL_VS, G.FINISH_FS),
  };
  /** Whether everything is compiled. Throws when the driver refuses a shader. */
  function ready(): boolean {
    if (gl.isContextLost()) throw new Error('graphics context lost');
    if (together && waiting.some((w) => !gl.getProgramParameter(w.program.p, together.COMPLETION_STATUS_KHR)))
      return false;
    for (const { program: q, shaders } of waiting.splice(0)) {
      if (!gl.getProgramParameter(q.p, gl.LINK_STATUS))
        throw new Error([gl.getProgramInfoLog(q.p), ...shaders.map((s) => gl.getShaderInfoLog(s))].join('\n'));
      const n = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(q.p, i)!.name;
        q.at[name.replace('[0]', '')] = gl.getUniformLocation(q.p, name);
      }
    }
    return true;
  }

  // ---------- meshes ----------
  const buffer = (data: Float32Array | Uint32Array, kind: number = gl.ARRAY_BUFFER) => {
    const b = gl.createBuffer();
    gl.bindBuffer(kind, b);
    gl.bufferData(kind, data, gl.STATIC_DRAW);
    return b;
  };
  const attribute = (i: number, size: number, stride = 0, offset = 0, each = 0) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(i, each);
  };
  const copies = new Float32Array(COPIES * 20),
    copyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, copyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, copies.byteLength, gl.DYNAMIC_DRAW);

  function mesh(parts: [number, number[] | Float32Array][], idx: number[] | Uint32Array): Model {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    parts.forEach(([size, data], i) => {
      buffer(Float32Array.from(data));
      attribute(i, size);
    });
    buffer(Uint32Array.from(idx), gl.ELEMENT_ARRAY_BUFFER);
    return { vao, count: idx.length };
  }
  function model(s: Shape): Model {
    const m = mesh(
      [
        [3, s.p],
        [3, s.n],
        [4, s.c],
        [4, s.s],
        [4, s.r],
      ],
      s.idx,
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, copyBuffer);
    for (let i = 0; i < 5; i++) attribute(5 + i, 4, 80, i * 16, 1);
    gl.bindVertexArray(null);
    return m;
  }
  /** Ground over a square, `n` steps a side, from a height for every place. */
  function land(size: number, n: number, z0: number, height: (x: number, z: number) => number): Model {
    const side = n + 1,
      step = size / n,
      y = new Float32Array(side * side),
      p = new Float32Array(side * side * 3),
      q = new Float32Array(side * side * 3),
      idx = new Uint32Array(n * n * 6);
    for (let i = 0, k = 0; i < side; i++)
      for (let j = 0; j < side; j++, k++) {
        const x = j * step - size / 2,
          z = z0 + i * step;
        p[k * 3] = x;
        p[k * 3 + 1] = y[k] = height(x, z);
        p[k * 3 + 2] = z;
      }
    for (let i = 0, k = 0, t = 0; i < side; i++)
      for (let j = 0; j < side; j++, k++) {
        const v = unit([
          y[j ? k - 1 : k] - y[j < n ? k + 1 : k],
          2 * step,
          y[i ? k - side : k] - y[i < n ? k + side : k],
        ]);
        q.set(v, k * 3);
        if (i < n && j < n) {
          idx.set([k, k + side, k + 1, k + 1, k + side, k + side + 1], t);
          t += 6;
        }
      }
    const m = mesh(
      [
        [3, p],
        [3, q],
      ],
      idx,
    );
    gl.bindVertexArray(null);
    return m;
  }
  function city(houses: readonly House[]): Model & { houses: number } {
    const p: number[] = [],
      n: number[] = [],
      idx: number[] = [];
    // walls and roof of a box that is one wide, one deep and one high
    for (const [a, b, c] of [
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
    ]) {
      const k = p.length / 3;
      for (const [s, t] of [
        [-0.5, 0],
        [0.5, 0],
        [0.5, 1],
        [-0.5, 1],
      ]) {
        if (b) p.push(s, 1, t - 0.5);
        else p.push(a ? a / 2 : s, t, c ? c / 2 : s);
        n.push(a, b, c);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const m = mesh(
      [
        [3, p],
        [3, n],
      ],
      idx,
    );
    buffer(Float32Array.from(houses.flatMap((h) => [h.x, h.z, h.w, h.d, h.y0, h.y1, h.luck])));
    attribute(5, 4, 28, 0, 1);
    attribute(6, 3, 28, 16, 1);
    gl.bindVertexArray(null);
    return { ...m, houses: houses.length };
  }
  const domeMesh = (() => {
    const p: number[] = [],
      idx: number[] = [],
      a = 64,
      b = 20;
    for (let i = 0; i <= b; i++)
      for (let j = 0; j <= a; j++) {
        const u = (i / b) * (Math.PI / 2),
          v = (j / a) * Math.PI * 2,
          k = i * (a + 1) + j;
        p.push(Math.cos(u) * Math.cos(v), Math.sin(u), Math.cos(u) * Math.sin(v));
        if (i < b && j < a) idx.push(k, k + 1, k + a + 1, k + 1, k + a + 2, k + a + 1);
      }
    const m = mesh([[3, p]], idx);
    gl.bindVertexArray(null);
    return m;
  })();
  const empty = gl.createVertexArray();

  // soft things: one little square, drawn many times
  const soft = new Float32Array(MOST * SOFT),
    sorted = new Float32Array(MOST * SOFT),
    depth = new Float32Array(MOST);
  let order: number[] = [],
    many = 0;
  const softBuffer = gl.createBuffer(),
    softVao = gl.createVertexArray();
  gl.bindVertexArray(softVao);
  buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]));
  attribute(0, 2);
  gl.bindBuffer(gl.ARRAY_BUFFER, softBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, soft.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 4; i++) attribute(5 + i, 4, SOFT * 4, i * 16, 1);
  gl.bindVertexArray(null);

  // red, green and blue: three soft, cloudy patterns that join at their edges; the fourth: bare random numbers
  const noise = gl.createTexture();
  {
    const n = 256,
      raw = new Uint8Array(n * n * 4),
      sum = new Float32Array(n * n);
    let s = 7;
    const luck = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    for (let ch = 0; ch < 3; ch++) {
      sum.fill(0);
      for (let cells = 8, amp = 0.95; cells <= 128; cells *= 2, amp *= 0.52) {
        const grid = Float32Array.from({ length: cells * cells }, () => luck() - 0.5);
        for (let y = 0, k = 0; y < n; y++) {
          const v = (y * cells) / n,
            y0 = Math.floor(v) * cells,
            y1 = (y0 + cells) % (cells * cells),
            fy = v % 1,
            b = fy * fy * (3 - 2 * fy);
          for (let x = 0; x < n; x++, k++) {
            const u = (x * cells) / n,
              x0 = Math.floor(u),
              x1 = (x0 + 1) % cells,
              fx = u % 1,
              a = fx * fx * (3 - 2 * fx),
              top = grid[y0 + x0] + (grid[y0 + x1] - grid[y0 + x0]) * a,
              low = grid[y1 + x0] + (grid[y1 + x1] - grid[y1 + x0]) * a;
            sum[k] += amp * (top + (low - top) * b);
          }
        }
      }
      for (let k = 0; k < sum.length; k++) raw[k * 4 + ch] = Math.max(0, Math.min(255, 128 + sum[k] * 255));
    }
    for (let k = 3; k < raw.length; k += 4) raw[k] = luck() * 256;
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  // ---------- targets ----------
  interface Target {
    f: WebGLFramebuffer;
    t: WebGLTexture;
    w: number;
    h: number;
  }
  let w = 0,
    h = 0,
    samples = fine,
    main: Target,
    drawn: { f: WebGLFramebuffer; c: WebGLRenderbuffer; z: WebGLRenderbuffer },
    small: Target[] = [],
    streak: Target;
  function target(tw: number, th: number): Target {
    const t = gl.createTexture(),
      f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, deep, tw, th);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { f, t, w: tw, h: th };
  }
  function free(): void {
    for (const t of w ? [main, streak, ...small] : []) {
      gl.deleteTexture(t.t);
      gl.deleteFramebuffer(t.f);
    }
    if (!w) return;
    gl.deleteRenderbuffer(drawn.c);
    gl.deleteRenderbuffer(drawn.z);
    gl.deleteFramebuffer(drawn.f);
  }
  /** How many dots the picture has; the browser stretches it to the screen. */
  function resize(tw: number, th: number, smooth = true): void {
    tw = Math.max(64, Math.round(tw));
    th = Math.max(64, Math.round(th));
    const s = smooth ? fine : 0;
    if (tw === w && th === h && s === samples) return;
    free();
    samples = s;
    canvas.width = w = tw;
    canvas.height = h = th;
    main = target(w, h);
    small = Array.from({ length: MIPS }, (_, i) => target(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    streak = target(small[2].w, small[2].h);
    const c = gl.createRenderbuffer(),
      z = gl.createRenderbuffer(),
      f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    for (const [b, format, slot] of [
      [c, deep, gl.COLOR_ATTACHMENT0],
      [z, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
    ] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, b);
    }
    drawn = { f, c, z };
  }

  // ---------- one picture ----------
  const now = {
    view: new Float32Array(16),
    eye: [0, 0, 0] as V3,
    right: [1, 0, 0] as V3,
    up: [0, 1, 0] as V3,
    ahead: [0, 0, 1] as V3,
    lens: [1, 1],
    look: null as unknown as Look,
    time: 0,
  };
  const lampAt = new Float32Array(12),
    lampCol = new Float32Array(9);
  let lampsOn = 0;
  function use(q: Program): Program['at'] {
    const { at } = q,
      l = now.look;
    gl.useProgram(q.p);
    const v3 = (name: string, v: V3) => at[name] && gl.uniform3f(at[name], ...v);
    if (at.uView) gl.uniformMatrix4fv(at.uView, false, now.view);
    v3('uEye', now.eye);
    v3('uRight', now.right);
    v3('uUp', now.up);
    v3('uAhead', now.ahead);
    v3('uSun', l.sun);
    v3('uSunCol', l.sunCol);
    v3('uAbove', l.above);
    v3('uUnder', l.under);
    v3('uHorizon', l.horizon);
    v3('uZenith', l.zenith);
    v3('uFog', l.fog);
    if (at.uHaze) gl.uniform1f(at.uHaze, l.haze);
    if (at.uTime) gl.uniform1f(at.uTime, now.time);
    if (at.uLamp) gl.uniform4fv(at.uLamp, lampAt);
    if (at.uLampCol) gl.uniform3fv(at.uLampCol, lampCol);
    if (at.noise) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.uniform1i(at.noise, 0);
    }
    return at;
  }
  const full = () => {
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /** Then lamps and soft things in any order, then the solid things, the sky, and `finish`. */
  function begin(look: Look, cam: Camera, time: number): void {
    const sun = unit(look.sun);
    now.look = { ...look, sun };
    now.time = time;
    const { eye, near = 0.3, far = 9000, roll = 0 } = cam,
      aspect = w / h,
      // upright phones are narrow: they get to see more above and below, so that nothing is cut off at the sides
      ty = Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, Math.pow(1.35 / aspect, 0.62)),
      tx = ty * aspect,
      f = unit(sub(cam.at, eye)),
      r0 = unit(cross(Math.abs(f[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0], f)),
      u0 = cross(f, r0),
      [s, c] = [Math.sin(roll), Math.cos(roll)],
      r: V3 = [r0[0] * c + u0[0] * s, r0[1] * c + u0[1] * s, r0[2] * c + u0[2] * s],
      u: V3 = [u0[0] * c - r0[0] * s, u0[1] * c - r0[1] * s, u0[2] * c - r0[2] * s],
      a = (far + near) / (far - near),
      b = (-2 * far * near) / (far - near);
    Object.assign(now, { eye, right: r, up: u, ahead: f, lens: [tx, ty] });
    for (let i = 0; i < 3; i++) now.view.set([r[i] / tx, u[i] / ty, f[i] * a, f[i]], i * 4);
    now.view.set([-dot(r, eye) / tx, -dot(u, eye) / ty, -dot(f, eye) * a + b, -dot(f, eye)], 12);
    many = 0;
    lampCol.fill(0);
    lampsOn = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.f);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }
  /** The first three count. */
  function lamp(p: V3, reach: number, c: Rgb): void {
    if (lampsOn > 2) return;
    lampAt.set([...p, reach], lampsOn * 4);
    lampCol.set(c, lampsOn++ * 3);
  }
  /** Last of the solid things, as it fills only what they left open. */
  function sky(): void {
    const l = now.look,
      at = use(P.sky);
    gl.depthMask(false);
    gl.uniform4f(at.uSky, l.disc ?? 0, l.stars ?? 0, l.clouds ?? 0, l.strike ?? 0);
    gl.uniform2f(at.uLens, now.lens[0], now.lens[1]);
    gl.uniform1i(at.uPlanet, l.planet ? 1 : 0);
    gl.uniform3f(at.uBelow, ...l.below);
    full();
  }
  function models(m: Model, list: readonly Copy[]): void {
    const n = Math.min(COPIES, list.length);
    if (!n) return;
    use(P.model);
    for (let i = 0; i < n; i++) {
      copies.set(list[i].at, i * 20);
      copies.set(list[i].tint ?? [1, 1, 1], i * 20 + 16);
      copies[i * 20 + 19] = list[i].luck ?? 0;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, copyBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, copies, 0, n * 20);
    gl.bindVertexArray(m.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, n);
  }
  function ground(m: Model): void {
    const at = use(P.land);
    gl.uniform1f(at.uSnow, now.look.snow ?? 1e6);
    gl.bindVertexArray(m.vao);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
  }
  function town(m: Model & { houses: number }): void {
    use(P.city);
    gl.bindVertexArray(m.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0, m.houses);
  }
  /** `hits`: where on the dome, and how long ago (0 to 1). */
  function dome(size: number, grown: number, hits: readonly (readonly [number, number, number, number])[]): void {
    const at = use(P.dome);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.uniform1f(at.uSize, size);
    gl.uniform1f(at.uGrown, grown);
    gl.uniform4fv(
      at.uHit,
      new Float32Array(12).map((_, i) => hits[i >> 2]?.[i & 3] ?? 0),
    );
    gl.bindVertexArray(domeMesh.vao);
    gl.drawElements(gl.TRIANGLES, domeMesh.count, gl.UNSIGNED_INT, 0);
  }

  // ---------- soft things: collected, then drawn from far to near ----------
  function put(
    kind: number,
    x: number,
    y: number,
    z: number,
    size: number,
    tail: V3,
    c: Rgb,
    alpha: number,
    luck: number,
    age: number,
    turn: number,
    stretch: number,
  ): void {
    if (many >= MOST) return;
    const i = many++ * SOFT;
    soft[i] = x;
    soft[i + 1] = y;
    soft[i + 2] = z;
    soft[i + 3] = size;
    soft[i + 4] = tail[0];
    soft[i + 5] = tail[1];
    soft[i + 6] = tail[2];
    soft[i + 7] = kind;
    soft[i + 8] = c[0];
    soft[i + 9] = c[1];
    soft[i + 10] = c[2];
    soft[i + 11] = alpha;
    soft[i + 12] = luck;
    soft[i + 13] = age;
    soft[i + 14] = turn;
    soft[i + 15] = stretch;
  }
  const O: V3 = [0, 0, 0];
  const air = {
    glow: ([x, y, z]: V3, size: number, c: Rgb) => put(GLOW, x, y, z, size, O, c, 0, 0, 0, 0, 1),
    /** `burn`: still glowing inside, 0 to 1. */
    smoke: ([x, y, z]: V3, size: number, c: Rgb, alpha: number, luck: number, burn = 0) =>
      put(SMOKE, x, y, z, size, O, c, alpha, luck, burn, luck * 40, 1),
    /** `age` from 0 to 1 */
    fire: ([x, y, z]: V3, size: number, age: number, luck: number, c: Rgb = [1, 1, 1]) =>
      put(FIRE, x, y, z, size, O, c, 0.85, luck, age, luck * 40, 1),
    ring: ([x, y, z]: V3, size: number, c: Rgb, width = 0.08, flat = 1, turn = 0) =>
      put(RING, x, y, z, size, O, c, 0, 0.3, width, turn, flat),
    /** From the bright end to the other. */
    line: ([x, y, z]: V3, to: V3, size: number, c: Rgb, fade = 1) => put(LINE, x, y, z, size, to, c, 0, fade, 0, 0, 1),
    flame: ([x, y, z]: V3, to: V3, size: number, c: Rgb, luck = 0, knots = 26) =>
      put(FLAME, x, y, z, size, to, c, 0, luck, knots, 0, 1),
  };
  function drawSoft(): void {
    if (!many) return;
    const { eye, ahead } = now;
    order.length = many;
    for (let i = 0, k = 0; i < many; i++, k += SOFT) {
      order[i] = i;
      depth[i] = (soft[k] - eye[0]) * ahead[0] + (soft[k + 1] - eye[1]) * ahead[1] + (soft[k + 2] - eye[2]) * ahead[2];
    }
    order = order.sort((a, b) => depth[b] - depth[a]);
    for (let i = 0; i < many; i++) sorted.set(soft.subarray(order[i] * SOFT, order[i] * SOFT + SOFT), i * SOFT);
    const at = use(P.soft);
    gl.uniform1f(at.uDot, (now.lens[1] / h) * 1.1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, softBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sorted, 0, many * SOFT);
    gl.bindVertexArray(softVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
  }

  /** The soft things, then glare, colours and grain, and onto the screen. */
  function finish({ rush = 0, split = 0, white = 0, black = 0, tone = [1, 1, 1], expose = 1 }: Finish): void {
    drawSoft();
    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, drawn.f);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, main.f);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    const from = (q: Program['at'], t: Target, name = 'pic', unitNo = 0) => {
      gl.activeTexture(gl.TEXTURE0 + unitNo);
      gl.bindTexture(gl.TEXTURE_2D, t.t);
      gl.uniform1i(q[name], unitNo);
    };
    const onto = (t: Target | null) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null);
      gl.viewport(0, 0, t ? t.w : w, t ? t.h : h);
    };
    gl.useProgram(P.down.p);
    small.forEach((t, i) => {
      const src = i ? small[i - 1] : main;
      onto(t);
      from(P.down.at, src);
      gl.uniform2f(P.down.at.uStep, 1 / src.w, 1 / src.h);
      gl.uniform1i(P.down.at.uFirst, i ? 0 : 1);
      full();
    });
    onto(streak);
    gl.useProgram(P.streak.p);
    from(P.streak.at, small[3]);
    gl.uniform2f(P.streak.at.uStep, 1 / small[3].w, 1 / small[3].h);
    full();
    gl.useProgram(P.up.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = MIPS - 1; i > 0; i--) {
      onto(small[i - 1]);
      from(P.up.at, small[i]);
      gl.uniform2f(P.up.at.uStep, 1 / small[i].w, 1 / small[i].h);
      gl.uniform1f(P.up.at.uGain, 0.72);
      full();
    }
    gl.disable(gl.BLEND);
    onto(null);
    gl.useProgram(P.finish.p);
    const at = P.finish.at;
    from(at, main);
    from(at, small[0], 'soft', 1);
    from(at, streak, 'streak', 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.uniform1i(at.noise, 3);
    gl.uniform4f(at.uCut, rush, split, white, black);
    gl.uniform3f(at.uTone, ...tone);
    gl.uniform2f(at.uGrain, (now.time * 7.13) % 1, (now.time * 3.71) % 1);
    gl.uniform1f(at.uExpose, expose);
    full();
    gate.sent();
  }

  // phones: order the next picture only when the last one is through
  const gate = createGate(() => {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return null;
    gl.flush();
    return () => {
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
      gl.deleteSync(sync);
      return true;
    };
  });

  return {
    ready,
    resize,
    model,
    land,
    city,
    begin,
    lamp,
    sky,
    models,
    ground,
    town,
    dome,
    air,
    finish,
    /** Whether the graphics chip can take the next picture. */
    open: () => gate.open(),
    get lost() {
      return gl.isContextLost();
    },
    /** Gives everything back to the browser: the game needs the chip next. */
    end(): void {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.width = canvas.height = 1;
    },
  };
}
export type Stage = NonNullable<ReturnType<typeof createStage>>;
