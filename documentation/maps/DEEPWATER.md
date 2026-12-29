# Deepwater: the platform in the black sea

Map 3 · ▶ built with 0.26.0; what is still open stands under "As built". Standard: [MAP_BIBLE](../MAP_BIBLE.md).

## 1. Story and identity

**Halden Deep**, two drilling platforms 140 nautical miles off Cape Varden, joined by a bridge. The crew was taken off when the pressure in well 6 began to rise without
a reason. The company sends people to close it, others want the core samples. In the dark, with a sea that swallows everything.

**Feels like:** alone, small, watched. Light is the most precious thing here, and it gives one away.
**Never:** cosy rooms, music, a crane that moves cover (it stands still, for the silhouette).
**From the references:** hundreds of warm working lamps mirrored in black water (*Calm Dawn* and backdrop), the flare boom far out over the sea, stacked decks on thick legs, two platforms with a long thin bridge, yellow pipework, gratings one looks through,
helideck like a tray at the edge.

## 2. Plan

Two platforms, 46 × 40 m each, bridge of 32 m between them; four decks from the waterline (0) to 26 m. Longest line of sight 58 m (along the bridge); in Flare Night nobody sees more than 9 m without light.

```
   NORTH: production                      SOUTH: living and control
   +------------------+                 +------------------+
 3 | helideck (NE)    |                 | mast, roof       |
 2 | process module   |==== BRIDGE =====| control room     |  22 m
   | pipe hall        |                 | canteen, cabins  |
 1 | pump room, wells |..service duct...| generator, stores|  15 m
 0 | splash deck      |--catwalk, raft--| boat landing     |   5 m
   +--legs------------+     black sea   +------------------+
```

| Area | Fight | Ways |
|---|---|---|
| Pipe hall | close, three dimensional, shots through gratings | bridge, stairs, ladder to pumps |
| Process module | mid-range between vessels | bridge, helideck stairs, pipe hall |
| Helideck | open, windy, highest | two stairs, net at the edge one can climb |
| Pump room, wells | loud, dark, warm steam | duct, stairs, splash deck |
| Splash deck, boat landing | wet, waves over the grating every 11 s | catwalk, raft, ladders in the legs |
| Control room | glass on three sides, sees both platforms | bridge, canteen, roof |
| Canteen, cabins | corridors, bunks, doors | control, generator, outer gallery |
| Generator, stores | noise covers steps | duct, landing |

Teams start on the helideck stairs (north) and at the cabins (south), 10 s from the bridge. Domination: wells, bridge, control room. Search and Destroy: well head and control desk. King of the Hill: pipe hall, bridge, canteen, splash deck. Capture the Flag: process module and canteen.

## 3. Main mechanic: the light belongs to nobody

### Darkness (Flare Night, and wherever the power is off)
- Moonless: sky and sea give just enough to see edges against them. Exit signs, two warning lamps and the panels of machines glow. The picture is dark by its light, never by a filter: a phone in daylight needs it readable, so there is a floor of brightness, the same for all, and a check
  of it at the start of the match.
- **Weapon lamp** (`L`, a button on touch, pad up): 24 m, cone of 26°. Others see the cone in the haze, the bright spot and the glint of the lens; from the front it dazzles within 7 m. Every weapon can carry it here, without taking an attachment's place.
- **Fairness:** friend and enemy are told apart by lamp colour (white and slightly amber) as well as by the usual marks. Bots see by the same rule: what is not lit, near or against the sky they do not see.

### The flare
| s | What happens |
|---|---|
| −8 | three short tones from the deck speakers; the launcher on the mast turns |
| 0 | crack, a white trail climbs 160 m in 4.5 s, thin light runs over the decks |
| 4.5 | **it catches**: a white flash, then deep red; all shadows are thrown at once, long and hard, and move with it |
| 5–24 | hangs on its parachute, drifts with the wind (known direction), flickers, smoke glows above it. Bright as an overcast day, but red: blood, marks and wires are hard to tell |
| 24–38 | grows orange, sinks, spits sparks; shadows creep upwards |
| 38 | goes out over the sea with a hiss; four seconds in which eyes have to get used again (the picture's exposure, as from day to dark) |

Every 100 s, ±10 s from the seed of the match. Colours: red; others only on special days. **The control room can send one up early** (once, then two flares pause), the **flare pistol** in the emergency lockers (two on the map, one shot each) lights 20 m round where it lies for 25 s.

### Severing the bridge
- **From the control room**: two people turn two keys within 5 s of each other, or one person takes 9 s (both keys, one after the other). **By force**: four marked pins, each takes the damage of two grenades.
- 12 s of warning: yellow lamps along the bridge, horn, bolts blowing one after another from the middle outwards, the deck sinks 40 cm. Whoever is still on it can run or jump for the catwalk nets.
- Then it breaks in the middle: each half swings down on its hinge, tears its cables, hits the leg; the north half falls into the sea, the south half hangs as a **ladder** between bridge level and catwalk.
- Once in a match (in rounds: once each round). Remaining ways between the platforms: **service duct** (level 1, 1.4 m high, crouching, 30 m), **catwalk** (level 0, wet, waves), **personnel raft** on its rope (4 people, 14 s, called from both sides), and the hanging half for those who dare.
  So there are four ways before and three to four after.

### As built (0.26.0)
Rules in `packages/game-core/src/rig.ts` and `lamp.ts` (machines of the map kit, `machines` in `maps/deepwater.ts`), picture in `engine/world/rigView.ts` and `torches.ts`, sound and words in `game/rigWorks.ts`.

| What | How it is |
|---|---|
| **Flare** (Flare Night) | first after 38 s, then every 100 s; three tones and words 8 s before; catches 4.5 s after the launch, red until 24 s, sinks and goes out at 38 s. It takes the place of the moon as the light that throws shadows. From the control room one can be sent up early, 2.5 s of holding |
| **Generator** | panel under the living platform, 3 s: every lamp goes out for 75 s, on both platforms; red emergency lights on batteries stay, every few metres and at every door. Starting it again takes 6 s |
| **Emergency shutdown** | red button by the process module, 3 s: white mist from three nozzles fills hall and module for 20 s; nobody sees through it, bots neither. Then 40 s until it is full again |
| **Steam valve** | pump room, 2 s: two clouds in the well deck for 15 s, then 35 s of rest |
| **Bridge** | two keys in the control room: 9 s alone, 4.5 s with two. 12 s of warning with horn, lamps and bolts, it sags 40 cm, then one half swings down on its hinge and hangs, the other falls into the sea. Once in a match |
| **Raft** | goes to and fro under the bridge by itself, 9 s from side to side with its rest; one rides on it |
| **Ways across** | bridge, service duct (crouching; bots use it, too; nothing destroys it), catwalk, raft; without the bridge the three below |
| **What lies on the bridge** | goes with it: charge and flag are found again at its end or at home, gear and tags are gone. The plan and the small map show the bridge as long as it stands |
| **Bots** | go to generator, valve, red button and keys when nobody is near, and let only what is close call them away |
| **Weapon light** | `L`, down on the pad held, a button on touch; on every dark map, on every weapon without taking a place. Bright middle of 16°, weak rim to 41°, 45 m. Whoever shines is seen as if standing under a lamp, and so is whoever the beam meets; looked into from less than 15 m it dazzles. Bots use it by character: the bold often, the sly hardly |

**Changed against the plan**
- Falling into the sea kills at once; there is no swimming yet.
- The half of the bridge that hangs is scenery, not a ladder: its lower end lies in the swell.
- In Domination and King of the Hill the bridge stays: a goal lies on it.
- Charges at the pins, flare pistols and nets are not built. Neither are sections 4 to 6 except what the table names.
- A blackout leaves red lights: without any the inside was black on every screen, and nobody would have known the way.
- Weapon lights all have one colour; friend and enemy are told apart by the usual marks.
- The raft runs by itself instead of being called: whoever waits for it stands in the open long enough.
- In Gale the splash deck does not flood yet and nobody is pushed by gusts.
- Online, people in the dark are still sent like everybody else in sight. To leave them out needs the light worked out on the server for every pair; it is on the list for the server (V22).

## 4. Things to use and other ways

| What | Effect |
|---|---|
| **Emergency shutdown** (process module, 3 s) | water mist from the ceiling for 20 s: hides, drowns lamps in haze, puts out fires; compressed air opens the two cages in the pipe hall |
| **Generator** (south, level 1) | off: panels, exit signs and bridge lamps die, doors must be cranked; on again after 6 s of work. In versions with light this makes darkness |
| **Manual crank** | opens any blocked bulkhead door in 4 s, loud |
| **Steam valve** (pump room) | a wall of steam across the main way for 15 s |
| **Legs** | ladders inside the four legs of each platform: slow, echoing, unseen |
| **Outer gallery** | round the cabins, 60 cm wide, over the sea |
| **Net of the helideck** | catches whoever falls; one can climb along it under the deck |

Falling into the sea: 6 s of cold water, ladders at three legs; whoever does not reach one is lost.

## 5. Secrets

- **The bell**: an old diving bell in the shaft of leg 3, reached by the ladder and a jump. Inside: a lamp, a logbook with the last entry, a radio that picks up the other team's horn 2 s early.
- **Well 6 breathes**: whoever stands still at its cover for 20 s hears it. In sets of four. (First clue of the zombie quest.)
- **Cabin 9**: its occupant drew the same shape on every wall; by flare light the drawings of all four walls join into the plan of the service ducts, with one that is on no other plan.
- **The helicopter**: once a match one may land on the helideck (backdrop, level 2 noise and wind), load nobody, and leave. Its searchlight sweeps the deck.
- **Emergency capsule** under the south platform: opens with the crank, launches with whoever sits in it and is hauled back 20 s later. Useless, unforgettable. Medal *Man Overboard*.

## 6. People, animals, vehicles

No crew: that is the point. Coats on hooks, warm coffee, a radio talking to itself. Level 1: gulls asleep on the boom that rise with each flare, a supply ship's lights on the horizon, once a match something large breathing out in the dark water, dolphins at dawn. *Calm Dawn* has a crew of six far away on the flare boom and crane.

## 7. Sound

Nothing musical. Bed: wind through gratings (three strengths), waves against legs from below, pumps through steel, chains. Rooms: pipe hall ringing (2.1 s), cabins dead, legs like a well (3.4 s).

| Sound | Source |
|---|---|
| **launch, climb, catching, burning, hiss of the flare** | **find**, real CC0 recordings (rocket, torch flare, firework); no synthesizer |
| wind through steel, swell against piles, spray | **find** CC0; storm beds **have** |
| pumps, compressor, generator, valves, steam | **find**, partly **have** |
| bolts blowing, girder groaning, the fall, the sea closing | layered from **have** (metal, chains, debris) and a **find** for the water |
| horn, deck speaker | **find** |

## 8. Versions

| Version | |
|---|---|
| **Flare Night** (first) | as above |
| **Calm Dawn** | 5:40, mirror sea, all working lamps still burning, fog banks between the decks at waterline; everything can be seen far; the flare boom burns by itself every 100 s, loud and hot (its deck is closed for 10 s) instead of the rocket |
| **Gale** | grey day, 11 m swell, spray to level 1; the splash deck floods every 11 s, the raft does not run, gusts push on helideck and bridge |
| **Decommissioned** | thirty years later: rust, birds' nests in the control room, plants in the canteen, half of the bridge gone from the start, holes in decks as new ways, scrapping barge alongside |

## 9. Zombies: "Graveyard Shift"

Good, with care. **Each platform has a loop of its own**: north pipe hall → stairs → process → outer stairs → pump room → pipe hall (74 m); south canteen → cabins → gallery → generator → stairs → control (70 m); with the bridge a figure of eight (190 m). Every loop keeps two stairs that never close.
Start south. The flare is friend and foe: by red light they run, in the dark they walk but are only heard. Weapon lamps slow those who are caught in the beam for a moment. Severing the bridge is a **decision for the team**: halves the map and doubles the points for ten rounds, the bridge cannot be repaired. Spawns: legs, sea, drains, cabins' ceilings.
**Boss:** the Diver, from the bell shaft. **Way out:** lifeboat, hanging free only after three winches.
Details: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.3. Extraction: a platform of this kind lies off the island as a high-value place, reached by boat.

## 10. Assets

| Need | State |
|---|---|
| modular pipes (3 sets), steam pipe run with valves, valves, handwheels, vessels, tanks, cooling pumps, compressor, generators, switchgear, control desks, panels | **have** (Poly Haven, 3dassets; Sketchfab generators CC BY) |
| lifeboat in davits, buoy, lifebuoy, ladders, helicopter, barrels, containers (as backdrop) | **have** |
| legs, decks, gratings, bridge with breaking joints, helideck, boom, derrick, diving bell | **build**: modular set in Blender from beams, gratings and rails, made for the destruction system |
| flare rocket and parachute, flare pistol | **build**, small |
| bunks, canteen, lockers, kitchen | **have** |
| painted steel yellow, grey, red lead; wet steel, rust | Poly Haven, ambientCG; wet deck **have** |

## 11. Performance and online

- **One moving light with shadows** is the flare, replacing the sun: same shadow maps, new direction four times a second. No map of the sky is worked out anew; the red comes from the light and one tint of the surroundings.
- Weapon lamps: own lamp a real spot, of others at most three nearest as spots, the rest as cone and glint only.
- Baked light exists twice: "lamps on" and "off"; the version without power uses the darker one. 
- Sea: the shader of Blackwater. Gratings: one cut-out texture, solid beyond 25 m.
- Flare: starting time and seed; bridge: state and starting time; its halves move by a formula, not by physics. Cables and splashes are decoration on each device.
- **Darkness must not be cheated**: people who are not lit and out of hearing are not sent to that client, as today with those behind walls (relevance culling).
- Destruction limit of today (nothing larger than 34 m³ breaks in one piece): the bridge is two prepared bodies, not a case for the general system.

## 12. Finished when

Common list of the [map bible](../MAP_BIBLE.md), and:
- [ ] On an iPhone at half brightness in a lit room edges and ways are still found in the dark, and a figure at 12 m without light is not
- [ ] The flare lights the same places at the same moment on two clients (two pictures, shadow edges within 0.2 m)
- [ ] Bridge severed with people on it, under it and on both sides, in every order: nobody stuck, all ways known to the bots within one second
- [ ] Both platforms alone hold a full zombie round without the other
- [ ] Brightness raised on the device gives no picture of anyone who is not sent
