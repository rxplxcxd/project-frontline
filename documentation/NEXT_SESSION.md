# Next Session — start here

1. Read `CLAUDE.md`, `documentation/CURRENT_STATE.md`, `documentation/KNOWN_ISSUES.md`.
2. `npm install && npm run typecheck && npm test && npm run test:mp` — all must pass before
   changing anything.
3. The owner's order of work (directives of 2026-12-21 and 2026-12-22) is below. Statuses are kept in
   [PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md), section "Development phases".

## Order of work
0. **In progress, asked for by the owner on 2026-12-23**: a clear sight picture for every weapon with every
   attachment (new sights and muzzle devices from `blender/generators/kit.py`).
1. **Phase 1, rest**: rocket launcher, grenade launcher, breaching charge.
2. **Phase 2, Battle Royale on Meridian Island**, playable alone against up to 49 bots: lobby, plane with
   a random course, jump, parachute (touch, keyboard, controller), loot and inventory with visible 3D
   models, zone phases, map, bots that land, loot, fight and follow the zone, result screen.
3. **Phase 3, maps**: Deepwater (maritime industrial plant), High Stakes (own architecture and mood),
   Sunfall (own landscape and light), Cold Storage (cold materials, fog, industrial interiors). Each with
   routes checked by the flow audit and a complete walk through every place (`tools/look/walk.mjs`).
4. **Phase 4, hosting**: compare free tiers, VPS, game hosting and serverless for 50 players per match,
   with a concrete proposal. **Book nothing without the owner's approval.**
5. **Graphics follow-up** (directive of 2026-12-22): lighting and character per room, more detail outside,
   the same quality on every map, island facades and trees, first-person arms, weapons and operators.
6. Open points of the audit: Extraction, Prop Hunt, vehicles, recorded weapon and footstep sounds.

Needs the owner: a look at the frame rate and the touch layout on real phones.

## Gotchas
- After any run of `tools/materials`, `tools/sky`, `tools/light`, `tools/fx/bullets.py` or
  `tools/audio/bank.py`: `node tools/visual-manifest.mjs`, after other changed assets
  `node tools/manifest-sync.mjs`. Otherwise `assets.test.ts` fails.
- Light is baked per map. Adding or removing a visible box changes the layout key; then
  `npx tsx tools/light/export.ts <map>` and a new bake are due (LIGHT_AND_MATERIALS.md).
- Pictures of any place, weather and quality: `node tools/look/shots.mjs`; of something breaking:
  `node tools/look/break.mjs`; of every place of a map: `node tools/look/walk.mjs`.
- HUD pictures without starting a match: `node tools/hud/lab.mjs`; effects: `node tools/fx/lab.mjs`.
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
