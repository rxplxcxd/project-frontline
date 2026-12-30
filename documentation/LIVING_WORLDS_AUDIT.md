# Living and interactive worlds: audit and plan

Answers section 12 of the owner's directive of 2026-12-29 ([word for word](directives/LIVING_WORLDS_DIRECTIVE.md)). Written on 2026-12-29 from the
code of 0.34.0, not from memory. The directive counts six maps (its baseline is 0.29.0); four more have been finished since, so ten arenas and the
island are covered. **State (0.44.0):** built are A1 to A4, B1, B2 (lamps), B3, B4, and of D Dead Freight (0.36.0), Last Train and Sunfall's gates. Open: the rest of D, B2 for chains and cloths, B5, C, E.

## In short

1. **The rules are far ahead of the picture.** Nineteen kinds of machines and events are decided by the server and work in ten maps with bots. What the hand does with
   them is one and the same for all of them: the left fist closes round a bar that is not there, and nothing it holds moves.
2. **Others see nothing of it.** Whoever stands at a lever is not shown reaching for it, neither online nor against bots.
3. **Nothing grows in the wind.** No blade, leaf, palm or curtain moves by itself (the only exceptions are Skyhook's sheets and ropes). This is the strongest single reason why places look like models.
4. **Using a machine pays nothing.** Its effect is all there is: no experience, no statistics, hardly a hint of who did it.
5. **The base is good.** Two-bone arms with fingers, moving parts told by state and clock, loops by place, destruction, wetness and dust in the shader
   exist. What is missing are four shared pieces: *controls that move*, *hands that follow them*, *wind*, and *a small ledger for deeds*.

## 1. The maps today

"Reacts" means: seen to change through players, weapons or weather, not merely animated. Destruction (walls, panes, furniture, trees) works on all of them.

| Map | Its mechanic | Controls | Reacts | Weakest point |
|---|---|---|---|---|
| **Blackwater** | wave every 180 s, list, flooded hold, loose cargo | pumps, bay door | cargo slides, hold floods, ship rolls | one uses the pumps once a wave and hardly learns what they were good for; lamps and chains hang still in a rolling ship |
| **Dead Freight** | trains on two tracks, crane | points lever (signal box), 2 crane desks | bell, signals, rail sings, train pushes aside | lever sets only *where* the next train runs, never *whether*; the reason to pull it is thin. Weeds, wires and tarpaulins stand still |
| **Deepwater** | flares, generator, bridge that is blown | flare, generator, 2 keys, red button, steam valve | light and dark, mist, steam, bridge | the best consequences of all maps on the worst controls: plain boxes, 24 × 30 cm |
| **High Stakes** | suspicion, lockdown, all clear | security desk, chandelier winch, 3 slot machines | shutters, red light, bells, piano | the benchmark for consequences. Desk is a hold without a screen that answers; monitors are still pictures |
| **Sunfall** | tide | sluice | water level, boats rise, sand dries, clock | one control in the whole map; palms, reeds, parasols and hammocks do not move; water takes no notice of who wades through it |
| **Cold Storage** | three heating loops, freeze cycle, generator, drill | 3 hand wheels, 6 door levers, generator, drill, 2 racks | frost, ice, fog, doors, hands shake | most kinds of control in one map and the same fist for each |
| **Last Train** | train that takes people along, departures | signal desk | doors, lamps, wind of the tunnel (sound) | paper, dust and hair of the map do not feel the train coming |
| **Final Cut** | turning stage, takes | 2 stage desks, fog and snow machine | sets change, bell, lamp | curtains and painted cloths are stiff |
| **Paper Wings** | dust front, engine that blows | engine, stairs | dust, sight, push of the jet | loose panels, tarpaulins and cables stand still in a storm |
| **Skyhook** | gondolas, hoist, gusts | platforms from every floor and from aboard | gondolas swing, gusts push, cleaners duck | the best of all maps in this: sheets and ropes follow the gust that pushes people. Safety nets and rails stay still, and the mechanic is one more button |
| **Meridian Island** | plane, ring, supply crates | none | ring, crates, weather | trees and grass do not move; no machine can be used |

## 2. The interaction system

| Part | Where | State |
|---|---|---|
| Rules | `game-core/src/machines.ts` and its kinds; `ControlDef`: point, reach, seconds, `aboard` | ✅ server decides, clients follow; interrupted by letting go, firing, being pushed out of reach; one person per control |
| Over the line | `Machines.wire()` | 🟡 only the *result* travels. Who is holding what is not sent, so nobody else can be shown doing it |
| The player's hand | `client/game/works.ts` → `grasp()`, drawn by `engine/limbs.ts` | 🟠 one grip (`rung`), cut off at the length of the arm; only the points lever is followed, by 16 cm along the line of sight |
| Hands themselves | `engine/hands`, `limbs.ts` | ✅ fingers, forearm, smooth way from the weapon and back. Three grips: over an edge, hanging, round a bar. **Missing:** a finger that presses, a flat hand that pushes, a rim, a key between thumb and finger, two hands at once |
| Others' hands | `client/game/figures.ts` (`work`), `handsOn` | 🟡 exists for the charge of Search and Destroy, is not fed by machines |
| The thing itself | props and boxes | ❌ not one control has a part that moves |
| Words and sound | `*Works.ts`, prompts, bar while holding | ✅ every control has its text; 🟡 many share the sounds `lever` and `switch` |
| Touch, pad | *hold to use* on all three | ✅ tested; hands do not block looking around, walking ends the use |

## 3. Pictures and materials

What is there: photographed base textures, a second detail layer, worn edges, chips down to metal, grime from above, wetness, rime, dust, baked bounce light,
reflections of the surroundings.

| Weakness | Cause in the code | Where it shows most |
|---|---|---|
| **Controls look like prototypes** | plain boxes with a wall material (`panel()` in `deepwater.ts`) instead of models | Deepwater, Sunfall's sluice |
| **Smooth plastic on many library models** | 16 shared materials for more than 900 models (`LIB_LOOK` in `libAssets.ts`), small textures without edge wear, grime or stains: the shader that ages walls does not run on library models | furniture and machines from the library, all maps |
| **Everything is equally new** | grime follows the geometry, not the place: a kitchen floor is as clean as the lobby | High Stakes, Last Train |
| **Hanging things are rigid** | ropes, chains, sheets and lamps are part of the merged world geometry | Blackwater, Dead Freight, Skyhook |
| **Screens do not work** | pictures; no line of text changes with the state of the machine | High Stakes, Cold Storage, Last Train |

## 4. What the surroundings do not do yet

| Asked for | Today |
|---|---|
| Grass, bushes, trees, palms in the wind | ❌ no shader of vegetation knows wind |
| Bushes that notice people | ❌ |
| Dust under running feet, material by material | ❌ steps are heard on 15 grounds, but nothing rises |
| Dust and debris of hits, blasts and falling walls | ✅ by material |
| Bullets into water | 🟡 a column and a ring of spray; no wave runs outwards |
| People and things entering water | ❌ heard, not seen |
| Wakes, swell | 🟡 at boats and ship as part of the surface, not caused by anything |
| Chains, cables, sheets, signs, curtains | 🟡 sheets and ropes on Skyhook, trolleys of the zip lines; ❌ everywhere else |
| Doors after a blast | ❌ |
| Glass | ✅ cracks, falls, frosts over |
| Loose things near a blast | ✅ thrown, on all maps |
| Birds | 🟡 pigeons on Skyhook, fly off when somebody comes near or shoots; nothing else lives anywhere |
| People in the background | 🟡 window cleaners (Skyhook) |
| Secrets | 🟡 the old camp and the chessboard (Cold Storage). Every map's bible has a section 5 with ideas; almost none are built |

## 5. Experience and progress

- Experience is booked in one place, `Match.grantXp` → `tallyXp`, by source (`combat`, `medals`, `finish`, `win`); the parts add up to the whole, the
  result screen shows them. A fifth source, `world`, fits in without a second book.
- Offline the profile lives in the browser and is never trusted. Online the *room* books the experience of a match and sends it; what the player keeps is
  still written to their own browser. **So rewards online are counted by the server and not secured by it**, until accounts exist (V24, V25). Nothing in
  the game may say otherwise.
- Challenges (`ChallengeStats`) can count deeds later: "work ten machines". Not in the first step.

**Rule for the ledger** (`deeds`, kept per match by the rules, not by the picture):

| Deed | XP | Paid when | At most |
|---|---|---|---|
| Small thing (bell, radio, slot machine that wins nothing) | 5 | first time each | 15 a match |
| Working a machine | 10 | its state has really changed, and it had not been changed by the same person within its rest | 3 times per machine |
| A tactical consequence | +10 | an opponent is held up, blinded, wet, locked in or hurt by it within 20 s | 5 a match |
| For the team | +10 | the same helps a goal: point, charge, flag | 3 a match |
| A discovery | 20 | first time *ever* for this profile, once per secret | number of secrets |

Together never more than **120 XP a match**, where a win alone brings 500. Second and third time a machine pays 10 and 5, then nothing. Background
people and animals: nothing, ever. Notes are gathered into one line and wait while there is shooting.

## 6. Risks for performance

Budget: `TECHNICAL_ARCHITECTURE` section 7 (phones: under 150 draw calls and 250,000 triangles; textures 200 MB).

| Risk | Answer |
|---|---|
| Wind costs every vertex | only in the material of plants and cloth, bent by the weight already in the vertex colours or by height; off beyond 40 m; the shader is built while loading, never in a match |
| Shadows of moving leaves | far cascades stay still as today; near ones follow only from *High* up |
| Moving controls break merged geometry | one small mesh per *moving* part, instanced; about 20 a map, drawn within 25 m |
| Baked light under what moves | moving parts read the light of their place like props and movers do today |
| Trampled bushes | four nearest people as uniforms, no physics |
| Rings on water | a pool of 16 rings, evaluated in the water shader; phones 6 |
| Dust under feet | the existing pool of puffs; own feet and the five nearest others |
| Tons of small animations | everything asks *who sees me* first; nothing runs behind a wall |
| Havok | not one new body |

Measured before and after on every step: frame time in `stalls.mjs`, draw calls in `drawcalls` and `inventory.mjs`, memory in `memory.mjs`. A step that costs the phone
profile more than 0.5 ms a frame is made cheaper or left out there.

## 7. Plan by priority

P-A comes first because everything else stands on it.

### A · Interaction (shared pieces)

| | What exists | Problem | Solution | Files | Online | Tests |
|---|---|---|---|---|---|---|
| **A1 Controls with moving parts** | point and seconds | nothing moves | `ControlDef.as`: `lever`, `wheel`, `button`, `keys`, `keypad`, `pull`, `crank`, `desk`, each with axis, travel and resistance. One view (`engine/world/controls.ts`) moves the part from the progress of the hold; let go early, a lever falls back, a wheel stays | `machines.ts`, maps, new view, models from Blender | progress follows from start time | unit: progress, falling back; browser: part and hand less than 1 cm apart |
| **A2 Hands that follow** | one fist | same for all | five more grips: finger, flat hand, rim, key, pistol-grip; the hand takes its place *from the moving part*. The body steps up to the control within reach (max 25 cm), so no arm has to be cut short | `limbs.ts`, `hands/`, `works.ts` | none | hand on part at 30, 60 and 120 pictures a second; interrupted at 5 moments |
| **A3 Others do it, too** | `figures.work` for the charge | never fed | `[player, machine, control, since]` in the snapshot, only while it lasts; bots the same way offline | `net.ts`, `room.ts`, `figures.ts` | about 6 bytes per person at a control | two clients: hand of the other within 5 cm of the part |
| **A4 Deeds** | ledger of a match | no source | section 5 | `match.ts`, `machines.ts`, results | counted by the room | farming: 200 pulls give no more than the cap |

### B · Surroundings (shared pieces)

| | Solution | Cost | Tests |
|---|---|---|---|
| **B1 Wind** | one wind per map (strength, direction, gusts; the *same* gust that pushes people on Skyhook and Paper Wings), read by plants, cloth, ropes and lamps in the vertex shader | nothing on the processor | picture pairs 0.5 s apart; frame time |
| **B2 Things that hang** | chains, lamps, sheets: pendulum formula from wind, list of the ship, hits and blasts; no bodies | one uniform per thing | after a hit it comes to rest |
| **B3 Dust and spray under feet** | by the 15 grounds that steps know already | pool | none on wet ground |
| **B4 Rings on water** | from bullets, wading, falling things | pool in the shader | |
| **B5 Life** | one small flock system out of `pigeons.ts`: gulls, crabs, egrets, moths at lamps, rats; flee from people, never hide a person | instanced | none within 1.5 m of a line of sight of a goal |

### C · Material

Ageing for library models (edge wear and grime from the walls' shader, by place: `clean`, `used`, `rough`), screens that show the machine's state (one shared
canvas per map), models for the plain boxes at the controls. Priority after A and B1.

### D · What the machines are good for, map by map

Chosen from the directive's list by one question: *would somebody use it twice?*

| Map | First | Why it pays | Answer of the others |
|---|---|---|---|
| Dead Freight | **request a train** at the signal box: signal lever, then points lever; it comes 20 s later on the track you chose | moving wall of cover, cuts the yard in half at the moment *you* want it | hears the bell and sees the signals for 15 s; may throw the points again until they lock |
| Blackwater | pumps with three hand wheels, one per bay: choose the bay that floods | slows whoever holds that bay | sees the valve lamps; may turn back |
| Deepwater | switchboard: three breakers, power for two of (light north, light south, doors) | darkness where one wants it | hears the breaker; the board stands in the open |
| High Stakes | monitors that show one camera live to whoever stands at the desk | knowing instead of guessing | cameras can be shot; the red lamp on them tells. ✅ 0.45.0 |
| Sunfall | sluice lets water *out*, too; pool pump opens the way through the drain | route early or late | seen in the water everywhere |
| Cold Storage | ice is knocked off door levers; a room that has gone cold can be locked by ice | closes a way for a while | heat it, or drill |
| Last Train | hold the train or send it early | the ride is a way round | bell and doors |
| Final Cut, Paper Wings, Skyhook | first looked at after they have been played for a while | | |

### E · Secrets

Two per map to begin with, taken from section 5 of each bible: one that only tells something, one that opens a way or gives a view. No weapon, no advantage at a
spawn, and any effect on a match is seen by both sides.

### Order

A1–A4 with one map (section 8) → B1, B2 on all maps → A on all maps (each control its own kind) → D map by map → B3, B4 → C → E and B5.
In between the owner's order stands: torch, Zombies, Extraction. **A1–A3 are built before Zombies**, because barricades, levers and wall weapons need exactly these hands.

## 8. The first slice: Dead Freight, signal box

**Why this map.** It has two very different things to work (a man-high lever and a crane desk with buttons), it lies outdoors with weeds, wires and dust, its trains already
work online, and its weakest point is the one the directive names: too little reason to pull the lever. The interlocking frame is modelled (`lever_frame`), so the slice goes into
hands and consequence, not into a new room.

**What is in it**

1. *Signal lever* and *points lever* in the frame: unlock the catch, pull through 55°, it locks with a clack; heavy at the beginning, light after the middle. Both hands. Let go early: it falls back.
2. *Crane desk*: thumb on the enabling button, two fingers on the joystick, lamp on the desk; a third kind of movement.
3. *Request a train* (rules of section 7 D), with the board above the frame showing tracks, signal and time left.
4. *Deeds*: 10 for a train that came because of you, +10 if it holds up or hits an opponent, with the limits of section 5.
5. *The yard feels the train*: weeds, tarpaulins, loose sheets and paper bend in its wind, wires hum and swing, dust goes up behind it, the hook of the crane swings after it has stopped.
6. *Wind* over the map (B1), weak, with gusts.

**Done when** the hand is on the part within 1 cm at 30, 60 and 120 pictures a second with mouse, touch and pad; interrupted at five moments nothing jumps; another client and a bot
are seen doing it; pulling 200 times brings no more than the cap; two teams of bots use it without either winning more than 55 %; the phone profile loses less than 0.5 ms a picture; all
older tests of the map pass.

**Left out of the slice:** screens and ageing of all library models, animals, secrets, every other map.

## 9. What could not be judged

- How it *feels* on a real iPhone: only the owner can say (K17). All numbers come from Chromium.
- Whether people find the machines and use them: only bots have played.
- Sounds were measured, not listened to.
