# PROJECT: FRONTLINE
### Modern Competitive Warfare — a browser FPS

Babylon.js · Havok Physics · Colyseus · TypeScript · Blender (headless) · PWA

**Play:** https://rxplxcxd.github.io/project-frontline/ — offline against bots works in any
WebGL2 browser; online needs a running server (`npm run server`, then *Online* on the Play screen).

> Vertical slice. See `documentation/CURRENT_STATE.md` for what works today,
> `documentation/KNOWN_ISSUES.md` for what does not, and `documentation/ROADMAP.md` for what comes next.

## Quick start
```bash
npm install
npm run dev        # game client on http://localhost:5173
npm run server     # optional: multiplayer server on ws://localhost:2567
npm test           # unit tests (game-core)
npm run test:mp    # real server + two protocol clients
npm run build && npm run test:browser && npm run test:touch && npm run test:online   # Playwright suites
```

## Documentation
| | |
|---|---|
| Agents & contributors | `CLAUDE.md` |
| Vision & rules | `documentation/PROJECT_BIBLE.md`, `GDD.md` |
| Systems | `TECHNICAL_ARCHITECTURE.md`, `WEAPON_AND_COMBAT_BIBLE.md`, `SECURITY.md` |
| World | `WORLD_AND_CONTENT_BIBLE.md`, `FACTIONS_AND_OPERATIONS_BIBLE.md`, `maps/BLACKWATER.md` |
| Assets | `ASSET_PIPELINE.md`, `content/ASSET_LICENSES.md` |
| Status | `CURRENT_STATE.md`, `KNOWN_ISSUES.md`, `TEST_REPORT.md`, `CHANGELOG.md`, `NEXT_SESSION.md` |
| Decisions | `DECISION_LOG.md`, `adr/`, `PHASE_0_FEASIBILITY_REPORT.md`, `COMPETITOR_ANALYSIS.md` |

## Repository layout
| Path | Purpose |
|---|---|
| `packages/game-core` | Shared deterministic simulation: movement, collision, weapons, combat, bots, nav, modes, factions, operations, progression, net protocol |
| `apps/game-client` | Babylon.js client (rendering, audio, UI, input, offline matches, online netcode, PWA) |
| `apps/game-server` | Colyseus authoritative match server |
| `blender/` | Headless Blender generators producing GLB assets |
| `content/` | Asset manifest and license database |
| `tests/` | Unit, browser (Playwright) and multiplayer tests |
| `documentation/` | Bibles, architecture, ADRs, state and roadmap |
