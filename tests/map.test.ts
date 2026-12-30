// The tilted map: the arithmetic between the ground and the screen, and a picture for everything that is drawn.
import { existsSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { FIELD, HIGH, groundAt, heightAt, seenAt, setField } from '../src/theatre/tilt';
import { cardOf, infoOf } from '../src/theatre/pics';
import { scenery } from '../src/theatre/scenery';
import { THREATS, UNIT_TYPES, type ThreatType } from '../src/theatre/sim';
import { PLACES, dist, onLand } from '../src/theatre/world';

afterEach(() => setField(null));

/** One smooth hill in the middle of the field. */
function hill(): { x: number; y: number } {
  const { n, s, x, y } = FIELD,
    f = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      f[j * n + i] = Math.round(200 * Math.exp(-(((i - n / 2) / 40) ** 2) - ((j - n / 2) / 40) ** 2));
  setField(f);
  return { x: x + s / 2, y: y + s / 2 };
}

describe('the tilted map', () => {
  it('finds the ground under the pointer again', () => {
    for (const p of [
      { x: 100, y: 200 },
      { x: 400, y: 50 },
    ])
      expect(dist(groundAt(p.x, seenAt(p)), p)).toBeLessThan(1e-6);
    const top = hill();
    expect(heightAt(top)).toBeCloseTo((200 / 255) * HIGH, 1);
    // on the side that faces the player, every place can be seen and found
    for (let d = 0; d < 80; d += 4) {
      const p = { x: top.x + 6, y: top.y + d };
      expect(dist(groundAt(p.x, seenAt(p)), p), `${d} south of the top`).toBeLessThan(0.5);
    }
  });

  it('a mountain is seen higher up than flat land, and what flies higher still', () => {
    const p = hill(),
      up = seenAt(p);
    expect(seenAt(p, 5)).toBeLessThan(up);
    setField(null);
    expect(up).toBeLessThan(seenAt(p));
    expect(heightAt({ x: -999, y: 0 })).toBe(0);
  });
});

describe('the pictures', () => {
  const has = (name: string) => {
    const i = infoOf(name),
      file = `src/theatre/pics/${name}.webp`;
    expect(i, name).toBeDefined();
    expect(i!.w > 0 && i!.h > 0 && i!.n > 0, name).toBe(true);
    expect(existsSync(file) && statSync(file).size > 200, file).toBe(true);
    return i!;
  };
  it('there is one for every unit, raider, ship and city', () => {
    for (const t of UNIT_TYPES) {
      has(t);
      has(cardOf(t));
      if (t !== 'aew') has(`${t}-sea`);
    }
    expect(infoOf('radar')!.n).toBe(12); // it turns
    for (const t of Object.keys(THREATS) as ThreatType[]) {
      expect(has(t).n, t).toBe(t === 'ballistic' ? 1 : 16);
      has(cardOf(t));
    }
    for (const t of ['fighter', 'card-fighter', 'missile', 'site', 'site-sea']) has(t);
    expect(infoOf('aew')!.n).toBe(16);
    for (const c of PLACES) expect(has(`city-${c.id}`).n, c.id).toBe(2); // the second has the lights
  });

  it('trees and villages have one too, on land and away from cities', () => {
    const all = scenery();
    expect(all.length).toBeGreaterThan(300);
    for (const x of all) {
      expect(infoOf(x.name), x.name).toBeDefined();
      expect(onLand(x.pos)).toBe(true);
      expect(PLACES.every((c) => dist(c.pos, x.pos) > 12)).toBe(true);
    }
  });
});
