# NIGHT WATCH: the horde

Part of the [zombies bible](ZOMBIES_MODE_BIBLE.md), replaces its section J. Owner's directive of 28 December 2026, section 3.
**Status of everything here:** 📝 conceived, except the measurement in H.1, which was run (`tools/bench/horde.ts`). Words: **exists** (in the game today) · **extend** · **new** · **to be proved**.

**Contents** · A The old limits, checked · B Four tiers · C The director · D Finding the way · E Appearing · F Server and picture · G Budgets · H Measured, and the plan of measuring · I Devices · J Risks · K Prototypes in order · L Finished when

## A. The old limits, checked
The bible said: 24 infected at once on a phone, 32 on a PC. That number came from the game's people (skeleton, 44 bones, each with its own mixer). Three things were wrong with it:
1. **The number in the match may not depend on the device.** A phone and a PC play the same night. What differs is only how they are *drawn*.
2. It mixes three costs: thinking and walking (server), drawing (device), sending (net). Each has its own limit.
3. Measured (H.1), walking is not the limit: 200 moved in full cost 0.6 ms of a step of 16.7 ms on the machine used.

**New aim:** 100 infected at once as the first milestone, 200 as the target on arenas, more only as a sight in the distance. All of it is a goal, not a promise, until the plan in H.2 is through. If the drawing on the weak phone does not reach it, *fewer are drawn in full there*, not fewer simulated.

## B. Four tiers of simulation (server)

| Tier | Who | Thinks | Moves | Hit | About |
|---|---|---|---|---|---|
| **1 Full** | up to 32 nearest to any player, all special ones, every boss | 20 × a second: senses, attack, vaulting, boards | the players' movement (collision, steps, gravity), 60 Hz | head, body, limbs, limbs come off | **extend** `stepMovement`, exists |
| **2 Reduced** | the next, up to 68, within 45 m or in anybody's sight | 5 × a second: field of ways, neighbours, one attack | along the walking nodes, height from the node, 10 Hz, the picture fills in | head and body, exact at the moment of the shot | **new** |
| **3 Crowd** | up to 300, further than 45 m, seldom in sight | as a group of 8 to 20: goal, pace, spread | the group moves, places in it are worked out from the seed, 2 Hz | one capsule; whoever is hit becomes tier 2 at once | **new** |
| **4 Abstract** | whoever is "on the way" | a number for each region of the map and a flow between them, 1 Hz | not at all | – | **new** |

**Changing tier**
- Up: at once, when one is hit, called, seen within 45 m, or within 20 m. Down: after 3 s with none of it. Never down in sight of a player.
- Health, wounds, limbs, kind and *number* (id) stay with the body through all tiers. Nobody is healed by distance.
- Tier 1 is full: the furthest one without an attack becomes 2. A boss counts as 6.
- 4 → 3 only at an entrance (E); 3 → 4 only where nobody sees or hears them.
- Test: 10,000 changes at random: no health lost, nobody doubled, nobody lost.

## C. The director
One object on the server, 4 × a second, deterministic (seed + what the players do). It gives *orders to groups*, never to single infected, and knows only what the Tide could know: noise, light, blood, lost posts.

| Decides | From | Limits |
|---|---|---|
| **When**: strength of the flow | clock of tension ([rounds](NIGHT_WATCH_ROUND_DRAMATURGY.md) C), number left | never more than the round's number; at least 1.5 s between two groups |
| **From where**: entrances | distance 18 to 45 m on foot, not in sight, last used, theme of the round | the same entrance at most twice in a row; first 3 rounds one side, later up to 4 |
| **Flank** | players at one place (radius 8 m) for longer than 40 s | one group of 3 to 6 on the *second* best way (cost of the nodes on the first way ×3) |
| **Boards and doors** | dockers and Breakers, boards nailed in the last 20 s | at most 3 at one window |
| **Noise** | loudness of the weapon (exists: hearing of the bots), explosions, bell, radio | draws for 6 s, falls with way *on foot*, not through walls |
| **Light** | torches, flares, lamps: who stands in the light is seen from 1.6 × as far (exists for bots) | runners avoid light, Lamplighters seek it |
| **Escalation, quiet** | rounds 5, 7, 10, 12 as in the table there | quiet of 6 s at least once a round from 4 on |
| **Boss** | phase of the boss | flow at 40 %, only walkers, from *behind* the players so that they do not stand between boss and shot; a boss may call at most 8 |

**Fairness, hard rules:** nobody appears in sight or closer than 18 m on foot · no attack without a sound at least 0.4 s before · the director never knows ammunition or health of a single player · nobody attacks out of the back without being heard for at least 1.5 s.

## D. Finding the way
| Part | Status | How |
|---|---|---|
| walking nodes with levels, stairs, ladders, jumps, doors, rubble | **exists** (`nav.ts`, updated by destruction) | links that infected cannot use (rope, swimming) are left out |
| one **field of ways** to all players | **new**, prototype measured | flood from the players over all nodes; everybody reads only "next node". 28,000 nodes: 10 ms at once, so **spread over 5 to 8 steps** (at most 2 ms each), new every 0.5 s; the old one is valid until the new one is complete |
| second field (flank), third (goal of a call or a post) | new | the same, at most one of them calculated at a time |
| last 6 m | extend | straight at the player if `clearLine` says so |
| keeping apart | new, measured | grid of 1 m, only the 8 neighbouring cells |
| narrow places | new | at most *width / 0.6 m* side by side; the ones behind look for the second way after 4 s. No pushing through walls: tier 1 has collision |
| getting stuck | exists for bots since 0.21.0 (a metre in 2.5 s) | the same guard; third time at one place: a report for the map maker, and the body goes back to the last entrance *when nobody looks* |

## E. Appearing
Pools with fixed size, filled while loading: 32 full, 68 reduced, bodies on the floor 24. Nothing is created or compiled during the match (rule of the project). At most 2 new ones in tier 1 per step. **An entrance is a scene**: hatch, drain, wagon door, water's edge, each with 1 to 3 movements of getting out (1.2 to 2.5 s, hittable from the first moment) and a sound that can be placed. Each map: 14 to 22 entrances, at least 5 for each area that can be held; the check of the map proves that every one is reachable and none lies in sight of the start. Bodies sink away after 20 s or when the pool is full, the oldest unseen one first.

## F. Server and picture, strictly apart
**Server decides:** where, which kind, tier, target, attack, hit, damage, death, marks. **Device decides:** clothes, faces, gait, which detail, blood, limp, foot on the step, what a crowd in the distance looks like. *Nothing the device draws changes what is hit*: the server checks each shot against its own bodies, set back in time by the player's delay as in the other modes (exists, up to 0.4 s; needs the positions of the last 0.4 s for tier 1 and 2: 100 × 24 positions, small).

**What is sent** (20 × a second, by relevance as today):
| Tier | Each | Rate | 32 / 68 / 100 of it |
|---|---|---|---|
| 1 | 11 bytes: id 2, place 6 (1.6 cm), direction 1, state and pace 2 | 20 | 7.0 kB/s |
| 2 | 8 bytes | 10 | 5.4 kB/s |
| 3 | group: 12 bytes for 8 to 20 | 2 | 0.2 kB/s |
Together about **13 kB/s for each player** at 100 near, calculated, not measured. Only changed ones are sent; whoever is behind three walls and further than 30 m comes at a quarter of the rate. Alone the "server" runs in the page like today.

## G. Budgets, separate

| For 100 at once (32 / 68), 4 players | weak phone (30) | strong phone (60) | office PC (60) | PC (60+) | Server |
|---|---|---|---|---|---|
| simulation of the horde, each step | 2.0 ms (alone) | 1.0 | 1.0 | 0.6 | 1.5 ms |
| field of ways, each step | 2.0 | 1.0 | 1.0 | 1.0 | 2.0 |
| movement of bodies (bones, mixing) | 4.0 | 2.0 | 2.0 | 1.5 | – |
| drawing them, processor | 3.0 | 2.0 | 2.0 | 1.5 | – |
| drawing them, graphics | 8.0 | 4.0 | 5.0 | 3.0 | – |
| draw calls for the horde | 24 | 40 | 30 | 80 | – |
| triangles | 120 k | 300 k | 200 k | 900 k | – |
| with own skeleton | 8 | 16 | 12 | 32 | – |
| graphics memory | 40 MB | 80 MB | 60 MB | 160 MB | – |
| memory of the match | – | – | – | – | 30 MB |
| voices at once | 8 | 14 | 14 | 20 | – |
| physics | none for the horde: capsules against the map; falling bodies 2 / 4 / 3 / 8 | | | | – |
These are **limits one builds against**, not results. For comparison: the arenas today need what is written in [TECHNICAL_ARCHITECTURE](TECHNICAL_ARCHITECTURE.md) section 7; the horde comes on top, therefore the maps for it have to get along with fewer of the other people (none).

**How they are drawn**
| Detail | From | Way | Status |
|---|---|---|---|
| near | the 8 to 32 nearest | skeleton as today, but 24 bones, 6,000 to 9,000 triangles, gait by code (limp, reaching) | extend |
| middle | to 35 m | movements baked into a picture (`BakedVertexAnimationManager` of the engine), all of one kind in one call, 1,500 triangles, own colour and size each | new, to be proved on iPhone (float pictures in the vertex stage) |
| far | beyond | the same with 300 triangles, 10 pictures a second | new |
| sight | hundreds on the pier or in the ice, unreachable | cards, 2 calls | new |
Between them a change with a dither of 0.2 s. Shadows: near ones real from `pc-high` on, otherwise a dark spot. Eyes: one point in the material, no light.

## H. Measured, and the plan of measuring
### H.1 Done: a prototype of the dear parts (28 December 2026, `npx tsx tools/bench/horde.ts blackwater`)
Real walking nodes of the map, the game's real movement, targets planned anew twice a second at once. One core of a cloud machine (Xeon 2.1 GHz) **that was running other tests at the same time**, Node 22, 20 s each. It was checked that they really walk (2.2 m/s) and arrive.

| | Mean per step | Middle | Worst hundredth |
|---|---|---|---|
| field of ways over 28,484 nodes, once | 9.0 ms | – | 20.6 ms (worst twentieth) |
| 24 in full | 0.42 ms | 0.06 | 9.5 |
| 32 in full | 0.45 | 0.07 | 10.1 |
| **100 in full** | **0.64** | 0.27 | 10.2 |
| 200 in full | 1.01 | 0.57 | 11.3 |
| 24 full + 76 reduced | 0.44 | 0.07 | 10.9 |
| 32 full + 368 reduced | 0.47 | 0.12 | 10.1 |

**What it says:** the number of walkers hardly matters; the field does, and it has to be spread out. **What it does not say:** attacks, senses, hits, limbs, sending, and *anything about drawing or a phone* are missing. It is a lower bound. A cheap shared server is slower by an unknown factor.

### H.2 Still to do, in this order (stop as soon as one fails and change the plan)
| # | Question | How | Passed when |
|---|---|---|---|
| 1 | baked movements on a real iPhone | page with 100 figures of 1,500 triangles | 30 pictures/s for 5 min on the weak one, 60 on the strong one 📱 |
| 2 | 100 and 200 with attacks, senses, director | headless, 10 min, Blackwater, Dead Freight | server step at most 4 ms on average, worst hundredth at most 8 |
| 3 | field spread out | as 2 | no step with more than 2 ms for it |
| 4 | net | 4 players, 100 near, 5 min | at most 20 kB/s each; holds with 150 ms and 3 % loss |
| 5 | all of it in the real map | browser test with a fixed way, profiles of I | budgets of G; no stutter above 50 ms after loading |
| 6 | long night | 60 min, round 30 | memory at the end at most 5 % above minute 10 |
| 7 | heat | weak iPhone, 20 min 📱 | not under 28 pictures/s |
Numbers go to TECHNICAL_ARCHITECTURE section 7, with machine and date. Software drawing in the cloud says nothing about a phone's graphics.

## I. Devices
| | weak iPhone (A13) | strong iPhone (A17 and later) | office PC (built-in graphics) | PC in the middle | gaming PC |
|---|---|---|---|---|---|
| Profile | mobile-balanced | mobile-high | pc-performance | pc-high | pc-ultra |
| own skeleton / baked / far | 8 / 40 / rest | 16 / 60 / rest | 12 / 60 / rest | 24 / 76 / rest | 32 / 100 / rest |
| lights at once (exists) | 3 | 4 | 3 | 6 | 8 |
| bodies on the floor | 8 | 14 | 12 | 20 | 24 |
| if it gets tight | further ones at 15 poses/s → fewer skeletons → fewer bodies → resolution. **Never**: fewer infected, shorter sight, no sound | | | | |

## J. Risks
| Risk | How likely | What then |
|---|---|---|
| Safari does not like float pictures in the vertex stage | middle | half floats, or 24 bones in uniform blocks with 8 per call |
| crowd looks like clones | high at first | 6 bodies × 5 clothes × 8 colours × size ± 6 % × start of the gait; checked in pictures |
| pile at doors | certain | D, narrow places; doors of the maps at least 1.4 m |
| change of tier is seen | middle | only outside the middle of the picture or beyond 20 m |
| hits on baked figures not where one sees them | middle | same pose function on server and device, tested like today's bodies against pictures |
| owner alone on a weak phone: page is server too | certain | budget G; field in 8 steps instead of 5; if needed a worker |
| free server too slow for 4 players | open | H.2 No. 2 on it *before* a decision on servers (V22), no cost without consent |

## K. Prototypes in order
1 field spread out, tiers 1 and 2, headless (server cost) → 2 one infected with baked movement, 100 of it, on the phone → 3 hits against baked figures → 4 director with the first 5 rounds, grey bodies, on Blackwater: *is it tense?* → only then models, kinds, sounds. 1 and 2 decide about the numbers in this document and come first in V20.

**Testing strategy:** headless for everything the server decides (deterministic, a seed gives the same night) · 1,000 simulated matches for number and tension · pictures for detail levels · browser with fixed way for budgets · real devices for 📱.

## L. Finished when
- [ ] 100 at once in a match with 4 players, server within G
- [ ] the same number of infected on every device, proved by comparing two devices in one match
- [ ] weak iPhone 30, strong iPhone 60 pictures a second for 20 minutes 📱
- [ ] nobody appears in sight, in 1,000 simulated matches
- [ ] every fairness rule of C has a test
