# Map: BLACKWATER — the MV Halcyon Star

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
| Storm · Night | moonlit storm, sodium deck lights | 1.0 | yes | 0.0115 | 1.5 |
| Fog · Dawn | warm low sun through thick fog | 0 | no | 0.016 | 1.0 |
| Clear · Dusk | orange horizon, long sightlines | 0 | no | 0.0055 | 1.0 |
| Overcast · Day | flat grey light, drizzle | 0.25 | no | 0.007 | 1.0 |
Each operation chooses a variant (see FACTIONS_AND_OPERATIONS_BIBLE.md).

## Gameplay intent
- Spawns sit behind hard cover at each end; mid-map (Plaza) is reachable by both teams in
  ~10 s sprinting, so first contact happens around Bays C/D.
- Domination: A and C are near spawns (defensible), B is the contested centre with the hold
  stairs S2–S5 as flanks.
- Kill Confirmed: tags dropping in the alleys pull players off the safe walkways.

## Open items
- Breakable cabin glass on the bridge (destruction tier 2).
- Ship roll is visual only (static collision); see KNOWN_ISSUES.md.
- A playtest pass with real players for spawn-trap risk at the stern balcony.
