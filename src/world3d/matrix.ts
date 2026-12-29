// The little matrix maths the models and the trailer need, without the 3D engine. Sixteen numbers, column by column as
// WebGL wants them; x to the right, y up, z forward (left-handed), angles as the engine takes them.

export type M4 = readonly number[];
export type V3 = readonly [number, number, number];

export const IDENTITY: M4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** First `a`, then `b`. */
export function chain(a: M4, b: M4): M4 {
  const out = new Array<number>(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      out[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + a[i * 4 + 3] * b[12 + j];
  return out;
}

/** Rolled, pitched and yawed, in this order, then moved. */
export function placed(x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0, size = 1): M4 {
  const [sy, cy, sp, cp, sr, cr] = [yaw, pitch, roll].flatMap((a) => [Math.sin(a / 2), Math.cos(a / 2)]);
  const qx = cy * sp * cr + sy * cp * sr,
    qy = sy * cp * cr - cy * sp * sr,
    qz = cy * cp * sr - sy * sp * cr,
    qw = cy * cp * cr + sy * sp * sr,
    k = size * 2;
  return [
    size - k * (qy * qy + qz * qz),
    k * (qx * qy + qz * qw),
    k * (qz * qx - qy * qw),
    0,
    k * (qx * qy - qz * qw),
    size - k * (qz * qz + qx * qx),
    k * (qy * qz + qx * qw),
    0,
    k * (qz * qx + qy * qw),
    k * (qy * qz - qx * qw),
    size - k * (qy * qy + qx * qx),
    0,
    x,
    y,
    z,
    1,
  ];
}

export const point = (m: M4, [x, y, z]: V3): V3 => [
  x * m[0] + y * m[4] + z * m[8] + m[12],
  x * m[1] + y * m[5] + z * m[9] + m[13],
  x * m[2] + y * m[6] + z * m[10] + m[14],
];

/** The direction only, one long. */
export function direction(m: M4, [x, y, z]: V3): V3 {
  const a = x * m[0] + y * m[4] + z * m[8],
    b = x * m[1] + y * m[5] + z * m[9],
    c = x * m[2] + y * m[6] + z * m[10],
    l = Math.hypot(a, b, c) || 1;
  return [a / l, b / l, c / l];
}
