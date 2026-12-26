# CLAUDE.md — working agreement for agents on PROJECT: FRONTLINE

Read this first, then `documentation/CURRENT_STATE.md` and `documentation/NEXT_SESSION.md`.

## What this is
A browser FPS: Babylon.js 9 (WebGL2) + Havok (cosmetic physics) + Colyseus 0.18 + TypeScript,
own models from headless Blender (`bpy`) and checked free assets (CC0, CC BY), shipped as a PWA on GitHub Pages.
Fictional setting: the port city of Port Meridian. No real brands, logos, agencies or extremist groups.

## Commands
```bash
npm install                    # workspaces: packages/game-core, apps/game-client, apps/game-server
npm run dev                    # client dev server (http://localhost:5173)
npm run server                 # Colyseus server (ws://localhost:2567, GET /health)
npm run typecheck              # tsc for core, client and server
npm test                       # vitest unit tests (game-core simulation, maps, assets, client parts)
npm run test:mp                # real server + two headless protocol clients
npm run build                  # production client build (BASE=/repo/ for Pages)
npm run test:browser           # Playwright smoke test against the build
npm run test:touch             # emulated phone, real multi-touch
npm run test:online            # two browser clients on the real server
                               # more in tests/browser: controls, tracers, camera, weaponfx, audio, brand, island
BLENDER_PY=~/.venv-blender/bin/python npm run assets   # regenerate GLBs (bpy 5.3)
```
Browser tests need a prior `cd apps/game-client && BASE=/ npx vite build`.
Headless Chromium uses SwiftShader (software WebGL2): expect 1–12 FPS; tests check function, not performance.

## Architecture in one paragraph
`packages/game-core` holds the whole deterministic game simulation (movement, collision world,
weapons, combat, bots + nav grid, modes, factions, operations, progression, net protocol, maps as
code). The client (`apps/game-client`) renders it with Babylon and runs it locally for offline play
(`LocalSession`) or predicts it against the server (`NetSession`). The server
(`apps/game-server`) runs the same `Match` at 60 Hz authoritatively and sends 20 Hz snapshots.
See `documentation/TECHNICAL_ARCHITECTURE.md`.

## Rules (from the master directive — non-negotiable)
- Never commit secrets; never ask anyone to publish an API key. No paid services, accounts,
  subscriptions or credit-card steps without the owner's explicit consent.
- Every asset needs a traceable license (see `content/ASSET_LICENSES.md`). No ripped, pirated,
  paid or extracted commercial game assets. External assets (CC0, CC BY) are registered in
  `content/asset-library.json` via `tools/asset-manager/am.mjs`; CC BY and CC0 sources are listed in
  Settings → Credits (`apps/game-client/src/content/credits.ts`).
- No pay-to-win, no real-money randomness. Cosmetics only, bought with earned credits.
- Bots must not cheat (no wallhacks): they use line of sight, FOV, hearing and reaction delays.
- Never fake test results. Report failures with output. Never silently switch the engine.
- Do not bypass network restrictions; ask the owner to allow hosts instead.
- Work on `main` (owner's choice); Pages deploys every push via `.github/workflows/pages.yml`.

## Conventions
- Coordinates: y up; yaw 0 faces +Z; forward = (sin yaw, 0, cos yaw); pitch > 0 looks down.
- Gameplay numbers live in data tables in game-core (`weapons.ts`, `bots.ts` DIFFICULTIES,
  `modes.ts`, `progression.ts`), not in the client.
- Client-only polish (camera, viewmodel, audio, effects) must never affect simulation results.
- Import Babylon only via `apps/game-client/src/engine/babylon.ts` (deep imports). A new Babylon
  feature may need a side-effect import there; verify with `QUALITY=ultra npm run test:browser`.
- Springs/integrators in the client must be stable at low frame rates (sub-step them).
- Nothing may build a shader in the middle of a match. Light limits only through `engine/lightLimit.ts`,
  exposure only through `Renderer.expose`, changes to a material that is not in use yet inside `unseen()`,
  and a crumb out of sight for everything that can appear later (TECHNICAL_ARCHITECTURE.md, section 4).
- Everything on a map can break. New walls, props and models need no code for it, only a material
  (`packages/game-core/src/destruction/materials.ts`); see `documentation/DESTRUCTION.md`.
- Full-screen UI layers inside `#ui` that are not interactive must set `pointer-events: none`
  on their own class (the `#ui` default has zero specificity on purpose); `npm run test:touch`
  fails if a layer swallows touches or clicks meant for the game.
- Update `documentation/CURRENT_STATE.md`, `CHANGELOG.md`, `KNOWN_ISSUES.md` and
  `NEXT_SESSION.md` at the end of every session.
