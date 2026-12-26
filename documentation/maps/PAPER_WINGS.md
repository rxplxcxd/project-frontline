# Paper Wings: the graveyard of aircraft

Map 9 · 📝 conceived. Standard: [MAP_BIBLE](../MAP_BIBLE.md). **No crane**: the hull that a crane carried away in the first draft is gone; container and load belong to Dead Freight.

## 1. Story and identity
**Field 9**, desert inland of Port Meridian: 40 airliners parked in a crisis and never fetched. A small crew still starts one engine every day, to prove to an insurance that it works.
**Feels like:** heat, emptiness, something enormous that creaks. Then wind.

## 2. Plan
Fighting area 100 × 76 m, closed in by hulls, hangar and dunes; the open desert beyond is only seen. Hangar with test stand control (north), **test stand** pointing south through the middle, widebody hull on the ground (west, 48 m, walk-through on two levels), three cut hulls and wings (east), bus and tower (south). Teams: hangar, tower. Domination: hull, blast lane, wing field.

## 3. Main mechanic: the desert and the engine
**Dust front**, every 240 s, comes from one of two sides by the seed: seen as a brown wall on the horizon for 40 s · wind rises, tarpaulins, sand creeping (15 s) · **35 s in it**: sight 9 m outside, 20 m in hulls through which sand is blown, all distant sounds gone · it leaves: drifts have moved between two known shapes, one low way under a wing is open that was closed, another is buried.
**The engine**, a jet engine on its frame, started at the control desk in the hangar (2 s), at most every 90 s:

| s | |
|---|---|
| 0–6 | warning lamps, siren, starter whine rising |
| 6–9 | light-off, a deep blow, dust rises in front |
| 9–21 | **full thrust**: a lane of 40 × 7 m: nobody walks against it, whoever is in it is pushed 7 m/s and off their feet beyond 3 s; tarpaulins, crates and light plates fly; grenades and smoke are blown away; shots pass. A curtain of dust hides the lane from both sides, and **sand is blown off** a hatch: the way below the hull |
| 21–28 | runs down, ticks |

In the dust front the engine cuts a clear lane through the storm: 12 s of sight for the side that thought of it. Standing in front of the inlet is prevented by a grid.

## 4. Things to use and other ways
Whole hull with cargo hold: from its nose to the other side of the hangar · cut-off **cockpit** as a high post, with two ways up · wing as a narrow bridge, 1.2 m, bends under steps · emergency exit and its slide (once, 5 s to inflate, then a way down) · maintenance walkway on the tail · airport bus half in the sand · hangar gate (6 s) · fuselage stairs that can be pushed · siren test, a false alarm.

## 5. Secrets
Seat 9A with a note under it, whose answer is in another aircraft · a flight recorder that still beeps (audible below 6 m; zombie quest) · a cabin that somebody lives in, with a garden of seat cushions · the oldest aircraft has a paper aeroplane in each window but one.

## 6. People, animals, vehicles
Level 1: vultures on tails that take off before the dust front (first sign of it), a lizard, tumbleweed, dust devils far out, contrails high above, two mechanics by the engine who leave.

## 7. Sound
Wind over sand, flapping sheets, aluminium creaking and cracking in old hulls, loose plates, sand on windows, **the engine starting**. Hull: hollow 0.9 s; hangar 3 s; outside nothing answers. **Find** CC0: jet engine start and run, desert wind, flapping canvas; metal **have**.

## 8. Versions
**High Noon** (first): white light, heat shimmer · **Golden Evening** · **Full Moon**: blue desert, landing lights of one aircraft still work (switch) · **Dust Season**: it never quite clears, sight 45 m, fronts every 150 s, everything ochre, the hangar sealed with plastic sheets.

## 9. Zombies: "Final Boarding"
Good if the arena stays closed: loop hangar → hull → wing field → bus → tower → hangar (172 m), inner loop round the test stand (68 m). The desert is out of bounds, seen but fenced by hulls. The front changes sight and hearing, not the ways of the horde. The engine is the strongest trap of all maps. More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.9.

## 10. Assets
**Have:** regional jet airliner, business jets, small aircraft, biplanes, warbird, tiltrotor, C-17 shape, aircraft tug, luggage cart, catering truck, hangar, control towers, compressor, workbenches, suitcases. **Find:** jet engine, airliner cabin and seats, passenger stairs, airport bus, vulture. **Build:** cut hulls from modules (walls, windows, frames) for the destruction system, test stand. No airline names: faded liveries of our own.

## 11. Performance and online
Front: starting time, side; the sight comes from fog in the shader, never from particles alone, and is the same on every quality setting. Thrust: a volume with a push in the shared movement code, known to prediction, so no correction. Flying crates: decoration unless they are cover, then a formula. Dunes: two height maps mixed by time, movement reads the same mix.

## 12. Finished when
Common list, and: in the front an opponent at 12 m is seen on no device and with no setting · pushed by thrust with 150 ms delay without a jump of more than 10 cm · no shape of the dunes buries a person, a body or a flag.
