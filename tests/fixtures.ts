// Shared test data: battles for the career.
import { addTheatreRun, emptyStats, uuid, type Run, type TheatreResult } from '../src/core/career';

/** A free play game as the map reports it. */
export const game = (o: Partial<TheatreResult> = {}): TheatreResult => ({
  seed: 7,
  front: 'west',
  frontName: 'Western front',
  budget: 'standard',
  budgetName: 'Standard',
  won: true,
  cleared: 6,
  shield: 93,
  down: 30,
  passed: 1,
  shots: 50,
  bonus: 1,
  ...o,
});
export const addGame = (o: Partial<TheatreResult> = {}, now?: Date) => addTheatreRun(game(o), now).run;

/** A salvo as the first version of the game saved it. */
export const salvo = (o: Partial<Run> = {}, at = new Date()): Run => ({
  id: uuid(),
  at: at.toISOString(),
  mode: 'command',
  kind: 'full',
  tier: null,
  scenario: 'raid',
  asset: 'city',
  posture: 'full',
  labels: { scenario: 'Raid (baseline)', asset: 'CITY', posture: 'Layered, full magazines' },
  settings: { 'sim-asset': 'city', 'sim-bmd': '2' },
  seed: 12,
  defence: 'B',
  strike: 'C',
  score: 90,
  xp: 95,
  pb: { defence: false, strike: false },
  stats: { ...emptyStats(), shield: 0.9, leak: 2, shots: 40, decoys: 2, tgt: 4, down: 30, empty: ['Akash'] },
  synced: false,
  ...o,
});
export const drill = (passed: number, down: number, at = new Date()): Run =>
  salvo(
    {
      kind: 'drill',
      tier: 3,
      defence: null,
      strike: null,
      score: Math.round((100 * down) / (passed + down)),
      xp: 20,
      stats: { ...emptyStats(), passed, down, shots: 40, decoys: 2 },
    },
    at,
  );
