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
| Settings tabs | 32 px | `min-height: 44px`; left rail in landscape, scrolling row in portrait |

Layout check after the change: `test:touch` still asserts that the Deploy button and all five mode
cards are visible without scrolling at 844 × 390 (passes).

## 3. In-match touch controls

| Item | Before | Now |
|---|---|---|
| Buttons | Fixed positions, text abbreviations (CRCH, RLD, RUN) | Icon + full label (FIRE, AIM, JUMP, CROUCH, RELOAD, SWAP, SPRINT). Icons: Nieobie Game Icon Pack, CC0, inlined SVG (`ui/icons/`) |
| Size | Global scale 70–140 % | Global scale plus per-button scale 60–180 % from the editor; **never below 44 px** (`MIN_TOUCH`, enforced in `resolveTouchLayout`) |
| Position | Fixed | Drag-and-drop editor (Settings → Controls → Touch layout → Customize): drag, tap + −/+ to resize, Reset, Cancel, Save. Saved per browser in `touchCustom`; clamped on screen if the viewport changes |
| Opacity | Fixed 0.85 | Setting, 30–100 %; a pressed button is always fully opaque |
| Pause / scoreboard | 48 px glyphs (❚❚, ☰) | 44 × 44 corner buttons with icons and `aria-label` |
| Notch / home bar | Safe-area insets | Unchanged: every position is `calc(offset + env(safe-area-inset-*))` |
| Context actions | none | HUD prompt for ladders and ziplines ("Walk into the ladder to climb", "JUMP to ride the zipline", "Crouch to drop") |
| Feedback | Sound, hit markers | Plus vibration on hit (10 ms, head 18 ms), kill (25-40-25 ms) and damage taken (35 ms); setting "Vibration", on by default. Works on Android browsers; iOS Safari has no vibration API, so iPhones keep sound and visuals only |

The move stick stays dynamic (it appears where the left thumb lands, left 42 % of the screen), which
needs no layout. The FIRE button doubles as a look pad (drag while firing), so it stays the largest
button (86 px at 100 %).

`npm run test:touch` checks (23 in total, all passing): the editor opens; JUMP dragged 20 px right
and down and one step larger is saved as `{r: 20, b: 20, s: 1.1}`; the saved layout is applied in
the next match (right 20, bottom 20, 68 px); every on-screen control is at least 44 × 44; plus the
older checks (stick moves, look drag, fire, crouch toggle, jump, reload, pause, no layer swallowing
touches, deploy visible without scrolling).

## 4. Readability and orientation

- HUD sizes scale with the HUD-size setting (`--hud-scale`): magazine count 46 px, reserve 18 px,
  health label 13 px at 100 %. With the touch UI active the readouts move out of the thumb zones
  (`.touch-ui` rules in `styles.css`); the health bar shrinks from 260 to 200 px.
- Text over the 3D view has a shadow; the context prompt sits on a dark pill.
- Colour-blind setting recolours enemy highlights orange. Hit markers no longer rely on colour
  alone: headshot and kill markers are longer than a body hit (12 px against 9 px), not only gold
  or red.
- Orientation: the installed PWA asks for landscape (`manifest.webmanifest`; Android honours it, iOS
  ignores it). In a browser tab held upright, the match now shows a "Turn your phone sideways" hint
  with an animated phone icon (CSS `orientation: portrait` + coarse pointer; static with reduced
  motion). The game keeps running underneath.

## 5. Asset status for the UI

| Source | Status |
|---|---|
| Nieobie Game Icon Pack (1630 SVG, CC0) | **Shipped**: 10 icons (touch controls, rotate hint); more planned for loot, hazard and vehicle HUD (Battle Royale). |
| Kenney UI Pack, Input Prompts | **Blocked**: kenney.nl answers 403 to the download client, the itch.io mirror fails in the download step. License read: CC0. Planned use: gamepad/keyboard prompt glyphs. The owner can download the zips by hand; nothing is bypassed. |
| Fonts | System font stack, nothing bundled. |

## 6. Open items

1. Check on a real iPhone (Safari, home-screen PWA) and a real Android phone: thumb reach of the
   default layout, notch insets in both landscape orientations, vibration strength.
2. Portrait in a match: only the rotate hint; a dedicated portrait layout is not planned for v1.1.
3. Gamepad and keyboard prompt glyphs (Kenney Input Prompts) once the download works.
4. Per-button layouts per device are stored per browser; no cloud sync (no accounts by design).
