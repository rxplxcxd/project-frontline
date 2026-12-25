# Creative quality audit

State of 2026-12-22, build `d36a705`. Basis: 41 pictures of fixed places on all three maps
(`node tools/look/shots.mjs <map>`, places in `tools/look/places.json`), quality "PC High", plus the
HUD, menu and effect pictures made for the interface overhaul. The "before" pictures are in
[`quality/revamp/`](quality/revamp/).

**Verdict.** The game plays well and the interface now has an identity. The world does not: it looks
like a grey-box level with good furniture in it. The same five causes show up on every map, so they are
fixed as systems, not place by place.

| Cause | What it looks like | Where |
|---|---|---|
| Light has no direction and no bounce | rooms evenly grey, objects float, no dark corners, no light pools under lamps, daylight does not enter through windows | everywhere |
| Painted textures | rust as identical "cow spots", blurred stains, one wall pattern on ship, station and village house | hulls, containers, decks, wagons, island facades |
| Boxes stay boxes | tables, consoles, pillars, racks and stairs are single blocks without edges, frames or feet | Blackwater, Dead Freight, island facades |
| Sky and distance | flat grey gradient, box skyline, water without horizon haze | everywhere |
| Style break | toy trees and neon grass next to scanned furniture | island |

## 1. Strengths
- Movement, weapon handling, hit feedback and the HUD work and are tested.
- 1,603 licence-checked library models with levels of detail; furnished rooms on the island.
- Map layouts with audited routes, and collision that matches what is drawn.
- Quality profiles with sharp resolution on phones; effects system (dust, smoke, debris) ready for reuse.
- Eleven weather and time-of-day settings that change the mood of a match.

## 2. Weaknesses
- The two arenas do not use the library at all: mess hall, bridge and engine room are empty.
- No map can be recognised by its material or light; only by its layout.
- Quality differs by an order of magnitude between a chair (scan) and the wall behind it (painted).

## 3. Visual problems
| Problem | Evidence |
|---|---|
| Blood-red floors and ceilings inside the ship, black outdoor metal | `before-blackwater-crew`, `-mess`, `-hold` |
| Container walls and wagons with repeating painted spots | `before-blackwater-apron`, `before-dead-freight-tracks` |
| Shed and warehouse: pillars and racks are yellow blocks | `before-dead-freight-shed`, `-warehouse` |
| White tanks and tank wagons without texture | `before-dead-freight-fuel`, `-crossing` |
| Resort and village walls use the ship hull texture | `before-island-resort`, `-riverdale` |
| Toy trees, neon grass, no vegetation close to the ground | `before-island-forest` |
| Rooms on the island: no lamps, no window light, no skirting or door leaves | `before-island-bedroom`, `-kitchen` |
| First-person arms are blocky with a bare gap at the wrist; weapons are too dark | HUD pictures |
| Operators: smooth helmet, flat clothing, bare neck, no faction identity | HUD pictures |

## 4. Missing gameplay
Battle Royale rules, loot and inventory, vehicles, Extraction, Prop Hunt, four more arenas. They stay in
[PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md) and follow after this revamp.

## 5. Missing immersion
- Nothing reacts to bullets except dust: no breaking glass, no splintering crates, no sparks per material.
- No signs of people: no notices, tools, cables, cargo papers, food, footprints, warning signs.
- Doors are holes; lamps do not light anything visible; no puddles, no dripping, no moving parts.

## 6. Audio
Synthesised sounds, one footstep per surface, no soundscape per place, no separate volume for
environment and footsteps. Recorded CC0 packs are to replace them.

## 7. Animation
Solid base (72 clips). Missing: prone, vault, climb and slide in third person, inspection, weapon
sway when moving sideways, readable idle poses per faction.

## 8. Interface
Overhauled on 2026-12-22, see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md). Open: check on real phones.

## 9. Performance
| | Blackwater | Dead Freight | Island |
|---|---|---|---|
| Draw calls (PC High, fixed places) | 122 – 422 | 132 – 449 | 69 – 969 |
| Triangles | 77k – 356k | 31k – 293k | 143k – 1,360k |

Every chunk is lit by up to 8 lamps per pixel. Baking the lamps removes that cost, which matters most on
phones. Not known: frame rates on real devices (only software rendering here).

## 10. Creative opportunities
See the art direction below: each map gets one light idea, one material family and one story.

---

## Ranked improvements
Impact and cost from 1 (low) to 5 (high).

| Rank | Improvement | Player | Visual | Complexity | Runtime cost | Effort | Priority |
|---|---|---|---|---|---|---|---|
| 1 | Baked global illumination: sky, sun and lamps with bounce; probes for characters and props | 4 | 5 | 5 | −2 (cheaper) | 4 | CRITICAL |
| 2 | Photographed skies per weather, image-based light, matching sun, haze and grading | 3 | 5 | 3 | 1 | 2 | CRITICAL |
| 3 | Scanned materials for every surface; dirt in corners, worn edges, puddles from one shared surface shader | 3 | 5 | 4 | 2 | 4 | CRITICAL |
| 4 | Construction details for boxes: frames, beams, rails, skirting, window and door frames | 3 | 5 | 3 | 2 | 4 | CRITICAL |
| 5 | Furnish the arenas from the library, story props | 4 | 4 | 3 | 2 | 3 | CRITICAL |
| 6 | First-person arms and weapons at one quality level (weapons done in 0.11.0, hands and sleeves in 0.15.0) | 5 | 5 | 4 | 1 | 4 | CRITICAL |
| 7 | Operators: believable clothing and gear per faction | 4 | 5 | 5 | 2 | 5 | CRITICAL |
| 8 | Trees, bushes and grass from scans with distance models | 3 | 5 | 4 | 3 | 4 | CRITICAL |
| 9 | Impacts and destruction per material | 5 | 4 | 4 | 2 | 4 | HIGH |
| 10 | Island buildings: roofs, facades and materials per district | 3 | 5 | 4 | 2 | 5 | HIGH |
| 11 | Door leaves that open | 4 | 3 | 4 | 1 | 3 | HIGH |
| 12 | Recorded audio, footsteps per movement, soundscapes | 5 | 1 | 3 | 1 | 4 | HIGH |
| 13 | Third-person clips for prone, vault, climb, slide | 3 | 3 | 4 | 1 | 3 | HIGH |
| 14 | Rain on glass, dripping, wet surfaces, wind in plants and cables | 2 | 3 | 3 | 2 | 2 | MEDIUM |
| 15 | GPU texture compression (KTX2) | 2 | 1 | 3 | −3 | 3 | MEDIUM |
| 16 | Menu scene, match intro and winner scene in the new look | 2 | 4 | 3 | 1 | 2 | MEDIUM |
| 17 | Screen-space reflections, volumetric light on strong PCs | 1 | 3 | 4 | 4 | 3 | EXPERIMENTAL |

## Art direction
Grounded, present-day, slightly overcast realism: photographed skies, weathered real materials, few
strong colours. Orange belongs to the interface and to safety markings; the world stays below it in
saturation. Detail sits where players look (edges, doors, cover, floors), large walls stay calm so that
opponents remain readable.

| | Blackwater | Dead Freight | Meridian Island |
|---|---|---|---|
| Idea | A working ship that was left in a hurry | A rail yard that moves stolen freight at night and hides it by day | A coastal community on the last day before the evacuation |
| Light | low sun through sea mist; warm sodium lamps on deck, cold tubes below | grey morning with a pale sun behind cloud; pools of light in the sheds | late clear afternoon with long shadows; daylight in the rooms |
| Materials | painted steel in layers, salt, rust from welds and scuppers, grey-green deck, oiled hatches | soot-dark brick, galvanised sheet, oily ballast, wet concrete | plaster, timber, brick and glass, per district |
| Colours | grey-green, oxide red (hatches only), ochre, faded container paint | brown-red, zinc, dirty yellow | sand, sage, terracotta; the city cooler |
| Landmark | gantry crane and bridge | water tower and signal box | volcano, lighthouse, city towers |
| Story | half-eaten meals in the mess, open manifests on the bridge, one container that should not exist | re-sprayed wagon numbers, papers in the yard office, an unloading stopped halfway | packed suitcases, taped windows, queues at the port |

## Rules for the rebuild
1. One surface shader for all world materials; no material without a scan or a documented reason.
2. Base colours stay between 0.03 and 0.8, no pure black or white; metal is either metal or not.
3. Exposure is set per weather so that a mid-grey wall in the sun and a lit room are both readable.
4. Every library model must sit in the same light as the wall behind it (baked probes).
5. Opponents stay readable: checked in pictures with an operator in light and in shade.
6. Phones get the same art with fewer pixels of shadow and geometry, not a different game.
7. Simulation and collision do not change, except where a model replaces a box of the same size.
8. Every step is compared in the same 41 places.

## Order of work
Sky and light → surface shader and scans → baked light → construction details and furnishing of the
arenas → vegetation and buildings of the island → arms, weapons, operators → impacts and destruction →
audio. Progress is tracked in [CHANGELOG.md](CHANGELOG.md).
