// The map is a table seen from the south, tilted by 45 degrees, with mountains that stand up from it.
// Here is the arithmetic between a place on the map and where it is seen; the terrain painter does the same (relief.ts).
import type { Pt } from './world';

/** The pictures on the map are taken at the same angle (tools/pictures/kit.py). */
export const FLAT = Math.cos(Math.PI / 4); // what is left of a distance to the north
export const RISE = Math.sin(Math.PI / 4); // how far up a height is seen
/** Height of the highest mountains, in map units: far more than in nature, or nobody would see them. */
export const HIGH = 13;
/** The square of the map that has heights: its corner and its side. */
export const FIELD = { x: -100, y: -110, s: 860, n: 1024 };

let field: Uint8Array | null = null; // n × n, 255 is HIGH
/** The terrain painter works the heights out; without it the land is flat. */
export function setField(f: Uint8Array | null): void {
  field = f;
}

/** How high the ground is at a place. */
export function heightAt({ x, y }: Pt): number {
  if (!field) return 0;
  const { n } = FIELD,
    u = ((x - FIELD.x) / FIELD.s) * n - 0.5,
    v = ((y - FIELD.y) / FIELD.s) * n - 0.5,
    i = Math.floor(u),
    j = Math.floor(v);
  if (!(i >= 0 && j >= 0 && i < n - 1 && j < n - 1)) return 0;
  const a = u - i,
    b = v - j,
    at = j * n + i,
    top = field[at] * (1 - a) + field[at + 1] * a,
    low = field[at + n] * (1 - a) + field[at + n + 1] * a;
  return ((top * (1 - b) + low * b) / 255) * HIGH;
}
/** How far down the picture a place is seen, in map units; `up` is how far above the ground. */
export const seenAt = (p: Pt, up = 0): number => p.y * FLAT - (heightAt(p) + up) * RISE;

/** The other way round: the ground that is seen there. A mountain in front hides what is behind it. */
export function groundAt(x: number, down: number): Pt {
  const steps = field ? 52 : 0;
  let was = 0;
  for (let i = 0; i < steps; i++) {
    const z = HIGH * (1 - i / steps),
      p = { x, y: (down + z * RISE) / FLAT },
      over = z - heightAt(p);
    if (over <= 0) {
      const k = i ? was / (was - over) : 1; // between this step and the one before
      return { x, y: (down + (z + (HIGH / steps) * (1 - k)) * RISE) / FLAT };
    }
    was = over;
  }
  return { x, y: down / FLAT };
}
