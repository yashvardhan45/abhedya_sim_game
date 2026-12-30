// The country as a table model seen from the south: a small WebGL shader paints mountains that stand up, desert,
// farmland, snow and sea. Nothing is downloaded; colours and heights follow the ridges of world.ts and some noise.
// It is only a backdrop: where units may stand and what hides what is decided by the rules.
import { FIELD, FLAT, HIGH, RISE, setField } from './tilt';
import { PLACES, RIDGES, at } from './world';

export type Light = 'day' | 'dusk' | 'night';
const EDGES = RIDGES.flatMap((r) => r.line.slice(1).map((b, i) => ({ a: r.line[i], b, r })));
/** How high each ridge stands, compared to the Himalaya. */
const TALL: Record<string, number> = {
  Himalaya: 1,
  Zanskar: 0.82,
  Karakoram: 0.86,
  Patkai: 0.6,
  'Western Ghats': 0.5,
  'Southern Ghats': 0.5,
};
const v2 = (p: { x: number; y: number }) => `vec2(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`;

// Every loop runs to a number from outside: written out as constants, the graphics compiler on Windows unrolls them all
// and needs 3.5 s for this shader instead of 0.7 s.
const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
out vec4 colour;
uniform ivec3 many;  // how many ridges, cities, and layers of noise
uniform vec4 cam;    // map units per pixel, left, top, height in pixels
uniform float bake;  // 1 writes the heights into a picture, 0 paints the map
uniform int steps;   // how finely a line of sight is followed over the mountains
uniform float night; // 0 day, 0.5 dusk, 1 night
uniform vec4 edge[${EDGES.length}];
uniform vec3 city[${PLACES.length}];
uniform float tall[${EDGES.length}];
uniform sampler2D coast; // red: our own country, blue: the others, green: how near land is
uniform vec4 box;    // where the coast picture lies on the map: left, top, side, map units in one of its pixels
uniform sampler2D field; // the heights
uniform vec3 area;   // where they lie on the map: left, top, side
const float FLAT = ${FLAT.toFixed(6)}, RISE = ${RISE.toFixed(6)}, HIGH = ${HIGH.toFixed(1)};

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < many.z; i++) { s += a * noise(p); p = TURN * p + 4.7; a *= 0.5; }
  return s;
}
// sharp crests: noise folded at its middle
float crests(vec2 p) {
  float s = 0.0, a = 0.55;
  for (int i = 0; i < many.z; i++) { s += a * (1.0 - abs(2.0 * noise(p) - 1.0)); p = TURN * p + 2.3; a *= 0.48; }
  return s;
}
float near(vec2 p, vec2 c, float r) { vec2 d = (p - c) / r; return exp(-dot(d, d)); }
// x: how mountainous, y: the same for the high mountains of the north only
vec2 hills(vec2 p) {
  vec2 h = vec2(0.0);
  vec2 w = p + 5.0 * vec2(noise(p * 0.09) - 0.5, noise(p * 0.09 + 40.0) - 0.5);
  for (int i = 0; i < many.x; i++) {
    vec2 a = edge[i].xy, b = edge[i].zw - a, q = w - a;
    float d = length(q - b * clamp(dot(q, b) / dot(b, b), 0.0, 1.0));
    float big = smoothstep(0.7, 1.0, tall[i]);
    h.x = max(h.x, tall[i] * exp(-d * d / mix(75.0, 1000.0, big)));
    h.y = max(h.y, big * exp(-d * d / 1100.0));
  }
  return h;
}
float height(vec2 p, vec2 m) {
  return m.x * crests(p * 0.075) * 1.5 + 0.1 * fbm(p * 0.06) + 0.05 * crests(p * 0.16);
}
float ground(vec2 p) { return texture(field, (p - area.xy) / area.z).r * HIGH; }
// what is seen this far down the picture: the first ground on the line of sight, which comes down from the south
vec2 seen(float x, float down) {
  float was = 0.0, each = HIGH / float(steps);
  for (int i = 0; i < steps; i++) {
    float z = HIGH - each * float(i);
    vec2 p = vec2(x, (down + z * RISE) / FLAT);
    float over = z - ground(p);
    if (over <= 0.0) {
      z += each * (i > 0 ? 1.0 - was / (was - over) : 0.0);
      return vec2(x, (down + z * RISE) / FLAT);
    }
    was = over;
  }
  return vec2(x, down / FLAT);
}
void main() {
  if (bake > 0.5) {
    vec2 at = gl_FragCoord.xy / cam.w, q = area.xy + at * area.z;
    float rim = smoothstep(0.0, 0.03, min(min(at.x, at.y), min(1.0 - at.x, 1.0 - at.y))), big = hills(q).x;
    colour = vec4(clamp(big * (0.22 + 0.9 * crests(q * 0.075)) * smoothstep(0.02, 0.16, big) * rim, 0.0, 1.0));
    return;
  }
  vec2 px = vec2(gl_FragCoord.x, cam.w - gl_FragCoord.y), p = seen(cam.y + px.x * cam.x, cam.z + px.y * cam.x);
  vec3 c, land = texture(coast, (p - box.xy) / box.z).rgb;
  float soft = clamp(0.45 * cam.x / box.w, 0.012, 0.5), own = smoothstep(0.5 - soft, 0.5 + soft, land.r), solid = smoothstep(0.5 - soft, 0.5 + soft, max(land.r, land.b));
  vec3 water = vec3(0.0);
  if (solid < 0.999) {
    float shelf = land.g, wave = fbm(p * vec2(0.5, 1.3) + 3.0);
    c = mix(vec3(0.015, 0.075, 0.15), vec3(0.035, 0.19, 0.27), smoothstep(0.0, 0.5, shelf));
    c = mix(c, vec3(0.1, 0.36, 0.38), smoothstep(0.3, 0.62, shelf) * 0.75);
    c *= 0.8 + 0.28 * fbm(p * 0.045 + 9.0) + 0.24 * wave;
    c += vec3(0.5, 0.6, 0.6) * smoothstep(0.47, 0.6, shelf) * smoothstep(0.52, 0.66, wave) * 0.35;
    c = mix(c, c * vec3(0.9, 0.62, 0.7) + vec3(0.02, 0.008, 0.012), smoothstep(0.1, 0.5, night) * (1.0 - smoothstep(0.5, 1.0, night)));
    c *= mix(1.0, 0.36, smoothstep(0.5, 1.0, night));
    water = c;
  }
  if (solid > 0.001) {
    vec2 m = hills(p);
    float e = max(0.45, cam.x), h = height(p, m);
    vec2 slope = vec2(height(p + vec2(e, 0.0), m) - h, height(p + vec2(0.0, e), m) - h) / e;
    float n = fbm(p * 0.11), fine = fbm(p * 0.7);
    // what grows where: farmland, unless something else says so
    vec3 farm = mix(vec3(0.2, 0.24, 0.1), vec3(0.3, 0.29, 0.15), n), sand = mix(vec3(0.5, 0.38, 0.22), vec3(0.6, 0.47, 0.29), n);
    vec3 red = mix(vec3(0.3, 0.2, 0.12), vec3(0.25, 0.26, 0.12), smoothstep(0.3, 0.65, n)), wood = mix(vec3(0.05, 0.12, 0.05), vec3(0.1, 0.18, 0.07), n);
    float desert = clamp(near(p, ${v2(at(71.3, 27))}, 62.0) * 1.5 + near(p, ${v2(at(63, 28))}, 150.0) + 0.35 * near(p, ${v2(at(70.2, 23.7))}, 26.0), 0.0, 1.0);
    float south = smoothstep(${at(80, 24).y.toFixed(1)}, ${at(80, 20).y.toFixed(1)}, p.y);
    float wet = clamp(near(p, ${v2(at(94, 26))}, 85.0) + near(p, ${v2(at(75.4, 11))}, 42.0) + near(p, ${v2(at(73.6, 16.5))}, 22.0) + 0.75 * near(p, ${v2(at(82.5, 20.5))}, 60.0), 0.0, 1.0);
    c = mix(farm, red, south * 0.8);
    c = mix(c, wood, clamp(wet + (n - 0.5) * 0.9 * step(0.02, wet), 0.0, 1.0) * 0.85);
    c = mix(c, sand * (0.92 + 0.16 * noise(vec2(p.x * 0.35 + p.y * 0.2, p.y * 0.9 - p.x * 0.4))), smoothstep(0.25, 0.75, desert + (n - 0.5) * 0.5));
    // fields, when near enough to see them
    vec2 f = p * 0.9 + 0.3 * n;
    float plot = hash(floor(f)) - 0.5;
    c *= 1.0 + 0.3 * plot * (1.0 - m.x) * (1.0 - smoothstep(0.2, 0.9, cam.x)) * (1.0 - desert);
    c *= 0.82 + 0.36 * fine;
    // behind the high mountains lies a dry, high plateau
    float beyond = smoothstep(4.0, 34.0, ${at(80, 29.9).y.toFixed(1)} - p.y - (p.x - ${at(80, 29.9).x.toFixed(1)}) * 0.42) * step(p.x, 900.0);
    c = mix(c, vec3(0.34, 0.28, 0.21) * (0.8 + 0.4 * n), beyond * 0.85);
    c = mix(c, mix(vec3(0.13, 0.17, 0.08), vec3(0.3, 0.25, 0.18), smoothstep(0.45, 0.9, h)), smoothstep(0.12, 0.4, m.x) * 0.85);
    float snow = smoothstep(0.66, 0.95, h + m.y * 0.24) * smoothstep(0.3, 0.6, m.y);
    c = mix(c, vec3(0.78, 0.83, 0.9), snow);
    // the light comes from the west and a little from the south, as on the pictures of the units
    float sun = clamp(0.78 + dot(slope, vec2(1.25, -0.45)) * 3.4 * (1.0 + m.x), 0.22, 1.7);
    c *= sun;
    float dusk = smoothstep(0.1, 0.5, night) * (1.0 - smoothstep(0.5, 1.0, night)), dark = smoothstep(0.5, 1.0, night);
    c = mix(c, c * vec3(1.3, 0.92, 0.74), dusk);
    c = mix(c, (c * 0.35 + dot(c, vec3(0.33))) * vec3(0.24, 0.34, 0.52) + 0.012, dark);
    // towns light up after dark
    float lights = 0.0;
    for (int i = 0; i < many.y; i++) {
      float r = 2.4 + city[i].z * 0.75;
      lights += near(p, city[i].xy, r) * 1.4 + 0.22 * near(p, city[i].xy, r * 4.0);
    }
    float town = step(0.955, hash(floor(p * 0.55))) * (1.0 - m.x) * (1.0 - 0.85 * desert) * (1.0 - beyond);
    vec2 t = fract(p * 0.55) - 0.5;
    lights = lights * (0.45 + 0.9 * fbm(p * 1.4)) + town * smoothstep(0.42, 0.0, length(t)) * 0.75;
    c += vec3(1.0, 0.72, 0.36) * lights * (dark + 0.25 * dusk);
    // the neighbours step back, and a light line runs along the border of our own country
    float other = dot(c, vec3(0.3, 0.55, 0.15));
    c = mix(mix(c, vec3(other), 0.5) * 0.55, c, own);
    float rim = clamp(1.0 - abs(land.r - 0.5) / clamp(soft * 2.6, 0.05, 0.5), 0.0, 1.0);
    c = mix(c, mix(vec3(0.95, 0.88, 0.66), vec3(0.45, 0.8, 1.0), dark), rim * 0.6);
    c = mix(water, c, solid);
  }
  // the coast lines are known only so far out: the edge of the table lies in the dark
  vec2 off = max(box.xy + 14.0 - p, p - box.xy - box.z + 14.0);
  colour = vec4(mix(vec3(0.012, 0.028, 0.06), c, 1.0 - smoothstep(-70.0, 0.0, max(off.x, off.y))), 1.0);
}`;

export interface Relief {
  /** false while the graphics card is still preparing; until then nothing can be painted. */
  ready(): boolean;
  /** Paints the visible part of the map, w × h pixels; the picture stays until the next call. */
  paint(w: number, h: number, cam: { k: number; x: number; y: number }, light: Light): HTMLCanvasElement;
}

/**
 * null where there is no WebGL 2: the map is then painted flat. `outline` fills our country, or the others.
 * A phone may take the graphics card away from a page in the background: `gone` says so, and `back` that a new
 * relief can be made.
 */
export function createRelief(
  outline: (g: CanvasRenderingContext2D, own: boolean) => void,
  gone: () => void,
  back: () => void,
): Relief | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, '#version 300 es\nin vec2 p;\nvoid main() { gl_Position = vec4(p, 0.0, 1.0); }'],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // or it would never be given back
    setField(null);
    gone();
  });
  canvas.addEventListener('webglcontextrestored', back);
  // Asking anything about the shader waits until it is compiled, and the whole page with it. So the only question at
  // first is whether it is done, and browsers that cannot answer that get a few frames to show the page before.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  let asked = 0,
    paint: Relief['paint'] | null = null;
  return {
    ready() {
      if (paint) return true;
      if (gl.isContextLost()) return false;
      if (parallel ? !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) : ++asked < 10) return false;
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        if (import.meta.env.DEV)
          for (const s of gl.getAttachedShaders(program) ?? []) console.error(gl.getShaderInfoLog(s));
        gone();
        return false;
      }
      paint = painter(canvas, gl, program, outline);
      return true;
    },
    paint: (...a) => paint!(...a),
  };
}

/** Hands the ridges, the cities and the coast to the finished shader. */
function painter(
  canvas: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  outline: (g: CanvasRenderingContext2D, own: boolean) => void,
): Relief['paint'] {
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
  const at4 = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform3i(at4('many'), EDGES.length, PLACES.length, 5);
  gl.uniform4fv(
    at4('edge'),
    EDGES.flatMap((e) => [e.a.x, e.a.y, e.b.x, e.b.y]),
  );
  gl.uniform1fv(
    at4('tall'),
    EDGES.map((e) => TALL[e.r.name] ?? 0.34),
  );
  gl.uniform3fv(
    at4('city'),
    PLACES.flatMap((c) => [c.pos.x, c.pos.y, c.value]),
  );

  // the countries, each in a colour of its own, and the land blurred: how shallow the sea is near it
  const box = { x: -300, y: -250, s: 1200 },
    size = 2048,
    pic = document.createElement('canvas'),
    blur = document.createElement('canvas');
  pic.width = pic.height = size;
  blur.width = blur.height = 512;
  for (const [c, n] of [
    [blur, 512],
    [pic, size],
  ] as const) {
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, n, n);
    g.globalCompositeOperation = 'lighter';
    if (c === blur) g.filter = 'blur(7px)';
    else g.drawImage(blur, 0, 0, n, n);
    g.setTransform(n / box.s, 0, 0, n / box.s, (-box.x * n) / box.s, (-box.y * n) / box.s);
    for (const own of [true, false]) {
      g.fillStyle = c === blur ? '#0f0' : own ? '#f00' : '#00f';
      outline(g, own);
    }
  }
  const texture = (unit: number) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  texture(0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
  gl.uniform1i(at4('coast'), 0);
  gl.uniform4f(at4('box'), box.x, box.y, box.s, box.s / size);
  gl.uniform3f(at4('area'), FIELD.x, FIELD.y, FIELD.s);
  const cam = at4('cam'),
    bake = at4('bake'),
    night = at4('night');

  // the heights are worked out once, for the shader and for everything that stands on the ground
  const { n } = FIELD,
    heights = texture(1),
    frame = gl.createFramebuffer(),
    pixels = new Uint8Array(n * n * 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.bindTexture(gl.TEXTURE_2D, null); // a picture cannot be painted from itself
  gl.uniform1i(at4('field'), 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, heights, 0);
  gl.viewport(0, 0, n, n);
  gl.uniform4f(cam, 1, 0, 0, n);
  gl.uniform1f(bake, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, heights);
  gl.uniform1f(bake, 0);
  setField(Uint8Array.from({ length: n * n }, (_, i) => pixels[i * 4]));

  const steps = at4('steps');
  gl.uniform1i(steps, 26);
  return (w, h, c, light) => {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.uniform4f(cam, 1 / c.k, -c.x / c.k, -c.y / c.k, h);
    gl.uniform1f(night, { day: 0, dusk: 0.5, night: 1 }[light]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  };
}
