# Next Session — start here

1. Read `CLAUDE.md`, `documentation/CURRENT_STATE.md`, `documentation/KNOWN_ISSUES.md`.
2. `npm install && npm run typecheck && npm test && npm run test:mp` — all must pass before
   changing anything.
3. The owner's order of work is in [ROADMAP.md](ROADMAP.md) (P0 to P3, directive "core gameplay first" of 2026-12-24;
   ▶ marks what runs), the status of every requirement in
   [PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md), section "Development phases", the maps in
   [MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md).

4. What to test after a change: `node tools/due.mjs --since <commit>` ([TEST_STRATEGY.md](TEST_STRATEGY.md)). Never carry a result over to changed code.
5. Whoever builds a map or a mode reads its bible first: [MAP_BIBLE](MAP_BIBLE.md), [ZOMBIES](ZOMBIES_MODE_BIBLE.md), [EXTRACTION](EXTRACTION_MODE_BIBLE.md); order and packages: "Dependencies" in the roadmap.

## Next in line
1. **P0, K8**: others in movement: walking in every direction, sprint, crouch, prone, climb, vault, ladder, zipline, loading, blow, medicine,
   in step online. One's own body (K7) and hands (K4 to K6) are done: CHARACTER_ANIMATION_PIPELINE.md sections 7 to 9. The means are there:
   `mantleAt()` (where the body is while climbing), `limbs.ts` (hands on edges and rungs), `gearMoves.ts` and `reloads.ts` (tables of movements),
   `tests/unit/loopback.ts` (online play without a network). Noted for it: `netSession.ts` does not use `lz` (ladder, zipline) of others yet,
   others change weapons by `equipTime` alone, their steps while prone and their slides still sound as before.
2. **P0, K9 to K16**: hits checked against the numbers, bots, sound, optics, matches without a hitch.
3. **P1**: rounds and objectives, kit for maps, then maps and modes side by side; accounts; the comparison of servers.
   **Book nothing without the owner's approval.**

Cosmetics and seasons (P3) rest until then, everything made for them is kept.

Needs the owner: whether the island loads and stays on the iPhone, whether the bar at the bottom of the installed
app stays gone, whether 0.18.0 ended the black flashes, the restart on turning, the long last step of loading and the VX-9 in the picture (close the app and open it again after the update), frame rate and touch layout on real phones.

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
- Pictures out of a scene that is played (climbing, a ladder, the zipline): `node tools/look/moment.mjs`.
- Pictures of any place, weather and quality: `node tools/look/shots.mjs`; of something breaking:
  `node tools/look/break.mjs`; of every place of a map: `node tools/look/walk.mjs`.
- Pictures of the menu, step by step: `node tools/look/menu.mjs`; browser tests walk through it with `tests/browser/lobby.mjs`
  (signs hover, so Playwright's own `click` may wait forever on them).
- `camera.getTransformationMatrix()` belongs to the picture that was drawn last. Whoever places something on the glass
  calls `getViewMatrix(true)` and `getProjectionMatrix(true)` first.
- HUD and results pictures without starting a match: `node tools/hud/lab.mjs` (`scene=end`, `scene=moment`); effects: `node tools/fx/lab.mjs`.
- After any change of how the figures stand: `npx tsx tools/look/poses.ts` (the shade in their clothes is baked over those
  stances) and `python blender/generators/hud_icons.py --only s-stand,…` (the stance icons are traced from them). Figures from
  close by in the running game: `node tools/look/figures.mjs`; as plain shapes without a browser: `npx tsx tools/look/posed.ts`.
- One's own hands in any pose: `npx tsx tools/look/hands.ts <out.jpg> <weapon> <action>` (seconds, without a browser) and
  `node tools/look/hold.mjs <map> …` (in the finished game). After a change of a weapon's shape its grips are due again: `blender/hands/SOURCE.md`.
- No endless CSS animation on hidden elements: it keeps the browser redrawing (cost 25 % of the frames).
- After any change to aiming, camera, viewmodel, input or the trigger: `npm run test:handling` (four processes with `--only=` on ports of
  their own take three minutes; the part `pictures` eight). It has a clock of its own, so other work may run beside it.
- `{ ...vector }` of a Babylon vector has no x, y, z (they are getters). Write `{ x: v.x, y: v.y, z: v.z }` for game-core.
- What happens between client and server is tested fastest without a network: `tests/unit/loopback.ts` (real room, real session, any delay
  and jitter, a second of play in milliseconds).
- `InputFrame` of the client has `adsHeld`, `PlayerInput` of game-core has `ads`. Scripts that hold the aim button need the first.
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
