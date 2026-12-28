// The land under a fight, without end: square tiles that are finer near the aircraft and coarser far away.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import type { Scene } from '@babylonjs/core/scene';
import { LITE } from '../world3d/detail';
import { landHeight, type Land } from '../world3d/terrain';
import type { Vec } from './sim';

const CELLS = LITE ? 20 : 32; // steps along the side of a tile; a phone draws far fewer triangles this way
const ROOT = 32000;
interface Tile {
  mesh: Mesh;
  x: number;
  z: number;
  used: number;
}

export function createGround(scene: Scene, material: Material, land: Land, finest = 1000) {
  const tiles = new Map<string, Tile>();
  let frame = 0;
  let budget = 0; // milliseconds left for new tiles in this frame
  // every tile has the same corners in the same order, plus a skirt that hides the seams between sizes
  const n = CELLS + 3,
    index: number[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      index.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
    }

  function build(size: number, ix: number, iz: number): Tile {
    const x0 = ix * size,
      z0 = iz * size,
      d = size / CELLS,
      w = CELLS + 3;
    // one more point on each side, for the slopes at the edge
    const h = new Float32Array(w * w);
    for (let i = 0; i < w; i++)
      for (let j = 0; j < w; j++) h[i * w + j] = landHeight(land, x0 + (j - 1) * d, z0 + (i - 1) * d);
    const p = new Float32Array(n * n * 3),
      nn = new Float32Array(n * n * 3),
      uv = new Float32Array(n * n * 2);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const k = i * n + j,
          gi = Math.max(1, Math.min(CELLS + 1, i)),
          gj = Math.max(1, Math.min(CELLS + 1, j)),
          raw = h[gi * w + gj],
          skirt = gi !== i || gj !== j;
        const nx = (h[gi * w + gj - 1] - h[gi * w + gj + 1]) / (2 * d),
          nz = (h[(gi - 1) * w + gj] - h[(gi + 1) * w + gj]) / (2 * d),
          l = Math.hypot(nx, 1, nz);
        p[k * 3] = (gj - 1) * d;
        p[k * 3 + 1] = Math.max(0, raw) - (skirt ? size * 0.03 : 0);
        p[k * 3 + 2] = (gi - 1) * d;
        nn[k * 3] = nx / l;
        nn[k * 3 + 1] = 1 / l;
        nn[k * 3 + 2] = nz / l;
        uv[k * 2] = raw;
      }
    const m = new Mesh('tile', scene);
    m.setVerticesData(VertexBuffer.PositionKind, p);
    m.setVerticesData(VertexBuffer.NormalKind, nn);
    m.setVerticesData(VertexBuffer.UVKind, uv);
    m.setIndices(index);
    m.material = material;
    m.isPickable = false;
    m.setEnabled(false);
    return { mesh: m, x: x0, z: z0, used: frame };
  }
  /** The tile, if it is there or there is time to make it now. */
  function get(size: number, ix: number, iz: number): Tile | null {
    const key = `${size}:${ix}:${iz}`;
    let t = tiles.get(key);
    if (!t) {
      if (budget <= 0) return null;
      const start = performance.now();
      tiles.set(key, (t = build(size, ix, iz)));
      budget -= performance.now() - start;
    }
    t.used = frame;
    return t;
  }
  /** Tiles that cover a square, as fine as they should be; null when even the coarse one is not ready. */
  function cover(size: number, ix: number, iz: number, at: Vec): Tile[] | null {
    const cx = (ix + 0.5) * size,
      cz = (iz + 0.5) * size,
      far = Math.hypot(
        Math.max(0, Math.abs(cx - at.x) - size / 2),
        Math.max(0, Math.abs(cz - at.z) - size / 2),
        at.y * 0.7,
      );
    const own = get(size, ix, iz);
    if (size <= finest || far > size * 0.95) return own && [own];
    const parts: Tile[] = [];
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const c = cover(size / 2, ix * 2 + a, iz * 2 + b, at);
      if (!c) return own && [own];
      parts.push(...c);
    }
    return parts;
  }

  return {
    /** Shows the right tiles round a place. `all` builds everything at once, for the start. */
    update(at: Vec, origin: Vec, all = false): void {
      frame++;
      budget = all ? Infinity : 2; // a slow phone makes one a frame, a fast computer several
      const ix = Math.floor(at.x / ROOT),
        iz = Math.floor(at.z / ROOT);
      const show = new Set<Tile>();
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) for (const t of cover(ROOT, ix + i, iz + j, at) ?? []) show.add(t);
      for (const [key, t] of tiles) {
        const on = show.has(t);
        if (t.mesh.isEnabled() !== on) t.mesh.setEnabled(on);
        if (on) t.mesh.position.set(t.x - origin.x, -origin.y, t.z - origin.z);
        else if (frame - t.used > 900) {
          t.mesh.dispose();
          tiles.delete(key);
        }
      }
    },
    dispose(): void {
      for (const t of tiles.values()) t.mesh.dispose();
      tiles.clear();
    },
  };
}
export type Ground = ReturnType<typeof createGround>;
