# Project requirements audit

Status of every requirement from every directive the owner has sent, checked against the code,
the tests and the running game. First written on 2026-12-19 (version 0.8.0), rows changed since then
were updated on 2026-12-23 (version 0.9.5). A file or function existing is not enough for COMPLETED:
there must be a test, a measurement or a reproducible manual check, named in the row.

**Status**: ✅ COMPLETED · 🟡 PARTIALLY COMPLETED · ⬜ NOT IMPLEMENTED · ❌ BROKEN ·
🔍 NEEDS VERIFICATION (built, but not yet checked where it matters, usually on a real phone)

**Priority** follows the latest directive (Part 14): P1 camera, orientation, collision,
terrain and asset defects · P2 visuals · P3 loot and inventory · P4 audio · P5 the
1,500-asset target. P0 marks hard rules (licences, secrets, costs) that always apply.

## Development phases (directives of 2026-12-21, 2026-12-22, 2026-12-23 and 2026-12-24)

Statuses as the owner defined them: **Not started** · **In progress** · **Awaiting verification**
(implemented, but not yet checked where it matters) · **Verified** (tests, pictures or measurements from the
running game, nothing left open) · **Blocked** (what is missing stands in the last column). Something that
works but still has open parts counts as *in progress*.

Order of work since the owner's directive "core gameplay first" of 2026-12-24: **P0** core functions, **P1** maps, modes and
platforms, **P2** weapons, operators, progression, **P3** cosmetics and seasons. The list with numbers K, V, I and S, what runs
and what depends on what stands in [ROADMAP.md](ROADMAP.md); maps in [MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md).

| Section below | Priority | Roadmap |
|---|---|---|
| Stage B, M: stability, menu, results | P0/P1 | K16, K17, V26, V27 |
| Stage C: weapon handling | **P0** | K2, K3 |
| Stage D: animations | **P0** | K4 to K8 |
| Stage E: sound | **P0** | K11 to K13 |
| Stage F: optics | **P0** | K14, K15 |
| Stage G, phase 3: maps | **P1** | V3 to V11, more versions S10 |
| Stage H: accounts | **P1** | V23, V24 |
| Phase 1: destruction | done, launchers P2 | I1 |
| Phase 2: Battle Royale | **P1** | V12 to V16 |
| Phase 4: servers | **P1** | V22 |
| Graphics | **P1** | V29 to V31 |
| Operators, arsenal, customisation, economy | P2 | I2 to I8 |
| Seasons, finishes, charms, things that swing | P3 | S1 to S11 |

### Core gameplay first (directive of 2026-12-24, second)

| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| CG1 | Everything so far secured, nothing thrown away, a point to come back to | **Verified** | version 0.12.0 and the Christmas work (models with checked hashes, scripts, pictures, notes) are commits on `main` | – |
| CG2 | Tasks sorted by what a complete game needs, P0 to P3, dependencies, running work marked, nothing dropped | **Verified** | ROADMAP.md with the table "Where the earlier stages went" | – |
| CG3 | Weapons with characters of their own, convincing handling | **In progress** | rows C1 to C5; real hands and a heavy blow (0.15.0); six ways to load (0.16.0); plate, bandage, medicine, grenades (0.17.0); climbing, ladder, zipline, lying down, sliding, changing the weapon (0.18.0) | more classes of weapons: I2 to I4 |
| CG4 | Bots: cover, flanks, working together, believable | **In progress** | five difficulties, gear, navigation | K10 |
| CG5 | Hits, damage and rules one can rely on | **In progress** | tests of zones, sights, lag compensation | K9: every weapon against its numbers |
| CG6 | Classic multiplayer with working matches | **In progress** | five modes, authoritative server, 24 checks | hosted server (V22), K16, V28 |
| CG7 | Extraction: loot, stash, exits, whole course | **Not started** | – | V17, V18 |
| CG8 | Prop Hunt: hiding and seeking that work | **Not started** | – | V19 |
| CG9 | Search and Destroy, King of the Hill, Capture the Flag | **Not started** | – | V1, V2 |
| CG10 | Zombies: enemies, waves, survival | **Not started** | – | plan first, V20, V21 |
| CG11 | Reliable saving | **In progress** | versioned profile, export, matches booked once | V25 |
| CG12 | About thirty weapons, each different, with models, attachments, movements of their own | **In progress** | six | I2 to I5 |
| CG13 | Christmas and all other cosmetics are kept for later | **Verified** | `content/season/xmas/README.md`, rows SE, CA, MO | S1 to S11 |

### Stage A: finish what was begun
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| S1 | A free view through the sights of every weapon with every attachment (message of 2026-12-22) | **Verified** | version 0.9.2: `sights.test.ts` goes through all combinations, pictures with `tools/look/sights.mjs` | – |
| S2 | Every new requirement in the tracker, nothing dropped | **Verified** | this section, ROADMAP.md, MAP_PRODUCTION_TRACKER.md | – |

### Stage B: stability
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| B1 | The large map loads reliably; crash cause found by measuring, not guessed | **Awaiting verification** | cause: memory. 0.9.4: page 1,494 -> 951 to 1,023 MB at the worst moment, 1,090 -> about 700 MB while playing, textures 777 -> 230 MB, graphics buffers 26,000 -> 4,400; a leak at every map change closed (`tools/look/memory.mjs`, TEST_REPORT) | the owner's phone |
| B2 | Loading in parts: streaming, chunks, unloading, detail levels, budgets per platform | **Verified** | furniture streamed within budgets, pictures squeezed in workers, map built in slices, shared buffers, detail levels, old map unloaded first; budgets in TECHNICAL_ARCHITECTURE section 7; thirteen places across the island and nine matches in a row measured | – |
| B3 | Loading screen: real progress, errors in plain words, retry, time limits, no early start | **Verified** | real steps with counted progress, plan and briefing of the map, cancel at any time, hint after 12 s and failure after 90 s without a sign of life, plain reasons, "Try again", help after a crash; `tests/browser/loading.mjs` | – |
| B4 | Tests: first load, spawning, long ways, long sessions, back to the menu, loading again and again | **Verified** | `loading.mjs` (called off at nine steps, broken line, crash, lost graphics), `memory.mjs --rounds 9` and `--walk` with 13 places, `pictures.mjs`, unit tests for prepared files | real phones |
| B5 | The whole display is used, no bar at the bottom of the installed app, safe areas, turning the device | **Awaiting verification** | version 0.9.3: cause found (iOS lays the page out one status bar too short), one measured size for everything (`core/viewport.ts`), `viewport.test.ts`, `tests/browser/viewport.mjs` | a look on the owner's iPhone |

### Stage M: main menu and match results
Directive of 2026-12-23. Audit, architecture and tests: [MENU_AND_RESULTS.md](MENU_AND_RESULTS.md).

| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| R1 | Rewards are never cut off: scrolling list, height by content, hints where it goes on, every device | **Verified** | 0.9.5: `results.mjs` measures every line on 15 screens, up to 59 rewards; before, lines beyond the edge were heard and never seen | – |
| R2 | One after the other in the given order; the list follows, can be taken over, skipped and read again; no forced waiting | **Verified** | `REWARD_ORDER`, 9 s at most, "Show all", Profile → Matches; `results.mjs` parts lines, skip, hand | – |
| R3 | Categories; only big unlocks get a big entrance; counters, bar, level-up, pictures of what is new | **Verified** | `Reward.weight`; pictures of every attachment from its own model | – |
| R4 | True to the authoritative state: no invented or double rewards, sums that agree, no contradictory next level | **Verified** | ledger in `progression.ts`, booked once by match id; 120 random matches in `results.test.ts`; server's account online in `test:mp` | rewards decided by a server need accounts (stage H) |
| R5 | Victory: moment, title, mode, map, duration, team result, player and squad on show, light, sound | **Verified** | `moment.ts`, pictures of real matches in `tests/browser/out/results-game-*.jpg` | – |
| R6 | Defeat: serious, motivating, never a punishment, everything earned is shown, own light, colour and sound | **Verified** | same screen, `data-out="lost"`, `highlights()` | – |
| R7 | Statistics with a clear order and details to open; what was good (best of the match, records, most assists …) | **Verified** | pages Match, Weapons, Challenges; `highlights` in `results.test.ts` | – |
| R8 | Scoreboard for any number of players, own line marked, best player | **Verified** | pictures and test with 50 players | – |
| R9 | "Play again" and "Main menu" always in reach; honest when no match can be found | **Verified** | `results.mjs`; online it joins the next match of the same server or says why not | – |
| R10a | Save the match | **Verified** | the last ten are kept by themselves and can be read again | – |
| R10b | Report a player | **Blocked** | – | needs accounts and a hosted server |
| R11 | Desktop, phone upright and sideways, tablet, ultra-wide, safe areas; keyboard, finger, controller | **Awaiting verification** | all emulated in `results.mjs` | the owner's iPhone, a real controller |
| H1 | One large, dark, realistic logistics hall from CC0 scans, with practical lights, haze, dust, small movements, sound | **Verified** | 0.10.0: 365 things of 111 kinds, light baked in two layers, haze and dust from the same light, lamps that hum and flicker on, sound of the hall; pictures of all places on seven formats | – |
| H2 | Own menu camera near the ceiling with a very small hover; journeys through the same hall, no cuts | **Verified** | `journey.ts`; all 42 journeys and 3,528 broken-off ones keep 38 cm from everything; `menu.mjs` part ways measures them picture by picture | – |
| H3 | Start page with six entries: Play, Operators, Weapons, Shop, Profile, Settings; everything else below them | **Verified** | six signs on the load beam of the crane, nothing else; `menu.mjs` | – |
| H4 | A place of its own for each: operations, operator platform, workbench, shop, lockers, control room | **Verified** | places in MENU_AND_RESULTS.md, pictures `tests/browser/out/menu-*.jpg` | – |
| H5 | Play: groups of modes, only what can be played, map as a later step with cards | **Verified** | quick play, large scale, training; the plan of the chosen map lies on the table, its photo hangs behind; `menu.mjs` starts a match from there | competitive, special operations and Battle Royale appear when they can be played |
| H6 | Operators: platform, inspection, outfits and gear visible on the figure, preview animations | **Implemented – awaiting verification** | 27 people with portraits, names and jobs; platform, turning, coming up to the face, four stances with recorded movements, own weapon with its camo | headgear, masks, vests chosen one by one; the owner's look at it |
| H7 | Weapons: bench, rotate, zoom, attachments, compatibility, changes of the numbers, real models | **Verified** | bench, turning, tilting, coming closer to a part, attachments tried on by pointing, changes of every number, camos on all six weapons, saved at once; six new models, barrels and grips one can see (0.11.0); `menu.mjs` part guns | – |
| H8 | Shop: free, credits, premium, owned, locked clearly told apart; nothing misleading | **Verified** | owned, affordable, too expensive, earned by playing; confirmed before buying; no real money, no random boxes; charms are out until they hang on a weapon; the player's own weapon lies on the counter in the camo that is looked at (0.11.0); `menu.mjs` part shop | – |
| H9 | Profile: identity, level, statistics, history, medals, mastery, unlocks, without clutter | **Verified** | five pages; every past match opens with its full reward list; `menu.mjs` part profile | – |
| H10 | Settings with everything they can do today, in the control room | **Verified** | every old setting is there, plus credits; `menu.mjs` part settings changes and reloads them | – |
| H11 | Hover, focus, selected, disabled, loading; keyboard, touch, controller everywhere | **Awaiting verification** | `focusNav.ts` for menu and results; a match is started without a mouse by keyboard and by an emulated controller; targets at least 44 px on touch | a real controller, the owner's iPhone |
| H12 | CC0 assets through the whole pipeline, no duplicates, one art direction | **Verified** | 106 sources, all CC0, every one opened and looked at; own models where none was good enough; `blender/hall/sources.json`, credits in the game | – |
| H13 | Performance: hall stays loaded, detail levels, lighter version for weak devices; load time, memory, transitions measured | **Awaiting verification** | 10.3 MB on a computer, 6.9 MB on a phone; 26 draw calls; coarse models far away; half pictures and half the rate at rest on phones; a phone gives the hall back before a match | frame rate and load time on real devices |

### Stage C: weapon handling
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| C1 | Cold: hands tremble slowly more, depending on temperature, time, clothing, inside or outside, weather; recovers in warmth | **Verified** | `body.ts`: air per weather and room, wind, rain, roof, warm places; two thirds in 110 s, gone in half a minute; `body.test.ts`, `npm run test:handling` part `strain`, pictures of breath in the cold | clothes do not count on purpose: whom one plays is a matter of looks and must not aim better. Hard frost comes with Cold Storage (V7) |
| C2 | Stress: from fire, hits, near misses, explosions, long fights, low health; fades in safety; apart from exhaustion | **Verified** | `body.ts` with effort and stress as two states of their own pace; `body.test.ts`, `strain` in the running game (KV-7 0.09° rested, 0.17° under fire), sign, heartbeat, breath | – |
| C3 | Under real stress a reload can go wrong for about half a second: rare, visible, audible, fair, configurable, off in competitive play | **Verified** | `slipChance`, `fumble`, `reloadPhase`: only over 0.6 stress, at most once in 40 s; 0.48 to 0.50 s at 30, 60 and 120 pictures a second, a second press saves half; the same on both ends of a line with 180 ms delay (`online.test.ts`); setting, mode and server switch | a competitive list of modes does not exist yet; `ModeDef.slips = 0` is there for it |
| C4 | One model of weapon handling for mass, camera, movement, inertia, cold, stress, recoil, breath, aiming, condition | **Verified** | `engine/handling.ts`: mass, balance, turning, movement, steps, landing, breath, recoil, aiming, exhaustion, stress and cold in one place; WEAPON_HANDLING.md | – |
| C5 | Feels excellent in the running game, not only in pictures: 30, 60, 120 FPS; fast turns; aimed, hip; sprint, slide, jump, landing; all classes; recoil with sway, breath and inertia; iPhone touch and controller; what one sees, the camera and the hit agree; nothing exaggerated | **Awaiting verification** | `npm run test:handling`: every shot within 0.03° of the sights, movements within 3 % between the rates, screenshots within 0.2 pixels, computer and phone, controller | the owner's hands on a real phone and controller |

### Stage D: animations
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| A1 | Reloads: hand reaches, grips a real magazine, seats it in the real well, lets go; own for every weapon, tactical and empty differ | **Verified** | thirteen movements for six weapons: out of the well, into the pouch, a new one from the belt, home; empty ones fall and the bolt is worked; shells one by one in the fingers; nothing jumps, no hand goes through the weapon, the magazine slides in its real well, the rounds count when it is in; the same at 30, 60 and 120 pictures a second (0.16.0), `reload.test.ts`, `reload-motion.test.ts`, `reload-ways.test.ts`, `hands.test.ts`, `loading.test.ts`, pictures from the running game | recorded sounds of each weapon (K11) |
| A2 | Melee strike with the weapon that looks and feels heavy | **Verified** | drawn back beside the shoulder, the butt comes across, follows through; a pistol is whipped with one hand (0.15.0); pictures of all six weapons; jolt and sound in the moment it lands (0.17.0) | – |
| A3 | Armour plate: reach, grab a real plate, bring it to the carrier, insert | **Verified** | the pocket of the vest is opened, a real plate comes from the belt, is set to it, pushed in, the flap closed; no hand in the plate, none away from it (0.17.0): `gear-motion*.test.ts`, `npm run test:handling` part `items`, pictures of the running game | – |
| A4 | Bandage wound around the arm in step with the healing; own handling for every medicine | **Verified** | cloth that grows on the real shape of the arm while the roll goes round it, torn and pressed down; five medicines, five movements; health comes in the picture in which the hands are done, at 30, 60 and 120 pictures a second (0.17.0): tests as A3 | – |
| A5 | First and third person, transitions, interruption, in step online | **In progress** | third-person clips, two-hand grip | upper body actions for others to see (K8) |

### Stage E: sound
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| T1 | 500 to 1,000 licensed recordings with source, licence, category, use | **In progress** | 24 packs, 169 clips in the game | several hundred more, catalogue |
| T2 | Steps by surface and wetness, combinations (puddle on grating is not puddle on concrete) | **Not started** | synthesized steps | all |
| T3 | Layered gun sounds per weapon, suppressed ones of their own, variation, distance, no machine-gun effect of equal samples | **Not started** | synthesized shots | all |
| T4 | Direction, distance, occlusion by walls and material, rooms, rays with caching | **In progress** | positions, HRTF, zone reverb | occlusion, propagation |
| T5 | Echo and reverb of each map's own | **In progress** | reverb per zone | reflections, per map |
| T6 | Explosions and destruction in layers and variations | **Verified** | recorded clips per material and size, `world-sounds.test.ts`, `test:audio` | – |
| T7 | Central sound events with profiles, no playback logic scattered | **Not started** | – | all |
| T8 | No robotic sounds in normal play | **In progress** | world sounds recorded | steps, weapons, reloads, gear, ambience |
| T9 | Pooling, voice priority, streaming, phones, stress test | **In progress** | voice limits | streaming, stress test |

### Stage F: optics
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| O1 | Close range: red dot, holographic, open and enclosed reflex, pistol optics | **In progress** | red dot, holo, micro reflex with lit marks along the line of fire | more kinds |
| O2 | 2x, 3x, 4x, combat optics; 1–4x, 1–6x, 1–8x; 4–12x, 6–18x | **In progress** | 3x prism, sniper scope | all variable ones |
| O3 | Only the picture inside the optic is magnified | **Not started** | the field of view of the whole screen changes | all |
| O4 | Own eye relief and position for every optic | **Verified** | `sightLine.ts`, `sights.test.ts` | new optics |
| O5 | Changing magnification in steps and smoothly, on every device | **Not started** | – | all |
| O6 | Reticles: patterns, colour, brightness, scale | **In progress** | five colours, own drawing per optic | patterns, brightness |
| O7 | Thermal (white hot, black hot) and night vision (green, white), expensive | **Not started** | – | all |
| O8 | Flip-to-side magnifiers, hybrid sights | **Not started** | – | all |
| O9 | Attachment screen: preview, slots, compatibility, magnification, reticle, unlocks, prices, loadouts | **In progress** | gunsmith with preview, slots, locks | the rest |

### Stage G: maps
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| P1 | Ten completely different maps in about four versions each | **In progress** | two arenas and the island playable; concepts for all ten in the tracker | eight maps |
| P2 | One mechanic of its own per map with a purpose, learnable, decided by the server | **Not started** | concepts | all |
| P3 | Things to use and discover | **Not started** | concepts | all |
| P4 | Stronger storm on Blackwater: wind, rain, waves, sound, sight | **In progress** | rain, lightning, waves, fog | gusts, spray, foam, big wave |
| P5 | Sound identity per map | **Not started** | – | with stage E |

### Stage H: accounts
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| U1 | Google, e-mail and password, registration, login, logout, staying logged in, password recovery, errors | **Not started** | web configuration received | all; the owner has to switch the providers on and allow the domain |
| U2 | Profile with level, experience, credits, statistics, inventory, loadouts, settings, history in Firestore | **Not started** | local profile exists | all |
| U3 | Security rules, important changes checked by a trusted side, no secrets in the client | **Not started** | – | all; Cloud Functions would need a paid plan and therefore the owner's consent |
| U4 | The same identity in matches, sessions and on every device; the game server stays in charge of the match | **Not started** | – | all |

### Phase 1: universal destruction
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| D1 | One system for all maps, automatic on future maps, no per-map code | **Verified** | `game-core/src/destruction/`, runs on both arenas and the island without a line of map code | – |
| D2 | Material profiles: density, weight, hardness, stability, fracture strength, resistance to blast and penetration, elasticity, breaking behaviour, behaviour per weapon | **Verified** | `materials.ts`, 19 materials; `destruction.test.ts` | – |
| D3 | Light, medium and heavy materials react differently; concrete never like a fence | **Verified** | tests per tier (magazine against planks, frag against brick, rocket against concrete) | – |
| D4 | Breakage per material: shards, splinters, torn metal, loose rope ends, falling trees, cracks, dust, debris | **In progress** | `engine/wreck/`, `wreck.test.ts`, pictures of every wall kind on three maps | realistic island trees (G3) |
| D5 | Furniture tips, breaks, is thrown; buildings collapse without support; vehicles become wrecks | **In progress** | `destruction.test.ts`, pictures | thick steel columns need more than one charge |
| D6 | Changes play: sight lines, cover, entrances, blocked ways; main routes stay open | **Verified** | heaps on routes ≤ 0.45 m, bots replan; `destruction.test.ts`, flow test after shelling | – |
| D7 | Server decides, same for all, late joiners included | **Verified** | protocol 3, `NetWelcome.broken`, `test:mp` | – |
| D8 | Performance: pooling, distance rules, limited debris, per profile | **Awaiting verification** | limits per quality profile, panel work in time slices | measurements on real phones |
| D9 | Weapons for heavy walls: rocket launcher, grenade launcher, charge | **In progress** | explosions defined and tested; both launchers modelled as drafts; the hands they need exist (0.15.0) | the weapons themselves |
| D10 | Matching sounds for hits, breakage, debris, blasts | **Verified** | 169 recorded CC0 clips, `world-sounds.test.ts`, `test:audio` | – |

### Phase 2: Battle Royale on Meridian Island
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| E1 | Plane with random course, jump when the player decides, parachute with steering, landing, cutting the chute; touch, keyboard, controller | **Not started** | aircraft and parachute models accepted | all |
| E2 | Up to 49 bots that land, loot, choose weapons, search buildings, use cover, heal, use plates, follow the zone, fight each other | **Not started** | arena bots fight, heal, use plates and grenades; island navigation grid exists | the island part |
| E3 | Loot and inventory: all weapon classes, attachments, medicine, ammunition, backpacks, gear as visible 3D models; rarities, tables per place | **Not started** | loot spots on the island, medicine and grenades in the game | all else |
| E4 | Zone: random circles, phases, timer, warnings, rising damage, minimap and world map, in step for all | **Not started** | map screen, zone design in the map bible | all |
| E5 | Whole flow from lobby to result screen with statistics | **Not started** | – | all |

### Phase 3: more maps, map quality
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| F1 | Deepwater: maritime industrial plant | **Not started** | concept | all |
| F2 | High Stakes: own architecture and atmosphere | **Not started** | concept | all |
| F3 | Sunfall: own landscape and light | **Not started** | concept | all |
| F4 | Cold Storage: cold materials, light, fog, industrial interiors | **Not started** | concept | all |
| F5 | Routes, flanks, heights, spawns checked by criteria on every map | **Verified** (existing maps) | `flow.test.ts`, MAP_FLOW_AUDIT.md | new maps |
| F6 | Runs on iPhones, weak PCs and strong desktops with scalable profiles | **Awaiting verification** | six profiles | real devices |

### Phase 4: servers
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| H1 | Comparison of free tiers, VPS, game hosting, serverless for 50 players per match with costs, and a concrete proposal | **Not started** | – | all; nothing is booked without the owner |

### Graphics (directive of 2026-12-22)
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| G1 | Interiors: varied light with real sources, enough to play by, enemies recognisable in the dark | **In progress** | arenas: baked light and lamps; walk through every place: 0 % of the views too dark, opponents visible in 98.7 to 100 % | island offices between lamps, more variety per room |
| G2 | Interiors with purpose and character: cables, pipes, plant, furniture, stock, signs, floors and walls | **In progress** | arenas and 1,409 island rooms furnished from the library | hold and cabins sparse, more individual rooms |
| G3 | Outdoors: more detail and individual objects | **In progress** | plant, cables, signs, vehicles, stock on both arenas | island facades and trees |
| G4 | No faulty shadows, occlusion, geometry or materials, black areas explained | **In progress** | arenas: four full walks (1,036 views) checked by numbers and by eye, all faults found were fixed (LIGHT_AND_MATERIALS.md) | full walk on the island |
| G5 | The same quality on all maps, the new look is the minimum standard | **In progress** | same light, materials and lamps everywhere; weapons (0.11.0), people (0.12.0) and one's own hands (0.15.0) at the level of the maps | island facades, trees, sky |
| G6 | Every map walked completely after it is finished, not only screenshots | **In progress** | `tools/look/walk.mjs`, both arenas in four weathers | island, new maps |

---

### Operators, seasons, arsenal, customisation, economy (directive of 2026-12-24)
The owner's own addition to it: with some camouflages stay **as close as possible to the designs the community loves**, and still
find something of our own, so that no licence is touched. Order: the third roadmap table in [ROADMAP.md](ROADMAP.md). Three pieces
of advice in it are binding as well: no operator is stronger for costing more; rather 30 outstanding weapons first than 200
variants; what was earned in a season stays playable all year.

**Operators**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| OP1 | People, not uniforms: own look and silhouette, clothing, equipment, visual identity, biography, faction | **In progress** | 27 people with name, job and a line of their own (0.12.0) | biography, equipment of their own, more daring silhouettes |
| OP2 | Animations and idle behaviour of their own; voice and way of speaking | **Not started** | – | all |
| OP3 | Specialisations: assault, recon, engineer, medic, support, tactical, demolition, infiltration; each with a passive, a tactical ability and equipment of its own | **Not started** | three kits exist | all |
| OP4 | Balancing model: same strength for all, never pay to win; examined: own base values, passive or active or by equipment, cooldowns, limits in competitive play, choice before the match, unfair advantages | **Not started** | – | all |
| OP5 | Ways to get them: some at once, credits, challenges, milestones, seasons, events; rarity never means stronger | **Not started** | all 27 are free today | all |
| OP6 | Catalogue of 30 to 50 concepts: name, faction, specialisation, look, biography, gameplay, unlock, seasonal or permanent; stylish, serious, mysterious, unusual, humorous, eccentric; accents and materials, not all black, grey or dark blue; built only after a check of idea and technique | **Not started** | – | all |

**Seasons**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| SE1 | Calendar of events: start and end, settings, time zones, the same season for everybody in a match | **Not started** | – | all |
| SE2 | North Pole Command: Santa (athletic, normal hit zones, tactical Christmas clothing, real boots and gear, white beard with detailed geometry, hat with a pom-pom that swings, cloth that moves), an elite elf, a winter elf, a heavily equipped security specialist, more | **Not started** | – | all |
| SE3 | Festive equipment: snowball look for grenades, festive shots and explosions, confetti and tinsel, skins, lights wound round the weapon, snowflakes, emblems, charms; same behaviour, hit zones, timing and readability as the plain ones | **Not started** | – | all |
| SE4 | Easter Operations: a well-proportioned tactical Easter Bunny on the game's skeleton, operators in Easter-inspired uniforms, skins, egg charms, colourful but believable camouflage, map decorations; no oversized costumes | **Not started** | – | all |
| SE5 | Heartbreak Division: tactical angels, red, white and gold; halos in their place with a movement of their own, wings that belong to the skeleton, hearts, elegant finishes, emblems | **Not started** | – | all |
| SE6 | Halloween, New Year, summer, spring, fictional military celebrations, other international holidays: researched and planned; not every event needs a faction | **Not started** | – | all |
| SE7 | Seasonal people meet every standard of the others: proportions, rig, materials, light, animation, weapons, hit zones, online play, performance | **Not started** | – | all |
| SE8 | Maps: trees, lights, decorations, snow; eggs and spring; pumpkins and light; never in the way, never cover, no collision, no advantage; loaded and thrown away cheaply, no second copy of the map, light that fits | **Not started** | – | all |
| SE9 | The logistics hall follows the season as if its staff had decorated their place of work; journeys, navigation, speed and recognisability stay | **In progress** (on hold) | everything placed, pictures of all views, `content/season/xmas/` | light, loader, calendar |
| SE10 | Shop with the season's collection: operators, skins, charms, stickers, emblems, titles; dates one can read; expired offers handled; no aggressive fear of missing out | **Not started** | – | all |
| SE11 | What was bought or earned stays, in the inventory and in use, all year | **Not started** | – | all |

**Camouflage**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| CA1 | Research: which finishes players love in Call of Duty, Call of Duty Mobile and other shooters, and why (colours, texture, material, light, movement, rarity); own designs, close to the loved ones, never copies | **Not started** | – | all |
| CA2 | Still finishes: military, woodland, desert, arctic, urban, digital, geometric, metallic, carbon, industrial, weathered, tactical, abstract, premium art | **In progress** | ten camos with real textures on all six weapons (0.11.0) | most kinds, much more quality |
| CA3 | Animated finishes: iridescent by viewing angle, metallic, energy lines, moving patterns, reactive to light or play, seasonal, humorous | **Not started** | – | all |
| CA4 | Technique: metal, roughness, glow, reflections, colour by angle, animated parameters, variation; every quality profile, cheap, alike on every weapon; never harder to aim or to recognise an opponent | **Not started** | `engine/paint.ts` paints colour and shine on every weapon | the rest |
| CA5 | Catalogue of at least 100 concepts by rarity and way to get them; the machinery first, then the strongest ones | **Not started** | – | all |

**Arsenal**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| AR1 | A sensible plan for about 200 weapons in the long run over fifteen classes: assault, battle, submachine, light and heavy machine guns, marksman, sniper, shotguns, pistols, machine pistols, revolvers, carbines, special, launchers, melee | **Not started** | six weapons, two launchers drafted | all |
| AR2 | Every weapon with a purpose, model, materials, mounts, handling, sound, reload, recoil, numbers of its own, first and third person | **Verified** for six | 0.11.0 | recordings of their own (K11) |
| AR3 | Today's models are the least quality: grips, rails, magazines, stocks, moving parts, optics, wear | **Verified** for six | 0.11.0 | all to come |

**Customisation**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| CU1 | Optics: red dot, holographic, reflex, prism, magnified, variable, thermal, night vision, hybrid | see stage F | | |
| CU2 | Barrels, compensators, muzzle brakes, flash hiders, suppressors, more | **In progress** | two barrels, three muzzle devices | more kinds |
| CU3 | Vertical and angled grips, hand stops, more foregrips, supports for one weapon | **In progress** | two grips | the rest |
| CU4 | Magazines: standard, extended, reduced, other shapes, special ammunition where the game allows it | **In progress** | extended, quick | the rest |
| CU5 | Stocks: fixed, adjustable, other shapes and rear ends | **Not started** | – | all |
| CU6 | Lasers, torches, rails, mounts, bipods, tactical accessories | **In progress** | laser | the rest |
| CU7 | Charms, stickers, decals, emblems, markings, decorative parts | **Not started** | two charms owned, not yet on a weapon | all |
| CU8 | Every change can be seen on the weapon; the bench shows it from every side and every part up close | **Verified** for what exists | 0.10.0, 0.11.0 | new parts |

**Things that swing**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| MO1 | Charms, hanging parts, chains, loose straps, clothing, pom-pom, cloth, backpacks move by themselves: walking, sprinting, jumping, sliding, turning, handling the weapon | **Not started** | – | all |
| MO2 | Convincing, not endless; no part through weapon or body; stable at low frame rates, the same everywhere, cheap; worked out on each device, never sent | **Not started** | – | all |

**Economy**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| EC1 | A model worked out and simulated: credits per match, length, performance, win and loss, daily, weekly, long-term and seasonal rewards, prices, rarity; for casual, regular and dedicated players | **Not started** | – | all |
| EC2 | New balance: today about ten matches buy nearly the whole shop | **Not started** | – | all |
| EC3 | Worthwhile ways to spend: operators, finishes, charms, stickers, emblems, titles, seasonal things, collections | **In progress** | camos, cards, titles | the rest |
| EC4 | Premium currency only as a thought for later: no payments, no payment provider, no paid random boxes, no changed purchases, nothing needed to compete; a separate proposal (law, security, payment, consumer protection, platforms) and the owner's explicit yes come first | **Blocked** | – | the owner's decision after a proposal |

**Research, technique, tests**
| # | Requirement | Status | Evidence | Open |
|---|---|---|---|---|
| RE1 | Call of Duty, Call of Duty Mobile, Battlefield, Rainbow Six Siege, Apex Legends and others: operators, designs, arsenal, finishes, customisation, events, shops, progression, rarity, what players say; sources named, opinion kept apart from fact | **Not started** | COMPETITOR_ANALYSIS.md covers the basics | all |
| TE1 | Existing systems are extended, not doubled; iPhone, desktop, tablet; touch, keyboard, mouse, controller | runs through all | | |
| TE2 | Tests: hit zones of operators, animations, attachments, finishes, stability of what swings, switching seasons, ownership, simulated economy, online play, performance | **Not started** | hit zones and holds of all people in `people.test.ts` | the rest |

## What this audit is based on

| Source | How it was reviewed |
|---|---|
| Master Development Directive (first message, Babylon.js / Havok / Colyseus / PWA, Port Meridian) | The full text is no longer stored in this container. Audited from the requirements captured at the time in `PROJECT_BIBLE.md`, `PHASE_0_FEASIBILITY_REPORT.md`, `GDD.md` and `TECHNICAL_ARCHITECTURE.md`. Rows marked † come from those documents, not from the original wording. |
| Critical Quality & Asset Integration directive | Full text re-read (12 quality areas). |
| v1.1 directive (Part A quality, Part B asset acquisition, Part C Battle Royale / Extraction) | Full text re-read, section by section. |
| Content expansion directive (1,500 assets, Prop Hunt, BR, Extraction) | Full text re-read, section by section. |
| Mobile control system directive | Full text re-read, including its 24 acceptance criteria. |
| Creative Freedom & AAA Quality directive | Full text re-read (12 sections). |
| Level Design & Combat Flow directive | Full text re-read. |
| Realism, World Quality, Animation, Audio & Content Expansion v1.0 (this session) | From the conversation (Parts 1–15). |
| Bullet tracer lifecycle, scoreboard UI, app icon & branding (this session) | From the conversation (6 items). |
| Immersion & Physical Realism directive (this session) | From the conversation. |
| Screenshots | The 7 images sent with this session's directives were reviewed (island ADS flash, harbour cranes, tilted-looking horizon, tracers on Blackwater, scoreboard under touch controls, icon, banner). Screenshots that earlier directives referred to (iPhone views, the audio error, vehicle wheels, PUBG-style controls) were **not attached** to those messages and could not be reviewed; their descriptions in the text were used instead. |

Checkpoint: everything audited here is committed and pushed (`0bee958` on `main`).

---

## 1. Hard rules (always apply)

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| R1 | No paid assets, services, subscriptions, accounts or card requirements | ✅ | `content/ASSET_LICENSES.md`, `content/asset-manifest.json` (306 files), `content/assets/ASSET_REGISTRY.json` (1,614 models) | none | `npm test` (assets.test.ts, library.test.ts check every file against the registers) | P0 |
| R2 | Every asset has a traceable source and verified licence; CC BY credited; no NC / unclear / no-derivatives | ✅ | manifest `source`, `license`, `attribution`; Settings → Credits | Licence pages are read by hand; there is no automatic licence fetch | `npm test` + manual review of new rows | P0 |
| R3 | No ripped commercial game assets, no real logos, police badges or extremist groups | ✅ | fictional factions (`packages/game-core/src/factions.ts`, 9), procedural decals | none known | manual review | P0 |
| R4 | No secrets in the repository; never ask for a key to be published | ✅ | no keys in repo; Mixamo not used (needs an Adobe login, see A-ANIM) | none | `git grep -i "api[_-]key\|secret"` | P0 |
| R5 | No invented test results; untested work is not called done | ✅ | `TEST_REPORT.md` lists command, date and result for every claim | the island BR/Extraction design is documented as design, not as gameplay | this audit | P0 |
| R6 | Engine never switched silently | ✅ | Babylon.js 9 + Havok (ragdolls, `engine/physics.ts`) + Colyseus | Havok is cosmetic physics (ragdolls, props); movement is the deterministic game-core code | `TECHNICAL_ARCHITECTURE.md` | P0 |
| R7 | No network restrictions bypassed | ✅ | blocked hosts are reported in `ASSET_ACQUISITION_REPORT.md`, not worked around; Kenney packs come from the author's own uploads on OpenGameArt | — | — | P0 |

## 2. Master Development Directive (first message) †

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| M1 | Browser FPS in TypeScript with Babylon.js, Havok, Colyseus; installable PWA | ✅ | monorepo `packages/game-core`, `apps/game-client`, `apps/game-server`; manifest + service worker | — | `npm run test:browser` 27/27, `npm run test:brand` (Chrome installability) 11/11 | P2 |
| M2 | Fictional city Port Meridian and 8+ fictional factions | ✅ | 9 factions with lore; operations per map | — | `FACTIONS_AND_OPERATIONS_BIBLE.md` | P2 |
| M3 | Competitive modes | 🟡 | TDM, FFA, Kill Confirmed, Domination, Training (`modes.ts`) | Prop Hunt, Battle Royale, Extraction not playable (rows C4–C9) | `npm test` (bots fight in TDM/FFA) | P2 |
| M4 | Online multiplayer, server-authoritative | ✅ | Colyseus room, input validation, lag compensation, relevance culling, entering with the map loaded, reconnecting | no hosted server (phase 4) | `npm run test:mp` 19/19, `npm run test:online` 13/13 | P2 |
| M5 | Progression, rewards, play stays fun after death | ✅ | XP, levels, challenges, medals, Second Wind, death screen with killer HP and tips | balance not play-tested with people | `npm test` (progression) | P2 |
| M6 | Blender headless pipeline for own models | ✅ | `blender/generators/*.py`, bpy 5.3.1 in a venv | — | `python blender/generators/guns.py` regenerates the weapons | P2 |
| M7 | Documentation, decision log, asset licence database | ✅ | `documentation/`, `content/` | `CURRENT_STATE` / `NEXT_SESSION` are updated at the end of each run | — | P2 |
| M8 | GitHub Pages via Actions so the owner can play every version | ✅ | `.github/workflows`, last runs green | — | Actions tab | P2 |
| M9 | Maps: Blackwater, Dead Freight, more planned | 🟡 | 3 playable (Blackwater, Dead Freight, Meridian Island); Deepwater, High Stakes, Sunfall, Cold Storage listed as *planned* in `maps/index.ts` | four maps not built | map list in the menu | P2 |

## 3. Critical Quality & Asset Integration

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| Q1 | Rendering sharp, no blur, correct resolution on every device | ✅ | adaptive DPR with sharpness floor, FXAA/MSAA per profile, overlay (F3) | — | `test:browser` overlay check | P2 |
| Q2 | Model quality | 🟡 | own weapon models (0.11.0), 27 photographed people (0.12.0), CC0 vehicles and furniture | island buildings are boxy (owner screenshots IMG_6459/6460) | screenshots | P2 |
| Q3 | Materials and textures | 🟡 | photo-scanned surfaces with wear and wetness for walls, floors, containers, stairs, roads (`tools/materials/materials.json`) | island facades still flat | screenshots, walks | P2 |
| Q4 | Geometry and collision match | ✅ | collision profiles, container archetypes, geometry validation, flow audit | — | `npm test` (validate + flow), `tools/map-flow/audit.ts` | P1 |
| Q5 | Asset import pipeline | ✅ | `tools/asset-manager` (sources, download, checks, previews, manifest) | blocked hosts (R7) | `node tools/asset-manager/am.mjs` | P2 |
| Q6 | Object placement | ✅ | 36,750 library pieces on the island, 252 on the arenas, placed by recipes and checked against doorways, stairs and loot | — | `library.test.ts`, `navdata.test.ts` | P2 |
| Q7 | Animation | 🟡 | recorded standing, walking, running, kneeling for women and men; stance of a shooter, small steps, hands closed round every weapon, aim, ragdoll | no recordings for strafing, vault, climb; loading follows the weapon since 0.16.0, strikes in third person are simple; see A-ANIM | `people.test.ts`, `tools/look/figures.mjs` | P2 |
| Q8 | UI, responsive layout | ✅ | mobile menus, safe areas, 44 px targets | — | `test:touch` 42/42, `MOBILE_UI_UX_AUDIT.md` | P2 |
| Q9 | Mobile performance | 🔍 | six quality profiles, adaptive resolution | measured only under SwiftShader (2–10 FPS, no GPU); no real-phone numbers yet | needs a run on an iPhone and an Android phone | P1 |

## 4. v1.1 directive

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| V1 | Fix blur, low render level, soft textures | ✅ | render-scale floor, anisotropic filtering, texture sizes per profile | — | `QUALITY_AUDIT.md` before/after | P2 |
| V2 | Containers with missing walls, wrong placement, collision mismatch | ✅ | container archetypes with real walls and doors | — | `npm test` validate | P1 |
| V3 | Stairs, ladders, transitions work everywhere | ✅ | Blackwater, Dead Freight 0 errors; island stairs 125/125, ladders 92/92 | — | flow audit + `flow.test.ts` | P1 |
| V4 | Character animations look natural (idle, run, sprint, aim, weapon) | 🟡 | motion-captured gaits matched to the ground speed, shooter's stance, fingers on the weapon, eyes and lids | throw, heal and strike in third person (K8) | `people.test.ts` measures eyes, feet, hands and wrists of all 27 | P2 |
| V5 | Better first-person weapons | ✅ | six own models with worn edges and moving parts, every attachment and barrel visible, finer pictures for the one in the hands (0.11.0); scanned hands, gloves and sleeves of the person one plays (0.15.0) | – | `sights.test.ts`, `hands.test.ts`, pictures with `tools/look/sights.mjs` and `hold.mjs` | P2 |
| V6 | Mobile menus usable, buttons reachable, UI scales | ✅ | — | — | `test:touch` | P2 |
| V7 | Less generic look, own identity | 🟡 | owner brand, design tokens, faction colours | the 3D world still reads generic in places (island blocks) | screenshots | P2 |
| V8 | Central asset manager (search, licence, download, extract, check, preview, register, dedupe) | ✅ | `tools/asset-manager` | — | dry run | P5 |
| V9 | 3DAssets.dev integration | ✅ | part of the 1,614 models of the library | — | `ASSET_REGISTRY.md` | P5 |
| V10 | Kenney, Quaternius, KayKit, mint.gg, Poly Haven, ambientCG, OpenGameArt | ✅ | Poly Haven (models, scans, skies), Sketchfab, 3dassets.dev, Quaternius, Kenney (sprites, prompts, interface sounds), OpenGameArt (24 sound packs), mint.gg (aircraft, parachutes accepted) | KayKit's cartoon style does not fit and was left out | `ASSET_ACQUISITION_REPORT.md` | P5 |
| V11 | Asset start list (weapons, vehicles, aircraft, parachutes, loot, environment, characters, UI) | 🟡 | models for all groups are in the library | weapons, aircraft and parachutes not yet used in the game | registry | P5 |
| V12 | Large island map with POIs and world streaming | ✅ | Meridian Island 7.8 km², streamed terrain LOD, water, roads, vegetation, map screen, 1,409 furnished rooms | — | `npm run test:island` | P2 |
| V13 | Battle Royale (lobby, plane, parachute, zone, loot, vehicles, end) | ⬜ | design in `MERIDIAN_ISLAND_MAP_BIBLE.md`; loot spots and zone data on the map | no BR mode, plane, parachute, zone or pickups in the game | — | P3 |
| V14 | Extraction mode | ⬜ | extraction volumes on the map | no mode | — | P3 |

## 5. Content expansion directive

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| C1 | Exactly 1,500 unique validated 3D assets, each downloaded, inspected, licensed, registered | ✅ | 1,608 registered, 1,603 placed in the game | — | `library.test.ts`, `ASSET_REGISTRY.md` | P5 |
| C2 | Central asset registry with distribution targets | ✅ | `content/assets/ASSET_REGISTRY.json` with categories | — | `assets.test.ts`, `library.test.ts` | P5 |
| C3 | Automated download / repair pipeline, visual inspection | ✅ | asset manager, `lib_process.py`, `optimize.mjs`, `preview.mjs`, face check `faces.mjs` | — | `ASSET_PIPELINE.md` | P5 |
| C4 | Prop Hunt mode (teams, rounds, transformation, whistles, decoys, scoring, bots, online) | ⬜ | — | not started | — | P3 |
| C5 | Integration of new content into all modes | 🟡 | new maps work in TDM/FFA/KC/DOM where sized for it | — | `npm test` | P2 |
| C6 | BR aircraft and deployment | ⬜ | — | — | — | P3 |
| C7 | BR loot, pickups, medical and consumables | ⬜ | `LootSpot` data on the island | no item system | — | P3 |
| C8 | Dynamic zone | ⬜ | zone design in the map bible | — | — | P3 |
| C9 | Drivable vehicles | ⬜ | 3 CC0 vehicle models with validated wheel assemblies, placed as props | not drivable | `validate:wheels` | P3 |
| C10 | Extraction mode | ⬜ | see V14 | — | — | P3 |
| C11 | Character and animation expansion | 🟡 | see Q7 | — | — | P2 |
| C12 | Weapons and attachments | 🟡 | 6 weapons, 13 attachments in 6 slots with stat effects (`ATTACHMENTS`) | LPVO, more optics, more weapons missing | `npm test` weapons | P2 |
| C13 | Natural object placement, destruction and interaction | ✅ | slope-aware vegetation; everything on every map can be damaged (phase 1 above) | — | `destruction.test.ts` | P2 |
| C14 | Mobile / browser optimisation | 🔍 | see Q9 | — | real devices | P1 |
| C15 | Documentation and continuity | ✅ | `CURRENT_STATE`, `NEXT_SESSION`, `CHANGELOG`, `KNOWN_ISSUES` | — | — | P2 |

## 6. Mobile control system directive (0.7.0)

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| T1 | Responsive input, multi-touch (5 fingers), no browser gestures in play | ✅ | `game/input.ts` | — | `test:touch` 42/42 | P2 |
| T2 | Complete HUD: move, look, fire, ADS, jump, crouch, prone, reload, swap, melee, inspect, map, scoreboard | ✅ | — | — | `test:touch` | P2 |
| T3 | Smart Aim-on-Fire, configurable, not an aimbot | ✅ | `AimController` (never moves the view) | — | `controls.test.ts`, `test:touch` | P2 |
| T4 | HUD editor: drag, resize, opacity, 5 layouts, safe areas, test mode | ✅ | `ui/touchLayout.ts` | — | `test:touch` | P2 |
| T5 | Vehicle and parachute controls appear contextually | ⬜ | contextual USE button exists for ziplines/ladders | there are no vehicles or parachutes to drive yet (C6, C9) | — | P3 |
| T6 | Gyro aiming | ⬜ | a `gyro` setting field exists but nothing reads it and no toggle is shown | implement or remove the field | — | P4 |
| T7 | Controller and touchpad profiles, rebinding | ✅ | — | — | `test:controls` 16/16 | P2 |
| T8 | Works on iPhone Safari and Android Chrome | 🔍 | emulated phone viewport and touch in Chromium | not checked on a real iPhone (owner screenshots came from one) | owner's device | P1 |

## 7. Creative Freedom & AAA Quality directive

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| X1 | Visual identity of its own | 🟡 | owner brand, orange accent system, faction colours | world art direction not unified across maps | screenshots | P2 |
| X2 | Beautiful graphics (lighting, sky, water, post) | 🟡 | storm/dawn/clear variants, water, bloom/SSAO on high profiles | island buildings and props flat | screenshots | P2 |
| X3 | Environmental storytelling | 🟡 | named zones, decals, ship/yard dressing | island POIs need clutter and story props | screenshots | P2 |
| X4 | Gameplay innovation | 🟡 | Second Wind, scenario director, medals | — | — | P3 |
| X5 | Weapon and combat polish | 🟡 | recoil springs, hit markers, tracers, casings, flash and smoke, impacts per material, new weapon models, hands, blow, loading, cases and magazines on the ground, one's own body in motion | sounds of the shots (K11) | `test:weaponfx`, `test:tracers`, `test:handling` | P2 |
| X6 | Character presentation | 🟡 | operator screen, faction gear | — | — | P2 |
| X7 | Audio and immersion | 🟡 | see section 9 | — | — | P4 |
| X8 | Menus and presentation | ✅ | the menu hall, results (stage M) | — | `test:menu`, `test:results`, `test:browser`, `test:brand` | P2 |
| X9 | Competitive research | ✅ | `COMPETITOR_ANALYSIS.md` | — | — | P2 |

## 8. Level Design & Combat Flow directive

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| L1 | Primary / secondary / tertiary routes per map | ✅ | 13 + 14 + 17 declared routes in `maps/flow.ts` and `maps/meridianIsland.ts`, all walkable; SVG diagrams | — | `npx tsx tools/map-flow/audit.ts blackwater dead_freight meridian_island` | P1 |
| L2 | No stuck points; movement tested for real | ✅ | 0 errors and 0 warnings on all three maps; bots stuck 0×; island stairs 125/125 and ladders 92/92, walkable and linked for bots | — | flow audit, `navdata.test.ts` | P1 |
| L3 | Spawn design (no spawn sightlines, several exits) | ✅ | spawn LOS check in the audit | — | `flow.test.ts` | P1 |
| L4 | `MAP_FLOW_AUDIT.md` with diagrams and before/after numbers | ✅ | [MAP_FLOW_AUDIT.md](MAP_FLOW_AUDIT.md): the 11 points per map, before/now numbers, diagrams | open recommendations are listed there | — | P1 |
| L5 | FPP and TPP checked on desktop and mobile | ✅ (🔍 on a real phone) | camera test covers FPP + TPP on the island; touch test switches to TPP on a phone viewport, walks and fires there | measured in an emulated phone, not on the owner's device | `test:camera`, `test:touch` | P1 |
| L6 | Sunfall and High Stakes | ⬜ | listed as *planned* in the map list | not built (documented as planned, not hidden) | menu | P2 |

## 9. Realism, World Quality, Animation, Audio & Content Expansion v1.0 (this session)

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| A1 | Requirements audit with honest statuses, safe checkpoint | ✅ | this document; checkpoint `0bee958` | — | — | P1 |
| A2 | Camera never rolls or tilts on terrain or edges; horizon straight | ✅ (🔍 on phones) | `game/cameraMotion.ts`: roll only from short-lived motion, springs to 0, clamped 2.6°; terrain feeds height only | measured in software rendering; worth one look on the owner's iPhone | `npm run test:camera` 16/16 (≤ 0.53° while strafing across a 40° slope, 0.000° after stopping, TPP 0°) | P1 |
| A3 | Proper slope handling, stairs, ramps, curbs, jumping and landing | ✅ | stair steps eased, landing dip by impact speed (fixed: speed was lost between ticks) | rocks and curbs not separately scripted (same code path as stairs) | `test:camera`, `camera-motion.test.ts` | P1 |
| A4 | Professional FPS camera: sensitivity, smoothing, recoil, sway, ADS | ✅ | sensitivity per device and per sight, ADS transition styles, recoil springs, weapon sway by weight | — | `controls.test.ts`, `test:controls` | P1 |
| A5 | Realistic, varied, enterable buildings with interiors, stairs, doors, furniture from free packs | 🟡 | 1,409 furnished rooms, plaster and floors per use, door frames, window reveals, lamps | no moving doors; facades flat | screenshots | P2 |
| A6 | Better weapon models | ✅ | see V5 | — | — | P2 |
| A7 | Realistic optics: red dot, holo, ACOG, LPVO, scopes; glass and reticle aligned to the aim | 🟡 | red dot, holo, Ranger 3x with see-through glass, lit marks along the line of fire, scope with ranging marks; the view through every sight is free with every attachment | no LPVO; optics cannot be zoomed | `sights.test.ts` (all combinations), pictures with `tools/look/sights.mjs` | P2 |
| A8 | Attachments with real effects | ✅ | `applyAttachments` changes recoil, ADS time, range, suppression | — | `npm test` weapons | P2 |
| A9 | Better weapon animations | 🟡 | loading of its own for each weapon, equip, inspect, melee, sprint, slide poses, taking up, changing and looking at a weapon with real hands and arms (viewmodel) | charms and straps that swing (S9) | `test:handling` | P2 |
| A10 | Loot across the island, pickup (E, touch button, controller), recognisable models | ⬜ | loot spot data only | needs an item system first | — | P3 |
| A11 | Inventory (slots, icons, backpack) | ⬜ | — | — | — | P3 |
| A12 | Muzzle flash per class; smoke, tracers, impacts, casings; scaled by device | ✅ | `engine/muzzleFx.ts`, `impacts.ts`, `bulletMarks.ts`, `sparks.ts`, tracer lifecycle, casings capped by profile | — | `test:weaponfx` 7/7, `test:tracers` 7/7, pictures per material | P2 |
| A13 | Audio from CC0 libraries with per-file licence check | 🟡 | hits, breakage, blasts, fire: 24 CC0 packs in one bank; interface sounds | weapons, footsteps, ambience, music still synthesized | `world-sounds.test.ts`, `test:audio` | P4 |
| A14 | Surface footsteps by movement type | 🟡 | 6 surfaces (metal, grate, wood, concrete, gravel, water), walk/sprint volume, crouch silent, now on the camera's footfalls; knees, elbows, cloth and straps of one's own body (0.18.0) | no separate sounds per movement type (walk vs sprint vs land per surface) | listening | P4 |
| A15 | Environmental soundscape, spatial audio with occlusion and reverb | ✅ | ambience beds, HRTF panning, occlusion test, zone reverb | — | `npm run test:audio` | P4 |
| A16 | Per-weapon audio | ✅ | `audio.shot` per weapon id, suppressed variant | — | `test:audio` | P4 |
| A17 | Audio settings: master, music, effects, environment, voice, footsteps | 🟡 | master, effects, music, voice | environment and footsteps sliders missing | menu | P4 |
| A18 | Audio works on iOS Safari | 🔍 | unlock on first touch, rate-matched buffers (fixed 48 kHz bug) | not tested on a real iPhone | owner's device | P4 |
| A19 | Character animations and blending; FPP/TPP consistency | 🟡 | see Q7 | prone/vault/slide clips missing in TPP | — | P2 |
| A20 | 1,500 validated assets with exact inventory | ✅ | see C1 | — | — | P5 |
| A21 | BR and Extraction loot tiers | ⬜ | — | — | — | P3 |
| A22 | Map routes, environmental storytelling, unified art direction | 🟡 | see L1, X1, X3 | — | — | P2 |
| A23 | Performance tiers for iPhone Safari and Android Chrome | 🟡 / 🔍 | six profiles incl. two mobile ones | real-device numbers missing | real devices | P1 |
| A24 | Test in the actual game with screenshots, report failures honestly | ✅ | `TEST_REPORT.md`, `documentation/quality/` | — | — | P1 |

## 10. Tracer lifecycle, scoreboard UI, app icon & branding (this session)

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| B1 | Tracers disappear; root cause found; lifecycle with fade, per-class look, cleanup; test fires many shots and the count returns to 0 | ✅ | cause: the head was clamped at the impact point, so the tail never reached it; `engine/tracerLife.ts` | — | `tracers.test.ts`, `npm run test:tracers` 7/7 | P1 |
| B2 | Scoreboard hides and disables mobile controls via a central UI state system | ✅ | `ui/uiState.ts` (NORMAL_GAMEPLAY, SCOREBOARD_OPEN, PAUSE_MENU_OPEN, SETTINGS_OPEN, DEATH_SCREEN, MATCH_END_SCREEN, MAP_OPEN, MENU); readable on phones, local player highlighted | INVENTORY_OPEN is defined but there is no inventory yet | `ui-state.test.ts`, `test:touch` 42/42 | P1 |
| B3 | App icon in every size (PWA, iOS, Android, favicon, desktop, master), manifest and meta | ✅ | `tools/branding/build_brand.py`, `branding/brand-manifest.json` | — | `npm run test:brand` 11/11 | P2 |
| B4 | Banner variants, never distorted; used in menu, loading, lobby, matchmaking, mode select, splash | 🟡 | boot splash, menu bar, loading/deploy card | no dedicated lobby / matchmaking screen exists to put it on (online play joins directly) | `test:brand` aspect checks | P2 |
| B5 | Consistent design system | ✅ | `DESIGN_SYSTEM.md`, CSS tokens | — | — | P2 |
| B6 | Before/after screenshots | ✅ | owner screenshots = before; `test:brand`, `test:touch` outputs = after | — | — | P2 |

## 11. Immersion & Physical Realism directive (this session)

| # | Requirement | Status | Evidence | Problems / next step | Verify with | Prio |
|---|---|---|---|---|---|---|
| I1 | Camera dynamics from real velocity and movement state: bob synced to footsteps, inertia, landing by impact, always back upright | ✅ | `game/cameraMotion.ts`; footstep sounds on the same footfalls | — | `camera-motion.test.ts` 10/10, `test:camera` 16/16 | P1 |
| I2 | Weapon handling: sway and inertia by weight, recoil and recovery, per-class handling | ✅ | mass, length and balance of every weapon with its attachments (`engine/handling.ts`); recoil per weapon (`recoil.ts`) | — | `test:handling`, `handling.test.ts` | P2 |
| I3 | Movement transitions: idle … climb, vault, slide, vehicles | 🟡 | simulation has stand/crouch/prone/slide/mantle/ladder/zipline/swim, all of them seen by oneself since 0.18.0 | TPP clips for prone, vault, climb, slide missing; no vehicles | — | P2 |
| I4 | Destruction framework (glass, wood, metal, ceramic, plastic, concrete) with debris, pooling, lifetime, distance LOD | ✅ | phase 1 above, [DESTRUCTION.md](DESTRUCTION.md) | — | `destruction.test.ts`, `wreck.test.ts` | P2 |
| I5 | Material bullet impacts and decals that do not pile up | ✅ | marks, dust, splinters and sparks per material; oldest marks reused, marks leave with the wall | — | `npm test`, pictures of every wall kind | P2 |
| I6 | External assets preferred (BlenderKit, Mixamo after licence check) | 🟡 | CC0/CC BY sources used | Mixamo needs an Adobe account login; not used (no accounts may be created) | — | P5 |
| I7 | Comfort settings and presets Realistic / Balanced / Reduced Motion | ✅ | Settings → Accessibility, migration of old settings | — | scripted settings check (TEST_REPORT 0.8.0) | P1 |
| I8 | Tests for camera, weapons, destruction and mobile performance | 🟡 | camera, weapons, destruction ✅ | performance on real devices missing | — | P1 |

---

## Open items in priority order

See the four tables in [ROADMAP.md](ROADMAP.md). Of the older rows in this file: Q9, T8, A18, A23, D8 need the owner's devices (V26,
V27); V5, A6, A9 → K4 to K7; A7 → K14; I2 → K2; A19 → K8; A5 → V3; V14, C10 → V17, V18; C4 → V19; C9, T5 → I9;
A13, A14, A17 → K11 to K13; T6 → I10.
