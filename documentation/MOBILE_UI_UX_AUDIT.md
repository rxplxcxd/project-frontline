# Mobile UI/UX audit (directive v1.1, A9)

Status: v1.1 Milestone A. Scope: tap-target size on every menu screen, the in-match touch controls,
customisation, readability and feedback on phones. Measured in headless Chromium with phone
emulation (`hasTouch`, `isMobile`, coarse pointer), not on a real device. The owner's iPhone
screenshots were **not attached** to the directive, so nothing here is checked against them; a
session on a real iPhone and a real Android phone is still open (see §6).

## 1. Method

`tapaudit` (scratch tool, run per viewport) opens every menu screen and every settings tab and
measures each tappable element (`button`, `[role=switch]`, `input`, `select`, `.seg button`,
`.att`, `.map-chip`, `.menu-nav button`, ...). Anything whose box is under **44 × 44 CSS px** (Apple
HIG minimum; Material asks for 48 dp) is listed. Range inputs count by their full hit box.

Viewports: iPhone 15 landscape (844 × 390, DPR 3) and iPhone SE landscape (667 × 375, DPR 2).
In-match controls are checked by `npm run test:touch` (Pixel-class emulation, real multi-touch).

## 2. Menu tap targets, before and after

> The menu these tables speak of was replaced by the menu hall in 0.10.0. Its sizes are measured by `npm run test:menu`
> (part `phone`: four formats with safe areas, every target tapped where the finger really lands, at least 44 px).

844 × 390, tappable elements under 44 px per screen:

| Screen | Tappable | Under 44 px before | After |
|---|---|---|---|
| Play | 30 | 18 | 0 |
| Gunsmith | 33 | 26 | 0 |
| Operators | 19 | 7 | 0 |
| Challenges | 7 | 7 | 0 |
| Armory | 20 | 20 | 0 |
| Career | 7 | 7 | 0 |
| Settings (each of 7 tabs) | 16–23 | 9–13 | 0 |

667 × 375 (iPhone SE): 0 under 44 px on every screen after the change.

What was small, and the fix (all inside `@media (pointer: coarse)`, so desktop layouts are unchanged):

| Element | Before | Fix |
|---|---|---|
| Main navigation (Play, Gunsmith, ...) | 32 px tall | `min-height: 44px` |
| Bot-count and other segmented buttons | 31–34 px wide | `min-width: 44px`, `min-height: 44px` |
| Gunsmith attachment rows (`.att`) | 24 px tall | `min-height: 44px` |
| `.btn.small` (Customize, Reset, Buy...) | 29 px tall | `min-height/min-width: 44px` |
| Toggles | 42 × 22 visible | 11 px transparent border with `background-clip: padding-box`: same look, 64 × 44 hit box |
| Range sliders | 4 px tall track | 44 px tall input with a drawn track; 24 px thumb |
| Map chips | 41 px | `min-height: 44px` (also in the landscape block that set 36 px) |
| Settings tabs | 32 px | `min-height: 44px`; left rail; scrolling row in narrow windows |

Layout check after the change: `test:touch` still asserts that the Deploy button and all five mode
cards are visible without scrolling at 844 × 390 (passes).

## 3. In-match touch controls

Superseded in 0.7.0 by the control system described in `CONTROLS.md`. Summary:

| Item | 0.5 | 0.7.0 |
|---|---|---|
| Buttons | fire, aim, jump, crouch, reload, swap, sprint | plus prone, melee, inspect, view, context USE, weapon pills (name, fire mode, ammo), optional left fire; icons + labels |
| Aiming | aim button only | Smart Aim-on-Fire (default on), hold / toggle / while firing, after-fire behaviour, transition style |
| Layouts | one custom layout (drag, −/+) | five named layouts, 2–5-finger presets, drag, corner resize, opacity, hide, spacing, per-control and full reset, overlap warning, test mode |
| Stick | floating, fixed size | floating or fixed, size, dead zone, sensitivity, sprint push and sprint lock |
| Size floor | 44 px | 44 px (unchanged, enforced in `buttonSize`) |
| Notch / home bar | `env(safe-area-inset-*)` offsets | same, and the editor draws the safe area and keeps controls inside it |
| Feedback | sound, hit markers, vibration on hits | plus press animation, toggle lights, cooldown rings, optional button vibration, Kenney CC0 interface sounds |

`npm run test:touch` (36 checks, all passing on 2026-12-19) covers the editor, the saved layout in a
match, Aim-on-Fire, manual aim surviving fire, pills, prone and crawl, melee, five fingers,
pinch, the context button and the sound samples.

## 4. Readability and orientation

- HUD sizes scale with the HUD-size setting (`--hud-scale`): magazine count 46 px, reserve 18 px,
  health label 13 px at 100 %. With the touch UI active the readouts move out of the thumb zones
  (`.touch-ui` rules in `styles.css`); the health bar shrinks from 260 to 200 px.
- Text over the 3D view has a shadow; the context prompt sits on a dark pill.
- Colour-blind setting recolours enemy highlights orange. Hit markers no longer rely on colour
  alone: headshot and kill markers are longer than a body hit (12 px against 9 px), not only gold
  or red.
- Orientation: the installed PWA asks for landscape (`manifest.webmanifest`; Android honours it, iOS
  ignores it). Since 0.18.0 phones and tablets are held sideways everywhere: upright shows one card, "Turn your phone
  sideways" (`core/turned.ts`), and the layout beneath stays as it is, so turning costs nothing. Alone the match stands still
  and is paused after 1.5 s, online it goes on (ADR-008).

## 5. Asset status for the UI

| Source | Status |
|---|---|
| Nieobie Game Icon Pack (1630 SVG, CC0) | **Shipped**: 22 icons (touch controls, turn card, layout editor, settings); more planned for loot, hazard and vehicle HUD (Battle Royale). |
| Kenney Interface Sounds + 51 UI SFX (CC0, OpenGameArt mirror) | **Shipped**: 11 interface sounds (`public/audio/ui/`). |
| Xelu keyboard / controller prompts (CC0, OpenGameArt) | Downloaded and checked, **deferred**: text key labels for now. |
| Kenney UI Pack, Input Prompts | **Blocked**: kenney.nl answers 403 to the download client, the itch.io mirror fails in the download step. License read: CC0. Planned use: gamepad/keyboard prompt glyphs. The owner can download the zips by hand; nothing is bypassed. |
| Fonts | System font stack, nothing bundled. |

## 6. Open items

1. Check on a real iPhone (Safari, home-screen PWA) and a real Android phone: thumb reach of the
   default layout, notch insets in both landscape orientations, vibration strength.
2. Upright: decided, there is none (owner, 25 December 2026).
3. Gamepad and keyboard prompt glyphs: Xelu CC0 prompts are downloaded (OpenGameArt); not wired in yet.
4. Per-button layouts per device are stored per browser; no cloud sync (no accounts by design).
