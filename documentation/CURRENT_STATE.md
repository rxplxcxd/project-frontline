# Current State — 2026-12-22

**Playable:** https://rxplxcxd.github.io/project-frontline/ (GitHub Pages, deployed on every
push to `main`). Offline vs bots works fully in the browser; online needs a running server.

## What works today
| Area | State |
|---|---|
| Boot & PWA | WebGL2 check, progress screen, installable PWA (manifest, icons, versioned service worker), ~4–5 s to menu in software rendering |
| Menu | 3D lobby scene; Play (featured operation, modes, difficulty, bot count, mixed difficulty, online dialog), Gunsmith (weapons, stats, mastery, attachments with locks, camos, live 3D inspect), Operators (9 factions, lore, looks I–III, reputation), Challenges, Armory (credit shop, cosmetics only), Career (stats, medals, history), Settings (gameplay, controls, graphics, audio, accessibility, data) |
| Maps | Blackwater (container freighter, 4 weather variants), Dead Freight (rail yard), **Meridian Island** (7.8 km² Battle Royale island with furnished interiors: free roam offline, no BR rules yet — see MERIDIAN_ISLAND_MAP_BIBLE.md) |
| Match | arena maps: TDM, FFA, Kill Confirmed, Domination, Bot Training; 6 weapons, 13 attachments; FPP/TPP; movement incl. slide, mantle and prone; melee; bots in 5 difficulties; medals, streaks, bounty, second wind; radio chatter; death screen; scoreboard; pause; end screen with animated progression |
| Progression | account level (100), weapon mastery (20), faction reputation, daily/weekly/operation/career challenges, credits, cosmetic shop, medal case, match history; local profile with migration and export |
| Online | Colyseus server (60 Hz, 20 Hz snapshots, 8 slots with bot fill), client prediction + reconciliation, interpolation, lag compensation, protocol versioning, input rate limits |
| Rendering | merged map chunks, instancing, procedural PBR textures, weather (rain, fog, lightning, waves), bloom/FXAA/grain/SSAO by quality, ragdolls, physics props, decals, tracers, casings |
| Audio | synthesized SFX and music at the device's own sample rate (fixed: silent game on 48 kHz devices), 3D positional with HRTF on high quality, zone reverb, weather beds |
| Assets | Blender-generated GLBs (weapons, attachments, arms, props, operator gear); third-party: KV-7 + 3 attachments from Ace 3D's AR-15 (CC BY 4.0), operator body + animation clips from Quaternius UBC/UAL (CC0), 11 Poly Haven scans incl. 4 terrain layers (CC0), 19 3dassets.dev models incl. 10 nature props (CC0) — see `content/ASSET_LICENSES.md` |
| HUD | one design for HUD, touch controls, screens and menu (DESIGN_SYSTEM.md, pictures in `hud/`): score, minimap, compass, kill feed, health and armour, weapon cards, items, hit feedback, scoreboard, death, results, pause |
| Gear | frag, smoke and flash grenades, five kinds of medicine, armour plates, three kits, pouches of fallen players; bots use all of it |
| Controls | touch (two independent fire buttons, Smart Aim-on-Fire, five editable layouts, presets for 2 to 5 fingers, layout editor with test mode), keyboard & mouse and controller rebinding with matching prompts, laptop touchpad profile — see CONTROLS.md |
| Characters | skinned 65-bone operator, prone pose and crawl, melee strike, clip blending at real movement speed, aim twist, two-hand IK on every weapon, Havok ragdoll on the same skeleton |
| Tests | 167 unit, 17 multiplayer, 27 browser smoke, 50 touch, 16 controls, 13 online, 5 audio, 20 island, 16 camera, 7 tracer, 7 weapon effect, 11 brand checks (see TEST_REPORT.md) |
| CI/CD | GitHub Actions: typecheck → unit → multiplayer → build → Pages |

## What does not exist yet
See KNOWN_ISSUES.md (hosted server, more maps/modes, destruction tiers 2–3, server-side
accounts, real-device performance data, bundle splitting).

## How to verify quickly
```bash
npm install && npm run typecheck && npm test && npm run test:mp
cd apps/game-client && BASE=/ npx vite build && cd ../.. && npm run test:browser && npm run test:online
```
