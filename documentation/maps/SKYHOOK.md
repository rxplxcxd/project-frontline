# Skyhook: high above the city

Map 10 · ▶ built with 0.33.0; what is still open stands below. Standard: [MAP_BIBLE](../MAP_BIBLE.md). **The tower crane is only a silhouette** with a lamp: it carries nothing.

**What breaks:** Partitions, hoardings, formwork, the penthouse with its roof, panes and rails break; slabs, columns and cores carry the tower and stay. Where a rope to ride goes out or comes in there is a gap in the rail.

## 1. Story and identity
**Meridian One**, 58 storeys, fifty of them finished on paper. Money has gone missing between floors 41 and 44. Those who come to look for it are 200 m above the street.
**Feels like:** knees going soft. Edges without rails, a city under one's feet, wind that wants something.
**From the references:** a tower wrapped in scaffolding with warm light deep inside against a dusk city and coast; window cleaners in a gondola before blue glass, seen from the side with the whole city mirrored; bare top floor with columns and rebar against the sun.

## 2. Plan
Two towers 14 m apart, floors 41 to 44 of **North** (raw concrete, scaffolding) and 41 to 43 of **South** (glazed, half furnished), plus roof garden. Each floor 34 × 30 m. Between them: fixed scaffold bridge (42), cable duct (41), and what the façade brings. Teams: hoist landing (North 41), lobby lift (South 41). Domination: floor 43 North, bridge, roof garden.

## 3. Main mechanic: the façade lives
**Two mast lifts** outside, one on each tower: 4 floors, 3 s a floor, called and sent with a button; open cage, 6 people.
**Three gondolas** (façade platforms, 4.5 × 0.9 m) hang on ropes from the roof and travel by plan along the façades, holding for 8 s at marked places: a door in the glass, a gap in the scaffold, the other tower. One can ride on them, send them on (lever, 1 s), and get in through windows.

| Gondola | Course | Makes |
|---|---|---|
| Red | North east face, floors 41–44 | outer way up |
| Yellow | from North to South and back along a rope, 22 s | **a bridge for 8 s at each end** |
| Blue | South west face with the window cleaners | hidden door behind the advertising banner |

**Gusts**: every 70 s, told 6 s before by flapping sheets and a rising howl; 5 s long, from a direction one can see. On open floors a push of up to 2.2 m/s towards the edge (nothing for those who crouch, lie or stand behind something); **gondolas swing** up to 1.4 m, then have to be brought back to their place with the lever, or settle after 12 s. Aiming aboard follows the swing:
camera, weapon and shot swing together.
**Falling:** nets below floors 42 and 41 catch on two sides of each tower (climb back in 4 s); elsewhere it is the end. No fall without an own step or a gust that was announced.

### As built (0.33.0)
Rules in `packages/game-core/src/facade.ts` (machines of the map kit: `platform` and `gust`), map in `maps/skyhook.ts`, models from `blender/generators/skyhook.py`, sounds from `tools/audio/facade.json`, words and sounds in `game/facadeWorks.ts`,
the town in `engine/world/cityView.ts`, ropes, sheets, cleaners and pigeons in `engine/world/facadeView.ts` and `pigeons.ts`.

| What | How it is |
|---|---|
| **Towers** | west raw, east with glass; each 28 x 26 m, 16 m apart, floors 41 to 44, 3.8 m a floor; a core with stairs and a ladder shaft in each |
| **Hoists** (one a tower) | 1.9 m/s, 5 s at each floor; called or sent on in 0.6 s |
| **Gondolas** | red and blue outside, 1.1 m/s, 8 s a floor; yellow across the gap on 43, 1.9 m/s; they swing in a gust |
| **Gates** | before every place where one gets on: open only while it stands there |
| **Gusts** | first at 38 s, then every 70 s from another side: 6 s of warning, 5 s of wind that pushes whoever stands up straight outside with 2.2 m/s |
| **Nets** | 2.4 m under 41 along the gap, with ladders back up |
| **Across** | bridge of scaffolding on 42, cable duct on 41, yellow gondola on 43, two ropes from 44 down to 43 |

**Changed against the plan**
- The towers stand west and east instead of north and south, and nearer to each other. Points in Domination: raw floor on 43, bridge, show flat on 43.
- Not built: rubbish chute, sheets to cut loose, boards that break, the crawl space at 42½, a worker's voice on the radio.
- Three settings: *Fog Dawn*, *Golden Evening*, *Night Rain*. *Finished 2042* belongs to P3.

## 4. Things to use and other ways
Scaffold round the outside, 70 cm · stairs in each core · hoist shaft, reached through a maintenance flap, with ladder · **glass panes** of South: shot out they open lines of sight and doors to the gondola; wind comes in · tarpaulins that can be cut loose · floor openings with boards that break · site radio: calls the yellow gondola · debris chute, one way down three floors, a rumble everybody hears · concrete pump: 10 s of noise.

## 5. Secrets
The unfinished **penthouse** on 44, fully furnished behind plaster boards · the façade platform behind the advertising · a technician's room with a view over the whole city, each other map of the series can be found with the telescope · the scaffolders' **casino**: cable drum as roulette table, crates, an old radio; the takings are in a helmet · 42½: a crawl space between two slabs.

## 6. People, animals, vehicles
**Window cleaners**, two on the blue gondola and one far away on South: simple, repeated movements, wiping, dipping, sliding on; they duck at shots and explosions; if their platform is damaged they can lose their balance and fall, with simplified physics. **No points, no XP, no statistic, no marks**, and no reward of any kind. Pigeons on girders that burst into flight at shots. A forklift with a lamp going to and fro behind a fence,
the public lift of South that runs by itself, a loose scaffold plate that beats in the wind, a banner that tears free and flutters over the abyss. City traffic, a helicopter, far trains.

## 7. Sound
Wind first: round edges, in pipes, through mesh; the city as a hum with single horns; sheeting; ropes and pulleys; the lift's rack; steps on boards, steel, raw concrete. South inside suddenly quiet, until a pane is gone. **Find** CC0: high wind, flapping plastic, site hoist, distant city.

## 8. Versions
**Morning Mist** (first): the city hidden under a white sea, only roofs show · **Blue Hour**: windows and streets lit, work lamps · **Thunderstorm**: rain from the side, lightning that shows both towers, thunder with the right delay, gusts every 40 s, gondolas swing all the time, wet edges · **Finished 2042**: the same floors as offices and sky garden: cleaning robots on rails take the place of the gondolas, glass bridge, plants, no loose edges but panes that can be broken.

## 9. Zombies: "Top Floor"
Good with special care. The loop is vertical: stairs North 41 → 43 → scaffold bridge → South 43 → stairs → 41 → cable duct → North (184 m), floor loop round each core (60 m). Those who fall come back through the hoist shaft; players who fall into a net climb back, others count as down and are revived at the lift by their team. More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.10.

## 10. Assets
**Have:** scaffold, toolboxes, cement bags and pallets, cable reels, bricks, generators, barriers, cones, site transformer, workbenches, excavator (backdrop), office furniture, planters. **Find:** site hoist, concrete pump, rebar, formwork, pigeons. **Build:** gondola, mast lift, façade and slab modules for the destruction system. City: the backdrop of Port Meridian as distant boxes with lit windows, photographs of our own island town for it.

## 11. Performance and online
Lifts and gondolas: position from plan, clock, lever; swing from gust time and a damped formula, no physics, equal for all. People aboard are sent in the platform's axes (as in Last Train). Gust: a push in the shared movement code. City: one drawn layer in three distances, no single buildings. Window cleaners: level 1 with one shared fact (their platform was hit).

## 12. Finished when
Common list, and: aiming at a target on another swinging gondola is exact at 30, 60 and 120 pictures (handling test on a moving platform) · 200 passages of the yellow gondola with bots, no fall that was not their own mistake · the results show no points for window cleaners in any mode · a setting "less sway" halves every movement of the picture without changing where shots go.
