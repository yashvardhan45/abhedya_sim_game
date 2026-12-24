// Gives the jsdom tests the real page markup and a no-op 2D canvas (jsdom has no canvas).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const html = readFileSync(resolve(__dirname, '../index.html'), 'utf-8');
const body = html.slice(html.indexOf('<body'), html.lastIndexOf('</body>'));
document.body.innerHTML = body.slice(body.indexOf('>') + 1).replace(/<script[\s\S]*?<\/script>/g, '');

const noop = () => {};
const ctx = new Proxy({} as Record<string | symbol, unknown>, {
  get(t, p) {
    if (p in t) return t[p];
    if (p === 'measureText') return () => ({ width: 10 });
    if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop: noop });
    return noop;
  },
  set(t, p, v) {
    t[p] = v;
    return true;
  },
});
HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as HTMLCanvasElement['getContext'];
window.requestAnimationFrame = (() => 0) as typeof requestAnimationFrame;
window.scrollTo = (() => {}) as typeof window.scrollTo; // jsdom only logs 'not implemented'
window.matchMedia = ((q: string) => ({
  matches: false,
  media: q,
  addEventListener: noop,
  removeEventListener: noop,
})) as unknown as typeof matchMedia;
