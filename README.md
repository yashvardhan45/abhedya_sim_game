# Abhedya — Air Defence Command

**A fictional air-defence strategy and tower-defence simulation game.**
*Abhedya* (अभेद्य) is Sanskrit for "impenetrable".
Build a layered shield, survive realistic missile and drone salvos, hunt the launchers, and strike back.

> Status: **pre-alpha**. The game is being grown out of a concept dashboard for India's *Mission Sudarshan Chakra*.
> Today it runs as a playable battle simulator; the strategy, progression and campaign layers are in development.

---

## The game

You command a five-tier integrated air-defence network, from exo-atmospheric missile defence down to
guns, lasers and interceptor drones. Each mission throws a salvo modelled on how real attacks of the
2020s were structured: drone swarms and decoys to drain your magazines, cruise missiles hugging the
terrain, ballistic missiles arriving all at once, and radar-hunting missiles aimed at your sensors.

Every shot is a probability draw calibrated against public combat reporting, so no two runs are alike
and decisions carry real trade-offs: fire now or save rounds, light up your radars or go dark,
launch on warning or wait for a confirmed back-plot.

The setting is **fictional**. Defence systems are inspired by real Indian programmes, but the world,
nations and campaign are invented. This project is not affiliated with the Government of India, DRDO
or any armed force, and none of its numbers are official.

### Core loop (target design)

```
 PLAN  ──►  DEFEND  ──►  STRIKE BACK  ──►  DEBRIEF  ──►  PROGRESS
 budget,     real-time     find & hit        grades,       research,
 place       with pause,   launchers         rewards,      unlocks,
 batteries   live orders   before they hide  replay        repairs
```

### Gameplay pillars

| Pillar | What it means in play |
|---|---|
| **Layered defence** | Five tiers with distinct reach, cost and magazines; threats are handed inward when a layer misses. |
| **Scarcity** | Finite interceptors, reload times and a cost-exchange economy (a cheap drone vs an expensive missile). |
| **Commander decisions** | Rules of engagement per tier, fighter CAP, radars dark, EW surge, launch on warning. |
| **Fog of war** *(planned)* | Tracks start as unknown blips; sensors classify them; decoys look real until identified. |
| **Strike back** | Back-plot launch sites and hit them with CEP-based accuracy before mobile launchers relocate. |
| **Realism you can read** | Every model value is either sourced or marked as an assumption ([docs/CALIBRATION.md](docs/CALIBRATION.md)). |

---

## What works today

- **Salvo Sim battle model**: six attack patterns (two baselines plus four modelled on 2024–26 conflicts),
  city or forward-airbase defence, adjustable shield sizing, magazines, decoys, electronic warfare,
  cluster warheads, battery damage, and a counter-strike with CEP-based impacts.
- **Live commander actions**: scramble CAP, radars dark, EW surge, strike now, per-tier rules of engagement,
  tap-to-inspect any track or site.
- **After-action grades** for defence and strike, a 100-trial averaging mode, and **saved settings and personal bests**.
- **Interactive India map** built from real boundary data, with true-scale range rings.
- **Armory**: 29 to-scale schematics with specifications; **fleet and missile-city** cutaways.
- Works on phones (adaptive canvas camera, tap-to-enlarge diagrams).

## Roadmap

**Phase 1: first playable slice**
- [ ] Top-down battlefield on the map: place batteries within a budget, terrain masks low flyers
- [ ] Three-mission mini-campaign with fictional briefings
- [ ] Mission save/resume
- [ ] Sound and impact feedback (flashes, shake, kill feed)
- [ ] Guided tutorial missions replacing explanatory text

**Phase 2: depth and progression**
- [ ] Research tree following real development timelines (e.g. long-range SAM M1 → M3, 30 kW → 300 kW laser)
- [ ] Arsenal shop and upgrades, using the existing blueprints
- [ ] Fog of war and track classification
- [ ] Supply chain: factories, convoys, reloads (and enemy strikes on them)
- [ ] Star ratings, commander perks, persistent base damage

**Phase 3: variety and replayability**
- [ ] Theatres: western desert, high Himalaya, maritime/island chain, space (ASAT duels)
- [ ] Modifiers: monsoon, night, GPS jamming, two-front attacks, sabotage
- [ ] Attacker mode: design a salvo to beat an AI shield
- [ ] Endless mode, daily seeded challenge, local leaderboard
- [ ] Scenario editor with shareable codes

**Later**
- [ ] Asynchronous multiplayer (your defence vs a friend's salvo)
- [ ] Installable desktop/mobile builds

---

## Tech stack

### In use

| Area | Technology | Why |
|---|---|---|
| Language | **TypeScript** (strict) | Type safety as the codebase grows; legacy modules are typed gradually. |
| Build / dev server | **Vite** | Instant reload, static output that runs from any host or folder. |
| Battle rendering | **HTML5 Canvas 2D** | Hundreds of moving tracks at 60 fps with full control over the look. |
| Map and diagrams | **SVG** | Crisp, zoomable vector art for the India map and to-scale schematics. |
| UI styling | **Tailwind CSS 3** + custom theme | Fast cyberpunk HUD styling, compiled at build time. |
| Fonts | **Fontsource** (Orbitron, Rajdhani, Share Tech Mono) | Bundled locally, so the game works offline. |
| Saves | **localStorage** with a versioned wrapper | Settings and records survive reloads; format changes never crash the game. |
| Tests | **Vitest** + **jsdom** | Headless runs of the battle model guard its calibration bands. |
| Version control | **Git** / GitHub | |

### Planned or under evaluation

| Area | Candidate | When / why |
|---|---|---|
| Game rendering | **PixiJS** (WebGL) or **Phaser 3** | Phase 1: map-based battlefield, particles, sprites, camera. |
| Audio | **Web Audio API** / **Howler.js** | Phase 1: layered SFX and alerts. |
| Game state | Small typed store (e.g. **Zustand** vanilla) or ECS (**bitECS**) | As missions and progression add shared state. |
| Heavy simulation | **Web Workers** | Monte Carlo trials and AI planning off the main thread. |
| Saves at scale | **IndexedDB** (via **idb**) | Campaign saves, replays, scenario libraries. |
| Code quality | **ESLint** + **Prettier** | Consistent style across contributors. |
| End-to-end tests | **Playwright** | Click-through tests of missions on desktop and phone sizes. |
| CI / hosting | **GitHub Actions** + **GitHub Pages** | Test on every push; auto-deploy a playable build. |
| Offline / install | **vite-plugin-pwa** | Installable web app that plays offline. |
| Native builds | **Tauri** (desktop), **Capacitor** (Android/iOS) | Store-ready builds from the same code. |
| Multiplayer | **Supabase** or **Firebase** | Async challenges and leaderboards. |

---

## Getting started

Requires **Node.js 20+**.

```bash
git clone https://github.com/yashvardhan45/abhedya_sim_game.git
cd abhedya_sim_game
npm install
npm run dev        # play at http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Battle-model calibration and save tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |

## Project structure

```
index.html            page markup
src/main.ts           entry point: fonts, styles, boot
src/core/             typed game layer (new code goes here)
  storage.ts            versioned localStorage saves
  settings.ts           remembered simulator setup
  records.ts            run history and personal bests
src/legacy/           modules ported from the original dashboard
  sim.ts                battle model + canvas renderer
  map.ts, geo.ts        interactive India map and boundary data
  data.ts               tiers, weapons, roles, nodes
  blueprints.ts         to-scale schematics
  fleet.ts              transport-fleet roles and missile city
  app.ts, zoom.ts       tabs, armory, reality check, enlarge overlay
src/styles/main.css   theme
tests/                Vitest tests
docs/CALIBRATION.md   real-world benchmarks behind the model
original/index.html   the original single-file dashboard, for reference
```

### Architecture notes

- **Model and game are decoupled.** The battle model announces each finished run with a `sim:complete`
  window event (`{ mode, asset, size, posture, defence, strike, metrics }`). Progression, rewards and
  saves listen to that event rather than editing the model.
- **Deterministic runs.** Simulations are seeded, so tests, replays and daily challenges are reproducible.
- **Gradual typing.** Files in `src/legacy/` carry `// @ts-nocheck`; remove it and add types when a file is reworked.
- **Calibration is guarded.** If you change kill probabilities or attack patterns, run `npm test`
  and update `docs/CALIBRATION.md`.

## Design principles

1. **Plausible, not prescriptive.** Outcomes follow real-world rates; per-weapon values are tuned game assumptions and labelled as such.
2. **Fiction first.** Real systems as inspiration, invented world and adversaries.
3. **Readable at a glance.** Every number on screen should answer "why did that happen?"
4. **Mobile matters.** Every feature must work on a phone screen.

## Contributing

The project is in early development. Issues with ideas, balance feedback and bug reports are welcome.
Please keep pull requests focused, run `npm test` and `npm run typecheck` first, and describe any balance change.

## Licence

No licence has been chosen yet, so all rights are reserved by the author for now.
