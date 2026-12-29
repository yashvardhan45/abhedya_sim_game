// The trailer's shaders (WebGL 2). Light is linear and may go far beyond white; FINISH turns it into a picture.
// `noise` is a small texture: three cloudy patterns, and bare random numbers in its fourth channel. Looking it up is
// cheaper than working noise out, which matters on phones.

/** What every shader of the scene knows: the camera, the light of the shot, up to three lamps, and the air. */
const AIR = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform mat4 uView;
uniform vec3 uEye, uRight, uUp, uAhead;
uniform vec3 uSun, uSunCol, uAbove, uUnder;
uniform vec3 uHorizon, uZenith, uFog;
uniform float uHaze, uTime;
uniform vec4 uLamp[3];
uniform vec3 uLampCol[3];
uniform sampler2D noise;
`;
const LIT = /* glsl */ `
vec3 airy(vec3 c, float d) { return mix(uFog, c, exp(-d * uHaze)); }
vec3 lamps(vec3 w, vec3 n) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    vec3 l = uLamp[i].xyz - w;
    float d = dot(l, l), r = uLamp[i].w;
    c += uLampCol[i] * (0.25 + max(dot(n, l) / sqrt(d + 0.001), 0.0)) * r * r / (r * r + d * 6.0);
  }
  return c;
}
`;

/** A triangle over the whole picture. */
export const FULL_VS = /* glsl */ `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 1.0, 1.0);
}`;

/** uSky: disc of the sun, stars, clouds, and lightning in them. uPlanet: seen from above the air. */
export const SKY_FS = `${AIR}
in vec2 uv;
out vec4 o;
uniform vec4 uSky;
uniform vec2 uLens;
uniform bool uPlanet;
uniform vec3 uBelow;
float puffs(vec2 p) {
  return texture(noise, p).r * 0.55 + texture(noise, p * 2.3 + 0.31).g * 0.28 + texture(noise, p * 5.1 + 0.7).b * 0.17;
}
vec3 stars(vec3 d) {
  vec2 p = d.xy / (1.0 + abs(d.z)) * 3.1;
  float s = pow(textureLod(noise, p, 0.0).a, 60.0) * texture(noise, p * 0.4).r;
  return vec3(0.8, 0.9, 1.0) * s * 3.0;
}
void main() {
  vec2 q = uv * 2.0 - 1.0;
  vec3 d = normalize(uAhead + uRight * q.x * uLens.x + uUp * q.y * uLens.y), c;
  float s = max(dot(d, uSun), 0.0);
  if (uPlanet) {
    // how close this line of sight comes to the middle of the planet
    const float R = 900.0;
    vec3 m = vec3(0.0, -R - 46.0, 0.0) - vec3(0.0, uEye.y, 0.0);
    float b = dot(m, d), near = length(m - d * max(b, 0.0)), up = near - R;
    float day = 0.18 + 0.82 * pow(max(dot(normalize(d - uUp * 0.2), uSun) * 0.5 + 0.5, 0.0), 3.0);
    c = stars(d) * smoothstep(0.0, 26.0, up) * uSky.y;
    c += (vec3(0.09, 0.32, 1.0) * exp(-max(up, 0.0) / 11.0) + vec3(0.9, 0.55, 0.25) * exp(-max(up, 0.0) / 2.6)) * day * 1.5;
    if (up < 0.0) {
      float t = b - sqrt(max(R * R - near * near, 0.0));
      vec3 w = d * t - m;
      vec2 g = w.xz / 340.0;
      float cl = puffs(g + 0.13), town = smoothstep(0.5, 0.9, texture(noise, g * 0.9).g) * pow(texture(noise, g * 2.0).a, 6.0);
      c = mix(vec3(0.006, 0.014, 0.03), vec3(0.05, 0.08, 0.13) * (0.4 + day), smoothstep(0.42, 0.72, cl));
      c += vec3(1.0, 0.6, 0.25) * town * 2.6 * (1.0 - smoothstep(0.4, 0.6, cl));
      c += (vec3(0.05, 0.2, 0.62) * exp(up / 34.0) + vec3(0.9, 0.5, 0.25) * exp(up / 3.0)) * day * 1.5;
    }
    c += uSunCol * (pow(s, 2600.0) * 20.0 * uSky.x + pow(s, 400.0) * 0.16 + pow(s, 40.0) * 0.03);
    o = vec4(c, 1.0);
    return;
  }
  float h = d.y;
  c = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.42));
  c = mix(c, uBelow, smoothstep(0.0, -0.16, h));
  c += uSunCol * (pow(s, 2200.0) * uSky.x * 12.0 + pow(s, 90.0) * 0.3 + pow(s, 8.0) * 0.07);
  if (h > 0.0) {
    c += stars(d) * uSky.y * smoothstep(0.02, 0.3, h);
    if (uSky.z > 0.0) {
      vec2 p = d.xz / (h + 0.14) * 0.085 + vec2(uTime * 0.004, 0.0);
      float n = puffs(p), n2 = puffs(p + uSun.xz * 0.03);
      float cover = smoothstep(0.62 - uSky.z * 0.3, 0.86 - uSky.z * 0.2, n) * smoothstep(0.0, 0.14, h);
      float edge = clamp((n - n2) * 5.0 + 0.35, 0.0, 1.0);
      vec3 lit = uHorizon * 0.55 + uSunCol * (0.07 + pow(s, 7.0) * 0.5) * edge;
      // lightning lights them from inside
      lit += vec3(0.55, 0.7, 1.0) * uSky.w * (0.35 + 1.6 * texture(noise, p * 0.6 + 0.2).g * edge);
      c = mix(c, lit, cover * 0.92);
    }
    c += vec3(0.25, 0.35, 0.6) * uSky.w * 0.25 * exp(-h * 3.0);
  }
  o = vec4(c, 1.0);
}`;

/** The game's own models (see world3d/shape.ts), many at once. Speeds of propellers are as in the game. */
export const MODEL_VS = `${AIR}
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 color;
layout(location = 3) in vec4 surf;
layout(location = 4) in vec4 spin;
layout(location = 5) in mat4 place;
layout(location = 9) in vec4 tint;
out vec3 vW, vN, vL;
out vec4 vC, vS;
void main() {
  vec3 p = position, n = normal;
  if (spin.w != 0.0) {
    float a = uTime * spin.w * 0.8 + tint.a * 9.0, c = cos(a), s = sin(a);
    vec3 q = p - spin.xyz;
    if (spin.w > 0.0) { q.xz = mat2(c, s, -s, c) * q.xz; n.xz = mat2(c, s, -s, c) * n.xz; }
    else { q.xy = mat2(c, s, -s, c) * q.xy; n.xy = mat2(c, s, -s, c) * n.xy; }
    p = q + spin.xyz;
  }
  vec4 w = place * vec4(p, 1.0);
  vW = w.xyz; vN = mat3(place) * n; vL = position; vS = surf;
  vC = vec4(color.rgb * tint.rgb, color.a);
  gl_Position = uView * w;
}`;
export const MODEL_FS = `${AIR}${LIT}
in vec3 vW, vN, vL;
in vec4 vC, vS;
out vec4 o;
void main() {
  vec3 v = uEye - vW;
  float far = length(v);
  v /= far;
  vec3 n = normalize(vN);
  if (dot(n, v) < 0.0) n = -n;
  float rough = vS.x, metal = vS.y;
  // wear, and seams between plates
  float wear = texture(noise, (vL.xz + vL.y * 0.7) * vS.w * 0.06).r;
  vec3 cut = abs(fract(vec3(vL.x * 0.55 + 0.5, vL.y * 0.6, vL.z * 0.62)) - 0.5), thin = fwidth(vL) + 0.008;
  float seam = smoothstep(thin.z * 1.4, 0.0, cut.z) * 0.5 + smoothstep(thin.x * 1.4, 0.0, cut.x) * 0.35 * step(0.5, abs(n.y));
  vec3 paint = vC.rgb * (0.62 + 0.76 * wear) * (1.0 - seam * smoothstep(0.06, 0.015, thin.z) * (1.0 - vC.a));
  float lit = max(dot(n, uSun), 0.0);
  vec3 around = mix(uUnder, uAbove, n.y * 0.5 + 0.5) + lamps(vW, n);
  vec3 r = reflect(-v, n);
  vec3 mirror = mix(uUnder, mix(uHorizon, uZenith, clamp(r.y, 0.0, 1.0)), smoothstep(-0.25, 0.15, r.y));
  float gloss = pow(max(dot(normalize(uSun + v), n), 0.0), mix(220.0, 9.0, rough)) * mix(3.0, 0.25, rough);
  float edge = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  vec3 c = paint * (1.0 - 0.75 * metal) * (lit * uSunCol + around);
  c += (gloss * lit * uSunCol + mirror * (0.05 + edge * 0.9) * (1.1 - rough)) * mix(vec3(0.6), paint * 3.0, metal);
  c += vC.rgb * vC.a * 4.0;
  o = vec4(airy(c, far), 1.0);
}`;

/** Mountains: rock, snow where it is flat and high, and mist in the valleys. */
export const LAND_VS = `${AIR}
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
out vec3 vW, vN;
void main() {
  vW = position; vN = normal;
  gl_Position = uView * vec4(position, 1.0);
}`;
export const LAND_FS = `${AIR}${LIT}
in vec3 vW, vN;
out vec4 o;
uniform float uSnow;
void main() {
  vec3 v = uEye - vW, n = normalize(vN);
  float far = length(v);
  vec4 a = texture(noise, vW.xz * 0.0031), b = texture(noise, vW.xz * 0.017 + vW.y * 0.004);
  n = normalize(n + vec3(a.r - 0.5, 0.0, a.g - 0.5) * 0.9 + vec3(b.r - 0.5, 0.0, b.g - 0.5) * 0.7);
  float snow = smoothstep(0.58, 0.8, n.y + (a.b - 0.5) * 0.35) * smoothstep(uSnow - 60.0, uSnow + 90.0, vW.y);
  vec3 rock = mix(vec3(0.05, 0.047, 0.045), vec3(0.13, 0.115, 0.10), smoothstep(0.1, 0.9, b.b * 0.6 + a.r * 0.4));
  vec3 c = mix(rock, vec3(0.75, 0.8, 0.88), snow);
  float lit = max(dot(n, uSun), 0.0);
  c *= lit * uSunCol + mix(uUnder, uAbove, n.y) + lamps(vW, n);
  float mist = exp(-max(vW.y - 10.0, 0.0) / 60.0) * (1.0 - exp(-far * uHaze * 2.5)) * 0.8;
  o = vec4(mix(airy(c, far), uFog * 1.15, mist), 1.0);
}`;

/** Houses and towers: one box, many times. \`spot\` is the middle and the size on the ground, \`form\` ground, roof, luck. */
export const CITY_VS = `${AIR}
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 5) in vec4 spot;
layout(location = 6) in vec3 form;
out vec3 vW, vN;
out vec2 vWall;
flat out float vLuck;
void main() {
  vec3 p = vec3(spot.x + position.x * spot.z, mix(form.x, form.y, position.y), spot.y + position.z * spot.w);
  vW = p; vN = normal; vLuck = form.z;
  vWall = vec2(abs(normal.x) > 0.5 ? p.z : p.x, p.y - form.x);
  gl_Position = uView * vec4(p, 1.0);
}`;
export const CITY_FS = `${AIR}${LIT}
in vec3 vW, vN;
in vec2 vWall;
flat in float vLuck;
out vec4 o;
void main() {
  vec3 n = vN;
  float far = distance(uEye, vW);
  vec3 c;
  if (vLuck < 0.0) {
    // the ground: streets with their lamps, and cars on them
    vec2 g = abs(fract(vW.xz / 46.0) - 0.5) * 46.0, k = max(fwidth(vW.xz), 0.4);
    vec2 road = smoothstep(vec2(5.5) + k, vec2(5.5), 23.0 - g);
    float on = max(road.x, road.y);
    float glow = texture(noise, vW.xz * 0.02).r;
    c = vec3(0.012, 0.014, 0.018) + vec3(1.0, 0.5, 0.17) * on * (0.10 + 0.22 * glow);
    vec2 lane = smoothstep(vec2(0.7) + k * 1.5, vec2(0.2), abs(23.0 - g - 2.2));
    vec2 car = step(0.72, vec2(textureLod(noise, vec2(vW.x * 0.0006 - uTime * 0.014, floor(vW.z / 46.0 + 0.5) * 0.37), 0.0).a,
      textureLod(noise, vec2(vW.z * 0.0006 + uTime * 0.014, floor(vW.x / 46.0 + 0.5) * 0.61), 0.0).a));
    c += vec3(1.0, 0.85, 0.6) * (lane.y * car.x + lane.x * car.y) * 1.6 * exp(-far * 0.004);
    c += vec3(0.02) * lamps(vW, vec3(0.0, 1.0, 0.0));
  } else {
    vec3 wall = mix(vec3(0.055, 0.06, 0.07), vec3(0.12, 0.10, 0.085), fract(vLuck * 7.3));
    c = wall * (max(dot(n, uSun), 0.0) * uSunCol + mix(uUnder, uAbove, n.y * 0.5 + 0.5) + lamps(vW, n));
    if (n.y < 0.5) {
      vec2 size = vec2(1.7 + 1.3 * fract(vLuck * 3.1), 3.1), q = vWall / size, cell = floor(q), f = fract(q);
      ivec2 id = ivec2(cell + vLuck * 251.0);
      vec3 r = vec3(texelFetch(noise, id & 255, 0).a, texelFetch(noise, (id + 83) & 255, 0).a, texelFetch(noise, (id + 171) & 255, 0).a);
      vec2 w = fwidth(q);
      float soft = clamp(1.0 - max(w.x, w.y) * 1.4, 0.0, 1.0);
      vec2 pane = smoothstep(vec2(0.14), vec2(0.2) + w, f) * smoothstep(vec2(0.14), vec2(0.2) + w, 1.0 - f);
      float share = 0.30 + 0.34 * fract(vLuck * 11.7), lit = smoothstep(share, share - 0.03, r.r);
      vec3 hue = mix(vec3(1.0, 0.62, 0.28), vec3(0.62, 0.82, 1.0), step(0.74, r.g));
      vec3 glass = hue * lit * (0.35 + 1.5 * r.b * r.b);
      c += mix(vec3(0.9, 0.62, 0.36) * share * 0.24, glass * pane.x * pane.y, soft);
      // the street lights the lowest floors; at an edge the place can lie far below them, where this has no end
      c += vec3(1.0, 0.5, 0.18) * 0.16 * exp(-max(vWall.y, 0.0) * 0.12);
    }
  }
  o = vec4(airy(c, far), 1.0);
}`;

/** The shield: a dome of hexagons that grows up from its rim, with rings where something hit it. */
export const DOME_VS = `${AIR}
layout(location = 0) in vec3 position;
uniform float uSize;
out vec3 vP;
void main() {
  vP = position;
  gl_Position = uView * vec4(position * uSize, 1.0);
}`;
export const DOME_FS = `${AIR}
in vec3 vP;
out vec4 o;
uniform float uSize, uGrown;
uniform vec4 uHit[3];
float hexes(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
  return 0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254)));
}
void main() {
  vec3 n = normalize(vP), v = normalize(uEye - vP * uSize);
  float up = asin(clamp(n.y, 0.0, 1.0)) / 1.5708;
  vec2 p = normalize(n.xz + 1e-5) * (1.0 - up) * 9.0;
  float d = hexes(p), k = fwidth(d) + 0.012;
  float line = smoothstep(0.035 + k, 0.02, d);
  float edge = pow(1.0 - abs(dot(n, v)), 2.5);
  float here = smoothstep(uGrown, uGrown - 0.06, up), rim = here * smoothstep(uGrown - 0.16, uGrown - 0.02, up);
  float x = edge * 0.55 + line * (0.10 + 0.5 * edge) + rim * (0.5 + line * 2.0) * step(uGrown, 1.02);
  vec3 c = vec3(0.0, 0.62, 1.0) * x * here;
  for (int i = 0; i < 3; i++) {
    float a = uHit[i].w, r = distance(n, normalize(uHit[i].xyz + 1e-5));
    if (a > 0.0 && a < 1.0)
      c += vec3(0.35, 0.85, 1.0) * (1.0 - a) * (1.0 - a) * (exp(-pow((r - a * 0.8) * 16.0, 2.0)) * (0.5 + line * 3.0) + line * exp(-r * 7.0) * 3.0) * here;
  }
  o = vec4(c, 0.0);
}`;

/**
 * Everything soft: glows, smoke, fire, rings, and streaks from one point to another.
 * \`head\` is place and size, \`tail\` the other end and the kind, \`more\` luck, age, turn and stretch.
 */
export const SOFT_VS = `${AIR}
layout(location = 0) in vec2 corner;
layout(location = 5) in vec4 head;
layout(location = 6) in vec4 tail;
layout(location = 7) in vec4 color;
layout(location = 8) in vec4 more;
uniform float uDot;
out vec2 vP;
out vec4 vC, vM;
flat out int vK;
out vec3 vW;
void main() {
  vK = int(tail.w + 0.5); vP = corner; vC = color; vM = more;
  if (vK >= 4) {
    // a ribbon that turns its flat side to the eye, and never gets thinner than a dot
    vec3 d = tail.xyz - head.xyz, at = mix(head.xyz, tail.xyz, corner.y * 0.5 + 0.5);
    vec3 side = cross(d, at - uEye);
    float l = length(side), z = max(dot(at - uEye, uAhead), 0.01), w = max(head.w, z * uDot);
    vC *= min(1.0, head.w / w + 0.25);
    vW = at + side / max(l, 1e-5) * corner.x * w;
  } else {
    float c = cos(more.z), s = sin(more.z);
    vec2 q = mat2(c, s, -s, c) * corner * vec2(1.0, more.w) * head.w;
    vW = head.xyz + uRight * q.x + uUp * q.y;
  }
  gl_Position = uView * vec4(vW, 1.0);
}`;
export const SOFT_FS = `${AIR}
in vec2 vP;
in vec4 vC, vM;
flat in int vK;
in vec3 vW;
out vec4 o;
vec3 heat(float t) {
  return vec3(1.0, 0.36, 0.06) * smoothstep(0.0, 0.45, t) * 1.6 + vec3(1.0, 0.75, 0.25) * smoothstep(0.35, 0.8, t) * 3.0
    + vec3(1.0, 0.95, 0.85) * smoothstep(0.75, 1.2, t) * 6.0;
}
void main() {
  float r = length(vP);
  if (vK >= 4) {
    float x = abs(vP.x), y = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0); // at an edge it can be a hair outside, and a power of that is no number
    if (vK == 4) {
      // a tracer or a spark: hot in the middle, fading toward its tail
      float a = exp(-x * x * 5.0) - 0.0067, core = exp(-x * x * 40.0);
      o = vec4((vC.rgb * a + vec3(core) * dot(vC.rgb, vec3(0.3)) ) * mix(1.0, 1.0 - y, vM.x), vC.a * a);
    } else {
      // an engine's flame, from the nozzle (y = 0) back, with the knots of a jet in it
      float w = mix(1.0, 0.12, pow(y, 0.8)), q = x / w, n = texture(noise, vec2(vP.x * 0.12, y * 0.5 - uTime * 3.0) + vM.x).r;
      float a = exp(-q * q * 3.2) * pow(1.0 - y, 1.3) * (0.7 + 0.6 * n);
      float knots = exp(-q * q * 9.0) * pow(max(sin(y * vM.y), 0.0), 4.0) * (1.0 - y);
      float core = exp(-q * q * 14.0) * exp(-y * 5.0);
      o = vec4(vC.rgb * (a + knots * 1.6) + vec3(1.0, 0.9, 0.8) * core * 2.4 * dot(vC.rgb, vec3(0.33)), 0.0);
    }
    return;
  }
  if (r > 1.0) discard;
  if (vK == 0) {
    float a = 1.0 - r;
    o = vec4(vC.rgb * (a * a * a * 0.7 + pow(a, 12.0) * 2.2), vC.a * a);
  } else if (vK == 3) {
    float w = vM.y, a = exp(-pow((r - 1.0 + w * 2.0) / w, 2.0));
    o = vec4(vC.rgb * a * (0.7 + 0.6 * texture(noise, vP * 0.2 + vM.x).r), 0.0);
  } else {
    vec2 q = vP * 0.17 + vM.x * vec2(1.0, 0.37);
    vec4 n = texture(noise, q), m = texture(noise, q * 2.7 + 0.4);
    float big = n.r * 0.65 + m.g * 0.35;
    if (vK == 1) {
      float a = smoothstep(0.0, 0.55, (1.0 - r) + (big - 0.62) * 1.3) * vC.a;
      vec3 b = vec3(vP + (vec2(n.g, m.r) - 0.5) * 1.3, 0.0);
      b.z = sqrt(max(1.0 - dot(b.xy, b.xy), 0.04));
      vec3 w = normalize(uRight * b.x + uUp * b.y - uAhead * b.z);
      vec3 c = vC.rgb * (uSunCol * (max(dot(w, uSun), 0.0) + 0.16) + mix(uUnder, uAbove, w.y * 0.5 + 0.5));
      for (int i = 0; i < 3; i++) {
        vec3 l = uLamp[i].xyz - vW;
        float d = dot(l, l), k = uLamp[i].w * 0.6;
        c += vC.rgb * uLampCol[i] * (0.35 + 0.65 * max(dot(w, l) / sqrt(d + 0.01), 0.0)) * k * k / (k * k + d * 6.0);
      }
      // still burning inside
      c += heat(vM.y * (0.5 + big) * (1.1 - r)) * vM.y;
      float far = distance(uEye, vW);
      o = vec4(mix(uFog, c, exp(-far * uHaze)) * a, a);
    } else {
      float t = (1.0 - r * r) * 1.25 + (big - 0.5) * 1.9 - vM.y * 1.7;
      float a = smoothstep(0.02, 0.3, t);
      o = vec4(heat(t) * vC.rgb * a, a * vC.a);
    }
  }
}`;

/** One number out of all bounds would grow into a black square as the glow spreads it: better a dark dot. */
const SANE = /* glsl */ `
vec3 sane(vec3 c) { return any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : c; }
`;

/** Half the size, and only what is brighter than white the first time (uFirst). */
export const DOWN_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D pic;
uniform vec2 uStep;
uniform bool uFirst;
${SANE}
void main() {
  vec3 c = sane(texture(pic, uv + uStep * vec2(-0.5, -0.5)).rgb) + sane(texture(pic, uv + uStep * vec2(0.5, -0.5)).rgb)
    + sane(texture(pic, uv + uStep * vec2(-0.5, 0.5)).rgb) + sane(texture(pic, uv + uStep * vec2(0.5, 0.5)).rgb);
  c *= 0.25;
  if (uFirst) {
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(0.55, 1.5, l) * min(1.0, 14.0 / max(l, 0.01));
  }
  o = vec4(c, 1.0);
}`;
export const UP_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D pic;
uniform vec2 uStep;
uniform float uGain;
void main() {
  vec3 c = texture(pic, uv).rgb * 4.0;
  c += (texture(pic, uv + vec2(uStep.x, 0.0)).rgb + texture(pic, uv - vec2(uStep.x, 0.0)).rgb
    + texture(pic, uv + vec2(0.0, uStep.y)).rgb + texture(pic, uv - vec2(0.0, uStep.y)).rgb) * 2.0;
  c += texture(pic, uv + uStep).rgb + texture(pic, uv - uStep).rgb
    + texture(pic, uv + vec2(uStep.x, -uStep.y)).rgb + texture(pic, uv - vec2(uStep.x, -uStep.y)).rgb;
  o = vec4(c / 16.0 * uGain, 1.0);
}`;

/** uCut: rush toward the middle, split of colours, white, black. */
export const FINISH_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D pic, soft, streak, noise;
uniform vec4 uCut;
uniform vec3 uTone;
uniform vec2 uGrain;
uniform float uExpose;
${SANE}
vec3 film(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 m = uv - 0.5;
  vec3 c;
  if (uCut.x > 0.002) {
    c = vec3(0.0);
    float j = texture(noise, gl_FragCoord.xy / 256.0).a;
    // red ends a little further in than blue, as through a lens
    for (int i = 0; i < 9; i++) {
      float k = (float(i) + j) / 9.0;
      c += sane(texture(pic, uv - m * uCut.x * k).rgb) * vec3(0.7 + 0.6 * k, 1.0, 1.3 - 0.6 * k);
    }
    c /= 9.0;
  } else c = sane(texture(pic, uv).rgb);
  if (uCut.y > 0.0005 && uCut.x <= 0.002) {
    c.r = mix(c.r, sane(texture(pic, uv - m * uCut.y).rgb).r, 0.7);
    c.b = mix(c.b, sane(texture(pic, uv + m * uCut.y).rgb).b, 0.7);
  }
  c += texture(soft, uv).rgb * 0.85;
  // the blue line an anamorphic lens draws through bright lights
  c += texture(streak, uv).rgb * vec3(0.25, 0.5, 1.0) * 0.5;
  c = pow(film(c * uExpose), vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c * mix(uTone, vec3(1.0), smoothstep(0.0, 0.55, l)), c, 0.25);
  c = mix(vec3(l), c, 1.12);
  c *= 1.0 - dot(m, m) * 0.95;
  c += (texture(noise, gl_FragCoord.xy / 256.0 + uGrain).a - 0.5) * 0.055 * (1.0 - l * 0.6);
  o = vec4(mix(mix(c, vec3(1.0), uCut.z), vec3(0.0), uCut.w), 1.0);
}`;
/** A wide sideways blur of the smallest glow. */
export const STREAK_FS = /* glsl */ `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D pic;
uniform vec2 uStep;
void main() {
  vec3 c = vec3(0.0);
  for (int i = -7; i <= 7; i++) c += texture(pic, uv + vec2(uStep.x * float(i) * 1.6, 0.0)).rgb * exp(-abs(float(i)) * 0.28);
  o = vec4(max(c / 6.5 - 0.02, 0.0), 1.0);
}`;
