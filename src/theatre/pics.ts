// The pictures of everything that stands or flies on the map. They are renders of simple 3D models made for this game
// (tools/pictures), seen from the angle at which the map is tilted. list.json says how the frames lie in each file.
import type { ThreatType, UnitType } from './sim';
import list from './pics/list.json';

export interface Info {
  /** size of one frame, and how many there are, in rows of at most four */
  w: number;
  h: number;
  n: number;
  /** where the asset touches the ground */
  ax: number;
  ay: number;
  /** metres that a pixel shows */
  m: number;
  /** where it begins in the sheet that it shares with others */
  x?: number;
}
const INFO = list as Record<string, Info | undefined>;
const URLS = import.meta.glob<string>('./pics/*.webp', { eager: true, query: '?url', import: 'default' });
const COLUMNS = 4;

export const infoOf = (name: string): Info | undefined => INFO[name];
const urlOf = (name: string): string | undefined => URLS[`./pics/${name}.webp`];

const images = new Map<string, HTMLImageElement>();
/** The picture file, or null while it is on its way: asking for it starts the download. */
export function imageOf(name: string): HTMLImageElement | null {
  let im = images.get(name);
  if (!im) {
    const url = urlOf(name);
    if (!url) return null;
    im = new Image();
    im.decoding = 'async';
    im.src = url;
    // one that failed is asked for again later, not at every frame
    im.addEventListener('error', () => setTimeout(() => images.delete(name), 5000));
    images.set(name, im);
  }
  return im.complete && im.naturalWidth ? im : null;
}
/** Where a frame lies in its file. */
export function frameOf(name: string, frame: number): [x: number, y: number, w: number, h: number] {
  const { w, h, n, x = 0 } = INFO[name]!,
    cols = Math.min(COLUMNS, n);
  return [x + (frame % cols) * w, Math.floor(frame / cols) * h, w, h];
}

/** Shows one frame as the background of an element, whose width the style sheet gives. */
export function showPicture(el: HTMLElement, name: string, frame = 0): void {
  const i = INFO[name],
    url = urlOf(name);
  if (!i || !url) return;
  const cols = Math.min(COLUMNS, i.n),
    rows = Math.ceil(i.n / cols),
    part = (at: number, of: number) => (of > 1 ? `${(at / (of - 1)) * 100}%` : '0%');
  el.style.backgroundImage = `url("${url}")`;
  el.style.aspectRatio = `${i.w} / ${i.h}`;
  el.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
  el.style.backgroundPosition = `${part(frame % cols, cols)} ${part(Math.floor(frame / cols), rows)}`;
}
/** The picture on the card of a unit, or of a kind of raider. */
export const cardOf = (type: UnitType | ThreatType): string => (`card-${type}` in INFO ? `card-${type}` : type);
