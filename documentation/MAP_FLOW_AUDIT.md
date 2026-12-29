# Map flow audit

Every playable map, walked by simulated players with the game's real movement code.
Reproduce with:

```
npx tsx tools/map-flow/audit.ts blackwater dead_freight meridian_island --bots 60
```

**How it works.** `tools/map-flow/audit.ts` (logic in `packages/game-core/src/maps/flow.ts`) walks
every declared route, every flight of stairs, every ladder and every spawn. It probes the width
along the way, counts snags (the walker stops moving), checks which spawns see each other, and then
runs a bots-only match and counts stuck events. *Detour* is walked distance divided by straight
distance between the route's waypoints.

**In the diagrams:** routes are drawn by tier (primary, secondary, tertiary), with stairs, ladders,
spawns and problem spots marked.

## Summary

| Map | Errors before → now | Stairs before → now | Ladders before → now | Bots stuck before → now | Spawn to spawn |
|---|---|---|---|---|---|
| Blackwater | 59 → **0** | 9/16 → **12/12** | none existed → **6/6** | about 4 per bot-minute → **0** | not connected → 19.1 s |
| Dead Freight | 23 → **0** | 6/9 → **9/9** | 3/3 → **3/3** | 0 → **0** | 12.5 s → 14.1 s |
| Meridian Island | 196 → **0** | 13/125 → **125/125** | 9/92 → **92/92** | not measurable (no routes for bots) → **0** | not connected → 33.5 s |

"Now" is the run of 2026-12-22 (60 s bot match per map, 8 veteran bots). The longer bot runs of
2026-12-19 (300 s on Blackwater and Dead Freight) also ended without a stuck event.
Blackwater has 12 flights instead of 16 because the rebuild replaced some of them.

---

## Blackwater

Before: [blackwater-before.svg](maps/flow/blackwater-before.svg) · Now: [blackwater.svg](maps/flow/blackwater.svg)

**1. Primary routes** (team side to team side)

| Route | Time | Detour | Narrowest | Median width |
|---|---|---|---|---|
| Port walkway | 13.9 s | 0.99 | 2.8 m | 4.0 m |
| Starboard walkway | 13.9 s | 0.99 | 2.8 m | 4.0 m |
| Centre lane | 14.1 s | 0.99 | 2.6 m | 5.0 m |

**2. Secondary routes:** Cargo hold (15.0 s), Lashing catwalk (15.8 s, 4 ladder links),
Superstructure (7.6 s), Balcony loop (3.7 s), Cross-aisles (23.5 s for all of them).

**3. Tertiary routes:** Pump room, Bay A tunnel, Bay F tunnel, Bosun's store, Perches (3 ladder links).

**4. Main navigation problems found:** five of the six routes of the old layout could not be walked
to the end. The centre route took 32.8 s with a detour of 1.60 and needed 9 jumps; the
superstructure route needed 27 jumps. No path led from one team spawn to the other for a walking player.

**5. Collision problems found:** players could be teleported by up to 100 m at stair tops (axis
resolution did not look at penetration depth); the square body caught on container corners; heads
clipped ceilings while stepping up.

**6. Blocked passages found:** 7 of 16 flights failed; clutter stood in the walkways (3 to 8
obstacles per primary lane) and narrowed the starboard walkway to 1.4 m and the centre to 1.2 m.

**7. Spawn issues found:** 3 spawns per team were in sight of enemy spawns; one team needed 40 s
(the audit's time limit) to reach an objective.

**8. Sightline problems:** the spawn-to-spawn views above. The long walkways are now broken up by
cover while staying at least 2.8 m wide.

**9. Recommended improvements (open):** 5 spawns of team 0 and 1 of team 1 open into a corridor
with one way out. They are not visible to the enemy, so this is a comfort issue, not an error.

**10. Implemented changes:** layout rebuilt around three primary lanes with hold, catwalk and
superstructure flanks and tunnels as secrets; penetration-aware collision, corner sliding, head-clip
correction, ladder release at the foot; 0.5 m navigation cells with capsule-checked shortcuts and
ladder links; bots replan when blocked. (`0e15389`)

**11. Test results:** 0 errors, 0 warnings, 12/12 stairs, 6/6 ladders, 0 of 42 spawns seen by enemy
spawns, first contact after about 9.5 s, 24 kills in 60 s, 0 stuck events.

---

## Dead Freight

Before: [dead_freight-before.svg](maps/flow/dead_freight-before.svg) · Now: [dead_freight.svg](maps/flow/dead_freight.svg)

**1. Primary routes**

| Route | Time | Detour | Narrowest | Median width |
|---|---|---|---|---|
| North apron | 11.5 s | 0.99 | 4.5 m | 8.4 m |
| North track gap | 11.7 s | 0.99 | 2.9 m | 3.7 m |
| South track gap | 11.7 s | 0.99 | 3.8 m | 3.8 m |
| South yard | 10.8 s | 1.00 | 3.9 m | 9.7 m |
| Level crossing (connects the lanes) | 2.7 s | 0.94 | 7.0 m | 12.0 m |

**2. Secondary routes:** Engine shed, Shed gallery (1.6 m wide), Loading dock, Warehouse, Through the boxcars.

**3. Tertiary routes:** Signal box, Inspection pit, Water tower, Fuel tank.

**4. Main navigation problems found:** no routes were declared, so nothing guaranteed a clear lane.
Mantles through boxcar doors were missing from the bots' navigation.

**5. Collision problems found:** ballast under the take-off spot blocked jump links.

**6. Blocked passages found:** both gallery stairs in the engine shed had a blocked bottom landing;
the signal-box stairs could not be climbed in either direction.

**7. Spawn issues found:** 20 of 24 team spawns were in sight of enemy spawns. This was the map's
biggest fault: a match could start under fire.

**8. Sightline problems:** the open spawn yards described above; no others were flagged.

**9. Recommended improvements (open):** the shed gallery stays tight at 1.6 m on purpose (one player
wide, overlooks the shed). One free-for-all spawn opens into a corridor.

**10. Implemented changes:** team sheds with five exits and no view into enemy spawns, clutter moved
out of the lanes, gallery and signal-box stairs and the water-tower ladder made walkable, 14
designed routes, two-cell mantle and drop links. (`fa2be2e`)

**11. Test results:** 0 errors, 0 warnings, 9/9 stairs, 3/3 ladders, 0 of 41 spawns seen by enemy
spawns, first contact after about 7.0 s, 26 kills in 60 s, 0 stuck events.

---

## Meridian Island

Now: [meridian_island.svg](maps/flow/meridian_island.svg). There is no "before" diagram: the island had
no declared routes until 2026-12-22.

**1. Primary routes** (follow the real road network)

| Route | Time | Detour | Narrowest |
|---|---|---|---|
| Highway 1 | 470.0 s | 1.18 | 6.2 m |
| Highway 2 | 266.3 s | 1.04 | 6.4 m |
| South coast road | 167.5 s | 1.03 | 7.8 m |
| Port road | 122.6 s | 1.04 | 12.0 m |
| Harborview main street | 31.1 s | 0.99 | 10.8 m |

**2. Secondary routes:** North-west road, Radar road, Dam road (2.6 m at its narrowest, one jump),
Resort road, Supply road, Depot road (2.0 m at its narrowest), Farm road, Airport link.

**3. Tertiary routes:** Railway line, Comms switchback, Crater trail, Observatory trail.

**4. Main navigation problems found:** bots only knew buildings and decks, not the terrain between
them, so the places on the island were not connected for them.

**5. Collision problems found:** the stair cores had no wall between their flights.

**6. Blocked passages found:** 112 of 125 flights and 83 of 92 roof ladders failed (blocked bottom
landings, ladders ending in the ground). The dam road ended 4 m below the dam crest. The Highway 1
creek bridge was too short for the angle of the river and left a 2.5 m deep pit.

**7. Spawn issues found:** the two team spawns were not connected for a walking player.

**8. Sightline problems:** none between spawns. Long open views are intended on this map.

**9. Recommended improvements (open):** long roads need vehicles to be fun (planned with Battle
Royale); buildings are still unfurnished; bot fights are sparse (5 kills in 60 s) because of the
size of the map.

**10. Implemented changes:** switchback stair cores with a wall between the flights, roof ladders
mounted at reachable ground, radar walkway, pool steps (`fa2be2e`); navigation over terrain, roads and
shallow water, 17 routes derived from the road network, dam road and bridge repaired, bots keep
far-away goals (`d290458`); the navigation grid (537,000 nodes) is built in a worker, because
building it froze the first moments of an island match for about 7 seconds.

**11. Test results:** 0 errors, 0 warnings, 125/125 stairs, 92/92 ladders, 17/17 routes walkable,
0 of 16 spawns seen by enemy spawns, 0 stuck events.

---

## Deepwater (0.26.0)

Thirteen routes, all walkable; 0 errors, 0 warnings; 12 of 12 stairs, 4 of 4 ladders. The ways of both sides to the flags differ by 3 %.
Bots cross on all four ways, the duct included.

---

## High Stakes (0.27.0)

Every route walkable; 0 errors, 0 warnings. First contact after about 5 s. Both sides start cornerwise: straight through the hotel wing they would have met after four.
The audit found the ways to the hills uneven by 22 % and three starts with one way out; hills, flags and starts were moved until both were within the limits.
Ways one ducks through (`low`) are measured at ducking height.

---

## Sunfall (0.28.0)

Every route walkable; 0 errors, 0 warnings; 6 of 6 stairs, 20 of 20 ladders. First contact after about 7 s.
Between bots: King of the Hill 3 to 5, Search and Destroy 4 to 4, Domination close (seven of eight matches within the last third of the points).
Flag to flag 78 m.

---

## Cold Storage (0.29.0)

Every route walkable without a jump; 0 errors, 0 warnings; 10 of 10 stairs, 4 of 4 ladders. First contact after about 5.1 s through the
deep store (it is shut for 25 s in every 170), later by any other way. 21 kills in 60 s, 1 stuck event with 8 bots.

What the audit found and what changed: a table in the mess stood in the main lane; both teams started 4 to 5 m further in than they had to; two
spawns looked into a corner; the cooling pump half blocked the door between pump room and generator hall (it stands in the dead corner west of
the stairs now), and the control desk left less than a metre on either side.

---

## Last Train (0.30.0)

Every route walkable without a jump; 0 errors, 0 warnings; 12 of 12 stairs. First contact after about 5.7 s, on the upper platform.
The train is never the only way between the levels: stairs, escalators and the maintenance tunnel join them.

---

## Final Cut (0.31.0)

Every route walkable without a jump; 0 errors, 0 warnings. First contact after about 5.9 s. Audited with the stage as it stands first; at each of its four quarters the test of the rules walks through every door that opens.

---

## Paper Wings (0.32.0)

Every route walkable without a jump; 0 errors, 0 warnings. First contact after about 5.0 s, across the apron. Whatever the dunes shut has another way beside it.

---

## Skyhook (0.33.0)

Every route walkable without a jump; 0 errors, 0 warnings; 12 of 12 stairs, 10 of 10 ladders. First contact after about 7.4 s. No way depends on a hoist or gondola: stairs in both cores, stairs outside to the south and ladders join the floors.

---

## Not audited

No part of this audit was played by hand on a phone. First- and third-person camera behaviour is
covered by `npm run test:camera` and the touch controls by `npm run test:touch`.
