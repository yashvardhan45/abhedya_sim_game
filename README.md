# Sudarshan Chakra — Air Defence Command

A fictional air-defence strategy / tower-defence game, grown out of the
*Mission Sudarshan Chakra* concept dashboard. Right now it plays exactly like the published
dashboard (map, Salvo Sim, armory, bases, reality check), plus saved settings and personal bests.

## Run it

```
npm install
npm run dev        # http://localhost:5173
npm test           # battle-model calibration + save tests
npm run build      # static site in dist/ (open from any folder or host)
```

## Layout

```
index.html            page markup (ported)
src/main.ts           entry: fonts, styles, boot, globals for inline handlers
src/legacy/           the dashboard, split into modules but otherwise unchanged
  geo.ts              projected India + neighbour outlines
  data.ts             tiers, stages, nodes, weapons (W), fleet roles, red flags
  map.ts              interactive India map
  blueprints.ts       29 scale schematics (BP)
  fleet.ts            C-295 / C-390M roles and missile city
  sim.ts              Salvo Sim battle model + canvas renderer (SIM)
  app.ts, zoom.ts     tabs, armory list, reality tab, enlarge overlay
src/core/             new, typed game layer
  storage.ts          versioned localStorage wrapper
  settings.ts         remembers the Salvo Sim setup
  records.ts          run history and personal bests (listens to `sim:complete`)
src/styles/main.css   theme (Tailwind is compiled at build time)
tests/                Vitest (jsdom) tests
docs/CALIBRATION.md   real-world benchmarks behind the model
original/index.html   the published single-file version, kept for reference
```

## Working rules

- Files in `src/legacy/` start with `// @ts-nocheck`. When you rework one, remove that line and add types.
- New game code goes in typed modules under `src/` (e.g. `src/core/`, later `src/game/`).
- The sim announces each finished run with a `sim:complete` window event
  (`{ mode, asset, size, posture, defence, strike, metrics }`); hook progression onto that instead of editing the model.
- If you change kill odds or patterns, rerun `npm test` and update `docs/CALIBRATION.md`.
