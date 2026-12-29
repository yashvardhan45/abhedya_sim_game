// The world as seen from the cockpit (Babylon.js): land, sea, clouds, the city, aircraft, missiles and their smoke.
// It only draws the state from sim.ts. The aircraft stays at the scene's zero point and the world moves past it.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { cityMesh, type Block } from '../world3d/city';
import { createFx } from '../world3d/fx';
import { cruiseShape, droneShape, jetShape, missileShape } from '../world3d/models';
import { meshOf } from '../world3d/mesh';
import { noise, surface, type Land } from '../world3d/terrain';
import { LITE } from '../world3d/detail';
import { gateFor } from '../world3d/gate';
import { createWorld, type Sprite } from '../world3d/world';
import { cockpitShape, stickShape } from './cockpit';
import { createGround, type Ground } from './ground';
import { BURNER, add, cross, nose, right, scale, unit, type BogeyType, type Input, type State, type Vec } from './sim';

export type Quality = 'low' | 'medium' | 'high';
/** The pilot's head: where it looks from straight ahead. */
export interface Head {
  yaw: number;
  pitch: number;
}
/** The eye rests a little below the horizon line, so the instruments are in view. */
export const REST = -0.14;
const BIG = 10; // see cockpit.ts
const FOV = 1.1;
export const COARSE = LITE ? 2.4 : 1.7; // screen units per dot, at the lowest quality
export const SCREEN = 256; // pixels of each instrument screen

const v3 = (a: Vec) => new Vector3(a.x, a.y, a.z);

export function createView(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false });
  const scene = new Scene(engine);
  const gate = gateFor(engine);
  const world = createWorld(scene, 900);
  const fx = createFx(600);
  world.cloud.set(6500, 1 / 9000, 0.002, 0.001); // thin high cloud; the cumulus below is made of puffs

  const camera = new FreeCamera('pilot', Vector3.Zero(), scene);
  camera.updateUpVectorFromRotation = true;
  camera.rotationQuaternion = Quaternion.Identity();
  camera.minZ = 2;
  camera.maxZ = 90000;
  /** On a tall screen the sides matter more, so the view opens up. */
  const lens = () => {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    camera.fov = Math.min(1.75, Math.max(FOV, 2 * Math.atan(Math.tan(0.42) / Math.max(0.1, aspect))));
  };
  lens();

  // ---------- the aircraft around the pilot ----------
  const frame = new TransformNode('frame', scene);
  frame.rotationQuaternion = Quaternion.Identity();
  const inside = (m: Mesh, parent: TransformNode = frame) => {
    m.parent = parent;
    m.renderingGroupId = 1;
    m.alwaysSelectAsActiveMesh = true;
    return m;
  };
  inside(meshOf(cockpitShape(), 'cockpit', scene, world.cabin)).scaling.setAll(BIG);
  const wings = inside(meshOf(jetShape(false, false), 'wings', scene, world.hull));
  wings.scaling.setAll(BIG);
  wings.position.set(0, -1.25 * BIG, -5.2 * BIG);
  const stick = new TransformNode('stick', scene);
  stick.parent = frame;
  stick.position.set(0.37 * BIG, -0.6 * BIG, 0.5 * BIG);
  inside(meshOf(stickShape(), 'stick', scene, world.cabin), stick).scaling.setAll(BIG);

  // three screens on one canvas
  const glass = new DynamicTexture('screens', { width: SCREEN * 3, height: SCREEN }, scene, true);
  glass.update(); // an empty one never counts as ready, and the cockpit would wait for it
  const lit = new StandardMaterial('screens', scene);
  lit.disableLighting = true;
  lit.emissiveTexture = glass;
  lit.diffuseColor = lit.specularColor = Color3.Black();
  lit.backFaceCulling = false;
  const screens = new Mesh('screens', scene);
  {
    const p: number[] = [],
      uv: number[] = [],
      idx: number[] = [];
    [-0.255, 0, 0.255].forEach((x, i) => {
      const w = 0.098,
        at = i * 4;
      p.push(x - w, 0.03 - w, 0, x + w, 0.03 - w, 0, x + w, 0.03 + w, 0, x - w, 0.03 + w, 0);
      uv.push(i / 3, 0, (i + 1) / 3, 0, (i + 1) / 3, 1, i / 3, 1);
      idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
    });
    screens.setVerticesData(VertexBuffer.PositionKind, p);
    screens.setVerticesData(VertexBuffer.UVKind, uv);
    screens.setIndices(idx);
    screens.material = lit;
    inside(screens).scaling.setAll(BIG);
    // the panel leans; the screens sit just in front of it
    const lean = Matrix.RotationX(-0.16),
      at = Vector3.TransformCoordinates(new Vector3(0, 0, -0.0435), lean).add(new Vector3(0, -0.465, 0.665));
    screens.rotation.x = -0.16;
    screens.position = at.scale(BIG);
  }

  // ---------- models ----------
  const masters = {
    jet: meshOf(jetShape(true), 'jet', scene, world.hull),
    cruise: meshOf(cruiseShape(), 'cruise', scene, world.hull),
    decoy: meshOf(cruiseShape(true), 'decoy', scene, world.hull),
    drone: meshOf(droneShape('loiterer'), 'drone', scene, world.hull),
    missile: meshOf(missileShape(), 'missile', scene, world.hull),
  };
  for (const m of Object.values(masters)) m.setEnabled(false);
  const copy = (kind: keyof typeof masters) => {
    const m = masters[kind].clone(kind);
    m.setEnabled(true);
    m.rotationQuaternion = Quaternion.Identity();
    return m;
  };
  const bogeys = new Map<number, Mesh>();
  const missiles = new Map<number, Mesh>();
  /** Puts a model somewhere in the world, pointing along `dir` with a lean. */
  function pose(m: Mesh, pos: Vec, dir: Vec, bank: number, size: number): void {
    const o = world.origin;
    m.position.set(pos.x - o.x, pos.y - o.y, pos.z - o.z);
    m.scaling.setAll(size);
    Quaternion.RotationYawPitchRollToRef(Math.atan2(dir.x, dir.z), -Math.asin(dir.y), -bank, m.rotationQuaternion!);
  }

  // ---------- the place ----------
  let land: Land | null = null;
  let ground: Ground | null = null;
  let town: Mesh | null = null;
  let quality: Quality = 'high';
  const grounds = new Map<Land, ReturnType<typeof world.ground>>();
  function setPlace(l: Land, at: Vec): void {
    if (l !== land) {
      ground?.dispose();
      town?.dispose();
      land = l;
      let m = grounds.get(l);
      if (!m) grounds.set(l, (m = world.ground(l, l === 'coast' ? 0 : -1e6)));
      ground = createGround(scene, m, l, quality === 'low' && !LITE ? 2000 : 1000);
      world.setBounce(l);
      // the city being defended: streets of blocks round the zero point, tallest in the middle
      const blocks: Block[] = [];
      for (let i = -16; i <= 16; i++)
        for (let j = -16; j <= 16; j++) {
          const x = i * 105 + noise(i * 3.1, j * 1.7) * 40,
            z = j * 105 + noise(i * 1.3, j * 2.9) * 40,
            r = Math.hypot(x, z),
            y = surface(l, x, z);
          if (r > 1650 || y <= 0.5 || noise(i * 5.3 + 9, j * 4.7) < 0.24) continue;
          const tall = Math.max(0, 1 - r / 1300) * noise(i * 2.3, j * 3.9 + 5);
          blocks.push({
            x,
            z,
            w: 38 + noise(i, j * 7) * 34,
            d: 38 + noise(i * 7, j) * 34,
            y0: y - 30,
            y1: y + 14 + tall * 190,
          });
        }
      town = cityMesh(blocks, scene, world.city);
    }
    ground!.update(at, world.origin, true);
  }

  // ---------- clouds ----------
  const CELL = 4200;
  function clouds(at: Vec): Sprite[] {
    const out: Sprite[] = [],
      reach = quality === 'low' ? 2 : 3,
      puffs = quality === 'high' ? 7 : 4;
    const ix = Math.floor(at.x / CELL),
      iz = Math.floor(at.z / CELL);
    for (let i = ix - reach; i <= ix + reach; i++)
      for (let j = iz - reach; j <= iz + reach; j++) {
        const h = (k: number) => noise(i * 7.31 + k * 13.7 + 0.5, j * 5.17 + k * 3.3 + 0.5);
        if (h(0) > 0.55) continue;
        const cx = (i + h(1)) * CELL,
          cz = (j + h(2)) * CELL,
          cy = 2900 + h(3) * 1500 + (land === 'mountain' ? 1300 : 0),
          big = 340 + h(4) * 480;
        for (let k = 0; k < puffs; k++) {
          const a = k * 2.4 + h(5) * 6,
            r = big * (k ? 0.75 : 0) * (0.6 + 0.5 * h(k + 6)),
            x = cx + Math.cos(a) * r,
            z = cz + Math.sin(a) * r * 0.7,
            y = cy + (k ? -big * 0.12 : big * 0.12) + h(k + 9) * big * 0.18,
            size = big * (k ? 0.62 : 0.85),
            d = Math.hypot(x - at.x, y - at.y, z - at.z);
          // thin when right in front of the eye, and gone at the edge of what is drawn
          const near = Math.min(1, Math.max(0, d / size - 0.12) * 0.9),
            far = Math.min(1, Math.max(0, (reach + 0.4) * CELL - d) / CELL);
          if (near * far > 0.02)
            out.push({
              x,
              y,
              z,
              size,
              turn: 0,
              kind: 0,
              r: 0.98,
              g: 0.98,
              b: 1,
              a: 0.85 * near * far,
              rnd: (k * 0.37 + h(3)) % 1,
            });
        }
      }
    return out;
  }

  const turned = Matrix.Identity();
  let time = 0,
    puff = 0,
    shake = 0,
    buffet = 0;
  let sprites: Sprite[] = [];
  const basis = (r: Vec, u: Vec, f: Vec, q: Quaternion) =>
    Quaternion.RotationQuaternionFromAxisToRef(v3(r), v3(u), v3(f), q);
  const look = Quaternion.Identity();

  function sync(s: State, input: Input, head: Head, dt: number): void {
    time += dt;
    world.origin.set(s.pos.x, s.pos.y, s.pos.z);
    ground?.update(s.pos, world.origin);
    if (town) town.position.set(-s.pos.x, -s.pos.y, -s.pos.z);

    // the airframe follows the nose; the head turns inside it, and shakes with hard turns, burner and hits
    const n = nose(s),
      r = right(s),
      u = unit(cross(n, r));
    basis(r, u, n, frame.rotationQuaternion!);
    shake *= Math.exp(-dt * 3.5);
    const rough = Math.max(0, Math.abs(s.g) - 5) * 0.0007 + (s.throttle > BURNER ? 0.0005 : 0);
    buffet += (rough - buffet) * Math.min(1, dt * 3);
    const k = dt > 0 ? buffet + shake * 0.02 : 0;
    Quaternion.RotationYawPitchRollToRef(
      head.yaw + (Math.random() - 0.5) * k,
      -(REST + head.pitch) + (Math.random() - 0.5) * k,
      0,
      look,
    );
    frame.rotationQuaternion!.multiplyToRef(look, camera.rotationQuaternion!);
    stick.rotation.set(-input.pitch * 0.22, 0, -input.roll * 0.26);

    puff += dt;
    const smoke = puff > 0.045;
    if (smoke) puff = 0;

    for (const b of s.bogeys) {
      let m = bogeys.get(b.id);
      if (!m) bogeys.set(b.id, (m = copy(b.type)));
      const d = Math.hypot(b.pos.x - s.pos.x, b.pos.y - s.pos.y, b.pos.z - s.pos.z);
      // a little larger than life when far away: a screen is much coarser than a pilot's eye
      const size = (b.type === 'jet' ? 1.15 : b.type === 'drone' ? 2.1 : 1.8) * (1 + d / 3500);
      pose(m, b.pos, b.dir, b.bank, size);
      const tail = add(b.pos, b.dir, (b.type === 'jet' ? -8.2 : -3) * size);
      if (b.type !== 'drone')
        fx.glow(tail, (b.type === 'jet' && b.mind !== 'in' ? 2.6 : 1.1) * size, [1, 0.55, 0.22], 0.9);
      if (smoke && d < 9000 && b.type !== 'drone') fx.trail(tail, 1.3 * size, 2.2, false, 0.16);
    }
    for (const [id, m] of bogeys)
      if (!s.bogeys.some((b) => b.id === id)) {
        m.dispose(true);
        bogeys.delete(id);
      }

    for (const x of s.missiles) {
      let m = missiles.get(x.id);
      if (!m) missiles.set(x.id, (m = copy('missile')));
      const d = Math.hypot(x.pos.x - s.pos.x, x.pos.y - s.pos.y, x.pos.z - s.pos.z);
      pose(m, x.pos, x.dir, 0, 1.4 + d / 2500);
      const tail = add(x.pos, x.dir, -3);
      if (x.age < 5) fx.glow(tail, 3 + d / 900, [1, 0.75, 0.42]);
      // a line of smoke, closed up between two frames
      if (dt > 0)
        for (let i = 0; i < 3; i++)
          fx.trail(
            add(tail, x.dir, (-i / 3) * x.speed * dt),
            1.5 + d / 5000,
            x.age < 5 ? 5 : 2,
            false,
            x.age < 5 ? 0.62 : 0.2,
          );
    }
    for (const [id, m] of missiles)
      if (!s.missiles.some((x) => x.id === id)) {
        m.dispose(true);
        missiles.delete(id);
      }

    for (const b of s.shells) {
      const rel = unit(add(b.vel, scale(s.dir, s.speed), -1));
      if (b.age > 0.02) fx.streak(b.pos, rel, 9 + b.age * 14, 0.22 + b.age * 0.9, [1, 0.72, 0.3], 1 - b.age / 2.4);
    }
    // vapour over the wings in a hard pull
    if (smoke && s.g > 5.5)
      for (const side of [-1, 1]) {
        const p = add(add(add(s.pos, r, side * 4.6), u, -1.1), n, -7);
        fx.trail(p, 0.9, 0.5, false, Math.min(0.4, (s.g - 5.5) * 0.14));
      }
    sprites = clouds(s.pos).concat(fx.step(dt));
  }

  return {
    engine,
    scene,
    screens: glass,
    /** Prepares a sortie: the land it is over, the hour and the start. May take a moment. */
    setPlace(l: Land, light: 'day' | 'dusk' | 'night', at: Vec, rain = false): void {
      world.origin.set(at.x, at.y, at.z);
      world.setLight(light, rain ? 'rain' : 'clear', rain ? 0.12 : l === 'desert' ? 1.25 : 1);
      setPlace(l, at);
    },
    /** `scale` is screen units per dot of the picture. */
    setQuality(q: Quality, scale?: number): void {
      quality = q;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      engine.setHardwareScalingLevel(scale ?? { low: COARSE, medium: 1.1, high: 1 / dpr }[q]);
    },
    sync,
    /** False while the chip still works on the pictures before: drawing more would only make everything late. */
    ready: () => gate.open(),
    render(): void {
      world.update(camera.position, time, sprites);
      scene.render();
      gate.sent();
    },
    /** Something blew up. */
    burst(p: Vec, type: BogeyType | 'missile', vel: Vec = { x: 0, y: 0, z: 0 }): void {
      const size = type === 'jet' ? 26 : type === 'missile' ? 8 : 15;
      fx.burst(p, size, vel);
      if (type !== 'missile') fx.wreck(p, vel, size * 0.8);
    },
    spark: (p: Vec) => fx.spark(p, 4),
    flare(p: Vec, vel: Vec): void {
      for (const k of [-1, 1]) fx.flare(p, { x: vel.x + k * 14 * Math.random(), y: vel.y - 16, z: vel.z + k * 9 });
    },
    shake(k: number): void {
      shake = Math.max(shake, k);
    },
    resize(): void {
      engine.resize();
      lens();
    },
    fov: () => camera.fov,
    /** A direction as the eye sees it now: x to the right, y up, z into the screen. */
    local(dir: Vec): Vec {
      camera.rotationQuaternion!.toRotationMatrix(turned);
      const e = turned.m;
      return {
        x: dir.x * e[0] + dir.y * e[1] + dir.z * e[2],
        y: dir.x * e[4] + dir.y * e[5] + dir.z * e[6],
        z: dir.x * e[8] + dir.y * e[9] + dir.z * e[10],
      };
    },
    reset(): void {
      for (const list of [bogeys, missiles]) {
        for (const m of list.values()) m.dispose(true);
        list.clear();
      }
      fx.clear();
      shake = buffet = 0;
    },
  };
}
export type View = ReturnType<typeof createView>;
