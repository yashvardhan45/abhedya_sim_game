// Blocks of houses and towers in one mesh. `uv` is metres along a wall and up it, so the shader can put in windows.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';
import { linear } from './shape';

export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  /** ground and roof */
  y0: number;
  y1: number;
  turn?: number;
  /** nothing on the roof */
  bare?: boolean;
}
const WALLS = ['#b9a78c', '#a89a86', '#c4b8a4', '#8d8f94', '#7f8894', '#b08d74', '#9aa3ab', '#d0c6b4', '#8a7a68'].map(
  linear,
);

export function cityMesh(blocks: readonly Block[], scene: Scene, material: Material): Mesh {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  const box = (b: Block, i: number, plain: boolean) => {
    const c = Math.cos(b.turn ?? 0),
      s = Math.sin(b.turn ?? 0),
      wall = WALLS[(i * 7) % WALLS.length],
      rnd = plain ? 0.99 : ((i * 0.618) % 1) * 0.98;
    const quad = (pts: [number, number, number][], nx: number, ny: number, nz: number, w: number) => {
      const at = p.length / 3;
      pts.forEach(([x, y, z], k) => {
        p.push(b.x + x * c + z * s, y, b.z - x * s + z * c);
        n.push(nx * c + nz * s, ny, -nx * s + nz * c);
        uv.push(k === 1 || k === 2 ? w : 0, plain ? 0 : y - b.y0);
        col.push(...wall, rnd);
      });
      idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
    };
    const w = b.w / 2,
      d = b.d / 2,
      { y0, y1 } = b;
    quad(
      [
        [-w, y0, -d],
        [w, y0, -d],
        [w, y1, -d],
        [-w, y1, -d],
      ],
      0,
      0,
      -1,
      b.w,
    );
    quad(
      [
        [w, y0, d],
        [-w, y0, d],
        [-w, y1, d],
        [w, y1, d],
      ],
      0,
      0,
      1,
      b.w,
    );
    quad(
      [
        [w, y0, -d],
        [w, y0, d],
        [w, y1, d],
        [w, y1, -d],
      ],
      1,
      0,
      0,
      b.d,
    );
    quad(
      [
        [-w, y0, d],
        [-w, y0, -d],
        [-w, y1, -d],
        [-w, y1, d],
      ],
      -1,
      0,
      0,
      b.d,
    );
    quad(
      [
        [-w, y1, -d],
        [w, y1, -d],
        [w, y1, d],
        [-w, y1, d],
      ],
      0,
      1,
      0,
      b.w,
    );
  };
  blocks.forEach((b, i) => {
    box(b, i, false);
    if (b.bare) return;
    const h = b.y1 - b.y0,
      k = (i * 37) % 10;
    // water tanks, stair heads and set-back tops, so roofs are not bare boxes
    if (h > 60 && k < 5) box({ ...b, w: b.w * 0.62, d: b.d * 0.62, y0: b.y1, y1: b.y1 + h * 0.16 }, i, false);
    else {
      box(
        { ...b, x: b.x + b.w * 0.2, z: b.z - b.d * 0.18, w: b.w * 0.24, d: b.d * 0.3, y0: b.y1, y1: b.y1 + 3 },
        i + 1,
        true,
      );
      if (k % 2)
        box({ ...b, x: b.x - b.w * 0.27, z: b.z + b.d * 0.22, w: 2.6, d: 2.6, y0: b.y1, y1: b.y1 + 2 }, i + 3, true);
    }
  });
  const m = new Mesh('city', scene);
  m.setVerticesData(VertexBuffer.PositionKind, p);
  m.setVerticesData(VertexBuffer.NormalKind, n);
  m.setVerticesData(VertexBuffer.UVKind, uv);
  m.setVerticesData(VertexBuffer.ColorKind, col, false, 4);
  m.setIndices(idx);
  m.material = material;
  m.isPickable = false;
  m.useVertexColors = false;
  return m;
}
