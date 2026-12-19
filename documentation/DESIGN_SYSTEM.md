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
| Main menu, every screen (lobby, mode and map selection, gunsmith…) | wordmark in the top bar (34 px, 26 px tablet, 22 px phone) |
| Map loading ("deploying") screen | wordmark above the map name |
| Installed app, home screen, tab | icons above. The manifest and HTML metadata are updated |
| Link previews | `og:image` |

## Colour

| Token | Value | Role |
|---|---|---|
| `--brand` | `#fc6401` | the orange of the icon frame and the banner, sampled from the masters. Brand marks, glows |
| `--brand-glow` | `rgba(252,100,1,.55)` | focus ring, emphasis glow |
| `--brand-white` / `--brand-black` | `#f5f5f5` / `#000` | lettering and background of the marks |
| `--accent` | `#ff7a21` | interactive accent: active buttons, selected tabs, the touch buttons' "on" state, the local player's scoreboard row. One step lighter than `--brand` so small UI text stays readable on dark panels |
| `--accent-2` | `#5fd1c9` | secondary accent (positive events, second-wind) |
| `--gold` | `#f4c35a` | rewards, legendary, victory |
| `--friend` / `--enemy` | `#4aa8ff` / `#ff4d4d` | team colours. Colour-blind mode turns enemy to `#ffa31a` |
| `--ok`, `--warn`, `--danger` | green / amber / red | states |
| `--bg`, `--panel`, `--panel-solid`, `--panel-hi` | dark blue-greys | surfaces |
| `--text`, `--text-dim`, `--text-faint` | | text hierarchy |
| `--line`, `--line-hi` | | hairlines and borders |
| `--overlay` | `rgba(6,8,11,.94)` | full-screen overlays: scoreboard, pause, map |

## Typography
- UI: system stack (`--font`: Segoe UI, Inter, system-ui…). No webfont is shipped. The title
  lettering is the image wordmark, never live text.
- Labels and headings: uppercase, letter-spacing .12–.16 em, weight 700–800 (`.h-cond`).
- Numbers that change (ammo, scores, timers): `font-variant-numeric: tabular-nums`.
- Monospace (`--mono`): debug overlay only.

## Shape, spacing and states
- Radii `--r-sm` 6 px (chips, inputs), `--r-md` 10 px (buttons, corner touch buttons),
  `--r-lg` 14 px (panels). Round touch buttons are circles.
- Spacing scale `--sp-1…5`: 4, 8, 12, 16, 24 px.
- Borders `--border` (hairline) and `--border-accent` (selected).
- Hover: `--panel-hi` background. Active and pressed: `--accent` border plus a 0.92 scale on
  touch buttons. Focus: `--focus` ring. Disabled: 40 % opacity, no pointer events.
- Overlay transparency: HUD panels `--panel` (78 %); full-screen overlays `--overlay` (94 %).
  The HUD behind an open scoreboard drops to 12 % so nothing reads through.
- Touch targets ≥ 44 × 44 px (checked by `npm run test:touch`).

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
