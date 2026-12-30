# The torch

For the **whole game**, not only for NIGHT WATCH. Owner's directive of 28 December 2026, section 7. Roadmap package **V32**, before V20 (Zombies). **Built with 0.26.0 (Deepwater): the weapon light** ▶, see "As built". Hand lamp, battery, faults and the slap are **conceived** 📝.
What exists and is used: nights that are really dark (0.21.0), lamps with cones, one light each for muzzle and blasts, real hands with a pack system, sockets on every weapon, bots that see less in the dark, night vision and thermal picture, quality profiles with a limit for lights.

**Contents** · A Idea · B Three kinds · C Hand and inertia · D Control · E Battery · F Faults and the slap · G Light as a means of play · H Look · I Technology · J Others and the net · K Sound · L HUD · M Interfaces · N Package V32 · O Finished when

## As built (0.26.0)
Rules `packages/game-core/src/lamp.ts`, light `apps/game-client/src/engine/world/torches.ts`, model `assets/weapons/lamp.glb`.

| What | How it is |
|---|---|
| Where | every weapon, on every dark map, without taking the laser's place. By day nobody has one |
| Switch | `L`, down on the pad held, a button on touch that is there on dark maps only |
| Light | bright middle of 16°, weak rim to 41°, 45 m; along the barrel. Worked out in the shader of everything in the world, always for the same number of lamps: switching on builds nothing |
| Others' | the nearest get real light that ends at the wall it meets, whoever is looked at by a lamp sees its glare; how many is a matter of the quality profile |
| Seen | whoever shines, and whoever the beam meets, is seen as if under a lamp. From less than 15 m, full in the face, it dazzles |
| Bots | by character: the bold often, the sly hardly |
| Net | one bit with the person |
| Different from the plan | the middle is 16° instead of 14°, the range 45 m instead of 60 m; it takes no place on the rail; no shadow of its own yet; no scattering in rain; costs were measured on this computer only, not on a phone |

## As built: the lamp in the hand, batteries, faults (0.39.0)
Rules `packages/game-core/src/lamp.ts` (`HAND_LAMP`, `TORCH`), the lamp in the picture `engine/handLamp.ts`, what the hands do `engine/gearMoves.ts` (knock, rap, cell), model `assets/weapons/torch.glb` (found, CC BY), tests `tests/unit/torch.test.ts`, `tests/browser/torch.mjs`.

| What | How it is |
|---|---|
| Two lamps, never both | the one on the weapon shines while the weapon is in the hands, the one for the hand while the weapon is put away (owner, 2026-12-30: never a weapon and a lamp side by side). The key short: on or off. Held for 0.4 s: weapon away and lamp out, and back |
| Light of the hand lamp | bright middle 24°, rim to 60°, 34 m, warmer; begins at its glass, goes along its own axis |
| Hand | a spring of 6 Hz: late at a quick turn by up to 9°, once past it, settled within half a second; bobs with the steps, swings with the arm on the run |
| Free hands | `PlayerState.empty`: x 1.14 pace; fire, aim, reload, a blow and another weapon end it, the weapon comes up first (its own equip time). To climb, throw or patch up, the lamp hangs at the belt, still on, and lights the floor. Rules `match.ts` `hold()`, own hands `engine/freeHands.ts`, others `characters.ts` `swingArms()` |
| Battery | **Night Watch only.** 6 min in the hand, 4 min on the weapon; weaker below a quarter; an empty one still glows. Off, it recovers to a fifth; beside the running generator it is full in 20 s; the supplies in the shed fill up the spare ones (2 at most, 1 at the start) |
| Fresh one | hold the key when it is low: 2.2 s (hand), 1.4 s (weapon). Firing or a blow breaks it off at once, the battery is not lost |
| Fault | Night Watch only, by a blow of 25 points or more, one in three, never twice in three minutes, never by the blow that nearly kills. It is said on the screen what helps |
| Slap | the key: the flat of the other hand meets the housing twice, on the frame of light and sound. 70 % the first time, always the second |
| Sign | lamp with four strokes and the number of spare ones, in Night Watch only |
| Net | which lamp: with the person (protocol 12). Battery and fault are decided where the match is |
| **Left out, on purpose** | throwing batteries to others, two strengths, water, cold, heat, broken glass, a blow with the lamp, crossed hands, a lamp that falls when one dies. Battle Royale and Salvage have no dark setting yet, so they have no battery yet; it comes with a night for the island |

## A. Idea
A night in FRONTLINE is dark. The torch is the **decision to see and to be seen**. It never makes the night bright: it cuts a piece out of it, and what is beside the piece becomes darker.

## B. Three kinds
| | Hand lamp | Weapon light | Built in |
|---|---|---|---|
| What | *Halden 3*, metal rod lamp, 28 cm, fictional | small light on the rail, 4 to 5 cm | helmet lamp of diving and rescue teams, light of the P9 |
| Light: cone / bright to / seen from | 24° + weak rim to 60° / 45 m / 120 m | 14° + rim 40° / 60 m / 120 m | 40° / 18 m / 80 m |
| Aiming at the same time | pistol: yes, crossed hands. Long weapon: only from the hip, spread +35 % | yes | yes |
| Turns with | hand (own inertia, looks to where one *walks*) | barrel | head |
| Hit with it | yes, a blow of its own | – | – |
| Price | everybody has it on night maps | place on the rail (the place of the laser) | belongs to the operator's gear, only look, not better |
| Weak point | takes a hand | shows the barrel's direction to everybody | small range |

Normal modes at night: everybody has a hand lamp **and** may carry a weapon light. Nobody who has none is without sight: lamps of the map are placed such that every way can be walked without a torch.

## C. Hand and inertia
The beam follows the view like something with weight: a spring with 6 Hz (hand) or the weapon's own sway (`handling.ts`); at a fast turn it lags up to 7° and swings over once. Walking gives it 0.6° of bob, sprinting swings it in the arm's rhythm up to 25°, so that one sees in flashes. Breath of the exhausted 0.3°. **Aimed**, a weapon light points exactly where the bullet goes (rule: barrel, picture and hit agree). The lamp's grip is a 21st grip of the hands; the other arm keeps the pistol. Drawing 0.35 s, putting away 0.3 s.

### C.1 In every movement
The light always sits at the glass of the lamp and shines along the lamp's own axis; nothing is glued to the view. "Weapon" is the light on the rail.

| Movement | Hand lamp | Weapon |
|---|---|---|
| walk, crouch | bob 0.6°, crouched 0.3° | follows the weapon |
| jump, landing | lags on the way up, dips 4° on landing and comes back within 0.3 s | the weapon's landing |
| sprint | swings with the arm, up to 25°, lights the floor in front | weapon is carried across: spot runs over floor and wall beside one |
| slide, prone | rests on the floor, beam flat: long shadows, short sight | on its elbow support, very steady |
| climb over, ladder, rope | hangs at the belt, shines at the feet, sways | hangs with the weapon |
| change weapon | long weapon comes up: lamp goes to the belt, still on, 0.3 s | goes out of the picture with the old one; the new one keeps the chosen state on/off |
| reload, plate, bandage | pistol: lamp clamped under the arm, beam to the side and low. Medicine: laid on the floor, really lies there and shines | tilts with the weapon: one lights the ceiling while reloading, and everybody sees that |
| door, lever, pick up | lamp hand stays, the other one works | – |
| hit | jerks by up to 6° away from the hit, back in 0.25 s; hard hits can cause a fault (F) | with the weapon |
| down (Night Watch) | lies beside one, still on: it shows the others where | same |
| death | falls, rolls, goes on shining for 20 s, then out | falls with the weapon |
| back in the match | off; normal modes on again if it was on | same |

## D. Control
| | Short | Long | Collides with |
|---|---|---|---|
| Keyboard | **L** on / off | L 0.4 s: hand ↔ weapon | free today (`controls.ts`: no action has it) |
| Controller | **D-pad up held** (0.4 s) | held twice as long: change | every button has an action today; a short tap on D-pad up stays the armour plate. Holding is an existing kind of binding |
| Touch | own button above the map, 44 px, only on dark maps, movable in the editor | long: change | shown only where a torch makes sense; not beside fire |
Setting "torch: tap / hold". When climbing, on ropes and with both hands full the hand lamp hangs at the belt and *goes on shining* at the floor.

## E. Battery
**Only in NIGHT WATCH, Battle Royale and Extraction.** Team Deathmatch, Domination and all other normal modes: no battery, never.
| | |
|---|---|
| Lasts | 6 min hand lamp, 4 min weapon light, of light switched on |
| Fades | full to 25 %; then more yellow and to 60 % brightness; under 10 % flickers |
| Empty | **never blind:** a rest glow of 6 m remains, without end |
| Change | 2.2 s: cap off, old one falls, new one in, cap on. Can be broken off, weapon light changes in 1.4 s. **One is never defenceless:** fire or blow breaks it off within 0.15 s, the battery is not lost |
| Batteries | two in the pocket at most, one at the start; found, bought, in the island's loot; a player may throw one to another |
| Recovers | switched off +1 % in 5 s, up to 20 % |
| Two strengths | **low** (25 m, 40 % use) and **full**. Low is what one starts with; the change is a turn at the head of the lamp (second short press within 0.3 s). In normal modes only full |
| Saves by itself | after 90 s without a movement of the player it goes to low; never off by itself |
| Recharges | at a workbench, a generator that runs, a vehicle: 20 s for full, lamp stays there meanwhile or one waits. No shaking, no cranking: it would only be work |

**Items or one simple number?** Batteries as things were compared with one "energy" number that fills up anywhere. The number is easier, but then light is never *given* to anybody, lies nowhere, and cannot run out for a team. So: things, but only **one kind**, fitting every lamp, always whole, never "57 % full in the bag".

| Mode | Battery | Where from | In the bag |
|---|---|---|---|
| all normal modes | none. Never empty, never faulty | – | – |
| **Night Watch** | yes | one at the start; station or workshop 250 marks; one place in every third round; from comrades | two, own small place |
| **Battle Royale** | yes, night and dark rooms only | houses, vehicles, crates; common | stack of four in one slot |
| **Extraction** | yes | bought before (cheap), found, taken from guards; a rechargeable one is loot of value | stack of four in one slot; what is in the lamp is lost with it |

## F. Faults, each with a cause
**No fault without a cause one can see, and never by pure chance at the worst moment.**

| Cause | Sign before | What happens | Where |
|---|---|---|---|
| hard fall or blow | a rattle | contact loose: flickers, goes out after 2 to 4 s | everywhere outside normal modes |
| water (under it for longer than 5 s) | drops in the glass | weak and blurred, dries in 20 s | everywhere |
| cold below −20 °C | lens freezes at the rim | battery empties twice as fast; warm hand or heating helps | Cold Storage |
| Lamplighter or boss near | hum on the radio, 2 s | dims in *its* rhythm: it tells how far away it is | NIGHT WATCH |
| battery under 10 % | yellow | flickers | with battery |
| heat: full strength for longer than 3 min | ticking of the metal, warm shimmer | goes to low for 20 s, never out | modes with battery |
| real damage: a bullet, a Breaker's blow or a fall over 6 m hits the lamp | crack in the glass, spot with a dark line | half as bright with a broken ring until it is mended: 6 s at a workbench, or a new one from a dead comrade, crate or guard. **The slap does not help here**, and the hand knows it: it strikes once and lets it be | modes with battery |
At most one fault in 3 minutes, never while one is reviving or down, never within 5 s after another.

**The slap on the housing** (hand lamp 0.9 s, weapon light 0.6 s): the lamp goes out → short look at it, hand turns it → **flat of the hand strikes it twice** → at the first blow it flashes, at the second it comes on, swings and settles; the hand shakes once. Same button as on/off. It nearly always works: first time 70 %, second always. In 1 of 12 the lamp comes on *only* when one has already turned away: known, harmless, always good for a laugh in a team. Frame: contact of the hand at 0.28 and 0.52 s, sound and light on exactly these frames.
Built with the pack system of the medicine (K8c), own keyframes, both hands.

## G. Light as a means of play
| Effect | Rule |
|---|---|
| **Being seen** | whoever shines can be seen by bots like someone in lamplight (exists for lamps: `dark.ts`), the *spot on the wall* from the side at half the distance |
| **Dazzle** | beam within 6° of the eyes, closer than 15 m, in the dark: players get a bloom at that place that covers at most 20 % of the picture and fades in 0.4 s (weaker by distance); bots aim 40 % worse for 0.8 s. By day nothing. Two lamps are not worse than one |
| **Night vision** | a beam into it blooms (exists: gain); a lamp makes one's own night vision useless |
| **Reaction of the Tide** | walkers: turn their head to it · runners: avoid the cone, wait beside it · crawlers: come to it · Bellwether: calls when lit · Lamplighter: 2 s in the beam and it drops its lamp · Swollen: glows through, one sees where to hit |
| **What breaks light** | the Lamplighter puts out *fixed* lamps within 6 m as it passes, one after the other: one sees it coming · Breakers strike generators and switch boxes first, never the lamp in the hand · Swollen burst and wet it (fault "water") · the Diver's lamp is stronger: in its beam one's own does nothing. **Nothing takes a player's torch away** |
| **Windows and doors** | the beam goes through glass and open doors and stops at walls; a lit window at night says "somebody is in there", for bots as well |
| **Metal and water** | wet steel and puddles return a streak on every device (exists in the materials: roughness by picture); a moving reflection of the spot on water from `pc-high` on |
| **Light and noise** | switching clicks: 6 m. The slap: 10 m |
| **Leading** | short presses give a sign to the team; the lamp thrown (hold + throw) lies there and shines: draws, shows a way, marks a place |
| **Not a weapon** | no strobe |

## H. Look
Beam shape from a picture of a real reflector pattern of our own (bright middle, ring, rim with small faults), warm 3,200 K hand lamp, 5,600 K weapon light. In rain drops flash in the beam, in fog it becomes a body, in the dust of Paper Wings it ends early, underwater green after 6 m. The own hand and weapon catch its scattered light. Materials decide: wet steel returns a streak, snow lights the surroundings (one weak bounce light at the spot's place, on strong devices).

## I. Technology
| Part | Status | Way |
|---|---|---|
| the light | **new** | *one* spot light for the own lamp, created while loading and only dimmed (no shader may be built during a match); pattern as a projected picture |
| shadow | new | `competitive` 512, `pc-high` 1024, `pc-ultra` 2048, only of the own lamp; phones and `pc-performance`: none, instead the light ends at the first wall by a ray (prevents shining through) |
| other people's lamps | new | the 1 (phone) / 2 / 3 (ultra) nearest *in sight* get a real spot without shadow; all others: cone as a card, glare at the glass and a bright spot by ray on the wall. The places come out of the profile's limit for lights (3/4/3/4/6/8), muzzle and blast keep theirs |
| cone | extend | the lamps' beams with soft edges (0.21.0) |
| Bounce | new, `pc-high` on | one weak point light at the spot |
| Culling | – | nothing beyond 70 m; behind walls (two rays) only the cone's glow; at 8 lamps on screen the furthest become points |
| Costs, goal | to be measured | own lamp at most 1.0 ms on the weak phone, 1.5 ms with shadow on `pc-high`; every other one 0.3 ms |
| Risk | | each spot more makes *every* material dearer: number of lights stays constant (dimmed to 0 instead of removed). If the phone does not hold it: the own light as a projected picture in the last image step with depth, one pass |

Order of quality steps: real light → pattern → shadow → scattering → bounce. The **range and brightness are the same on all devices**: nobody sees more for money.

## J. Others and the net
Sent: on/off, kind, fault state: 4 bits with the person; direction is that of the view or the barrel (exists). Battery is counted by the server, faults are decided by it, too, by cause and seed. On others: light at the real place of the lamp (socket at the weapon, left hand), glass glows, the slap is seen on them, too. In replays and for spectators the same.

## K. Sound
Recorded, CC0 (none in the project yet): click on/off (two each), loose contact rattling, blow of the hand on metal (3), cap and spring, battery falling on steel/concrete/snow, hum of the fault. Goal 16 recordings.

## L. HUD
A small lamp sign beside the weapon, only when on a dark map; battery as four strokes at its edge *only* in modes with battery; under 10 % it flickers like the lamp. No percentage.

## M. Interfaces
| To | What |
|---|---|
| Characters | grip 21, arm for the lamp, belt place; helmet lamp in the operator's data |
| Weapons | light on the rail as an attachment (`attachments.ts`), socket exists; excludes the laser |
| Gear and inventory | batteries as a stack in modes with inventory; lamp in the loadout |
| Light | limit of the profile, `dark` of the variant decides whether a torch is offered |
| AI | `dark.ts` gets "lit by a torch"; director of the [horde](NIGHT_WATCH_HORDE_ARCHITECTURE.md) gets a source |
| Audio | click and blow as sounds with a range |
| HUD | sign, button, editor place |
| Multiplayer | protocol version up by one |
| Resources | glass bodies, pattern picture 256², 2 models, sounds |
| Operators (P2) | later one specialist with a stronger lamp? open |

## N. Package V32
| Step | Contents | Depends on |
|---|---|---|
| 1 ▶ | light ✅, on/off ✅, pattern, all devices, measured on the phone 📱 | N (done) |
| 2 ✅ | weapon light on all weapons, exactly to the barrel | 1, V24 not needed |
| 3 | hand lamp with arm, inertia, sprint, pistol crossed | 1 |
| 4 ▶ | others' lamps, net, bots, dazzle: done for the weapon light | 1 to 3 |
| 5 | faults, slap, battery (switched off outside the three modes), throwing | 3, 4; battery is *used* only from V13, V17 and V20 on |
| 6 | sounds, HUD, touch, controller, settings, acceptance | all |
Night maps then get another look at every lamp: torches change which ways are "dark".

## O. Finished when
- [ ] with the aim taken the middle of the weapon light is within 0.2° of the hit, at 30, 60, 120 pictures a second
- [ ] no shader is built and nothing stutters at the first switching on, on both maps
- [ ] a duel at night with and without a lamp, 200 bot matches: neither wins more than 60 %
- [ ] no wall is shone through (picture test with 20 places)
- [ ] the slap: light on the same frame ✅ (`torch.mjs`), distance of the hand looked at in pictures, not measured
- [x] no battery and no fault in any normal mode (test for each mode)
- [ ] weak iPhone keeps its 30 pictures/s with two other lamps in sight 📱
