# Development roadmap

No dates: a stage ends when everything in it is verified in the running game. What each requirement is,
how far it is and how that was checked stands in
[PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md); the maps have their own page,
[MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md). Nothing is taken off this list without being done or
without the owner's word.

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
| K5 | Reloads of their own for every weapon: magazine out of the pouch, into the well, bolt; empty and half full; interrupted | ▶ now | moving magazines, bolts, triggers on all six models; the weapon comes up and shows its well, sounds follow the hands (0.14.0); the hand grips the magazine and a shell (0.15.0) | K4 |
| K6 | Armour plate, bandage, every medicine, grenades: movements of their own; the blow gets its jolt on contact | open | gear works, a grip of its own for every thing, both hands (0.15.0); movements are simple | K4 |
| K7 | One's own body: sprint, slide, lie down, climb, vault, change and look at the weapon | open | movement works, the weapon shows little of it | K2, K4 |
| K8 | Others: walking in every direction, sprint, crouch, prone, climb, vault, reload, strike, heal, in step online | open | recorded walking, running, kneeling; grips | K5, K6 |
| K9 | Hits and damage: zones, penetration, distance, armour, delay online, every weapon checked against its numbers | open | tests for zones, sights, lag compensation | – |
| K10 | Opponents: cover, flanking, working together, different characters, believable aim | open | five difficulties, gear, navigation on all maps | – |
| K11 | Sound I: shots of every weapon from recorded layers, near, far, inside, suppressed; reloads, bolts, gear | open | 169 recorded sounds of the world; list of 109 CC0 packs | K5 |
| K12 | Sound II: steps by ground and wetness, a bed of sound for every map | open | synthesized steps | – |
| K13 | Sound III: distance, direction, walls that muffle, rooms that answer, priority, central events, 500 to 1,000 recordings with licence list | open | HRTF, zone reverb | K11, K12 |
| K14 | Optics I: only the glass magnifies, eye relief, smooth zoom, the whole row of scopes | open | clear view through every sight, one prism, one scope | K2 |
| K15 | Optics II: thermal, night vision, magnifiers that flip away, hybrids, reticles to choose | open | – | K14 |
| K16 | Matches without a hitch: every mode from the first second to the result on every map, stalls, lost connections, every error with a way out | open | stall finder, loading card, crash help | – |
| K17 | iPhone: dark bar at the bottom, island loads and stays | waits for the owner | fixed in 0.9.3 and 0.9.4, tested in emulation | the owner's phone |

### P1: a complete game

| # | What | State | Exists already | Needs |
|---|---|---|---|---|
| V1 | Rounds, roles and objectives; with them **Search and Destroy** | open | five modes in one rule book (`MODES`) | – |
| V2 | **King of the Hill** and **Capture the Flag** | open | zones of Domination | V1 |
| V3 | Kit for maps: doors, levers, lifts, trains (decided by the server), points for every mode, sound of their own, checks for walkability, spawns and cover. First used on Blackwater (the big wave) and Dead Freight (through train, signal box, crane) | open | builder, flow audit, light bake, walk through every place | V1 |
| V4 | Map 3, **Deepwater** | open | concept, props | V3 |
| V5 | Map 4, **High Stakes** | open | concept, props | V3 |
| V6 | Map 5, **Sunfall** | open | concept | V3 |
| V7 | Map 6, **Cold Storage** | open | concept | V3, K3 (cold) |
| V8 | Map 7, **Last Train** | open | concept | V3 |
| V9 | Map 8, **Final Cut** | open | concept | V3 |
| V10 | Map 9, **Paper Wings** | open | concept | V3 |
| V11 | Map 10, **Skyhook** | open | concept | V3 |
| V12 | **Battle Royale** 1/5: plane, jump, parachute | open | island, models of plane and parachute accepted | – |
| V13 | Battle Royale 2/5: loot, inventory, backpacks, calibres, rarities, tables per place | open | loot spots, medicine, grenades | – |
| V14 | Battle Royale 3/5: zone, warnings, minimap and world map | open | map screen | – |
| V15 | Battle Royale 4/5: up to 49 opponents who land, search, fight each other | open | island navigation, bots with gear | V13, K10 |
| V16 | Battle Royale 5/5: whole course from the lobby to the result | open | results for 50 players | V12 to V15 |
| V17 | **Extraction** 1/2: raid with loot, stash, what one risks to lose | open | – | V13 |
| V18 | Extraction 2/2: guards, tasks, exits, whole course | open | – | V17, K10 |
| V19 | **Prop Hunt**: hide as a thing, search, rounds | open | 1,614 models with sizes | V1 |
| V20 | **Zombies** 1/2: plan, the infected (models, movement, behaviour), waves | open | skeleton, navigation, destruction | V1 |
| V21 | Zombies 2/2: points, barricades, weapons to buy, whole course alone and together | open | – | V20 |
| V22 | Server for matches with other people: comparison with costs, a proposal (**nothing is booked without the owner's yes**) | open | server runs, eight players tested | the owner's decision |
| V23 | Accounts with Google and e-mail | open | public configuration received | settings only the owner can make |
| V24 | Progress in the cloud: profile, statistics, inventory, history; rules; two devices | open | local profile with migration and export | V23 |
| V25 | Saving that never loses anything: backup copy, import, full storage, private mode | open | versioned local profile, matches booked once | – |
| V26 | iPhone Safari upright and sideways, tablets, desktop browsers, controller | open | emulated in the tests | real devices |
| V27 | Speed and loading: measured on real devices, smaller download, steady frames | open | quality profiles, memory work of 0.9.4 | real devices |
| V28 | Online under bad conditions: delay, loss, jitter, change of host | open | prediction, reconnecting | – |
| V29 | Interiors with character, no unexplained dark, story in the rooms | open | library furniture, baked light | V3 (doors) |
| V30 | Island: facades, roofs, trees, sky, roads | open | light and ground | – |
| V31 | Walk through every map in every version, same quality everywhere; real names on foreign models painted over | open | `walk.mjs`, both arenas done | V4 to V11 |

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
| S10 | Further versions of the ten maps (three or four each) | on hold | list in the map tracker |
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
