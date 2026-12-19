# Controls

How the game reads input on phones, tablets, desktops, laptops and controllers (0.7.0). Code:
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
| Aim transition | Fast · Normal · Smooth | camera zoom easing only. The time to steady the sights (`adsTime` in the simulation) is the same for everyone, so the setting gives no advantage |

Rules that always hold (unit-tested in `tests/unit/controls.test.ts`):

- Sights raised by hand stay up when fire is released.
- Sprint cancels toggled and kept aim.
- Scoped sniper rifles ("scope-first") hold the first shot until the scope is up, at most 0.45 s;
  if aiming is impossible (sliding, dead, mantling) nothing is held back. Other weapons fire while
  the sights rise. A weapon can override this with `aimOnFire` in its definition.
- Shotguns and rifles use the plain "raise" behaviour.

Sensitivity: look (all devices), horizontal and vertical multipliers, aim multiplier, scope
multiplier (magnified scopes), touch look speed, touchpad speed, controller curve.

## 3. Touch layout

- **Left**: floating move stick (appears under the thumb on the left 42 % of the screen) or a
  fixed one. Circular clamp (diagonals are not faster), dead zone, sensitivity, size per layout.
  Push past the ring to sprint; push further up and let go to lock sprint (lock icon lights;
  jumping, crouching or going prone ends it).
- **Right**: fire (also a look pad: drag while firing), aim, jump, crouch, prone, reload, melee,
  inspect, view (first/third person, only where the mode allows it), USE (context: zipline,
  ladder; hidden otherwise).
- **Centre bottom**: weapon pills with name, fire mode and ammo; tap to switch.
- **Top right**: scoreboard, pause, map (large maps).
- Optional buttons: left fire (3-finger preset), swap, sprint toggle.
- Several fingers at once: every button tracks its own touches; tested with five.
- Page gestures are blocked while playing (no pinch zoom, no scroll, iOS `gesturestart`).
- Feedback: press scale, lit state for toggles, reload and melee cooldown rings, optional button
  vibration (Android) and interface sounds (Kenney CC0). Reduced motion turns the animations off.

### Layout editor (Settings → Controls → Touch → Edit layout)

- Five layout slots with names; the saved slot becomes the one in use.
- Presets: 2 fingers (thumbs only), 3 (left fire button), 4 (jump and crouch for the right index
  finger), 5 (aim for the left index finger). Presets are starting points; everything stays editable.
- Drag any control (it anchors to the nearer screen edge, so another screen size keeps the hand
  position); corner handle or slider to resize (60–180 %, never under 44 px); opacity; visible;
  reset one; reset the layout; spacing; global size and opacity.
- The safe area (notch, Dynamic Island, home indicator) is drawn; controls cannot leave it.
- Overlapping controls are outlined red with a warning naming them.
- Test mode: shows every finger (numbered) and which buttons are under them.
- Nothing is stored until Save; Cancel discards.

## 4. Keyboard, mouse and controller bindings

Settings → Controls → Keyboard (two keys per action, separate sets for keyboard & mouse and for
the touchpad profile) and → Controller (one button per action, standard mapping). Click a key
chip, then press the key, mouse button or wheel direction (Esc cancels). A key already used
elsewhere moves to the new action, with a note. "Defaults" restores the set.

Defaults: WASD / arrows, Shift sprint, Space jump, C / Ctrl crouch (slide while sprinting),
Z prone, LMB fire, RMB aim, R reload, Q / wheel next weapon, 1 / 2 weapons, E melee, I inspect,
F use, V view, M map, Tab scoreboard, Esc / P pause. Controller: A jump, B crouch, X reload,
Y swap, LB inspect, RB melee, LT aim, RT fire, L3 sprint, D-pad up map, D-pad down prone,
D-pad left view, View scoreboard, Menu pause.

## 5. Prone and melee (simulation)

- Prone: 0.62 m tall, crawl 1.15 m/s, spread ×0.7, recoil ×0.7; stand up with prone, jump,
  crouch (to a crouch) or sprint; stays down under low ceilings. Hit boxes lie along the body
  (head just ahead of the player position, torso and legs behind), also in lag compensation;
  bots aim at the lying body.
- Melee: 2.1 m reach in a cone in front, 55 damage, 100 from behind, 0.85 s cooldown, cancels a
  reload, blocks firing for 0.4 s, needs line of sight. Server-authoritative like everything else.
- Third-person rig: lies flat with the chest raised and the head up, crawls with alternating
  knees, rifle-butt strike animation for melee. First person: weapon lowered and canted when
  prone, butt-stroke for melee, inspect animation.

## 6. Not built yet / not tested

- Grenades, equipment, vehicles, parachute and doors do not exist yet, so their buttons and
  contextual controls are not there; the context button already handles zipline and ladder.
- Real devices: everything above was tested in Chromium with emulated touch and an emulated
  gamepad object (`npm run test:touch`, `npm run test:controls`), not on a real iPhone, Android
  phone, touchpad or controller. Frame rates on real hardware are unmeasured.
- Per-magnification scope sensitivity: one scope multiplier for all magnified scopes (the game
  has one sniper scope today).
