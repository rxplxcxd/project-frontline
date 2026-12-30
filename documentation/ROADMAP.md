# Development roadmap

No dates: a stage ends when everything in it is verified in the running game. What each requirement is,
how far it is and how that was checked stands in
[PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md); the maps have their own page,
[MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md). Nothing is taken off this list without being done or
without the owner's word. Words for how far something is (conceived, implemented, tested, checked in the running game,
verified on hardware) are defined in [TEST_STRATEGY.md](TEST_STRATEGY.md).

## Order of work (owner's directive of 2026-12-24: core gameplay first)

What makes a complete game comes first, what decorates it comes last. **P0** core functions and blockers · **P1** a
complete game: maps, modes, platforms · **P2** more weapons, progression, operators · **P3** cosmetics, seasons, extras.
▶ marks what is being worked on right now. Nothing was taken off the list; what was cosmetic moved to the end, with
everything made for it kept in the project.

"A finished Battle Royale matters more to me than ten new skins. Ten complete maps matter more than a perfectly decorated
lobby. And convincing weapon handling matters more than 200 weapons that all feel the same."

Two things run side by side whenever they do not touch each other: while the machine bakes light or runs tests for one item,
the next one is written.

### P0: the game itself has to feel right

| # | What | State | Exists already | Needs |
|---|---|---|---|---|
| K1 | Credible people instead of the old doll (0.12.0) | done | – | – |
| K2 | Weapon handling I: one model for weight, inertia, sway, breath, steps, landing, recoil and aiming; every weapon with a character of its own; accepted in the running game at 30, 60 and 120 pictures a second with mouse, touch and controller (0.13.0) | done | [WEAPON_HANDLING.md](WEAPON_HANDLING.md) | – |
| K3 | Weapon handling II: exhaustion, stress and cold; a reload that can go wrong under stress (0.14.0) | done | [WEAPON_HANDLING.md](WEAPON_HANDLING.md) section 5 | K2 |
| K4 | Real hands with fingers and the sleeves of the person one plays, closed round every weapon and every thing one carries; the blow with the weapon made anew (0.15.0) | done | [CHARACTER_ANIMATION_PIPELINE.md](CHARACTER_ANIMATION_PIPELINE.md) section 7 | – |
| K5 | Reloads of their own for every weapon: magazine out of the pouch, into the well, bolt; empty and half full; interrupted (0.16.0) | done | [WEAPON_HANDLING.md](WEAPON_HANDLING.md) section 6 | K4 |
| K6 | Armour plate, bandage, every medicine, grenades: movements of their own; the blow gets its jolt on contact (0.17.0) | done | [CHARACTER_ANIMATION_PIPELINE.md](CHARACTER_ANIMATION_PIPELINE.md) section 8 | K4 |
| K7 | One's own body: sprint, slide, lie down, climb, vault, ladder, zipline, change and look at the weapon (0.18.0) | done | [CHARACTER_ANIMATION_PIPELINE.md](CHARACTER_ANIMATION_PIPELINE.md) section 9 | K2, K4 |
| K8 | Others: walking in every direction, sprint, crouch, prone, climb, vault, reload, strike, heal, in step online | done (0.19.0) | recorded walking, running, kneeling; grips | K5, K6 |
| K9 | Hits and damage: zones, penetration, distance, armour, delay online, every weapon checked against its numbers | done (0.19.0) | tests for zones, sights, lag compensation | – |
| K10 | Opponents: cover, flanking, working together, different characters, believable aim | done (0.19.0) | five difficulties, gear, navigation on all maps | – |
| K11 | Sound I: shots of every weapon from recorded layers, near, far, inside, suppressed; reloads, bolts, gear | done (0.19.0), not judged by ear yet | 169 recorded sounds of the world; list of 109 CC0 packs | K5 |
| K12 | Sound II: steps by ground and wetness, a bed of sound for every map | done (0.20.0) | fifteen grounds, twelve loops, nineteen far sounds, all CC0; not judged by ear yet | – |
| K13 | Sound III: distance, direction, walls that muffle, rooms that answer, priority, central events, 500 to 1,000 recordings with licence list | done (0.20.0) | 566 sounds from 915 recordings, listed; the way of a sound worked out by rays | K11, K12 |
| K14 | Optics I: only the glass magnifies, eye relief, smooth zoom, the whole row of scopes | done (0.19.0) | clear view through every sight, one prism, one scope | K2 |
| K15 | Optics II: thermal, night vision, magnifiers that flip away, hybrids, reticles to choose | done (0.20.0) | four sights, marks and pictures to choose, bought with credits | K14 |
| N | **Real night**: nearly black but for the moon, lamps, muzzle fire and blasts; stars, meteors, northern lights where they belong; rule for every night map and Night Watch | done (0.21.0); a night for the island comes with its map work | baked light split into lamps and sky | K15 |
| K16 | Matches without a hitch: every mode from the first second to the result on every map, stalls, lost connections, every error with a way out | done, 0.21.1 | stall finder, loading card, crash help | – |
| K17 | iPhone: dark bar at the bottom, island loads and stays | waits for the owner | fixed in 0.9.3 and 0.9.4, tested in emulation | the owner's phone |

### P1: a complete game

| # | What | State | Exists already | Needs |
|---|---|---|---|---|
| NW | **NIGHT WATCH worked out**, on paper only: [horde](NIGHT_WATCH_HORDE_ARCHITECTURE.md), [perks](NIGHT_WATCH_PERK_IDENTITY.md), [story and radio](NIGHT_WATCH_NARRATIVE_RADIO.md), [rounds](NIGHT_WATCH_ROUND_DRAMATURGY.md), [torch](FRONTLINE_FLASHLIGHT_SYSTEM.md). Written while the machine ran the acceptance of 0.21.0, so P0 lost no time to it | done (paper), 2026-12-28 | [directive of 2026-12-28](directives/NIGHT_WATCH_DIRECTIVE.md), [bible](ZOMBIES_MODE_BIBLE.md) L to N | – |
| V1 | Rounds, roles and objectives; with them **Search and Destroy** | done, 0.22.0 | five modes in one rule book (`MODES`) | – |
| V2 | **King of the Hill** and **Capture the Flag** | done, 0.23.0 | zones of Domination | V1 |
| V3 | Kit for maps: doors, levers, lifts, trains, places that move with people on them, water and power as tables (decided by the server), points for every mode, sound of their own, checks for walkability, spawns and cover. First used on Blackwater (the big wave) and Dead Freight (through train, signal box, crane) | ✅ Dead Freight with 0.24.0 (trains, points, crane, desks, levers), Blackwater with 0.25.0 (the big wave, list, loose cargo, water in the hold, ballast pumps). Doors and lifts have their table and their checks, but no map uses them yet | builder, flow audit, light bake, walk through every place | V1 |
| V4 | Map 3, **Deepwater** | ✅ 0.26.0 | [full concept](maps/DEEPWATER.md): fire water, power, light, the bridge that is severed, props | V3 |
| V5 | Map 4, **High Stakes** | ✅ 0.27.0 | [full concept](maps/HIGH_STAKES.md): lockdown, vault, balconies, props | V3 |
| V6 | Map 5, **Sunfall** | ✅ 0.28.0 | [full concept](maps/SUNFALL.md): tide | V3 |
| V7 | Map 6, **Cold Storage** | ✅ 0.29.0 | [full concept](maps/COLD_STORAGE.md): thermal network, freeze cycle | V3, K3 (cold) |
| V8 | Map 7, **Last Train** | ✅ 0.30.0 | [full concept](maps/LAST_TRAIN.md): the train one rides between two platforms | V3 |
| V9 | Map 8, **Final Cut** | ✅ 0.31.0 | [full concept](maps/FINAL_CUT.md): revolving stage | V3 |
| V10 | Map 9, **Paper Wings** | ✅ 0.32.0 | [full concept](maps/PAPER_WINGS.md): dust front and engine | V3 |
| V11 | Map 10, **Skyhook** | ✅ 0.33.0 | [full concept](maps/SKYHOOK.md): lifts, gondolas, gusts | V3 |
| V12 | **Battle Royale** 1/5: plane, jump, parachute | done | island, models of plane and parachute accepted | – |
| V13 | Battle Royale 2/5: loot, inventory, backpacks, calibres, rarities, tables per place | done | loot spots, medicine, grenades | – |
| V14 | Battle Royale 3/5: zone, warnings, minimap and world map | done | map screen | – |
| V15 | Battle Royale 4/5: up to 49 opponents who land, search, fight each other | done | island navigation, bots with gear | V13, K10 |
| V16 | Battle Royale 5/5: whole course from the lobby to the result | done | results for 50 players | V12 to V15 |
| V17 | **Extraction** 1/2: raid with loot, stash, what one risks to lose | first version done (0.37.0, offline; what is left: bible section L) | [bible](EXTRACTION_MODE_BIBLE.md) | V13 |
| V18 | Extraction 2/2: guards, tasks, exits, whole course | first version done (0.37.0, offline; what is left: bible section L) | – | V17, K10 |
| V19 | **Prop Hunt**: hide as a thing, search, rounds | done (0.42.0) in its first version | [design](PROP_HUNT_GDD.md) and what is left (section 8), [architecture](PROP_HUNT_ARCHITECTURE.md) | V1 |
| V20 | **Zombies** 1/2: first the two proofs (100 infected with attacks on the server, 100 baked figures on a real phone), then crowd figure, the infected (models, movement, behaviour), waves | first version done (0.36.0, offline, Dead Freight; what is left: bible section O) | [bible](ZOMBIES_MODE_BIBLE.md), skeleton, navigation, destruction | NW, V32, V1, V3, K10 |
| V21 | Zombies 2/2: points, barricades, weapons to buy, whole course alone and together | first version done (0.36.0, offline, Dead Freight; what is left: bible section O) | – | V20 |
| V22 | Server for matches with other people: comparison with costs, a proposal (**nothing is booked without the owner's yes**) | compared and proposed (2026-12-30), waits for the owner | [comparison](SERVER_COMPARISON.md) | the owner's decision |
| V23 | Accounts with Google and e-mail | built 0.46.0; needs two settings by the owner | public configuration received | settings only the owner can make |
| V24 | Progress in the cloud: profile, statistics, inventory, history; rules; two devices | built 0.46.0 with V23; not proven by a server | local profile with migration and export | V23 |
| V25 | Saving that never loses anything: backup copy, import, full storage, private mode | done (0.43.0) | `vault.test.ts`, `menu.mjs --only=saving` | – |
| V26 | iPhone Safari sideways (upright only shows a card since 0.18.0), tablets, desktop browsers, controller | open | emulated in the tests | real devices |
| V27 | Speed and loading: measured on real devices, smaller download, steady frames | open | quality profiles, memory work of 0.9.4 | real devices |
| V28 | Online under bad conditions: delay, loss, jitter, change of host | done (0.43.0) but for a change of host: with one server there is none to change to | `rough-line.test.ts`, `online.mjs --rough` | – |
| V29 | Interiors with character, no unexplained dark, story in the rooms | open | library furniture, baked light | V3 (doors) |
| V30 | Island: facades, roofs, trees, sky, roads | open | light and ground | – |
| V31 | Walk through every map in every version, same quality everywhere; real names on foreign models painted over | open | `walk.mjs`, both arenas done | V4 to V11 |
| V32 | **Torch for the whole game**: in the hand and on the weapon, moves with what carries it, quality steps, seen by others; without a battery in the ordinary modes, with one in Night Watch, Battle Royale and Extraction | done (0.39.0) but for: a pattern of the glass, measuring on a real phone, batteries in Battle Royale and Salvage (they have no dark setting yet) | [design and six steps](FRONTLINE_FLASHLIGHT_SYSTEM.md) | NW, K14 |
| V33 | **Chapters and seasons**: one frame for four calendars (Night Watch, Extraction, Battle Royale, ordinary modes), watch book, finds kept on the device; no story ever expires | open | [story](NIGHT_WATCH_NARRATIVE_RADIO.md) G | V21; accounts not needed |
| V34 | Deepwater: railings that end in a doorway, doors that lead half onto the water; red emergency light on a phone; a check for it on every map | done, 0.41.0 | Landings and railings on the splash deck, `tests/unit/doors.test.ts` walks through every door of the ten maps; reported by the owner on 2026-12-29 | V21 |
| V35 | **Play menu**: choosing mode and map clearly sorted, on every screen size (owner, 2026-12-29: too crowded on an iPhone 15 Pro Max with seven modes and seven maps): the match in three cards, each opens its choice | ✅ 0.29.0, proven on three sizes of screen in the browser, not on a real phone | `menu.mjs --only=sizes,keys` | – |
| V36 | **Setting of the map by choice** in matches against bots (owner, 2026-12-29): day, night, weather, always with a picture; online the game decides week by week | ✅ 0.30.0, proven on three sizes of screen in the browser, not on a real phone | `menu.mjs --only=sizes,play` | V35 |
| V37 | **Living worlds A and B**: audit of all maps, their interactions, materials, reactivity, XP and performance risks, then a plan in order of weight and a recommended first slice | ✅ 2026-12-29: [LIVING_WORLDS_AUDIT](LIVING_WORLDS_AUDIT.md) | [directive](directives/LIVING_WORLDS_DIRECTIVE.md) | V11, V16 |
| V38 | **Living worlds C**: one map as the reference: hands that work a real machine, a consequence worth it, sound, XP that cannot be farmed, surroundings that react, on a phone and online. Plan: Dead Freight, the signal box (audit, section 8); its shared parts A1 to A3 before Zombies, which needs the same hands | done (0.35.0) | – | V37 |
| V39 | **Living worlds D and E**: what has proven itself on the other maps, each with its own identity; validation | ▶ hands, wind, dust, rings, Last Train and Sunfall in 0.44.0; Blackwater, Deepwater, High Stakes, Cold Storage, life and secrets open | `machines.mjs`, `wind.mjs`, `wind.test.ts` | V38 |
| V40 | **Map of the island** (owner, 2026-12-30, with a picture of the look): the island from the air, zoom with two fingers or wheel, waypoints on map, minimap, compass and in the world, places of missions the same way | ✅ 0.38.0, proven with mouse, touch emulation and controller, not on a real phone | [island bible](MERIDIAN_ISLAND_MAP_BIBLE.md) | V14 |
| V41 | **Fists and blades** (owner, 2026-12-30): blows with empty hands and a crosshair, blades with camos, Night Watch begins with a blade and the first gun is bought | done (0.40.0) | – | V32 |

### Dependencies and parallel packages

What has to be finished before something else, for all of P0 and P1. Arrows mean "is needed by".

```mermaid
graph LR
  K7[K7 own body] --> K8[K8 others]
  K8 --> K10[K10 bots]
  K9[K9 hits] --> K10
  K11[K11 shots] --> K13[K13 distance, walls]
  K12[K12 steps, beds] --> K13
  K14[K14 glass] --> K15[K15 thermal, night]
  K10 --> K16[K16 whole matches]
  K13 --> K16
  V1[V1 rounds, S&D] --> V2[V2 KOTH, CTF]
  V1 --> V19[V19 Prop Hunt]
  V3[V3 map kit] --> MAPS[V4 to V11 maps]
  NW[NW Night Watch on paper] --> V32[V32 torch]
  V32 --> V20
  V3 --> V20[V20 Zombies]
  V1 --> V20
  K10 --> V20
  V13[V13 loot, inventory] --> V15[V15 landing bots]
  K10 --> V15
  V12[V12 plane] --> V16[V16 BR whole]
  V14[V14 zone] --> V16
  V15 --> V16
  V13 --> V17[V17 Extraction raid]
  V17 --> V18[V18 guards, exits]
  K10 --> V18
  V22[V22 server] --> V23[V23 accounts]
  V23 --> V24[V24 cloud]
  V24 --> PUB[public Extraction, tables]
```

**What can go on side by side** (each package has files of its own, so that nothing is merged twice):

| Package | Items | Its files | Collides with |
|---|---|---|---|
| **People** | K8, later I6 | `engine/characters.ts`, `engine/otherHands.ts`, `game/figures.ts` | Bots only where new movements are sent |
| **Rules** | K9, V1, V2 | `game-core/src/{combat,modes,match}` , server room | Bots, K16 |
| **Bots** | K10 | `game-core/src/bots` | Rules at the hearing and target tables |
| **Sound** | K11 to K13 | `engine/audio`, `content/audio`, tools for clips | nobody: runs beside everything |
| **Optics** | K14, K15 | `engine/sights`, `engine/viewmodel.ts` | People at the hands |
| **Map kit** | V3, then one map after another | `game-core/src/maps`, `engine/stage.ts` | Rules at the objectives |
| **Assets for maps** | search, licences, models | `content/`, `tools/` | nobody |
| **Island** | V12 to V16, V30 | island data, `game/br` | Map kit at lifts |

**Owner's order of 2026-12-29 (goes before everything below):** all maps (V7 to V11; the play menu, V35, came with V7) → **Battle Royale** (V12 to V16; the owner moved it before Zombies the same day) → audit for living worlds (V37; its plan decides where V38 and V39 go) → torch (V32, Zombies stand on it) → Zombies (V20, V21) → Extraction (V17, V18) → the rest of P1, beginning with V34.

**Order now:** K17 when the owner has the phone at hand → P1 from V2 on (V2 runs). While the machine tests one package,
the next one is written; heavy tests never run two at a time. K17 waits for a person, not for code, and holds up nothing.
**Critical chain:** K8 → K10 → V20, V15, V18: good bots are what three modes stand on. V3 is what eight maps stand on: it is built with two proofs, Blackwater's
wave and Dead Freight's train, and with people *carried* by something, because Last Train, Skyhook and Final Cut are nothing without it.

### P2: more to play with

| # | What | State | Exists already | Needs |
|---|---|---|---|---|
| I1 | Rocket launcher, grenade launcher, breaching charge | open | drafts of both models, blast and damage model | K4 to K6 |
| I2 | Thirty outstanding weapons 1/3: plan for the classes, burst rifle, light machine gun, battle rifle, second pistol, revolver, second shotgun … | open | generator for weapons, six finished | K2, K5, K11 |
| I3 | Thirty outstanding weapons 2/3 | open | | I2 |
| I4 | Thirty outstanding weapons 3/3 | open | | I3 |
| I5 | Attachments: stocks, grips, magazines, muzzles, lights, bipods, rails; bench | open | 13 attachments, bench | K14 |
| I6 | Operators 1/2: base for eight specialisations, rules that keep it fair | open | 27 people, three kits | K10 |
| I7 | Operators 2/2: 30 to 50 characters, abilities, movements, voices, ways to get them | open | | I6 |
| I8 | Credits and prices worked out and simulated | open | rules in `progression.ts` | – |
| I9 | Vehicles one can drive, on touch as well | open | models with real wheels | V16 |
| I10 | Aiming by tilting the phone | open | – | – |

### P3: cosmetics, seasons, extras

| # | What | State | Exists already |
|---|---|---|---|
| S1 | Christmas in the hall | on hold | models, placements, scripts and a list of what is left in `content/season/xmas/`; light, loader and calendar are missing |
| S2 | Seasonal shelf in the shop | on hold | – |
| S3 | North Pole Command: Santa, elves, security, a hat whose pom-pom swings | on hold | models of hats, coat, boots, sack |
| S4 | Snowballs, festive shots, lights round the weapon | on hold | – |
| S5 | Camouflages: catalogue of more than 100, the thirty strongest built, moving ones | on hold | ten camos, `engine/paint.ts`, first research |
| S6 | Charms, stickers, emblems on the weapon | on hold | two charms owned |
| S7 | Things that swing: charms, straps, chains, cloth, backpacks | on hold | – |
| S8 | Maps that follow the season | on hold | – |
| S9 | Easter Operations, Heartbreak Division, Halloween, New Year, summer and more | on hold | – |
| S10 | Further versions of the ten maps (three or four each) | on hold | list in the map tracker; real models of exactly that time, nothing modern: rule and candidates in [ERA_MODELS](ERA_MODELS.md) |
| S11 | From thirty weapons to about 200 in fifteen classes | on hold | – |

A premium currency stays a document until the owner decides otherwise. No payments, no random boxes.

### Where the earlier stages went

C → K2, K3 · D → K4 to K8, launchers → I1 · E → K11 to K13 · F → K14, K15, attachments → I5 · G → V3 to V11, S10 · H → V23, V24 ·
phase 2 → V12 to V16 · phase 4 → V22 · graphics → V29 to V31 · N1 → S1, S2, I8 · N2 → S3, S4 · N3 → S7 · N4 → S5, S6 · N5 → I5 ·
N6 → I6, I7 · N7 → S8 · N8 → I2 to I4, S11 · N9 → S9. Finished before: A, B, M1, M2, M3.

## Details that came with the original roadmap

### Phase 1, universal destruction
Done except the explosive weapons (I1).

### Phase 2, Battle Royale on Meridian Island
Playable alone against up to 49 bots, testable without a server for fifty people.
1. Plane with a random course, jump when the player decides, parachute with steering, landing, cutting the
   chute; touch, keyboard, controller.
2. Loot and inventory: all weapon classes, attachments, medicine, ammunition by calibre, backpacks, gear,
   as visible 3D models, with rarities and tables per place.
3. Zone: random circles, phases, warnings, rising damage, minimap and world map.
4. Bots that land, choose places, loot, change weapons, search buildings, use cover, heal, use plates, follow
   the zone and fight each other, in several difficulties.
5. Lobby → plane → jump → landing → loot → fights → zones → last survivor → result screen with statistics.

### Phase 3, maps
V3 to V11. Every map gets a complete walk through all places in every version.

### Phase 4, hosting
Free tiers, VPS, game hosting and serverless compared for up to 50 players per match: monthly cost,
processor, memory, traffic, latency, matches, availability. A concrete, cheap proposal. **Nothing is booked
or set up without the owner's approval.** After that: `wss://` address, region tag, health page.

### Graphics follow-up
1. Interiors with light and character of their own, enemies recognisable in the dark, no unexplained black.
2. Outdoors with more detail and individual objects; island facades, roofs, trees, ground, sky.
3. First-person arms, weapons and operators at the level of the maps.
4. The same quality on every map; the look of the arenas since 0.9 is the minimum.

### Further systems
- Doors with server state; more to use and to discover (V3).
- Accounts beyond V24: rewards given by the server, private lobbies with invite code, parties, statistical
  aim analysis, reports. Ranked play only after that.
- Live operation: a content list from the server (operations, challenges, offers without a new build),
  seasonal sets with dates.

### Technical
- Measurements on real phones and weak PCs, profiles tuned to them.
- Smaller first download: the program went from 1.62 to 1.06 MB in 0.10.1; what is left is the menu apart from the match code. (Compressed textures are done since 0.9.4: squeezed in the browser, see DECISION_LOG 15.)
- Network tests with delay and loss, tuning of the interpolation delay.
- Automated controller test; import of an exported profile.

### Own ideas, named to the owner, not promised
Replay of the shot after a death, performance test in the menu, a visibility check for every map, a guided
first round.

## Done so far
- **Phase 0**: feasibility, engine decision (Babylon.js), monorepo, documentation, CI/CD to Pages.
- **Phase 1 of the first plan** (vertical slice): Blackwater, TDM, FFA, Kill Confirmed, Domination, training, six
  weapons with attachments, bots in five difficulties, progression, offline play, authoritative online
  prototype, PWA, automated tests.
- Dead Freight; Meridian Island as a landscape to roam; 1,614 checked models; new HUD and touch controls; new
  light and materials on both arenas; destruction on every map; relevance culling, reconnecting, touch,
  control, camera, tracer, sound, brand and island tests.
