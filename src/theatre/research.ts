// The research tree for map defence: what each step costs, needs and does. The effects are applied in sim.ts.
// Points come from career XP, and steps can be swapped freely between games, so only the choice is saved.

export type TechId =
  | 'sharp'
  | 'library'
  | 'listening'
  | 'wing'
  | 'magazines'
  | 'fuses'
  | 'seekers'
  | 'twin'
  | 'chest'
  | 'workshops'
  | 'shelters'
  | 'patrol';
export type Branch = 'Sensors' | 'Weapons' | 'Command';

export interface Tech {
  id: TechId;
  branch: Branch;
  name: string;
  about: string;
  cost: number;
  needs?: TechId;
  /** does nothing in a game with a clear picture */
  fogOnly?: boolean;
}
export const TECHS: readonly Tech[] = [
  { id: 'sharp', branch: 'Sensors', name: 'Sharper radars', about: 'Radars see low flyers 15% farther.', cost: 1 },
  {
    id: 'library',
    branch: 'Sensors',
    name: 'Signature library',
    about: 'Tracks are identified twice as fast.',
    cost: 2,
    needs: 'sharp',
    fogOnly: true,
  },
  {
    id: 'listening',
    branch: 'Sensors',
    name: 'Listening posts',
    about: 'Intel gives exact numbers and names the decoys.',
    cost: 2,
    needs: 'sharp',
    fogOnly: true,
  },
  {
    id: 'wing',
    branch: 'Sensors',
    name: 'Radar wing',
    about: 'A third radar aircraft, and each costs 20% less.',
    cost: 3,
    needs: 'library',
  },
  {
    id: 'magazines',
    branch: 'Weapons',
    name: 'Deeper magazines',
    about: 'Every battery carries 25% more rounds.',
    cost: 1,
  },
  {
    id: 'fuses',
    branch: 'Weapons',
    name: 'Proximity fuses',
    about: 'Guns hit 15 points more often.',
    cost: 2,
    needs: 'magazines',
  },
  {
    id: 'seekers',
    branch: 'Weapons',
    name: 'New seekers',
    about: 'Medium and long-range missiles hit 10 points more often.',
    cost: 2,
    needs: 'magazines',
  },
  {
    id: 'twin',
    branch: 'Weapons',
    name: 'Twin interceptors',
    about: 'The missile shield hits 12 points more often.',
    cost: 3,
    needs: 'seekers',
  },
  { id: 'chest', branch: 'Command', name: 'War chest', about: 'Start every game with 60 more credits.', cost: 1 },
  {
    id: 'workshops',
    branch: 'Command',
    name: 'Field workshops',
    about: 'Repairs cost half as much.',
    cost: 2,
    needs: 'chest',
  },
  {
    id: 'shelters',
    branch: 'Command',
    name: 'Civil defence',
    about: 'Cities recover 12% after a raid, not 8%.',
    cost: 2,
    needs: 'chest',
  },
  {
    id: 'patrol',
    branch: 'Command',
    name: 'Second patrol',
    about: 'Scramble fighters twice a raid, one patrol at a time.',
    cost: 3,
    needs: 'workshops',
  },
];
export const BRANCHES: readonly Branch[] = ['Sensors', 'Weapons', 'Command'];
export const techOf = (id: unknown): Tech | undefined => TECHS.find((t) => t.id === id);

/** One point for this much career XP, from any mode. */
export const POINT_XP = 60;
export const TOTAL_COST = TECHS.reduce((n, t) => n + t.cost, 0);
export const pointsFor = (xp: number): number => Math.min(TOTAL_COST, Math.floor(Math.max(0, xp) / POINT_XP));
export const spent = (tech: readonly TechId[]): number => tech.reduce((n, id) => n + techOf(id)!.cost, 0);

/** Drops anything unknown, repeated, out of order or no longer affordable (a saved choice may be any of these). */
export function validTech(tech: unknown, points: number): TechId[] {
  const out: TechId[] = [];
  if (!Array.isArray(tech)) return out;
  // in tree order, so what a step needs always comes first
  for (const t of TECHS)
    if (tech.includes(t.id) && (!t.needs || out.includes(t.needs)) && spent(out) + t.cost <= points) out.push(t.id);
  return out;
}

/** Why a step cannot be taken now, or null when it can. */
export function cantResearch(tech: readonly TechId[], id: TechId, points: number): string | null {
  const t = techOf(id)!;
  if (tech.includes(id)) return 'Already researched';
  if (t.needs && !tech.includes(t.needs)) return `Needs ${techOf(t.needs)!.name}`;
  const short = t.cost - (points - spent(tech));
  return short > 0 ? `${short} more point${short === 1 ? '' : 's'} needed` : null;
}

/** Takes a step, or gives it back together with everything built on it. */
export function toggleTech(tech: readonly TechId[], id: TechId, points: number): TechId[] {
  if (tech.includes(id))
    return validTech(
      tech.filter((x) => x !== id),
      points,
    );
  return cantResearch(tech, id, points) ? [...tech] : validTech([...tech, id], points);
}
