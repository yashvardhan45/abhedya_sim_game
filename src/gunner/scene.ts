// The 3D view of the gun (Babylon.js): the post and the land around it, light and weather, the weapons in hand,
// drones, tracers and blasts. It only draws the state from sim.ts; no rules live here.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { cityMesh, type Block } from '../world3d/city';
import { createFx } from '../world3d/fx';
import { cannonShapes, chaserShape, dishShape, droneShape, postShape, toolShape } from '../world3d/models';
import { meshOf } from '../world3d/mesh';
import { Shape, linear } from '../world3d/shape';
import { postHeight } from '../world3d/terrain';
import { LITE } from '../world3d/detail';
import { gateFor } from '../world3d/gate';
import { createWorld } from '../world3d/world';
import {
  GUN,
  SITES,
  SPECS,
  TOOLS,
  type DroneType,
  type Setup,
  type Site,
  type State,
  type Tool,
  type Vec,
} from './sim';
import { fovFor } from './aim';

export type Quality = 'low' | 'medium' | 'high';

/** The ground round the post: rings of points, close together near by and far apart towards the horizon. */
function groundMesh(site: Site, scene: Scene): Mesh {
  const around = 168,
    rings = 104,
    passes = SITES[site].passes ?? [];
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const h = (x: number, z: number) => postHeight(site, x, z, passes);
  for (let i = 0; i <= rings; i++) {
    const r = i ? 2.4 * Math.pow(1.0795, i) - 1.5 : 0,
      e = Math.max(0.4, r * 0.02);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2,
        x = Math.sin(a) * r,
        z = Math.cos(a) * r,
        y = h(x, z);
      const nx = (h(x - e, z) - h(x + e, z)) / (2 * e),
        nz = (h(x, z - e) - h(x, z + e)) / (2 * e),
        l = Math.hypot(nx, 1, nz);
      p.push(x, y, z);
      n.push(nx / l, 1 / l, nz / l);
      uv.push(y, 0);
      if (i && j < around) {
        const b = i * (around + 1) + j,
          c = b - around - 1;
        idx.push(c, b, b + 1, c, b + 1, c + 1);
      }
    }
  }
  const m = new Mesh('ground', scene);
  m.setVerticesData(VertexBuffer.PositionKind, p);
  m.setVerticesData(VertexBuffer.NormalKind, n);
  m.setVerticesData(VertexBuffer.UVKind, uv);
  m.setIndices(idx);
  m.isPickable = false;
  return m;
}

/** Streets of houses below the roof the gun stands on. What rises above it stands farther out than any drone. */
function streets(): Block[] {
  const out: Block[] = [{ x: 0, z: 0, w: 56, d: 56, y0: -80, y1: 0, bare: true }];
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = -17; i <= 17; i++)
    for (let j = -17; j <= 17; j++) {
      const x = i * 62 + rnd() * 10,
        z = j * 62 + rnd() * 10,
        r = Math.hypot(x, z);
      if (r < 60 || r > 1050 || (Math.abs(i) % 5 === 3 && r < 900) || rnd() < 0.07) continue;
      const far = r > 470,
        high = far && rnd() < 0.42;
      const h = high ? 70 + rnd() * 130 : 16 + rnd() * (far ? 58 : 54);
      out.push({ x, z, w: 26 + rnd() * 20, d: 26 + rnd() * 20, y0: -80, y1: h - 80, turn: rnd() * 0.12 });
    }
  return out;
}

export const COARSE = LITE ? 2.4 : 1.6; // screen units per dot, at the lowest quality

export function createView(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false });
  const scene = new Scene(engine);
  const gate = gateFor(engine);
  const world = createWorld(scene, 620);
  const fx = createFx();

  const camera = new FreeCamera('gunner', new Vector3(GUN.muzzle.x, GUN.muzzle.y, GUN.muzzle.z), scene);
  let zoomed = false;
  const lens = () => (camera.fov = fovFor(canvas.clientWidth / Math.max(1, canvas.clientHeight), zoomed));
  lens();
  camera.minZ = 0.25;
  camera.maxZ = 9000;

  // ---------- the place: built the first time it is needed ----------
  const lands: Record<Site, 'desert' | 'mountain' | 'city'> = {
    outpost: 'desert',
    mountain: 'mountain',
    rooftop: 'city',
  };
  const places: Partial<Record<Site, Mesh[]>> = {};
  function buildPlace(site: Site): Mesh[] {
    const floor = groundMesh(site, scene);
    floor.material = world.ground(lands[site]);
    const list = [floor, meshOf(postShape(site), 'post', scene, world.hull)];
    if (site === 'rooftop') list.push(cityMesh(streets(), scene, world.city));
    else {
      // boulders and dry bushes, thrown the same way every time
      const s = new Shape();
      let seed = 3;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 90; i++) {
        const a = rnd() * 6.283,
          r = 11 + rnd() * rnd() * (site === 'mountain' ? 90 : 240),
          k = 0.25 + rnd() * rnd() * 1.7,
          x = Math.sin(a) * r,
          z = Math.cos(a) * r,
          y = postHeight(site, x, z, SITES[site].passes ?? []);
        if (x > -17 && x < 15 && z < -4 && z > -15) continue; // where the cabin and the mast are
        s.paint(site === 'mountain' ? ['#77726a', '#68635c'][i % 2] : ['#8d6f52', '#7b6048'][i % 2], {
          rough: 0.95,
          grime: 3 / k,
        });
        s.at(
          x,
          y,
          z,
          () =>
            s.loft(
              [
                { z: -k, w: k * 0.3, h: k * 0.2 },
                { z: -k * 0.5, w: k * 0.8, h: k * 0.55, pow: 3 },
                { z: k * 0.4, w: k * 0.75, h: k * 0.65, y: k * 0.1, pow: 2.6 },
                { z: k, w: k * 0.25, h: k * 0.25 },
              ],
              9,
            ),
          0,
          a * 3,
        );
      }
      list.push(meshOf(s, 'rocks', scene, world.hull));
    }
    for (const m of list) m.freezeWorldMatrix();
    return list;
  }
  function showPlace(site: Site): void {
    for (const list of Object.values(places)) for (const m of list) m.setEnabled(false);
    for (const m of (places[site] ??= buildPlace(site))) m.setEnabled(true);
    world.setBounce(lands[site]);
  }
  const dish = meshOf(dishShape(), 'dish', scene, world.hull);
  dish.position.set(12, 9.3, -10);

  // ---------- the weapons in hand ----------
  const yawNode = new TransformNode('yaw', scene);
  yawNode.position.set(GUN.muzzle.x, GUN.muzzle.y, GUN.muzzle.z);
  const pitchNode = new TransformNode('pitch', scene);
  pitchNode.parent = yawNode;
  const cannon = new TransformNode('cannon', scene);
  cannon.parent = pitchNode;
  const { mount, barrel } = cannonShapes();
  meshOf(mount, 'mount', scene, world.hull).parent = cannon;
  const left = meshOf(barrel, 'barrel', scene, world.hull);
  const barrels = [left, left.clone('barrel2')];
  barrels.forEach((b, i) => {
    b.position.set(i ? 0.55 : -0.55, -0.45, 0);
    b.parent = cannon;
  });
  const kick = [0, 0];
  let side = 0;
  let flashLeft = 0;

  const kit = Object.fromEntries(
    TOOLS.map((t) => {
      const m = meshOf(toolShape(t), t, scene, world.hull);
      m.parent = pitchNode;
      m.position.set(0.3, -0.3, 0.72);
      return [t, m];
    }),
  ) as Record<Tool, Mesh>;

  // ---------- drones: one model of each kind, and copies of it ----------
  const models: Partial<Record<DroneType, Mesh>> = {};
  function buildDrone(type: DroneType): Mesh {
    const master = (models[type] ??= meshOf(droneShape(type), type, scene, world.hull));
    master.setEnabled(false);
    const m = master.clone(type);
    m.setEnabled(true);
    m.rotation.set(0, 0, 0);
    return m;
  }
  const drones = new Map<number, { mesh: Mesh; yaw: number }>();
  const chaser = meshOf(chaserShape(), 'chaser', scene, world.hull);
  chaser.setEnabled(false);
  const chasers: Mesh[] = [];
  const nets: Mesh[] = [];
  const netShape = () => {
    const s = new Shape();
    s.paint('#e8eef2', { rough: 0.6, glow: 0.15, heat: 0.4 });
    const at = (i: number, j: number) => {
      const x = (i / 4 - 1) * 0.5,
        y = (j / 4 - 1) * 0.5;
      return [x, y, -(x * x + y * y) * 0.8] as const;
    };
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j < 8; j++) {
        s.bar(at(i, j), at(i, j + 1), 0.006, 4);
        s.bar(at(j, i), at(j + 1, i), 0.006, 4);
      }
    s.paint('#c9a227', { metal: 0.6, rough: 0.3 });
    for (const [i, j] of [
      [0, 0],
      [8, 0],
      [0, 8],
      [8, 8],
    ])
      s.ball(0.03, ...at(i, j), 8);
    return s;
  };
  let netMaster: Mesh | null = null;

  const face = (m: Mesh, v: Vec, bank = 0) => {
    m.rotation.set(-Math.atan2(v.y, Math.hypot(v.x, v.z)), Math.atan2(v.x, v.z), bank);
  };
  let tracer = linear('#fcee09');
  let time = 0;
  let puff = 0;
  const muzzle = new Vector3();

  function sync(s: State, dt: number): void {
    time += dt;
    const shake = Math.max(...kick) * 0.012;
    camera.rotation.set(-s.pitch + shake * (Math.random() - 0.5), s.yaw + shake * (Math.random() - 0.5), 0);
    yawNode.rotation.y = s.yaw;
    pitchNode.rotation.x = -s.pitch;
    dish.rotation.y += dt * 1.3;
    puff += dt;
    const smoke = puff > 0.05;
    if (smoke) puff = 0;

    const seen = new Set<number>();
    for (const d of s.drones) {
      if (d.delay > 0) continue;
      seen.add(d.id);
      let o = drones.get(d.id);
      if (!o) drones.set(d.id, (o = { mesh: buildDrone(d.type), yaw: Math.atan2(d.vel.x, d.vel.z) }));
      o.mesh.position.set(d.pos.x, d.pos.y, d.pos.z);
      // lean into turns, and quadcopters nose down to go forward
      const yaw = Math.atan2(d.vel.x, d.vel.z),
        turn = Math.atan2(Math.sin(yaw - o.yaw), Math.cos(yaw - o.yaw));
      if (dt > 0) o.yaw = yaw;
      const quad = d.type === 'fpv' || d.type === 'jamproof';
      const bank = dt > 0 ? Math.max(-0.9, Math.min(0.9, (-turn / dt) * 0.55)) : -o.mesh.rotation.z;
      const was = o.mesh.rotation.z;
      face(o.mesh, d.vel, was + (bank - was) * Math.min(1, dt * 6));
      if (quad) o.mesh.rotation.x = Math.max(o.mesh.rotation.x, -0.2) + 0.42;
      if (smoke && d.hp < SPECS[d.type].hp) fx.trail(d.pos, 0.5, 1.5, true);
      if (thermal) fx.glow(d.pos, d.type === 'carrier' ? 7 : 2.6, [1, 1, 1], 0.35);
    }
    for (const [id, o] of drones) {
      if (seen.has(id)) continue;
      o.mesh.dispose(true);
      drones.delete(id);
    }

    for (const sh of s.shells) {
      if (sh.travelled < 14) continue; // a tracer right at the muzzle would hide the sight
      const l = Math.hypot(sh.vel.x, sh.vel.y, sh.vel.z),
        dir = { x: sh.vel.x / l, y: sh.vel.y / l, z: sh.vel.z / l };
      fx.streak(sh.pos, dir, 4.5, 0.1 + sh.travelled * 0.0005, tracer);
      fx.glow(sh.pos, 0.5 + sh.travelled * 0.0016, tracer, 0.55);
    }

    while (nets.length < s.nets.length) {
      netMaster ??= meshOf(netShape(), 'net', scene, world.hull);
      netMaster.setEnabled(false);
      nets.push(netMaster.clone('net'));
    }
    nets.forEach((m, i) => {
      const net = s.nets[i];
      m.setEnabled(!!net);
      if (!net) return;
      const r = 1 + Math.min(1, net.travelled / 40) * s.kit.net.touch * 2; // opens as it flies
      m.position.set(net.pos.x, net.pos.y, net.pos.z);
      face(m, net.vel, time * 2);
      m.scaling.set(r, r, r);
    });
    while (chasers.length < s.chasers.length) chasers.push(chaser.clone('chaser'));
    chasers.forEach((m, i) => {
      const c = s.chasers[i];
      m.setEnabled(!!c);
      if (!c) return;
      m.position.set(c.pos.x, c.pos.y, c.pos.z);
      face(m, c.vel);
      if (smoke) fx.trail(c.pos, 0.25, 0.7);
    });

    const aa = s.setup.role === 'aa';
    cannon.setEnabled(aa);
    for (const t of TOOLS) kit[t].setEnabled(!aa && s.tool === t);
    for (const i of [0, 1]) {
      kick[i] *= Math.exp(-dt * 16);
      barrels[i].position.z = -0.14 * kick[i];
    }
    const at = (x: number, y: number, z: number) => {
      pitchNode.computeWorldMatrix(true);
      Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, pitchNode.getWorldMatrix(), muzzle);
      return { x: muzzle.x, y: muzzle.y, z: muzzle.z };
    };
    if ((flashLeft -= dt) > 0) {
      const p = at(side ? 0.55 : -0.55, -0.45, 3.05);
      fx.glow(p, 0.55 + Math.random() * 0.3, [1, 0.72, 0.34]);
      fx.glow(p, 0.2, [1, 0.95, 0.8]);
    }
    // a hot gun smokes
    if (aa && smoke && s.heat > 0.55)
      fx.trail(at(Math.random() < 0.5 ? 0.55 : -0.55, -0.4, 2.8), 0.07, 0.8, false, 0.3 * s.heat);
    if (s.jamming) {
      // the beam is felt rather than seen: rings that run out along it
      const cone = Math.tan(s.kit.jammer.cone);
      for (let i = 0; i < 7; i++) {
        const z = ((time * 2.4 + i / 7) % 1) * 60 + 2;
        fx.glow(
          at(0.3 * (1 - z / 60), -0.26 * (1 - z / 60), z),
          cone * z * 1.25,
          [0.1, 0.75, 0.9],
          0.11 * (1 - z / 64),
        );
      }
    }
    sprites = fx.step(dt);
  }
  let sprites: ReturnType<typeof fx.step> = [];

  let conditions: Pick<Setup, 'time' | 'weather'> = { time: 'dusk', weather: 'clear' };
  let thermal = false;
  const light = () => {
    world.setLight(conditions.time, conditions.weather, thermal ? 0.45 : 1);
    world.setThermal(thermal);
  };
  light();

  return {
    engine,
    scene,
    setConditions(c: Pick<Setup, 'time' | 'weather' | 'site'>): void {
      showPlace(c.site);
      conditions = { time: c.time, weather: c.weather };
      light();
    },
    setTracer(hex: string): void {
      tracer = linear(hex);
    },
    setThermal(on: boolean): void {
      if (on === thermal) return;
      thermal = on;
      light();
    },
    /** Low draws fewer pixels than the screen has; high uses every one (up to 2 per CSS pixel). */
    /** `scale` is screen units per dot of the picture. */
    setQuality(q: Quality, scale?: number): void {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      engine.setHardwareScalingLevel(scale ?? { low: COARSE, medium: 1, high: 1 / dpr }[q]);
    },
    /** False while the chip still works on the pictures before: drawing more would only make everything late. */
    ready: () => gate.open(),
    render(): void {
      world.update(camera.position, time, sprites);
      scene.render();
      gate.sent();
    },
    sync,
    /** Something was hit (small) or blew up. */
    blast(p: Vec, size: number): void {
      if (size < 4) return fx.spark(p, 1);
      fx.burst(p, size * 0.75);
      if (size > 6 && size !== 14) fx.wreck(p, { x: 0, y: 2, z: 0 }, size * 0.7);
    },
    /** Muzzle flash and kick on the barrel that just fired. */
    fired(): void {
      side = 1 - side;
      kick[side] = 1;
      flashLeft = 0.035;
    },
    zoom(on: boolean): void {
      zoomed = on;
      lens();
    },
    resize(): void {
      engine.resize();
      lens();
    },
    fov: () => camera.fov,
    /** Screen position (CSS pixels) of a world point, or null when it is behind the gunner. */
    project(p: Vec, width: number, height: number): { x: number; y: number } | null {
      const view = camera.getViewMatrix(true);
      const v = new Vector3(p.x, p.y, p.z);
      if (Vector3.TransformCoordinates(v, view).z <= 0.5) return null;
      const viewport = new Viewport(0, 0, width, height);
      const out = Vector3.Project(
        v,
        Matrix.IdentityReadOnly,
        view.multiply(camera.getProjectionMatrix(true)),
        viewport,
      );
      return { x: out.x, y: out.y };
    },
    reset(): void {
      for (const o of drones.values()) o.mesh.dispose(true);
      drones.clear();
      fx.clear();
    },
  };
}
export type View = ReturnType<typeof createView>;
