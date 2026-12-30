# Abhedya — Game Plan

*Draft 1 · 24 December 2026; one game on one map since 26 December 2026 (section 1).* Merges the owner's three feature ideas with the earlier design review.
Choices marked **(proposed)** are recommendations awaiting a decision (see [section 5](#5-decisions-needed)).

---

## 1. Vision

**One game, on one map, with one career.**

Decided 26 December 2026: the dashboard, the Salvo Sim, Map Defence and Gunner mode had grown into separate things on
separate pages. They are now one game. The map of India is the main menu and the battlefield:

| Step | What the player does | Came from |
|---|---|---|
| Plan | Buys and places units against what intel shows | Map Defence |
| Defend | Runs the raid in real time, scrambles fighters | Map Defence |
| Take the gun or the drone kit | Switches to first person when a swarm nears any city, any number of times a raid | Gunner mode |
| Fly the fighter | Takes the lead jet of a scramble and fights the bogeys from the cockpit | New, section 2.4 |
| Strike back | Hits a launch site that the sensors traced, for money | Salvo Sim |

- **Removed:** the Geo-Map and Reality Check tabs, the missile cities (an idea, not something found in India), the cyber
  chart, and the Salvo Sim with its drills, 100-trial averages and calibration notes.
- **Simplified on 30 December 2026:** free play and attack mode are one entry that asks for the side; research and the
  armory are one entry; three raids instead of six; a defence budget in rupees; real names; the map as a table model
  with pictures (phase 6, first point).
- **Kept beside the game:** the gun range (the old Gunner mode menu: waves, survival, daily challenge), the armory,
  and the record. Salvos already in a player's history stay there, with their XP.

Sections 2.1 to 2.3 describe how the parts were first built, and are kept as a record.

**Design principles**
1. Fiction first: real systems as inspiration, invented adversaries, places and story.
2. Readable at a glance: the player can always see why something happened.
3. Every feature works on a phone.
4. Each phase ends with something playable.

---

## 2. The three new features

### 2.1 Full-screen battle screen *(replaced by the map, 26 December 2026)*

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
The game downloads the newest 1000 battles, plus the best run of each campaign mission (`my_missions`), so stars are never lost.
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

**In the game:** when a swarm closes in on a city, a card on the map offers **AA GUN** or **DRONE KIT**;
how many drones you stop decides how many leak through.

**Engineering:** **(proposed)** Babylon.js, a 3D engine written in TypeScript with particles, on-screen UI,
sound and physics built in. Gunner mode gets its own page and loads the engine only there, so the dashboard
stays light. Models in glTF from free CC0 packs (Kenney, Quaternius) or Blender. Swarms use instancing and
object pools to hold 60 fps.
*Built differently, 26 December 2026:* the owner asked for a more real-world look, so the low-poly art gave way to
generated scenes with our own shaders (`src/world3d/`); still nothing downloaded.

### 2.4 Fighter mode (cockpit)

**The fantasy:** you scrambled the fighters; now you are the pilot who has to stop what is coming.

- **On the map:** scramble, and the map offers the lead jet while bogeys are within reach. The raid waits. Up to six
  bogeys, three of them jets, become the sortie; the patrol's missiles are the ones you carry.
- **Flying:** turns cost speed, G builds up and darkens the view, slow flight leaves no lift. Flying help keeps turns
  level, stops a climb or a dive at about 60 degrees so that the jet never tips over, levels out above the ground, and
  is on by default. With it on, the mouse moves a ring and the jet flies to it; a thumb, keys or a gamepad steer.
- **Made for people who have never flown:** a lesson in six short parts; one line that always says what to do next, with
  the button to press; the nose settles on a near target; one press dodges a missile (flares and a hard turn); the
  computer picks the weapon and the speed. Each can be turned off.
- **Weapons:** radar-guided missiles (far, needs the target ahead), heat seekers (close), a gun with a lead ring.
  Flares and a hard turn across it beat a missile fired at you.
- **Enemies:** jets break, drop flares and shoot back; cruise missiles run low; drones are slow; decoys waste time.
- **Cockpit:** head-up display, radar, attitude and stores screens, side-stick, head look and target tracking.
- **Places and light** follow the map: mountains, desert, farmland or coast; day, dusk or night.
- **Honest limits:** arcade-realistic. Aircraft, ranges and performance are invented; it is not a flight simulator.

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
- [x] Map defence, now the game itself: place batteries on the India map within a budget; terrain hides low flyers
  - Three fronts (West, Peninsula, All India), two budgets, six raids that grow; intel shows what is coming and where
  - Six units and five threat types; mountain lines block low cover, a radar on a ridge sees over it and farther
  - Cruise missiles pick the least-watched of five routes; radar hunters knock radars out; one fighter scramble a raid
  - Saved between raids; graded and stored in the career like a salvo (XP: 10, +8 a raid, up to 60 for the grade, times
    the front and budget, +15 new best)
- [x] After the first phone playtest (placing and aiming awkward, pace too hard or fast): drag units off their cards,
      raids run at 0.65 of their old speed, more mission credits, a generous budget; in Gunner mode a wider view upright,
      finer thumb aiming, firing by itself on target and a relaxed pace (both the default on touch screens)
- [ ] Playtest map defence with people: difficulty, prices, length of a raid
- [x] Three-mission fictional campaign with tutorial missions (`src/theatre/campaign.ts`), on the map defence rules
  - First light (3 raids: radars, guns, medium missiles), The blind side (4: hills, fighters, radar aircraft),
    Iron rain (5: missile shield, radar hunters); fixed raids, and units released mission by mission
  - Lotus, the controller, gives one tip at a time, points at the map and the button, and can be switched off
  - Three stars a mission (win, 85% shield, a goal of its own); a win opens the next, each star brings 30 credits
  - Progress is read from the career history, so it syncs with an account
- [ ] Playtest the campaign with people who have never seen the game: do the tips teach enough?
- [x] Fog of war and track classification (free play, XP ×1.3): the map shows only what sensors see
  - A new track is only "low" or "high" until sensors identify it: 3 s for a radar, 1.5 s for a radar aircraft, less
    when several look at once; fighters know at a glance, ballistic missiles give themselves away
  - Decoys fly with the cruise missiles and look like them; intel gives ranges and cannot tell them apart
  - Fire rule: on sight (45% less likely to hit, wastes rounds on decoys) or identified only (loses seconds)
- [x] Research tree (`src/theatre/research.ts`): 12 steps in three branches, 24 points, one point per 60 career XP
  - Steps can be swapped between games; the choice is kept on the device, the points come from the career
  - It applies to map defence and the campaign, so later best shields come easier: watch this in playtests
- [ ] Playtest fog with people: is waiting to identify a real choice? Is the XP price of research right?
- [x] "Take the gun" bridge to Gunner mode (`src/core/duty.ts`), in Map Defence and the campaign
  - Offered whenever at least 3 drones head for any city, with or without a gun battery there, and one is close and
    known: a card names the city and both kits, and the city pulses on the map; you get up to 16. Time slows for 7 seconds, once for each city, and the raid waits while you shoot
  - One drone in Gunner mode for each on the map: stopped ones are gone, ones that get past hit the city (−5% each),
    and handing the gun back leaves the rest to the battery
  - Daylight, dusk and night take turns; raids 2 and up bring jam-proof drones, raids 3 and up loiterers
- [x] One game (section 1): the map of India as the main menu, the gun as a frame over the map that opens at once and
      can be taken again and again, Back button for every layer, armory and record as sheets
- [x] Strike back: raids tracked by sensors give their launch sites away; one strike between raids thins what comes from
      there by about a third. Not in the first mission; taught in the second. In tests it barely moves the average
      shield (88.0% against 87.6%), so it is a choice, not a must
- [x] Fighter mode (section 2.4): the cockpit offered on every scramble, and flight training from the menu. In tests a
      steady pilot wins small fights (a jet and a cruise missile) and about half of those against six bogeys
- [x] Real-world look: satellite-style relief map with day, dusk and city lights at night, aircraft outlines, trails
      and explosions; lit terrain, clouds, haze, cities and detailed weapons in the 3D scenes
- [x] Flying fixed after the first playtest: the jet flipped over in a long climb, the ground system fought the pilot,
      turns lost height, and the picture shuddered
- [x] After the second playtest ("no idea what control does what, or what I hit"): the lesson, the line, aiming help, hits
      and misses said out loud. The patrol stays up after a won fight, and the map moves to the fight and marks each kill:
      it used to happen off the screen, so that nothing seemed to have changed
- [x] Slow starts fixed. The page froze for 4 s, half built, while the map's shader compiled: it now compiles in the
      background, four times as fast, behind a loading screen and then a plain map. The cockpit and the gun are compiled
      and drawn once, unseen, while the raid is planned, and a fight waits until its picture is there
  - The picture's detail settles within about a second and is remembered (`src/world3d/detail.ts`). Before, a frame
    counted as 0.1 s at most, so a computer that needed a second for each had to suffer for 30 s
  - On an Intel UHD chip the cockpit went from 22 frames a second for the first 5 s to 60 after the first second
- [x] After the second phone playtest (late steering, dead buttons, also back on the map): pictures no longer pile up in
      front of a slow graphics chip, phones get simpler shaders and fewer triangles, a steering ring that is always
      seen, FIRE says why it cannot shoot yet and fires once it can, and the take-over card no longer lies under the
      buttons on a phone held sideways
- [x] A ten-second trailer opens the page (`src/trailer/`): the map lights up, a drone swarm, the gun, a missile salvo, the
      jet, a kill, an interception above the air, and the title under a shield. It is drawn live from the game's own
      models, in WebGL 2 and without the 3D engine, so the first script is about 70 kB; the game is fetched meanwhile and
      starts up under the title
  - Every cut, line and sound goes by one list (`cues.ts`), 120 beats a minute. The sound is synthesised like the rest
  - No light may blink more than three times a second over more than 2.8% of the screen (WCAG 2.3.1), as it plays
    unasked. The first version broke that at the gun, with 8.8%; now the worst moment has 1.8%. Measure again after
    changing a scene
- [ ] Playtest the cockpit with people, on phones too: mouse feel, difficulty, frame rate on older phones
- [x] The gun and the drone kit explained the same way (`src/gunner/coach.ts`, `lesson.ts`): a one-minute lesson each,
      the line, an arrow to drones outside the picture, hits and blows shown where they happen, the tool picked for the
      player, one sight instead of two
  - Shells mostly miss what is far away: with perfect aim 1% hit an FPV at 400 m, 44% at 200 m. The line says when to
    wait, and the gun that fires by itself on a phone waits too
  - The gentle pace (now the default everywhere) also halves the damage and lets shells burst nearby. A simulated
    beginner who only does what the line says usually sees the last wave at that pace; at the normal pace, wave 3 or 4
- [ ] Playtest the gun with people: is it better than the battery for an average player, and is it offered too often?
- [ ] Playtest strike back: is it worth its price next to another battery?

**Phase 6: variety and community**
- [x] Simpler, and a map to build on (30 December 2026). Numbers further down that speak of six raids, credits, or short,
      medium and long batteries are from before this change
  - Free play asks for the side first, defence or attack; research and the armory are one entry; the chip shows the rank,
    and behind it all eight ranks with what each one takes. The default name "Commander" is gone: it is also a rank
  - Real names: Rohini, Netra, ZU-23, Akash, S-400, and AAD, which is the only one not in service yet. Ranges and
    odds stay invented
  - One defence budget in crore rupees (`State.funds`, with a ledger in `State.book`). A fighter lost costs 1,100, a hit on
    one part of that, a destroyed radar or battery half its price at once and money again to repair. Cities no longer
    heal by themselves: each point costs money (`mending`)
  - Three raids a game, at the strengths of the old raids 2, 5 and 8 (`STRENGTH`)
  - The land is a tilted table model with raised mountains (`tilt.ts`, `relief.ts`), and everything on it is a picture made
    with Blender scripts (`tools/pictures/`, 45 degrees, 1.5 MB). Units keep a distance from each other and from the
    houses of a city; the picture follows the pointer in green or red before it is placed
  - In tests a simple planner wins every steady game on a standard budget with 88 to 99% shield, and 40 of 42 on a lean
    one with 73 to 91%; with changing raids 68 to 89%, losing 2 of 42. Doing nothing loses in raid 1 or 2. In attack
    mode a plain mixed plan wins 40 to 65% on every front; over All India it must strike two cities in a raid
- [ ] Playtest: is the money tight enough to make repairs a choice? Is the third raid too sudden?
- [x] An attack mission in the campaign (30 December 2026): mission 4, War game. Lotus defends Mumbai, Nagpur and Hyderabad,
      and the player attacks, as an exercise. A win in mission 3 opens it; the first three are as they were
  - The first shield is hidden and always the same (`posts` in `SCENARIOS.m4`), so the tips can point at a real gap: a
    wall on the coast at Mumbai, and Hyderabad with guns but no radar. After that the computer builds as in free play
  - The tips teach scouting in raid 1, radar hunters and waves in raid 2, ballistic missiles in raid 3
  - Stars: win; break it by the second raid; cost the defender ₹1,000 cr in batteries and fighters. Stars from the
    missions before bring ₹5 cr each to the raid budget. Research changes nothing here: it is for the player's own shield
  - In tests a newcomer who follows the tips, scouts, and goes where fewer batteries were seen wins 83% of 400 games,
    28% by the second raid. Without hunters or waves it is 63%, with a third of the money left over 58%, with raids at
    random 11%
- [x] Hold a raider card to keep adding (30 December 2026), in the campaign and in free play: eight packs a second after a
      third of a second, until the finger lets go, slides off or scrolls, or no more can be added (`src/theatre/hold.ts`).
      The keys 1–6 and Enter keep the same pace. The last raid's money goes in 5 holds instead of about 45 taps
- [ ] Playtest the war game: is it clear that Lotus is the opponent, and do people scout again in raid 2? Is holding a card
      too fast to stop at the number you want?
- [x] Four theatres in free play, on the same map of India, each with one rule of its own (`SCENARIOS` in
      `src/theatre/sim.ts`):
  - Desert line (Jaisalmer, Bikaner, Jodhpur): radars see 30% farther near the ground, but drones come in raids of up
    to 74 and radar hunters from raid 2
  - High Himalaya (Srinagar, Leh, Shimla): a radar sees half as far from a valley and twice as far from a crest;
    cruise missiles from raid 1, no ballistic ones
  - Western seaboard (Mumbai, Goa, Kochi, Lakshadweep): units can stand on ships near the cities, for 25% more
  - Edge of space (Bhopal, Nagpur, Hyderabad): ballistic missiles from raid 1; one stopped inside the ring round a city
    still costs it 12%, so the missile shield belongs out in front
  - In tests a simple planner wins 8 of 8 steady games on every budget with a clear picture. On a standard budget following the rule is worth
    4 points of shield in the Himalaya (much more in fog), 4 on the seaboard and 12 at the edge of space
- [ ] Playtest the four theatres: are the rules noticed, and are they worth following?
- [x] Raid modifiers in free play ("Changing raids", XP ×1.25): raid 1 is plain, raids 2 to 5 bring each modifier once,
      raid 6 brings two. Intel tells the player before the raid. Night was already part of every game
  - Monsoon: radars see 35% less far near the ground (radar aircraft do not care), guns and lasers hit 40% less often,
    drones fly slower. In the gun it rains; in the cockpit heat seekers see less far
  - GPS jamming: a marked zone before one city where medium and long missiles, and the patrol, hit about half as often.
    The answers are guns, a place outside it, or striking the launch site it comes from. Interceptor drones and radar
    missiles need about twice as long to lock on
  - Two fronts: about a third more raiders, half on one city and half on another from another side, 16 s later
  - In tests a simple planner keeps 80% shield instead of 87% on a standard budget, and wins 23 of 24 games. All
    India on a lean budget in fog is very hard: 2 wins of 8, against 6 of 8 with steady raids
- [ ] Playtest changing raids with people: do they move their batteries, or ignore the warning?
- [x] Attack mode (`src/theatre/attack.ts`): a war game on all seven fronts against a
      computer that places its batteries first
  - The player sees the batteries, picks a launch site, a city and one of three waves, and adds raiders from a limited
    stock. Later waves wait for the order, and cruise missiles then look for the gaps there are
  - Breaking the shield below 50% within six raids wins; the sooner, the better the grade. Saved, recorded and graded
    apart from the defences. Research does not count: it belongs to the player's own shield
  - The defender has about the money a player would have, corrected front by front (below), and prepares for everything, but first of all for what was hit last
  - Its opening differs from game to game: which city it cares for most, and which side of each city the batteries stand
    on. The map beside the menu shows the defence that START plays
  - Drones, jets and cruise missiles are kept short (1.5 times what the front usually sends, less in the desert, more
    at the edge of space), so that no one kind is the
    answer to everything
  - Games won in tests, 24 a front for each line, 8 a front for the planner:

    | Way of attacking | Thin shield | Standard shield | Strong shield |
    | --- | --- | --- | --- |
    | Raiders spread at random | 23 of 168 | 5 of 168 | 0 of 168 |
    | One kind only, at one city (four kinds) | 39 of 672 | 10 of 672 | 4 of 672 |
    | A mix at one city, hunters and decoys as wave 1 | 130 of 168 | 121 of 168 | 30 of 168 |
    | A planner that tries 14 plans before each raid | 56 of 56 | 56 of 56 | 54 of 56 |

  - The fronts are now about equally hard (`war` in `SCENARIOS`, guarded by `tests/red-balance.test.ts`). Four plain
    mixed plans together win 39 to 55% of their games on every front with a standard shield; before, it was 4% in the
    desert, 6% at the edge of space and up to 69% in the west and on the seaboard. With the batteries hidden: 36 to 63%
  - The reasons were money and stock. At the edge of space the defender was paid 40% more than in the west, and the
    attacker had credits left that no raider was for sale for. In the desert the cities are so close together that one
    long-range battery covers two
  - Thin and strong shields now have an eighth less and a sixth more money. A fifth less and a quarter more was too much
    on top of the correction for each front
  - Weak spots: in the desert a thin shield still falls to raiders spread at random (19 of 24). With hidden batteries,
    good planning pays off more at the edge of space and in the desert than on the peninsula. Over All India a strong
    shield is easier to break than elsewhere
- [ ] Playtest attacking: do people use the waves, and find the gaps the dashed line shows?
- [x] Attacking with the defence hidden until a scout finds it (`scout` and `sighted` in `src/theatre/sim.ts`): how attack mode
      starts now, XP ×1.25; "In the open" shows every battery as before
  - Up to three scouts before each raid, 12 credits each, along the chosen way. A scout shows what it passes and what
    shoots at it, and flies until it is shot down: about half of what guards a city. Another launch site shows more
  - Batteries that shoot show themselves. Radars stay dark until a scout or a radar hunter finds them
  - Cruise missiles, and the dashed line, steer clear only of the radars that have been found
  - What the defender adds stays hidden, and everything is shown when the game is over
  - In tests a planner that tries many plans before each raid, on a standard shield: it wins 56 of 56 games when it sees
    everything, 41 of 84 when it never scouts, and 56 of 84 when it sends three scouts from two sides before each raid
- [ ] Playtest hidden batteries: do people scout, and do they use what they find?
- [ ] Scenario editor, leaderboards, replays
- [ ] Installable app (PWA); later desktop and phone store builds

**Parked:** asynchronous multiplayer, supply-chain logistics.

---

## 4. Tech stack changes

| Need | Choice | Alternative | Phase |
|---|---|---|---|
| Pages | One page for the whole game, with layers for sheets; Vite pages of their own for the gun and the cockpit, shown in a frame (built) | Single-page router | 1–3 |
| Code quality | ESLint (typescript-eslint, type-checked) + Prettier (built) | Biome | 0 |
| Tests and deploy | GitHub Actions + GitHub Pages (built) | Vercel or Netlify | 0 |
| End-to-end tests | Playwright | — | 1 |
| Audio | Web Audio API, synthesised layered and positional effects (built) | Howler.js | 1 |
| Sign-in and database | Supabase (built; needs a project to switch on) | Firebase | 2 |
| History charts | Small SVG charts in our own code (built) | Chart.js | 2 |
| 3D engine | Babylon.js (built) | Three.js | 3 |
| 3D models | Generated in code, with our own shaders (built) | glTF: CC0 packs + Blender | 3 |
| Input | Pointer Lock, Gamepad, touch, device tilt | — | 3–4 |
| Offline and install | vite-plugin-pwa | — | 6 |
| Store builds | Tauri (desktop), Capacitor (phones) | — | 6 |

---

## 5. Decisions needed

| # | Decision | Recommendation |
|---|---|---|
| 1 | Separate modes or one game | One game on the map of India (decided 26 December 2026) |
| 2 | Sign-in provider | Supabase, with Google and email-link sign-in (built) |
| 3 | Hosting | GitHub Pages (built) |
| 4 | 3D engine | Babylon.js (built this way) |
| 5 | 3D art style | Realistic look, generated in code (asked for 26 December 2026; replaced the low-poly art) |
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
- **Fiction:** adversaries, places and story stay invented. Gunner and fighter mode are arcade-realistic, not
  training tools.
