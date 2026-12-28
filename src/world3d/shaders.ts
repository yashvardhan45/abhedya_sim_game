// (No semicolons in the comments inside the shaders: the engine splits lines there.)
// GLSL shared by the sky, the ground, the city and the smoke. All of them use the same light and the same haze, which
// is what makes far things melt into the horizon instead of ending at it.
export const COMMON = /* glsl */ `
precision highp float;
uniform vec3 sunDir;
uniform vec3 sunCol;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 duskSide;
uniform vec4 air;    // haze per metre, how fast it thins with height, cloud cover, exposure
uniform vec4 mood;   // thermal sight, night, time, wetness
uniform sampler2D noiseTex;

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture2D(noiseTex, (i + f + 0.5) / 256.0).r;
}
const mat2 TURN = mat2(1.6, 1.2, -1.2, 1.6);
// LITE is for phones: each look at the noise costs them time, and on a small screen the finest of it is not seen
float fbm4(vec2 p) {
  float s = 0.5 * noise(p); p = TURN * p + 7.3;
#ifdef LITE
  return 0.5 + (s + 0.25 * noise(p) - 0.375) * 1.2;
#endif
  s += 0.25 * noise(p); p = TURN * p + 3.1;
  s += 0.125 * noise(p); p = TURN * p + 5.7;
  s += 0.0625 * noise(p);
  return s / 0.9375;
}
/** The clear sky in a direction: blue overhead, bright at the horizon, warm around the sun. */
vec3 skyAt(vec3 d) {
  float up = max(d.y, 0.0), mu = max(dot(d, sunDir), 0.0);
  vec2 a = normalize(d.xz + 1e-5), b = normalize(sunDir.xz + 1e-5);
  float side = 0.5 + 0.5 * dot(a, b);
  vec3 low = mix(horizon, duskSide, side * side);
  vec3 c = mix(low, zenith, 1.0 - exp(-up * 4.2));
  c += sunCol * (0.05 * pow(mu, 6.0) + 0.12 * pow(mu, 48.0)) * (1.0 - 0.75 * air.z);
  return c;
}
/** What the air adds between the eye and a point, and how much of the point is left. */
vec3 haze(vec3 col, vec3 eye, vec3 p) {
  vec3 v = p - eye;
  float dist = length(v);
  vec3 d = v / max(dist, 0.001);
  float h0 = max(eye.y, 0.0) * air.y, h1 = max(p.y, 0.0) * air.y, dh = h1 - h0;
  float thin = abs(dh) < 0.001 ? exp(-h0) : (exp(-h0) - exp(-h1)) / dh; // the mean along the way
  float left = exp(-dist * air.x * thin);
  return mix(skyAt(normalize(vec3(d.x, max(d.y, 0.0) * 0.6 + 0.015, d.z))), col, left);
}
vec3 finish(vec3 c) {
  c *= air.w;
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); // filmic
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  return c;
}
`;

const PLAIN_VERTEX = /* glsl */ `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = viewProjection * vec4(position * 20.0 + eye, 1.0);
  gl_Position = p.xyww; // always the farthest thing there is
}`;
export const SKY = {
  vertexSource: PLAIN_VERTEX,
  fragmentSource: /* glsl */ `${COMMON}
varying vec3 vDir;
uniform vec4 cloud; // height above the eye, scale, drift east, drift north
uniform vec2 where;
void main() {
  vec3 d = normalize(vDir);
  vec3 c = skyAt(d);
  float mu = max(dot(d, sunDir), 0.0);
  float night = mood.y;
  // the sun is a hard, small disc, the moon a pale one
  float moon = smoothstep(0.99989, 0.99993, mu), sun = smoothstep(0.99986, 0.99997, mu);
  float glare = 0.9 * pow(mu, 2600.0) + 0.3 * pow(mu, 420.0);
  c += mix(sunCol * (7.0 * sun + glare), vec3(0.75, 0.8, 0.9) * moon, step(0.5, night)) * (1.0 - air.z);
  if (night > 0.01 && d.y > 0.0) {
    vec3 s = floor(d * 190.0);
    float star = fract(sin(dot(s, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 f = fract(d * 190.0) - 0.5;
    c += night * step(0.9955, star) * smoothstep(0.35, 0.0, length(f)) * (0.3 + star) * vec3(0.8, 0.88, 1.0)
       * smoothstep(0.02, 0.25, d.y) * (1.0 - air.z);
  }
  if (d.y > 0.012) {
    vec2 p = (d.xz / d.y * cloud.x + where) * cloud.y + cloud.zw * mood.z;
    float n = fbm4(p), cover = mix(0.72, 0.18, air.z);
    float a = smoothstep(cover, cover + 0.28, n);
    if (a > 0.0) {
      // thicker towards the sun means shaded on this side
#ifdef LITE
      float n2 = n * 0.8;
#else
      float n2 = fbm4(p + normalize(sunDir.xz + 1e-4) * 0.22);
#endif
      float lit = clamp(0.62 + (n - n2) * 2.6, 0.12, 1.0) * mix(1.0, 0.55, air.z);
      vec3 amb = mix(zenith, horizon, 0.55) * 0.9;
      vec3 cc = amb + sunCol * lit * (0.23 + 0.5 * pow(mu, 12.0) * (1.0 - a * 0.7));
      a *= 0.94 * smoothstep(0.012, 0.13, d.y);
      c = mix(c, cc, a);
    }
  }
  float g = 0.02 + 0.05 * (1.0 - max(d.y, 0.0));
  gl_FragColor = vec4(mix(finish(c), vec3(g), mood.x), 1.0);
}`,
};

/** Ground: colours by height, slope and noise. `tint.x` is the raw height, below zero for the sea bed. */
export const GROUND = {
  vertexSource: /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying float vRaw;
void main() {
  vec4 p = world * vec4(position, 1.0);
  vPos = p.xyz;
  vNormal = normal;
  vRaw = uv.x;
  gl_Position = viewProjection * p;
}`,
  fragmentSource: /* glsl */ `${COMMON}
uniform vec3 eye;
uniform vec3 origin;   // world place of the scene's zero point
uniform vec3 soilA;
uniform vec3 soilB;
uniform vec3 rock;
uniform vec3 grass;
uniform vec4 land;     // grass, fields, dunes, snow line
uniform vec4 shade;    // cloud shadows, near detail, city glow, roads
uniform float seaLevel;
varying vec3 vPos;
varying vec3 vNormal;
varying float vRaw;

float cell(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }

void main() {
  vec3 at = vPos + origin;
  vec3 v = eye - vPos;
  float dist = length(v);
  vec3 toEye = v / dist;
  vec3 n = normalize(vNormal);
  vec2 q = at.xz;
  float big = fbm4(q / 1700.0), mid = fbm4(q / 210.0 + 11.0);
  float fine = dist < 900.0 ? fbm4(q / 7.0) : 0.5;
#ifdef LITE
  float grit = 0.5;
#else
  float grit = dist < 90.0 ? noise(q * 7.0) : 0.5;
#endif
  vec3 c;
  float wet = 0.0;
  if (vRaw < seaLevel) {
    // water: small waves that tilt the mirror, more of them near by
    vec2 w = q / 38.0 + mood.z * vec2(0.22, 0.13);
    float e = 0.6;
#ifdef LITE
    float a = noise(w), bx = noise(w + vec2(e, 0.0)), bz = noise(w + vec2(0.0, e));
#else
    float a = fbm4(w) + 0.5 * noise(q / 9.0 - mood.z * 0.6);
    float bx = fbm4(w + vec2(e, 0.0)) + 0.5 * noise((q + vec2(e * 9.0, 0.0)) / 9.0 - mood.z * 0.6);
    float bz = fbm4(w + vec2(0.0, e)) + 0.5 * noise((q + vec2(0.0, e * 9.0)) / 9.0 - mood.z * 0.6);
#endif
    float calm = 0.55 / (1.0 + dist / 5000.0);
    vec3 wn = normalize(vec3((a - bx) * calm, 1.0, (a - bz) * calm));
    vec3 r = reflect(-toEye, wn);
    r.y = abs(r.y);
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(toEye, wn), 0.0), 5.0);
    float shallow = smoothstep(-26.0, 0.0, vRaw);
    vec3 deep = mix(vec3(0.006, 0.028, 0.05), vec3(0.03, 0.16, 0.17), shallow * shallow);
    float day = clamp(dot(sunCol, vec3(0.3)), 0.0, 1.0);
    c = mix(deep * (0.15 + day), skyAt(r), fres);
    c += sunCol * pow(max(dot(r, sunDir), 0.0), 260.0) * 2.2 * (1.0 - air.z);
    c = mix(c, vec3(0.8) * (0.1 + 0.9 * day), smoothstep(-1.6, -0.1, vRaw) * step(0.48, noise(q / 6.0 + mood.z * 0.4)) * 0.5);
  } else {
    float slope = 1.0 - n.y;
    c = mix(soilA, soilB, smoothstep(0.3, 0.7, mid * 0.6 + big * 0.4));
    // grass keeps to flat ground and to its own patches
    float green = land.x * smoothstep(0.62, 0.34, big * 0.5 + mid * 0.5 + slope * 1.2);
    c = mix(c, grass * (0.75 + 0.5 * mid), green);
    if (land.y > 0.0) {
      // farmland: blocks turned this way and that, cut into strips, each with its own crop
      vec2 region = floor(q / 2600.0);
      float t = cell(q / 2600.0) * 1.5;
      vec2 f = mat2(cos(t), sin(t), -sin(t), cos(t)) * q;
      vec2 size = vec2(210.0 + 160.0 * cell(region + 3.0), 90.0);
      vec2 id = floor(f / size);
      float k = cell(id + region * 17.0);
      vec3 crop = k < 0.36 ? grass * (0.7 + k) : k < 0.6 ? vec3(0.21, 0.19, 0.07) : k < 0.8 ? soilA * 0.9 : soilB * 0.75;
      crop *= 0.9 + 0.2 * step(0.5, fract(f.y / 11.0)) * step(dist, 2500.0) * step(0.5, k);
      vec2 g = abs(fract(f / size) - 0.5) * size;
      float px = dist * 0.0016;
      float hedge = 1.0 - min(smoothstep(0.0, 4.0 + px, size.x * 0.5 - g.x), smoothstep(0.0, 4.0 + px, size.y * 0.5 - g.y));
      crop = mix(crop, grass * 0.42, hedge * 0.75);
      float farm = land.y * smoothstep(0.16, 0.05, slope) * smoothstep(0.74, 0.6, big);
      c = mix(c, crop, farm);
      // woods and villages
      c = mix(c, grass * 0.32 * (0.6 + noise(q / 14.0)), smoothstep(0.6, 0.66, fbm4(q / 640.0 + 31.0)) * land.x);
    }
    if (land.z > 0.0) {
      float ripple = noise(vec2(q.x / 3.0 + fine * 2.0, q.y / 0.9));
      c *= 1.0 + land.z * (0.14 * (ripple - 0.5) * smoothstep(160.0, 10.0, dist) + 0.3 * (mid - 0.5));
      // dry bushes from above
      c = mix(c, vec3(0.06, 0.065, 0.03), smoothstep(0.76, 0.84, noise(q / 11.0)) * smoothstep(0.45, 0.7, mid) * 0.7);
    }
    float bare = smoothstep(0.14, 0.42, slope + (mid - 0.5) * 0.22);
    float strata = 0.8 + 0.4 * noise(vec2(at.y / 9.0 + mid * 6.0, big * 30.0));
    c = mix(c, rock * strata * (0.7 + 0.6 * fine), bare);
    float snow = smoothstep(land.w - 160.0, land.w + 260.0, at.y + (mid - 0.5) * 500.0) * smoothstep(0.62, 0.3, slope);
    c = mix(c, vec3(0.72, 0.78, 0.86), snow);
    // roughness close by, and roughness seen as light and shade
    c *= 0.72 + 0.56 * fine * mix(1.0, 0.7 + 0.6 * grit, shade.y);
    c = mix(c, vec3(0.55, 0.47, 0.32), smoothstep(5.0, 0.0, vRaw - seaLevel) * step(-1.0, seaLevel)); // beach
#ifndef LITE
    if (dist < 2400.0) {
      float bump = 0.9 * (1.0 - dist / 2400.0);
      float hx = fbm4((q + vec2(1.5, 0.0)) / 7.0) - fine, hz = fbm4((q + vec2(0.0, 1.5)) / 7.0) - fine;
      n = normalize(n - vec3(hx, 0.0, hz) * bump * step(dist, 900.0) * 1.6);
    }
#endif
    float ndl = max(dot(n, sunDir), 0.0);
    float cs = 1.0 - shade.x * smoothstep(0.5, 0.7, fbm4(q / 2600.0 + mood.z * 0.004)) * 0.62;
    vec3 sky = mix(horizon, zenith, 0.5) * (0.65 + 0.35 * n.y);
    vec3 bounce = c * sunCol * 0.05;
    c = c * (sunCol * ndl * cs * (1.0 - 0.72 * air.z) + sky * (0.85 + 0.5 * air.z)) + bounce;
    wet = mood.w;
    c = mix(c, skyAt(reflect(-toEye, vec3(0.0, 1.0, 0.0))), wet * 0.35 * pow(1.0 - max(toEye.y, 0.0), 4.0));
    // lights of towns after dark
    if (mood.y > 0.02 && shade.z > 0.0) {
      vec2 l = floor(q / 60.0);
      float town = smoothstep(0.58, 0.72, fbm4(q / 2300.0 + 40.0));
      float on = step(0.72, cell(l + 0.5)) * town;
      vec2 o = fract(q / 60.0) - 0.5;
      c += mood.y * shade.z * on * vec3(1.0, 0.62, 0.25) * smoothstep(0.22 + dist * 1.5e-5, 0.0, length(o)) * 1.6;
    }
  }
  vec3 out3 = finish(haze(c, eye + origin, at));
  float heat = 0.09 + 0.16 * dot(c, vec3(0.33)) + 0.05 * mid;
  gl_FragColor = vec4(mix(out3, vec3(heat), mood.x), 1.0);
}`,
};

/** Buildings: `uv` is metres along the wall and up it; `color` holds the wall's colour and a random number. */
export const CITY = {
  vertexSource: /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vPos = (world * vec4(position, 1.0)).xyz;
  vNormal = normal;
  vUv = uv;
  vColor = color;
  gl_Position = viewProjection * vec4(vPos, 1.0);
}`,
  fragmentSource: /* glsl */ `${COMMON}
uniform vec3 eye;
uniform vec3 origin;
varying vec3 vPos;
varying vec3 vNormal;
varying vec2 vUv;
varying vec4 vColor;
float rnd(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 v = eye - vPos;
  float dist = length(v);
  vec3 toEye = v / dist, n = normalize(vNormal);
  float seed = vColor.a;
  vec3 wall = vColor.rgb * (0.82 + 0.3 * fbm4(vUv / 6.0 + seed * 50.0));
  wall *= 0.78 + 0.22 * smoothstep(0.0, 26.0, vUv.y); // grime towards the street
  float ndl = max(dot(n, sunDir), 0.0);
  vec3 sky = mix(horizon, zenith, 0.4);
  vec3 light = sunCol * ndl * (1.0 - 0.72 * air.z) + sky * (0.7 + 0.3 * n.y);
  vec3 c = wall * light;
  float lamp = 0.0;
  if (abs(n.y) < 0.5) {
    vec2 size = seed < 0.3 ? vec2(1.6, 3.4) : seed < 0.65 ? vec2(3.1, 3.2) : vec2(4.6, 3.3);
    vec2 f = fract(vUv / size), id = floor(vUv / size) + floor(seed * 900.0);
    float px = dist * 0.0012 / size.y;
    float blur = clamp(px * 1.5, 0.02, 0.5);
    vec2 lo = seed < 0.3 ? vec2(0.05, 0.12) : vec2(0.2, 0.26), hi = 1.0 - vec2(lo.x, 0.14);
    float pane = smoothstep(lo.x - blur, lo.x + blur, f.x) * smoothstep(hi.x + blur, hi.x - blur, f.x)
               * smoothstep(lo.y - blur, lo.y + blur, f.y) * smoothstep(hi.y + blur, hi.y - blur, f.y);
    pane *= step(3.0, vUv.y);
    vec3 r = reflect(-toEye, normalize(n + 0.02 * vec3(rnd(id) - 0.5, rnd(id + 9.0) - 0.5, rnd(id + 5.0) - 0.5)));
    r.y = abs(r.y) + 0.02;
    float fres = 0.12 + 0.88 * pow(1.0 - max(dot(toEye, n), 0.0), 4.0);
    vec3 glass = mix(vec3(0.012, 0.018, 0.024), skyAt(normalize(r)), fres * 0.75);
    glass += sunCol * pow(max(dot(r, sunDir), 0.0), 220.0) * 3.0 * (1.0 - air.z);
    c = mix(c, glass, pane);
    // someone is in: more of them as it gets dark
    float dark = clamp(1.0 - dot(sunCol, vec3(0.33)) * max(sunDir.y, 0.0) * 1.2, 0.0, 1.0);
    lamp = pane * step(1.0 - 0.36 * dark, rnd(id + 0.7)) * dark;
    vec3 bulb = mix(vec3(1.0, 0.62, 0.28), vec3(0.75, 0.88, 1.0), step(0.72, rnd(id + 3.3)));
    c += bulb * lamp * (0.25 + 0.75 * rnd(id + 1.9)) * 0.85;
  } else c *= 0.8 + 0.4 * noise(vPos.xz / 2.5);
  vec3 out3 = finish(haze(c, eye + origin, vPos + origin));
  gl_FragColor = vec4(mix(out3, vec3(0.1 + 0.05 * dot(wall, vec3(0.33)) + lamp * 0.1), mood.x), 1.0);
}`,
};

/**
 * Everything built from metal and paint. Colour and surface travel with each corner, so one model is one mesh:
 * `color` is paint and glow, `surf` is roughness, metal, heat and grime, `spin` is the hub of a propeller and its speed.
 */
export const HULL = {
  vertexSource: /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec4 surf;
attribute vec4 spin;
uniform mat4 world;
uniform mat4 viewProjection;
uniform vec4 mood;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vAt;
varying vec4 vColor;
varying vec4 vSurf;
void main() {
  vec3 p = position, n = normal;
  if (spin.w != 0.0) {
    float a = mood.z * spin.w, c = cos(a), s = sin(a);
    vec3 q = p - spin.xyz;
    if (spin.w > 0.0) { q.xz = mat2(c, s, -s, c) * q.xz; n.xz = mat2(c, s, -s, c) * n.xz; }
    else { q.xy = mat2(c, s, -s, c) * q.xy; n.xy = mat2(c, s, -s, c) * n.xy; }
    p = q + spin.xyz;
  }
  vAt = position;
  vec4 w = world * vec4(p, 1.0);
  vPos = w.xyz;
  vNormal = mat3(world) * n;
  vColor = color;
  vSurf = surf;
  gl_Position = viewProjection * w;
}`,
  fragmentSource: /* glsl */ `${COMMON}
uniform vec3 eye;
uniform vec3 origin;
uniform vec3 floorCol;
uniform float inside; // 1 in a cockpit: less sky gets in
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vAt;
varying vec4 vColor;
varying vec4 vSurf;
void main() {
  vec3 v = eye - vPos;
  vec3 toEye = normalize(v), n = normalize(vNormal);
  if (dot(n, toEye) < 0.0) n = -n;
  float grime = fbm4(vAt.xz * vSurf.w + vAt.y * 1.7), scratch = noise(vAt.xy * vSurf.w * 9.0 + vAt.z * 5.0);
  vec3 base = vColor.rgb * (0.55 + 0.7 * grime + 0.2 * scratch);
  base = mix(base, vec3(0.2, 0.17, 0.13), smoothstep(0.6, 0.8, fbm4(vAt.zy * vSurf.w * 0.7 + 9.0)) * 0.45 * (1.0 - vSurf.y)); // dust
  float rough = clamp(vSurf.x + (grime - 0.5) * 0.3, 0.05, 1.0), metal = vSurf.y;
  float ndl = max(dot(n, sunDir), 0.0), ndv = max(dot(n, toEye), 0.001);
  vec3 sun = sunCol * (1.0 - 0.72 * air.z);
  vec3 above = mix(horizon, zenith, 0.4) * (0.7 + 0.6 * air.z);
  vec3 amb = mix(floorCol, above, 0.5 + 0.5 * n.y) * (1.0 - 0.5 * inside);
  vec3 f0 = mix(vec3(0.04), base, metal);
  vec3 h = normalize(sunDir + toEye);
  float shine = exp2(10.0 * (1.0 - rough) + 1.0);
  float glint = pow(max(dot(n, h), 0.0), shine) * (shine + 8.0) * 0.04 * ndl;
  vec3 r = reflect(-toEye, n);
  vec3 mirror = r.y > 0.0 ? skyAt(r) : mix(floorCol, horizon, exp(r.y * 5.0) * 0.6);
  mirror = mix(mirror, amb, rough);
  vec3 fres = f0 + (1.0 - f0) * pow(1.0 - ndv, 5.0) * (1.0 - rough);
  vec3 c = base * (1.0 - metal * 0.85) * (sun * ndl * 0.8 + amb) + mirror * fres * (1.0 - 0.7 * inside) + sun * f0 * glint;
  c += vColor.rgb * vColor.a * 2.4;
  vec3 o = finish(haze(c, eye + origin, vPos + origin));
  o = mix(o, min(vec3(1.0), vColor.rgb * vColor.a + o), step(0.01, vColor.a) * 0.6);
  float warm = 0.12 + vSurf.z * (0.75 + 0.25 * ndv);
  gl_FragColor = vec4(mix(o, vec3(warm), mood.x), 1.0);
}`,
};

/** Smoke, fire, sparks, tracers and clouds: flat pieces that turn to the eye. */
export const SPRITE = {
  vertexSource: /* glsl */ `
precision highp float;
attribute vec3 position; // the middle
attribute vec2 uv;       // the corner, -1 to 1
attribute vec4 color;
attribute vec4 extra;    // half size, turn or half length, kind, random number
attribute vec3 axis;     // which way a streak points
uniform mat4 view;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vExtra;
varying vec3 vPos;
void main() {
  vec3 p = position;
  if (extra.z > 0.5 && extra.z < 1.5) {
    vec3 side = normalize(cross(axis, eye - position) + 1e-6);
    p += axis * uv.y * extra.y + side * uv.x * extra.x;
  } else {
    vec3 right = vec3(view[0][0], view[1][0], view[2][0]), up = vec3(view[0][1], view[1][1], view[2][1]);
    float c = cos(extra.y), s = sin(extra.y);
    vec2 k = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) * extra.x;
    p += right * k.x + up * k.y;
  }
  vUv = uv;
  vColor = color;
  vExtra = vec3(extra.z, extra.w, extra.y);
  vPos = p;
  gl_Position = viewProjection * vec4(p, 1.0);
}`,
  fragmentSource: /* glsl */ `${COMMON}
uniform vec3 eye;
uniform vec3 origin;
varying vec2 vUv;
varying vec4 vColor; // light and how solid (streaks and glows only add light)
varying vec3 vExtra;
varying vec3 vPos;
void main() {
  float r = length(vUv), kind = vExtra.x;
  if (kind < 0.5 || kind > 2.5) {
    // a puff: eaten away at the edges by noise, lit from the sun's side
    if (r > 1.0) discard;
    float n = fbm4(vUv * 1.7 + vExtra.y * 90.0);
    float a = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.95) * vColor.a;
    if (a < 0.004) discard;
    vec3 c = vColor.rgb;
    float glow = step(2.5, kind); // burning: no shading, fades into smoke by its colour
    float cs = cos(vExtra.z), sn = sin(vExtra.z);
    vec2 t = vec2(vUv.x * cs - vUv.y * sn, vUv.x * sn + vUv.y * cs);
    vec3 lit = sunCol * (0.32 + 0.3 * t.y * (1.0 - air.z) + 0.5 * (n - 0.5)) + mix(horizon, zenith, 0.4) * 0.75;
    c = mix(c * lit, c * (0.6 + n), glow);
    vec3 o = mix(finish(haze(c, eye + origin, vPos + origin)), finish(c), glow);
    o = mix(o, vec3(0.35 + 0.65 * glow), mood.x);
    gl_FragColor = vec4(o * a, a * (1.0 - glow * 0.55));
  } else {
    float a = kind < 1.5 ? smoothstep(1.0, 0.0, abs(vUv.x)) * smoothstep(1.0, 0.55, abs(vUv.y)) : pow(max(1.0 - r, 0.0), 2.2);
    vec3 core = kind < 1.5 ? mix(vColor.rgb, vec3(1.0), pow(a, 4.0) * 0.8) : vColor.rgb;
    gl_FragColor = vec4(mix(core, vec3(dot(core, vec3(0.33))), mood.x) * a * vColor.a, 0.0);
  }
}`,
};
