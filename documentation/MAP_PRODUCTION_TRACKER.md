# Map production tracker

The owner wants **ten completely different maps**, each playable in about four versions (time of day,
season, era, theme), so that more than forty combinations come out of them (directive of 2026-12-23), plus
the large island for Battle Royale and Extraction. Every map has one mechanic of its own that changes how
it is played. This page says what each map is, what makes it special, and how far it is.

**Order since 2026-12-24 (core gameplay first):** every one of the ten maps gets one complete, playable version first (P1, V3 to V11
in [ROADMAP.md](ROADMAP.md)): walkable everywhere, start points, ways and cover for every mode, its mechanic, light, sound,
performance. The further versions of the table stay planned and follow later (P3, S10), each with real models of its own time ([ERA_MODELS](ERA_MODELS.md)).

Statuses, on the scale of [TEST_STRATEGY.md](TEST_STRATEGY.md): ⬜ not begun · 📝 conceived · 🔶 in part · 🔷 technically tested, not yet checked where it matters · ✅ checked in the running
game. 📱 (verified on real hardware) has nobody earned yet. ✅ means checked in the running game, by the tests and by a walk through every place
(`tools/look/walk.mjs`), not only that it compiles.

## Overview

| # | Map | Setting | What it is known for | Versions planned |
|---|---|---|---|---|
| 1 | **Blackwater** | container freighter in a storm | the ship lists: wave, loose cargo, water in the hold, ballast | Storm night ✅ · Clear night ✅ · Fog at dawn ✅ · Clear dusk ✅ · Overcast day ✅ · Icebound (winter) |
| 2 | **Dead Freight** | freight rail yard in the harbour | shunting: trains by timetable, points, and the only container crane | Clear night ✅ · Fog at dawn ✅ · Clear dusk ✅ · Overcast day ✅ · Snowed in (night) · Steam age (1950) |
| 3 | **Deepwater** | offshore platform, two rigs and a bridge | fire water, power, flare; the bridge can be severed | Flare night ✅ · Calm dawn ✅ · Gale ✅ · Decommissioned |
| 4 | **High Stakes** | casino on the Strip | lockdown: shutters fall, the vault opens; jackpot, chandelier, balconies | Gala night ✅ · Golden hour ✅ · Neon rain ✅ · Morning after · Grand opening 1962 · Masquerade (Halloween) |
| 5 | **Sunfall** | resort island in warm water | the tide, 1.4 m in five minutes | Noon ✅ · Sunset ✅ · Monsoon night ✅ · Summer '74 |
| 6 | **Cold Storage** | polar research station and deep-freeze store | thermal network: two of three loops warm; freeze cycle | Polar day ✅ · Aurora night ✅ · White-out ✅ · Expedition 1958 |
| 7 | **Last Train** | underground station with arcade | the train one rides from one platform to the other, fighting inside | Last service ✅ · After closing ✅ · Opening day 1928 · High water |
| 8 | **Final Cut** | film studio with sets in halls | the next take: the stage turns, another set | Western ✅ · Haunted house (Halloween) · Space 2099 · Winter musical |
| 9 | **Paper Wings** | aircraft graveyard in the desert | dust front and the engine test stand (no crane) | High noon · Golden evening · Full moon · Dust season |
| 10 | **Skyhook** | high-rise under construction downtown | mast lifts, swinging gondolas, gusts (no crane mechanic) | Morning mist · Blue hour · Thunderstorm · Finished 2042 |
| L | **Meridian Island** | 7.8 km² island | zones, parachute, the dam, the city's power | Overcast day ✅ · Clear dusk ✅ · First snow · Night |

Maps 3 to 6 were named by the owner from the start (offshore platform, casino, resort island, research
complex). Maps 7 to 10 were proposals; the owner took them over and shaped all ten in the world bible of 25 December 2026.

## Production steps

| Map | 1 Blockout | 2 Architecture | 3 Assets | 4 Light | 5 Materials | 6 Routes | 7 Mechanic | 8 Interactive | 9 Sound | 10 Performance | 11 Multiplayer | 12 Final check |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Blackwater | ✅ | ✅ | 🔶 hold and cabins sparse | ✅ | ✅ | ✅ | ✅ wave, list, loose cargo, water in the hold, pumps | 📝 | 🔶 beds, bell, hull, wave and water; no people | 🔷 no real phones yet | ✅ | ⬜ |
| Dead Freight | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ trains, points, crane | 📝 | 🔶 beds, trains and crane; no people | 🔷 no real phones yet | ✅ | ⬜ |
| Deepwater | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ flare, generator, mist, steam, bridge, raft | 📝 | 🔶 machines, sea; no people | 🔷 no real phones yet | ✅ | ⬜ |
| High Stakes | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ lockdown, vault, jackpots, chandelier, linen chute | 📝 | 🔶 piano, bells, machines; no people | 🔷 no real phones yet | ✅ | ⬜ |
| Sunfall | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ tide, wading and swimming, sluice, floating boats | 📝 | 🔶 sea, birds, cicadas, sluice; no people | 🔷 no real phones yet | ✅ | ⬜ |
| Cold Storage | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ three loops, freeze cycle, doors, generator, drill, racks | 📝 | 🔶 ice, valves, doors, compressors; no voice | 🔷 no real phones yet | ✅ | ⬜ |
| Last Train | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ train, signal | 📝 | 🔶 train, doors, gong, hum, tunnel; no voice | 🔷 no real phones yet | ✅ | ⬜ |
| Final Cut | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ revolving stage, fog, snow | 📝 | 🔶 stage, bell, machines; no voice | 🔷 no real phones yet | ✅ | ⬜ |
| Paper Wings | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ engine, dust front | 📝 | 🔶 engine, wind, sand; no voice | 🔷 no real phones yet | ✅ | ⬜ |
| Skyhook | ✅ | ✅ | 🔶 | ✅ | ✅ | ✅ | ✅ hoists, gondolas, gusts | 📝 | 🔶 hoists, wind, sheets, pigeons; no voice | 🔷 no real phones yet | ✅ | ⬜ |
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

The full concept of each map (story, plan, mechanic, ways, secrets, animals, sound, versions, zombies, assets, performance, what "finished" means) has a document of its own, all listed in the
[MAP_BIBLE](MAP_BIBLE.md): [Blackwater](maps/BLACKWATER.md) · [Dead Freight](maps/DEAD_FREIGHT.md) · [Deepwater](maps/DEEPWATER.md) · [High Stakes](maps/HIGH_STAKES.md) · [Sunfall](maps/SUNFALL.md) · [Cold Storage](maps/COLD_STORAGE.md) ·
[Last Train](maps/LAST_TRAIN.md) · [Final Cut](maps/FINAL_CUT.md) · [Paper Wings](maps/PAPER_WINGS.md) · [Skyhook](maps/SKYHOOK.md) · [Meridian Island](MERIDIAN_ISLAND_MAP_BIBLE.md) section 10.
