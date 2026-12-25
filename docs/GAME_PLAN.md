# Abhedya — Game Plan

*Draft 1 · 24 December 2026; Phase 2 "as built" notes and Phase 0 completed 25 December 2026.* Merges the owner's three feature ideas with the earlier design review.
Choices marked **(proposed)** are recommendations awaiting a decision (see [section 5](#5-decisions-needed)).

---

## 1. Vision

**One game, two ways to play, one career.**

| | Command mode | Gunner mode *(new)* |
|---|---|---|
| You are | The air-defence commander | The gunner or counter-drone specialist on the ground |
| View | Strategic battle screen (today's Salvo Sim) | First-person 3D |
| Threats | Mixed salvos: ballistic, cruise, aircraft, drones | Drone swarms: loitering drones and FPV drones |
| Skill | Planning, rules of engagement, timing | Aim, target priority, managing heat, ammo and battery |
| Realism | Calibrated to real-world rates | Arcade-realistic: tuned for fun, not a training tool |

**Career** ties them together: sign in, and every battle in either mode lands in your history, earns XP and unlocks.

**Design principles**
1. Fiction first: real systems as inspiration, invented adversaries, places and story.
2. Readable at a glance: the player can always see why something happened.
3. Every feature works on a phone.
4. Each phase ends with something playable.

---

## 2. The three new features

### 2.1 Full-screen battle screen

**Today:** the battle is one section of a long page, with the canvas and controls spread out.

**Plan:** split the experience into three screens.

```
 BRIEFING ROOM  ──►  BATTLE SCREEN  ──►  DEBRIEF
 (dashboard:         (fills the whole      (grades, stats, impact plots;
  setup, sliders,     window; HUD on top)   save / retry / back)
  Launch)
```

- **Battle screen:** the battle canvas fills the window. The HUD floats on top:
  - top left: clock and stage; top right: score and magazines;
  - bottom: commander action bar; side: rules of engagement;
  - event log in a slide-out drawer; tap-to-inspect cards as today.
- **Pause menu** (Esc or ⏸): resume, restart, change setup, quit to briefing.
- **Fullscreen button**; on phones, a "turn your phone sideways" prompt.
- **Desktop extra:** a "Pop out" button opens the battle in its own window, e.g. for a second monitor.

**(proposed)** Open the battle as a full-screen page in the same tab, with pop-out as an option, rather than
always opening a new window. Browsers block pop-up windows, new windows are awkward on phones, and one tab
keeps sign-in and settings in one place.

**Engineering (as built):** the battle screen is a full-window layer of the same page, not a separate
`battle.html`. Entering a battle moves the sim's canvas and live panels into the layout and puts them back on
exit, so the sim needed only small presentation hooks rather than a rewrite. The setup travels through saved
settings and the URL: `?battle=full` or `?battle=drill&tier=3` opens straight onto the battle screen, and the
pop-out window uses the same link. Gunner mode still gets its own page, so the 3D engine never loads with the
briefing.

**Feel (tuned after play-testing):** 1× runs at half the model's speed, so a raid can be followed and
answered. Pacing only changes how fast simulated time passes on screen; every random draw happens once per
event, so results are unchanged. Sound is layered and placed by where each event happens (stereo pan from
the camera, distance from the defended asset muffling and wetting it), over an ambience and a tension drone
that follow the raid's size. A priority mixer, ducking and per-sound gaps keep a swarm readable, and the
frequent sounds are pre-rendered into a few variants at start so dense raids stay light on phones. Bursts of
red flashes and shakes merge into one (no more than about three flashes a second). Controls are at least
42 px (38 px on phones held sideways); the camera is one button that cycles AUTO, DEFENCE, STRIKE and ALL.

### 2.2 Sign-in and battle history

- **Sign in** with Google or an emailed sign-in link: no passwords for players to remember or for us to store.
- **Guest play stays.** A guest's history is kept on the device and moves to the account on first sign-in.
- **History page** lists every battle from both modes:
  - date, mode, scenario, what was defended;
  - grades or score, and key numbers (leakers, interceptors used, accuracy);
  - filters by mode, scenario and date; personal bests; a chart of grades over time.
- **Play this again** reloads the same setup. Later, **Watch replay**: battles are seeded, so a replay is
  just the seed, the settings and the player's recorded actions.
- **Profile:** display name, rank and XP, and a button to delete the account and all its data.
- **Offline:** results wait on the device and upload when the connection returns.

**(built)** Supabase for sign-in and the database. Row-level security means each player can read and write
only their own rows. Its public key is safe in a public repository; secret keys live only in `.env` files that
are never committed.

**As built (Phase 2):**
- **History is a sixth tab, CAREER, on the same page**, not a separate page: it opens instantly and shares the
  sim's setup, so "play again" is one click. Gunner mode still gets its own page.
- **Local first.** Every battle is saved on the device first. The guest and each account have their own slot on
  the device; on first sign-in the player ticks whether to move the guest battles into the account; signing out
  keeps only battles that have not uploaded yet (so a shared computer does not show the last player's history).
- **XP and ranks.** A salvo earns 30 + grade points (defence A 70 … F 0, strike A 30 … F 0) times a challenge
  factor: pattern (raid 1 to US–Israel 1.7) × airbase 1.1 × thin magazines 1.3 × shield size against the preset
  (a bigger shield earns less), clamped to 0.5–3; a new best adds 20 (defence) or 10 (strike). Drills earn 10–20.
  Eight ranks from Recruit (0) to Abhedya (12,000 XP). XP is worked out from the battles themselves, never typed
  in, and the debrief shows the sum.
- **Profile:** display name (rename any time), rank emblem and ladder, battle counts, sync status, sign out,
  delete account (type DELETE to confirm), clear the device's history.
- **History:** salvo and drill rows with date, pattern, place, magazines, grades or share stopped, key numbers
  and XP; filters by kind, pattern, place and date (today, 7 days, 30 days); 20 at a time. The chart shows the
  last 40 salvos' defence or strike grades on grade bands; the best-grades grid covers all 24 setups and each
  cell starts that setup.
- **Sync** turns on only when the build has a Supabase URL and publishable key; the Supabase library then loads
  as its own file (about 60 kB compressed) and never otherwise. Uploads use ids made on the device, so a retry
  cannot double a battle; they retry every 30 seconds and when the connection returns.
- **Email:** Supabase's built-in email only reaches members of the project's team, at 2 emails an hour, so
  custom SMTP is needed before inviting players. The optional 6-digit code needs `{{ .Token }}` in the email
  templates, which new free projects can only edit with custom SMTP.
- **Not yet:** Watch replay (needs the player's actions recorded), Gunner entries (the filter is in place).
  Tested against a stand-in server; a real Supabase project is the owner's step (README, "Online accounts").

**Data (as built,** [`supabase/schema.sql`](../supabase/schema.sql)**)**

| Table | Columns |
|---|---|
| `profiles` | id, display_name, created_at, updated_at |
| `runs` | id (made on the device), user_id, mode, kind, tier, scenario, asset, posture, settings (JSON), seed, grades (JSON), score, xp, stats (JSON), created_at |
| `replays` *(later)* | run_id, actions (JSON) |

XP and rank are not stored in `profiles`: the `my_totals` function adds them up from `runs`, so they cannot drift.
Battle rows can be added but not edited, and `delete_my_account` removes the account and, through cascades, every row.

Sign-in needs the game hosted at a real web address: CI deploys it to GitHub Pages at
`https://yashvardhan45.github.io/abhedya_sim_game/`, which is the address to give Supabase.

### 2.3 Gunner mode (first-person)

**The fantasy:** you hold the last line of the shield. Everything above you has fired; what is left is a
swarm, and your gun or kit decides how much of it gets through.

**Two roles**

| Role | Kit | What makes it play differently |
|---|---|---|
| **AA gunner** | Twin autocannon on a turret | The turret turns with weight; long bursts overheat the barrels; belts need reloading. Unlocks: burst-near-target flak shells, tracer colours. Optional aim-ahead marker on easier difficulties. |
| **C-UAV specialist** | Handheld kit, switch between three tools | **Jammer:** hold the beam on a drone until it drops. **Net gun:** wide spread, close range. **Interceptor drones:** a few per mission, lock on and launch. Jammer and interceptors share one battery. |

**Enemy drones** (game archetypes)

| Type | Behaviour | Counter |
|---|---|---|
| Scout | Slow and high; if it survives, the next wave comes sooner | Priority target |
| Loiterer | Circles, then dives at the defended site | Track it before it commits |
| FPV pack | Small, fast, erratic, arrives in groups | Spread fire, net gun |
| Decoy | Cheap and loud, looks like a threat | Ignore it, save ammo |
| Jam-proof | Ignores the jammer | Needs gunfire or an interceptor |
| Carrier (boss) | Large drone that releases smaller ones | Kill it early |

**Missions and modes**
- Defend a site with a health bar (radar, fuel depot, convoy, village); waves escalate.
- Bonus goals: no leaks, ammo efficiency, no friendly damage.
- **Survival** (endless waves) and a **daily challenge** with the same waves for every player.

**Places and conditions:** desert outpost, mountain post, city rooftop; later a ship deck.
Day, dusk and night (thermal sight); rain, fog and dust.

**Feel:** tracers, explosions, hit markers, kill feed, combo multiplier, screen shake, and 3D sound so you
can hear which way the swarm is coming from. A radar strip or compass shows incoming bearings.

**Controls:** mouse and keyboard (pointer lock), gamepad; on phones, drag to aim with a fire button and
optional tilt-to-aim.

**Scoring:** points per kill, combo, accuracy, and a cost-efficiency bonus (cheap kills score more).

**Progression:** XP and ranks; unlock ammo, sights, gun upgrades (faster turning, cooler barrels) and cosmetics.

**(proposed)** Stylised low-poly cyberpunk art: it matches the HUD, runs on phones, and free assets exist.

**Bridge to Command mode (later):** when a swarm reaches Tier 5 in a Command battle, **Take the gun** drops
you into Gunner mode; how many drones you stop decides how many leak through.

**Engineering:** **(proposed)** Babylon.js, a 3D engine written in TypeScript with particles, on-screen UI,
sound and physics built in. Gunner mode gets its own page and loads the engine only there, so the dashboard
stays light. Models in glTF from free CC0 packs (Kenney, Quaternius) or Blender. Swarms use instancing and
object pools to hold 60 fps.

---

## 3. Roadmap

Each phase ends with a playable build, pushed and hosted.

**Phase 0: foundations (small)**
- [x] ESLint and Prettier: type-checked lint rules and one formatting style, both run in CI. Files in `src/legacy/` and `index.html` join as they are reworked
- [x] GitHub Actions: lint, format check and tests on every push, deploy a playable build to GitHub Pages (live at https://yashvardhan45.github.io/abhedya_sim_game/)
- [x] ~~Refactor the sim so the battle can render into any page~~ not needed: the battle screen reuses the sim's markup (2.1)

**Phase 1: battle screen** *(new feature 1)*
- [x] Briefing room → full-screen battle → debrief
- [x] Pause menu, fullscreen, phone landscape prompt, desktop pop-out
- [x] Sound and impact feedback (flashes, shake, kill feed)

**Phase 2: sign-in and history** *(new feature 2)*
- [x] Google and email-link sign-in, guest mode with sync (built and tested against a stand-in server)
- [x] History (as a Career tab), personal bests, grade chart, "play this again"
- [x] Profile with rank, XP, rename and account deletion
- [ ] Create the Supabase project and switch accounts on (owner; steps in the README)
- [ ] Watch replay (later)

**Phase 3: Gunner mode prototype** *(new feature 3)*
- [x] One location (desert radar outpost), AA gunner role, four drone types (scout, loiterer, FPV, decoy), five waves
- [x] Mouse and keyboard controls; score saved to history (XP: 10, +8 a wave cleared, +20 win, up to 20 accuracy, +10 new best)
- [ ] Playtest: is it fun? Adjust before building more content

**Phase 4: Gunner mode, full**
- [x] C-UAV specialist role (jammer, net gun, interceptors) and all six drone types (jam-proof and carrier added)
- [x] Day, dusk and night; rain, fog and dust; thermal sight. Harder conditions and places pay up to ×1.58 score and XP
- [x] Phone (drag to aim, on-screen buttons) and gamepad controls; graphics quality setting
- [ ] Try it on real phones and a real gamepad; tilt-to-aim
- [x] More locations: mountain post (drones come only through three passes) and city rooftop (closer, from every side)
- [x] Survival: endless growing waves with resupply
- [x] Daily challenge: kit, place, conditions and waves worked out from the UTC date; no upgrades; 25 XP for the first try
- [x] Unlocks by total XP (`src/gunner/gear.ts`): four upgrades per kit, one fitted at a time, and tracer colours
- [ ] Playtest with people: survival length, upgrade balance, XP thresholds

**Phase 5: Command mode depth** *(from the earlier review)*
- [ ] Place batteries on the India map within a budget; terrain hides low flyers
- [ ] Three-mission fictional campaign with tutorial missions
- [ ] Research tree; fog of war and track classification
- [ ] Tier 5 "Take the gun" bridge to Gunner mode

**Phase 6: variety and community**
- [ ] Theatres: western desert, high Himalaya, maritime, space
- [ ] Modifiers: monsoon, night, GPS jamming, two fronts
- [ ] Attacker mode, scenario editor, leaderboards, replays
- [ ] Installable app (PWA); later desktop and phone store builds

**Parked:** asynchronous multiplayer, supply-chain logistics.

---

## 4. Tech stack changes

| Need | Choice | Alternative | Phase |
|---|---|---|---|
| Pages | Battle screen: full-window layer of the briefing page (built). History: a Career tab of the same page (built). Vite multi-page for Gunner mode | Single-page router | 1–3 |
| Code quality | ESLint (typescript-eslint, type-checked) + Prettier (built) | Biome | 0 |
| Tests and deploy | GitHub Actions + GitHub Pages (built) | Vercel or Netlify | 0 |
| End-to-end tests | Playwright | — | 1 |
| Audio | Web Audio API, synthesised layered and positional effects (built) | Howler.js | 1 |
| Sign-in and database | Supabase (built; needs a project to switch on) | Firebase | 2 |
| History charts | Small SVG charts in our own code (built) | Chart.js | 2 |
| 3D engine | Babylon.js (built) | Three.js | 3 |
| 3D models | glTF: CC0 packs + Blender | — | 3 |
| Input | Pointer Lock, Gamepad, touch, device tilt | — | 3–4 |
| Offline and install | vite-plugin-pwa | — | 6 |
| Store builds | Tauri (desktop), Capacitor (phones) | — | 6 |

---

## 5. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| 1 | Battle opens in the same tab or a new window | Same tab, full-screen, with optional pop-out (built this way) |
| 2 | Sign-in provider | Supabase, with Google and email-link sign-in (built) |
| 3 | Hosting | GitHub Pages (built) |
| 4 | 3D engine | Babylon.js (built this way) |
| 5 | Gunner mode art style | Stylised low-poly (built this way) |
| 6 | Build order | Battle screen → sign-in → Gunner mode, as in the roadmap |

---

## 6. Risks and notes

- **Gunner mode is the biggest piece** (new engine, art, controls). The Phase 3 prototype checks it is fun
  before content is built.
- **Older phones** will need low graphics settings in 3D.
- **Public repository:** secret keys are never committed; Supabase row-level security protects each
  player's data; the sign-in screen carries a short privacy note.
- **Email limits:** Supabase's built-in email is for testing only (team members, 2 an hour); set up custom
  SMTP before inviting players.
- **Fiction:** adversaries, places and story stay invented. Gunner mode is arcade-realistic, not a training tool.
