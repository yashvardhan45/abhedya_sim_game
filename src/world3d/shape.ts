// Builds models from simple solids into one mesh: every corner carries its own paint and surface (see HULL).
// z points forward, y up, x to the right; sizes are in metres.
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';

export interface Paint {
  /** 0 is a mirror, 1 is chalk */
  rough?: number;
  metal?: number;
  /** gives light of its own */
  glow?: number;
  /** how bright the thermal sight shows it */
  heat?: number;
  /** size of the wear and dirt: spots a metre */
  grime?: number;
}
export interface Section {
  z: number;
  /** half width and half height */
  w: number;
  h: number;
  y?: number;
  /** 2 is an ellipse, more is boxier */
  pow?: number;
}
type V3 = readonly [number, number, number];

/** #rrggbb to linear light, which is what the shaders reckon in. */
export function linear(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  const f = (x: number) => Math.pow((x & 255) / 255, 2.2);
  return [f(v >> 16), f(v >> 8), f(v)];
}

export class Shape {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private s: number[] = [];
  private r: number[] = [];
  private idx: number[] = [];
  private now = { c: [0.2, 0.2, 0.2, 0], s: [0.6, 0, 0, 2] };
  private hub = [0, 0, 0, 0];
  private m: Matrix = Matrix.Identity();

  paint(hex: string, { rough = 0.6, metal = 0, glow = 0, heat = 0, grime = 2 }: Paint = {}): this {
    this.now = { c: [...linear(hex), glow], s: [rough, metal, heat, grime] };
    return this;
  }
  /** Everything built in `fn` is turned and moved together. */
  at(x: number, y: number, z: number, fn: () => void, rx = 0, ry = 0, rz = 0): this {
    const was = this.m;
    this.m = Matrix.RotationYawPitchRoll(ry, rx, rz)
      .multiply(Matrix.Translation(x, y, z))
      .multiply(was);
    fn();
    this.m = was;
    return this;
  }
  /** Everything built in `fn` turns round a hub: about y with a positive speed, about z with a negative one. */
  turning(hub: V3, speed: number, fn: () => void): this {
    const h = Vector3.TransformCoordinates(new Vector3(...hub), this.m);
    this.hub = [h.x, h.y, h.z, speed];
    fn();
    this.hub = [0, 0, 0, 0];
    return this;
  }
  /** Builds the same thing on both sides: `fn` gets 1 and -1. */
  both(fn: (side: 1 | -1) => void): this {
    fn(1);
    fn(-1);
    return this;
  }

  private corner(p: V3, n: V3): number {
    const a = Vector3.TransformCoordinates(new Vector3(...p), this.m),
      b = Vector3.TransformNormal(new Vector3(...n), this.m).normalize();
    this.p.push(a.x, a.y, a.z);
    this.n.push(b.x, b.y, b.z);
    this.c.push(...this.now.c);
    this.s.push(...this.now.s);
    this.r.push(...this.hub);
    return this.p.length / 3 - 1;
  }
  /** A flat face with three corners or more, in order round it. */
  face(...pts: V3[]): this {
    const [a, b, c] = pts,
      u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const id = pts.map((p) => this.corner(p, n));
    for (let i = 2; i < id.length; i++) this.idx.push(id[0], id[i - 1], id[i]);
    return this;
  }
  box(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const a = w / 2,
      b = h / 2,
      c = d / 2;
    return this.at(
      x,
      y,
      z,
      () => {
        this.face([a, -b, -c], [a, b, -c], [a, b, c], [a, -b, c]);
        this.face([-a, -b, c], [-a, b, c], [-a, b, -c], [-a, -b, -c]);
        this.face([-a, b, -c], [-a, b, c], [a, b, c], [a, b, -c]);
        this.face([-a, -b, c], [-a, -b, -c], [a, -b, -c], [a, -b, c]);
        this.face([-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c]);
        this.face([a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c]);
      },
      rx,
      ry,
      rz,
    );
  }
  /** A smooth skin over a grid of points, with normals from their neighbours; `around` closes it. */
  private skin(rows: V3[][], around: boolean): void {
    const R = rows.length,
      C = rows[0].length,
      at = (i: number, j: number) =>
        rows[Math.max(0, Math.min(R - 1, i))][around ? (j + C) % C : Math.max(0, Math.min(C - 1, j))];
    // the middle, to make every normal point away from it
    const ids: number[][] = [];
    for (let i = 0; i < R; i++) {
      const mid = rows[i].reduce((s, p) => [s[0] + p[0] / C, s[1] + p[1] / C, s[2] + p[2] / C], [0, 0, 0]);
      ids.push(
        rows[i].map((p, j) => {
          const a = at(i + 1, j),
            b = at(i - 1, j),
            c = at(i, j + 1),
            d = at(i, j - 1);
          const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
            v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
          let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          if (Math.hypot(...n) < 1e-9) n = [0, 0, i ? 1 : -1];
          else if (around && n[0] * (p[0] - mid[0]) + n[1] * (p[1] - mid[1]) + n[2] * (p[2] - mid[2]) < 0)
            n = [-n[0], -n[1], -n[2]];
          return this.corner(p, n);
        }),
      );
    }
    for (let i = 1; i < R; i++)
      for (let j = 0; j < (around ? C : C - 1); j++) {
        const k = (j + 1) % C;
        this.idx.push(ids[i - 1][j], ids[i][j], ids[i][k], ids[i - 1][j], ids[i][k], ids[i - 1][k]);
      }
  }
  /** A body along z through cross-sections: fuselages, pods, noses, bags. */
  loft(sections: readonly Section[], segs = 16, caps = true): this {
    const row = ({ z, w, h, y = 0, pow = 2 }: Section): V3[] =>
      Array.from({ length: segs }, (_, j) => {
        const a = (j / segs) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a),
          f = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / pow);
        return [f(c) * w, y + f(s) * h, z] as const;
      });
    this.skin(sections.map(row), true);
    if (caps)
      for (const s of [sections[0], sections[sections.length - 1]])
        if (s.w > 0.02) this.face(...(s === sections[0] ? row(s) : row(s).reverse()));
    return this;
  }
  /** A box with rounded edges, as cast and pressed metal has. */
  block(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this {
    const e = Math.min(w, h, d) * 0.12;
    return this.at(
      x,
      y,
      z,
      () =>
        this.loft(
          [
            { z: -d / 2, w: w / 2 - e, h: h / 2 - e, pow: 9 },
            { z: -d / 2 + e, w: w / 2, h: h / 2, pow: 9 },
            { z: d / 2 - e, w: w / 2, h: h / 2, pow: 9 },
            { z: d / 2, w: w / 2 - e, h: h / 2 - e, pow: 9 },
          ],
          32,
        ),
      rx,
      ry,
      rz,
    );
  }
  /** A round tube along z from z0 to z1. */
  tube(r0: number, r1: number, z0: number, z1: number, segs = 14, caps = true): this {
    return this.loft(
      [
        { z: z0, w: r0, h: r0 },
        { z: z1, w: r1, h: r1 },
      ],
      segs,
      caps,
    );
  }
  /** An upright post from y0 to y1. */
  post(r0: number, r1: number, x: number, z: number, y0: number, y1: number, segs = 10): this {
    return this.at(x, y0, z, () => this.tube(r0, r1, 0, y1 - y0, segs), -Math.PI / 2);
  }
  ball(r: number, x = 0, y = 0, z = 0, segs = 14, squash = 1): this {
    const rows = 8;
    return this.at(x, y, z, () =>
      this.loft(
        Array.from({ length: rows + 1 }, (_, i) => {
          const a = (i / rows) * Math.PI;
          return {
            z: -Math.cos(a) * r,
            w: Math.max(1e-4, Math.sin(a) * r),
            h: Math.max(1e-4, Math.sin(a) * r * squash),
          };
        }),
        segs,
        false,
      ),
    );
  }
  /** A thin wing with bevelled edges, lying flat: its outline seen from above, as [x, z]. */
  wing(outline: readonly (readonly [number, number])[], thick: number, y = 0): this {
    const n = outline.length,
      mx = outline.reduce((s, p) => s + p[0], 0) / n,
      mz = outline.reduce((s, p) => s + p[1], 0) / n,
      inner = outline.map(([x, z]) => [x + (mx - x) * 0.22, z + (mz - z) * 0.22] as const);
    for (const side of [1, -1]) {
      const h = (side * thick) / 2;
      this.face(...inner.map(([x, z]) => [x, y + h, z] as const));
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n,
          [a, b, c, d] = [outline[i], outline[k], inner[k], inner[i]];
        this.face([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y + h, c[1]], [d[0], y + h, d[1]]);
      }
    }
    return this;
  }
  /** A bar between two points. */
  bar(a: V3, b: V3, r: number, segs = 6): this {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d);
    return this.at(...a, () => this.tube(r, r, 0, l, segs), -Math.asin(d[1] / l), Math.atan2(d[0], d[2]));
  }

  mesh(name: string, scene: Scene, material: Material): Mesh {
    const m = new Mesh(name, scene),
      e = scene.getEngine();
    m.setVerticesData(VertexBuffer.PositionKind, this.p);
    m.setVerticesData(VertexBuffer.NormalKind, this.n);
    m.setVerticesData(VertexBuffer.ColorKind, this.c, false, 4);
    m.setVerticesBuffer(new VertexBuffer(e, this.s, 'surf', false, false, 4));
    m.setVerticesBuffer(new VertexBuffer(e, this.r, 'spin', false, false, 4));
    m.setIndices(this.idx);
    m.material = material;
    m.isPickable = false;
    m.useVertexColors = false;
    return m;
  }
}
