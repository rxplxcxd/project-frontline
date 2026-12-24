# Map production tracker

The owner wants **ten completely different maps**, each playable in about four versions (time of day,
season, era, theme), so that more than forty combinations come out of them (directive of 2026-12-23), plus
the large island for Battle Royale and Extraction. Every map has one mechanic of its own that changes how
it is played. This page says what each map is, what makes it special, and how far it is.

**Order since 2026-12-24 (core gameplay first):** every one of the ten maps gets one complete, playable version first (P1, V3 to V11
in [ROADMAP.md](ROADMAP.md)): walkable everywhere, start points, ways and cover for every mode, its mechanic, light, sound,
performance. The further versions of the table stay planned and follow later (P3, S10).

Statuses: ⬜ not started · 🔶 in progress · 🔷 built, waiting to be verified · ✅ verified · ⛔ blocked.
"Verified" means checked in the running game, by the tests and by a walk through every place
(`tools/look/walk.mjs`), not only that it compiles.

## Overview

| # | Map | Setting | What it is known for | Versions planned |
|---|---|---|---|---|
| 1 | **Blackwater** | container freighter in a storm | the big wave that sweeps the deck | Storm night ✅ · Fog at dawn ✅ · Clear dusk ✅ · Overcast day ✅ · Icebound (winter) |
| 2 | **Dead Freight** | freight rail yard in the harbour | the through train and the gantry crane | Fog at dawn ✅ · Clear dusk ✅ · Overcast day ✅ · Snowed in (night) · Steam age (1950) |
| 3 | **Deepwater** | offshore platform, two rigs and a bridge | emergency shutdown: flare, water curtains, blast doors | Flare night · Calm dawn · Gale · Decommissioned |
| 4 | **High Stakes** | casino on the Strip | lockdown: shutters fall, the vault opens | Gala night · Morning after · Grand opening 1962 · Masquerade (Halloween) |
| 5 | **Sunfall** | resort island in warm water | the tide opens and floods ways | Noon · Sunset · Monsoon night · Summer '74 |
| 6 | **Cold Storage** | polar research station and deep-freeze store | real cold, blast freezing, power failure | Polar day · Aurora night · White-out · Expedition 1958 |
| 7 | **Last Train** | underground station with arcade | trains by timetable: deadly, then a bridge | Last service · After closing · Opening day 1928 · High water |
| 8 | **Final Cut** | film studio with sets in halls | the revolving stage changes the scenery | Western · Haunted house (Halloween) · Space 2099 · Winter musical |
| 9 | **Paper Wings** | aircraft graveyard in the desert | the dust wall; the scrap crane lifts away a hull | High noon · Golden evening · Full moon · Dust season |
| 10 | **Skyhook** | high-rise under construction downtown | the tower crane carries a bridge between two towers | Morning mist · Blue hour · Thunderstorm · Finished 2042 |
| L | **Meridian Island** | 7.8 km² island | zones, parachute, the dam, the city's power | Overcast day ✅ · Clear dusk ✅ · First snow · Night |

Maps 3 to 6 were named by the owner from the start (offshore platform, casino, resort island, research
complex). Maps 7 to 10 are new proposals that fill the ten: places the first six do not have (underground,
a playful one, a desert, height). They can be exchanged before their production starts.

## Production steps

| Map | 1 Blockout | 2 Architecture | 3 Assets | 4 Light | 5 Materials | 6 Routes | 7 Mechanic | 8 Interactive | 9 Sound | 10 Performance | 11 Multiplayer | 12 Final check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Blackwater | ✅ | ✅ | 🔶 hold and cabins sparse | ✅ | ✅ | ✅ | ⬜ | ⬜ | 🔶 weather beds only | 🔷 no real phones yet | ✅ | ⬜ |
| Dead Freight | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ⬜ | ⬜ | 🔶 weather beds only | 🔷 no real phones yet | ✅ | ⬜ |
| Deepwater | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| High Stakes | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Sunfall | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Cold Storage | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Last Train | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Final Cut | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Paper Wings | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Skyhook | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ | ⬜ |
| Meridian Island | ✅ | 🔶 flat facades | 🔶 trees, bare ground | ✅ | 🔶 | ✅ | ⬜ zones | ⬜ | ⬜ | 🔶 crashes on phones (stage B) | ⬜ | ⬜ |

## What every map needs first (shared work)

1. **Map machinery** in game-core, decided by the server and the same for everybody: moving parts (train,
   crane load, shutters, lifts, doors, revolving stage), water levels, hazards with a warning, light and
   weather states, panels that can be used. A timetable makes them learnable; panels let players trigger
   them early. Bots know what is coming (blocked ways, danger) through the same data.
2. **Versions**: a version is light, sky, weather, materials and dressing of the same map. Dressing layers
   (snow on everything open to the sky, holiday decoration, another era's signs and vehicles) must not move
   solid cover, so that routes and balance stay checked once per map.
3. **Sound identity**: every map says how its rooms answer (hall, tunnel, open sea) and what is heard where.
4. Checks: flow audit, walk through every place in every version, navigation of bots, memory and frame rate.

## Concepts

### 1 Blackwater
Diverted freighter off Cape Varden. Three lanes: open deck, container canyon, flooded hold.
**Mechanic:** about every two minutes the ship's horn sounds twice; ten seconds later a sea breaks over the
foredeck and rolls aft. In the open it knocks people off their line and drowns every sound; behind cover
nothing happens. Afterwards the hold stands half a metre deeper for half a minute: slower, louder.
**Interactive:** the ballast panel in the engine room pumps the hold dry; hatch 3 can be opened from the
bridge and gives a way down in the middle of the deck. **Storm:** stronger rain in gusts, spray over the
rail, waves with foam, lights that swing. **Sound:** hull groaning, water under the plates, wind in the rigging.

### 2 Dead Freight
Freight yard in the harbour. **Mechanic:** a through train on the main track by timetable: signals and bell,
then half a minute of a moving wall with open boxcars and flat wagons to jump on; it cuts the yard in two
and hides anyone who runs beside it. **Interactive:** the lever in the signal box holds the train back or
lets it come; the gantry crane carries a container between two places and closes one lane while it opens
another. **Sound:** couplings, brakes, distant port, dogs, radio in the signal box.

### 3 Deepwater
Two rigs over open sea with a covered bridge, a process module, living quarters, a helideck and a splash
deck close to the waves. **Mechanic:** emergency shutdown: warning lights, then the flare burns high and
lights the whole platform, water curtains hide sight lines in the process module and the blast doors of the
bridge close; half a minute later all of it ends. **Interactive:** control room (start a shutdown), pedestal
crane with a man basket between the rigs. **Look:** maritime industrial plant: pipe racks, vessels, valves,
gratings with the sea below. **Sound:** pumps, flare, wind through gratings, waves against the legs.

### 4 High Stakes
Casino with gaming hall under a glass dome, hotel lobby, VIP floor, kitchen and staff corridors, count room
and vault, roof terrace. **Mechanic:** lockdown: an alarm drops shutters over two of the hall's entrances
and stops the lifts, the light changes to emergency red and white, and in exchange the staff corridor and
the vault stand open. **Interactive:** keycard at the security desk (opens the count room short cut), lifts,
roulette and slot machines that answer when used. **Look:** warm brass, dark wood, patterned carpet, marble:
nothing industrial. **Sound:** machines, distant band, hushed VIP floor.

### 5 Sunfall
Resort on a tropical island: beach, bungalows on stilts, pool terrace, hotel wing, jetty, sea cave, mangroves.
**Mechanic:** the tide rises and falls 1.4 m in about five minutes, with a tide clock on the lifeguard tower.
Low water opens the sandbank, the way under the jetty and the sea cave; high water floods them, and boats
that lay on the sand float and turn. **Interactive:** sluice of the marina. **Sound:** surf, palms, insects;
bamboo and thatch swallow sound, the cave echoes.

### 6 Cold Storage
Polar research station with a deep-freeze store for samples: labs, generator hall, ice tunnel, vehicle bay,
radome. **Mechanic:** cold is real here (body temperature of weapon handling): outside (about −28 °C) and in the store
hands begin to shake after a while, warm rooms and heaters help. The rules exist since 0.14.0: `MapVariant.air` and `Zone.air` in °C,
`MapDef.heat` for stoves and heaters. The store blast-freezes by timetable: fog
to the knees, then to the eyes. **Interactive:** generator panel: power failure, dark rooms with emergency
light, doors stay open. **Look:** white and blue outside, orange modules, frosted steel. **Sound:** muffled by
snow, cracking ice, ventilation.

### 7 Last Train
Underground station: two platforms, mezzanine with shops, street entrance, service tunnels, breaker room.
**Mechanic:** trains by the board above the platform: air pushed out of the tunnel, lights, a deadly train;
then it stands for fifteen seconds with open doors and is a way across the tracks. **Interactive:** breaker
panel (dark, trains stop), shop shutters. **Sound:** tile echo, announcement gong, rails singing before a train.

### 8 Final Cut
Film studio: two halls with sets, a street of house fronts with nothing behind them, prop store, water tank,
canteen. **Mechanic:** a bell and the red light, then the revolving stage turns a quarter: sets change
places, sight lines turn with them, the hall doors roll open. **Interactive:** the director's desk calls the
next scene; wind machine, rain rig, spotlights. The four versions are four productions with their own sets
and light. The playful one of the ten. **Sound:** dead, padded hall inside the sets, big hall behind them.

### 9 Paper Wings
Aircraft graveyard in the desert: airliners without engines, cut hulls as corridors, wings as roofs, a
stripping hall, a small tower. **Mechanic:** a dust wall is seen coming from far away and then takes the
sight down to ten metres for half a minute. The scrap crane takes a hull section away and puts it down
elsewhere: one lane closes, one opens. **Interactive:** engine test stand: a blast that pushes along one lane.
**Look:** ochre ground, bleached aluminium, hard sun. **Sound:** dry air, flapping sheets, hollow hulls.

### 10 Skyhook
High-rise under construction and its finished neighbour, twelve to eighteen floors above the street. Raw
concrete floors, formwork, hoist, scaffolding, a roof garden. **Mechanic:** the tower crane swings a steel
deck between two docks; docked it is a bridge between the towers, and it can be ridden. **Interactive:** crane
radio (calls the deck), site hoist between floors. Gusts push near open edges. **Sound:** wind, city far below,
sheeting, the crane's motor.

### L Meridian Island
See [MERIDIAN_ISLAND_MAP_BIBLE.md](MERIDIAN_ISLAND_MAP_BIBLE.md). **Mechanics:** zones, jump and parachute; the
dam can be opened and changes the river; the power station switches the city's lights.
