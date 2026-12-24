# Weapon handling

How a weapon moves in the hands, where its shots go, and how both are checked in the running game.
Code: `packages/game-core/src/weapons.ts` (`build`: what a weapon weighs and how it is balanced), `packages/game-core/src/recoil.ts`
(where a shot throws it), `apps/game-client/src/engine/handling.ts` (the model), `engine/viewmodel.ts` (puts it on the screen),
`game/cameraMotion.ts` (the head), `game/game.ts` `underSights` (where the shot goes), `core/spring.ts`.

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
| Exhaustion, stress, cold | inputs `effort`, `stress`, `cold` exist and are 0 until K3 | |

All springs are solved exactly for the length of the picture (`Spring.step`), so 30, 60 and 120 pictures a second show the same
movement. The setting "Weapon sway" scales what is only seen; the breath in aimed sights is not scaled, because it moves the shot.

## 2. The view on a shot (`recoil.ts`)

Automatic weapons climb and wander the same way in every burst (`recoil.path`, KV-7 and VX-9), with a little scatter: a player can
learn them. Single shots fall to either side. The climb is a movement, not a jump; off the trigger about half of it comes back, but
never what the player has already pulled down.

## 3. What the sights show is where the shot goes

- Before a step of the match the client works out where the eye will be (`Session.ahead`), looks along the sights of the weapon as it
  is drawn (`underSights`: barrel or glass, breath, sway, the camera's nod, shoulder view), and sends that point with the input
  (`PlayerInput.at`, millimetres on the wire, protocol 4).
- The simulation shoots from the eye of the body to that point. It takes a point only if it lies within 37° of the view
  (`AIM_OFF`), so nobody can shoot sideways; spread is added afterwards as before.
- The lit mark in a glass stands where the weapon points, not in the middle of the picture (`engine/optics.ts`).

## 4. Rules of the trigger

- The rate of fire is the same at every frame rate: a shot that falls between two steps is not carried into the next interval.
- A pull that comes up to 0.15 s too early (sprint not over, weapon not up, last shot too recent) is remembered and fires then.
- **Telescopes and the fire button** (touch and touchpad, Aim-on-Fire on): holding the button raises the telescope, one aims while
  holding, letting go shoots. A short tap shoots as soon as the picture is there. Settings → Controls → Aiming → "Scoped rifles":
  *Let go to shoot* or *Shoot when up*. With the telescope raised by the aim button the fire button shoots at once.
- **Holding the breath** behind a magnifying sight: Shift, L3 on a controller, on touch by standing still. 4.5 s of air, 6 s to get it
  back; who runs out has to wait until a third is there again. A line under the reticle shows the air.

## 5. Acceptance: `npm run test:handling`

The finished game runs with a clock of the test's own: a second is cut into exactly 30, 60 or 120 pictures, or into uneven ones,
whatever the machine manages. Keys, mouse, fingers and a controller are played as a player would. Every picture notes where the
camera is and where the drawn weapon really points, read from its mesh; every shot is held against that.

| Part | What it does | Bound | Measured on 2026-12-24 |
|---|---|---|---|
| `guns` | every weapon, with and without optics: hip, aimed, bursts, walking, turning, crouching; sliding, jumping, landing | shot on the line of the sights, 0.03° | 0.029° at 30, 0.016° at 60, 0.008° at 120 |
| `moves` | sprint, slide, jump, crouch, lie down, walk into a wall, each at every rate against 240 pictures a second | 5 % of the whole movement | under 3 %, no jumps |
| `times` | time to aim, to the first shot after a sprint | one picture | kept |
| `flick` | half a turn in a tenth of a second | the view follows exactly, aimed sights stay within 0.7° | 0.60° |
| `views`, `pad`, `phone` | shoulder view in the open and beside a wall; controller; one and two thumbs on a phone | as `guns`, 1 cm beside a wall | 0.056° = 4 mm beside a wall, else as `guns` |
| `breath` | sights while breathing, holding, out of air | – | 0.36°, 0.035°, 0.26° |
| `pictures` | real screenshots with the hit drawn in, standing and in the middle of a quick turn, computer and phone | 1 pixel | 0.2 pixels |

`tools/look/hands.ts` draws any weapon through any movement as a contact sheet or a film, without a browser:
`npx tsx tools/look/hands.ts out.jpg kv7,lr50 jump,flick,burst`.

## 6. Known limits

- When the telescope of the LR-50 closes, the picture changes and the camera jumps back by the offset of the sights (up to 0.43° in the
  moment after a landing). It goes with the new optics (K14).
- Recorded with an emulated controller and emulated fingers. How it feels on a real phone and pad has to be tried there.
