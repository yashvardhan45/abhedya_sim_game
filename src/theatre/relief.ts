// The country from above: a small WebGL shader paints hills, desert, farmland, snow and sea in the style of a
// satellite picture. Nothing is downloaded; colours and heights follow the ridges of world.ts and some noise.
// It is only a backdrop: where units may stand and what hides what is decided by the rules.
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
uniform float sea;   // 1 paints the sea, 0 the land
uniform float night; // 0 day, 0.5 dusk, 1 night
uniform vec4 edge[${EDGES.length}];
uniform vec3 city[${PLACES.length}];
uniform float tall[${EDGES.length}];
uniform sampler2D coast;
uniform vec4 box;    // where the coast picture lies on the map: left, top, width, height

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
void main() {
  vec2 px = vec2(gl_FragCoord.x, cam.w - gl_FragCoord.y), p = cam.yz + px * cam.x;
  vec3 c;
  if (sea > 0.5) {
    float shelf = texture(coast, (p - box.xy) / box.zw).r;
    c = mix(vec3(0.012, 0.045, 0.1), vec3(0.03, 0.15, 0.22), smoothstep(0.0, 0.5, shelf));
    c = mix(c, vec3(0.08, 0.27, 0.31), smoothstep(0.32, 0.62, shelf) * 0.7);
    c *= 0.86 + 0.28 * fbm(p * 0.045 + 9.0) + 0.05 * noise(p * vec2(0.5, 1.6));
    c = mix(c, c * vec3(0.9, 0.62, 0.7) + vec3(0.02, 0.008, 0.012), smoothstep(0.1, 0.5, night) * (1.0 - smoothstep(0.5, 1.0, night)));
    c *= mix(1.0, 0.42, smoothstep(0.5, 1.0, night));
  } else {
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
    // the light comes from the north-west, as on every relief map; the wrap keeps shadows open
    float sun = clamp(0.72 + dot(slope, vec2(-1.0, -1.0)) * -3.6 * (1.0 + m.x), 0.2, 1.75);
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
  }
  colour = vec4(c * 0.92, 1.0);
}`;

export interface Relief {
  /** false while the graphics card is still preparing; until then nothing can be painted. */
  ready(): boolean;
  /** Paints the visible part of the map; the picture stays until the next call. */
  paint(
    what: 'land' | 'sea',
    w: number,
    h: number,
    cam: { k: number; x: number; y: number },
    light: Light,
  ): HTMLCanvasElement;
}

/**
 * null where there is no WebGL 2: the map is then painted flat. `outline` fills the land into a picture.
 * A phone may take the graphics card away from a page in the background: `gone` says so, and `back` that a new
 * relief can be made.
 */
export function createRelief(
  outline: (g: CanvasRenderingContext2D) => void,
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
  outline: (g: CanvasRenderingContext2D) => void,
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

  // the land, blurred: how shallow the sea is near it
  const box = { x: -300, y: -250, s: 1200 },
    size = 512,
    pic = document.createElement('canvas');
  pic.width = pic.height = size;
  const g = pic.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  g.filter = 'blur(7px)';
  g.setTransform(size / box.s, 0, 0, size / box.s, (-box.x * size) / box.s, (-box.y * size) / box.s);
  g.fillStyle = '#fff';
  outline(g);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform4f(at4('box'), box.x, box.y, box.s, box.s);
  const cam = at4('cam'),
    sea = at4('sea'),
    night = at4('night');

  return (what, w, h, c, light) => {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform4f(cam, 1 / c.k, -c.x / c.k, -c.y / c.k, h);
    gl.uniform1f(sea, what === 'sea' ? 1 : 0);
    gl.uniform1f(night, { day: 0, dusk: 0.5, night: 1 }[light]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return canvas;
  };
}
