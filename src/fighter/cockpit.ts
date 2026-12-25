// The cockpit as the pilot sees it, with the eye at the origin. Metres; it is drawn ten times larger around the eye,
// which looks the same and leaves the depth buffer for the world outside.
import { Shape } from '../world3d/shape';

export function cockpitShape(): Shape {
  const s = new Shape(),
    black = { rough: 0.85, grime: 12 },
    panel = { rough: 0.7, grime: 16 },
    frame = { rough: 0.45, metal: 0.35, grime: 7 };

  // the coaming over the instruments: a padded hood that falls away to both sides
  s.paint('#1a1c1f', { rough: 0.97, grime: 22 });
  s.loft(
    [
      { z: 0.6, w: 0.4, h: 0.06, y: -0.29, pow: 4 },
      { z: 0.66, w: 0.47, h: 0.085, y: -0.275, pow: 3.4 },
      { z: 0.86, w: 0.5, h: 0.09, y: -0.265, pow: 3 },
      { z: 1.12, w: 0.44, h: 0.07, y: -0.27, pow: 3 },
      { z: 1.3, w: 0.32, h: 0.04, y: -0.29 },
    ],
    40,
  );
  // instrument panel, leaning away from the pilot
  s.paint('#26292d', panel);
  s.at(0, -0.465, 0.665, () => s.block(0.86, 0.42, 0.05), -0.16);
  s.paint('#1c1f22', panel);
  s.at(
    0,
    -0.465,
    0.665,
    () => {
      // frames of the three screens with their soft keys
      for (const x of [-0.255, 0, 0.255]) {
        s.paint('#141618', panel);
        s.block(0.232, 0.244, 0.02, x, 0.03, -0.032);
        s.paint('#3a3f45', panel);
        for (let i = -2; i <= 2; i++) {
          for (const k of [-1, 1]) {
            s.block(0.016, 0.009, 0.01, x + i * 0.037, 0.03 + k * 0.1135, -0.044);
            s.block(0.009, 0.016, 0.01, x + k * 0.1075, 0.03 + i * 0.037, -0.044);
          }
        }
        s.paint('#7e868d', { rough: 0.35, metal: 0.8 });
        for (const [a, b] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ])
          s.ball(0.0035, x + a * 0.109, 0.03 + b * 0.115, -0.043, 6);
      }
      // round standby dials and a row of switches below
      for (const [x, r] of [
        [-0.33, 0.032],
        [-0.25, 0.032],
        [0.25, 0.032],
        [0.33, 0.032],
      ]) {
        s.paint('#0c0d0f', { rough: 0.25, metal: 0.4 });
        s.at(x, -0.145, -0.03, () => s.tube(r, r, -0.012, 0.01, 20));
        s.paint('#d8dcdf', { rough: 0.6, glow: 0.12 });
        s.box(0.003, r * 0.75, 0.002, x + 0.006, -0.135, -0.0435, 0, 0, 0.5 + x * 6);
      }
      s.paint('#a8aeb3', { rough: 0.3, metal: 0.9 });
      for (let i = -4; i <= 4; i++)
        s.bar([i * 0.038, -0.15, -0.026], [i * 0.038, -0.142 + (i % 2) * 0.012, -0.055], 0.0035, 6);
    },
    -0.16,
  );
  // the pedestal and the floor, seen on upright screens and when looking down
  s.paint('#17191c', { rough: 0.95, grime: 14 });
  s.block(0.92, 0.75, 0.05, 0, -1.02, 0.78);
  s.paint('#22252a', panel);
  s.block(0.3, 0.6, 0.12, 0, -0.98, 0.7);
  s.paint('#101214', { rough: 0.95, grime: 9 });
  s.block(1.1, 0.06, 1.7, 0, -1.32, -0.05);
  // the up-front panel under the head-up display
  s.paint('#1b1d20', panel);
  s.block(0.19, 0.075, 0.05, 0, -0.262, 0.6, 0.35);
  s.paint('#05d5aa', { glow: 0.55 });
  s.box(0.12, 0.011, 0.002, 0, -0.243, 0.5815, 0.35);
  s.paint('#3b4046', panel);
  for (let i = -3; i <= 3; i++)
    for (const y of [-0.262, -0.28]) s.block(0.017, 0.012, 0.008, i * 0.023, y, 0.573 - (y + 0.262) * 0.35, 0.35);

  // head-up display: the projector, two struts and the edge of its glass
  s.paint('#121416', black);
  s.block(0.17, 0.05, 0.2, 0, -0.198, 0.74);
  s.paint('#2c3035', frame);
  for (const k of [-1, 1]) {
    s.bar([k * 0.102, -0.185, 0.68], [k * 0.108, 0.085, 0.77], 0.0048, 8);
    s.bar([k * 0.108, 0.085, 0.77], [k * 0.085, 0.1, 0.775], 0.0042, 8);
  }
  s.bar([-0.085, 0.1, 0.775], [0.085, 0.1, 0.775], 0.0042, 8);

  // windscreen arch and canopy rails
  s.paint('#30353a', frame);
  const arch = (z: number, w: number, h: number, r: number, lean: number) => {
    let last: [number, number, number] | null = null;
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI,
        p: [number, number, number] = [Math.cos(a) * w, -0.27 + Math.sin(a) * h, z - Math.sin(a) * lean];
      if (last) s.bar(last, p, r, 8);
      last = p;
    }
  };
  arch(0.98, 0.53, 0.83, 0.021, 0.3);
  s.paint('#17191b', { rough: 0.9 });
  arch(0.955, 0.518, 0.815, 0.012, 0.3); // the seal
  s.paint('#30353a', frame);
  for (const k of [-1, 1]) {
    s.at(k * 0.5, -0.29, 0, () => s.block(0.1, 0.06, 2.2, 0, 0, -0.12));
    s.bar([k * 0.53, -0.27, 0.98], [k * 0.2, -0.32, 1.85], 0.02, 8);
    // handles, a compass, lights along the arch
    s.paint('#c9a227', { rough: 0.5 });
    s.bar([k * 0.455, -0.25, 0.25], [k * 0.455, -0.25, 0.42], 0.007, 8);
    s.paint('#30353a', frame);
    // side consoles
    s.paint('#22252a', panel);
    s.block(0.22, 0.05, 1.1, k * 0.4, -0.6, 0.05);
    for (let i = 0; i < 9; i++) {
      s.paint(i % 4 === 2 ? '#7a2222' : '#3b4046', panel);
      s.block(0.03, 0.02, 0.022, k * (0.36 + (i % 3) * 0.045), -0.565, 0.42 - Math.floor(i / 3) * 0.08);
    }
    s.paint('#30353a', frame);
  }
  arch(-0.62, 0.55, 0.86, 0.024, 0.06);
  // the seat's head box, seen when looking back
  s.paint('#1f2225', { rough: 0.95, grime: 9 });
  s.block(0.34, 0.5, 0.16, 0, -0.12, -0.42);
  s.paint('#c9a227', { rough: 0.7 });
  for (let i = 0; i < 4; i++) s.box(0.04, 0.012, 0.005, -0.09 + i * 0.06, 0.1, -0.337, 0, 0, 0.7);
  // own nose, falling away in front, with its probe
  s.paint('#7f8992', { rough: 0.5, metal: 0.1, grime: 1.2 });
  s.loft(
    [
      { z: 1.2, w: 0.52, h: 0.34, y: -0.62 },
      { z: 2.4, w: 0.47, h: 0.36, y: -0.68 },
      { z: 4, w: 0.27, h: 0.24, y: -0.78 },
      { z: 5.1, w: 0.04, h: 0.04, y: -0.86 },
    ],
    24,
  );
  s.bar([0, -0.86, 5], [0, -0.87, 5.9], 0.014, 6);
  return s;
}

/** Stick and throttle, each a mesh of its own so that they follow the pilot's hands. */
export function stickShape(): Shape {
  const s = new Shape();
  s.paint('#141618', { rough: 0.7, grime: 14 });
  s.post(0.016, 0.016, 0, 0, 0, 0.2, 10);
  s.loft(
    [
      { z: -0.03, w: 0.02, h: 0.05, y: 0.25 },
      { z: 0, w: 0.026, h: 0.066, y: 0.25 },
      { z: 0.03, w: 0.02, h: 0.05, y: 0.25 },
    ],
    14,
  );
  s.paint('#b3202e', { rough: 0.4 });
  s.ball(0.009, 0.004, 0.318, -0.008, 8);
  s.paint('#5a5f64', { rough: 0.5 });
  s.box(0.014, 0.026, 0.008, 0, 0.27, 0.032);
  s.paint('#3f4637', { rough: 0.95, grime: 18 });
  s.loft(
    [
      { z: -0.05, w: 0.035, h: 0.04, y: 0.235 },
      { z: 0, w: 0.05, h: 0.048, y: 0.235 },
      { z: 0.045, w: 0.034, h: 0.036, y: 0.24 },
    ],
    14,
  );
  s.bar([0.02, 0.2, -0.03], [0.14, 0.02, -0.4], 0.04, 12);
  return s;
}
