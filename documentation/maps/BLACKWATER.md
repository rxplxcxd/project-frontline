# Map: BLACKWATER — the MV Halcyon Star

Map 1 · built and playable in four versions · concept of its mechanic and secrets below, **conceived** 📝. Standard: [MAP_BIBLE](../MAP_BIBLE.md).

*Container freighter off Cape Varden. 138 m of wet steel between the stern superstructure and
the forecastle, with a cargo hold underneath.* Source: `packages/game-core/src/maps/blackwater.ts`.

## Facts
| | |
|---|---|
| Playable bounds | x −78…85, z −16…16, y −10…20 (≈ 160 × 30 m deck plus hold) |
| Collision boxes | 655 (maps are code: `MapBuilder` boxes, slabs with stair holes, containers) |
| Spawns | 39 (12 team A at the stern, 12 team B at the bow, 15 neutral for FFA) |
| Named zones | 20 (7 indoor) — shown under the minimap and used for reverb |
| Lights / props | 28 lights, 51 props (9 kinds of physics-reactive props) |
| Capture points | A Bridge Front (−46, 0), B Plaza (2.6, 1), C Fore Deck (50.5, 0) |
| Kill plane | falling overboard kills ("overboard" in the feed) |

## Layout (stern → bow)
```
 STERN  | SUPERSTRUCTURE      | BAY A | BAY B | BAY C |PLAZA| BAY D | BAY E | BAY F |FORE| FORECASTLE
 x=-76  | -72 … -54           | -44   | -28   | -10   |  3  |  15   |  33   |  49   |DECK| 62 … 84
        | Engine Ctrl, Mess   |<------ port walkway (z +10…14) ---------------------->|    | Bosun's Store
        | Crew Deck (L1)      |  container stacks, alleys, tunnel containers,          |    | (under)
        | Bridge (L2) + wings |  climbable tops                                        |    |
        | Balcony             |<------ starboard walkway (z −14…−10) ----------------->|    |
 BELOW DECK: Cargo Hold (x −54…62) + Pump Room, reached by 6 stairwells S1–S6
```
- **Three lanes**: port walkway, starboard walkway, and the central container maze with the
  hatch-cover Plaza. The **hold** is the flank route under everything (S1 stern, S2/S3 near Bay B,
  S4/S5 near Bay D, S6 bow).
- **Verticality**: container tops (mantle from crates/half stacks), the superstructure's three
  levels and bridge wings overlooking the deck, the raised forecastle at the bow.
- **Sightlines**: the walkways are the long lanes (DMR/sniper); the container alleys are
  SMG/shotgun spaces; the bridge windows overlook the Plaza but are exposed from Bays A/B.
- **Slippery decks** in rain (wet steel flag) — slides travel further.

## Weather variants
| Variant | Mood | Rain | Lightning | Fog density | Exposure |
|---|---|---|---|---|---|
| Storm · Night | nearly black; the moon behind driving cloud, stars in the gaps, sodium deck lights | 1.0 | yes | 0.0115 | 1.5 |
| Clear · Night | nearly black; full sky of stars, high moon with its trail on the sea, now and then a falling star; deck lamps | 0 | no | 0.0035 | 1.5 |
| Fog · Dawn | warm low sun through thick fog | 0 | no | 0.016 | 1.0 |
| Clear · Dusk | orange horizon, long sightlines | 0 | no | 0.0055 | 1.0 |
| Overcast · Day | flat grey light, drizzle | 0.25 | no | 0.007 | 1.0 |
Each operation chooses a variant (see FACTIONS_AND_OPERATIONS_BIBLE.md).

## Gameplay intent
- Spawns sit behind hard cover at each end; mid-map (Plaza) is reachable by both teams in
  ~10 s sprinting, so first contact happens around Bays C/D.
- Domination: A and C are near spawns (defensible), B is the contested centre with the hold
  stairs S2–S5 as flanks.
- Search and Destroy: A in Bay B on deck, B in the aft hold below it: two storeys, joined by the hold stairs; the attackers come from the bow.
- King of the Hill, in this order: Plaza on the containers, Bay B, Bay E, the pump room in the hold.
- Capture the Flag: one flag on the apron at the stern, the other on the fore deck.
- Kill Confirmed: tags dropping in the alleys pull players off the safe walkways.

## Open items
- Breakable cabin glass on the bridge (destruction tier 2).
- The ship's axes never turn: the sea and the sky lean instead (see section 3, as built).
- A playtest pass with real players for spawn-trap risk at the stern balcony.

---

# Concept: the fight against the ship itself

The sections of the map bible. Sections 1 and 2 are above.

## 3. Main mechanic: the ship lists
Not a wave every two minutes, but a steel giant that is trying to survive a storm.

| Step | What | Seen and heard |
|---|---|---|
| **Swell** (all the time) | the ship rolls ±1.5°, up to ±4° before the wave | camera and loose gear lean, lamps swing, the horizon tilts. Shots, walking and sights stay on the ship's own axes: nothing is harder to aim at because of it |
| **Warning** (12 s) | fog horn twice, groaning from bow to stern | radar mast bends, gulls leave |
| **The wave** (4 s) | breaks over the forecastle and rolls aft to bay C | in the open: 6 m/s sideways push for a second, thrown off one's feet when standing at the rail; behind anything as high as a man: nothing. All sounds drown |
| **Loose cargo** | two pallets, a barrel rack and one half-secured container move by up to 2 m | the same places every time, marked by broken lashings: cover changes by a known pattern (A → B → A) |
| **List** (40 s) | water in the hold: the ship leans 5° to the side it was hit on, the low side of the hold stands 0.6 m deep | slower and louder there; the high side is dry, its grating way opens |

**Ballast** (engine control, 3 s): pumps to port, to starboard, or even. Decides which side of the hold is dry next and takes 15 s off the list. Every 3 minutes a wave; panel once per wave. The main mechanic never kills by itself: whoever goes overboard stood at an open
rail after two horns.

### As built (0.25.0)
Rules in `packages/game-core/src/storm.ts` (a machine of the map kit, `machines` in `maps/blackwater.ts`), picture in `engine/world/surge.ts`, sound and words in
`game/storm.ts`.

| What | How it is |
|---|---|
| **Timetable** | first wave after 75 s, then every 180 s; it is told of 12 s before |
| **Warning** | words on the screen, the ship's bell in pairs, four groans of the hull; the wave is seen coming in the sea; whoever stands in the open is told so 4.5 s before |
| **The wave** | breaks over the bow and runs 104 m aft at 24 m/s, to bay C; in the open up to 6 m/s to the low side for a second. Behind anything as high as a man, and below deck: nothing. No damage |
| **Loose cargo** | one container, a pallet, crates and a rack of barrels, 2 m aft with one wave and forward again with the next; people on them ride along, bots know both places |
| **List** | 5° for 40 s to one side; 0.6 m of water on that side of the hold: up to 42 % slower, wet steps |
| **Ballast pumps** | panel in the engine control, hold for 3 s, once per wave: the next wave floods the other side, and a list that is on ends 15 s sooner |
| **Calm weather** | waves of 0.6 and more (Storm Night, Overcast Day) bring the storm. Fog at Dawn, Clear Dusk and Clear Night: a tanker passes, its wake rolls the ship to 60 % of the list with water in the hold; nothing breaks over the bow and no cargo moves |
| **Steady picture** | with "Movement sway" at 0 (preset Reduced motion) the sea rolls 30 % as much |

**Changed against the plan**
- A ship's bell instead of the fog horn: no real recording of a horn under a free licence was found, and nothing is synthesized in its place.
- The wave pushes, it throws nobody off their feet: losing the controls for a second felt like a fault, not like weather.
- The pumps change the side; "even" is left out, a ship that stays upright would take the event away from the other team.
- Overcast Day has the storm (its sea is that rough), not the wake as section 8 says.
- Lamps do not swing and no radar mast bends yet; the baked light would have to move with them.

## 4. Things to use and other ways
None of this section is built yet.

- **Lifeboat** on the port side: lowered with its winch it hangs for 25 s between main deck and a door in the hull: a way from the walkway to the engine room. Then it comes up by itself.
- **Hatch 3** opened from the bridge: a way down in the middle of the deck, and light into the hold.
- **Cable duct**: a flap in the engine room, 90 cm high, to the pump room. Dark, dry, loud.
- **Container with a torn back** in bay D: a way through the stack from alley to walkway.
- **Outer catwalk** along the hull below the port walkway: narrow, washed over by each wave.
- **Chains** that beat against the hull in heavy swell give steps on the starboard walkway cover, and tell where one is.

## 5. Secrets
Container **7-Bravo**, "opened from the inside" (Grey Ledger): its seal can be read, inside scratches in sets of four. The captain's safe behind the chart (combination in the log on the mess table). A stowaway's camp in the cable duct with a radio playing the harbour weather. A bottle with a letter that drifts by on the lee side once a match.

## 6. People, animals, vehicles
Level 1: gulls round the masts that scatter at shots, radar and lamps turning, a second ship's lights that disappear behind waves, a crewman in yellow on the far bridge wing who goes inside at the first shot. No crew in the way.

## 7. Sound
Horn, plates under stress, chains, waves, pumps, the deep hum of the hull. No music of storm. **Have:** metal, chains, storm beds. **Find** (CC0): ship's horn, hull groaning (recorded steel), bilge pumps, waves breaking on deck.

## 8. Versions
Storm Night, Fog at Dawn, Clear Dusk, Overcast Day (all built). Swell and wave are strong only in Storm; at Dusk and Day a passing tanker's wake takes their place (one long roll, water in the hold, no push). **Icebound** (later): still water, 20 cm of ice on everything, the ice presses on the hull: cracks instead of waves, slippery deck, icicles that fall.

## 9. Zombies: "Dead Reckoning"
Very good. Loop: port walkway → bow stairs → hold → stern stairs → deck (210 m), inner loop round the plaza (70 m). The wave sweeps the open deck clean, for both sides; at least two of six stairs are always dry. More in [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.1.

## 10. Assets
**Have:** containers, lifeboat in davits, lifebuoys, buoys, pipes, pumps, switchgear, control desks, barrels, pallets, small motorboat. **Find:** radar mast, winches, ship's interior (chart table, bunks). **From the references:** engine room full of white and rusty pipes in layers, bridge with instruments lit from below and storm in the
windows, spray as high as the deckhouse in the light of one lamp.

## 11. Performance and online
The list is an angle and a time: camera, hanging things and water plane use it, collision does not turn. Loose cargo: a formula of time. Water in the hold: one height for each side, read by movement and navigation. The wave: starting time and side.

## 12. Finished when
Common list, and: aiming is as exact at 4° of roll as in calm (handling test repeated in the roll) · nobody is seasick: roll of the camera can be turned down to 30 % · with the ballast on each setting all bots get out of the hold · the four built versions look as before when the mechanic rests.
