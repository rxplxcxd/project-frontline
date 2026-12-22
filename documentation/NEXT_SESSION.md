# Next Session — start here

1. Read `CLAUDE.md`, `documentation/CURRENT_STATE.md`, `documentation/KNOWN_ISSUES.md`.
2. `npm install && npm run typecheck && npm test && npm run test:mp` — all must pass before
   changing anything.
3. Ask the owner (interactive widget) about:
   - **Hosting the dedicated server** (free tier provider vs. self-host; any account creation
     needs explicit approval).
   - Network access for CC0 asset hosts (api.polyhaven.com, ambientcg.com, kenney.nl) and the
     Pages domain for live smoke tests (rxplxcxd.github.io).

## Highest-value tasks (in order)
1. **Graphic revamp, one identity**: materials, light, sky, colour per map, first-person arms, operators
   (owner's directives; findings in `CREATIVE_QUALITY_AUDIT.md` once written).
2. **Destruction and impacts per material** (glass, wood, metal, ceramics, plastic, masonry) on top of
   `engine/debris.ts`, `engine/surfaces.ts`, `engine/blasts.ts`.
3. Open points of [PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md): loot and inventory,
   Battle Royale rules, vehicles, Extraction, Prop Hunt, recorded audio, more maps.
4. Real-device check of the touch layout and the frame rate (needs the owner's phones).

## Gotchas
- HUD pictures without starting a match: `node tools/hud/lab.mjs`; effects: `node tools/fx/lab.mjs`.
- No endless CSS animation on hidden elements: it keeps the browser redrawing (cost 25 % of the frames).
- Browser tests with time limits (controls, tracers, camera) fail when they share the machine.
- Shell `cd` does not persist between tool calls; always `cd /home/user/project-frontline`.
- `vite preview` holds a command lock: tests pass `--bypass-lock`; kill stray previews you
  started.
- Browser tests need a fresh `BASE=/` build; Pages builds use `BASE=/project-frontline/`.
- Babylon instanced `color` buffers replace vertex colours — keep the palette-texture approach.
- Keep client springs sub-stepped (low FPS stability).
- bpy lives in `/home/user/.venv-blender` in this container: `BLENDER_PY=/home/user/.venv-blender/bin/python npm run assets`.
