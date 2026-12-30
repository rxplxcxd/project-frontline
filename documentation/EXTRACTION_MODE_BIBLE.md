# Extraction mode bible: "SALVAGE"

Design of the tactical raid mode, players against players and guards (owner's directive of 25 December 2026, section 4.2). Everything here is **conceived** 📝; building it is
V17 and V18 in the [roadmap](ROADMAP.md) and needs loot and inventory of Battle Royale (V13), better bots (K10) and, for a public mode, accounts and a server that keeps the books (V23, V24). Numbers are starting values for a simulation.

> **The honest line.** What a player owns lies on their own device today and can be changed there ([SECURITY.md](SECURITY.md) section 4). A public mode in which things of lasting value are won and lost may not be called finished before that is stored and decided on a server. Until then there is a **local
> prototype**, alone or with friends, marked as such, with a stash of its own that never mixes with a later public one.

**Story.** After the wave from well 6 Meridian Island was cleared and closed. Insurance companies, archives and factions send **salvagers**: two hours by boat, forty minutes on land, what you carry out is yours, less a fifth.
**What makes it ours:** weapon handling, cold, wounds and noise as they are in the game; walls that break as ways to loot; a place that lives (dam, power, tide of the river); debts and trust instead of a market.

## A. The course of a raid

| Step | |
|---|---|
| **1 Stash** | the hall of the menu: shelves, a chest, a workbench. Everything lies where one put it |
| **2 Getting ready** | take a kit, load magazines by hand, choose a task, see the weight; "what you can lose" as one number before the start |
| **3 Deployment** | alone or with 2 or 3; 12 to 18 players on the island, or 6 to 8 on a district (Harbour, City, Airport) for shorter raids |
| **4 Coming in** | 9 landing places at the coast and by the tunnel; no two groups nearer than 250 m; first 60 s no shots from landing places |
| **5 Exploring** | places with danger levels 1 to 4, sounds, tracks, light: signs, not marks on the map |
| **6 Loot, tasks** | C, D |
| **7 Encounters** | E |
| **8 Way out** | F; two known exits, others to be earned |
| **9 Reckoning** | what came home, what was lost and to whom, task progress, map of one's own way; everything booked once |
| **10 Back** | wounds heal in the stash with time or medicine; weapons are cleaned; next raid within a minute with a free kit |

Length: island 35 minutes, district 18. Afterwards the coast guard comes: whoever has not left is lost. Leaving early is always possible and never punished.

## B. Inventory and gear

**Slots:** two long weapons (one if heavy), pistol, vest (plates), helmet, head-set, rucksack, belt with four pockets, two trouser pockets (always there), **one secured pocket** (2 cells, small things only: keys, tasks, chips; no weapons, no ammunition).
**Cells and weight**, both: a thing has a size (1×1 to 5×2) and a mass. On touch: one list with pictures, sorted by value per kilogram, one tap takes, one tap makes room (proposes what to drop); no dragging needed.

| Load (kg) | Speed | Sprint | Heard at | Stamina, sway |
|---|---|---|---|---|
| up to 12 | 100 % | 100 % | normal | – |
| 12 to 20 | 97 % | 94 % | +10 % | −10 % |
| 20 to 30 | 92 % | 84 % | +25 %, straps and metal | −25 %, + 10 % |
| 30 to 40 | 84 % | 68 % | +45 % | −45 %, + 25 % |
| over 40 | 70 % | none | +70 % | a slow walk |

The weight system of the weapons (`build`, exhaustion of 0.14.0) carries it; no second set of rules.

| Bag | Cells | Empty |
|---|---|---|
| pouch / day pack / hiking pack / expedition frame | 8 / 16 / 28 / 42 | 0.4 / 1.0 / 1.9 / 3.4 kg |

**Weapons** as in the arsenal, each with *condition* 0 to 100: below 60 more jams (rules of 0.14.0), below 30 less exact. Cleaning kit + 25, parts + 60. **Magazines** are things: loaded with rounds, half empty stays half empty; loading takes 0.35 s a round.
**Calibres** (own names): 5.6 light, 7.6 heavy, 9 pistol, 12 shell, 12.7 long; three kinds each: *ball*, *hollow* (flesh +20 %, plates −50 %), *hard* (plates +40 %, flesh −15 %). **Armour:** plates classes 1 to 4 with their points as today, damaged plates keep their state. **Medicine** as in the game, with uses left.
**Keys**: 20 uses, some 1; name of the place on the tag. **Task things** are bound to their owner and worthless to others. **Rarity** says how seldom, not how good: common, useful, scarce, rare, singular.

## C. Loot that belongs to its place

Server rolls everything before the raid from place tables; containers are filled once. *Slots × chance; examples.*

| Place | Common 60 % | Useful 27 % | Scarce 10 % | Rare 3 % |
|---|---|---|---|---|
| Flats, houses | food, cloth, batteries, books | medicine, tools, cash | jewellery, handheld radio | pistol in the drawer, family safe key |
| Harbour, stores | rope, tape, crates | tools, fuel, 12 shells | freight papers, motor parts | sealed container (task or key) |
| City: shops, offices | cash, phones, coffee | laptops, first-aid kits | hard disks, watches | safe: documents, gold |
| Hospital | bandages, gloves | compress, injectors | surgical set, blood | cold box (loses value with time) |
| Police, checkpoint | uniform parts, 9 rounds | plates class 2, flares | weapons, optics | armoury key |
| Airport | luggage: anything | tools, radio, aviation parts | flight recorder | customs cage |
| Dam, power station | cable, fuses, lamps | copper, meters | control modules | plans of the ducts |
| Data centre, tower | cables, badges | memory, network parts | servers (heavy, 9 kg) | research disk |
| Barracks, bunker | rations, 5.6 rounds | magazines, plates 3 | hard rounds, night optic | crate with a prototype |
| Lighthouse, huts, wreck | fishing gear, lamp oil | charts | smuggler's store (hidden) | captain's box |

| Container | Opens | Time, noise |
|---|---|---|
| drawer, bag, locker, toolbox | hand | 1 to 2 s, quiet |
| locked door, locker | key, lock pick (3 tries), crowbar (loud), shot, wall | 0.5 to 6 s |
| weapon cabinet | key or cutter | 12 s, 25 m |
| safe | code found in the same building, or drill | 40 s, 60 m, may be left alone |
| military case | needs two hands of time: 5 s | 15 m |
| server rack | power on, then screwdriver | 8 s for each disk |
| hidden store | seen by a wrong brick, a draught, a different sound of the wall | – |

Value grows with danger, distance from the coast and noise. **Every wall that breaks is a way in**: a safe room can be entered by whoever brings the right charge and accepts being heard. Total value in a raid is a fixed budget: rare things do not depend on the number of players, so nobody can farm empty servers.

## D. Tasks

Taken in the stash, three at a time; worth more than looting blindly; every one can be done quietly.

| Kind | Example | Quiet way |
|---|---|---|
| Procurement | four control modules from the dam | night shift's rota shows when the hall is empty |
| Reconnaissance | photograph three loading lists | from the crane or the roof opposite |
| Sabotage | make the checkpoint's radio fail | the fuse in the cellar, no charge |
| Rescue | bring out a lost surveyor (walks, hides, tires) | through the culvert, by dark |
| Recovery | carry a flight recorder (12 kg, beeps) to an exit | wrapped in a lead apron from the hospital it is silent |
| Repair | bring the pump station back to life: three parts, 40 s | at the time the siren tests cover the noise |
| Information | read a password over someone's shoulder, copy a disk | listen at the ventilation |
| Escort | a boat with goods from the marina to the harbour | lamps off, engine off, current |

Chains of four to six tell the stories of the factions. No task asks for the killing of other players. Two groups may have opposite tasks; they learn it only by meeting.

## E. Guards and other players

| | Number | |
|---|---|---|
| **Patrols** | 2 to 3 people, by route and time, with lamps at night | talk, smoke, look at open doors |
| **Watches** | at places from level 2 | posts, one sleeps |
| **Elite** ("Custodians") | 4 to 6 in the whole raid, bunker and data centre | plates, cover, flank, call by name |
| **Reinforcement** | once for each place, 60 to 90 s after an alarm, from where one can see them come | by truck or boat |

**Alarm** in four steps, each place its own: *calm* → *suspicious* (a noise, an open door: one goes to look) → *searching* (last seen place, in pairs, 45 s) → *fighting* → back in 3 minutes, but doors stay locked and posts doubled. They find bodies.
**Hearing** by the same numbers as players hear: step 8 m, sprint 18, breaking glass 30, shot 120 (muffled 35), blast 250; wall −50 %, rain −30 %. **Shots**: nearest patrol comes to look, others lie low; guards of a place never leave it by more than 80 m: **they defend ground, they do not hunt**.
**Among players:** no marks, no names over heads. Gestures and six spoken phrases ("Leaving", "Truce?", "Behind you"). Guards shoot at everybody. Wearing a faction's uniform found in the raid makes its watches look twice (3 s longer), nothing more. Guards never know more than they saw or heard: rules of the bots as today.

## F. Ways out

| Kind | Activate | Told to others by | Wait | Hold | Counts when |
|---|---|---|---|---|---|
| **Standard** (2 for each group, other side of the island) | be there | – | 12 s | – | everyone in the marked ground for 12 s without a break by a wound |
| **Conditional** | leave something (value or food for the boatman), or without a weapon in the hand, or not more than 25 kg | his lamp | 20 s | – | condition checked by the server |
| **Key** | key or card, used up | door, light | 8 s | – | door closed again |
| **Power** | power station on, then lift, lock or cable car | the whole district is lit | 45 s, loud | yes | cabin closed |
| **Timed** | ferry at 12:00 and 24:00 of the raid | horn, 90 s before | 40 s | yes, best contested | on board when it casts off |
| **Secret** | found, or told as reward: culvert, submarine pen, smuggler's boat | – | 15 s | – | one person or group, once per raid |

Signals are never on the map from the beginning but as places one has seen. Going down in the zone starts the time again; 60 % of a group's players may leave while the rest stays. Broken connection in the zone counts the time on if nobody touches one.

## G. Death and loss

- Lost: everything on oneself but the secured pocket and what is bound to a task. It lies there; whoever comes can take it.
- **Recovery:** a comrade can carry out a tag with *one* of the dead's things (weapon or bag) for them; everything else counts as found by whoever carried it. Friends can give back in the stash, once per thing and day (against passing things round).
- **Protected:** knife, emblem, clothes, all cosmetics, the free kit. Never in a raid at all: things from the account's earlier progress.
- **Insurance** (possible later): what nobody carried out comes back after 24 hours for credits earned by playing, at most half of the value, never for real money.
- **A new start is always possible:** free kit (P9 or worn VX-9, 3 magazines, bandage, pouch), as often as one likes; its things are worth nothing to a trader. Whoever lost three times in a row gets a better one.
- **No real money anywhere**, no second secured pocket to buy, no way round the risk.

## H. Traders and what lasts

| Trader | Deals in | Trust by |
|---|---|---|
| **Ilse Brandt**, harbour office | everyday things, bags, permits | honest reckoning, recovery |
| **"Doc" Amari** | medicine | hospital, rescue |
| **The Workshop** (two sisters) | weapons, parts, condition | procurement, repairs |
| **Curator Voss**, archive | documents, collections, keys | information, singular things |
| **Harlan**, boatman | exits, maps, rumours | escorts, quiet raids |

**Trust** 0 to 5 with each: opens goods, better prices, tasks, and one exit each at 4. Rises by tasks, falls by breaking agreements, never by dying. Prices are fixed within a band and stock is limited for each player; **no market between players** (no trade in accounts, no inflation).
**Stash:** 60 cells, by work on the hall up to 200: shelves, medicine cabinet (heals faster), loading bench (loads magazines), workbench (repairs), radio (one more task), map table (own notes stay). **Collections** (lighthouse lamps, ship's bells, 12 paper planes): rooms of the hall that fill up. **Long aims:** each trader's story,
the truth about well 6, a museum in the hall. Seasons may put the *public* stash back to the beginning, announced a month before, collections stay.

## I. Technology and safety

| Subject | Local prototype | Public mode |
|---|---|---|
| Where | browser, or friends' own server | dedicated server, chosen by the owner (V22) |
| Stash | on the device, own storage key, marked "practice" | database behind a trusted function; the client only reads |
| Account | none | needed (V23) |
| Rewards | practice only, no XP for the main profile beyond a normal match | full |

**Rules of the public mode**
1. **The server owns every thing.** A thing is an entry with an id, kind, state, owner, place and history. The client sends wishes ("take 41 into cell 7"); size, weight, distance (2 m), line of reach and time are checked.
2. **Loot is secret until seen**: contents are sent when a container is opened, by whoever opens it. Nothing for others to read out of the traffic.
3. **Booked in one step**: at the start the kit moves from stash to raid; at the exit from raid to stash; each with a number used once. A crash between them finds either the old or the new state, never both or none.
4. **Raid state** saved every 10 s; if the server falls, everyone gets back what they brought in, and the raid counts for nobody. If one player's line falls, the body stays 90 s where it is (sits down, can be found); returning within that time goes on.
5. **Checks afterwards**: value won per minute, impossible ways, things with two histories: flagged, frozen, looked at by a human before any punishment.
6. **Rules of the database** refuse every direct write to stash, credits and trust; tests try it.
7. Backups each day, restoring practised, a journal of 30 days for complaints. Personal data: only the account's id.

**What exists today:** server authority for movement, hits, plates, medicine, grenades, destruction; relevance culling; rejoining within 20 s. **Missing:** items as objects, containers, stash, database, accounts, a rented server. Google's cloud functions need a paid plan: not without the owner's yes.

**Load on phones:** the island is the largest map; guards within 150 m only are figures, others numbers on routes; loot is drawn within 25 m.

## J. Maps for it

| | |
|---|---|
| **Meridian Island** | the raid; districts for short ones |
| **Deepwater** | by boat from the island, level 4: control room, wells; way out by lifeboat (power) |
| **Cold Storage** | a winter raid: cold as a clock, warm rooms as places to meet |
| **Dead Freight, Blackwater, Last Train** | short raids for 6: train, lifeboat and last metro as timed exits |
| High Stakes, Sunfall, Final Cut, Paper Wings, Skyhook | not planned as raids; single things of theirs appear as places on the island (small casino, resort, airfield) |

## K. Order and when it is finished

1 loot and inventory (with V13) → 2 raid in a district with guards, local → 3 tasks, exits, traders → 4 whole island → 5 accounts, database, rules → 6 public, small, marked as a test → 7 public.

- [ ] A raid from stash to reckoning, alone and with three, on phone, mouse and controller
- [ ] 1,000 simulated raids: value per hour, share of raids survived (aim 45 to 60 %), a free kit always leads back up
- [ ] Every task done once without a shot
- [ ] Nothing doubled, nothing lost in 500 broken connections at the worst moments
- [ ] An altered client gains nothing (tests that try each wish out of reach, out of time, twice)
- [ ] Only then the word *public* appears in the menu

## L. What is built (0.37.0) and what is not

**Built, offline against bots** (`game-core/raid.ts`, `goods.ts`, `stash.ts`; `game/salvage.ts`): landing on one of the shores with one's own gear; goods by place; safes; weight and places in the bag; guards at places who come to noise; seven others who search and leave; three ways out; losing everything on death, leaving or closing; store, harbour office, three tasks; result, experience and credits; map, bag, compass on mouse, finger and controller.

**Different from the paper**
- Alone only, no crew. Seven others instead of other people.
- Tasks are of three kinds (bring, open, be there) and are drawn anew; no chains, no story.
- One harbour office instead of traders with trust. No insurance, no wear, no keys. The store fills up plates by itself.
- The cutter is a fishing boat somebody has given away, not a coast guard ship.
- The store is kept on the device. Nothing in it is worth money, nothing in it leaves this mode except experience and match credits, which have a ceiling (400 credits a raid from goods).

**Before the mode can be public**: section I (store and settlement on a server), other people in the same raid, crews.
