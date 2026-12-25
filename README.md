# Abhedya — Air Defence Command

[![CI](https://github.com/yashvardhan45/abhedya_sim_game/actions/workflows/ci.yml/badge.svg)](https://github.com/yashvardhan45/abhedya_sim_game/actions/workflows/ci.yml)

**A fictional air-defence strategy and tower-defence simulation game.**
*Abhedya* (अभेद्य) is Sanskrit for "impenetrable".
Build a layered shield, survive realistic missile and drone salvos, hunt the launchers, and strike back.

**Play in your browser: [yashvardhan45.github.io/abhedya_sim_game](https://yashvardhan45.github.io/abhedya_sim_game/)**

> Status: **pre-alpha**. The game is being grown out of a concept dashboard for India's *Mission Sudarshan Chakra*.
> Today it runs as a playable battle simulator with ranks, XP and a battle history; the strategy and campaign layers are in development.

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

### Two ways to play

- **Command mode** *(playable)*: run the five-tier shield from a full-screen strategic battle screen.
- **Gunner mode** *(playable)*: first-person 3D. Hold a desert outpost, a mountain post or a city rooftop against
  drone swarms: five waves, endless survival, or a daily challenge that is the same for everyone. Two kits:
  the **AA gunner** on a twin autocannon, or the **counter-drone specialist** with a jammer, a net gun and interceptor
  drones. Six drone types, day to night, rain, fog and dust, a thermal sight, and mouse, keyboard, touch or gamepad.
  Scores and XP go into your career history.

Full design: [docs/GAME_PLAN.md](docs/GAME_PLAN.md).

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
- **Full-screen battle screen**: launch a salvo or a tier drill and the battle fills the window. A live shield
  score and per-tier magazines, a kill feed, stage banners, screen flashes and shake; a pause menu (Esc),
  speed 0.5–4× (1× runs at half the model's speed, so there is time to follow and react), fullscreen,
  large touch-friendly controls with keyboard shortcuts (1–4 actions, C camera), a "turn your phone sideways"
  prompt, and a **New window** pop-out for a second screen. Browser Back leaves the battle; `?battle=full`
  links open on it.
- **Layered, positional sound**: each launch, intercept and impact is placed left to right and near to far
  from the defended asset, with a generated reverb; an ambience and tension drone that swell with the raid;
  and a mixer that keeps big moments clear in a swarm. Frequent sounds are pre-rendered once so phones keep up.
- **Debrief** with defence and strike grades, key stats, your personal best for that setup, a tip for next time,
  and the XP you earned and how it was worked out; a 100-trial averaging mode, and saved settings.
- **Career tab**: rank and XP across eight ranks (Recruit to Abhedya), a best-grades grid for all 24 setups,
  a chart of grades over time, and a history of every battle with filters (salvo or drill, pattern, place, date).
  **Play again** loads any past battle's setup. XP rewards harder patterns, the airbase, thin magazines and a
  smaller shield, so maxing every slider earns less, not more.
- **Sign-in (optional)** with Google or an emailed link, no passwords. Guests keep playing as before, with their
  history on the device; on first sign-in they choose whether to move it into the account. Battles fought offline
  upload later. Players can rename themselves and delete the account and all its data. Needs a Supabase project:
  see [Online accounts](#online-accounts-optional).
- **Interactive India map** built from real boundary data, with true-scale range rings.
- **Armory**: 29 to-scale schematics with specifications; **fleet and missile-city** cutaways.
- Works on phones (adaptive canvas camera, tap-to-enlarge diagrams).

## Roadmap

Summary of [docs/GAME_PLAN.md](docs/GAME_PLAN.md). Each phase ends with a playable build.

| Phase | Goal | Highlights |
|---|---|---|
| 0 | Foundations **(built)** | Lint, format and test checks on every push; hosted playable build |
| 1 | Battle screen **(built)** | Briefing → full-screen battle → debrief; pause menu; fullscreen; sound and impact effects |
| 2 | Sign-in and history **(built)** | Google or email-link sign-in, guest mode, battle history, personal bests, grade chart, XP and ranks |
| 3 (built, playtesting) | Gunner mode prototype | First-person AA gunner, four drone types, five waves, score saved to history |
| 4 (built, playtesting) | Gunner mode, full | Counter-drone role, three places, night and weather, survival, daily challenge, unlocks, phone and gamepad controls |
| 5 | Command mode depth | Place batteries on the map within a budget, fictional campaign, research tree, fog of war |
| 6 | Variety and community | New theatres, modifiers, attacker mode, scenario editor, leaderboards, installable app |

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
| Saves | **localStorage** with a versioned wrapper | Settings and the career survive reloads; format changes never crash the game. |
| Accounts and database | **Supabase** (Postgres, Auth) via `@supabase/supabase-js` | Optional. Google and email-link sign-in, row-level security so each player reaches only their own rows. Loaded only when configured. |
| Charts and emblems | **SVG** in our own code | The grade chart and rank emblems: no chart library. |
| Audio | **Web Audio API** | Every sound is synthesised in code (layers, stereo placement, generated reverb, adaptive ambience): nothing to download or license. |
| Battle screen | **Fullscreen API**, **History API** | Full-window play; Back leaves a battle; shareable battle links. |
| Tests | **Vitest** + **jsdom** | Headless runs of the battle model guard its calibration bands; UI and sync tests run against a stand-in server. |
| Code style | **ESLint** (with typescript-eslint) + **Prettier** | Type-aware lint rules catch real mistakes; Prettier keeps one formatting style. Both are checked on every push. |
| Tests and hosting | **GitHub Actions** + **GitHub Pages** | Every push and pull request is linted, tested and built on a clean machine; `main` deploys itself. |
| 3D engine | **Babylon.js** | Gunner mode. A second Vite page (`gunner.html`), so the engine never loads with the briefing. |
| Version control | **Git** / GitHub | |

### Planned or under evaluation

| Area | Candidate | When / why |
|---|---|---|
| End-to-end tests | **Playwright** | Phase 1: click-through tests on desktop and phone sizes. |
| 3D models | **glTF** from CC0 packs + **Blender** | Phase 3: guns, drones, locations. |
| Input | **Pointer Lock**, **Gamepad**, touch, device tilt | Phase 3–4: aiming on desktop, controllers and phones. |
| Heavy simulation | **Web Workers** | Monte Carlo trials and AI off the main thread. |
| Offline / install | **vite-plugin-pwa** | Phase 6: installable web app. |
| Store builds | **Tauri** (desktop), **Capacitor** (Android/iOS) | Phase 6: store-ready builds from the same code. |

---

## Getting started

Requires **Node.js 20.19 or newer**; 24 is recommended (Node 20 reached end of life in April 2026, and CI runs on 24).

```bash
git clone https://github.com/yashvardhan45/abhedya_sim_game.git
cd abhedya_sim_game
npm install
npm run dev        # play at http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm test` | Battle-model calibration, career, sync and screen tests |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint: likely bugs and unsafe types |
| `npm run format` | Prettier: format every file it covers (`format:check` only reports) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |

### Code style

- **Prettier** formats TypeScript, CSS, JSON and YAML: 120 columns, single quotes. Run `npm run format`
  before committing, or turn on format-on-save in your editor.
- **ESLint** uses the type-checked recommended rules of typescript-eslint, so it catches things the compiler
  allows, such as a forgotten `await` or an `any` value used unchecked. A rule may be switched off for one
  line only with a comment that says why.
- Files ported from the original dashboard (`src/legacy/`, `index.html`) are skipped by both tools for now
  and join when a file is reworked. Markdown is not reformatted.
- Line endings are LF on every system (`.gitattributes`, `.editorconfig`), so checks agree on Windows and Linux.

### Deployment

Every push and pull request runs the [CI workflow](.github/workflows/ci.yml) on fresh Linux machines. One job
lints and checks formatting; the other runs a clean `npm ci`, the tests, the type check and a production build.
Each push to `main` then publishes the build to GitHub Pages at
**https://yashvardhan45.github.io/abhedya_sim_game/**, but only if both jobs pass. Pull requests are checked
but never deployed.

One-time setup: in the repository's **Settings → Pages**, set *Build and deployment → Source* to
**GitHub Actions**. A failed run can be retried from the Actions tab.

### Online accounts (optional)

The game runs fully without this: battles and the career are saved on the device. To let players sign in and
keep their career on any device, connect a free [Supabase](https://supabase.com) project:

1. **Create a project** at supabase.com.
2. **Create the tables:** open the dashboard's SQL Editor, paste [`supabase/schema.sql`](supabase/schema.sql)
   and run it. It creates `profiles` and `runs` with row-level security (each player reaches only their own
   rows) and two functions: `my_totals` (battle count and XP) and `delete_my_account`. Running it again is safe.
3. **Allow the game's addresses:** in Authentication → URL Configuration, set the Site URL to
   `https://yashvardhan45.github.io/abhedya_sim_game/`, and add both that address and `http://localhost:5173/**`
   to the redirect URLs.
4. **Google sign-in:** in Google Cloud Console create an OAuth client (type *Web application*) and add the
   callback URL shown on Supabase's Google provider page (`https://<project-ref>.supabase.co/auth/v1/callback`)
   as an authorised redirect URI. Then enable the Google provider in Supabase and paste the client ID and
   secret there. The secret stays in the Supabase dashboard, never in this repository.
5. **Email links** work out of the box, with two limits of Supabase's built-in email: it only delivers to
   members of your Supabase team, and only 2 emails an hour. Before inviting players, set up custom SMTP
   (Authentication → Emails), which lifts both. To also send a 6-digit code (handy when the email is opened on
   another device), add `{{ .Token }}` to the *Magic Link* and *Confirm signup* templates; on new free projects
   the templates can only be edited once custom SMTP is set up.
6. **Connect the game:** copy `.env.example` to `.env.local` and fill in the Project URL and the
   **publishable** key (`sb_publishable_…`, or the older *anon* key). Restart `npm run dev`; a SIGN IN button
   appears in the header.

Both values in `.env.local` are public by design: they end up in the game's JavaScript, and row-level security
is what protects the data. `.env.local` is still git-ignored. **Never** put a `service_role` or secret key in it,
or in any `VITE_` variable.

**On the hosted game:** add the same two values as repository **variables** (Settings → Secrets and variables →
Actions → *Variables* tab), named `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The next deploy
switches sign-in on; without them the hosted game simply has no SIGN IN button.

Without `.env.local`, `npm run dev` shows the sign-in screen as a greyed-out preview, and production builds hide it.

## Project structure

```
index.html            page markup
gunner.html           Gunner mode page
src/main.ts           entry point: fonts, styles, boot
src/core/             typed game layer (new code goes here)
  storage.ts            versioned localStorage saves
  settings.ts           remembered simulator setup
  records.ts            grade types and helpers
  career.ts             local-first career: battle history, bests, XP and ranks, guest and account slots
  cloud.ts              optional Supabase sign-in and sync (loaded only when configured)
src/game/             the game screens
  battle.ts             full-screen battle screen: layout, pause menu, links, pop-out
  feedback.ts           kill feed, banners, flashes, shake
  audio.ts              synthesised sound: mixer, positional effects, ambience
  debrief.ts            after-action screen, tips and XP
  career-page.ts        Career tab: profile, best-grades grid, grade chart, history
  account.ts            header chip, sign-in screen, confirmations
  chart.ts              SVG grade chart and rank emblems
  html.ts               escaping for text placed in HTML strings
src/gunner/           Gunner mode
  sim.ts                rules with no graphics: drones, both kits, conditions, waves, score (seeded)
  scene.ts              Babylon.js view: outpost, weapons, drones, light, weather, thermal sight
  controls.ts           mouse, keyboard, touch and gamepad
  main.ts               setup menu, game loop, HUD, saving the score
  gear.ts               upgrades and tracers, and the XP that unlocks them
  bot.ts                perfect-aim player for tests and dev builds
src/legacy/           modules ported from the original dashboard
  sim.ts                battle model + canvas renderer
  map.ts, geo.ts        interactive India map and boundary data
  data.ts               tiers, weapons, roles, nodes
  blueprints.ts         to-scale schematics
  fleet.ts              transport-fleet roles and missile city
  app.ts, zoom.ts       tabs, armory, reality check, enlarge overlay
src/styles/            theme (main.css), battle screen (battle.css), career and sign-in (career.css), Gunner mode (gunner.css)
supabase/schema.sql   tables, row-level security and functions for online accounts
.github/workflows/    CI: lint, format check, tests and build on every push, deploy to GitHub Pages
eslint.config.js      lint rules; .prettierrc.json and .prettierignore: formatting
.env.example          the two settings that switch online accounts on
tests/                Vitest tests
docs/CALIBRATION.md   real-world benchmarks behind the model
original/index.html   the original single-file dashboard, for reference
```

### Architecture notes

- **Model and game are decoupled.** The battle model announces each finished run with a `sim:complete`
  window event (`{ mode, tier, seed, asset, size, posture, defence, strike, metrics, info }`). Progression,
  rewards and saves listen to that event rather than editing the model.
- **Local first.** Every battle is saved on the device before anything else happens, so the game never waits
  on the network. Online sync is an adapter on top: it uploads in batches with ids made on the device (so a
  retry can never double a battle), retries every 30 seconds and when the connection returns, and on sign-out
  keeps only battles that have not uploaded yet.
- **The battle screen reuses the sim's own markup.** Entering a battle moves the canvas and live panels
  into a full-window layout and puts each back on exit. The sim reports what happens through
  presentation-only hooks (`SIM.onFx`, `SIM.snap`) that never touch its random draws, so the kill feed,
  sound and effects cannot change a result.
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
Please keep pull requests focused, run `npm run format`, `npm run lint`, `npm test` and `npm run typecheck` first,
and describe any balance change.

## Licence

No licence has been chosen yet, so all rights are reserved by the author for now.
