// What a career unlocks for Gunner mode: one upgrade per kit and a tracer colour.
// Unlocks follow total career XP (both modes), so there is nothing extra to save or sync.
import type { GUN, KIT, Role } from './sim';

export interface Upgrade {
  id: string;
  role: Role;
  xp: number;
  name: string;
  about: string;
  apply(gun: typeof GUN, kit: typeof KIT): void;
}

export const UPGRADES: readonly Upgrade[] = [
  {
    id: 'cooled',
    role: 'aa',
    xp: 150,
    name: 'Cooler barrels',
    about: 'longer bursts before they overheat',
    apply: (g) => void (g.cooling *= 1.3),
  },
  {
    id: 'drive',
    role: 'aa',
    xp: 400,
    name: 'Fast turret',
    about: 'turns 60% quicker',
    apply: (g) => void (g.turnRate *= 1.6),
  },
  {
    id: 'belt',
    role: 'aa',
    xp: 900,
    name: 'Long belts',
    about: '180 rounds between reloads',
    apply: (g) => void (g.belt = 180),
  },
  {
    id: 'flak',
    role: 'aa',
    xp: 1800,
    name: 'Flak shells',
    about: 'burst near the target, but fire slower',
    apply: (g) => {
      g.burst = 2.5;
      g.interval = 1 / 7;
      g.heatPerShot = 0.07;
    },
  },
  {
    id: 'cells',
    role: 'cuav',
    xp: 150,
    name: 'Extra cells',
    about: 'the battery lasts 40% longer',
    apply: (_, k) => {
      k.jammer.drain /= 1.4;
      k.interceptor.cost /= 1.4;
    },
  },
  {
    id: 'beam',
    role: 'cuav',
    xp: 400,
    name: 'Wide beam',
    about: 'the jammer covers a wider circle',
    apply: (_, k) => void (k.jammer.cone = 0.135),
  },
  {
    id: 'rack',
    role: 'cuav',
    xp: 900,
    name: 'Launch rack',
    about: '4 more interceptors, and they lock faster',
    apply: (_, k) => {
      k.interceptor.stock += 4;
      k.interceptor.lock = 0.45;
    },
  },
  {
    id: 'longnet',
    role: 'cuav',
    xp: 1800,
    name: 'Long-range nets',
    about: 'nets fly faster and 50% farther',
    apply: (_, k) => {
      k.net.range = 180;
      k.net.speed = 125;
    },
  },
];

export const TRACERS: readonly { id: string; name: string; color: string; xp: number }[] = [
  { id: 'yellow', name: 'Yellow', color: '#fcee09', xp: 0 },
  { id: 'cyan', name: 'Cyan', color: '#00f0ff', xp: 150 },
  { id: 'pink', name: 'Pink', color: '#ff2a6d', xp: 900 },
  { id: 'green', name: 'Green', color: '#39ff6a', xp: 3500 },
];

/** The upgrade, if it belongs to this kit and the career has earned it. */
export const upgradeFor = (id: string | undefined, role: Role, xp: number): Upgrade | null =>
  UPGRADES.find((u) => u.id === id && u.role === role && xp >= u.xp) ?? null;

export const tracerFor = (id: string | undefined, xp: number) =>
  TRACERS.find((t) => t.id === id && xp >= t.xp) ?? TRACERS[0];

/** Names of everything earned by going from one XP total to another. */
export const newlyUnlocked = (before: number, after: number): string[] => [
  ...UPGRADES.filter((u) => u.xp > before && u.xp <= after).map(
    (u) => `${u.name} (${u.role === 'aa' ? 'AA gunner' : 'counter-drone'})`,
  ),
  ...TRACERS.filter((t) => t.xp > before && t.xp <= after).map((t) => `${t.name.toLowerCase()} tracers`),
];
