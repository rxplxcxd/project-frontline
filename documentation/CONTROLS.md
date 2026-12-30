# Controls

How the game reads input on phones, tablets, desktops, laptops and controllers. Code:
`apps/game-client/src/game/controls.ts` (rules, no DOM), `game/input.ts` (devices),
`ui/touchLayout.ts` (layout model), `ui/touchEditor.ts` (editor), `ui/controlsSettings.ts`
(Settings → Controls). Simulation side: `packages/game-core` (prone, melee, server-authoritative).

## 1. Input profiles

| Profile | Picked | Aim-on-Fire default | Notes |
|---|---|---|---|
| Touchscreen | automatically on phones and tablets (touch user agent, or coarse pointer with touch points) | **on** | on-screen stick and buttons, five editable layouts |
| Keyboard & mouse | automatically on desktops | off | rebindable keys and mouse buttons, wheel switches weapons |
| Laptop touchpad | **only in Settings** (a browser cannot tell a touchpad from a mouse) | **on** | fire on E, aim on X (next to WASD, no two-finger click needed), extra look speed |
| Controller | automatically when a standard gamepad is used | off | aim and fire stay on separate triggers; no aim assistance of any kind |

"Auto" switches to whatever device was used last (touch ↔ keyboard ↔ controller), so a tablet
with a keyboard works both ways. Settings → Controls → General shows which profile is active.

## 2. Smart Aim-on-Fire

Pressing fire raises the sights before or while the first shots go out. It is **not** an
aimbot: it never turns the view, never snaps, never locks onto anyone and never looks at
enemies. The controller only returns two flags (aim, fire); the player aims.

Settings per profile (Settings → Controls → Aiming):

| Setting | Values | Meaning |
|---|---|---|
| Aim-on-Fire | on / off | fire raises the sights |
| Aim button | Hold · Toggle · While firing | how the aim button works; "While firing" aims only while shooting (also with Aim-on-Fire off) |
| After firing | Back to hip · Stay aimed · As before | what Aim-on-Fire does on release. "Stay aimed" keeps the sights up until aim is tapped, sprint starts or the weapon changes; "As before" restores the toggle state from before the trigger press |
| Scoped rifles | Let go to shoot · Shoot when up | what the fire button does with a telescope (see below) |
| Aim transition | Fast · Normal · Smooth | camera zoom easing only. The time to steady the sights (`adsTime` in the simulation) is the same for everyone, so the setting gives no advantage |

Rules that always hold (unit-tested in `tests/unit/controls.test.ts`):

- Sights raised by hand stay up when fire is released.
- Sprint cancels toggled and kept aim.
- **Scoped sniper rifles ("scope-first")**: holding fire raises the telescope, one aims while holding, letting go shoots
  (*Let go to shoot*, the default on touch and touchpad). A short tap shoots as soon as the picture is there; after a
  shot the telescope stays up for 0.4 s. Sprinting off, another weapon or the aim button call a waiting shot off. With
  *Shoot when up* the shot falls by itself as soon as the telescope is up. If aiming is impossible (sliding, dead,
  mantling) nothing is held back. Other weapons fire while the sights rise. A weapon can override this with `aimOnFire`
  in its definition.
- Shotguns and rifles use the plain "raise" behaviour.

**Holding the breath** behind a magnifying sight: hold Sprint (Shift, L3), on touch stand still. A line under the reticle shows
the air that is left (WEAPON_HANDLING.md).

A click up to 0.15 s too early (weapon not up yet, sprint not over) is remembered and fires at the first possible moment.

**A stuck magazine**: under heavy fire a magazine can miss its well once (WEAPON_HANDLING.md section 5). The hint names the key; another
press of reload (R, X, on touch the lit reload button) drives it home at once.

Sensitivity: look (all devices), horizontal and vertical multipliers, aim multiplier, scope
multiplier (magnified scopes), touch look speed, touchpad speed, controller curve. The curve of a controller stick changes how
fast one turns, never the direction: the stick's angle is the view's angle.

## 3. Touch layout

The default is made for two thumbs; the left fire button is there from the start for players who
rest the index finger on it.

- **Left**: floating move stick (appears under the thumb on the left 42 % of the screen) or a fixed
  one. Circular clamp (diagonals are not faster), dead zone, sensitivity and size per layout. Push
  past the ring to sprint; push further up and let go to lock sprint. Above it the **left fire
  button**.
- **Right**: the large **right fire button** with jump, aim, melee, reload, crouch, prone and the
  grenade button around it. View (first/third person) shows only where the mode allows it.
- **Bottom centre**: medicine, the two weapon cards (silhouette, magazine, reserve, fire mode, reload
  progress; tap to switch) and the armour plate. Below them health and armour.
- **Top right**: scoreboard, pause, map (large maps).
- **Context chips** beside the crosshair, never on it: use / pick up, cancel throw.
- Optional buttons: next weapon, sprint toggle, inspect.

### Two independent fire buttons
Each has its own position, size, opacity, visibility, look speed (0 % = dragging on it does not turn
the view) and mode: *while held*, *tap on / off*, *on release* (aim with the finger, fire when it
lifts). Both can be down at once; letting one go does not stop the other.

### Grenades and medicine
- Grenade: hold to pull the pin and see the arc, drag to aim, let go to throw. A frag cooks while it
  is held (3.6 s). "Cancel" puts it away. The small tab above the button opens the choice.
- Medicine: one tap uses what fits the wound best; the tab picks a specific item. Shooting, sprinting
  or tapping again cancels.
- Plate: one tap fits an armour plate.

### Presets
| Preset | Difference |
|---|---|
| 2 thumbs (default) | everything within reach of two thumbs |
| 3 fingers | larger left fire button |
| 4 finger claw | jump, crouch and aim along the top right edge for the right index finger |
| 5 fingers | aim moves to the left index finger as well |

### Layout editor (Settings → Controls → Touch → Edit layout)
- Five named layouts; the editor shows them over a real game picture, or over the running match.
- Drag any control (it anchors to the nearer edge, so other screen sizes keep the hand position);
  corner handle or slider to resize (60–180 %, never under 44 px); opacity; visible; reset one; reset
  all; spacing; global size and opacity.
- The safe area (notch, Dynamic Island, home indicator) is drawn; controls cannot leave it.
- Overlapping controls are outlined red with a warning naming them.
- Test mode shows every finger, numbered, and which buttons are under them.
- Nothing is stored until Save; Cancel discards.

Several fingers at once are tested with five. Page gestures are blocked while playing (no pinch zoom,
no scroll). A marker that would sit on a button fades, so the button stays readable.

## 4. Keyboard, mouse and controller

Settings → Controls → Keyboard (two keys per action, separate sets for keyboard & mouse and for the
touchpad profile) and → Controller (one button per action, tap or hold). Click a key chip, then press
the key, mouse button or wheel direction (Esc cancels). A key already used elsewhere moves to the new
action, with a note. "Defaults" restores the set. The HUD shows prompts for the device in use, with
PlayStation shapes for PlayStation pads.

| Action | Keyboard & mouse | Controller |
|---|---|---|
| Move / look | WASD or arrows / mouse | left stick / right stick |
| Fire, aim | left, right mouse button | RT, LT |
| Jump, crouch (slide), prone | Space, C or Ctrl, Z | A, B, D-pad down (tap) |
| Sprint; hold the breath behind a scope | Shift | L3 |
| Reload, melee | R, E | X, R3 |
| Next weapon; weapon 1 / 2 | Q or wheel; 1 / 2 | Y |
| Behind a scope that turns: next step; smoothly | B (touchpad N); wheel | d-pad left / right tapped; held |
| Grenade (hold, let go to throw); next type | G; 3 | RB; D-pad left |
| Heal; next medicine | H; 4 | LB; D-pad right |
| Armour plate | T | D-pad up |
| Put the weapon away, take it up again (touch: tap the card of the weapon in hand) | X, or its number again (touchpad: Y) | Y (hold) |
| Lamp (dark maps only; a button on touch): on, off. Held: weapon away and lamp in the hand, and back | L | D-pad down (hold); held on |
| Use, pick up | F | X while something is in reach |
| Inspect, view, map | I, V, M | D-pad left, right, up (hold) |
| Scoreboard, pause | Tab, Esc or P | View, Menu |

## 5. Prone and melee (simulation)

- Prone: 0.62 m tall, crawl 1.15 m/s, spread ×0.7, recoil ×0.7; stand up with prone, jump,
  crouch (to a crouch) or sprint; stays down under low ceilings. Hit boxes lie along the body
  (head just ahead of the player position, torso and legs behind), also in lag compensation;
  bots aim at the lying body.
- Fists (weapon put away, since 0.40.0): fire strikes, held down it goes on; 34 damage, 60 from behind, 1.75 m, every 0.42 s.
- Blades (second place, since 0.40.0): fire strikes; field knife 75 / 1.95 m / 0.55 s, claw knife 58 / 1.75 m / 0.4 s, machete 100 / 2.35 m / 0.8 s,
  140 to 150 from behind. Neither is raised to the eye, so aim-on-fire does nothing here; aiming with empty hands brings the weapon back.
- Melee with a gun in hand (its butt): 2.1 m reach in a cone in front, 55 damage, 100 from behind, 0.85 s cooldown, cancels a
  reload, blocks firing for 0.4 s, needs line of sight. Server-authoritative like everything else.
- Third-person rig: lies flat with the chest raised and the head up, crawls with alternating
  knees, rifle-butt strike animation for melee. First person: weapon lowered and canted when
  prone, butt-stroke for melee, inspect animation.

## 6. Not built yet / not tested

- Vehicles, parachute and openable doors do not exist yet, so there are no controls for them.
- Gyro aiming is not built.
- Real devices: everything above was tested in Chromium with emulated touch and an emulated gamepad
  object (`npm run test:touch`, `npm run test:controls`), not on a real iPhone, Android phone,
  touchpad or controller. Frame rates on real hardware are unmeasured.
- One scope multiplier for all magnified scopes (the game has one sniper scope today).

## Battle Royale (island)

| | Keys | Controller | Phone |
|---|---|---|---|
| Jump, open the canopy, cut it loose | Space | A | button |
| Take what one looks at | F | X | button; small things that fit come along by themselves |
| Bag | Tab | View | bag beside pause |
| Map of the island | M | D-pad up, held | map beside the bag |
| … closer, further | wheel, + and − | triggers | two fingers |
| … move | drag | right stick | drag |
| … set or remove a waypoint | click | A (in the middle), X removes all | tap |
| … centre on oneself, close | buttons; M, Esc | Y; B | buttons |

While one is in the air the fight buttons are hidden. In the bag the arrow keys and the D-pad move, Enter or A fits, uses or lays down, Escape or B closes.
