# Last Train: the last connection

Map 7 · ▶ built with 0.30.0; what is still open stands under "As built". Standard: [MAP_BIBLE](../MAP_BIBLE.md).

## 1. Story and identity
**Kronplatz**, deepest station of the Port Meridian metro, two platforms on two levels that belong to two different lines. The last train of the night still runs, though the network is closed. It runs by itself.
**Feels like:** a room that leaves with you in the middle of a fight.
**Not** Dead Freight: no wall that rushes past. This train stops, opens its doors, and takes you along.

## 2. Plan
Two levels, 88 × 44 m, 12 m apart. **North platform** (upper, tiled, arcade with kiosks), **South platform** (lower, older, vaulted), ticket hall above both, two escalators, service tunnel, signal room, substation. The track makes a loop: north platform → tunnel (60 m, a curve and a slope) → south platform → tunnel → north.
Teams: ticket hall and the depot door (south). Domination: arcade, train platform south, substation.

## 3. Main mechanic: a room that travels
Three coaches, 38 m, walk-through, six doors on each side.

| Phase | s | |
|---|---|---|
| Announced | 10 | air pushed out of the tunnel, rails singing, gong, board changes |
| Arrives | 6 | brakes; the edge strip blinks |
| **Doors open** | 14 | the train is a covered way along and across the platform |
| Closing | 3 | three tones; doors open again for whoever stands in them, twice |
| **Rides** | 16 | tunnel lamps run past; one fights inside, shuts connecting doors, opens the roof hatch; no way out but the other platform |
| Next platform | | the same again |

One round 98 s: at each platform every 98 s, half a round apart. Inside, the train's own axes count: aiming and walking as on firm ground, with a light sway of the picture. Whoever is on the track is warned for 10 s and can step into niches every 8 m; the front of the train kills.

### As built (0.30.0)
Rules in `packages/game-core/src/metro.ts` (a machine of the map kit), map in `maps/lastTrain.ts`, picture in `engine/world/metroView.ts` and `worldLight.ts` (`WL_CAR`: the light of the coaches travels with them), models from `blender/generators/metro.py`, sounds from `tools/audio/metro.json`, words and sounds in `game/metroWorks.ts`.

| What | How it is |
|---|---|
| **The train** | three coaches one walks through, 38 m, six doors on each side. 14 s open, 3 s closing, 24 s under way: at each platform every 82 s, half a round apart |
| **Aboard** | one stands, walks, shoots and lies on it as on firm ground; bots ride too. What lies on its floor (weapons, flags, bags, grenades) goes along |
| **Between the levels** | it always runs the same way. Far down in the dark the whole train is put from one tunnel into the other, with everybody in it: both look the same from inside |
| **Track** | whoever stands on it is told so 8 s before; the front of the train kills |
| **Signal** in the signal room | 2 s: a train that stands with open doors stays 20 s longer; again after 60 s |
| **Doors** | they push whoever stands in them gently aside |
| **Without it** | two escalators (they stand), stairs, maintenance tunnel |
| **What breaks** | the thin partitions between staff rooms, kiosks and arcade; everything else has rock behind it and holds |
| **Flags** | West Staff Rooms (upper level) and Pump Room (lower level): by train or on foot about equally far |
| ***After Closing*** | a lamp here and there, the rest is dark: weapon lamps count, bots see less, and the coaches are the brightest thing in the station |

**Changed against the plan**
- A round takes 82 s instead of 98, the levels lie 7.2 m over each other instead of 12.
- No curve and slope, no niches beside the track, no emergency handle, no roof hatch, no doors between the coaches one could shut.
- The signal holds the train; it does not send it early. Escalators stand still; ticket gates and kiosk shutters do nothing.
- Secrets, animals and passengers are not built. *High Water* is not built. *Opening Day 1928* belongs to P3.
- No free recording of a real metro was found: its sounds are layered from recordings of other trains, doors and motors.

## 4. Things to use and other ways
- **Signal room**: hold the train back for 20 s, or send it early; once per round. · **Switch box**: escalators stop (or run the wrong way). · Emergency handle in the coach: stops it in the tunnel for 10 s, side doors open into the niches. · Kiosk shutters. · Ticket gates that beep.
- Ways: maintenance tunnel between the platforms (parallel to the track, 70 m) · ventilation shaft from the arcade to the substation · an old coach on the closed siding as a way between tunnel and south platform · under the platform edge, crouching.
- **Without the train** both platforms are joined by escalators, tunnel and lift stairs: it is never the only way.

## 5. Secrets
A technician's room behind a tiled wall, whose one tile sounds different · the board jumps now and then to a line that does not exist, *9 Nordufer, 0 min*; whoever is in the last coach at that moment sees a platform pass by that is on no map (zombie quest) · a busker's cello case with one coin more each match · a poster of every other map as a travel advertisement.

## 6. People, animals, vehicles
Level 1: a sleeping passenger who is gone after the first tunnel, rats along the wall, a cleaner's machine on the far platform, shadows in the train passing on the other line.

## 7. Sound
Tile echo (2.2 s) against the dead inside of the coach; tunnel 3 s; gong and announcements (own texts), rails, brakes, compressed air doors, hum of the third rail. **Find** CC0: metro arriving, inside and leaving, escalator, doors. Everybody hears by it how far the train is.

## 8. Versions
**Last Service** (first): 00:40, everything lit, a little dirty · **After Closing**: work lamps only, train with its lights on is the brightest thing · **Opening Day 1928**: enamel, brass, wooden coaches with leather straps, incandescent lamps, ticket booths of oak, bunting; the train is announced by a man with a trumpet; doors by hand ·
**High Water**: the south level floods slowly, 1.2 m in 6 minutes; stairs run like brooks. **Pumps** (two, 4 s each) and **drain gates** turn it back; a maintenance ladder is the dry way round; one link can be passed only between two waves. The train still runs, water spraying from its wheels; the north platform stays dry.

## 9. Zombies: "Terminus"
One of the strongest. Loops: north platform – escalators – south platform – maintenance tunnel (176 m), arcade round (62 m). The train is transport with risk: up to 12 infected ride along. More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.7.

## 10. Assets
**Have:** tram-train unit, turnstile, ticket dispenser, concourse benches and chairs, cash machine, vending machines, security cameras, electric panels, transformers. **Find:** metro coach with inside, escalator, tiles, 1928 coach. **Build** probably: coach (walk-through, doors, windows that break), escalator.

## 11. Performance and online
The train is a place of its own with a position from the clock; people in it are sent in its axes, so that a bad line never shakes them. During the ride the platforms are not drawn, and the other way round. Tunnel lamps: a moving texture. Bodies, grenades and things on the floor travel along. Bots plan with the timetable: riding is a link with a time.
**First test of the kit V3** for carrying people; the same code serves lifts, gondolas and wagons.

## 12. Finished when
Common list, and: ten rides in a full match with 180 ms and 2 % loss, no one falls out, slides or is hit by a shot that was beside them in the coach's axes · doors never crush · a grenade thrown on the train stays in it · with closed eyes one can say which platform the train is at.
