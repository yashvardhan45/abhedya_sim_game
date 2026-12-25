// The shape of the ground, for the gun and the cockpit: plain functions of place, so the rules can use them too.
// Metres: x east, y up, z north. Every landscape is made up; none is a real place.

/** What lies under a fight, taken from where on the map it happens. */
export type Land = 'desert' | 'plain' | 'mountain' | 'coast';
export const LANDS: readonly Land[] = ['desert', 'plain', 'mountain', 'coast'];

function hash(ix: number, iz: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth random hills between 0 and 1, about one a unit. */
export function noise(x: number, z: number): number {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = x - ix,
    fz = z - iz,
    u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash(ix, iz),
    b = hash(ix + 1, iz),
    c = hash(ix, iz + 1),
    d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Hills upon hills, 0–1. */
export function fbm(x: number, z: number, octaves: number): number {
  let sum = 0,
    amp = 0.5,
    of = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, z);
    of += amp;
    amp *= 0.5;
    const nx = 1.6 * x - 1.2 * z + 7.3; // turned a little each time, so no grid shows
    z = 1.2 * x + 1.6 * z + 3.1;
    x = nx;
  }
  return sum / of;
}
/** Sharp crests with slopes between them, 0–1. */
export function ridges(x: number, z: number, octaves: number): number {
  let sum = 0,
    amp = 0.5,
    of = 0,
    keep = 1;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(2 * noise(x, z) - 1),
      r = n * n;
    sum += amp * r * keep;
    of += amp;
    keep = Math.min(1, r * 1.6);
    amp *= 0.5;
    const nx = 1.6 * x - 1.2 * z + 7.3;
    z = 1.2 * x + 1.6 * z + 3.1;
    x = nx;
  }
  return sum / of;
}
const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of the land a jet flies over. Below zero is the sea bed; the water stands at 0. */
export function landHeight(land: Land, x: number, z: number): number {
  switch (land) {
    case 'desert': {
      const dunes = fbm(x / 900, z / 420, 3) * 45,
        rock = smooth(0.55, 0.8, fbm(x / 7000 + 9, z / 7000, 4)) * 420;
      return 120 + fbm(x / 9000, z / 9000, 3) * 160 + dunes + rock * (0.6 + 0.4 * ridges(x / 1300, z / 1300, 3));
    }
    case 'mountain': {
      const big = ridges(x / 9500 + 3, z / 9500, 6);
      return 350 + big * 3600 * smooth(0.12, 0.65, fbm(x / 21000, z / 21000 + 5, 2) + 0.12);
    }
    case 'coast': {
      const shore = (z * 0.35 + x) / 9000 + (fbm(x / 6500, z / 6500, 4) - 0.5) * 2.4;
      return shore < 0
        ? Math.max(-60, shore * 220)
        : Math.min(1, shore * 3) * 25 + shore * 60 * fbm(x / 2500, z / 2500, 4);
    }
    default:
      return 190 + fbm(x / 8000, z / 8000, 3) * 110 + fbm(x / 1100, z / 1100, 3) * 22;
  }
}
/** The surface an aircraft can hit: land, or the sea. */
export const surface = (land: Land, x: number, z: number): number => Math.max(0, landHeight(land, x, z));

export type Post = 'outpost' | 'mountain' | 'rooftop';
/** Height of the ground around a gun post. Nothing rises where drones fly, so none ever comes through a hill. */
export function postHeight(post: Post, x: number, z: number, passes: readonly number[] = []): number {
  const r = Math.hypot(x, z);
  if (post === 'rooftop') return -80 + smooth(2200, 6000, r) * 260 * fbm(x / 1500, z / 1500, 4);
  if (post === 'outpost') {
    const near =
      smooth(9, 60, r) * (fbm(x / 26, z / 26, 4) - 0.45) * 2.2 + smooth(40, 400, r) * fbm(x / 160, z / 90, 3) * 7;
    const hills = smooth(560, 1500, r) * ridges(x / 900 + 4, z / 900, 5) * 330;
    return near + hills;
  }
  // a knoll in a deep valley, with high ridges all round that are open only at the passes
  const a = Math.atan2(x, z);
  let gap = Math.PI;
  for (const p of passes) gap = Math.min(gap, Math.abs(Math.atan2(Math.sin(a - p), Math.cos(a - p))));
  const wall = smooth(0.2, 0.62, gap),
    knoll = -72 * smooth(26, 170, r),
    rough = (fbm(x / 30, z / 30, 4) - 0.5) * 5 * smooth(9, 40, r);
  return (
    knoll + rough + smooth(480, 1250, r) * (0.1 + 0.9 * wall) * (180 + 1000 * ridges(x / 1100 + 1, z / 1100 + 8, 6))
  );
}
