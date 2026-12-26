# Character and animation pipeline

Since 0.12.0 the people of the game are 27 individuals, three for each side, with a face, a job and clothes of their own.
Their bodies and their movements are recordings of real people (Microsoft Rocketbox, MIT), dressed, marked and dyed by our own
scripts. What you see of yourself, hands, gloves and sleeves, comes from scans of real ones, dressed like the person you play;
the weapons are our own models. This page says where each part comes from, how it is built, how
the game drives it picture by picture, and what is still open.

## 1. Sources

| Part | Source | License | Where |
|---|---|---|---|
| Bodies, heads, clothes, pictures | **Microsoft Rocketbox Avatar Library**, 29 of 115 people | MIT, Copyright (c) 2020 Microsoft | not in the repository (gigabytes); `blender/people/SOURCE.md` says how to fetch them |
| Standing, walking, running, kneeling | recorded movements of the same library; the poses for sliding and lying are worked out from them | MIT | `blender/people/clips.py` names every clip |
| Falling, dying, the grip of a pistol | Quaternius **Universal Animation Library** (Standard, free edition) | CC0 1.0 | `blender/vendor/quaternius-ual/UAL1_Standard.glb` |
| Emblems, names, stripes, identity cards, camouflage prints, colours, combinations | our scripts | project-original | `blender/people/patches.py`, `cloth.py`, `cast.py` |
| One's own hands, forearms, gloves, sleeves | five scans by Just8, Diana Liu, Eve Bat Studios, csheffield and Metazeon; the mesh beneath from the MakeHuman base body (CC0); field glove and grips our own | CC BY 4.0, authors named in the game | `blender/hands/SOURCE.md` |
| Weapons and attachments | six weapons, and the kit of sights, optics, muzzle devices, grips and laser, all designed for this game | project-original | `blender/generators/guns.py`, `blender/generators/kit.py`, helpers `blender/lib/gun.py`, `blender/lib/smart.py` |

The MIT licence asks for one thing: its notice travels with every copy. It lies beside the figures
(`apps/game-client/public/assets/people/LICENSE.txt`), inside the file of the movements, and the library is named under
Settings, Credits. `tests/unit/assets.test.ts` fails if the notice is missing. The license register is
`content/ASSET_LICENSES.md`.

## 2. Build (Blender, headless `bpy`)

`python blender/people/build.py --out <dir> --size 2048 [person …]` (about a minute each) → one master GLB with pictures of
2048 px per person; `node tools/pack-people.mjs <dir>` → `apps/game-client/public/assets/people/`.

1. **Off with everything real.** Flags, ranks, unit badges, names, the lettering of police and fire brigades, brands: the cloth
   beneath is healed from its surroundings.
2. **On with ours.** Emblems, names and stripes of the nine invented sides, drawn from the shapes the interface uses and sewn
   on along the folds; cloth dyed in the side's colours; printed camouflage in three tones of our own.
3. **No face twice.** Heads, helmets and bodies are recombined where two people of the library would have looked alike.
4. **One page per person.** What nobody can see (cloth under vests, inner sides of pouches) is left out, the rest is laid out
   anew on one page. Colour and relief are carried over; roughness and metal are worked out from the library's shine maps.
5. **Onto the game's skeleton** (65 joints, `skeleton.json`, plus eyes and lids). Everybody keeps the proportions they were
   recorded with and stands with the eyes at 1.63 m, where a head shot has to hit.
6. **Worn, not hung up** (`worn.py`). The library's people stand with their arms spread, the game's never do. The shade in the
   folds is therefore the mean of six stances of the game (weapon at the hip, aiming, crouched, running twice, sliding;
   `poses.json`, written by `tools/look/poses.ts` from the game's own code). Cloth that lies folded away under the arm or in the
   groin and is drawn out over a hand's breadth in one of them gets the pattern of the cloth beside it, moved there as with a clone
   stamp and as large as it is there: a dark spot of the print as small as a finger nail used to become a black patch.
7. **Two bodies.** Close by 5,900 to 13,900 triangles for the body, plus hair, glasses and visors; far away one body of 2,600
   to 4,200. Both share their corners, so the far one costs nothing but its index list. Glass and hair stay on far away.
8. **Three sizes of pictures.** 512 px inside the GLB, 1024 and 2048 px beside it. In a match a phone shows the 512 px and a PC
   the 1024 px; whoever stands on the platform of the menu gets the next finer ones. All are WebP, squeezed into ASTC or BC
   while loading.

`python blender/people/clips.py` carries the movements over: joint by joint onto the skeleton, cut into loops of one step with
each foot, calmed in the upper body (which aims in the game), kneeling and running bent so that the head stays where the game
hits it. There is one set for women and one for men, because their legs differ. The stance of somebody ready to shoot (`ready`:
feet apart, the left one ahead, knees bent) is worked out from standing. All of it is 97 KB (`moves.gz`).

`python blender/people/portraits.py` photographs everybody for the interface: card on the ready platform, death card.

## 3. Runtime (client)

| Module | What it does |
|---|---|
| `engine/people.ts` | who is there: fetches people, keeps those of the match, lets the others go; somebody of the same side stands in while one is on the way |
| `engine/moves.ts` | reads and mixes the movements |
| `engine/characters.ts` | the figure: wears a body, moves it, carries the weapon |
| `game/figures.ts` | one player as others see them: reads off the rules what the body does (edge, ladder, rope, what is in the hands) and has the figure do it; what is heard of it |
| `engine/otherHands.ts` | what a figure holds instead of the weapon, and its hands on edges, rungs and bars |
| `engine/grip.ts` | how a hand closes round what it holds |
| `engine/contactShade.ts` | the dark under feet and bodies |

- Characters do **not** use Babylon's animation groups: each figure mixes the samples itself, which costs a few hundred small
  sums and leaves room for the layers a shooter needs.
- Draw calls: one for the body, one each for hair and glasses where somebody has them; far away one in all. The weapon in one
  piece beyond the same distance.
- At most two sides meet in a match, so at most six people are in memory.

### Animation graph (per frame, in order)

```
movements by speed ─► leg yaw ─► spine aim ─► weapon placement ─► arm IK ─► fingers ─► face
  idle, ready, walk,  toward     pitch/yaw    hip ↔ ADS anchor,   two-bone   round grip    eyes rest on
  jog, run, kneeling, movement;  spread over  swap dip, recoil    IK to      and handguard something,
  slide, lying, air   backing =  5 joints,    kick                grip_R /   both closed   lids blink
                      reverse    cheek to                         grip_L     by engine/
                      playback   the stock                                   grip.ts
death: recorded fall, or Havok ragdoll (all six graphics profiles allow ragdolls)
```

| Layer | Rule |
|---|---|
| Movements | From one gait to the next faster one by speed: standing below 0.3 m/s, walk 1.94, jog 2.98 (men) / 3.20 (women), run 5.04 / 5.45 m/s; kneeling still ↔ walking; sliding, lying and falling are poses with a little life. Weights ease at 10/s. All gaits share one clock that runs as fast as the ground asks for, so feet do not skate. |
| Leg yaw | The movements only run forwards. The lower body turns up to ±1.25 rad toward the direction walked; beyond 112° (90° when already backing away) they run in reverse. What is left (nobody turns the hips all the way round to go sideways) the feet make up for: their path is turned about the pelvis into the direction walked (`balance`), so a foot that bears the body stays where it stands. |
| Pace | The clock of the gait runs as fast as the ground under the feet asks for, between 0.45 and 1.75 times the recorded pace. A foot that takes over the body (`landed`) is what others hear as a step. |
| Spine aim | Aim pitch and yaw are spread over spine_01..Head with fixed shares; looking up and down is mostly the neck's work. Aiming down the sights lays the cheek on the stock; whoever runs leans into it. |
| Balance | **The head stays where the game hits it.** Whoever leans over a weapon or looks down from a deck puts the hips back by as much, the feet stay where they are and the knees make up for it (two-bone IK for both legs). The middle of the head is never more than 15 cm from the middle of the head zone (radius 15.5 cm), at any aim up to 34° up or down and at every speed; it used to be up to 34 cm. Landing bends the knees instead of pushing the feet into the floor. |
| Stance | Whoever holds a weapon stands the way shooters do: left foot ahead, hips and chest turned away by 24° (12° with a pistol), head turned back to the target. It fades out while carrying, sprinting, sliding and lying. When the aim has turned more than 34° away from the feet, or after a stop, the feet follow in small steps instead of turning on the spot. |
| Weapon | Placed in world space between a hip anchor and an ADS anchor by the aim amount; the butt sits at the shoulder (its distance from the grip is read from the model), a pistol 40 cm before the eye. Dips while swapping, kicks back when firing. Always at least 26 cm before the chest, so no forearm ends inside the vest. |
| Arms | Two-bone IK onto the weapon's `grip_R` and `grip_L` points. Half of a hand's turn happens in the forearm, as it does in life; the left hand slides back along the handguard when the arm is too short. |
| Fingers | Both hands are **laid round the weapon's true shape**: its cross-section at the grip is read from the model in slices of 4 mm, then the palm comes to rest and every finger bends, joint after joint, until it touches. The right index finger lies beside the trigger, the thumb goes round the back; on the pistol the left hand closes over the right one. Learned once per person and weapon while a match loads. |
| Carry | `RigState.carry` 0 to 1: nothing to shoot at. Long guns lie low across the body with the muzzle down, a pistol in both hands before the belt. Used in the menu and the results. |
| Face | Eyes rest on what `RigState.look` names, at most half a right angle to the side; lids close every 1.6 to 6 seconds. Only close by. |
| Death | The recorded fall blended in, or a Havok ragdoll with an impulse at the hit joint (head or chest). |

Hit names: the game's hit and ragdoll joints (`j_head`, `j_chest`, `j_hand_R`, ...) map to the skeleton's joints
in `JOINT_BONE`, so game-core hit zones did not change when the bodies did.

### Light and shadow

- People take the light of the place they are at (`worldLight`), with a floor below which nobody sinks: an opponent in the
  darkest corner is still a shape one can see.
- The far body throws the shadow, near or far, together with the weapon in one piece; where the profile has a sun's shadow map
  the player's own body throws one too, in first person as well.
- Under feet, knees and bodies lies a soft dark patch on the floor (`contactShade.ts`), one draw call for everybody. It works on
  every profile, also where there is no shadow map.

### Tests

`tests/unit/people.test.ts` loads all 27 as the game does and measures them: eyes where the game hits a head (standing, walking,
running, kneeling, sliding), feet on the floor, both hands on every weapon with their fingers round it and none of them inside
(27 people × 6 weapons), no wrist or arm bent further than one can bend it, in nine stances, and the head inside the zone where
the game hits it with both feet on the floor, picture by picture in sixteen situations.
`tests/unit/figures.test.ts` plays by the real rules and measures what others see: a standing foot goes at most 12 % of the speed in eleven
ways of walking (measured: 2 to 7 %; before 0.19.0 it was 40 to 70 %), each is heard within 85 ms, and hands lie where they hold on while climbing,
vaulting, on a ladder and on a rope. `tests/unit/others-online.test.ts` compares what a second player is shown over a slow line (up to 180 ms, uneven)
with what the server had at that moment: the same movement within 45 ms, the same thing in the hands within 60 ms.
How far feet slide: `npx tsx tools/look/slip.ts [who] [actions]`; figures as strips: `npx tsx tools/look/others.ts <out.jpg> <weapon> <actions>`.
Pictures from the running game: `node tools/look/figures.mjs`; without a browser as plain shapes: `tools/look/posed.ts`.

## 4. Attachment sockets (weapons)

Every weapon GLB carries empties the client reads as points (`t.points.*`); the gunsmith mounts
attachments on them and the rigs put the hands on them.

| Socket | Used for |
|---|---|
| `optic_mount` | red dot, holo and Ranger 3x; the LR-50 carries its scope there from the start |
| `iron_rear`, `iron_front` | folding, ghost ring and notched iron sights (`IRONS` in `engine/sightLine.ts` says which weapon wears which). An optic replaces them |
| `muzzle_mount` | compensator, suppressor, flash hider. Every device brings its own `muzzle` point, where flash and tracer start; a weapon's own `tip` is hidden under it |
| `under_mount` | vertical / angled grip; the left hand moves to it |
| `laser_mount` | laser module |
| `mag` (node), `mag_end` | magazine, animated on reload; extended and quick magazines lengthen the weapon's own one at `mag_end` |
| `grip_R`, `grip_L` | right and left hand targets (viewmodel and third-person IK) |
| `muzzle`, `eject`, `sight` | muzzle flash and tracer start, shell ejection, the point the eye looks through |

### Sight picture

Sights, optics and muzzle devices are one kit with one texture set (`blender/generators/kit.py` →
`assets/weapons/kit.glb`). Three rules keep the target visible with any combination:

1. **The eye sits where the glass has the right size.** `SIGHTS` (`engine/sightLine.ts`) gives every sight a
   share of the picture's height; `eyeDistance` turns that and the field of view into the distance from the
   eye. The raised weapon turns around the eye, not around the hand, so sway, recoil and quick turns move
   the picture as a whole and never pull front and rear sight apart.
2. **The window is kept free.** `SightGlass` (`engine/optics.ts`) first draws an invisible pane into the depth
   buffer: no part of the weapon can appear inside the glass, whatever is mounted in front of it.
3. **The lit mark has no place on the glass.** It is drawn by viewing direction, along the barrel, like a real
   collimated sight: it always shows where the bullet goes. Its colour is a setting (Settings → HUD).

`tests/unit/sights.test.ts` draws every weapon with every optic and muzzle device from the player's eye in three
screen formats and at three fields of view and fails if anything covers the window or the space above the front
post. Pictures from the running game: `node tools/look/sights.mjs`.

Convention in Blender: forward −Y, up +Z, optic rail at the origin; the glTF export converts to the
game's axes. New weapons from external packs need these empties added by an importer.

The weapon is not parented to a hand but placed in world space, and the hands follow it (IK), which keeps first and third
person consistent.

## 5. Mixamo (terms check)

Not used. Downloading needs an Adobe ID, which only the owner can create and sign in with; nothing
here stores or asks for credentials. The Adobe Mixamo FAQ (helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)
could not be read: after the host was allowed in the network policy, Adobe's CDN answered
`403 Access Denied` to the download client (2026-12-18). Its terms are therefore **not checked**
in this session, and the block is not worked around. Until they are, no Mixamo file goes into the repository. If the owner
wants Mixamo clips later: they download them with their own account, we read the FAQ terms first,
and the clips are carried over to the game's skeleton (`blender/people/clips.py`).

## 6. Open items

1. One's own hands are real since 0.15.0 (section 7); loading (0.16.0) and everything one uses (0.17.0, section 8) have movements of their own.
2. No rifle poses among the free recordings: aiming comes from IK, strafing is leg yaw on forward movements. A rifle strafe set
   would look better at walking speed.
3. Reloading, throwing, healing and striking in third person are still simple movements of the arms (K8).
4. Landing, flinching and rolling clips are at hand in both libraries and not used yet.
5. Others' hands are simple when looked at from half a metre: 5 fingers, few corners.

## 7. One's own hands (first person)

How the models are made: `blender/hands/SOURCE.md`. This is how the game uses them (`apps/game-client/src/engine/hands/`).

| Module | What it does |
|---|---|
| `wear.ts` | `WEAR` says what each of the 27 people wears: hand (strong, slim, leather, field glove, without finger tips), sleeve (field jacket, bomber jacket, shirt, knitwear, none), size. `Wardrobe` fetches only what the player needs and keeps the last two outfits |
| `bones.ts` | the sums: a grip is wrist, turn of the wrist, direction of the forearm and 23 angles of fingers and palm; mixing two grips; shoulder, elbow and wrist from it (two bones; the elbow hangs down and outwards, the forearm follows the direction the grip asks for as far as arm and wrist allow, half of the wrist's turn happens in the forearm) |
| `arm.ts` | one arm on the graphics card: hand, forearm and sleeve on one skeleton of 21 joints. The right arm is the left one behind a mirror |
| `paths.ts`, `reloads.ts` | the ways of the hands while loading, a table for each weapon (WEAPON_HANDLING.md section 6) |
| `viewmodel.ts` | who holds what: right hand on the grip, left hand on handguard, vertical or angled grip, magazine, shell or thing; the way from one to the other; the blow; everything the weapon does (weight, sway, recoil, reload) carries the hands along |

- **Grips** (`hands/grips.json`) are worked out beforehand by `blender/hands/grip.py`, 50 for each of four hands: strong and slim, bare and in leather.
  All gloves are cut like the leather one. Each finger closes until skin meets surface; the trigger finger has three places (along the
  receiver, before the trigger, on it).
- **Arms start at real shoulders** below and behind the camera. When a blow takes a hand further than an arm reaches, the upper arm, which nobody
  sees, gives way, never the wrist. The other way round, what one aims with is nearer to the eye than an arm would have it: the shoulder goes
  back until the arm has 88 % of its length, 95 % with a pistol, or the wrist would have to bend by 90° and more.
- **Online** the server names the side with the map (`where`), so the outfit is loaded before the first picture.
- `tests/unit/hands.test.ts`: everybody who can be played has the hands and sleeves they were painted for; every kind of hand and glove holds
  every weapon (also by its vertical and angled grip), its magazine and every thing one carries, at most 3.5 mm inside it and the fingers that
  hold it within 5 mm; the shell and whatever lets a bolt go lie in the fingers; a wrist in the picture bends at most 62° at the hip, aiming,
  sprinting, before a wall and taking the weapon up. `reload-ways.test.ts`: at most 65° while loading, and no hand on its way through
  weapon or magazine (deeper than 6.5 mm in two pictures of 1/60 s at most). `sights.test.ts`: the thickest gloves cover no sight.

## 8. Grenades, medicine, armour plate (first person)

| Module | What it does |
|---|---|
| `blender/generators/items.py`, `bags.py` | the models: `p_<thing>` with one mesh per moving part, each with its pivot, and named points (ring, mouth, latch). First-aid kit and medical case are scans or models of others (credits), everything else is made here. All share two sets of pictures |
| `engine/gearMoves.ts` | a table for each thing: stops of both hands and of the things, what they hang on (belt, hand, arm, another part), when parts turn, what is heard and what falls |
| `engine/gearView.ts` | plays it: brings the weapon out of the way and back, hangs things on hands, gives up half way, tells when the hand lets go of a grenade |
| `engine/band.ts` | the bandage: strips of cloth laid round the real shape of sleeve or skin, row by row; the compress is pressed on the same way |
| `game/inHand.ts` | what the rules say one has in the hands, at the time of the picture |
| `engine/gearFx.ts` | grenades in the air, pouches on the ground, the line one aims with |

- **The rules lead.** `gear.ts` says how long a thing takes; the movement is written so that it is done in that moment. Healing, plate and throw
  happen when the hands have done it.
- **A thrown grenade is one thing.** It is seen in the hand until that opens, and then flies from there onto the way the rules have worked out since the
  button was let go; after a quarter of a second it is on it. The aiming line is integrated in the same steps as the flight, bounces included.
- **Breaking off** is allowed at any time. What is in the hand is put away or falls, what lies on the arm goes with it; the weapon is up again 0.2 s later.
- **Tests:** `gear-motion*.test.ts` (nothing jumps, floats or goes through a hand; the same at 30, 60, 120 pictures a second; given up at any moment;
  the weapon hangs out of the picture; every sound is recorded), `in-hand.test.ts`, `gear.test.ts`, `online.test.ts`; in the running game
  `npm run test:handling` parts `items` and `phone`. Pictures: `npx tsx tools/look/hands.ts out.jpg kv7 bandage,plate,frag`, and
  `tools/look/hold.mjs` for the finished game.

## 9. One's own body (first person)

| Module | What it does |
|---|---|
| `game-core/movement.ts` | the way over an edge (`MantleState`, `mantleAt`), ladders, the eyes on their way between two postures |
| `game/grasp.ts` | what one could hold on to: edges of the real walls, rungs, the bar of the trolley, the ground when lying down |
| `engine/limbs.ts` | brings the hands there and holds them while the body moves past; the weapon hangs at one's side meanwhile |
| `engine/postures.ts`, `swap.ts`, `inspect.ts` | the weapon while lying down, crawling, getting up, sliding; put away and drawn; looked at |
| `game/cameraMotion.ts` | what the head does: leaning into a sprint, the pull of crawling, coming down on the elbows |
| `engine/trolleys.ts`, `blender/generators/rope.py` | the trolley of a zipline: waits, carries, rolls back |
| `game/bodySounds.ts` | what is heard of it, in the picture in which a hand or a knee lands |

- **The rules lead.** The body goes where `movement.ts` says, the hands take hold of what is really there. The weapon is back up before it may fire.
- **Hands stay where they are.** A hand on an edge or a rung keeps its place in the world while the eye moves; it changes only when the arm would
  get too long or the next rung is due.
- **Nothing is measured per picture**: springs are solved exactly, ways run by time, so that 30, 60 and 120 pictures a second look the same.
- **Tests:** `on-the-world.test.ts`, `swap.test.ts`, `postures.test.ts`, `body-sounds.test.ts` (real session, camera and hands without a browser, helper
  `mover.ts`); in the running game `npm run test:handling` parts `body` and `phone`. Pictures: `npx tsx tools/look/hands.ts out.jpg kv7 climb,ladder,prone`,
  `node tools/look/moment.mjs`.
