// The outdoors that the gun and the cockpit share: light, sky, haze, materials, smoke and fire (Babylon.js).
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Constants } from '@babylonjs/core/Engines/constants';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { CITY, GROUND, HULL, SKY, SPRITE } from './shaders';
import { LITE } from './detail';
import { linear } from './shape';
import type { Land } from './terrain';

export interface V {
  x: number;
  y: number;
  z: number;
}
type RGB = readonly [number, number, number];
type Time = 'day' | 'dusk' | 'night';
type Weather = 'clear' | 'rain' | 'fog' | 'dust';

interface Light {
  /** height of the sun (or moon) and its bearing, in radians */
  high: number;
  bearing: number;
  sun: RGB;
  zenith: RGB;
  horizon: RGB;
  duskSide: RGB;
  exposure: number;
  night: number;
}
const LIGHTS: Record<Time, Light> = {
  day: {
    high: 0.8,
    bearing: 0.9,
    sun: [2.5, 2.3, 2.0],
    zenith: [0.07, 0.17, 0.42],
    horizon: [0.46, 0.6, 0.76],
    duskSide: [0.55, 0.64, 0.74],
    exposure: 0.85,
    night: 0,
  },
  dusk: {
    high: 0.13,
    bearing: 0.45,
    sun: [2.3, 1.12, 0.45],
    zenith: [0.035, 0.065, 0.17],
    horizon: [0.2, 0.19, 0.28],
    duskSide: [0.95, 0.4, 0.15],
    exposure: 1,
    night: 0.12,
  },
  night: {
    high: 0.6,
    bearing: 0.7,
    sun: [0.075, 0.095, 0.15],
    zenith: [0.004, 0.007, 0.018],
    horizon: [0.016, 0.024, 0.045],
    duskSide: [0.02, 0.028, 0.05],
    exposure: 1.7,
    night: 1,
  },
};
/** Haze per metre, how much cloud, and the colour the weather gives the air (as bright as the hour allows). */
const AIR: Record<Weather, { haze: number; cloud: number; tint: RGB | null; wet: number }> = {
  clear: { haze: 0.00006, cloud: 0.32, tint: null, wet: 0 },
  rain: { haze: 0.0011, cloud: 1, tint: [0.3, 0.35, 0.4], wet: 1 },
  fog: { haze: 0.0042, cloud: 1, tint: [0.56, 0.6, 0.64], wet: 0.4 },
  dust: { haze: 0.0028, cloud: 0.75, tint: [0.62, 0.42, 0.2], wet: 0 },
};

interface GroundLook {
  soilA: string;
  soilB: string;
  rock: string;
  grass: string;
  /** grass, fields, dunes, snow line */
  land: [number, number, number, number];
}
export const GROUNDS: Record<Land | 'city', GroundLook> = {
  desert: { soilA: '#a08160', soilB: '#b89a76', rock: '#75604e', grass: '#6b6a3c', land: [0.12, 0, 1, 9999] },
  plain: { soilA: '#8d7350', soilB: '#a58e63', rock: '#75695b', grass: '#5c6f35', land: [0.7, 1, 0, 9999] },
  mountain: { soilA: '#75664f', soilB: '#8b7d68', rock: '#6b665f', grass: '#4b5a33', land: [0.75, 0, 0, 2500] },
  coast: { soilA: '#9a8156', soilB: '#b39a6c', rock: '#74695c', grass: '#4f6a34', land: [0.9, 0.7, 0, 9999] },
  city: { soilA: '#4a4a48', soilB: '#5c5a55', rock: '#55524e', grass: '#46502f', land: [0.35, 0, 0, 9999] },
};

const ENV = ['sunDir', 'sunCol', 'zenith', 'horizon', 'duskSide', 'air', 'mood', 'eye', 'origin'];

/** One flat piece of smoke, fire, spark or tracer, in world metres. */
export interface Sprite {
  x: number;
  y: number;
  z: number;
  size: number;
  /** turn of a puff, or half the length of a streak */
  turn: number;
  /** 0 smoke, 1 streak of light, 2 glow, 3 burning smoke */
  kind: 0 | 1 | 2 | 3;
  r: number;
  g: number;
  b: number;
  a: number;
  rnd: number;
  ax?: number;
  ay?: number;
  az?: number;
}

export function createWorld(scene: Scene, room = 700) {
  const engine = scene.getEngine();
  scene.autoClear = false; // the sky covers everything
  scene.skipPointerMovePicking = true;

  // ---------- random numbers for the shaders ----------
  const data = new Uint8Array(256 * 256 * 4);
  let seed = 77;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const noise = RawTexture.CreateRGBATexture(data, 256, 256, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
  noise.wrapU = noise.wrapV = Texture.WRAP_ADDRESSMODE;

  const env = {
    sunDir: new Vector3(0, 1, 0),
    sunCol: new Vector3(1, 1, 1),
    zenith: new Vector3(),
    horizon: new Vector3(),
    duskSide: new Vector3(),
    air: new Vector4(0.0001, 0.0002, 0, 1),
    mood: new Vector4(0, 0, 0, 0),
  };
  const origin = new Vector3();
  const eye = new Vector3();
  const materials: ShaderMaterial[] = [];
  function material(
    name: string,
    code: { vertexSource: string; fragmentSource: string },
    attributes: string[],
    uniforms: string[] = [],
    blend = false,
  ): ShaderMaterial {
    const m = new ShaderMaterial(name, scene, code, {
      attributes,
      uniforms: ['world', 'view', 'viewProjection', ...ENV, ...uniforms],
      samplers: ['noiseTex'],
      // the full shaders ask up to sixty noise values for each dot of the ground
      defines: LITE ? ['#define LITE'] : [],
      needAlphaBlending: blend,
    });
    m.backFaceCulling = false;
    m.setTexture('noiseTex', noise);
    materials.push(m);
    return m;
  }

  // ---------- sky ----------
  const skyMat = material('sky', SKY, ['position'], ['cloud', 'where']);
  skyMat.disableDepthWrite = true;
  const cloud = new Vector4(1400, 1 / 2600, 0.004, 0.002);
  const where = new Vector2();
  skyMat.setVector4('cloud', cloud);
  const dome = CreateSphere('sky', { diameter: 2, segments: 12 }, scene);
  dome.material = skyMat;
  dome.isPickable = false;
  dome.alwaysSelectAsActiveMesh = true;

  const hull = material('hull', HULL, ['position', 'normal', 'color', 'surf', 'spin'], ['floorCol', 'inside']);
  const cabin = material('cabin', HULL, ['position', 'normal', 'color', 'surf', 'spin'], ['floorCol', 'inside']);
  const city = material('city', CITY, ['position', 'normal', 'uv', 'color']);
  hull.setFloat('inside', 0);
  cabin.setFloat('inside', 1);

  let bounce: RGB = [0.2, 0.15, 0.1];
  function ground(kind: Land | 'city', seaLevel = -1e6): ShaderMaterial {
    const m = material(
      `ground-${kind}`,
      GROUND,
      ['position', 'normal', 'uv'],
      ['soilA', 'soilB', 'rock', 'grass', 'land', 'shade', 'seaLevel'],
    );
    const g = GROUNDS[kind];
    m.setVector3('soilA', new Vector3(...linear(g.soilA)));
    m.setVector3('soilB', new Vector3(...linear(g.soilB)));
    m.setVector3('rock', new Vector3(...linear(g.rock)));
    m.setVector3('grass', new Vector3(...linear(g.grass)));
    m.setVector4('land', new Vector4(...g.land));
    m.setVector4('shade', new Vector4(1, 1, kind === 'desert' || kind === 'mountain' ? 0.25 : 1, 0));
    m.setFloat('seaLevel', seaLevel);
    return m;
  }
  /** What the ground throws back up at things above it. */
  function setBounce(kind: Land | 'city'): void {
    const [r, g, b] = linear(GROUNDS[kind].soilA);
    bounce = [r, g, b];
  }

  // ---------- light ----------
  let thermal = false;
  function setLight(time: Time, weather: Weather, hazeScale = 1): void {
    const l = LIGHTS[time],
      a = AIR[weather],
      dim = { day: 1, dusk: 0.32, night: 0.03 }[time];
    const c = Math.cos(l.high);
    env.sunDir.set(Math.sin(l.bearing) * c, Math.sin(l.high), Math.cos(l.bearing) * c);
    env.sunCol.set(...l.sun);
    const mix = (v: RGB, k: number): RGB =>
      a.tint ? ([0, 1, 2].map((i) => v[i] + (a.tint![i] * dim - v[i]) * k) as unknown as RGB) : v;
    env.zenith.set(...mix(l.zenith, 0.75));
    env.horizon.set(...mix(l.horizon, 0.92));
    env.duskSide.set(...mix(l.duskSide, 0.8));
    env.air.set(a.haze * hazeScale, weather === 'clear' ? 0.00035 : 0.0012, a.cloud, l.exposure);
    env.mood.y = l.night;
    env.mood.w = a.wet;
  }
  setLight('dusk', 'clear');

  // ---------- smoke, fire, sparks and tracers ----------
  const spriteMat = material('sprites', SPRITE, ['position', 'uv', 'color', 'extra', 'axis'], [], true);
  spriteMat.alphaMode = Constants.ALPHA_PREMULTIPLIED;
  spriteMat.disableDepthWrite = true;
  const buf = {
    position: new Float32Array(room * 12),
    uv: new Float32Array(room * 8),
    color: new Float32Array(room * 16),
    extra: new Float32Array(room * 16),
    axis: new Float32Array(room * 12),
  };
  const idx = new Uint32Array(room * 6);
  for (let i = 0; i < room; i++) {
    buf.uv.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    idx.set(
      [0, 1, 2, 0, 2, 3].map((k) => k + i * 4),
      i * 6,
    );
  }
  const cloth = new Mesh('sprites', scene);
  const vb = (name: 'position' | 'color' | 'extra' | 'axis', size: number) => {
    const b = new VertexBuffer(engine, buf[name], name, true, false, size);
    cloth.setVerticesBuffer(b);
    return b;
  };
  const vPos = vb('position', 3),
    vCol = vb('color', 4),
    vExt = vb('extra', 4),
    vAxis = vb('axis', 3);
  cloth.setVerticesBuffer(new VertexBuffer(engine, buf.uv, 'uv', false, false, 2));
  cloth.setIndices(idx);
  cloth.material = spriteMat;
  cloth.isPickable = false;
  cloth.useVertexColors = false;
  cloth.alwaysSelectAsActiveMesh = true;

  function drawSprites(list: Sprite[]): void {
    const cx = origin.x + eye.x,
      cy = origin.y + eye.y,
      cz = origin.z + eye.z;
    const far = (s: Sprite) => (s.x - cx) ** 2 + (s.y - cy) ** 2 + (s.z - cz) ** 2;
    const sorted = list.map((s) => ({ s, d: far(s) })).sort((a, b) => b.d - a.d);
    const some = sorted.length > room ? sorted.slice(sorted.length - room) : sorted;
    for (let i = 0; i < some.length; i++) {
      const s = some[i].s;
      for (let k = 0; k < 4; k++) {
        const a = (i * 4 + k) * 3,
          b = (i * 4 + k) * 4;
        buf.position[a] = s.x - origin.x;
        buf.position[a + 1] = s.y - origin.y;
        buf.position[a + 2] = s.z - origin.z;
        buf.color[b] = s.r;
        buf.color[b + 1] = s.g;
        buf.color[b + 2] = s.b;
        buf.color[b + 3] = s.a;
        buf.extra[b] = s.size;
        buf.extra[b + 1] = s.turn;
        buf.extra[b + 2] = s.kind;
        buf.extra[b + 3] = s.rnd;
        buf.axis[a] = s.ax ?? 0;
        buf.axis[a + 1] = s.ay ?? 0;
        buf.axis[a + 2] = s.az ?? 1;
      }
    }
    cloth.setEnabled(some.length > 0);
    if (!some.length) return;
    vPos.update(buf.position);
    vCol.update(buf.color);
    vExt.update(buf.extra);
    vAxis.update(buf.axis);
    cloth.subMeshes[0].verticesCount = some.length * 4;
    cloth.subMeshes[0].indexCount = some.length * 6;
  }

  return {
    hull,
    cabin,
    city,
    ground,
    setBounce,
    env,
    /** world place of the scene's zero point: a jet flies too far for the graphics card's numbers otherwise */
    origin,
    cloud,
    setLight,
    setThermal(on: boolean): void {
      thermal = on;
    },
    /** Call before rendering, with the camera's place in the scene and everything that burns or smokes. */
    update(at: Vector3, time: number, sprites: Sprite[]): void {
      eye.copyFrom(at);
      env.mood.x = thermal ? 1 : 0;
      env.mood.z = time;
      where.set(origin.x + at.x, origin.z + at.z);
      drawSprites(sprites);
      const up = env.sunCol;
      const floorCol = new Vector3(
        bounce[0] * (up.x * 0.45 + env.horizon.x * 0.4),
        bounce[1] * (up.y * 0.45 + env.horizon.y * 0.4),
        bounce[2] * (up.z * 0.45 + env.horizon.z * 0.4),
      );
      for (const m of materials) {
        m.setVector3('sunDir', env.sunDir);
        m.setVector3('sunCol', env.sunCol);
        m.setVector3('zenith', env.zenith);
        m.setVector3('horizon', env.horizon);
        m.setVector3('duskSide', env.duskSide);
        m.setVector4('air', env.air);
        m.setVector4('mood', env.mood);
        m.setVector3('eye', eye);
        m.setVector3('origin', origin);
      }
      skyMat.setVector2('where', where);
      skyMat.setVector4('cloud', cloud);
      hull.setVector3('floorCol', floorCol);
      cabin.setVector3('floorCol', floorCol);
    },
  };
}
export type World = ReturnType<typeof createWorld>;
