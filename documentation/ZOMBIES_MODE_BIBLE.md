# Zombies mode bible: "NIGHT WATCH"

Design of the cooperative survival mode (owner's directive of 25 December 2026, section 4.1). **A first version can be played since 0.36.0, on Dead Freight: section O says what is in it.** All the rest here is **conceived** 📝; building it was V20 and V21 in the
[roadmap](ROADMAP.md) and starts after rounds and objectives (V1), the kit for maps (V3) and better bots (K10). Numbers are starting values for the simulation that comes first,
not results. Names, models, sounds, stations and stories are our own; from the genre we take what belongs to nobody: waves, points, doors, crates, repairs.

**This page is the overview.** Since 28 December 2026 five documents go deeper; where they differ from a line here, *they* are right, and section L says what changed and why.

| | Document | Replaces here |
|---|---|---|
| Horde | [NIGHT_WATCH_HORDE_ARCHITECTURE](NIGHT_WATCH_HORDE_ARCHITECTURE.md): tiers, director, ways, budgets, first measurement | J |
| Perks | [NIGHT_WATCH_PERK_IDENTITY](NIGHT_WATCH_PERK_IDENTITY.md): twelve with product, body, look, sound | table in E |
| Story | [NIGHT_WATCH_NARRATIVE_RADIO](NIGHT_WATCH_NARRATIVE_RADIO.md): the Authority, voices, 118 lines, finds, chapters | extends G |
| Rounds | [NIGHT_WATCH_ROUND_DRAMATURGY](NIGHT_WATCH_ROUND_DRAMATURGY.md): tension, events, rounds 1 to 15, bosses, evacuation | special rounds and health in A, extends H |
| Torch | [FRONTLINE_FLASHLIGHT_SYSTEM](FRONTLINE_FLASHLIGHT_SYSTEM.md): for the whole game | the lamp in A |

**Story.** A pressure wave from well 6 of Halden Deep ran through every place of Port Meridian that touches the same water. Those who were there and died got up again in the night, and go on with what they did last. People call them **the Tide**. The harbour authority has no word for it and
pays a night watch: four people, one lamp each, until morning.

**What makes it ours:** the infected keep the habits of their work and place (a croupier deals, a shunter follows the rails); real weapon handling with its reloads, breath and cold; walls and doors that really break; and on each map its own mechanic as a weapon for both sides.

## A. Structure and course

| | |
|---|---|
| Players | 1 to 4, together; bots of the player's side can fill up (1 to 3, switchable) |
| Alone | full mode: own scaling, one self-revival per 5 rounds, quests solvable by one person (two-person steps get a longer way for one) |
| Start | **a blade alone** (owner, 2026-12-30; since 0.40.0): the one from the loadout, else the field knife; lamp, 500 points. No gun from the menu: everybody buys the first one. In round 1 one blow is enough for each infected and pays 110 (a shot 50, the head 80). The blade leaves when a second gun is bought; it cannot go to the bench. Bot companions keep their P9. One operator bonus: 20 more reserve rounds, or a bandage, or 5 boards |
| Round | a number of infected that is known to the server; ends when all are down. A bell of the map's own marks end and beginning |
| Pause | 18 s after a round, 30 s after every fifth. Whoever wants more time leaves one crawling: allowed, but after 90 s the last one starts to run |
| Special rounds | within windows, not at fixed numbers: first dark one 5 to 7, first boss 11 to 13, then 23 to 25, 35 to 37 (L 3) |
| End | everyone down at the same time, or evacuation (H), from round 10 on |
| Continue later | alone: state saved at each round's end on the device; not for records |
| Result | rounds, downs, revivals, points earned and spent, quest steps; XP by time and rounds, not by kills (no farming): `40 × rounds + 5 × rounds²`, at most as much each minute as a normal match |
| Records | per map, version and number of players, kept on the device; public tables only with accounts on a server (V24) |

**Growth.** Number `n(r, p) = (5 + 2.2 r) × (1 + 0.55 (p − 1))`; health `90 + 38 (r − 1)` up to round 12, then 3 % more each round, at most 1,000 (L 4).

| Round | alone | 2 | 4 players | health | shots of the KV-7 body / head | in the world at once with 4, at most (goal, same on every device) |
|---|---|---|---|---|---|---|
| 1 | 7 | 11 | 19 | 90 | 4 / 3 | 19 |
| 5 | 16 | 25 | 42 | 242 | 9 / 7 | 42 |
| 10 | 27 | 42 | 72 | 432 | 16 / 12 | 72 |
| 15 | 38 | 59 | 101 | 555 | 21 / 15 | 100 |
| 20 | 49 | 76 | 130 | 644 | 24 / 17 | 100 |
| 30 | 71 | 110 | 188 | 865 | 33 / 23 | 100, aim 188 |

From round 15 improved weapons are needed, from 25 a team that uses the map. Difficulty rises by *kinds and habits* first (B), by health second; speed: walking 1.6 m/s, from round 4 a third jogs at 3.2, from round 9 some run at 5.4. Nobody is faster than a sprinting player (7.7), everybody is faster than one walking backwards.

**Down and up.** At zero one lies and can shoot the pistol, 40 s (30 s from round 15). Reviving: 4 s, both hands busy; with a compress 2.5 s. A second fall in the same round shortens it to 25 s. Whoever is lost comes back at the next round with a P9 and half of the points kept.

## B. The infected

| | Looks | Behaves, moves | Attacks | Weak at | Heard | Appears | Part in the horde |
|---|---|---|---|---|---|---|---|
| **Walker** | people of the place, wet, pale, clothes torn by salt | shuffles, leans, follows sound, then sight; climbs low things | grab and strike, 20 every 1.2 s | head | breath like water in a pipe | from 1 | the mass; closes ways |
| **Runner** | thin, shoes lost | waits at the edge, then sprints in a curve to the flank | leap from 3 m, 15 | legs: stumbles, becomes a crawler | quick wet steps, silence before the leap | from 4 | breaks up a line, never more than a quarter |
| **Crawler** | without legs, or squeezed out of a duct | low, under cover, through vents and under trains | ankle: slows for 1.5 s, 10 | slow, tread or blow | scratching | from 3 | takes away the calm of reloading |
| **Hull** (armoured) | riot gear, diver's plates, steel buckets: by map | steady, unstoppable, shields others | shove, 30, throws back 2 m | plates break off one by one, back and neck free | metal | from 8, at most 3 | walking cover: must be flanked |
| **Bellwether** (alarm) | carries a bell, a radio, a whistle | keeps away, hides behind others | calls: all within 25 m run for 8 s | very little health, must be found | its instrument | from 6, one | reason to look, not only to shoot |
| **Breaker** | broad, with a tool | goes for boards, doors, generators first | 40 against people, boards in one blow | the arm with the tool: loses it, then only shoves | dull blows, wood | from 7 | attacks the place, not the player |
| **Swollen** | bloated with harbour water | slow, tilts | bursts at 3 m: cold water, 25, puts out lamps, slippery floor for 10 s | from afar; pulls others down when it bursts | gurgling, higher before it bursts | from 9 | a bomb for whoever uses it well |
| **Lamplighter** | a lamp for a face | only where it is dark; stands still in light | dazzles 2 s, then strikes | light: a lamp held on it for 2 s breaks it | humming | dark maps, from 11 | makes light a resource |
| **Frostbound** | iced over | very slow in the cold | 25, chills hands | needs two hits: ice, then body; heat | cracking | Cold Storage | |
| Bosses | see H | | | | | 12, 24, 36 | |

They hear shots (40 m), sprint (18 m), glass; a grenade, an alarm, a jackpot draws them for 6 to 8 s. They push each other aside instead of standing in line, take the second way when the first is full (at most 8 on one door), and never appear in sight or within 12 m. Hits show: shoulder turns, knee gives, arms come off
(dark, no blood in floods; can be switched to dust).

## C. Points

**Watch marks** ("marks"), of the match only, never tied to credits or money.

| For | Marks | |
|---|---|---|
| down, body / head / blow | 50 / 80 / 110 | the one who ends it; |
| hit that helps | 5, at most 20 each | so everybody who shoots earns |
| board put back | 10, at most 80 a round | |
| revival | 100, once per person and round | |
| generator, fuse, valve, task | 150 to 400 | whole team |
| elite / boss | 200 / 1,000 | whole team |
| round survived | 60 + 10 × round | whole team |
| giving | any amount at any station, no fee | |

Expected for one player who shoots well (from the formulas, to be simulated): at 66 marks for each one downed alone about 4,300 by round 5, 12,400 by round 10, 24,500 by round 15; in fours each about four fifths of it, and doors are shared. Prices follow it: first door by round 2, power by 4 to 6, two perks and a wall weapon by 8, first improvement by 10 to 12, everything never.

| Costs | Marks |
|---|---|
| doors 1st / 2nd / later | 600 / 1,000 / 1,500 |
| wall weapon · its ammunition · for an improved one | 600 to 2,400 · 40 % · 2,000 |
| mystery crate | 900 |
| perk | 1,500 to 3,000, each further one 500 more |
| improvement I / II / III | 4,000 / 9,000 / 16,000 |
| trap | 700 to 1,200 |
| armour plate, bandage, grenade | 300, 150, 250 |

No price rises with the player's skill, and nothing can be bought from outside the match.

## D. Weapons

**On walls:** outlines drawn in chalk by those who were here before, weapon hanging in front of it: P9 550 · M-12 1,000 · VX-9 1,300 · KV-7 1,600 · SR-3 1,900; never the best, always honest. Two carried, a third with a perk.
**Mystery crate**: another thing on each map (slot machine, seaman's chest, suitcase on the belt, prop trunk). 4 s, 9 s to take it. After 5 to 9 uses its lamp goes out and it stands somewhere else, whose lamp burns.

| Rarity | Chance | Pool |
|---|---|---|
| used | 48 % | every weapon of the arsenal as it is |
| good | 30 % | with two attachments |
| rare | 16 % | fitted out, improvement I |
| strange | 5 % | the map's own weapon, special grenades |
| empty | 1 % | a joke, and the marks back |

The chances are shown on the crate. No weapon twice in a row; whoever got "used" three times gets better next. The launchers (I1) join the pool when they exist.
**Improving** at the **workbench of the watch** (a lathe, a press, a salt bath: runs only with power; 7 s, weapon away from the hands):

| Step | |
|---|---|
| I "Set" | damage × 1.6, reserve full |
| II "Tempered" | × 2.4, magazine + 40 %, own finish |
| III "Watchman's" | × 3.6, one of the changes below |

**Changes** (one at a time, 2,500 to swap): *Salt* chance to freeze the next three · *Ember* burns 4 s · *Chain* jumps to two more · *Undertow* pulls others to the one hit · *Bell* draws all within 10 m · *Draught* every sixth shot free. Each with 6 to 12 s rest, bosses feel a quarter.
**Strange weapons**, one for each map, built from parts in a quest or drawn seldom: e.g. the *Line Thrower* (Blackwater), the *Croupier's Rake* (High Stakes), the *Flare Mortar* (Deepwater).
Handling stays what it is in the game: weight, breath, malfunctions under stress. Improving never makes a weapon a laser.

## E. Perks and their stations

> First version, kept for comparison. In force: the twelve in [NIGHT_WATCH_PERK_IDENTITY](NIGHT_WATCH_PERK_IDENTITY.md) (Night Eyes is now *Tapetum*, Carpenter *Union Card*; new *Phosphor* and *Dinner Bell*; the first perk taken stays when one is lost).

At most **four** at once (a fifth as quest reward). Lost when lost, not when revived in time. Taken with a gesture of the hands, 2.5 s, interruptible.

| Perk | Does | Limit | Marks |
|---|---|---|---|
| **Ballast** | + 50 % health | | 2,500 |
| **Quick Hands** | reload and gear 30 % faster, no jam | | 2,500 |
| **Sea Legs** | sprint 40 % longer, no slowing by water, cold, wind | not faster | 2,000 |
| **Second Watch** | revives in half the time; alone: gets up by oneself, three times in a match | | 1,500 |
| **Steady** | half the sway and kick from the hip | not on the sights | 2,000 |
| **Deep Pockets** | third weapon, one more grenade | lost with the perk | 3,000 |
| **Night Eyes** | infected behind thin walls as sound rings; sees better in the dark | 12 m | 2,000 |
| **Carpenter** | boards last twice as long, traps 25 % cheaper | | 1,500 |
| **Cold Blood** | first hit after 5 s without one costs nothing | | 2,500 |
| **Echo** | grenades and changes work once more after 1 s | | 3,000 |

Good together: Quick Hands + Deep Pockets (shotguns), Night Eyes + Steady (dark maps), Carpenter + Second Watch (holding a place). Forbidden: none, but Ballast + Cold Blood + Second Watch is what the simulation has to watch.

**The station belongs to its place and time**, to the eye and the ear:

| Kind | Maps, versions | Look and sound |
|---|---|---|
| gum machine of glass and chrome | High Stakes 1962, Sunfall '74, Last Train 1928 (chocolate slot) | coin, crank, a ball rolls down |
| drinks machine | High Stakes, Last Train, Skyhook | hum, can falling, hiss |
| supply cabinet | Blackwater, Deepwater, Dead Freight, Cold Storage | key, steel door, an injector on a hook |
| samovar, tin cups | Dead Freight 1950, Cold Storage 1958 | steam, tin |
| minibar and room service trolley | High Stakes Morning After | ice, cork |
| prop department's "elixirs" | Final Cut | theatre thunder |
| galley trolley | Paper Wings | seat belt chime |
| hologram counter | Final Cut Space 2099, Skyhook 2042 | glass tone, light that folds |

One symbol and colour for each perk everywhere, so that nobody has to learn it anew.

## F. Power, repairs, things of the map

Real tasks, not switches for decoration:
- **Power** in three parts on every map: *find* (2 to 3 fuses or a crank, in places that change by the seed), *carry* (one hand busy: pistol only), *hold* (30 s while it starts and is loud). It then feeds two of three **circuits**: stations, traps, lifts and lights. Which two is up to the team, changeable for 500.
- **Dark is the normal state.** Every map is played at real night (nearly black, moon and stars, light only from lamps, fire and one's own torch: [LIGHT_AND_MATERIALS.md](LIGHT_AND_MATERIALS.md), "Night"). Power therefore changes what one *sees*: the circuit "lights" brings the lamps of whole ways back.
- **Boards**: 6 to each window or door, 1.2 s each, with real hands and hammer; a Breaker takes them at once. Built from the destruction system: walls that were shot through do not count as closed.
- **Doors** once bought stay open; four emergency doors can be shut for 20 s (700).
- **Traps** 25 s of effect, 60 s of rest, hurt players a little too: steam, current, chandelier, engine.
- **Lifts and rides**: way out, risk, and bait.
- **Supply**: every third round one task with a choice (escort a trolley, defend a pump, fetch a parcel): reward full ammunition, or perk discount, or repaired boards everywhere.

## G. Secrets

Small ones on every map (toys, radios, notes, a song in three parts), a room that is on no plan, a riddle for the whole team, one main quest on **suitable maps first**: Deepwater, High Stakes, Final Cut, Last Train; the others get a short one of three steps.
**Solvable without a guide.** Each step shows itself three times: by something that is *wrong* in the picture, a *sound* that leads there, and a *line* of the voice on the radio after two rounds without progress. No step needs a random thing more than 3 rounds long, none can be lost, whoever joins later sees in the watch book what has been done. Team steps: two at two places within
8 s; alone 25 s.

**Main quest, example: High Stakes, "The House Wins"** · 1 *Hear*: one machine plays another melody. · 2 *Follow*: its number opens a drawer in the count room: second ledger. · 3 *Three debts*: ledger names rooms 208, 211, 214; in each a guest who has to be laid to rest in the way of their game (card, die, coin). · 4 *Lockdown* started on purpose: the vault stands open, inside a table laid for four. · 5 *The game*: three rounds against the Croupier's
hand, each bet is a rule for the next 60 s (no reloading; only blows; dark). · 6 *Boss*. · Reward: fifth perk place, the Rake improved, finish *House Edge* for the profile, end of the story told by the band.

**Other maps** (short): Blackwater, seal of 7-Bravo · Dead Freight, the train at 00:00 · Deepwater, well 6 breathes in fours: cabin drawings, bell, dive · Sunfall, the station's paper rolls foretell a tide that never was · Cold Storage, thaw what says "again" · Last Train, line 9 · Final Cut, finish the film: play its four scenes · Paper Wings, answer the flight recorder · Skyhook, floor 42½.

## H. Bosses and evacuation

Three phases each, weak points that can be *seen*, a way of winning for every weapon, no waiting while it is untouchable for more than 10 s. Health `6,000 + 2,500 × players`, × 1.6 each time it returns.

| Boss | Map | Phases |
|---|---|---|
| **The Croupier** | High Stakes | deals cards that cut lanes (jump, crouch) · calls guests, weak at the open waistcoat when he pays out · sinks into the table; the chandelier has to be brought down on it |
| **The Diver** | Deepwater | helmet: lamp dazzles, only the hoses are soft · dark: hears, does not see · by red light it runs; the hatch has to fall on it |
| **The Stoker** | Dead Freight, Blackwater | throws embers · boiler on the back opens after a throw · train or ballast water puts it out |
| **The Leading Lady** | Final Cut | changes places with dummies · lights show the real one · the last take: the stage turns |
| **The Inspector** | Last Train | walks through the train wagon by wagon · tickets · fight during a ride |
| **The Captain**, **The Foreman**, others | | later, with their maps |

**Evacuation**, from round 10, then every fifth: a flare or radio calls it for 2,000 marks of the team. 90 s to get to the place on the other side of the map, 60 s to hold it with twice the horde, 20 s in which everybody must be aboard. Whoever stays behind is lost, those aboard take 25 % more XP. Refusing is no fault: rounds go on.

## I. The ten maps

Common: start area, 5 to 7 doors, power as in F, one crate, 6 to 8 stations' places of which 5 are used in each match (seed), workbench behind power. Loops and suitability stand in section 9 of each [map document](MAP_BIBLE.md).

| | Spawns (all out of sight) | Ways and choke points | Escapes | Boards | To buy | Power | Traps | Stations | Secret | Boss | Only here |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **1 Blackwater** "Dead Reckoning" ★★★ | hold hatches, sea rail, vents, chain locker | 6 stairs, port walkway, plaza | lifeboat, stack tops | mess, bridge, pump room | M-12 mess, KV-7 bridge, VX-9 hold | engine control: 2 fuses | steam in the engine room, loose container | mess, bosun's store, bridge, hold | 7-Bravo | Stoker | the wave clears the deck; ballast decides which side is flooded |
| **2 Dead Freight** "Night Shift" ★★★ | boxcars, tunnel, hall roofs, culverts | hall gates, tunnel, footbridge | hall roof, moving wagon | halls, signal box | SR-3 signal box, M-12 shed | substation and turntable | train, electric rail | hall 1, hall 2, shed, crane | 00:00 | Stoker | the timetable; the crane closes one way for the horde |
| **3 Deepwater** "Graveyard Shift" ★★ | legs, sea, drains, cabins' ceilings | both stairs of each platform, bridge, duct | raft, net, hanging bridge | canteen, control | VX-9 cabins, LR-50 helideck | generator south, breaker north | steam wall, water mist with current | canteen, pump room, process, control | well 6 | Diver | flare: they run; dark: they are only heard; severing the bridge |
| **4 High Stakes** "Last Call" ★★★ | drive-up, drains, corridor ceiling, pump house, shafts | hall arches, VIP stairs, kitchen | laundry chute, balconies, lift | lobby windows, bar, kitchen | P9 reception, KV-7 security, M-12 kitchen | three breakers | chandelier, jackpot as bait | bar, lobby, VIP, pool, hotel | ledger | Croupier | lockdown splits the horde |
| **5 Sunfall** "High Season" ★★★ | sea, mangroves, under the jetties, drains | jetty ring, hotel stairs, cave | rope ferry, rock, water | hotel, bungalows | SR-3 rock, VX-9 bar | pump house, sluice | current in the pool, nets | bar, hotel, platform, marina | paper rolls | later | the tide moves the front line |
| **6 Cold Storage** "Deep Frozen" ★★★ | vents, snow, tunnel, store racks | pressure doors, ring corners | tunnel, roof | living module, lab | M-12 bay, KV-7 energy centre | boiler: two of three loops | freeze cycle | lab, bay, living, radome | the sample | later | warm rooms are safe for hands, cold ones slow the Tide |
| **7 Last Train** "Terminus" ★★★ | tunnels, shafts, under the platform edge | escalators, tunnel, gates | the train | kiosks, ticket hall | VX-9 arcade, M-12 south | substation and switch box | third rail, shutters | arcade, south, ticket hall, train | line 9 | Inspector | fight in a room that leaves |
| **8 Final Cut** "Director's Cut" ★★★ | trapdoors, sets, canteen, tank | seams of the stage, gantry stairs | bookcase, catwalk | prop store, workshop | LR-50 gantry, M-12 props | dimmer room | wind machine, falling lamps | canteen, sets, box | the film | Leading Lady | each take another labyrinth |
| **9 Paper Wings** "Final Boarding" ★★ | hulls, drains, dunes behind the fence | hull doors, hangar gate | slide, wing | hangar, tower, bus | SR-3 cockpit, KV-7 hangar | ground power unit | **the engine** | hangar, hull, tower | recorder | later | dust front: they lose sight as well |
| **10 Skyhook** "Top Floor" ★★ | hoist shaft, scaffold, ceilings | stairs of the cores, bridge | gondolas, chute, nets | sites offices, lift lobbies | VX-9 41, LR-50 roof | site transformer | gust with open panes, concrete pump | each floor one | 42½ | later | the horde falls; what falls comes back by the shaft |

★★★ natural · ★★ needs the care named in its document. This is a judgement by design; the proof is the walk with 100 followers.

**Order:** first complete version on **one** map, the one that is furthest then (Dead Freight or Blackwater, as they are built), then High Stakes and Final Cut.

## J. Performance and technology

> First version, kept for comparison. In force: [NIGHT_WATCH_HORDE_ARCHITECTURE](NIGHT_WATCH_HORDE_ARCHITECTURE.md). The limits 24 and 32 are withdrawn.

| Question | Answer |
|---|---|
| Numbers | at most 24 (phone in the match) or 32 at once, the rest waits as a number. The limit belongs to the *match*, taken from its weakest device, never to the picture of a single player |
| Drawing | today's figures cost too much for that. **Crowd figure**: 4 bodies of 3,500 / 1,200 / 400 triangles by distance, one material, clothes and dirt by instance, movement baked into a texture and played in the vertex shader (walk, run, climb, strike, fall, crawl), so 32 are a handful of draw calls. The nearest 6 take a full skeleton for grips and hits |
| Finding ways | **one flow field for the horde** to each player, renewed 4 times a second on the server over the navigation cells, not a search each; doors, tide, stage change its cells. At most 8 figures think anew in each step |
| Collision | circles pushing each other in a grid; full movement code only for the nearest 8 |
| Falling | prepared falls in the texture; real ragdolls for 2 at once and only within 12 m; never beyond 25 m |
| Bodies | 10 on phones, 20 on computers, then they sink. No physics for what is far |
| Network | server decides everything: place, health, points, crate, quest. For each infected 7 bytes (cell, height, direction, movement, wound), 10 times a second near, 3 far, relevance as today: about 3 KB/s for 24. Hits by the lag compensation we have |
| Budget | server 2 ms a step for 32; phone 4 ms for all infected; to be measured in a scene of its own **before** the mode is built |
| iPhone | same limits as above, no shadows beyond 10 m, sounds: 10 voices at most, the nearest and those that warn first |
| Offline | the same rules in the browser, as all modes |

**Models.** The library holds no infected. Way: bodies and clothes of our 27 people, thinned, skin and cloth painted anew, moved by CC0 animations (walk, crawl, climb as already used in the project) and own ones in the hand-made way of K8. A search for CC0 creatures comes first.

## K. Finished when
- [ ] Simulation of 1,000 matches: income and prices give the pace of section C ±15 %, no combination makes round 40 a routine
- [ ] Round 1 to 15 alone and with four over a bad line, played through in the finished build on the first map
- [ ] 100 infected in the match, on the phone profile at 30 pictures a second, **on a real iPhone** 📱
- [ ] No infected ever appeared in sight, stuck for more than 5 s or out of reach (counted in each test match)
- [ ] The quest was solved by somebody who had not read this page

## K.1 Stock-taking before the change (28 December 2026)

| Area | Already conceived here | Partly or wholly in the game | Missing or contradictory |
|---|---|---|---|
| Horde | flow field, crowd figure, limits | navigation, movement, destruction, hits set back in time ✅; crowd figure ❌ | limit "from the weakest device" would let one phone decide for everybody |
| Perks | ten effects, eight kinds of station | hands, medicine's movements, night vision, thermal ✅ | products, bodies, drawbacks; "Quick Hands: no jam" and the match rule on jams under stress were never put together (now: jams off) |
| Story | the Tide, three layers of secrets, one per map | radio subtitles of the factions ✅; voices ❌ | who pays the watch, and why four, was open |
| Rounds | fixed rhythm, formulas | – | rounds 35 and 60 with two specials at once; health faster than any weapon |
| Torch | "one lamp each" in the start kit | lamps with cones, dark nights, bots that see less in the dark ✅ (0.21.0); a torch ❌ | no control, no battery, no rule for other modes |
| Saved finds | "remembered on the device" | profile on the device ✅ | the book itself |

## L. What changed on 28 December 2026, and what is open

| # | Before | Now | Why |
|---|---|---|---|
| 1 | at most 24 (phone) / 32 (PC) at once, set by the weakest device | 100, later 200, the same for everybody; devices only *draw* less | the number mixed thinking with drawing. Measured: walking of 100 costs 0.27 ms in the middle step |
| 2 | one field of ways "4 times a second" | twice a second, spread over 5 to 8 steps | measured: 9 to 10 ms at once would be a stutter |
| 3 | elite every 5th, quick every 7th, boss every 12th | windows and a sentence for each round | everybody would have counted along |
| 4 | + 8 % health a round | + 3 %, at most 1,000 | 86 hits for one body in round 30 are no fight |
| 5 | ten perks, all lost when lost | twelve with drawbacks, the first one stays | numbers alone are no character; the order of buying becomes a decision |
| 6 | evacuation: 90 s, for everybody the same | a call everybody puts a hand on, ten different ones, what one *carries* is at stake | it was a button |
| 7 | a lamp in the start kit | torch system for the whole game, V32 before V20 | needed in every night |
| 8 | story in three layers of finds | five truths, radio, chapters | owner's wish |

**Unchanged:** kinds of infected (B), points and prices (C), weapons and improvements (D), power (F), secrets (G), bosses and their phases (H), maps (I). Nothing was dropped.

**Open decisions:** voices (recorded people with a release, or subtitles and noise first) · German lines · income against the new number at once (simulation, first step of V20) · whether the phone draws 100 (H.2 of the horde document) · how much "the night's share" may be in credits.

## M. Every map with the new systems

Not every map uses all of it equally: the first column says what it leans on. Entrances, stations and secrets in full are in table I; evacuation in [rounds](NIGHT_WATCH_ROUND_DRAMATURGY.md) H, finds in [story](NIGHT_WATCH_NARRATIVE_RADIO.md) E.

| Map, leans on | Radio events | Light and dark | Stations with a character | Finds (3 of 12) | How the horde comes in | Event of its own | Staging of the evacuation | Boss, quest |
|---|---|---|---|---|---|---|---|---|
| **1 Blackwater** · water, list | the empty bridge sets a course; bad reception below deck 2 | deck pitch dark, seconds of lightning; hold without any light until power | supply cabinet in the mess with the last meal still on the table; bosun's store (Union Card) | log with four entries after the crew had left; Karl's jacket; key to 7-Bravo | over the sea rail out of the wave, always four at once; chain locker | wave clears the deck, 8 s | lifeboat, lowered by two at the same pace | Stoker; four scratches lead to 7-Bravo |
| **2 Dead Freight** · timetable | announcement of trains that do not run; one runs | islands under masts, tracks black; the engine's headlamp sweeps everything | samovar in the signal box; cabinet in hall 2 | watch 19's arrows; waybill of wagon 0417; the seven notches | out of boxcars when a train stops; culverts | the train 00:00 | jump on the 04:04 while it rolls | Stoker; the unlisted train |
| **3 Deepwater** · light, sound | control room answers questions nobody asked | only flare, red light and lamps; the flame is the clock | cabinet beside the diving bell with *Brine* | drilling log with "time" for depth; diver's slate; roster with three names | up the legs, water runs off them for 3 s | the flare turns red, 90 s | basket of the crane, one stays outside until last | Diver; well 6 |
| **4 High Stakes** · splitting up | the lobby's music plays requests | neon in colour, hotel corridors black, chandelier as the big lamp | gum machine that winks; minibar with a bill for room 208 | ledger; watch 23's chips; a wedding speech | as guests: they come in at the front door and hand over a coat | lockdown: four areas, 60 s | roof terrace, the helicopter blows lamps down | Croupier; the ledger |
| **5 Sunfall** · tide | the bar's jukebox, one song too late | moon on water, fires on the beach, cave without light | bar's machine makes ice without current | postcards that were never sent; paper rolls; a dry mitten | with the water: line of wet footprints first | ebb uncovers a way for two rounds | fishing boat, floats only at high water | later: *The Harbourmaster*; paper rolls |
| **6 Cold Storage** · warmth | static in fours; Gauge is in a very good mood here | northern lights outside, inside emergency light; breath shows | samovar of 1958, still warm | sample list with one more than there are; watch 7's stove | out of the snow, under the windows | minus 40, 60 s | snowcat has to warm up and draws them | later: *The Cook*; the sample |
| **7 Last Train** · space, time | timetable voice counts the players in | tunnel lamps run past in the ride; station bright, tunnel black | chocolate slot of 1928 | lantern of watch 1; four names, one scratched out; ticket for tomorrow | out of the tunnel behind the last wagon | the train leaves, with whoever is in it | line 9 stops for 20 s, whatever happens | Inspector; line 9 |
| **8 Final Cut** · order | the director's voice, "quiet, please" | searchlights somebody else moves; sets with false daylight | props' elixirs with stage thunder | script that knows the last sentence; clapper of take 31 | as extras who stand still until one is past them | "Take two": the last 30 s again, exactly | gate opens when the scene is played to its end | Leading Lady; the film |
| **9 Paper Wings** · sight | captain: "number four for departure" | blinking wing lights as landmarks; dust swallows the beam | galley trolley that rolls when the floor tilts | recorder; boarding cards for four; seat 31 A | down the slides, politely, in rows | dust front: nobody sees anything | taxi with the aircraft, they run alongside (by quest) | later: *The Captain*; the recorder |
| **10 Skyhook** · height | lift announces floors that do not exist | town below, nothing above; gusts swing the lamps | hologram that bows past one | key 42½; helmet number 31; photo with five shadows | climb outside, behind the glass; what falls comes back by the shaft | gust with open panes | gondola sinks with four, needs weights with three | later: *The Foreman*; floor 42½ |

"Later" bosses have a name and a place, no phases yet: they are worked out with their map.

## N. The owner's fourteen questions

Status of every answer: **theoretical, not verified**, because nothing of the mode is built. The only exception is marked.

| # | Question | Answer |
|---|---|---|
| 1 | Different from ordinary wave modes? | Yes, by design: the infected go to work instead of hunting, one can walk among them, an old office with forms pays for it, a night can be survived by standing still. Proof: people who play it |
| 2 | Does every perk have a personality? | Twelve with maker, slogan, bodily reaction, drawback and sound; the first one built (Phosphor) decides whether the level can be held |
| 3 | Animations and effects realistic to build? | Hand movements: yes, the medicine's pack system does the same kind of thing today. Fire on many figures and light on walls: bounded, not measured |
| 4 | A large horde without calculating every model? | Four tiers. **Walking measured**: 100 in full 0.27 ms in the middle step on one core. Drawing 100 on a phone: open, first test of V20 |
| 5 | Server and client cleanly apart? | Table F of the horde: the server decides everything that counts, the device only looks |
| 6 | Tension over several rounds? | Clock of tension, sentences, boss in five acts; to be proved with 1,000 simulated matches and with people |
| 7 | Evacuation a real decision? | What one carries is lost or grows; aim: 35 to 65 % go at the first chance |
| 8 | Story felt while playing? | A third of the finds changes the match (short cut, door, known entrance), infected at posts, a boss's lunch box |
| 9 | Does the radio have a personality? | Six voices with a wish and a secret each, 118 lines. Voices themselves: undecided |
| 10 | Torch useful in all modes that need it? | Yes at night in all; by day it is not offered |
| 11 | Battery and resources sensibly spread? | Battery only in Night Watch, Battle Royale and Extraction, never blind without one |
| 12 | Light fast enough on weak devices? | **Open.** Constant number of lights, no shadow on phones, a second way if it does not hold. Must be measured on a real phone |
| 13 | Compatible with what exists? | Uses movement, hits, destruction, sound, navigation and hands of today; needed changes are named in each document. One conflict found and solved: all controller buttons are taken (hold D-pad up) |
| 14 | Open questions and risks written down honestly? | L here; J of the horde; J of the perks; H of the story; I and O of the torch |

## O. The first version (0.36.0): what is built, and what is not

**Built, on Dead Freight, setting Night Shift.** Rules in `packages/game-core/src/horde.ts` (one seed, one owner of the truth, the same as every other mode), companions in `mate.ts`, places in `maps/deadFreight.ts`; drawing in
`engine/crowd.ts` (one table of poses, bodies as instances) and `engine/world/nightView.ts`; prompts, signs and sounds in `game/night.ts`.

| | In the game |
|---|---|
| Players | one, with 0 to 3 companions who shoot, board up and help up |
| Rounds | number, health and pauses of section A; the last one alive begins to run after 60 s |
| Infected | walker, runner (from 4), crawler, hull with plates, bellwether, swollen; six bodies by other makers, joints and recorded movements put on by us, crawling made by us |
| Place | the engine shed: windows with five boards each, torn off one by one and climbed through; doors that are paid for; the relay room with the generator |
| Marks | hits, bodies, boards, rounds; guns on the wall, chest with some weapon, bench in three steps, supplies, six machines of the twelve perks |
| Down | 40 s, shooting and crawling, help or once by oneself; whoever is lost comes back in the next round |
| The map's own | the trains run on, for both sides |
| Reward | experience and credits for rounds stood through, never for bodies; falling in the first round brings nothing |

**Not built:** online together, bosses, evacuation, quests, events, traps, breaker, lamplighter, frostbound, dark rounds, the radio's lines, saving at the end of a round, records, operator bonus, the other nine maps, hands that visibly hammer or pull.
**Different from above:** the lamp of the weapon is on from the start and needs no battery (the torch in the hand is V32); at most 80 at once.
**Not measured:** nobody has played it on a real phone.
