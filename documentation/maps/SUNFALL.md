# Sunfall: the paradise that slowly disappears

Map 5 · 📝 conceived. Standard: [MAP_BIBLE](../MAP_BIBLE.md).

## 1. Story and identity
A resort on an outer island of Port Meridian, sold as "the last untouched lagoon". Its founder built on an abandoned tide research station and told nobody. Now the sea takes back a little more every year.
**Feels like:** holiday, warm wood under one's feet, and the way one came is under water.
**From the references:** a ring of bungalows on stilts round a turquoise lagoon, long curved jetties with a round platform in the middle, dark rocky islets, white beach, thick green on the main island; a boardwalk vanishing into a cave; in rain the warm lights of the terraces against a black sea.

## 2. Plan
104 × 84 m. Main island (south): hotel wing with terrace and pool, beach bar, mangrove edge. Lagoon (middle): ring jetty with eight bungalows, round platform with restaurant. North: rock with the cave, small marina. Heights: sea bed −1.6, jetty +1.8, hotel terrace +5, rock +9 m.
Teams: hotel (south), marina (north). Domination: pool, round platform, cave mouth. Lanes: beach and sandbank (west), jetty ring (middle), mangroves and rocks (east).

## 3. Main mechanic: the tide
Height 1.4 m, one full turn in 300 s: high 60 s, falling 90 s, low 60 s, rising 90 s. Known to all from the **tide clock** on the lifeguard tower (one hand, no numbers: one learns to read it), wet marks on the posts, birds that run to the sand when it falls.

| | Low | High |
|---|---|---|
| Sandbank (west) | shortest way north, no cover | swimming, 2.5 m/s, no weapon |
| Reef | on foot, slow, crunching | under water |
| Below the jetties | a second storey: one walks under the bungalows | gone |
| Cave | lower entrance open | only through the roof hole and the shaft |
| Boats, pontoons | lie on the sand as cover | float, turn on their ropes: cover moves, pontoons make a bridge to the marina |
| Mangroves | paths of mud | wading, loud |

Swimming: weapon away, head up, can be shot; 12 s under water. The jetties, hotel and rock never flood: **three ways stay open at any height**.

## 4. Things to use and other ways
- **Sluice** of the marina (4 s): holds the water in the lagoon 45 s longer, or lets it out early. Once per tide.
- Bungalow floors with a glass panel: opens to the water. · Rope ferry across the marina. · Parasols and curtains that can be shut: soft cover. · Pool pump: drains the pool in 30 s, way through its drain into the cellar of the hotel. · Outdoor showers: noise.

## 5. Secrets
**The cave**, whole only at low water: an old tide research station with paper rolls, a sealed locker (needs the crank from the lifeguard tower), a passage under the hotel, an air pocket behind a dive of 5 m, the emergency exit of the station into the mangroves. · Bungalow 8 is not in the brochure. · A message in shells on the sandbank, readable from the rock only. · A coconut that falls once a match.

## 6. People, animals, vehicles
Level 1: crabs that run from steps, egrets, geckos on lamps, fish in the shallows that part, a ray, a sailing yacht far out, a seaplane passing. A barman's radio.

## 7. Sound
Surf (near, far, under the jetty), cicadas that fall silent for 4 s where somebody shoots or runs (level 2: worth listening to), birds, palm leaves, ropes, wood; thatch swallows, the cave answers for 3 s. **Find** everything as CC0 recordings; water steps partly **have**.

## 8. Versions
**Noon** (first): hard light, clear water to the ground.
**Sunset**: long shadows along the jetties, lanterns.
**Monsoon Night**, a game of its own: heavy rain on thatch and leaves, sight over the open 25 m, lightning that shows the whole coast for a moment (seeded, the same for all), wind in the palms, water running off roofs, warm quiet rooms. Tide 30 cm higher. Once in a match a loose jetty tears off: its platform drifts for 60 s through the lagoon and
strands as new cover.
**Summer '74**: opening season. Vintage boats, orange and brown parasols, loungers of steel tube, hotel lettering of the time, beach buggy and saloon cars, transistor radios, rotary telephones, wallpaper, projector evening on the terrace. No flat screens, no LEDs. The research station is still in use.

## 9. Zombies: "High Season"
Very good. Loop: hotel → pool → beach → jetty ring → platform → rock → mangroves → hotel (240 m), inner loop the ring (96 m). High water drives everyone to the jetties and slows those in it to half; never all ways at once. More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.5.

## 10. Assets
**Have:** fishing boat, wakeboard boat, pontoon boat, sailing hull, dinghy rack, pontoon span, seaplane, ferns, planters, wicker, wooden cabins, buffet, bar counter, shell. **Find:** palms, mangroves, loungers, parasols, coral, crabs, egrets, 1974 cars and radios. **Build:** bungalow and jetty set from planks, posts and thatch for the destruction system. Materials: Poly Haven and ambientCG (sand, wood, rock, thatch).

## 11. Performance and online
The tide is one number from the clock, read by water plane, movement, navigation, sound and wet edge in the shader. Navigation: two layers of ways with a height each; bots leave the sand 15 s before it is too late. Boats: a formula of tide and time. Transparent water without a second drawing on phones, depth from the height map. Palms: instances, sway in the shader.

## 12. Finished when
Common list, and: two full tides with bots, nobody left on a rock or in the cave · the clock was understood by a tester within three minutes, without help · a boat never lifts, crushes or passes through anyone · in *Monsoon Night* both clients see the lightning at the same moment.
