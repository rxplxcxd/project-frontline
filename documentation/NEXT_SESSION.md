# Next Session — start here

1. Read `CLAUDE.md`, `documentation/CURRENT_STATE.md`, `documentation/KNOWN_ISSUES.md`.
2. `npm install && npm run typecheck && npm test && npm run test:mp` — all must pass before
   changing anything.
3. The owner's order of work is in [ROADMAP.md](ROADMAP.md) (stages A to I, directive of 2026-12-23), the
   status of every requirement in [PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md), section
   "Development phases", the maps in [MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md).

## Next in line
1. **Stage M3, what the hall shows up**: finer models of VX-9, M-12, SR-3, LR-50 and P9 (all mount points stay where they are, or the
   sights test fails; materials named `wpn_body` or `wpn_accent` take camos), models for the two barrels, a better operator with
   headgear, mask, vest and pack chosen one by one, the chosen camo on the real weapon in the shop. The hall (M2) is published as 0.10.0.
2. **Stage B** is published (0.9.3 full screen, 0.9.4 island and loading). If the owner's phone still falls over on the
   island: the crash message names the step; more can be saved at the drawing targets (150 MB at full resolution),
   the collision world (built twice, 4 MB each) and the break plan (16 MB).
3. **Stage C and D**: one model of weapon handling; real hands and reloads; then both launchers and the charge.
4. **Stage E to H**: sound, optics, maps, accounts. **Book nothing without the owner's approval.**

Needs the owner: whether the island loads and stays on the iPhone, whether the bar at the bottom of the installed
app is gone (close the app and open it again after the update), frame rate and touch layout on real phones.

## Gotchas
- After any run of `tools/materials`, `tools/sky`, `tools/light`, `tools/fx/bullets.py`, `blender/hall` or
  `tools/audio/bank.py`: `node tools/visual-manifest.mjs`, after other changed assets
  `node tools/manifest-sync.mjs`. Otherwise `assets.test.ts` fails.
- After any change to a map: `node tools/look/cards.mjs <map>` (menu picture) and, if something solid of the island
  changed, `npx tsx tools/nav/build.ts`, then `node tools/visual-manifest.mjs`. Unit tests name what is due.
- Never `material.clone()`: use `copyMaterial()`. Load pictures through `pictures.load` / `loadTexture`, files
  through `getFile` and models through `loadModel`, so that they are squeezed and asked for again.
- Light is baked per map. Adding or removing a visible box changes the layout key; then
  `npx tsx tools/light/export.ts <map>` and a new bake are due (LIGHT_AND_MATERIALS.md).
- Pictures of any place, weather and quality: `node tools/look/shots.mjs`; of something breaking:
  `node tools/look/break.mjs`; of every place of a map: `node tools/look/walk.mjs`.
- Pictures of the menu, step by step: `node tools/look/menu.mjs`; browser tests walk through it with `tests/browser/lobby.mjs`
  (signs hover, so Playwright's own `click` may wait forever on them).
- `camera.getTransformationMatrix()` belongs to the picture that was drawn last. Whoever places something on the glass
  calls `getViewMatrix(true)` and `getProjectionMatrix(true)` first.
- HUD and results pictures without starting a match: `node tools/hud/lab.mjs` (`scene=end`, `scene=moment`); effects: `node tools/fx/lab.mjs`.
- No endless CSS animation on hidden elements: it keeps the browser redrawing (cost 25 % of the frames).
- Browser tests with time limits (controls, tracers, camera) fail when they share the machine. In software
  rendering a frame takes about a second: wait for a state, for frames or for match time, never for seconds.
- `window.__frontline.game` is null until the briefing card is gone.
- Anything new that can appear in a match needs its shader before the match (TECHNICAL_ARCHITECTURE.md,
  "No shader is built in the middle of a match"). `node tools/look/stalls.mjs <map>` names what is missing.
- Shell `cd` does not persist between tool calls; always `cd /home/user/project-frontline`.
- `vite preview` holds a command lock: tests pass `--bypass-lock`; kill stray previews you
  started.
- Browser tests need a fresh `BASE=/` build; Pages builds use `BASE=/project-frontline/`.
- Babylon instanced `color` buffers replace vertex colours — keep the palette-texture approach.
- Keep client springs sub-stepped (low FPS stability).
- bpy lives in `/home/user/.venv-blender` in this container: `BLENDER_PY=/home/user/.venv-blender/bin/python npm run assets`.
