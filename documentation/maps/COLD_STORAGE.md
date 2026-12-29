# Cold Storage: the station that freezes you

Map 6 · ▶ built with 0.29.0; what is still open stands under "As built". Standard: [MAP_BIBLE](../MAP_BIBLE.md).

## 1. Story and identity
**Station Halvard**, above the polar circle: ice cores and biological samples of sixty years in a store at −50 °C. Its reactor of warmth is one old boiler house that can no longer heat everything at once. Someone has to choose.
**Feels like:** breath in the light, silence, a door that must not stay open.

## 2. Plan
96 × 70 m, one main level, cellar and roof ways. Labs (west), deep store (middle, two storeys of racks), energy centre (east), vehicle bay (south), living module (north), radome on the roof, ice tunnel below. Teams: vehicle bay, living module. Lanes: outside round the station (cold, open), corridor ring, ice tunnel. Domination: lab, store, boiler house.

## 3. Main mechanic: the thermal network
Three loops: **A** labs and living module, **B** store ring and corridor, **C** vehicle bay and ice tunnel. The boiler carries **two of three**. In the energy centre a valve board shows and sets them (2 s; changing takes effect over 20 s: pipes tick, lamps change from blue to amber).

| Loop warm | Loop cold |
|---|---|
| +16 °C: steady hands, clear panes, dry floor, doors open easily | −25 °C within 40 s: breath, hands that begin to shake, panes frost over from the edge (cover from sight), thin ice on the floor: one slides further and is heard less |
| C warm: the **ice tunnel thaws**: a way under the whole station, ankle deep in water | C cold: the tunnel's side arm is frozen shut |

One cannot have everything: that is the decision of the map. The board can be used every 60 s; at the start A and B are warm.
**Freeze cycle** of the store, every 170 s: 20 s of amber lamps, horn and announcement → pressure doors close (they open from inside at any time, 1.5 s) → for 25 s nitrogen fog from the floor to the eyes, −50 °C: 6 damage a second after 5 s, sight 3 m, floor of ice → vents roar, doors open, fog runs out into the corridor for 10 s.

### As built (0.29.0)
Rules in `packages/game-core/src/thermal.ts` (machines of the map kit, listed in `maps/coldStorage.ts`), ground in `maps/coldGround.ts`, picture in `engine/world/coldView.ts` and `worldLight.ts` (rime, ice, the room full of fog), models from `blender/generators/polar.py`, sounds from `tools/audio/works.py cold`.

| What | How it is |
|---|---|
| **Three loops** | A laboratories and living module, B ring corridor, C vehicle bay and tunnel. +16 °C served, −25 °C not. From one to the other 25 s warming and 40 s cooling. A match begins with C cold |
| **Valve board** in the control room | 2 s at one of three hand wheels: that loop goes cold. The board rests for 60 s after it |
| **Cold rooms** | floors ice over (one slides on), panes frost until nobody sees through them, neither people nor bots; rime grows on the walls; hands shake as K3 has it. Two plugs of ice shut the tunnel's arms while C is cold |
| **Freeze cycle** of the store | first at 75 s, then every 170 s: 20 s of amber lamps and a horn, 25 s shut, 10 s until the fog is out. After 5 s inside it takes 6 a second; one sees 3 m |
| **Six pressure doors**, four below and two on the roof | shut with the cycle; a lever inside opens each for a moment, so nobody is locked in. A bot leaves before they shut or goes for the lever |
| **Generator** | 3 s: off for 75 s at the most, 6 s of work bring it back earlier. Dark but for emergency lamps, every loop cools, the doors stay open |
| **Drill** in the tunnel | 5 s, once in a match: a wall of ice falls and a side way stays open |
| **Two rows of racks** on rails | pushed aside they open another aisle |
| **White-out** | bots see as far as people do: 24 m |

**Changed against the plan**
- In the white-out one sees 22 to 24 m, not 6: at 6 m a match outside was only luck. Ropes and stakes run from door to door all the same.
- No heaters to carry, no way through the snowcat, no vent out of a locked test room.
- Of the secrets the old camp outside and the chessboard are there; fox, voices on the radio, robot arm and the observation room are not.
- No announcement voice: a horn, lamps and words on the screen say what the store does.
- *Expedition 1958* belongs to P3.

## 4. Things to use and other ways
- **Generator**: off, everything is dark but emergency lamps, all doors stay open, all loops cool. Back on in 6 s of work.
- **Defrosting an ice wall** with the drill in the vehicle bay (one use, 5 s): opens a side way for good.
- Vent from the locked test room to the lab · roof ladder and radome · snowcat with a door on each side as a way through the bay gate · heaters one can carry (warm for 60 s) · sample racks on rails: pushed aside they open another aisle.

## 5. Secrets
Old research shaft under the generator room, with hammocks and a chessboard, the last move missing (left by *Expedition 1958*, where one sees it being played) · a fridge with a sample from 1958 labelled "do not thaw, again" · the observation room, whose window frosts from inside and then shows a drawing · a snowman outside that stands nearer each time the lights fail.

## 6. People, animals, vehicles
Level 1: aurora or whirling snow, a polar fox that keeps its distance, radio voices from the next station, a fan that turns in the wind. A lab robot arm that goes on sorting (level 2: can be stopped).

## 7. Sound
Ventilators, compressors, metal shrinking (cracks after each change of a loop), ice plates groaning, compressed air, wind far away; snow swallows everything outside. Announcement voice, dry and polite. **Find** CC0: ice cracking, compressors, snow steps; **have** parts of metal and air.

## 8. Versions
**Polar Day** (first) · **Aurora Night**: green light over snow, lamps matter · **White-out**: outside sight 6 m, a rope from door to door shows the way ·
**Expedition 1958**: the first station: wood and riveted steel, wheels on every hatch, analogue gauges, valve radios and round screens, tracked snow vehicle and sledges, wool, furs, stoves with coal instead of loops (three stoves, coal for two), gas lamps, instruments of brass. The store is a cave in the ice with a hand-cranked fan.

## 9. Zombies: "Deep Frozen"
Excellent. Loop: corridor ring (128 m), inner loop of the store (58 m), tunnel as the third. Cold loops slow the infected to 70 %, but the frozen ones do not go down for good unless they are broken. A freeze cycle stops everyone in the store. Always one warm way out. More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.6.

## 10. Assets
**Have:** snowcat, snowmobile, cargo sledge, −80 °C freezer, biosafety cabinet, centrifuges, autoclave, microscopes, lab benches, server racks, pumps, control panels, switchgear, military radios, vintage transceiver, masonry heater. **Find:** station modules, radome, sledges and tents of the fifties, skis. **Build:** modules for the destruction system, frosted panes. Materials: snow, ice (ambientCG, Poly Haven).

## 11. Performance and online
A temperature per zone, changed by the clock and three switches: 4 bytes. Frost is a mask in the glass shader driven by it. Fog of the freeze: one height fog volume, no particles filling the picture. Server works out the damage. Bots know which doors close when.

## 12. Finished when
Common list, and: every one of the seven states of the loops played with bots · nobody can be locked into the store · hands warm up and cool down as measured in the handling test `strain` · frost on a pane is the same for both sides of it on two clients.
