// Everything that flies or shoots. Shapes are invented types, not copies of real ones; drones are drawn larger than
// life so that they can be made out at the distances the game is played at.
import { Shape } from './shape';

type DroneModel = 'scout' | 'loiterer' | 'fpv' | 'decoy' | 'jamproof' | 'carrier';

export function droneShape(type: DroneModel): Shape {
  const s = new Shape();
  if (type === 'fpv' || type === 'jamproof') {
    // carbon arms in an X, four motors with their blades, a battery, a camera and the charge slung under it
    s.paint('#15171a', { rough: 0.35, heat: 0.35, grime: 8 });
    s.box(0.42, 0.06, 1.15);
    s.box(0.36, 0.05, 0.95, 0, 0.2, 0);
    for (const x of [-0.15, 0.15]) for (const z of [-0.4, 0.4]) s.post(0.02, 0.02, x, z, 0, 0.2, 5);
    for (const [x, z] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const) {
      s.paint('#15171a', { rough: 0.35, heat: 0.3, grime: 8 });
      s.bar([x * 0.14, 0, z * 0.3], [x * 0.88, 0, z * 0.88], 0.055, 5);
      s.paint('#8d939b', { rough: 0.3, metal: 1, heat: 1 });
      s.post(0.13, 0.12, x * 0.86, z * 0.86, 0, 0.2, 10);
      s.paint('#23272c', { rough: 0.4, heat: 0.4 });
      s.turning([x * 0.86, 0.25, z * 0.86], 61 + x * 7 + z * 3, () => {
        s.box(1.02, 0.025, 0.09, x * 0.86, 0.25, z * 0.86);
        s.box(0.09, 0.025, 1.02, x * 0.86, 0.25, z * 0.86);
      });
    }
    s.paint('#3b4048', { rough: 0.7, heat: 0.8 });
    s.box(0.3, 0.17, 0.62, 0, 0.32, -0.08);
    s.paint('#c8a21c', { rough: 0.5 });
    s.box(0.31, 0.03, 0.08, 0, 0.41, -0.08);
    s.paint('#0c0f14', { rough: 0.08, metal: 0.4 });
    s.box(0.2, 0.18, 0.16, 0, 0.1, 0.62);
    s.ball(0.075, 0, 0.1, 0.72, 10);
    s.paint(type === 'fpv' ? '#ff2a4d' : '#ff9a2e', { glow: 1.4, heat: 0.6 });
    s.box(0.09, 0.05, 0.04, 0, 0.2, -0.6);
    s.paint('#5b6042', { rough: 0.55, metal: 0.2, heat: 0.4 });
    s.loft(
      [
        { z: -0.5, w: 0.05, h: 0.05, y: -0.17 },
        { z: -0.35, w: 0.13, h: 0.13, y: -0.17 },
        { z: 0.35, w: 0.13, h: 0.13, y: -0.17 },
        { z: 0.72, w: 0.03, h: 0.03, y: -0.17 },
      ],
      12,
    );
    if (type === 'jamproof') {
      // the reel its cable runs off
      s.paint('#d27a22', { rough: 0.5, heat: 0.4 });
      s.at(0, -0.45, -0.3, () => s.tube(0.27, 0.27, -0.3, 0.3, 14), 0, 0, 0);
      s.paint('#e8e4da', { rough: 0.6 });
      s.at(0, -0.45, -0.3, () => s.tube(0.2, 0.2, -0.34, 0.34, 14));
    }
    return s;
  }
  if (type === 'scout') {
    s.paint('#cdd3d8', { rough: 0.45, heat: 0.35, grime: 3 });
    s.loft(
      [
        { z: -1.5, w: 0.12, h: 0.13, y: 0.1 },
        { z: -0.6, w: 0.26, h: 0.28 },
        { z: 0.7, w: 0.29, h: 0.32 },
        { z: 1.5, w: 0.2, h: 0.22 },
        { z: 1.8, w: 0.05, h: 0.06 },
      ],
      16,
    );
    s.wing(
      [
        [-3.4, 0.05],
        [-3.4, 0.42],
        [0, 0.72],
        [3.4, 0.42],
        [3.4, 0.05],
        [0, -0.15],
      ],
      0.12,
      0.25,
    );
    s.both((k) => s.bar([k * 0.75, 0.22, 0.1], [k * 0.75, 0.22, -2.5], 0.045));
    s.wing(
      [
        [-0.95, -2.7],
        [-0.95, -2.3],
        [0.95, -2.3],
        [0.95, -2.7],
      ],
      0.06,
      0.24,
    );
    s.both((k) =>
      s.at(
        k * 0.75,
        0.24,
        0,
        () =>
          s.wing(
            [
              [0, -2.75],
              [0.55, -2.7],
              [0.6, -2.45],
              [0, -2.15],
            ],
            0.06,
          ),
        0,
        0,
        Math.PI / 2,
      ),
    );
    s.paint('#c23b2e', { rough: 0.5 });
    s.both((k) => s.box(0.5, 0.13, 0.3, k * 3, 0.25, 0.23));
    s.paint('#0b0d11', { rough: 0.06, metal: 0.5, heat: 0.7 });
    s.ball(0.24, 0, -0.36, 0.85, 14);
    s.paint('#2b2f35', { rough: 0.5, heat: 1 });
    s.box(0.34, 0.24, 0.3, 0, 0.12, -1.5);
    s.turning([0, 0.12, -1.72], -70, () => s.box(1.3, 0.1, 0.03, 0, 0.12, -1.72));
    return s;
  }
  if (type === 'carrier') {
    s.paint('#5c656f', { rough: 0.55, metal: 0.1, heat: 0.4, grime: 1 });
    s.loft(
      [
        { z: -5.6, w: 0.25, h: 0.35, y: 0.7 },
        { z: -3, w: 0.75, h: 0.8, y: 0.25 },
        { z: 0, w: 1.05, h: 1.0, pow: 2.8 },
        { z: 3, w: 1.0, h: 0.95, pow: 2.8 },
        { z: 4.6, w: 0.62, h: 0.6 },
        { z: 5.2, w: 0.1, h: 0.1 },
      ],
      20,
    );
    s.wing(
      [
        [-8.5, -0.1],
        [-8.5, 0.9],
        [0, 1.9],
        [8.5, 0.9],
        [8.5, -0.1],
        [0, -0.6],
      ],
      0.34,
      0.95,
    );
    s.wing(
      [
        [-2.9, -5.9],
        [-2.9, -5.1],
        [0, -4.6],
        [2.9, -5.1],
        [2.9, -5.9],
      ],
      0.16,
      1.2,
    );
    s.at(
      0,
      1,
      0,
      () =>
        s.wing(
          [
            [0, -6.1],
            [2.1, -6.2],
            [2.1, -5.4],
            [0, -4],
          ],
          0.18,
        ),
      0,
      0,
      Math.PI / 2,
    );
    s.both((k) => {
      s.paint('#444c55', { rough: 0.45, metal: 0.3, heat: 1 });
      s.at(k * 3.6, 0.75, 0, () =>
        s.loft(
          [
            { z: -1.2, w: 0.2, h: 0.2 },
            { z: 0, w: 0.44, h: 0.46 },
            { z: 1.7, w: 0.4, h: 0.42 },
            { z: 2.1, w: 0.12, h: 0.12 },
          ],
          14,
        ),
      );
      s.paint('#191c20', { rough: 0.5 });
      s.turning([k * 3.6, 0.75, 1.98], -42, () => {
        s.box(3, 0.17, 0.05, k * 3.6, 0.75, 1.98);
        s.box(0.17, 3, 0.05, k * 3.6, 0.75, 1.98);
      });
      // the drones it carries
      s.paint('#24282d', { rough: 0.5, heat: 0.5 });
      for (const x of [1.7, 2.5, 5, 6.2]) s.box(0.55, 0.28, 0.85, k * x, 0.55, 0.45);
      s.paint('#ff2a4d', { glow: 2, heat: 0.8 });
      s.ball(0.11, k * 8.45, 0.95, 0.4, 8);
    });
    return s;
  }
  // loiterers and decoys share a delta; the decoy is cruder, unpainted, and has no charge in its nose (look closely)
  const real = type === 'loiterer';
  s.paint(real ? '#8b9196' : '#b5ab98', { rough: 0.62, heat: 0.4, grime: 3 });
  s.loft(
    [
      { z: -1.75, w: 0.24, h: 0.24 },
      { z: -0.8, w: 0.36, h: 0.34 },
      { z: 0.9, w: 0.32, h: 0.31 },
      { z: 1.75, w: 0.22, h: 0.21 },
      { z: 2.15, w: 0.07, h: 0.07 },
    ],
    16,
  );
  s.wing(
    [
      [-2.3, -1.55],
      [-2.3, -1.05],
      [-0.35, 1.35],
      [0.35, 1.35],
      [2.3, -1.05],
      [2.3, -1.55],
    ],
    0.16,
    -0.04,
  );
  s.both((k) => {
    s.at(
      k * 2.28,
      0,
      0,
      () =>
        s.wing(
          [
            [-0.55, -1.62],
            [0.6, -1.62],
            [0.45, -1.2],
            [-0.4, -1.05],
          ],
          0.07,
        ),
      0,
      0,
      Math.PI / 2,
    );
    s.paint(real ? '#4a5055' : '#8a8170', { rough: 0.7, heat: 0.4 });
    s.box(1.25, 0.05, 0.03, k * 1.35, 0.05, -1.35);
    s.paint(real ? '#8b9196' : '#b5ab98', { rough: 0.62, heat: 0.4, grime: 3 });
  });
  if (real) {
    s.paint('#26292d', { rough: 0.4, heat: 0.4 });
    s.loft(
      [
        { z: 1.5, w: 0.255, h: 0.245 },
        { z: 1.78, w: 0.22, h: 0.21 },
        { z: 2.2, w: 0.06, h: 0.06 },
      ],
      16,
    );
    s.paint('#ff2a4d', { glow: 1.6, heat: 0.7 });
    s.ball(0.07, 0, 0.36, -0.4, 8);
  }
  s.paint('#30343a', { rough: 0.4, metal: 0.6, heat: 1 });
  s.box(0.62, 0.26, 0.34, 0, 0, -1.85);
  s.paint('#5d452c', { rough: 0.6 });
  s.turning([0, 0, -2.08], -66, () => s.box(1.35, 0.13, 0.04, 0, 0, -2.08));
  return s;
}

/** A small quadcopter that hunts others. */
export function chaserShape(): Shape {
  const s = new Shape();
  s.paint('#e7ecef', { rough: 0.35, heat: 0.4, grime: 6 });
  s.loft(
    [
      { z: -0.6, w: 0.1, h: 0.1 },
      { z: 0, w: 0.2, h: 0.2 },
      { z: 0.55, w: 0.14, h: 0.14 },
      { z: 0.75, w: 0.03, h: 0.03 },
    ],
    12,
  );
  for (const [x, z] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ] as const) {
    s.paint('#22262b', { rough: 0.4, heat: 0.9 });
    s.bar([0, 0, z * 0.1], [x * 0.5, 0, z * 0.42], 0.035);
    s.turning([x * 0.5, 0.1, z * 0.42], 75, () => s.box(0.6, 0.02, 0.06, x * 0.5, 0.1, z * 0.42));
  }
  s.paint('#00f0ff', { glow: 2, heat: 1 });
  s.ball(0.06, 0, 0, -0.62, 8);
  return s;
}

/** The twin gun as its gunner sees it. The barrels are a mesh of their own, so they can kick. */
export function cannonShapes(): { mount: Shape; barrel: Shape } {
  const steel = { rough: 0.32, metal: 0.9, grime: 9 },
    olive = { rough: 0.72, metal: 0.05, grime: 5 };
  const b = new Shape();
  b.paint('#2a2d31', { ...steel, heat: 0.5 });
  b.tube(0.062, 0.05, 0.75, 2.55, 16);
  // cooling fins, the gas tube over the barrel, and a muzzle brake with ports
  b.paint('#33373c', { ...steel, heat: 0.7 });
  for (let i = 0; i < 9; i++) b.tube(0.088, 0.088, 0.95 + i * 0.085, 0.975 + i * 0.085, 16);
  b.paint('#1d2023', { ...steel, heat: 0.6 });
  b.at(0, 0.085, 0, () => b.tube(0.022, 0.022, 0.8, 1.95, 8));
  b.box(0.05, 0.1, 0.06, 0, 0.05, 1.95);
  b.tube(0.05, 0.085, 2.5, 2.6, 16);
  b.tube(0.085, 0.085, 2.6, 2.84, 16);
  b.paint('#08090a', { rough: 0.9 });
  for (const z of [2.65, 2.73, 2.8]) {
    b.box(0.176, 0.045, 0.03, 0, 0, z);
    b.box(0.045, 0.176, 0.03, 0, 0, z);
  }
  b.tube(0.045, 0.045, 2.8, 2.845, 12);

  const m = new Shape();
  m.both((k) => {
    const x = k * 0.55;
    // receiver: a rounded casing with ribs, a cover with its latch, cooling slots and bolts
    m.paint('#474f3b', olive);
    m.block(0.26, 0.25, 0.8, x, -0.5, 0.74);
    m.paint('#3b4231', olive);
    m.block(0.2, 0.06, 0.62, x, -0.365, 0.72);
    for (let i = 0; i < 5; i++) m.block(0.275, 0.26, 0.025, x, -0.5, 0.5 + i * 0.12);
    m.paint('#17191b', { rough: 0.8 });
    for (let i = 0; i < 6; i++) m.box(0.012, 0.09, 0.018, x - k * 0.131, -0.47, 0.8 + i * 0.045);
    m.paint('#2a2d31', steel);
    m.block(0.07, 0.03, 0.12, x, -0.325, 0.5);
    m.at(x, -0.45, 0, () => m.tube(0.105, 0.095, 1.1, 1.26, 18));
    m.bar([x - k * 0.13, -0.5, 0.6], [x - k * 0.2, -0.5, 0.6], 0.014, 8);
    m.ball(0.026, x - k * 0.2, -0.5, 0.6, 10);
    for (const z of [0.44, 0.68, 0.92]) for (const y of [-0.41, -0.6]) m.ball(0.011, x - k * 0.13, y, z, 6);
    m.paint('#c9b458', { rough: 0.7 });
    m.box(0.003, 0.035, 0.11, x - k * 0.1335, -0.555, 0.62);
    // the belt: brass, red tips, steel links
    m.at(k * 0.84, -0.41, 0.75, () => {
      for (let i = 0; i < 10; i++) {
        const u = i / 9,
          bx = k * (-0.15 + u * 0.3),
          by = 0.03 + Math.sin(u * 2.6) * 0.1 - u * 0.24;
        m.paint('#b08a3a', { rough: 0.22, metal: 1, grime: 9 });
        m.at(bx, by, 0, () => m.tube(0.018, 0.018, -0.17, 0.05, 10));
        m.paint('#8c2f22', { rough: 0.4, metal: 0.3 });
        m.at(bx, by, 0, () =>
          m.loft(
            [
              { z: 0.05, w: 0.018, h: 0.018 },
              { z: 0.1, w: 0.012, h: 0.012 },
              { z: 0.13, w: 0.003, h: 0.003 },
            ],
            10,
          ),
        );
        m.paint('#1d2023', steel);
        m.at(bx, by, 0, () => m.tube(0.022, 0.022, -0.06, -0.035, 10));
      }
    });
    m.paint('#414937', olive);
    m.block(0.3, 0.4, 0.56, k * 1.1, -0.84, 0.74);
    m.paint('#c9a227', { rough: 0.7 });
    m.box(0.304, 0.035, 0.18, k * 1.1, -0.72, 0.74);
    // slanted shield plates at each side
    m.paint('#4a523e', olive);
    m.at(k * 1.42, -0.72, 1.7, () => m.block(0.7, 0.78, 0.04), 0.15, k * -0.4, 0);
    m.paint('#2a2d31', steel);
    for (const [bx, y] of [
      [-0.28, 0.32],
      [0.28, 0.32],
      [-0.28, -0.32],
      [0.28, -0.32],
      [0, 0.32],
    ])
      m.at(k * 1.42, -0.72, 1.7, () => m.ball(0.016, bx, y, -0.022, 8), 0.15, k * -0.4, 0);
  });
  // the cradle between the guns, its elevating arc, and the open sight
  m.paint('#343a2c', olive);
  m.at(0, -0.72, 0.95, () => m.tube(0.075, 0.075, -0.62, 0.62, 16), 0, Math.PI / 2);
  m.block(0.15, 0.24, 0.24, 0, -0.62, 0.95);
  m.paint('#1d2023', steel);
  for (const k of [-1, 1]) m.bar([k * 0.055, -0.52, 0.98], [k * 0.055, -0.27, 1.05], 0.006);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2,
      c = ((i + 1) / 20) * Math.PI * 2;
    m.bar(
      [Math.cos(a) * 0.075, -0.2 + Math.sin(a) * 0.075, 1.05],
      [Math.cos(c) * 0.075, -0.2 + Math.sin(c) * 0.075, 1.05],
      0.005,
      5,
    );
  }
  m.paint('#05d5aa', { glow: 1.2 });
  m.ball(0.007, 0, -0.2, 1.05, 8);
  return { mount: m, barrel: b };
}

/** The three hand-held tools against drones, as held at the lower right. */
export function toolShape(tool: 'jammer' | 'net' | 'interceptor'): Shape {
  const s = new Shape(),
    body = { rough: 0.55, grime: 9 };
  if (tool === 'interceptor') {
    // a rugged tablet in two gloves
    s.paint('#2c3036', body);
    s.box(0.46, 0.3, 0.035, 0, 0.02, 0.2, 0.35);
    s.paint('#0b4a55', { rough: 0.1, glow: 0.8 });
    s.box(0.39, 0.23, 0.01, 0, 0.026, 0.182, 0.35);
    s.paint('#7df3ff', { glow: 0.8 });
    for (const y of [-0.05, 0.03, 0.09]) s.box(0.3, 0.004, 0.006, 0, y, 0.172 + y * 0.35, 0.35);
    s.paint('#3d4236', { rough: 0.9, grime: 14 });
    s.both((k) => {
      s.ball(0.075, k * 0.25, -0.05, 0.15, 10, 1.3);
      s.box(0.05, 0.06, 0.12, k * 0.21, 0.03, 0.14);
      s.bar([k * 0.27, -0.1, 0.1], [k * 0.4, -0.42, -0.3], 0.06, 10);
    });
    return s;
  }
  const net = tool === 'net';
  s.paint(net ? '#4d5540' : '#23272c', body);
  s.loft(
    [
      { z: -0.55, w: 0.045, h: 0.09, y: -0.03, pow: 5 },
      { z: -0.2, w: 0.05, h: 0.075, pow: 5 },
      { z: 0.25, w: 0.055, h: 0.07, pow: 5 },
    ],
    16,
  );
  s.paint('#15171a', { rough: 0.8, grime: 14 });
  s.box(0.05, 0.19, 0.075, 0, -0.14, -0.12, 0.3);
  s.box(0.045, 0.12, 0.05, 0, -0.11, 0.18, -0.1);
  if (net) {
    s.paint('#2b2f33', { rough: 0.35, metal: 0.7, grime: 8 });
    s.tube(0.115, 0.115, 0.05, 0.62, 18);
    s.paint('#c9a227', { rough: 0.5 });
    s.tube(0.121, 0.121, 0.54, 0.57, 18);
    s.paint('#050607', { rough: 1 });
    s.tube(0.095, 0.095, 0.6, 0.625, 18);
  } else {
    // a fan of flat aerials on a long arm
    s.paint('#2f343a', body);
    s.box(0.36, 0.05, 0.2, 0, 0.02, 0.36);
    s.paint('#c3c9ce', { rough: 0.3, metal: 0.8 });
    for (let i = -2; i <= 2; i++) s.bar([i * 0.07, 0.03, 0.42], [i * 0.085, 0.03, 0.86 - Math.abs(i) * 0.06], 0.008, 6);
    s.paint('#2f343a', body);
    s.box(0.42, 0.016, 0.03, 0, 0.03, 0.62);
    s.paint('#00f0ff', { glow: 1.6 });
    s.box(0.05, 0.012, 0.02, 0, 0.082, -0.05);
    s.paint('#15171a', { rough: 0.5, metal: 0.4 });
    s.at(0, 0.13, 0.02, () => s.tube(0.028, 0.034, -0.12, 0.14, 12));
  }
  s.paint('#3d4236', { rough: 0.9, grime: 14 });
  s.ball(0.06, 0.01, -0.12, -0.12, 10, 1.25);
  s.ball(0.055, -0.01, -0.09, 0.18, 10, 1.1);
  s.bar([0.02, -0.16, -0.16], [0.16, -0.5, -0.6], 0.058, 10);
  s.bar([-0.02, -0.12, 0.16], [-0.34, -0.45, -0.35], 0.054, 10);
  return s;
}

/** The gun post itself: sandbags, and behind them the radar, a cabin and stores that the gunner is there for. */
export function postShape(site: 'outpost' | 'mountain' | 'rooftop'): Shape {
  const s = new Shape(),
    roof = site === 'rooftop';
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  s.paint('#5b5a54', { rough: 0.85, grime: 1.5 });
  s.post(4.6, 4.5, 0, 0, -0.4, 0.55, 24);
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 22; i++) {
      const a = ((i + (row % 2) * 0.5) / 22) * Math.PI * 2,
        r = 5.7 - row * 0.08;
      s.paint(['#8d7c5c', '#9a8866', '#7f7154'][(i + row) % 3], { rough: 0.98, grime: 10 });
      s.at(
        Math.sin(a) * r,
        0.2 + row * 0.33,
        Math.cos(a) * r,
        () => {
          const w = 0.19 + rnd() * 0.03;
          s.loft(
            [
              { z: -0.84, w: 0.08, h: 0.05 },
              { z: -0.66, w: w + 0.06, h: w - 0.02, pow: 3 },
              { z: 0, w: w + 0.1, h: w, pow: 3 },
              { z: 0.66, w: w + 0.06, h: w - 0.02, pow: 3 },
              { z: 0.84, w: 0.08, h: 0.05 },
            ],
            10,
          );
        },
        0,
        a + Math.PI / 2 + rnd() * 0.12,
        0,
      );
    }
  const olive = { rough: 0.75, grime: 2 };
  // a cabin with ribs, a door and an air conditioner
  s.paint(roof ? '#8b8f92' : '#5a6049', olive);
  s.box(6.2, 2.6, 2.5, -11, 1.5, -10);
  s.paint(roof ? '#7c8083' : '#50563f', olive);
  for (let i = 0; i < 13; i++) s.box(0.09, 2.4, 2.58, -13.9 + i * 0.48, 1.5, -10);
  s.paint('#3b4030', olive);
  s.box(0.95, 1.95, 0.06, -9.2, 1.3, -8.72);
  s.paint('#a7adb1', { rough: 0.5, metal: 0.3 });
  s.box(1.1, 0.8, 0.5, -12.3, 1.9, -8.5);
  s.paint('#ffb347', { glow: 1.2 });
  s.box(0.24, 0.12, 0.08, -9.2, 2.5, -8.68);
  // crates and drums
  for (const [x, z, t] of [
    [-6.8, -8.4, 0.3],
    [-6.6, -9.9, 0.1],
    [8.2, -5.8, 0.6],
  ]) {
    s.paint('#59603f', olive);
    s.box(1.3, 0.62, 0.7, x, 0.4, z, 0, t);
    s.paint('#d8c98c', { rough: 0.9 });
    s.box(0.6, 0.12, 0.71, x, 0.45, z, 0, t);
  }
  for (const [x, z] of [
    [7.6, -8],
    [8.3, -8.5],
    [7.7, -8.9],
  ]) {
    s.paint('#46503c', { rough: 0.5, metal: 0.3, grime: 4 });
    s.post(0.3, 0.3, x, z, 0, 0.9, 14);
  }
  // the lattice mast the radar turns on
  s.paint('#6d757c', { rough: 0.5, metal: 0.5, grime: 4 });
  for (const [x, z] of [
    [-0.8, -0.8],
    [0.8, -0.8],
    [0.8, 0.8],
    [-0.8, 0.8],
  ])
    s.bar([12 + x, 0, -10 + z], [12 + x * 0.4, 8, -10 + z * 0.4], 0.06);
  for (let y = 0; y < 8; y += 1.6) {
    const k = 0.8 - (y / 8) * 0.48,
      k2 = 0.8 - ((y + 1.6) / 8) * 0.48;
    for (const t of [0, 1, 2, 3]) {
      const c = (q: number, r: number) =>
        [
          [-r, -r],
          [r, -r],
          [r, r],
          [-r, r],
        ][(t + q) % 4];
      const [a, b] = [c(0, k), c(1, k2)];
      s.bar([12 + a[0], y, -10 + a[1]], [12 + b[0], y + 1.6, -10 + b[1]], 0.028, 5);
    }
  }
  s.post(0.5, 0.5, 12, -10, 8, 8.5, 14);
  if (!roof) {
    // aerials with stays
    s.paint('#3a3f45', { rough: 0.5, metal: 0.5 });
    s.post(0.06, 0.03, -16, -13, 0, 11);
    for (const a of [0, 2.1, 4.2]) s.bar([-16, 8, -13], [-16 + Math.sin(a) * 5, 0, -13 + Math.cos(a) * 5], 0.012, 4);
  } else {
    s.paint('#8f8d87', { rough: 0.9, grime: 1 });
    for (const [x, z, w, d] of [
      [0, 27.6, 56, 0.6],
      [0, -27.6, 56, 0.6],
      [27.6, 0, 0.6, 56],
      [-27.6, 0, 0.6, 56],
    ])
      s.box(w, 1.1, d, x, 0.55, z);
    s.paint('#a7adb1', { rough: 0.4, metal: 0.5, grime: 3 });
    for (const [x, z] of [
      [17, 13],
      [-18, 15],
      [21, -3],
    ]) {
      s.box(4.6, 1.9, 3, x, 1.1, z);
      s.paint('#1e2226', { rough: 0.7 });
      for (const o of [-1.1, 1.1]) s.post(0.8, 0.8, x + o, z, 2.05, 2.2, 16);
      s.paint('#a7adb1', { rough: 0.4, metal: 0.5, grime: 3 });
    }
    s.at(-14, 1, 20, () => s.tube(0.35, 0.35, 0, 30, 12), 0, Math.PI / 2);
    s.paint('#22252a', { rough: 0.8 });
    for (const [x, z] of [
      [-20, -4],
      [-20, -1.6],
    ])
      s.post(1.05, 1.05, x, z, 0.3, 2.6, 16);
  }
  s.paint('#ff3b30', { glow: 2.4, heat: 0.4 });
  s.ball(0.14, 12, 11.3, -10, 8);
  return s;
}
/** The aerial on top of the mast. It turns, so it is a mesh of its own. */
export function dishShape(): Shape {
  const s = new Shape();
  s.paint('#c9ced1', { rough: 0.45, metal: 0.2, grime: 2 });
  s.box(5.2, 2.1, 0.14, 0, 0.2, 0.3, -0.12);
  s.paint('#8d949a', { rough: 0.5, metal: 0.4, grime: 3 });
  for (let i = -5; i <= 5; i++) s.box(0.06, 2.1, 0.12, i * 0.49, 0.2, 0.18, -0.12);
  s.box(5.2, 0.1, 0.16, 0, 0.2, 0.16, -0.12);
  s.box(0.5, 0.9, 0.9, 0, -0.4, -0.1);
  s.paint('#6d757c', { rough: 0.5, metal: 0.5 });
  s.bar([0, -0.3, 0.3], [0, -0.7, 1.7], 0.05);
  s.box(1.6, 0.16, 0.2, 0, -0.7, 1.7);
  return s;
}

/** A strike jet of the made-up Red Force, or the player's own from outside. */
export function jetShape(red: boolean, body = true): Shape {
  const s = new Shape(),
    skin = red ? '#566068' : '#8f9aa3',
    dark = red ? '#3a434a' : '#6f7a84',
    p = { rough: 0.5, metal: 0.15, heat: 0.45, grime: 0.7 };
  s.paint(skin, p);
  if (body) {
    s.loft(
      [
        { z: 9.2, w: 0.05, h: 0.05, y: -0.1 },
        { z: 7.6, w: 0.42, h: 0.4, y: -0.02 },
        { z: 5, w: 0.75, h: 0.82, y: 0.1 },
        { z: 2, w: 1.15, h: 0.95, y: 0.05, pow: 2.6 },
        { z: -3, w: 1.35, h: 0.82, pow: 3 },
        { z: -6.6, w: 1.15, h: 0.62, pow: 3 },
      ],
      24,
    );
    s.paint('#10202a', { rough: 0.05, metal: 0.7, heat: 0.3 });
    s.loft(
      [
        { z: 6.4, w: 0.08, h: 0.08, y: 0.55 },
        { z: 5.4, w: 0.48, h: 0.6, y: 0.72 },
        { z: 3.8, w: 0.52, h: 0.62, y: 0.82 },
        { z: 2.3, w: 0.2, h: 0.2, y: 0.88 },
      ],
      16,
    );
  }
  s.paint(skin, p);
  s.wing(
    [
      [-5.4, -4.4],
      [-5.4, -3.1],
      [-1.2, 2.6],
      [1.2, 2.6],
      [5.4, -3.1],
      [5.4, -4.4],
      [1, -4.9],
      [-1, -4.9],
    ],
    0.22,
    -0.05,
  );
  s.both((k) => {
    s.wing(
      [
        [k * 1.1, -8],
        [k * 3.3, -8.4],
        [k * 3.4, -7.6],
        [k * 1.1, -5.7],
      ],
      0.13,
    );
    s.paint(dark, p);
    s.at(
      k * 1.15,
      0.4,
      0,
      () =>
        s.wing(
          [
            [0, -7.8],
            [2.7, -8.3],
            [2.7, -7.4],
            [0, -4.6],
          ],
          0.13,
        ),
      0,
      0,
      k > 0 ? Math.PI / 2 - 0.32 : Math.PI / 2 + 0.32,
    );
    s.at(k * 1.18, -0.38, 0, () =>
      s.loft(
        [
          { z: 3.1, w: 0.44, h: 0.52, pow: 5 },
          { z: -2.5, w: 0.5, h: 0.48, pow: 4 },
        ],
        14,
      ),
    );
    s.paint('#060708', { rough: 1 });
    s.at(k * 1.18, -0.38, 0, () =>
      s.loft(
        [
          { z: 3.13, w: 0.37, h: 0.45, pow: 5 },
          { z: 3.0, w: 0.37, h: 0.45, pow: 5 },
        ],
        14,
      ),
    );
    // nozzles, hot inside
    s.paint('#4a4541', { rough: 0.35, metal: 0.9, heat: 1, grime: 3 });
    s.at(k * 0.62, 0, 0, () => s.tube(0.42, 0.56, -7.9, -6.4, 18, false));
    s.paint('#ff7a2e', { glow: 0.9, heat: 1 });
    s.at(k * 0.62, 0, 0, () => s.tube(0.3, 0.3, -7.45, -7.4, 18));
    // missiles on the rails
    s.paint('#d6dadd', { rough: 0.4, heat: 0.4 });
    for (const x of [3.1, 4.5])
      s.at(k * x, -0.42, -2, () =>
        s.loft(
          [
            { z: -1.5, w: 0.09, h: 0.09 },
            { z: 1.2, w: 0.09, h: 0.09 },
            { z: 1.55, w: 0.01, h: 0.01 },
          ],
          10,
        ),
      );
    if (red) {
      s.paint('#c2273a', { rough: 0.5 });
      s.box(1.1, 0.24, 0.45, k * 4.6, -0.05, -3.6);
    }
    s.paint(skin, p);
  });
  return s;
}

/** A winged missile that hugs the ground. */
export function cruiseShape(decoy = false): Shape {
  const s = new Shape();
  s.paint(decoy ? '#a69b86' : '#6f7a72', { rough: 0.55, heat: 0.5, grime: 1.5 });
  s.loft(
    [
      { z: -3, w: 0.22, h: 0.22 },
      { z: -2.2, w: 0.33, h: 0.33 },
      { z: 2.1, w: 0.33, h: 0.33 },
      { z: 2.8, w: 0.2, h: 0.2 },
      { z: 3.1, w: 0.03, h: 0.03 },
    ],
    18,
  );
  s.wing(
    [
      [-1.9, -0.35],
      [-1.9, 0.05],
      [0, 0.45],
      [1.9, 0.05],
      [1.9, -0.35],
      [0, -0.1],
    ],
    0.08,
    0.1,
  );
  s.wing(
    [
      [-0.95, -2.8],
      [-0.95, -2.5],
      [0, -2.1],
      [0.95, -2.5],
      [0.95, -2.8],
    ],
    0.06,
  );
  s.at(
    0,
    0,
    0,
    () =>
      s.wing(
        [
          [0, -2.9],
          [0.95, -2.85],
          [0.95, -2.5],
          [0, -2.1],
        ],
        0.06,
      ),
    0,
    0,
    Math.PI / 2,
  );
  s.paint('#2a2e2b', { rough: 0.8 });
  s.box(0.34, 0.26, 0.8, 0, -0.38, -1.2);
  if (!decoy) {
    s.paint('#c2273a', { rough: 0.5 });
    s.tube(0.336, 0.336, 1.4, 1.62, 18, false);
  }
  s.paint('#ff8a3c', { glow: 1.2, heat: 1 });
  s.tube(0.15, 0.15, -3.05, -3, 12);
  return s;
}

/** An air-to-air missile. */
export function missileShape(): Shape {
  const s = new Shape();
  s.paint('#dfe3e6', { rough: 0.4, heat: 0.7, grime: 2 });
  s.loft(
    [
      { z: -1.7, w: 0.1, h: 0.1 },
      { z: 1.4, w: 0.1, h: 0.1 },
      { z: 1.8, w: 0.015, h: 0.015 },
    ],
    12,
  );
  for (const a of [0.785, 2.356]) {
    s.at(
      0,
      0,
      0,
      () =>
        s.wing(
          [
            [-0.42, -1.65],
            [-0.42, -1.4],
            [0, -1.05],
            [0.42, -1.4],
            [0.42, -1.65],
          ],
          0.03,
        ),
      0,
      0,
      a,
    );
    s.at(
      0,
      0,
      0,
      () =>
        s.wing(
          [
            [-0.3, 0.5],
            [0, 0.85],
            [0.3, 0.5],
          ],
          0.03,
        ),
      0,
      0,
      a,
    );
  }
  s.paint('#e0b01e', { rough: 0.5 });
  s.tube(0.103, 0.103, 0.1, 0.2, 12, false);
  s.paint('#ffb060', { glow: 3, heat: 1 });
  s.tube(0.07, 0.07, -1.74, -1.7, 10);
  return s;
}
