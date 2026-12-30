# MERIDIAN ISLAND – Map Bible

The large map for Battle Royale (up to 50 players) and Extraction. Generator:
`packages/game-core/src/maps/meridianIsland.ts`. Client and server build the same island from
the seed; no map data is shipped.

![Overview (generator debug render, 4 m per pixel, north up)](maps/meridian-island-overview.png)

*The picture is the generator's debug render (terrain colour by surface, buildings dark, magenta
dots are loot spots), not a game screenshot. In-game screenshots from the browser test are in
`tests/browser/out/island-*.jpg` (see "Client rendering").*

## 1. Source and scale

The layout follows the project owner's top-down render "FRONTLINE ISLAND OPERATIONAL MAP –
BATTLE ROYALE | EXTRACTION" (attached to the 2026-12-18 directive). Every place on that render
has a place here, in the same position relative to the others: Vulcan Ridge in the north-east,
Ridgelake Dam and its lake in the north, the river from the dam through Harborview City to the
south coast, the two highways meeting at Highland Interchange, the airport with a north–south
runway on the east coast, Southbay Port in the south-east bay, Suncrest Resort on the south-west
beach.

**Scale, stated plainly:** the render's scale bar reads 0–10 km. The island is built at about
3.5 × 2.9 km (**7.8 km² of land**), because the v1.1 directive sets 6–9 km² for up to 50 players
and the heightfield has to stay light on phones (861 × 1001 samples at 4 m). Positions are the
render's proportions at that size. A 10 km island would be ~50–70 km², far too large for 50
players.

| Fact | Value |
|---|---|
| World bounds | x −2000 … 2000, z −1720 … 1720 (north is +Z, east is +X) |
| Land | 7.8 km² (unit test keeps it within 6–9) |
| Heights | sea floor −16 m … Vulcan Ridge 155 m |
| Heightfield | 4 m cells, bilinear, deterministic integer-hash noise (no sin/cos) |
| Build time | ~1.2 s in Node (terrain, 25 k boxes, 4.2 k trees) |
| Boxes | 25 348 (17 883 with collision) |
| Loot spots | 1 027 (tier 1/2/3: 442/371/214; 265 in the open) |

## 2. Places

| Place | Kind | Tier | x, z | Ground (m) | Loot | What is there |
|---|---|---|---|---|---|---|
| Northpoint Lighthouse | landmark, objective | 2 | −1390, 1150 | 58 | 4 | Cliff headland; lighthouse (ladder, hatch, gallery), keeper's house |
| Radar Station | military | 3 | −600, 1130 | 79 | 8 | Fenced hilltop, three radomes with ladders, two-storey control building |
| Comms Tower | military | 2 | −80, 995 | 108 | 8 | 48 m lattice mast with three platforms, switchback track, hut |
| Ridgelake Dam | landmark | 2 | 190, 650 | 45 (crest 60) | 7 | 260 m dam wall with a crest road, valve tower, spillway waterfall, lake at 58 m |
| Vulcan Ridge | volcano | 3 | 1020, 860 | 102 (crater floor) | 9 | Active volcano: crater with lava (damage trigger `lava`), lava flow to the north-east coast, observatory on the rim |
| Stonehill Quarry | quarry | 2 | 900, 520 | 37 | 13 | Terraced open pit (four 6.5 m benches), railhead silo, site office |
| Pinecrest Forest | forest | 1 | −1040, 690 | 37 | 17 | Dense pines on rolling hills, ranger station, cabins, the creek's source |
| Riverdale Village | village | 1 | −1360, 300 | 6 | 47 | Houses along the creek, H1's west end, two bridges |
| Freight Depot | industrial | 2 | −720, 60 | 12 | 29 | Four yard tracks with wagons, two warehouses, station, water tower |
| Highland Interchange | junction | 1 | −230, 250 | 9 | 3 | H1 crosses over H2 on a bridge, four cloverleaf ramps, a gas station |
| Farmlands | farm | 1 | 520, 20 | 11 | 19 | Patchwork of ploughed and crop fields, farmhouse, barns, silos, hay bales |
| Military Checkpoint | military | 3 | 1170, 60 | 9 | 18 | Walled compound across H1 with gates and booms, four watchtowers, barracks, sandbag nests |
| Island Airport | airfield, objective | 3 | 1320, −390 | 8.5 | 24 | 980 m north–south runway, taxiway, apron, terminal, control tower with a ladder, three hangars, four parked aircraft |
| Supply Depot | industrial | 2 | −1270, −330 | 9 | 18 | Fenced compound, two warehouses, containers, office |
| Harborview City | city | 3 | −20, −420 | 6.5 | 280 | Street grid on both sides of the river canal, 8 towers (40–72 m) on enterable podiums, mid-rises, closed blocks, five bridges, a plaza |
| Hillside Village | village | 1 | −950, −740 | 37 | 47 | Houses on a hillside above the south coast |
| Lakeside Village | village | 1 | 700, −620 | 10 | 42 | Houses by a small lake (8.6 m), a jetty |
| Fuel Terminal | industrial | 2 | −300, −1150 | 6 | 20 | Six storage tanks with ladders, bund walls, control building, shed |
| Southbay Port | port, objective | 3 | 990, −1080 | 3.4 | 104 | Quay with four gantry cranes, container yard, two warehouses, piers, a 150 m cargo ship with a climbable bridge |
| Suncrest Resort | resort | 2 | −1080, −1010 | 6.5 | 39 | Three hotels (4–5 storeys), swimming pool (swimmable), beach umbrellas, a pier, sailboats |
| Bunker Entrance | military, objective | 3 | 540, −1075 | 17 | 6 | Concrete portal in a cut into the hillside, sealed blast door (trigger `bunker_door`), sandbags, guard post |

"Objective" places carry `objective: true` in `Poi` (the render's extraction/objective symbol).
Small places carry `minor: true` (smaller map label).

## 3. Terrain

- **Coast:** a rounded rectangle (blend of p=2 and p=4 superellipses) warped by two noise
  octaves: big bays and headlands, then a ragged edge. Bays: Southbay, the river mouth, the
  Riverdale creek mouth, a north cove. Capes: Northpoint, the flat east shore for the airport,
  Vulcan Ridge's sea cliffs, Suncrest beach. Seven rocky islets offshore.
- **Shores:** sand in the south and west; stones in the north, under the cliffs and around the
  volcano.
- **Highlands:** ridged hills along the north (Radar Hill, Comms Hill), the Ridgelake plateau.
- **Vulcan Ridge:** a cone 520 m in radius, gullies, a ridge running south-west to the quarry, a
  crater 118 m across with a level floor 34 m below the rim. Basalt and rock surfaces, lava in
  the crater and along a flow down the north-east flank.
- **Water above sea level:** the heightfield carries a water surface per sample
  (`TerrainData.w`): Ridgelake at 58 m, the river from 37 m at the dam foot to 0 at the mouth,
  the Riverdale creek (28 m → 0), Lakeside's lake at 8.6 m and the resort pool. Swimming,
  wading and water surfaces use it (`Heightfield.waterAt`).
- **Surfaces** (index = look, value = footsteps/impacts): sand, grass, rock, mud, road, pad,
  basalt, lava, forest floor, ploughed field, crop field, ballast, dirt track.

## 4. Roads, railway, river

| Network | Length | Notes |
|---|---|---|
| Highways H1 (west–east) and H2 (north–south) | 5.0 km | 16 m wide; H1 rises on embankments over H2 at the interchange |
| Roads | 9.0 km | 9 m wide, incl. the four cloverleaf ramps |
| City streets | 6.4 km | 11 m wide grid in Harborview |
| Dirt tracks | 1.1 km | Comms switchback, volcano tracks, bunker spur |
| Railway | 4.8 km | Quarry → Freight Depot → Supply Depot → Fuel Terminal → Southbay Port |
| River + creek | 3.4 km | Canal with quay walls through the city |

Every line has a smoothed height profile; later lines leave the shoulders of earlier ones alone
(overpasses, junctions). Where a road or the railway crosses water the profile keeps clearance and
a bridge is built: **17 bridge decks** with railings, abutments and piers on long spans, plus the
interchange overpass and the dam crest.

## 5. Drops and flow (for the BR design)

- **Hot drops:** Harborview City (280 loot spots, towers), Southbay Port (ship and cranes),
  Island Airport (hangars, terminal), Military Checkpoint (tier 3 in a small walled space).
- **Medium:** Freight Depot, Fuel Terminal, Supply Depot, Radar Station, Ridgelake Dam, Stonehill
  Quarry, Suncrest Resort.
- **Quiet:** the villages, Farmlands, Pinecrest Forest, Northpoint, the interchange.
- **High ground:** Comms Tower (108 m ground, 48 m mast), Radar Hill, the volcano rim, the dam
  crest over the river valley, the city towers.
- **Rotations:** H1 and H2 split the island into quarters; the river is crossable only at
  bridges, the dam crest, or by swimming (slow: 2.4 m/s), which makes the bridges natural fights.

## 6. Hazards and events (hooks in the data)

- `lava` trigger volume over the crater floor (damage handled by the BR mode, not yet written).
- `bunker_door` trigger at the blast door (an Extraction objective / world event hook).
- `features` list for the renderer and audio: waterfall and spray at the dam, lava pools and the
  smoke plume at the crater, beacons on the lighthouse, the comms mast and the control tower.

## 7. Verification

- `validateMap`: 0 errors (ladders, stairs, floating props/containers), 1 z-fight warning.
- Unit tests (`tests/unit/terrain.test.ts`): land 6–9 km²; a second generation matches sample for
  sample; the volcano is the highest ground in the north-east; Ridgelake is swimmable at 58 m;
  the river runs downhill through the city; places sit in the render's quadrants; bridges carry
  roads above the water; every place is on dry land and every loot spot has ground under it.

## 8. Client rendering

Play → map chip **Meridian Island** → **Explore island** starts an offline free roam (mode
`training`, no bots: the bot navigation grid is built for arena-sized maps). Play → Mode → **Battle Royale** starts a
round against up to 49 bots ([BATTLE_ROYALE_BIBLE](BATTLE_ROYALE_BIBLE.md)). Online play stays on the arena maps until there is a server for fifty.

| Part | How it is drawn (`apps/game-client/src/engine/`) |
|---|---|
| Ground | `terrainRenderer.ts`: 256 m chunks in three levels of detail (every cell, every 2nd, every 4th), streamed nearest-first around the camera with hysteresis; skirts hide the seams between levels. Vertex colours per surface with large-scale meadow variation, slope rock, dry grass on the heights, wet sand and laplacian AO; chunks that are all deep sea are skipped. |
| Surface detail | `terrainSplat.ts`: a PBR material plugin blends four Poly Haven scans (grass, rock, sand, forest ground) by per-vertex weights; rock is side-projected on cliffs; weights below 1 leave room for procedural 3 m paving slabs (Harborview's blocks, the port, depots); the volcano's lava glows through the rock cracks. |
| Water | Open sea: an 8 km warped grid that follows the camera; a depth map from the heightfield tints the shallows turquoise and draws a thin line of surf at the waterline. River, lakes and the resort pool: their own meshes at the water level, with calmer waves. |
| Roads and rail | Ribbons laid on the stored road profiles (asphalt with centre dashes and highway edge lines, gravel tracks, ballast with sleepers and two rails), cut into 512 m tiles. |
| Vegetation | 10 CC0 models from 3dassets.dev (pine, birch, dead tree, rocks, bush, grass, log, stump) as thin instances in 160 m buckets per model, shown within 380–720 m (300 m on phones), with per-tree tint. |
| Effects | Waterfall sheet and spray at the dam, lava pool and smoke plume at the crater, blinking beacons. |
| Map | `islandMap.ts`: hill-shaded relief with water, buildings, roads and rail for the minimap (160 m range) and the menu thumbnail (north up, objectives marked). |

Draw distance: the camera's far plane is at least 3.4 km on the island, so the volcano and the
far coast are always on screen; boxes (buildings) are culled per 128 m cell by distance.

Verified by `npm run test:island` (headless Chromium with software WebGL): boots, starts free
roam, stands at eight places and checks that all three detail levels stream in, that roads,
inland water and vegetation exist, that the lava and the waterfall are there and that the
minimap is drawn; 18/18 on 2026-12-19. Software rendering runs at 2–4 fps, so this says nothing
about frame rate on real hardware; that still has to be measured on a phone and a PC.

## 9. Status and honest limits

- **Playable: free roam and Battle Royale against bots** (drop, ring, loot, crates; since 0.34.0). No vehicles to drive, no online rooms.
- Frame rate on real devices is unmeasured (see above). Phones get shorter detail and
  vegetation ranges, but no profile has been tuned on hardware yet.
- Buildings are box-built like the arena maps: enterable houses, sheds, hangars and towers; the
  tower shafts above their podiums, the "closed blocks" and the bunker behind its door are not
  enterable.
- Aircraft, the ship, cranes and tanks are box models for now; asset models can replace them.
- The map (0.38.0): `tools/look/plan.ts` paints the ground from the island's own data (`plan.py`), builds relief, houses and trees in Blender and takes two pictures (`chart.py`): from straight above for the minimap and the menu card, aslant from the south (48° down, heights 1.9 times) for the map screen. `ui/hud/chart.ts` knows the same two numbers and turns places into picture and back, exactly; `ui/hud/bigmap.ts` shows it. After a change to the island: `PYTHON=<python with bpy, numpy, scipy, Pillow> npx tsx tools/look/plan.ts`, then `node tools/look/cards.mjs meridian_island`. Undergrowth and the denser wood in the picture are filled in; everything else stands where the game has it.

## 10. Living zones (concept)

**Conceived** 📝 (owner's world bible, 25 December 2026). The island is not one big level but a world whose places have mechanics of their own. Never all at once: the server
draws **two or three events** for each match from the list below, no two within 700 m, each announced by a sound and a sign one can see from afar.

| Zone | Mechanic | Announced by | Changes | Never |
|---|---|---|---|---|
| **Ridgelake Dam** | gates opened at the valve tower (6 s) or by the event: river + 1.6 m for 90 s | siren, white water at the spillway | fords and the lower village bridge impassable, river carries swimmers and boats, the culvert under the dam falls dry and opens | drowns whoever stands on a bank: 25 s of warning |
| **Island Airport** | an aircraft starts from the runway | radio, engines, runway lights | noise covers everything for 20 s, thrust behind it, hangar doors stand open afterwards | is shootable for loot |
| **Southbay Port** | a cargo ship casts off | horn, three times | its containers are gone as cover, a berth with an open hold is there | cranes work in the distance **only as scenery**: loading containers belongs to Dead Freight |
| **Harborview City** | power cut in one district (or made at the substation) | lamps flicker, hum dies | lifts stop between floors (ladder out), traffic lights and shop lights off, dark tunnels, electric locks open | takes light from the outdoors by day |
| **Vulcan Ridge** | eruption | 60 s: tremors, ash, birds leave, smoke turns dark | stones on marked slopes, a lava tongue closes one of three ways for good, ash halves sight within 300 m | hits without a shadow on the ground 2 s before |
| **Roads** | armed convoy of three vehicles drives H1 | engine noise, lamps, on the radio | moving guards with good loot; stops at mines and shots | chases anybody |
| **Coast** | storm | clouds, swell, 90 s | waves on jetties, boats dangerous, rain covers sounds | whole island at once |
| **Northpoint** | the lamp is lit again (objective) | light over the sea | shows what moves in its beam to everybody | |

**People and animals:** gulls at the port, deer at the forest's edge that flee (level 2: tell of others), dogs in the villages, crows on fields. Traffic in the city only before the drop, in the distance.
**Technology:** an event is a kind, a place, a starting time and a seed. Water level, power and closed ways are three small tables that movement, navigation, light and sound read. Lifts use the kit of the arenas (V3).
**In modes:** Battle Royale: two events and the zone. Extraction: dam, power and ferry times are also ways out ([EXTRACTION_MODE_BIBLE](EXTRACTION_MODE_BIBLE.md)). Zombies: not on the whole island.
**Finished when:** each event seen by 50 bots without one being stuck or hit without warning; the same on every client; the frame rate holds during the eruption on the phone profile.
