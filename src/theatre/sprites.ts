// The pictures as they are drawn on the map: in the light of the raid, tinted, with a glow, and at a place on the
// screen. Every variant is prepared once and kept
// for as long as that light lasts.
import { frameOf, imageOf, infoOf } from './pics';
import type { Light } from './relief';

/** What happened to it: a wreck, a damaged city (1 to 3), or a unit that is only being placed. */
export type Look = '' | 'wreck' | 'hurt1' | 'hurt2' | 'hurt3' | 'yes' | 'no';
const PAD = 8; // room for the glow

const LIGHTS: Record<Light, string | null> = { day: null, dusk: '#ffcfb0', night: '#5b76a8' };
const LOOKS: Partial<Record<Look, string>> = {
  wreck: '#5a4c44',
  hurt1: '#d8c7b8',
  hurt2: '#a8958a',
  hurt3: '#6a5c56',
};
const kept = new Map<string, HTMLCanvasElement>();
let lit: Light = 'day'; // the light they were made for

/** One frame, ready to draw; null while its file is still on the way. */
function prepared(name: string, frame: number, light: Light, look: Look, glow: string): HTMLCanvasElement | null {
  if (light !== lit) {
    // the next raid comes at another hour: those of the last one would only take up memory
    kept.clear();
    lit = light;
  }
  const key = `${name} ${frame} ${look} ${glow}`,
    old = kept.get(key);
  if (old) return old;
  const im = imageOf(name.startsWith('prop-') ? 'props' : name), // they share a file
    info = infoOf(name);
  if (!im || !info) return null;
  const [sx, sy, w, h] = frameOf(name, frame),
    c = document.createElement('canvas');
  c.width = w + PAD * 2;
  c.height = h + PAD * 2;
  const g = c.getContext('2d')!,
    draw = (f = frame) => {
      const [x, y] = f === frame ? [sx, sy] : frameOf(name, f);
      g.drawImage(im, x, y, w, h, PAD, PAD, w, h);
    };
  draw();
  const tint = (colour: string, how: GlobalCompositeOperation) => {
    g.globalCompositeOperation = how;
    g.fillStyle = colour;
    g.fillRect(0, 0, c.width, c.height);
  };
  // trees and villages are background: a little darker, so that units stand out
  const tints = [LIGHTS[light], LOOKS[look], name.startsWith('prop-') ? '#c9c8b4' : null].filter((x) => x);
  if (tints.length) {
    // on black, or the colour would fill the shadows, which are half transparent
    tint('#000', 'destination-over');
    for (const m of tints) tint(m!, 'multiply');
    g.globalCompositeOperation = 'destination-in';
    draw();
  }
  if (look === 'yes') tint('#3df5c84d', 'source-atop');
  if (look === 'no') tint('#ff2a6d99', 'source-atop');
  // the last frame of a city holds its lit windows
  if (name.startsWith('city-') && light !== 'day' && look !== 'hurt3') {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = light === 'night' ? 1 : 0.55;
    draw(info.n - 1);
    g.globalAlpha = 1;
  }
  if (glow) {
    // under the picture, twice, or it would be too faint on bright ground
    g.globalCompositeOperation = 'destination-over';
    g.shadowColor = glow;
    g.shadowBlur = PAD;
    draw();
    draw();
  }
  if (kept.size > 900) kept.clear();
  kept.set(key, c);
  return c;
}

export interface Put {
  frame?: number;
  light?: Light;
  look?: Look;
  glow?: string;
  alpha?: number;
  /** turned on the screen, in radians; only for pictures with a single frame */
  turn?: number;
}
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** Draws a picture so that it stands at a point of the screen, `width` pixels wide; returns where it lies. */
export function put(
  g: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  width: number,
  { frame = 0, light = 'day', look = '', glow = '', alpha = 1, turn = 0 }: Put = {},
): Box | null {
  const c = prepared(name, frame, light, look, glow),
    info = infoOf(name);
  if (!c || !info) return null;
  const k = width / info.w,
    ax = (info.ax + PAD) * k,
    ay = (info.ay + PAD) * k;
  g.globalAlpha = alpha;
  if (turn) {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.drawImage(c, -ax, -ay, c.width * k, c.height * k);
    g.restore();
  } else g.drawImage(c, x - ax, y - ay, c.width * k, c.height * k);
  g.globalAlpha = 1;
  return { x0: x - info.ax * k, y0: y - info.ay * k, x1: x + (info.w - info.ax) * k, y1: y + (info.h - info.ay) * k };
}
