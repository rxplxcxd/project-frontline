# Current State — 2026-12-18

**Playable:** https://rxplxcxd.github.io/project-frontline/ (GitHub Pages, deployed on every
push to `main`). Offline vs bots works fully in the browser; online needs a running server.

## What works today
| Area | State |
|---|---|
| Boot & PWA | WebGL2 check, progress screen, installable PWA (manifest, icons, versioned service worker), ~4–5 s to menu in software rendering |
| Menu | 3D lobby scene; Play (featured operation, modes, difficulty, bot count, mixed difficulty, online dialog), Gunsmith (weapons, stats, mastery, attachments with locks, camos, live 3D inspect), Operators (9 factions, lore, looks I–III, reputation), Challenges, Armory (credit shop, cosmetics only), Career (stats, medals, history), Settings (gameplay, controls, graphics, audio, accessibility, data) |
| Match | Blackwater in 4 weather variants; TDM, FFA, Kill Confirmed, Domination, Bot Training; 6 weapons, 13 attachments; FPP/TPP; movement incl. slide and mantle; bots in 5 difficulties; medals, streaks, bounty, second wind; radio chatter; death screen; scoreboard; pause; end screen with animated progression |
| Progression | account level (100), weapon mastery (20), faction reputation, daily/weekly/operation/career challenges, credits, cosmetic shop, medal case, match history; local profile with migration and export |
| Online | Colyseus server (60 Hz, 20 Hz snapshots, 8 slots with bot fill), client prediction + reconciliation, interpolation, lag compensation, protocol versioning, input rate limits |
| Rendering | merged map chunks, instancing, procedural PBR textures, weather (rain, fog, lightning, waves), bloom/FXAA/grain/SSAO by quality, ragdolls, physics props, decals, tracers, casings |
| Audio | synthesized SFX and music, 3D positional with HRTF on high quality, zone reverb, weather beds |
| Assets | Blender-generated GLBs (weapons, attachments, arms, operator, props), all original |
| Tests | 22 unit, 15 multiplayer, 21 browser smoke, 12 browser online — all passing |
| CI/CD | GitHub Actions: typecheck → unit → multiplayer → build → Pages |

## What does not exist yet
See KNOWN_ISSUES.md (hosted server, more maps/modes, destruction tiers 2–3, server-side
accounts, real-device performance data, bundle splitting).

## How to verify quickly
```bash
npm install && npm run typecheck && npm test && npm run test:mp
cd apps/game-client && BASE=/ npx vite build && cd ../.. && npm run test:browser && npm run test:online
```
