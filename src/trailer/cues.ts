// What happens when in the trailer, in seconds. Picture, words and sound all go by this one list: 120 beats a minute,
// and every cut falls on a beat.

export const LENGTH = 10;

export type ShotId = 'map' | 'swarm' | 'gun' | 'salvo' | 'chase' | 'strike' | 'space' | 'title';
export const SHOTS: readonly { id: ShotId; from: number }[] = [
  { id: 'map', from: 0 },
  { id: 'swarm', from: 2 },
  { id: 'gun', from: 3.5 },
  { id: 'salvo', from: 4.5 },
  { id: 'chase', from: 5.5 },
  { id: 'strike', from: 6.5 },
  { id: 'space', from: 7.5 },
  { id: 'title', from: 8.5 },
];
const startOf = (id: ShotId) => SHOTS.find((s) => s.id === id)!.from;
/** Where the title card begins; the game starts up under it. */
export const TITLE_AT = startOf('title');
/** The game may block the page for a moment: by then the title stands, and only the browser itself moves it. */
export const GAME_AT = TITLE_AT + 0.55;

export function shotAt(t: number): { id: ShotId; since: number; left: number } {
  let i = SHOTS.length - 1;
  while (i > 0 && SHOTS[i].from > t) i--;
  const until = SHOTS[i + 1]?.from ?? LENGTH;
  return { id: SHOTS[i].id, since: Math.max(0, t - SHOTS[i].from), left: until - t };
}

export interface Line {
  from: number;
  to: number;
  text: string;
  /** an enemy's line */
  foe?: boolean;
}
export const LINES: readonly Line[] = [
  { from: 0.2, to: 1, text: 'One sky' },
  { from: 1.06, to: 2, text: 'A thousand threats', foe: true },
  { from: 3.56, to: 4.5, text: 'Man the guns' },
  { from: 5.56, to: 6.5, text: 'Take the stick' },
  { from: 7.56, to: 8.4, text: 'Let nothing through' },
];
export const lineAt = (t: number): Line | null => LINES.find((l) => t >= l.from && t < l.to) ?? null;

/** Seconds into their shot. */
export const GUN_HITS = [0.24, 0.46, 0.72, 0.9] as const;
export const SALVO = [-0.42, -0.24, -0.06, 0.1, 0.24, 0.38, 0.52] as const;
export const BURNER = 0.12;
/** The missile lights up, the enemy jet blows up, and ours comes out of the fire. */
export const LIT = 0.08,
  KILL = 0.5,
  THROUGH = 0.72;
/** Raiders that break on the shield under the title. */
export const DOME_HITS = [0.62, 0.86, 1.12] as const;
