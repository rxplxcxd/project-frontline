# Final Cut: the studio that changes

Map 8 · ▶ built with 0.31.0; what is still open stands below. Standard: [MAP_BIBLE](../MAP_BIBLE.md).

**What breaks:** Walls of the offices, sets on the backlot street, trailers, the gate house and their light roofs break; the halls themselves, the turning stage and its sets stay (their walls turn, and what turns is moved as one piece).

## 1. Story and identity
**Varden Pictures**, the last film studio of the coast, bankrupt twice, still shooting. The director finishes his film whatever happens on the set, and takes a firefight for good improvisation.
**Feels like:** nothing is what it seems, and one can learn what is.
**From the references:** a narrow corridor of dark carved wood with violet light from above and a warm lit arch at its end, doors that lean; behind it plywood, sandbags and cables.

## 2. Plan
90 × 72 m. **Stage 1** (hall, 44 × 40 m, 14 m high) with the **revolving stage** of 26 m; **Stage 2** (28 × 30 m) with water tank and green screen; backlot street with house fronts; prop store; workshop; canteen; director's box and lighting gantries 8 m up. Teams: gate, workshop. Domination: backlot, revolving stage, prop store.

## 3. Main mechanic: the next take
| s | |
|---|---|
| 0 | bell, red lamp over the gates, "Quiet please" · 8 s |
| 8 | **the stage turns a quarter** in 12 s with all that stands on it: people ride along; the gaps at its edge close last. Flats slide on rails, hall doors roll |
| 20 | clapperboard. New set: other light, other machines (rain, wind, snow, fog), another room sound |
| 110 | next bell |

Four sets on the turntable in fixed order: so the player learns which wall is where in the next take. Each position keeps two ways across the stage and the way round it (gantry, backstage corridor). The **assistant director's desk** calls the next take early, once each round.

### As built (0.31.0)
Rules in `packages/game-core/src/stage.ts` (a machine of the map kit), map in `maps/finalCut.ts`, models from `blender/generators/studio.py`, sounds from `tools/audio/studio.json`, words and sounds in `game/stageWorks.ts`.

| What | How it is |
|---|---|
| **The revolving stage** | 26 m across, walls 5 m high: saloon, jail, bank and stable, each a quarter. First turn at 60 s, then every 110 s: 8 s of bell and red lamps, 12 s turning |
| **On it** | one is taken along and goes on looking at what one looked at; shots hit what the sight shows while it turns. Bots plan their ways round it while it moves |
| **The desk** (one on each side of the hall) | 2 s: calls the next take early, again after 20 s |
| **Walls on the small map** | turn with it |
| **Fog machine, snow machine** | each fills one side of the hall for 14 s, again after 45 s |

**Changed against the plan**
- The galleries are 5.4 m up instead of 8. No rain rig, no wind that blows flats over, no camera crane one rides, no trapdoor, no rolling shelves; the water tank on Stage 2 is dry.
- Secrets and people are not built.
- One production, *Western*. *Winter Musical*, *Haunted House* and *Space 2099* belong to P3.

## 4. Things to use and other ways
**Rain rig** over a quarter of the stage (sight, sound, wet floor) · **wind machine**: blows light flats over (they are canvas: shots pass) · **snow machine**: 12 s of white · **camera crane**, rides along its rail over the hall with one person on it (a dolly on rails, moves nobody else's cover) · **spotlights** to aim · trapdoor.
Ways: hidden box of the director between both levels · tunnel under the turntable (machine room) · prop store shelves that roll · catwalks · the front doors of the backlot: three of nine lead somewhere.

## 5. Secrets
A never shown film: its set stands behind Stage 2, with props of all maps · the double of the leading man (a dummy) sits somewhere else in each match · the outtakes: a cutting room with a monitor that shows the last death of the match from the camera crane · props that are real: one of the rubber pistols.

## 6. People, animals, vehicles
Level 1: a crew that runs off at the first shot and leaves its coffee; later an extra in the wrong costume. Level 2: animatronics. A pigeon in the lighting grid that no one ever got out.

## 7. Sound
Dead and close inside the sets (0.3 s), the big hall behind them (2.2 s): one hears by it whether a wall is real. Turntable motor, bell, clapper, wind and rain machines, projector. **Find** CC0; metal and wood **have**.

## 8. Versions: four productions
**Western** (first, "Dust over Varden"): saloon, jail, bank, stable · **Winter Musical**: staircase, ice rink, village of paper snow, curtain ·
**Haunted House** (Halloween), to be worked out fully: a Victorian mansion, corridors that seem endless (forced perspective and a mirror), doors that are only painted, a **bookcase that turns**, a **trapdoor** into the machine room, animatronics with motion sensors (a butler who bows, a rocking chair, a hand from the wall), ghosts by back projection and
light, a fog machine that fills the corridor every 70 s, an old camera that turns after people by itself, a false window with quite another set behind it. The trick: **sometimes a thing is a way, sometimes only scenery**. How to tell: real doors have worn handles, real walls ring dull, real light falls on both sides. A hidden passage leads to the room where the unreleased
film was shot ·
**Space 2099**: station with corridor ring, cockpit, airlock that works (a door each side, never both open), props on wires that float, displays on foil, fog chambers. Made of plastic and aluminium tape, seen from close up, and splendid from the camera's side.

## 9. Zombies: "Director's Cut"
Very good, *Haunted House* is made for it. Loop: backlot → Stage 1 round the turntable → prop store → workshop → backlot (150 m), round the turntable (82 m). A take changes the way of the horde; ways are worked out anew each time (four known graphs). More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.8.

## 10. Assets
**Have:** gothic bed, cabinet, commode, coffee table and statue, ornate mirror, grandfather clocks, candlesticks, chandeliers, wooden bookshelves, vintage video camera, projector, television sets, megaphone, vintage furniture, spacecraft instrument, arcade cabinets. **Find:** film camera and dolly, spotlights, saloon furniture, coffins, pumpkins, cobwebs, animatronic parts. **Build:** flats, turntable, rigs, space set. No real films, studios or characters.

## 11. Performance and online
Turntable: an angle from the clock; things on it belong to it; collision turns in steps the simulation uses for everybody (60 per second), light of each set baked for its place in front, dimmed elsewhere. Only the set in front and its neighbours are drawn. Navigation: one graph for each quarter plus one while turning (stage closed for bots, those on it stay).

## 12. Finished when
Common list, and: every quarter with people, bodies, grenades and bots on the seam · nobody is squeezed by a flat · a tester tells real doors from false ones after three matches, and not before the first · back at the first take everything stands to the centimetre.
