# PROJECT: FRONTLINE
### Modern Competitive Warfare — a browser FPS

Babylon.js · Havok Physics · Colyseus · TypeScript · Blender (headless) · PWA

> Work in progress. See `documentation/CURRENT_STATE.md` for what works today and `documentation/ROADMAP.md` for what comes next.

## Quick start
```bash
npm install
npm run dev        # game client on http://localhost:5173
npm run server     # optional: multiplayer server on ws://localhost:2567
npm test           # unit tests (game-core)
```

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
