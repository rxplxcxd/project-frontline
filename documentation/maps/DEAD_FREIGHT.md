# Dead Freight: the logistics machine

Map 2 · built and playable in three versions · mechanic, secrets and further versions **conceived** 📝. Standard: [MAP_BIBLE](../MAP_BIBLE.md). Code: `packages/game-core/src/maps/deadFreight.ts`.

## 1. Story and identity
Meridian South, the freight yard of the port. Goods are moved, sorted and loaded here at any hour, whatever happens between the wagons. Somebody has put a wagon on the list that nobody ordered (operation texts exist).
**Feels like:** a machine that goes on working and does not care about you. Who knows its rhythm owns the yard.

## 2. Plan
Built: tracks through the middle, two halls, signal box, container stacks under the gantry crane, engine shed. Lanes: hall side, tracks, container side. The mechanic uses what stands there: main track, loading track, the crane's rails, signal box.

## 3. Main mechanic: shunting (built, 0.24.0)
Two machines with rhythms and signals of their own, that one can learn and interfere with.

**Trains** (first after 45 s, then every 110 s, from the west and the east in turn): bell, "Train coming" with the name of the track, rails that sing (8 s) → an
engine and five wagons, 88 m long, at 6.2 m/s: a wall that moves for about 14 s at any one place, with two flat wagons to ride on, crates and a container on them for cover.
It cuts the yard and hides whoever runs along. Whoever stands at its edge is thrown aside and hurt; whoever stands between the rails in front of the engine dies.
Whoever is still on it at the end of the yard is set down beside the track.
**Points** (signal box upstairs, lever, 2 s): the next train takes the **loading track** instead: the main track stays open, the container side is cut. The change is
told to everybody; once a train is announced, its track stays.
**The gantry crane, the only one of all maps:** lifts a container over 6 m, carries it to the next of three gaps between the standing trains and sets it down:
North Gap, Middle Gap, South Gap. Where it stands, that way through is closed; the two others are open. Called at one of two desks (1.5 s), north beside the loading
track and south beside the main track. The load waits above whoever stands under it. If nobody calls it, it goes on by itself after 150 s.

**Changed against the plan, and why:** six vehicles instead of seven and 6.2 instead of 5 m/s, because a train that takes 26 s of every 110 closes the yard for a quarter of
the match. No open boxcars to walk through while it drives: at that speed one is through the door before one has aimed. The crane goes round three gaps in a fixed order
instead of being sent to any place: one glance at the yard tells what comes next. The step up to the hall roof fell away; the crane does not reach the hall.
The tank tower and its ladder moved 3.6 m north, because the loading track runs where they stood.

## 4. Things to use and other ways
- Boxcar with an open flap: through the standing train on the siding.
- **Freight tunnel** under the tracks, hall to container side, 28 m, dark.
- **Maintenance pit** between the two halls, crouching, under a locomotive.
- Skylight of the signal box from the hall roof.
- Crack between container stacks: 45 cm, sideways, no weapon up.
- Hall gates (switch, 3 s) · turntable in the engine shed: turns with the locomotive on it, opens one of three doors · buffer lamp switch: the lights of a hall.

**Places of the modes today**: Domination at the water tower, the level crossing and the fuel depot; Search and Destroy
with A among the trucks in the south and B in the engine shed in the north, the trains between them; the attackers come from the west. King of the Hill, in this
order: level crossing, loading dock, engine shed, south yard. Capture the Flag: one flag in the wagon works in the west, the other in the east yard beside the diesel depot.

## 5. Secrets
Wagon 0417 with the seal of Container 7-Bravo · the signalman's radio, on which one can hear the crane driver and learn the next place 10 s early · a dog's kennel with a bowl that is full in one match and empty in the next · the timetable in the signal box is correct to the second, and lists a train at 00:00 that never comes (zombie quest).

**Built (0.35.0):** frame of levers in the signal box (points, and a second lever that calls the next train, there 22 s later), desks at the crane's three controls; hands that take hold and move with the thing, block lamps, experience with a ceiling.

## 6. People, animals, vehicles
Level 1: a crane driver in his cab, forklifts in the distance, trucks at the gate, port cranes far off, crows on the wires, a yard dog that barks from its run when somebody passes (level 2: tells where one is).

## 7. Sound
Couplings running through the train like dominoes, brakes, rail singing, bell, loudspeaker with codes, distant port, dog. Halls 2.6 s, tunnel 1.8 s. **Find** (CC0): freight train passing, couplings, brakes, bell; **have:** metal, chains, gate.

## 8. Versions
Fog at Dawn, Clear Dusk, Overcast Day, Clear Night (built).
**Steam Age 1950**, consistent and not the same yard in sepia: steam locomotives and wagons of wood and riveted iron, semaphores with wires, lever frame, coal stage and water tower (with a spout one can open: a curtain of water), lorries, handcarts and jute sacks of the time, enamel signs, uniforms, gas lamps, office with
typewriter and telephone. The crane is a steam crane on rails with a hook and a wooden crate, same three places. No containers: stacks of crates and sleepers of the same size. **Sound:** steam, whistle, shovelling coal, clicking of the frame, block brakes.
**Snowed in** (night, winter): drifts as cover, a snow plough as the first train, breath, muffled steps.

## 9. Zombies: "Night Shift"
**Built (0.36.0)** as a first version: [bible](../ZOMBIES_MODE_BIBLE.md), section O. Below the plan.

Excellent. Loop: hall 1 → tunnel → containers → signal box stairs → tracks → hall 1 (165 m). The train changes the ways for 26 s and mows down what stands on the rails, points included (half). Never a dead end: tunnel and footbridge stay open. More: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.2.

## 10. Assets
**Have** (CC0): diesel and electric freight locomotive, well wagons with double stacks, hopper wagons, tank wagon, autorack, intermodal flat, containers, forklifts, trucks, overhead crane, workbenches, cable reels. **Find:** steam locomotive, wooden wagons, water tower, semaphores, 1950s lorry; **build** if there are none: steam crane, lever frame.

## 11. Performance and online
Train, load and points are functions of the clock and two numbers (track, place). Wagons one stands on carry the player by their speed, as the island's lifts will. The load is solid all the time; the graph of ways has three states times three. Wagon wheels turn in the shader.

## 12. Finished when
Common list, and: riding, jumping on and off, being pushed and shooting from the wagon for ten trains with two clients and 150 ms delay without a correction of more than 10 cm · container set down in every order, nobody under it · with closed eyes one can say whether the train takes the main or the loading track · nothing in *1950* is younger.
