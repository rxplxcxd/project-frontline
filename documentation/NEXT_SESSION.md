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
1. **Bundle, step 2** (step 1 done: deep imports, 8.06 → 3.34 MB): lazy-load match-only code
   (effects, post-processing, physics) and the menu scene separately; measure first load.
2. **Relevance culling** in `apps/game-server/src/room.ts#sendSnapshot`: per-client player
   lists filtered by distance + coarse visibility; keep teammates always.
3. **Network impairment test**: extend `tests/multiplayer/two-clients.ts` with a delaying
   WebSocket proxy (100/200 ms, jitter) and check reconciliation counts stay low.
4. **Touch test**: Playwright `hasTouch` context driving the on-screen stick/buttons.
5. **Dead Freight** blockout as `packages/game-core/src/maps/deadFreight.ts` using
   `MapBuilder`, then flip `available: true` in `maps/index.ts`.

## Gotchas
- Shell `cd` does not persist between tool calls; always `cd /home/user/project-frontline`.
- `vite preview` holds a command lock: tests pass `--bypass-lock`; kill stray previews you
  started.
- Browser tests need a fresh `BASE=/` build; Pages builds use `BASE=/project-frontline/`.
- Babylon instanced `color` buffers replace vertex colours — keep the palette-texture approach.
- Keep client springs sub-stepped (low FPS stability).
- bpy lives in `/home/user/.venv-blender` in this container: `BLENDER_PY=/home/user/.venv-blender/bin/python npm run assets`.
