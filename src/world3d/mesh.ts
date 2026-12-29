// Hands a finished shape to the 3D engine.
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Material } from '@babylonjs/core/Materials/material';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { Shape } from './shape';

export function meshOf(shape: Shape, name: string, scene: Scene, material: Material): Mesh {
  const m = new Mesh(name, scene),
    e = scene.getEngine();
  m.setVerticesData(VertexBuffer.PositionKind, shape.p);
  m.setVerticesData(VertexBuffer.NormalKind, shape.n);
  m.setVerticesData(VertexBuffer.ColorKind, shape.c, false, 4);
  m.setVerticesBuffer(new VertexBuffer(e, shape.s, 'surf', false, false, 4));
  m.setVerticesBuffer(new VertexBuffer(e, shape.r, 'spin', false, false, 4));
  m.setIndices(shape.idx);
  m.material = material;
  m.isPickable = false;
  m.useVertexColors = false;
  return m;
}
