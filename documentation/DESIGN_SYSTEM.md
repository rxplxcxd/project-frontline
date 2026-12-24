# FRONTLINE — UI design system and brand

Owner directive "Bullet Tracer Lifecycle, Scoreboard UI, App Icon & Official Game Branding"
(2026-12-19). The source of truth for every value below is the `:root` block of
`apps/game-client/src/styles.css`; this page explains it.

## Brand assets

The owner supplied two master images on 2026-12-19: the square **F-symbol** and the wide
**FRONTLINE title banner**. They are stored unchanged in `branding/source/`. Every size and
variant is derived from them by `python3 -I tools/branding/build_brand.py`. The script resizes,
masks, keys and crops; it never redraws. It writes `branding/brand-manifest.json` with the size
and SHA-256 of every output.

| File (under `apps/game-client/public/`) | Use |
|---|---|
| `favicon.ico` (16, 32, 48, 64) and `icons/favicon-16/32/48.png` | browser tab |
| `icons/icon-96…512.png` | PWA icon, `purpose: any`: transparent outside the glowing frame |
| `icons/icon-maskable-192/512.png` | PWA icon, `purpose: maskable`: artwork inside the 80 % safe zone on black, for Android masks |
| `icons/icon-1024.png` | high-resolution master, desktop shortcut and store size |
| `icons/apple-touch-icon.png` (180), `-167`, `-152` | iOS / iPadOS home screen. Opaque, because iOS rounds the corners itself and the frame sits well inside that mask |
| `brand/frontline-banner-{640…2172}.webp`, `frontline-banner-master.png` | wide master on its own dark background |
| `brand/frontline-banner-transparent-{960,1600}.png`, `-1280.webp` | the same banner keyed out of the black: glow kept as partial alpha. Used on the boot and splash screen |
| `brand/frontline-wordmark-{320,640,1200}.png`, `-640.webp` | standalone title lettering (slash mark, FRONTLINE, underline), transparent. Used in the menu bar and on the loading screen |
| `brand/frontline-logo-compact-{400,800}.webp` | compact horizontal logo on dark |
| `brand/frontline-og-1200x630.png` | link preview image (`og:image`) |

Rules:
- Never stretch: every `<img>` carries its aspect ratio (`aspect-ratio` in CSS, `width` and
  `height` attributes), and only the height is set per breakpoint.
- Banner on dark backgrounds only. The white lettering has no outline, so on light backgrounds
  use the dark banner (`frontline-banner-*.webp`), not the transparent one.
- The black of the icon is part of the mark. Keep at least 8 % clear space around the frame.

Where the brand appears:

| Place | Asset |
|---|---|
| Boot / splash screen (`index.html`) | transparent banner. It is preloaded and cached by the service worker |
| Main menu | on the bridge of the crane, as a plate of the hall; on every other page the wordmark at the left of the top bar, which leads back home |
| Map loading ("deploying") screen | wordmark top right, map name bottom left |
| Installed app, home screen, tab | icons above. The manifest and HTML metadata are updated |
| Link previews | `og:image` |

## Interface (HUD, touch controls, menu, every screen)

One look for everything drawn over the game. Tokens: `apps/game-client/src/ui/hud/tokens.css`.
Styles: `ui/hud/hud.css` (combat HUD), `ui/hud/touch.css` (buttons), `ui/hud/screens.css` (death,
pause, scoreboard, dialogs, toasts), `ui/results/*.css` (moment, results), `ui/menu/menu.css` (main menu), `src/styles.css` (shared controls,
layout editor). Pictures of every state: `documentation/hud/`.

What makes it FRONTLINE without the logo:

1. **The slash.** The broken orange slash of the wordmark (14° lean, `--h-slant`) marks headings,
   progress segments, slider handles, score blocks and the medal frames.
2. **Two cut corners.** Panels are a hairline frame with the top left and bottom right corner cut,
   drawn by one SVG border image (`--fr…`). No rounded boxes, no glow, no blur.
3. **Orange means "yours, now".** The selected tab, the weapon in hand, the right fire button, your
   own row on the scoreboard. It is never decoration.
4. **Things look like things.** Weapons, grenades, medicine and stances are outlines traced from the
   game's own 3D models (`blender/generators/hud_icons.py`), not symbols; the stances show one of the game's people, posed by the
   game's own code. Whoever is named has a face: portraits (`ui/face.ts`) are photographed from the same figures.

### Colour
| Token | Value | Role |
|---|---|---|
| `--brand` | `#fc6401` | the orange of the masters; brand marks only |
| `--h-accent` | `#ff7a21` | selection and the active control; one step lighter, readable on dark surfaces |
| `--h-text`, `--h-dim`, `--h-faint` | `#eef2f5`, 68 %, 42 % | text hierarchy |
| `--h-surface`, `--h-surface-2`, `--h-solid` | dark glass 50 %, 72 %, 95 % | on the game, on the game with text, dialogs |
| `--h-line`, `--h-line-2`, `--h-steel` | cool light grey | hairlines, rings, notes |
| `--h-friend` / `--h-enemy` | `#58aefc` / `#ff5a52` | teams. Colour-blind palette: enemy becomes amber |
| `--h-heal`, `--h-warn`, `--h-crit`, `--h-gold` | green, amber, red, gold | healing, low ammunition, critical health, rewards |

### Type
Barlow Semi Condensed 500, 600 and 700 (SIL OFL 1.1, shipped as WOFF2). Sentence case, no spaced
capitals. Numbers use tabular figures. Hierarchy comes from size, weight and dimming.

### Size and spacing
- HUD unit `--u`: 1 px on an 844 × 390 phone, about 1.6 px at 1080p, times the "HUD size" setting.
  Every HUD measure is a multiple of it, so the whole picture scales together.
- Touch buttons are placed in px (`ui/touchLayout.ts`) and are never smaller than 44 px. Right fire
  78, left fire 56, jump 54, aim 52, others 44–48; weapon cards 92 × 44.
- Icons: 60 % of a round button, 28 px in lists, 46 px medals.
- The middle of the screen stays free: no button within 38 px of the crosshair on any preset and
  screen size (unit-tested).

### States
| State | Look |
|---|---|
| default | dark glass, thin light ring |
| pressed | 70 ms: scale 0.92, brighter fill |
| active (aiming, crouched, weapon in hand) | orange ring or edge |
| cooldown, reload | the ring fills clockwise |
| unavailable (no grenades, nothing to heal) | 38 % opacity |
| context (use, cancel) | chip that exists only while it applies |
| focus (keys, controller) | light frame, only while one of them is in use (`ui/focusNav.ts`); prompts follow the device used last |

### Timing
`--t-press` 70 ms, `--t-fast` 120 ms, `--t-mid` 200 ms, `--t-slow` 420 ms, one easing (`--ease`).
Things that inform (hit marker, damage arc) appear at once and fade; nothing slides across the
crosshair. "Reduced motion" keeps the information and drops the movement.

### Rewards and outcomes
- A line in the books is a line: icon, words, number. Only what is new gets a picture and a frame in the colour of its
  rarity, and only a weapon, a tenth level or a legendary camo gets the light that runs across it.
- Numbers run after their goal and are there before the next line comes. Steel in a bar is what was there before, orange
  what the match added.
- Victory: orange slash, open picture. Defeat: steel slash, the picture without its colour. The layout and every number
  stay the same; a defeat hides nothing and scolds nobody.

## Overlay and UI states
`apps/game-client/src/ui/uiState.ts` holds the overlay state that decides which gameplay controls
are visible and which inputs reach the game:

| State | Touch controls | Fire / aim / actions | Move (keys/pad) | Look |
|---|---|---|---|---|
| `NORMAL_GAMEPLAY` | all | yes | yes | yes |
| `SCOREBOARD_OPEN` | only its ✕ button | no | keys yes, touch no | no |
| `MAP_OPEN` | only its ✕ button | no | keys yes | no |
| `DEATH_SCREEN` | only the scoreboard button | no | no | no |
| `INVENTORY_OPEN`, `PAUSE_MENU_OPEN`, `SETTINGS_OPEN`, `MATCH_END_SCREEN`, `MENU` | none | no | no | no |

`<html data-ui="…">` carries the state for CSS. Opening an overlay releases every finger on the
controls, so nothing stays pressed underneath or fires when it closes.
