// The 3D view of a Gunner mode game (Babylon.js, low-poly): ground, radar outpost, light and weather,
// the weapons in hand, drones, tracers and blasts. It only draws the state from sim.ts; no rules live here.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Viewport } from '@babylonjs/core/Maths/math.viewport';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import {
  GUN,
  KIT,
  SITES,
  TOOLS,
  type DroneType,
  type Setup,
  type Site,
  type State,
  type TimeOfDay,
  type Tool,
  type Vec,
  type Weather,
} from './sim';

export const FOV = 1.05;
export const FOV_ZOOM = 0.45;

interface Look {
  sky: string;
  ground: string; // light bounced from below
  ambient: number;
  sun: number;
}
const LOOKS: Record<TimeOfDay, Look> = {
  day: { sky: '#7fa3bd', ground: '#6b5a48', ambient: 0.95, sun: 1.1 },
  dusk: { sky: '#171c33', ground: '#33291f', ambient: 0.75, sun: 0.7 },
  night: { sky: '#04060d', ground: '#0a0a10', ambient: 0.22, sun: 0.12 },
};
// how thick the air is, and the colour it takes by day
const AIR: Record<Weather, { density: number; tint: string }> = {
  clear: { density: 0.0012, tint: '' },
  rain: { density: 0.0032, tint: '#5d6b78' },
  fog: { density: 0.0068, tint: '#8f9aa3' },
  dust: { density: 0.005, tint: '#a5814f' },
};

export type Quality = 'low' | 'medium' | 'high';

interface Blast {
  mesh: Mesh;
  age: number;
  size: number;
}

export function createView(canvas: HTMLCanvasElement) {
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false });
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.09, 0.11, 0.2, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogColor = new Color3(0.09, 0.11, 0.2);
  scene.fogDensity = 0.0012;
  scene.skipPointerMovePicking = true;

  const camera = new FreeCamera('gunner', new Vector3(GUN.muzzle.x, GUN.muzzle.y, GUN.muzzle.z), scene);
  camera.fov = FOV;
  camera.minZ = 0.3;
  camera.maxZ = 2500;

  const sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
  sky.intensity = 0.75;
  sky.groundColor = new Color3(0.2, 0.16, 0.14);
  const sun = new DirectionalLight('sun', new Vector3(-0.4, -0.7, 0.5), scene);
  sun.intensity = 0.7;

  const mat = (name: string, hex: string, glow = 0) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = Color3.Black();
    m.emissiveColor = m.diffuseColor.scale(glow);
    return m;
  };
  const sand = mat('sand', '#5a4a3a');
  const rock = mat('rock', '#3f3a3c');
  const metal = mat('metal', '#46515f');
  const dark = mat('dark', '#1d232d');
  const cyan = mat('cyan', '#00f0ff', 0.9);
  const pink = mat('pink', '#ff2a6d', 0.9);
  const yellow = mat('yellow', '#fcee09', 0.9);
  const white = mat('white', '#c8d2dc', 0.25);
  const orange = mat('orange', '#ff9a2e', 0.9);
  // drones have their own materials, so the thermal sight can make just them glow
  const skins = [mat('d-metal', '#46515f'), mat('d-dark', '#1d232d'), mat('d-white', '#c8d2dc', 0.25)];
  const [dMetal, dDark, dWhite] = skins;
  const cold = skins.map((m) => m.emissiveColor.clone());

  // ---------- the place ----------
  const still = (m: Mesh, material: StandardMaterial, x: number, y: number, z: number) => {
    m.material = material;
    m.position.set(x, y, z);
    m.isPickable = false;
    m.freezeWorldMatrix();
    return m;
  };
  // Each place is built the first time it is needed, with everything of one colour merged into one mesh.
  // Tall things stand farther out than drones first appear, so nothing ever flies through them.
  const snow = mat('snow', '#aeb9c4');
  const concrete = mat('concrete', '#4a5160');
  const tower = mat('tower', '#2c3446');
  const windows = mat('windows', '#ffd58a', 1);
  type Put = (m: Mesh, material: StandardMaterial, x: number, y: number, z: number) => void;
  const ring = (r: number, a: number) => [Math.sin(a) * r, Math.cos(a) * r] as const;
  const builders: Record<Site, (put: Put) => void> = {
    outpost(put) {
      put(CreateGround('ground', { width: 2000, height: 2000 }, scene), sand, 0, 0, 0);
      // a ring of hills and rocks, placed the same way every time: they help judge bearing and height
      for (let i = 0; i < 36; i++) {
        const [x, z] = ring(520 + (i % 5) * 60, (i / 36) * Math.PI * 2 + (i % 3) * 0.05);
        const h = 25 + ((i * 37) % 60);
        put(
          CreateCylinder('hill', { diameterTop: 8, diameterBottom: h * 3.4, height: h, tessellation: 5 }, scene),
          rock,
          x,
          h / 2 - 2,
          z,
        );
      }
      for (let i = 0; i < 40; i++) {
        const [x, z] = ring(30 + ((i * 53) % 260), i * 2.4);
        const k = 1 + ((i * 7) % 4);
        put(CreateBox('rock', { width: k * 1.6, height: k, depth: k }, scene), rock, x, k / 2, z);
      }
    },
    mountain(put) {
      put(CreateGround('valley', { width: 2400, height: 2400 }, scene), sand, 0, -70, 0);
      put(
        CreateCylinder('peak', { diameterTop: 90, diameterBottom: 330, height: 70, tessellation: 9 }, scene),
        rock,
        0,
        -35,
        0,
      );
      for (let i = 0; i < 14; i++) {
        const [x, z] = ring(20 + ((i * 11) % 20), i * 2.4);
        const k = 0.8 + ((i * 7) % 3) * 0.6;
        put(CreateBox('rock', { width: k * 1.7, height: k, depth: k }, scene), rock, x, k / 2, z);
      }
      // ridges all round, open only at the passes the drones come through
      const passes = SITES.mountain.passes ?? [];
      for (let i = 0; i < 54; i++) {
        const a = (i / 54) * Math.PI * 2;
        const gap = Math.min(...passes.map((p) => Math.abs(Math.atan2(Math.sin(a - p), Math.cos(a - p)))));
        const inPass = gap < 0.3;
        const h = inPass ? 40 : 170 + ((i * 41) % 90);
        const [x, z] = ring((inPass ? 620 : 540) + (i % 4) * 35, a);
        put(
          CreateCylinder('ridge', { diameterTop: 0, diameterBottom: h * 1.25, height: h, tessellation: 5 }, scene),
          rock,
          x,
          h / 2 - 72,
          z,
        );
        if (h > 190) {
          const c = h * 0.28; // the snow sits on the top of the cone, a touch wider than the rock
          put(
            CreateCylinder('cap', { diameterTop: 0, diameterBottom: c * 1.3, height: c, tessellation: 5 }, scene),
            snow,
            x,
            h - 72 - c / 2 + 1,
            z,
          );
        }
      }
    },
    rooftop(put) {
      put(CreateGround('streets', { width: 2400, height: 2400 }, scene), dark, 0, -80, 0);
      put(CreateBox('roof', { width: 56, height: 80, depth: 56 }, scene), concrete, 0, -40, 0);
      for (const [x, z, w, d] of [
        [0, 27.5, 56, 1],
        [0, -27.5, 56, 1],
        [27.5, 0, 1, 56],
        [-27.5, 0, 1, 56],
      ])
        put(CreateBox('parapet', { width: w, height: 1.1, depth: d }, scene), metal, x, 0.55, z);
      for (const [x, z] of [
        [17, 12],
        [-18, 14],
        [20, -4],
      ]) {
        put(CreateBox('vent', { width: 5, height: 2, depth: 3.5 }, scene), metal, x, 1, z);
        put(CreateCylinder('fan', { diameter: 2, height: 0.4, tessellation: 10 }, scene), dark, x, 2.2, z);
      }
      for (let i = 0; i < 120; i++) {
        // the near blocks stay below the roof line; the skyline stands beyond the drones
        const far = i >= 60;
        const [x, z] = far ? ring(430 + ((i * 29) % 230), i * 2.399) : ring(75 + ((i * 47) % 290), i * 2.399);
        const w = 26 + ((i * 13) % 22);
        const h = far ? 90 + ((i * 53) % 120) : 25 + ((i * 31) % 48);
        const y = h / 2 - 80;
        put(CreateBox('block', { width: w, height: h, depth: w }, scene), i % 3 ? tower : concrete, x, y, z);
        if (i % 4 === 0)
          put(
            CreateBox('mast', { width: 0.8, height: far ? 14 : 5, depth: 0.8 }, scene),
            dark,
            x,
            h - 80 + (far ? 7 : 2.5),
            z,
          );
        // lit floors on a few levels
        for (let f = 1; f <= (far ? 4 : 1); f++) {
          const at = h * (0.2 * f + ((i * 7 + f * 3) % 5) * 0.03);
          if ((i + f) % 3)
            put(CreateBox('lit', { width: w * 0.55, height: 1.3, depth: w + 0.4 }, scene), windows, x, at - 80, z);
          else put(CreateBox('lit', { width: w + 0.4, height: 1.3, depth: w * 0.6 }, scene), windows, x, at - 80, z);
        }
        if (far && i % 9 === 0)
          put(CreateBox('sign', { width: w * 0.5, height: 9, depth: w + 1 }, scene), i % 2 ? pink : cyan, x, h - 92, z);
      }
    },
  };
  const places: Partial<Record<Site, Mesh[]>> = {};
  function buildPlace(site: Site): Mesh[] {
    const byColour = new Map<StandardMaterial, Mesh[]>();
    builders[site]((m, material, x, y, z) => {
      m.position.set(x, y, z);
      byColour.set(material, [...(byColour.get(material) ?? []), m]);
    });
    return [...byColour].map(([material, parts]) => {
      const m = Mesh.MergeMeshes(parts, true, true)!;
      return still(m, material, 0, 0, 0);
    });
  }
  function showPlace(site: Site): void {
    for (const list of Object.values(places)) for (const m of list) m.setEnabled(false);
    for (const m of (places[site] ??= buildPlace(site))) m.setEnabled(true);
  }

  still(CreateCylinder('pad', { diameter: 9, height: 0.6, tessellation: 8 }, scene), metal, 0, 0.3, 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const bag = CreateBox('wall', { width: 2.4, height: 0.9, depth: 0.9 }, scene);
    bag.rotation.y = a;
    still(bag, sand, Math.sin(a) * 6, 0.75, Math.cos(a) * 6);
  }
  // the radar being defended, a little way behind the gun
  still(CreateBox('hut', { width: 8, height: 4, depth: 6 }, scene), metal, -11, 2, -9);
  still(CreateBox('door', { width: 1.2, height: 2.2, depth: 0.2 }, scene), cyan, -11, 1.1, -5.9);
  still(CreateCylinder('mast', { diameter: 0.8, height: 9 }, scene), dark, 11, 4.5, -9);
  const dish = CreateBox('dish', { width: 7, height: 2.6, depth: 0.3 }, scene);
  dish.material = white;
  dish.position.set(11, 10, -9);
  for (const [x, z] of [
    [-16, -14],
    [16, -14],
    [0, -18],
  ])
    still(CreateBox('lamp', { width: 0.3, height: 3, depth: 0.3 }, scene), pink, x, 1.5, z);

  // ---------- the turret: two barrels that follow the aim ----------
  const yawNode = new TransformNode('yaw', scene);
  yawNode.position.set(GUN.muzzle.x, GUN.muzzle.y, GUN.muzzle.z);
  const pitchNode = new TransformNode('pitch', scene);
  pitchNode.parent = yawNode;
  const cannon = new TransformNode('cannon', scene);
  cannon.parent = pitchNode;
  for (const side of [-1, 1]) {
    const barrel = CreateCylinder('barrel', { diameter: 0.13, height: 2.2, tessellation: 8 }, scene);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * 0.55, -0.45, 1.7);
    barrel.material = dark;
    barrel.parent = cannon;
    const box = CreateBox('breech', { width: 0.3, height: 0.3, depth: 0.9 }, scene);
    box.position.set(side * 0.55, -0.78, 1);
    box.material = metal;
    box.parent = cannon;
    const band = CreateBox('band', { width: 0.15, height: 0.15, depth: 0.08 }, scene);
    band.position.set(side * 0.55, -0.45, 2.55);
    band.material = cyan;
    band.parent = cannon;
  }
  const flash = CreateSphere('flash', { diameter: 0.28, segments: 4 }, scene);
  flash.material = yellow;
  flash.parent = pitchNode;
  flash.setEnabled(false);
  let flashLeft = 0;
  let side = 1;

  // the counter-drone kit: one simple model per tool, held at the lower right
  const hand = (
    name: Tool,
    build: (add: (m: Mesh, mt: StandardMaterial, x: number, y: number, z: number) => Mesh) => void,
  ) => {
    const node = new TransformNode(name, scene);
    node.parent = pitchNode;
    node.position.set(0.32, -0.34, 0.95);
    build((m, mt, x, y, z) => {
      m.material = mt;
      m.position.set(x, y, z);
      m.parent = node;
      m.isPickable = false;
      return m;
    });
    return node;
  };
  const kit: Record<Tool, TransformNode> = {
    jammer: hand('jammer', (add) => {
      add(CreateBox('j1', { width: 0.12, height: 0.14, depth: 0.7 }, scene), dark, 0, 0, 0);
      add(CreateBox('j2', { width: 0.3, height: 0.2, depth: 0.05 }, scene), metal, 0, 0.02, 0.38);
      add(CreateBox('j3', { width: 0.24, height: 0.02, depth: 0.04 }, scene), cyan, 0, 0.13, 0.38);
    }),
    net: hand('net', (add) => {
      add(CreateCylinder('n1', { diameter: 0.2, height: 0.8, tessellation: 10 }, scene), metal, 0, 0, 0.1).rotation.x =
        Math.PI / 2;
      add(
        CreateCylinder('n2', { diameter: 0.23, height: 0.06, tessellation: 10 }, scene),
        yellow,
        0,
        0,
        0.45,
      ).rotation.x = Math.PI / 2;
    }),
    interceptor: hand('interceptor', (add) => {
      add(CreateBox('i1', { width: 0.36, height: 0.24, depth: 0.03 }, scene), dark, 0, 0.02, 0.2);
      add(
        CreateBox('i2', { width: 0.3, height: 0.18, depth: 0.01 }, scene),
        mat('screen', '#0b4a55', 0.8),
        0,
        0.02,
        0.18,
      );
    }),
  };
  const beamLength = 60;
  const beam = CreateCylinder(
    'beam',
    {
      diameterTop: Math.tan(KIT.jammer.cone) * beamLength * 2,
      diameterBottom: 0.15,
      height: beamLength,
      tessellation: 16,
    },
    scene,
  );
  const beamMat = mat('beam', '#00f0ff', 1);
  beamMat.alpha = 0.07;
  beam.material = beamMat;
  beam.isPickable = false;
  beam.rotation.x = Math.PI / 2;
  beam.position.set(0, -0.2, beamLength / 2 + 1.2);
  beam.parent = pitchNode;

  // ---------- drones ----------
  function buildDrone(type: DroneType): TransformNode {
    const root = new TransformNode(type, scene);
    const part = (m: Mesh, material: StandardMaterial, x = 0, y = 0, z = 0) => {
      m.material = material;
      m.position.set(x, y, z);
      m.parent = root;
      m.isPickable = false;
      return m;
    };
    if (type === 'carrier') {
      part(CreateBox('b', { width: 1.8, height: 1.4, depth: 8 }, scene), dMetal);
      part(CreateBox('w', { width: 14, height: 0.3, depth: 2 }, scene), dMetal, 0, 0.7, 0.4);
      part(CreateBox('t', { width: 5, height: 0.2, depth: 1.2 }, scene), dMetal, 0, 1.2, -3.8);
      for (const x of [-4, 4]) {
        part(CreateBox('p', { width: 0.8, height: 0.8, depth: 2 }, scene), dDark, x, 0.1, 0.5);
        part(CreateSphere('l', { diameter: 0.7, segments: 4 }, scene), pink, x, -0.4, 1.4);
      }
    } else if (type === 'fpv' || type === 'jamproof') {
      part(CreateBox('b', { width: 0.7, height: 0.35, depth: 0.9 }, scene), dDark);
      for (const [x, z] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ])
        part(
          CreateCylinder('r', { diameter: 0.9, height: 0.08, tessellation: 8 }, scene),
          dMetal,
          x * 0.8,
          0.2,
          z * 0.8,
        );
      part(CreateBox('l', { size: 0.3 }, scene), type === 'fpv' ? pink : orange, 0, 0, 0.55);
      // a jam-proof drone trails its spool of cable
      if (type === 'jamproof')
        part(CreateCylinder('s', { diameter: 0.7, height: 0.6, tessellation: 8 }, scene), orange, 0, -0.4, -0.2);
    } else if (type === 'scout') {
      part(CreateBox('b', { width: 0.6, height: 0.5, depth: 2.6 }, scene), dWhite);
      part(CreateBox('w', { width: 6, height: 0.12, depth: 0.8 }, scene), dWhite, 0, 0.2, 0.2);
      part(CreateBox('t', { width: 2, height: 0.1, depth: 0.5 }, scene), dWhite, 0, 0.4, -1.3);
      part(CreateSphere('e', { diameter: 0.6, segments: 4 }, scene), cyan, 0, -0.35, 0.7);
    } else {
      // loiterers and decoys share a delta silhouette; the decoy's shows no warhead light (look closely)
      const body = part(
        CreateCylinder('b', { diameterTop: 0.1, diameterBottom: 0.8, height: 3.2, tessellation: 8 }, scene),
        dMetal,
      );
      body.rotation.x = Math.PI / 2;
      const wing = part(
        CreateCylinder('w', { diameter: 4.4, height: 0.12, tessellation: 3 }, scene),
        dMetal,
        0,
        0,
        -0.4,
      );
      wing.rotation.y = -Math.PI / 2;
      part(CreateBox('f', { width: 0.1, height: 0.9, depth: 0.6 }, scene), dDark, 0, 0.45, -1.3);
      part(CreateSphere('l', { diameter: 0.55, segments: 4 }, scene), type === 'loiterer' ? pink : dWhite, 0, 0, 1.6);
    }
    return root;
  }
  const drones = new Map<number, TransformNode>();

  // ---------- tracers and blasts, from small pools ----------
  const tracers: Mesh[] = [];
  const tracerMat = mat('tracer', '#fcee09', 0.9);
  const tracer = (i: number) => {
    if (!tracers[i]) {
      const m = CreateBox('tr', { width: 0.12, height: 0.12, depth: 7 }, scene);
      m.material = tracerMat;
      m.isPickable = false;
      tracers[i] = m;
    }
    return tracers[i];
  };
  /** A pool of identical meshes for things that come and go. */
  const pool = (build: () => Mesh) => {
    const all: Mesh[] = [];
    return (list: readonly { pos: Vec; vel: Vec }[], each?: (m: Mesh, i: number) => void) => {
      while (all.length < list.length) {
        const m = build();
        m.isPickable = false;
        all.push(m);
      }
      all.forEach((m, i) => {
        m.setEnabled(i < list.length);
        if (i >= list.length) return;
        const { pos, vel } = list[i];
        m.position.set(pos.x, pos.y, pos.z);
        m.rotation.y = Math.atan2(vel.x, vel.z);
        m.rotation.x = -Math.atan2(vel.y, Math.hypot(vel.x, vel.z));
        each?.(m, i);
      });
    };
  };
  const netMat = mat('net', '#e8f4ff', 0.8);
  netMat.wireframe = true;
  const drawNets = pool(() => {
    const m = CreateSphere('nt', { diameter: 1, segments: 3 }, scene);
    m.material = netMat;
    return m;
  });
  const drawChasers = pool(() => {
    const m = CreateBox('ch', { width: 1.1, height: 0.3, depth: 1.1 }, scene);
    m.material = cyan;
    return m;
  });
  const blasts: Blast[] = [];
  const blastMat = mat('blast', '#ff9a2e', 1);
  blastMat.alpha = 0.85;
  function blast(p: Vec, size: number): void {
    let b = blasts.find((x) => x.age >= 1);
    if (!b) {
      const mesh = CreateSphere('bl', { diameter: 1, segments: 5 }, scene);
      mesh.material = blastMat;
      mesh.isPickable = false;
      b = { mesh, age: 1, size };
      blasts.push(b);
    }
    b.age = 0;
    b.size = size;
    b.mesh.position.set(p.x, p.y, p.z);
    b.mesh.setEnabled(true);
  }

  function sync(s: State, dt: number): void {
    camera.rotation.set(-s.pitch, s.yaw, 0);
    yawNode.rotation.y = s.yaw;
    pitchNode.rotation.x = -s.pitch;
    dish.rotation.y += dt * 1.6;

    const seen = new Set<number>();
    for (const d of s.drones) {
      if (d.delay > 0) continue;
      seen.add(d.id);
      let node = drones.get(d.id);
      if (!node) drones.set(d.id, (node = buildDrone(d.type)));
      node.position.set(d.pos.x, d.pos.y, d.pos.z);
      node.rotation.y = Math.atan2(d.vel.x, d.vel.z);
      node.rotation.x = -Math.atan2(d.vel.y, Math.hypot(d.vel.x, d.vel.z));
    }
    for (const [id, node] of drones) {
      if (seen.has(id)) continue;
      node.dispose();
      drones.delete(id);
    }

    let n = 0;
    for (const sh of s.shells) {
      if (sh.travelled < 8) continue; // a tracer right at the muzzle would hide the sight
      const m = tracer(n++);
      m.setEnabled(true);
      m.position.set(sh.pos.x, sh.pos.y, sh.pos.z);
      m.rotation.y = Math.atan2(sh.vel.x, sh.vel.z);
      m.rotation.x = -Math.atan2(sh.vel.y, Math.hypot(sh.vel.x, sh.vel.z));
    }
    for (let i = n; i < tracers.length; i++) tracers[i].setEnabled(false);

    drawNets(s.nets, (m, i) => {
      const r = 1 + Math.min(1, s.nets[i].travelled / 40) * s.kit.net.touch * 2; // opens as it flies
      m.scaling.set(r, r, r * 0.25);
    });
    drawChasers(s.chasers);
    const aa = s.setup.role === 'aa';
    cannon.setEnabled(aa);
    for (const t of TOOLS) kit[t].setEnabled(!aa && s.tool === t);
    beam.setEnabled(s.jamming);
    beam.scaling.x = beam.scaling.z = Math.tan(s.kit.jammer.cone) / Math.tan(KIT.jammer.cone);

    for (const b of blasts) {
      if (b.age >= 1) continue;
      b.age += dt * 2.4;
      b.mesh.scaling.setAll(b.size * (0.3 + 0.7 * Math.sqrt(Math.min(1, b.age))));
      b.mesh.visibility = 1 - Math.min(1, b.age);
      if (b.age >= 1) b.mesh.setEnabled(false);
    }
    flashLeft -= dt;
    if (flashLeft <= 0) flash.setEnabled(false);
  }

  // ---------- light, weather and the thermal sight ----------
  let conditions: Pick<Setup, 'time' | 'weather'> = { time: 'dusk', weather: 'clear' };
  let thermal = false;
  function light(): void {
    const look = LOOKS[conditions.time],
      air = AIR[conditions.weather];
    let c = Color3.FromHexString(look.sky);
    // the air takes the weather's colour, as bright as the time of day allows
    if (air.tint)
      c = Color3.Lerp(
        c,
        Color3.FromHexString(air.tint).scale({ day: 1, dusk: 0.35, night: 0.09 }[conditions.time]),
        0.8,
      );
    if (thermal) c = new Color3(0.07, 0.07, 0.07);
    scene.clearColor = new Color4(c.r, c.g, c.b, 1);
    scene.fogColor = c;
    scene.fogDensity = thermal ? air.density * 0.6 : air.density;
    sky.groundColor = Color3.FromHexString(look.ground);
    sky.intensity = thermal ? 0.45 : look.ambient;
    const overcast = conditions.weather === 'clear' ? 1 : 0.35;
    sun.intensity = thermal ? 0.1 : look.sun * overcast;
    windows.emissiveColor = windows.diffuseColor.scale(
      thermal ? 0.12 : { day: 0.15, dusk: 0.75, night: 0.6 }[conditions.time],
    );
    skins.forEach((m, i) => (m.emissiveColor = thermal ? Color3.White() : cold[i]));
    canvas.style.filter = thermal ? 'grayscale(1) contrast(1.25)' : '';
  }
  light();

  return {
    engine,
    setConditions(c: Pick<Setup, 'time' | 'weather' | 'site'>): void {
      showPlace(c.site);
      conditions = { time: c.time, weather: c.weather };
      light();
    },
    setTracer(hex: string): void {
      tracerMat.diffuseColor = Color3.FromHexString(hex);
      tracerMat.emissiveColor = tracerMat.diffuseColor.scale(0.9);
    },
    setThermal(on: boolean): void {
      if (on === thermal) return;
      thermal = on;
      light();
    },
    /** Low draws fewer pixels than the screen has; high uses every one (up to 2 per CSS pixel). */
    setQuality(q: Quality): void {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      engine.setHardwareScalingLevel({ low: 1.6, medium: 1, high: 1 / dpr }[q]);
    },
    render: () => scene.render(),
    sync,
    blast,
    /** Muzzle flash on the barrel that just fired. */
    fired(): void {
      side = -side;
      flash.position.set(side * 0.55, -0.45, 2.9);
      flash.setEnabled(true);
      flashLeft = 0.035;
    },
    zoom(on: boolean): void {
      camera.fov = on ? FOV_ZOOM : FOV;
    },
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
      for (const node of drones.values()) node.dispose();
      drones.clear();
      for (const b of blasts) {
        b.age = 1;
        b.mesh.setEnabled(false);
      }
    },
  };
}
export type View = ReturnType<typeof createView>;
