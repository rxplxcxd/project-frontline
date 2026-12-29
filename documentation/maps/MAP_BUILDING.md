# Map Building: MapBuilder, Archetypes, Collision Profiles, Validation

Source: `packages/game-core/src/maps/types.ts` (MapBuilder), `collisionProfiles.ts`,
`maps/validate.ts`. Client rendering: `apps/game-client/src/engine/mapRenderer.ts`.

Maps are code: a `build*()` function drives a `MapBuilder` that emits axis-aligned boxes (visual and
collision at once), container placements, props, lights, spawns, zones and non-solid volumes. The
same `MapDef` feeds the server, the client's prediction, bots and nav generation, so what you see
and what collides cannot drift apart except where a box is marked visual-only (`noCollide`) or
invisible-but-solid (`'invisible'`).

## Building blocks

| Method | What it makes |
|---|---|
| `box`, `cbox` | One box: visual material, surface material (sound/impacts), flags, extras (`noCollide`, `far`, `uv`, `profile`, `hp`) |
| `wallX`, `wallZ` | A wall with rectangular openings (doors, windows) |
| `slab` | A floor with holes (stairwells); boxes get the `walkable` profile |
| `stairs` | Open grating or solid flights; treads flush with the lower floor are skipped (z-fighting) |
| `rail` | Visual posts + rails; collision is a separate decision |
| `container` | One ISO container of an **archetype** (below) |
| `containerStack` | Containers on one footprint, archetype per level, alternate facing |
| `ladder` | Climb volume against a wall + visual rails and rungs |
| `zipline` | Cable between two anchors (cable height); riders hang 2.05 m below |
| `trigger` | Named non-solid volume read by modes (extraction points, loot rooms, zone edges) |
| `destructible` | Box with hit points; disappears for everyone when destroyed |
| `prop`, `light`, `spawn`, `zone` | Placed models, light sources, spawn points, audio/minimap zones |

### Container archetypes

| Kind | Collision | Model | Use |
|---|---|---|---|
| `closed` | one penetrable block | `c20` / `c40` (doors shut) | Cover, stacks, walls of the canyon |
| `tunnel` | floor, roof, two side walls | `c20_open` / `c40_open` (doors open at both ends) | Walk-through lanes |
| `room` | floor, roof, two sides, blind end | `c20_room` / `c40_room` (doors open at one end) | Dead-end hides, loot rooms |

A `room` container's doors face −x in the world (+x when `flip`). Blender authors the doors at +X;
the glTF import mirrors X into Babylon's left-handed space. This was found by rendering, not
assumed (`documentation/quality/container-room.jpg`).

## Machines: what moves and carries people

`machines` of a `MapDef` (`packages/game-core/src/machines.ts`). Everything that moves is a table; where it is follows from the clock of the match and two
numbers of state that the server sends, so every player sees the same without the parts being sent.

| Kind | What it is | Table |
|---|---|---|
| `train` | cars one behind the other on one of several straight tracks, by timetable; runs over people | `cars`, `tracks`, `first`, `every`, `warn`, `speed`, `yard` |
| `shuttle` | goes from place to place and stays there: `door`, `lift` or `crane` (up, over, down; waits for people) | `stops`, `speed`, `up`, `cycle`, `back` |
| `storm` | a ship in heavy weather: waves by timetable, the push, the list, water in the hold, cargo that breaks loose (`storm.ts`); in calm weather only a wake | `first`, `every`, `warn`, `from`, `to`, `speed`, `push`, `lean`, `hold`, `cargo` |
| `controls` | levers, desks, buttons of either: hold for so many seconds | `at`, `reach`, `secs` |

- **A part is built like a piece of map** (`part((p) => …)`: boxes, containers, props) around its own middle.
- **People ride**: feet stay on the boards, jumps keep the speed, one gets up onto it and off it. Online every input carries its own time; the server puts the
  machine where the player saw it for that one step, at most 0.25 s back.
- **Bots** know the timetable: they keep off a track when a train is due, use levers, and find ways round a load that was set down.
- **Pictures, sounds, prompts, small map** come from the same table (`engine/world/movers.ts`, `game/works.ts`); a new machine needs a model and its sounds only.
- **Floors on the small map**: `storeys: [height, …]` in the map's definition lists the floor heights; the small map then cuts each one 1.4 m up and shows the one the player is on. Without it the map is seen from above.
- Water that floods a room is a table too (`storm`, `hold`): how deep it stands anywhere follows from the clock.

| Kind (Deepwater, `rig.ts`) | What it is | Table |
|---|---|---|
| `flare` | a light over the whole map by timetable: warned, climbs, burns, sinks | `from`, `wind`, `first`, `every` |
| `power` | lamps of the whole map go out and come back; emergency lights stay | `again`, `back` |
| `bridge` | two halves that are solid until they are blown; once in a match, not in modes with a goal on it | `halves`, `warn`, `both` |
| `vent` | clouds nobody sees through, for a time, then a rest | `what`, `at`, `lasts`, `rest` |

| Kind (High Stakes, `house.ts`) | What it is | Table |
|---|---|---|
| `house` | a building with moods: open, suspicion, lockdown, all clear; shutters that hang half down or fall, doors that open instead, another light, music that stops; a desk that changes it | `open`, `suspect`, `lock`, `clear`, `rest`, `doors`, `controls` |

| Kind (Sunfall, `tide.ts`) | What it is | Table |
|---|---|---|
| `tide` | the height of the sea by timetable: high, falling, low, rising; a sluice that holds it; boats that lie or float | `high`, `low`, `secs`, `start`, `hold`, `floats` |

- **A ground of its own** for an arena (`ground`): a heightfield for beach and sea bed under the boxes. People walk on it, bots plan over it, light is thrown back by it (`world/shore.ts` draws it, the light on it comes from the
  probes). `around: 'shore'` lets the sea run on beyond its edge.
- **A model for all boxes of one material** (`SCULPTED` in `mapRenderer.ts`): Sunfall's rock is boxes to walk on and shoot at, and one carved stone to look at. `tools/world/rock.ts` hands the boxes to the generator; no corner of the model
  may stand out from them by more than a hand. The game mirrors Blender's x: a model made from map coordinates has to turn it round first.
- **Leaves** are bent cards with a painted twig (`blender/generators/leafcards.py`), not spheres and not single leaves.
- **Rooms next to white sand** need `fill` in `tools/light/look.json`: an eye sees into the shade where a camera sees black.

- **`low`** of a map names places one goes through ducking: bots plan ways through them and duck there.
- **`fixed`** on a box: nothing destroys it. For the last way between two halves of a map.
- **What lies on something that vanishes** goes with it (`ledge`, `gone` in `machines.ts`): goals are found again at the edge.

## Collision profiles

Every collidable thing belongs to one of ten profiles. The table is data
(`COLLISION_PROFILES`); the validator checks that boxes carry the flags their profile requires.

| Profile | Stored as | Blocks movement | Stops bullets | Notes |
|---|---|---|---|---|
| static | map box | yes | yes | Default |
| walkable | map box | yes | yes | Floors, slabs, treads (nav nodes) |
| movable_prop | client physics | no | no | Cosmetic Havok bodies, never authoritative |
| vehicle | `CollisionWorld.dynamic` | yes | penetrable | For the Battle Royale vehicles; moved by the vehicle sim |
| character | hitboxes | no (players pass) | yes | Capsule + head/torso/legs |
| destructible | map box + `hp` | yes, until destroyed | penetrable | Shots damage it; `destroy` event; late joiners get the list in `welcome` |
| trigger | volume | no | no | Read by modes |
| climbable | map box + `CLIMBABLE` | yes | yes | Mantle reaches 3.2 m instead of 2.2 m |
| ladder | volume | no | no | Toward the wall climbs, away descends, jump lets go |
| zipline | volume | no | no | Jump under the cable to grab, rides toward the end you face, crouch drops |

Runtime destruction is kept in the `CollisionWorld` (`disable`), not as a flag on the box: map
definitions are cached and shared by every match in the process, so mutating a box would leak a
destroyed crate into the next match (a unit test guards this).

## Validation (`validateMap`)

Run on every playable map by `tests/unit/world-features.test.ts`; **errors fail the build**.

| Code | Severity | Check |
|---|---|---|
| box-nan, box-degenerate | error | Non-finite or thinner than 4 mm |
| box-outside | warning | Collidable box more than 40 m past the bounds |
| profile-flags, profile-store, destructible-hp | error | Box flags contradict the profile; destructible without hp |
| container-length | error | Not 20 ft or 40 ft |
| container-floating | error | Nothing under the footprint within 6 cm (ground or another container's roof) |
| container-overlap | error | Two containers intersect by more than 5 cm on every axis |
| spawn-blocked, spawn-no-ground | error | Standing capsule intersects geometry; no floor within 0.35 m |
| prop-floating, prop-buried | warning | Ground props more than 12 cm off the surface (hanging fixtures exempt) |
| ladder-no-floor, ladder-blocked, ladder-no-top | error | Bottom not on a floor; climber's capsule hits something; top does not lead onto a platform |
| zip-short, zip-blocked | error | Under 5 m; rider's body hits geometry along the cable |
| trigger-unnamed | error | Trigger without id |
| machine-blocked | error | A train, lift or load goes through something solid on its way |
| machine-control | error | Nobody can stand within reach of a lever or desk |
| z-fight | warning | Differently textured coplanar same-facing faces (bottom faces ignored); count bounded in tests |

Current results: Blackwater 0 errors, 25 z-fight pairs; Dead Freight 0 errors, 24 z-fight pairs.
While placing the new Dead Freight features the validator caught three real mistakes before any
playtest: a destructible crate on an FFA spawn, a ladder whose top missed the signal-box roof by
10 cm, and a ladder whose bottom overlapped a sleeper stack.
