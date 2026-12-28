# Weapon handling

How a weapon moves in the hands, where its shots go, and how both are checked in the running game.
Code: `packages/game-core/src/weapons.ts` (`build`: what a weapon weighs and how it is balanced), `packages/game-core/src/recoil.ts`
(where a shot throws it), `packages/game-core/src/body.ts` (the state of whoever holds it), `apps/game-client/src/engine/handling.ts`
(the model), `engine/viewmodel.ts` (puts it on the screen), `game/cameraMotion.ts` (the head), `game/game.ts` `underSights` (where the
shot goes), `game/signs.ts` (what one hears and sees of a body at work), `core/spring.ts`.

## 1. One model

There is one description of a weapon, and everything one feels follows from it: loaded mass, length, reach from the hand to the
muzzle, balance point ahead of the hand, with or without a stock. Attachments change it (a suppressor is 0.48 kg at the muzzle).

| Weapon | kg | Length | Hard to turn (KV-7 = 1) | Swings per second | Muzzle stays behind |
|---|---|---|---|---|---|
| P9 | 0.95 | 0.22 m | 0.73 | 3.8 | 20 ms |
| VX-9 | 2.6 | 0.67 m | 0.85 | 3.3 | 22 ms |
| KV-7 | 3.7 | 0.84 m | 1.00 | 2.8 | 24 ms |
| M-12 | 3.6 | 1.02 m | 1.13 | 2.4 | 26 ms |
| SR-3 | 5.2 | 1.29 m | 1.43 | 1.9 | 30 ms |
| LR-50 | 9.4 | 1.47 m | 1.94 | 1.4 | 36 ms |
| KV-7 with suppressor, long barrel, extended magazine | 4.9 | 1.09 m | 1.27 | 2.2 | 28 ms |

What acts on it, all in the same place and at the same time (`Handling.update`):

| Cause | Effect at the hip | Effect on aimed sights |
|---|---|---|
| Turning | the muzzle stays behind and swings past when the turn ends | at most 0.43° |
| Starting, stopping, sidestep, jump, landing | the weapon wants to stay where it was; its heavy end more than the grip; a lean while the sidestep lasts | a quarter of it |
| Steps | in step with the feet and the sound; a heavy weapon answers later; no two steps are alike | small |
| Breath and hands | it rises and sinks, never repeats | 0.1° to 0.2° standing, less crouched, least lying |
| A shot | own kick per class, back into the shoulder, a slow push behind it in long bursts | the same, damped |
| A wall in front | the muzzle goes up and the weapon comes back before it reaches into the wall | the same |
| Exhaustion, stress, cold (section 5) | the hands wander further, the breath goes deeper and faster, a fine tremor | the same: from 0.09° rested to 0.27° when everything comes together (KV-7) |

All springs are solved exactly for the length of the picture (`Spring.step`), so 30, 60 and 120 pictures a second show the same
movement. The setting "Weapon sway" scales what is only seen; the breath in aimed sights is not scaled, because it moves the shot.

## 2. The view on a shot (`recoil.ts`)

Automatic weapons climb and wander the same way in every burst (`recoil.path`, KV-7 and VX-9), with a little scatter: a player can
learn them. Single shots fall to either side. The climb is a movement, not a jump; off the trigger about half of it comes back, but
never what the player has already pulled down.

## 3. What the sights show is where the shot goes

- Before a step of the match the client works out where the eye will be (`Session.ahead`), looks along the sights of the weapon as it
  is drawn (`underSights`: barrel or glass, breath, sway, the camera's nod, shoulder view), and sends that point with the input
  (`PlayerInput.at`, millimetres on the wire).
- The simulation shoots from the eye of the body to that point. It takes a point only if it lies within 37° of the view
  (`AIM_OFF`), so nobody can shoot sideways; spread is added afterwards as before.
- The lit mark in a glass stands where the weapon points, not in the middle of the picture (`engine/optics.ts`).

## 4. Rules of the trigger

- The rate of fire is the same at every frame rate: a shot that falls between two steps is not carried into the next interval.
- A pull that comes up to 0.15 s too early (sprint not over, weapon not up, magazine not quite in, last shot too recent) is remembered and fires then.
- **Telescopes and the fire button** (touch and touchpad, Aim-on-Fire on): holding the button raises the telescope, one aims while
  holding, letting go shoots. A short tap shoots as soon as the picture is there. Settings → Controls → Aiming → "Scoped rifles":
  *Let go to shoot* or *Shoot when up*. With the telescope raised by the aim button the fire button shoots at once.
- **Holding the breath** behind a magnifying sight: Shift, L3 on a controller, on touch by standing still. 4.5 s of air, 6 s to get it
  back; who runs out has to wait until a third is there again. A line under the reticle shows the air.

## 5. The body that holds it (`body.ts`)

Three states of their own kind and pace, counted by the match for players and opponents alike. Nobody runs slower, sees less or hits less
hard because of them; aimed sights wander a little more, and that is all, except for the reload below.

| State | Comes from | Goes |
|---|---|---|
| **Effort** | sprinting (about 12 s to the end of one's breath, sooner with a heavy weapon), jumping, climbing, striking, throwing | most of it in 6 s, sooner standing still or lying down; an energy drink gives breath back |
| **Stress** | bullets within 1.9 m of the head, hits, blasts nearby (less behind a wall), somebody of one's own falling close by; health under 35 keeps some of it up | holds for 2.5 s after the last fright, then fades within 6 to 16 s; painkillers calm |
| **Cold** | the air of the place: temperature of the weather, wind, rain, a roof, a room, a fire (`MapVariant.air`, `Zone.air`, `MapDef.heat`) | minutes to creep in (two thirds in 110 s), half a minute to go in the warmth; who runs keeps warmer |

How cold a place is for the hands (0 to 1): Blackwater storm 0.55, foggy dawn 0.35, overcast 0.27, clear dusk 0.11; Dead Freight foggy
dawn 0.41, overcast 0.30, clear dusk 0.15; the island is warm.

What it does (`strainOf`, one place for players and opponents):

| Aimed sights wander (KV-7, root mean square) | Rested | Spent | Under fire | Frozen | All of it |
|---|---|---|---|---|---|
| measured in the running game | 0.09° | 0.15° | 0.17° | 0.12° | 0.27° |

The shot still goes where the sights stand; a held breath still steadies a telescope, only for as long as there is air. The server counts for
everybody and tells each player their own state only (`NetPlayer.bd`, protocol 5).

**One hears, sees and reads it.** Breathing in the rhythm of the sights, the heart under heavy fire or with a bad wound, breath in the cold
(also of others within 16 m, thinner and past the sights while one aims), and three small signs above the health bar: *Winded*, *Shaken*,
*Cold*.

### A reload that goes wrong

Under heavy fire the magazine can miss its well once. All of these have to hold: stress over 0.6, the dice (at most 30 %, in a usual
fight around 8 %), and no such thing in the last 40 seconds. Calm hands never miss.

- It costs half a second (0.38 s for a single shell). The magazine comes half out again, the weapon is jolted, one hears it scrape, the ring
  round the crosshair turns orange and says *Push it in*. Another press of the reload button drives it home at once and saves half
  of the time; on a phone the button lights up.
- The weapon always ends up loaded. Whoever has the say (the match against bots, the server online) decides it at the beginning of the reload
  and tells everybody, so both ends agree to the tick.
- **To switch off**: Settings → Gameplay → "Reload fumbles" for matches against bots, `ModeDef.slips` for a mode, `RELOAD_FUMBLES=0`
  for a server (0 to 1: share of the usual chance).

### Numbers to turn

| Where | What |
|---|---|
| `body.ts` `strainOf` | how much each state adds to wander, breath and tremor |
| `TOLL`, `stepBody` | what movements cost, how fast one recovers |
| `nearMiss`, `hitFright`, `blastFright`, `GRACE` | what frightens, how long it lasts |
| `FREEZE`, `THAW`, `feltAir`, the maps' `air` | how fast and how far one gets cold |
| `SLIP_FROM`, `SLIP_MOST`, `SLIP_PEACE`, `SLIP_TIME`, `SLIP_SHELL` | when, how often and how long a reload goes wrong |

## 6. Loading

What the hands do is what counts. The rules know when the magazine is out, when the new one is home and when the bolt is shut, and the
picture, the sound and the figures of others follow the same clock.

### The rules (`packages/game-core/src/reload.ts`)

Every weapon has its beats as shares of the reload time (`WeaponDef.beats`), one row for a magazine that still holds rounds, one for an empty
weapon:

| Beat | What is true from then on |
|---|---|
| `out` | the old magazine is gone, its rounds are back in the pouches. The weapon cannot fire (`lack: Mag`) |
| `fetch` | the hand has the new one (only seen, nothing changes) |
| `seat` | the rounds are in. From empty the chamber is still bare (`lack: Round`) |
| `bolt` | the bolt has gone forward, the weapon fires |

- **Cut short** by a blow, a grenade, a bandage or a change of weapon, everything stays as it was at that moment: before `out` nothing has
  happened, after it the weapon has no magazine, after `seat` only the bolt is left to do. What it lacks is done by itself as soon as the hands
  are free.
- **The shotgun** loads one shell after the other, from empty the first through the port. Any pull of the trigger stops it. It needs 0.18 s
  to come back up (`BACK_UP`), and a pull is remembered for 0.2 s meanwhile, so that a tap is enough. Whoever keeps the finger on the
  trigger from the last shot on goes on loading.
- **Pump and bolt** are worked by the hand that also loads: a reload asked for right after a shot begins when that is done (`handwork`).
- **Online** the server decides; the player's own side runs ahead with the same rules. When a press falls so close to a beat that the two
  disagree about it, the own side takes over the server's count after 0.4 s (`count()` in `netSession.ts`). The way others load
  (`rl`) and what a weapon lacks (`lk`) are part of the picture the server sends (since protocol 6).

### The movement (`apps/game-client/src/engine/reloads.ts`)

One table for each of the six weapons: how the weapon is carried before the chest, turned and tilted (`gun`), the stops of the left and right
hand (`left`, `right`), what bolt, handle and pump do, and the blows that go through the weapon. `paths.ts` lays a smooth way through
the stops; a hand slows down where it grips and strikes through where it strikes.

| Weapon | Half full | Empty |
|---|---|---|
| KV-7 | the magazine goes into the pouch, a new one comes from the belt | the empty one falls, a slap of the palm lets the bolt go |
| VX-9 | the same | the handle on the left is pulled back and let go |
| SR-3 | the same, with a tap from below afterwards | the handle on top is pulled back and let go |
| P9 | the same, into the raked grip | the slide is pulled back and let go |
| LR-50 | the same, slowly: a short box with a hand under it | the firing hand shuts the bolt |
| M-12 | shell after shell into the tube, the weapon lies on its side | the first through the port, the pump shuts it |

- What falls is what one sees: the magazine without rounds, a shell the hand lets go of, cases out of the port. They fly, bounce, roll and lie
  there for a while (`litter.ts`: at most 48 cases and 8 magazines, cases for 9 s, magazines for 45 s; steps of 1/120 s at every picture rate).
  `litter.test.ts` holds them to it: still once they lie, on the ground and not in it, on this side of the wall, further down when the floor goes.
- After every shot the M-12 is pumped and the LR-50's bolt is worked, by the hand, with the case flying at the moment the bolt is open.
- A blow in the middle of a picture is told backwards to its beginning (`Spring.push(v, late)`), so that 30 and 120 pictures a second show
  the same movement.
- `Viewmodel.loading` says how far the weapon has left the eye: with the aim button held one looks past it, and the sights come back when
  it is loaded.
- No two reloads are quite alike: the swing varies by a tenth, the tilt by 3°, the place on the belt by 2 cm.

### Numbers to turn

| Where | What |
|---|---|
| `weapons.ts` `reloadTime`, `reloadEmptyTime`, `perShellReload`, `beats`, `handwork` | how long it takes and when what counts |
| `reloads.ts` `MOVES`, `cycleOf` | the way of hands and weapon, one row for each stop: time, place, shift, how far the fingers are open |
| `reloads.ts` `WORKS` | how far bolt, handle and magazine travel, which way the well leads |
| `match.ts` `BACK_UP`, `EARLY`, `EARLY_SHELLS` | how soon the shotgun fires after loading, how long a pull is remembered |

### Tests

`tests/unit/loading.test.ts` (rules, online with delay), `reload.test.ts` (what is in the hand, in the well and on the ground),
`reload-motion.test.ts` (nothing jumps, the same at 30, 60 and 120 pictures a second), `reload-ways.test.ts` (no hand goes through the weapon, no wrist
breaks), `hands.test.ts` (the grips). They wear the real hands and read the real models, without a browser. To look at it:
`npx tsx tools/look/hands.ts out.jpg kv7,m12 reload,empty,cycle`.

## 7. Acceptance: `npm run test:handling`

The finished game runs with a clock of the test's own: a second is cut into exactly 30, 60 or 120 pictures, or into uneven ones,
whatever the machine manages. Keys, mouse, fingers and a controller are played as a player would. Every picture notes where the
camera is and where the drawn weapon really points, read from its mesh; every shot is held against that.

| Part | What it does | Bound | Measured on 2026-12-25 |
|---|---|---|---|
| `strain` | four weapons rested, spent, under fire, frozen and all of it; a long run and a rest; a magazine that slips; loading with the aim button held and a shot at the first moment the rules allow | shots as `guns`; wander grows with each state and stays under 1.1°; the same at every rate | shots ≤ 0.006°, wander at most 1.03° (LR-50), slip 0.48 to 0.50 s, with a second press 0.25 to 0.32 s |
| `guns` | every weapon, with and without optics: hip, aimed, bursts, walking, turning, crouching; sliding, jumping, landing | shot on the line of the sights, 0.03° | 0.029° at 30, 0.016° at 60, 0.008° at 120 |
| `moves` | sprint, slide, jump, crouch, lie down, walk into a wall, each at every rate against 240 pictures a second | 5 % of the whole movement | under 3 %, no jumps |
| `times` | time to aim, to the first shot after a sprint | one picture | kept |
| `flick` | half a turn in a tenth of a second | the view follows exactly, aimed sights stay within 0.7° | 0.60° |
| `views`, `pad`, `phone` | shoulder view in the open and beside a wall; controller; one and two thumbs on a phone | as `guns`, 1 cm beside a wall | 0.056° = 4 mm beside a wall, else as `guns` |
| `items` | every medicine, the plate and all grenades by keyboard and controller, at every rate; broken off by a shot, a change of weapon, the same button, a blow, a grenade; thrown standing, running and turning | hands done and effect within one picture; flight on the line shown; never two grenades | ≤ 40 ms; 0.2 cm; one |
| `body` | over a crate, up a wall, up a ladder; down, crawling, up again; slide, the end of a sprint, the other weapon, looking at it; by keyboard and controller | a fifteenth of the whole movement; hands off the weapon: no shot | kept; every shot ≤ 0.002° off |
| `breath` | sights while breathing, holding, out of air | – | 0.36°, 0.035°, 0.26° |
| `pictures` | real screenshots with the hit drawn in, standing and in the middle of a quick turn, computer and phone | 1 pixel | 0.2 pixels |

`tools/look/hands.ts` draws any weapon through any movement as a contact sheet or a film, without a browser:
`npx tsx tools/look/hands.ts out.jpg kv7,lr50 jump,flick,burst`.

Online the same is checked in milliseconds without a network: `tests/unit/loopback.ts` lets the real server room and the real client
session talk in a time of their own, over a line with any delay and jitter (`tests/unit/online.test.ts`: a slip lasts as long on both ends,
every shot fired here is fired there, the same rounds are left after loading).

## 7b. Looking through a glass (K14)

Only what is seen through the pane is magnified (`engine/scopeView.ts`): a second camera stands at the eye, looks along the barrel with a view as
narrow as the glass makes it, and its picture is laid on the pane (`engine/optics.ts`). The view around it narrows to 0.88 at most. The camera
draws only while an eye is behind such a glass, takes its list from what the main camera has in sight, and needs no shader of its own.

- The mark stands where the barrel points, so sway, breath and recoil move it across the picture, and the bullet goes where it stands: at 1x as at 18x.
- `Glass { steps, turns }` in `weapons.ts`: the steps for `B`, d-pad and button; `turns` allows everything between them. The setting is kept per
  weapon until the match ends. The picture follows the ring within an eighth of a second.
- Look speed falls with the magnification; the scope sensitivity of the settings applies from 2x on.
- People far away are drawn in as much detail as they appear through the glass (`closer.by`).

| Sight | Magnification | For |
|---|---|---|
| Red dot, holographic, enclosed reflex | 1x | everything with a rail; the pistol's sits on the slide |
| Skiff | 2x | rifles, SMG, LMG |
| Ranger | 3x | rifles, LMG |
| Bastion | 4x | rifles, LMG |
| Tideline, Meridian, Pilot | 1-4x, 1-6x, 1-8x | rifles, LMG |
| Longwatch | 4-12x | marksman rifle |
| LR-50's own, Horizon | 4-12x, 6-18x | sniper |

## 7c. Sights that see more than the eye (K15)

**Two sights in one.** `Latch 1-3x` is a holographic sight with a three-power glass on a hinge behind it, `Ridge 4x + Reflex` a four-power sight with
an open dot on its roof. Each half is a part of its own in `optics2.glb` with its own pane (`SECOND` in `engine/sightLine.ts`). The same keys that turn
a glass change between them; the eye needs 0.3 s from one to the other and is behind neither on the way (`Viewmodel.near`, `twin`). Their marks stand on
the same line, so a shot goes to the same place through either.

**Thermal** (`Ember`). The picture of the second camera is shown in 260 lines of grey made from its brightness. What is warm is known from the fourth
channel of that picture: the materials of people leave it empty, and only in the view of that camera (`engine/bodyHeat.ts`). Whatever is drawn over
them fills it again. **So smoke hides people from it as it does from the eye.** That is a rule of the game, not physics: smoke has to stay an answer.
**Night vision** (`Owl`) lifts what is dark about eight times and what is bright hardly at all, draws outlines after, and has the grain of an amplifier.
By day it is washed out. Both are the same program as every other glass, so nothing is built in a match.

**Price.** Both need a high mastery on the weapon (14 and 20 of 20) and are then bought once, for credits earned by playing (9,000 and 15,000;
`buyAttachment`). They are slow to the eye (26 and 34 %) and heavy. There is no other way to get them, and no real money anywhere.

**What stands in the glass** is chosen in Settings → HUD, or below the optics of a weapon: colour, brightness, one mark for open sights (dot, ring,
chevron, beam) and one for those that magnify (posts, fine lines, chevron, beam, dot), white or black for warm, green or white for night vision.

## 8. Known limits

- Recorded with an emulated controller and emulated fingers. How it feels on a real phone and pad has to be tried there.
