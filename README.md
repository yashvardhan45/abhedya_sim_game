# Abhedya — Air Defence Command

[![CI](https://github.com/yashvardhan45/abhedya_sim_game/actions/workflows/ci.yml/badge.svg)](https://github.com/yashvardhan45/abhedya_sim_game/actions/workflows/ci.yml)

**A fictional air-defence strategy and tower-defence simulation game.**
*Abhedya* (अभेद्य) is Sanskrit for "impenetrable".
Build a layered shield over the map of India, jump behind the gun when a swarm gets close, fly the fighters you
scramble, and strike back.

**Play in your browser: [yashvardhan45.github.io/abhedya_sim_game](https://yashvardhan45.github.io/abhedya_sim_game/)**

> Status: **pre-alpha**. A playable build with a four-mission campaign, free play, ranks and a battle history.

---

## The game

One game, on one map. You command the air defence of India's cities against a fictional enemy:

```
 PLAN  ──►  DEFEND  ──►  TAKE OVER  ──►  STRIKE BACK  ──►  next raid
 buy and     the raid     gun, drone kit    hit a launch       harder
 place       in real      or cockpit, in    site that your
 units       time         3D, and return    sensors traced
```

- **Plan.** Intel shows what is coming and where. Pick a Rohini radar, a Netra radar aircraft, ZU-23 guns, Akash or
  S-400 missiles or AAD interceptors, and place it on a raised map of the country like a building in a strategy game:
  the picture is green where it can stand, and red with the reason where it can't. It all comes out of one defence
  budget in ₹ crore. Hills hide drones and cruise missiles from your radars, cruise missiles look for the gap you left, and radar
  hunters try to blind you.
- **Pay for what goes wrong.** Every fighter that is hit or shot down, and every radar or battery that is destroyed,
  takes money off the budget at once. Nothing mends by itself: between raids you pay to repair cities and batteries.
- **Defend.** The raid runs in real time, with pause and speed controls, and one fighter scramble.
- **Take the gun or the drone kit.** When a swarm nears any city, the map asks: **AA GUN** (twin autocannon) or
  **DRONE KIT** (jammer, net gun and interceptor drones)? You fight it in first person while the raid waits. What you
  stop is gone from the map, what gets past you hits the city, and you can go back and forth as often as you like. A one-minute lesson for each weapon teaches it, and
  one line on the screen always says what to do next.
- **Fly the fighter.** Scramble fighters and take command of the lead jet: a cockpit with a head-up display, radar
  and stores screens, radar-guided and heat-seeking missiles, a gun with a lead ring, and flares against what is
  fired at you. Bogeys you shoot down are gone from the raid; the missiles you used are gone from the patrol. A
  two-minute lesson teaches it, and one line on the screen always says what to do next.
- **Strike back.** Raids your sensors tracked give their launch sites away. Between raids, spend money to hit one:
  about a third fewer come from there next time.

### Ways in, all from the main menu

- **Campaign:** four story missions. In three of them you defend, and your controller, Lotus, teaches the game as you
  play. In the last one, a war game, Lotus defends and you attack: scout the hidden shield, find the gap, and break it.
  A win opens the next mission, and stars bring extra money. Missions can be picked straight from the map.
- **Free play, as the defence:** seven fronts, three budgets, three raids. Four fronts have a rule of their own: open desert with great
  drone swarms, Himalayan valleys and crests, ships off the western seaboard, and falling debris at the edge of space. With **fog of war** you see only what your sensors see, and
  choose between firing on sight and waiting to be sure. With **changing raids** intel also warns of a monsoon, GPS
  jamming or a second front, and the last raid brings two of them at once.
- **Free play, as the attack:** you play as the enemy, and the computer defends. It places its batteries and hides them. Scout drones find
  them before a raid, and batteries that shoot give themselves away. Then plan the raid: a launch site, a city, and up to
  three waves of drones, decoys, cruise missiles, jets, radar hunters and ballistic missiles. Send the later waves when
  the radars are out. The batteries can also stand in the open, to learn with. Break the shield within three raids; the defender strengthens
  what you hit.
- **Training:** the gun or the drone kit by itself, for practice and high scores: five waves, endless survival, or a
  daily challenge that is the same for everyone, in three places, day to night, with rain, fog and dust. And flight
  training over mountains, desert, farmland or coast, with nothing at stake.
- **Armory and research:** career XP buys steps in sensors, weapons and command. Beside it, 29 to-scale schematics of
  real systems with specifications, and the C-295 and C-390 with their role fits.
- **My record**, behind your rank at the top of the menu: all eight ranks and what each one takes, campaign stars, best shields, grades over time, and every battle
  with **Play again**.

The game opens with a **ten-second trailer**, drawn live in 3D while the game loads behind it. SKIP, Esc, Enter or the
space bar leaves it, and a tap turns its sound on (browsers allow none before that).
It stays away on links that lead into a game, on the way back from signing in, for visitors whose system asks for
reduced motion, and with `?menu` in the address.

Works with mouse, touch or keyboard, and a gamepad on the gun and in the cockpit. Games are saved between raids. Sound is synthesised in
the browser. **Sign-in is optional**: guests keep their record on the device; with an account (Google or an emailed
link, no passwords) it follows them. That needs a Supabase project: see
[Online accounts](#online-accounts-optional).

The setting is **fictional**. Units carry the names of real Indian programmes, but the world, the enemy and
the campaign are invented, and ranges, prices and odds are tuned for play. All but the AAD interceptor, which is still
in trials, are in service in real life. This project is not affiliated with the
Government of India, DRDO or any armed force, and none of its numbers are official.

Full design: [docs/GAME_PLAN.md](docs/GAME_PLAN.md).

## Roadmap

Summary of [docs/GAME_PLAN.md](docs/GAME_PLAN.md). Each phase ends with a playable build.

| Phase | Goal | Highlights |
|---|---|---|
| 0 | Foundations **(built)** | Lint, format and test checks on every push; hosted playable build |
| 1 | Battle screen **(built, since replaced)** | The scripted salvo simulator; its sound lives on in the game |
| 2 | Sign-in and history **(built)** | Google or email-link sign-in, guest mode, battle history, personal bests, grade chart, XP and ranks |
| 3 (built, playtesting) | Gun prototype | First-person AA gunner, four drone types, five waves, score saved to history |
| 4 (built, playtesting) | The gun, full | Counter-drone role, three places, night and weather, survival, daily challenge, unlocks, phone and gamepad controls |
| 5 (built, playtesting) | One game on the map | Place batteries within a budget, four-mission campaign, fog of war, research, switching to the gun or the cockpit inside a raid, striking back, relief map and realistic 3D scenes |
| 6 (started) | Variety and community | Raid modifiers, four new theatres and attack mode (built, playtesting), scenario editor, leaderboards, installable app |

---

## Tech stack

### In use

| Area | Technology | Why |
|---|---|---|
| Language | **TypeScript** (strict) | Type safety as the codebase grows; legacy modules are typed gradually. |
| Build / dev server | **Vite** | Instant reload, static output that runs from any host or folder. |
| Map rendering | **HTML5 Canvas 2D** + a small **WebGL** shader | A tilted table model of the country with raised mountains, computed in the browser, and pictures of every unit, city and raider on it. Without WebGL the land is painted flat. |
| Map pictures | **Blender** (Python scripts in `tools/pictures/`) | Radars, batteries, aircraft, 18 cities, trees and villages are modelled in code and rendered to small WebP files (1.5 MB in all, loaded as they are needed): no downloaded models. |
| Diagrams | **SVG** | Crisp, zoomable to-scale schematics. |
| UI styling | **Tailwind CSS 3** + custom theme | Fast cyberpunk HUD styling, compiled at build time. |
| Fonts | **Fontsource** (Orbitron, Rajdhani, Share Tech Mono) | Bundled locally, so the game works offline. |
| Saves | **localStorage** with a versioned wrapper | Settings and the career survive reloads; format changes never crash the game. |
| Accounts and database | **Supabase** (Postgres, Auth) via `@supabase/supabase-js` | Optional. Google and email-link sign-in, row-level security so each player reaches only their own rows. Loaded only when configured. |
| Charts and emblems | **SVG** in our own code | The grade chart and rank emblems: no chart library. |
| Audio | **Web Audio API** | Every sound is synthesised in code (layers, stereo placement, generated reverb, adaptive ambience): nothing to download or license. |
| Navigation | **History API** | One page; Back pauses a raid, leaves the gun or closes a sheet. |
| Tests | **Vitest** + **jsdom** | Headless games played by simple bots guard rules and balance; UI and sync tests run against a stand-in server. |
| Code style | **ESLint** (with typescript-eslint) + **Prettier** | Type-aware lint rules catch real mistakes; Prettier keeps one formatting style. Both are checked on every push. |
| Tests and hosting | **GitHub Actions** + **GitHub Pages** | Every push and pull request is linted, tested and built on a clean machine; `main` deploys itself. |
| 3D engine | **Babylon.js** with our own shaders | The gun (`gunner.html`) and the cockpit (`fighter.html`): Vite pages of their own, shown in a frame over the map, so the engine loads only when it is needed. Ground, sky, clouds, cities and models are generated in code: no downloaded models or textures. |
| Version control | **Git** / GitHub | |

### Planned or under evaluation

| Area | Candidate | When / why |
|---|---|---|
| End-to-end tests | **Playwright** | Click-through tests on desktop and phone sizes. |
| 3D models | **glTF** from CC0 packs or our own Blender scripts | Only if the generated models stop being good enough. |
| Input | device tilt | Aiming on phones. |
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
| `npm test` | Rules, balance, career, sync and screen tests |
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
- Files ported from the original dashboard (`src/legacy/`) are skipped by both tools for now and join when a
  file is reworked. Markdown is not reformatted.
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
   rows) and three functions: `my_totals` (battle count and XP), `my_missions` (the best run of each campaign
   mission) and `delete_my_account`. Running it again is safe.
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
   appears on the main menu.

Both values in `.env.local` are public by design: they end up in the game's JavaScript, and row-level security
is what protects the data. `.env.local` is still git-ignored. **Never** put a `service_role` or secret key in it,
or in any `VITE_` variable.

**On the hosted game:** add the same two values as repository **variables** (Settings → Secrets and variables →
Actions → *Variables* tab), named `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The next deploy
switches sign-in on; without them the hosted game simply has no SIGN IN button.

Without `.env.local`, `npm run dev` shows the sign-in screen as a greyed-out preview, and production builds hide it.

## Project structure

```
index.html            the game: map, main menu, armory and record
gunner.html           the gun and the drone kit, shown in a frame over the map
fighter.html          the cockpit, shown the same way
src/boot.ts           the page's first script, and a small one: the trailer, then the game
src/main.ts           the game's entry point: fonts, styles, menu
src/trailer/          the ten seconds: running order (cues.ts), scenes, shaders, sound, and when it plays
src/core/             shared by the map, the gun and the cockpit
  storage.ts            versioned localStorage saves
  records.ts            grades
  career.ts             local-first career: battle history, XP and ranks, guest and account slots
  duty.ts               the messages between the map and the gun or the cockpit
  cloud.ts              optional Supabase sign-in and sync (loaded only when configured)
src/theatre/          the game on the map
  world.ts              map projection, cities, mountain lines, land test, line of sight
  sim.ts                rules with no graphics: units, budget, raids, sensors, the gun, striking back (seeded)
  campaign.ts           missions: story, tutorial steps, stars
  research.ts           research tree: steps, costs, points from XP
  view.ts               canvas map: the main menu's radar, cover, units, cities, raids; pan and zoom
  tilt.ts               the tilted view: from a place on the map to the screen and back, and the height of the ground
  relief.ts             the country as a table model: a WebGL shader for mountains, desert, farmland, snow, sea and lights
  scenery.ts            where woods, palms, rocks, dunes and villages stand
  pics.ts, sprites.ts   the pictures: loading them, and drawing them in the light of the raid
  pics/                 the pictures themselves, made by tools/pictures/
  main.ts               main menu, placing units, raids, switching to the gun or the cockpit, saving
  bot.ts                simple planner for tests and dev builds
src/gunner/           the gun
  sim.ts                rules with no graphics: drones, both kits, conditions, waves, score (seeded)
  scene.ts              Babylon.js view: places, weapons, drones, light, weather, thermal sight
  controls.ts           mouse, keyboard, touch and gamepad
  aim.ts                aiming help
  coach.ts, lesson.ts   what to do next in plain words, and the lessons
  main.ts               gun range menu, game loop, HUD, handing back to the map
  gear.ts               upgrades and tracers, and the XP that unlocks them
  bot.ts                perfect-aim player for tests and dev builds
src/fighter/          the cockpit (coach.ts and lesson.ts: what to do next in plain words, and the lesson)
  sim.ts                rules with no graphics: flight, G, radar and heat missiles, gun, flares, enemy jets (seeded)
  ground.ts             height of the ground, shared by the rules and the picture
  scene.ts, cockpit.ts  Babylon.js view: the land, the sky, aircraft, and the cockpit around the pilot
  hud.ts                head-up display and the three cockpit screens
  controls.ts           mouse, keyboard, touch and gamepad
  main.ts               briefing, training choices, game loop, handing back to the map
  bot.ts                steady pilot for tests and dev builds
src/world3d/          the look of both 3D pages: shaders, light and weather, terrain, city, models, smoke and fire
  warm.ts               compiles and draws everything once before it is shown
  detail.ts             finds how fine a picture the graphics chip can keep smooth
  shape.ts, matrix.ts   the models as plain numbers, so the trailer can draw them without the 3D engine
src/game/             everything around the battle
  layers.ts             sheets and the browser's Back button
  career-page.ts        My Record: profile, stars and bests, grade chart, history
  account.ts            the chip on the main menu, sign-in screen, confirmations
  chart.ts              SVG grade chart and rank emblems
  audio.ts              synthesised sound: mixer, positional effects, ambience
  html.ts               escaping for text placed in HTML strings
src/legacy/           modules ported from the original dashboard
  armory.ts, data.ts    the armory and its weapons
  blueprints.ts         to-scale schematics
  fleet.ts              C-295 and C-390 role fits
  geo.ts                boundary data for the map
  zoom.ts               enlarge overlay for diagrams
tools/pictures/       Blender scripts that make the pictures on the map (only needed to change them; see render.py)
src/styles/           the game (theatre.css), armory and dialogs (main.css), record and sign-in (career.css), the gun (gunner.css), the cockpit (fighter.css), the trailer (trailer.css)
supabase/schema.sql   tables, row-level security and functions for online accounts
.github/workflows/    CI: lint, format check, tests and build on every push, deploy to GitHub Pages
eslint.config.js      lint rules; .prettierrc.json and .prettierignore: formatting
.env.example          the two settings that switch online accounts on
tests/                Vitest tests
original/index.html   the original single-file dashboard, for reference
```

### Architecture notes

- **Rules and drawing are apart.** `sim.ts` in `src/theatre/`, `src/gunner/` and `src/fighter/` know nothing of the
  screen; views only draw their state. Bots play whole games in the tests, which is what guards the balance.
- **Local first.** Every battle is saved on the device before anything else happens, so the game never waits
  on the network. Online sync is an adapter on top: it uploads in batches with ids made on the device (so a
  retry can never double a battle), retries every 30 seconds and when the connection returns, and on sign-out
  keeps only battles that have not uploaded yet.
- **The gun and the cockpit are frames over the map.** They load in the background while a raid is planned, and
  compile their shaders there, so switching is quick. The map sends an order (how many drones or which bogeys, where, what light) and gets back what was stopped
  and what got past; both sides check what they receive. The raid stands still meanwhile.
- **Back is a layer at a time.** `layers.ts` keeps the browser's history in step with what is open: the gun, a raid,
  a menu page or a sheet.
- **Deterministic runs.** Simulations are seeded, so tests, replays and daily challenges are reproducible.
- **Gradual typing.** Files in `src/legacy/` carry `// @ts-nocheck`; remove it and add types when a file is reworked.

## Design principles

1. **Plausible, not prescriptive.** Units behave like their real kind; the numbers are tuned for play. The cockpit is
   arcade-realistic: turns cost speed and G builds up, but it is a game, not a flight simulator.
2. **Fiction first.** Real systems as inspiration, invented world and adversaries.
3. **Readable at a glance.** Every number on screen should answer "why did that happen?"
4. **Mobile matters.** Every feature must work on a phone screen.

## Contributing

The project is in early development. Issues with ideas, balance feedback and bug reports are welcome.
Please keep pull requests focused, run `npm run format`, `npm run lint`, `npm test` and `npm run typecheck` first,
and describe any balance change.

## Licence

No licence has been chosen yet, so all rights are reserved by the author for now.
