# Map bible

The binding design standard for the ten maps and the island (owner's World Bible directive of 25 December 2026). Each map has a
document of its own with the same twelve sections; how far each one is built stands in
[MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md). Everything here is **conceived** 📝 unless a line says otherwise.

> A map is not a backdrop with a special event. It is a place one gets to know: shortcuts, timetables, secrets, things to use and things to
> fear. Whoever hears ten seconds of a map with closed eyes should know where they are.

| # | Map | Main mechanic, used by no other map | Document |
|---|---|---|---|
| 1 | Blackwater | the ship lists; ballast fights the sea | [maps/BLACKWATER.md](maps/BLACKWATER.md) |
| 2 | Dead Freight | shunting: trains by timetable, points, **the only container crane** | [maps/DEAD_FREIGHT.md](maps/DEAD_FREIGHT.md) |
| 3 | Deepwater | darkness, lamps and the red flare; a bridge that can be severed | [maps/DEEPWATER.md](maps/DEEPWATER.md) |
| 4 | High Stakes | the house has four states of security | [maps/HIGH_STAKES.md](maps/HIGH_STAKES.md) |
| 5 | Sunfall | the tide | [maps/SUNFALL.md](maps/SUNFALL.md) |
| 6 | Cold Storage | heat is a resource one can send somewhere | [maps/COLD_STORAGE.md](maps/COLD_STORAGE.md) |
| 7 | Last Train | a metro one rides, from one platform to another | [maps/LAST_TRAIN.md](maps/LAST_TRAIN.md) |
| 8 | Final Cut | the next take: the stage turns, the set changes | [maps/FINAL_CUT.md](maps/FINAL_CUT.md) |
| 9 | Paper Wings | the dust front and the engine on the test stand | [maps/PAPER_WINGS.md](maps/PAPER_WINGS.md) |
| 10 | Skyhook | the living façade: mast lifts and swinging gondolas | [maps/SKYHOOK.md](maps/SKYHOOK.md) |
| L | Meridian Island | several zones, each with a life of its own | [MERIDIAN_ISLAND_MAP_BIBLE.md](MERIDIAN_ISLAND_MAP_BIBLE.md) section 9 |

## 1. What every map must have

1. **One main mechanic** no other map repeats, not even in disguise. Deepwater, Skyhook and the port of the island have cranes to look
   at; none of them moves anything one can stand on, hide behind or be blocked by.
2. **At least three further things to use**, each with an effect on play.
3. **At least three alternative ways or hidden places** that are worth knowing: shorter, quieter, higher or safer, and each with a price.
4. **A background that lives**: people at work, animals, vehicles, machines.
5. **A sound of its own** from real CC0 recordings. Where a recording is asked for, no synthesizer stands in for it.
6. **Versions that are places of their own time**: another era changes models, signs, vehicles, tools, light *and* sound, not the colours alone.
7. **Room for zombies**, checked when the layout is drawn (section 3).
8. **Proof**: frame rate, memory and the same world for everybody, measured before it counts as finished.
9. **Night is night.** A version that plays at night, and every map in the zombies mode, is nearly black away from the lamps: moon and stars
   above, light only from lamps, screens, fire, muzzles and explosions, never a day dyed blue. So the lamps are part of the layout: a lit way,
   a dark way beside it, and no place where one must fight without any light near. Rules and figures: [LIGHT_AND_MATERIALS.md](LIGHT_AND_MATERIALS.md), "Night".

A version of a map in **another time** is furnished with real models of exactly that time and nothing modern; its theme goes through everything on it: [ERA_MODELS](ERA_MODELS.md).

## 2. Three levels of a living world

| Level | Examples | Decided by | Sent over the line |
|---|---|---|---|
| **1 Backdrop** | gulls, distant traffic, people working far off, ships | each device by itself from the seed of the match and its clock | nothing |
| **2 Things to use** | doors, levers, lifts, test stand, jackpot, window cleaners' gondola | the server; the player asks, the server answers | one event with a time |
| **3 Events that decide** | wave, tide, flare, severed bridge, freeze, turning stage, lockdown | the server, on a timetable everybody can learn | state and starting time; late joiners get both |

Everything of level 2 and 3 is a function of *state and time*: `where(part, clock)`. Client, server and bots work out the same place of a lift
from the same number; nothing is simulated twice. The kit for it is V3 in the [roadmap](ROADMAP.md).

**Rules for level 3.** Announced twice, for ears and eyes, at least five seconds before. Never kills without warning, never closes the last way
out, never decides a match by chance. A part that moves pushes people aside or carries them; if it cannot, it stops. Each event can be switched
off for modes that need it.

## 3. Zombie standard

- **A loop** at least 60 m long and 3 m wide that never closes, on every connected part of the map, plus a shorter one inside it.
- **No room with a single way out**, apart from reward rooms that say so.
- **Choke points one can hold for a while**: 2 to 3 m wide, always with a way at the back; nowhere are players out of reach.
- **Spawn zones** out of sight: at least 12 m of walking away from every player, never behind somebody in the same room, with a sound
  before anything appears.
- **The map's mechanic works**, for and against the players.
- **Navigation follows every change** within one second; whoever stands where a way has closed is led out, not stuck.
- **Room for numbers**: 100 infected at once is the aim for Night Watch, doors at least 1.4 m wide, 14 to 22 entrances for them ([horde](NIGHT_WATCH_HORDE_ARCHITECTURE.md) D, E).

Suitability as the owner's directive sees it: very good for Blackwater, Dead Freight, High Stakes, Sunfall, Cold Storage, Last Train and Final Cut; good with
extra care for Deepwater (each platform needs its own loop), Paper Wings (hangars and hulls, not the open desert) and Skyhook (a vertical loop, falls
must not strand anybody).

## 4. Budgets

| | Phone | Computer |
|---|---|---|
| Triangles in view | 350,000 | 1,200,000 |
| Draw calls | 180 | 450 |
| Memory of the page with the map loaded | under 900 MB | under 1.8 GB |
| Lights that follow things | 6 | 12 |
| People of level 1 | 8, without collision, 15 pictures a second beyond 25 m | 20 |
| Moving parts one can stand on | 8 at once | 8 at once |
| Download of a map beyond what is shared | 12 MB | 25 MB |

These are targets for building, not measurements. The two arenas of today are measured in [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md).

## 5. Where things come from

Order of search: **our own accepted library** (1,608 models, 1,438 of them CC0) → Poly Haven → ambientCG (materials) → Kenney → other CC0 sources
(3dassets.dev, OpenGameArt pages under CC0 alone, mint.gg) → own work in Blender, only when nothing suitable exists. New maps take **CC0 only**; the CC BY
models we have stay. Freesound: only recordings marked CC0, each checked by itself; its address is not among those this environment may reach, so it needs
the owner's permission first.
Every download passes the licence check of [ASSET_PIPELINE.md](ASSET_PIPELINE.md). No real names, brands, slot machine titles, airlines or film titles.

In the documents: **have** = accepted and in the library · **find** = to be looked for, CC0 · **build** = nothing suitable to be expected, own model.

## 6. When a map is finished

The same list for all; each document adds its own points.

- [ ] Walked through in every version, every place photographed (`tools/look/walk.mjs`), no flaw left open
- [ ] All modes: spawns, objectives, ways and cover checked (`MAP_FLOW_AUDIT`), bots reach every place
- [ ] Main mechanic: ten full cycles alone and with two clients over a bad line, same state on both, nobody stuck or lost
- [ ] Each further interaction and each secret found and used in the finished build, by touch, mouse and controller
- [ ] The loop walked with 24 followers while the mechanic runs
- [ ] A recording of one minute without a shot is told apart from the other maps by its sound
- [ ] Budgets of section 4 kept, measured
- [ ] Sources and licences of every asset listed
- [ ] Word reached for each point noted ([TEST_STRATEGY.md](TEST_STRATEGY.md)); 📱 only from a real device
