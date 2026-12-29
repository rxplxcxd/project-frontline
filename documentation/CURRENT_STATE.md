# Current State — 2026-12-29

**Playable:** https://rxplxcxd.github.io/project-frontline/ (GitHub Pages, deployed on every
push to `main`). Offline vs bots works fully in the browser; online needs a running server.

## What works today
| Area | State |
|---|---|
| Boot & PWA | WebGL2 check, installable PWA (manifest, icons, versioned service worker) that fills the whole display; loading card with plan, briefing, real progress, cancel, plain messages, "Try again", help after a crash, restart after lost graphics |
| Download | the program 1.06 MB packed; pictures, models and the island's 36,750 pieces are fetched when they are needed and kept |
| Memory | the island as a phone: about 1.0 GB at the worst moment, 0.7 GB while playing, 230 MB of textures (budgets in TECHNICAL_ARCHITECTURE.md section 7) |
| Menu | one dark logistics hall the camera travels through (MENU_AND_RESULTS.md part 3). Home: logo and six signs under the crane. Play (modes in groups, map with photo and plan, opponents, online dialog), Operators (nine sides with three people each: portrait, name, job, a line of theirs; reputation, four stances, up close to the face), Weapons (work bench: weapon in the light, numbers, attachments tried on, camos, field kits), Shop (the own weapon on the counter in every camo, cards, titles for credits), Profile (level, challenges, progress, medals, past matches), Settings (gameplay, controls, graphics, HUD, audio, accessibility, data, credits). Mouse, keys, controller, finger |
| Maps | Blackwater (container freighter, 5 weather variants, two of them real night; **a big wave every three minutes that lists the ship, moves the cargo and floods the hold**), Dead Freight (rail yard in a harbour, 4 weather variants with a night, with cranes, halls and a city behind its fence; **trains by timetable that one can ride, points, a gantry crane**), **Meridian Island** (7.8 km² Battle Royale island with furnished interiors: free roam offline, no BR rules yet — see MERIDIAN_ISLAND_MAP_BIBLE.md) |
| Match | arena maps: TDM, FFA, Kill Confirmed, Domination, Search and Destroy (rounds with one life), **King of the Hill**, **Capture the Flag** (GDD.md), Bot Training; 6 weapons, 21 attachments; FPP/TPP; movement incl. slide, mantle and prone; melee; bots in 5 difficulties; medals, streaks, bounty, second wind; radio chatter; death screen; scoreboard; pause |
| Results | moment of victory or defeat, every reward line by line, statistics, scoreboard, weapons, challenges, what comes next, play again; last ten matches kept (MENU_AND_RESULTS.md) |
| Progression | account level (100), weapon mastery (20), faction reputation, daily/weekly/operation/career challenges, credits, cosmetic shop, medal case, match history; local profile with migration and export |
| Weapons | six models made for the game (9,000 to 27,600 triangles, worn edges, moving parts), every attachment and barrel visible, camos on all of them, finer pictures for the one in the hands, few triangles for those far away — see WEAPON_AND_COMBAT_BIBLE.md |
| Destruction | one server-authoritative system for walls, floors, glass, furniture, vehicles, trees, ropes on every map: 19 materials, 8 kinds of explosion, collapse, debris heaps, chain reactions, wrecks — see DESTRUCTION.md. Weapons that open heavy walls are still missing |
| Online | Colyseus server (60 Hz, 20 Hz snapshots, 8 slots with bot fill), client prediction + reconciliation, interpolation, lag compensation, protocol versioning (8), input rate limits, entering only with the map loaded, a silent or cut line noticed within 3 s and mended by itself, a clean end after 25 s |
| Rendering | photographed skies and light baked per map and weather, lamps, photo-scanned PBR surfaces with wear and wetness, merged map chunks, instancing, weather (rain, fog, lightning, waves), bloom/FXAA/grain/SSAO by quality, ragdolls, tracers, casings, bullet marks and sparks per material — see LIGHT_AND_MATERIALS.md |
| Audio | 242 recorded sounds (hits, breakage, blasts, fire, breath, what one's own hands do with grenades, medicine and plates, and one's own body: edges, rungs, cloth, straps; CC0), 128 recorded sounds of the weapons (every shot near, far and suppressed, magazines, bolts, shells; CC0), steps on fifteen grounds, dry and wet, loops and far sounds for every map (CC0); sound goes through walls by thickness and material, round corners, and answers in the rooms at both ends; music synthesized; 566 sounds listed with licence (AUDIO_ASSET_CATALOG.md) |
| Assets | Blender-generated GLBs (six weapons with grips, laser, sights, optics and muzzle devices; props); third-party: bodies and movements of the people from Microsoft Rocketbox (MIT), one's own hands and sleeves from five scans (CC BY), falling and dying from Quaternius UAL (CC0), photo scans and skies from Poly Haven (CC0), 19 3dassets.dev models incl. 10 nature props (CC0), a library of 1,608 models (CC0 and CC BY), 25 sound packs (CC0) — see `content/ASSET_LICENSES.md` |
| HUD | one design for HUD, touch controls, screens and menu (DESIGN_SYSTEM.md, pictures in `hud/`): score, minimap, compass, kill feed, health and armour, weapon cards, items, hit feedback, scoreboard, death, results, pause |
| Gear | frag, smoke and flash grenades, five kinds of medicine, armour plates, three kits, pouches of fallen players; bots use all of it. In one's own hands every one of them is a real model with parts that open, tear, unroll and press in; the bandage winds itself round the arm — see CHARACTER_ANIMATION_PIPELINE.md section 8 |
| Controls | touch (two independent fire buttons, Smart Aim-on-Fire, five editable layouts, presets for 2 to 5 fingers, layout editor with test mode), keyboard & mouse and controller rebinding with matching prompts, laptop touchpad profile — see CONTROLS.md |
| Weapon handling | one model for weight, inertia, breath, steps, landing, recoil, exhaustion, stress and cold; every weapon with a character of its own; every shot goes where the sights on the screen point, at any frame rate, checked shot by shot in the running game; under heavy fire a magazine can miss its well once — see WEAPON_HANDLING.md |
| Loading | a movement of its own for each of the six weapons, half full and empty; what counts is when the hands do it; interrupted and carried on; shells one by one; pump and bolt worked by hand; magazines, shells and cases fall, bounce and lie there; others are seen to do the same — see WEAPON_HANDLING.md section 6 |
| Own hands | scanned hands, forearms, gloves and sleeves, for each of the 27 people their own; 30 grips on weapons, magazines, bolts and shells, 20 on gear, worked out finger by finger; arms with shoulder, elbow and wrist; blow with butt or pistol — see CHARACTER_ANIMATION_PIPELINE.md section 7 |
| Aiming | every weapon with every sight and muzzle device gives a free, centred view of the target (checked by a test over all combinations, three screen formats, three fields of view); lit marks along the line of fire in four colours; scopes from 1x to 18x, a flip-in magnifier, a hybrid, night vision and thermal that magnify only inside their glass, turned by steps or smoothly |
| Characters | 27 people, three for each side, with a face, a job and clothes of their own; recorded movements at real speed for women and men, the stance of a shooter, small steps when turning, both hands closed round the true shape of every weapon, eyes that look and blink, Havok ragdoll, shadow of their own and contact shade under the feet — see CHARACTER_ANIMATION_PIPELINE.md |
| Tests | 886 unit, 26 multiplayer, 26 for trains, points and crane in the browser, 48 King of the Hill and Capture the Flag in the browser, 48 Search and Destroy in the browser and 15 over a real server, 11 broken lines, 58 for whole rounds in the browser, 132 weapon handling and own body in the running game, 130 menu, 91 results, 28 browser smoke, 54 touch, 18 controls, 14 online, 24 audio, 20 island, 19 camera, 7 tracer, 7 weapon effect, 9 full screen, 29 picture, 31 loading, 12 brand checks; a walk through every place of both arenas with four pictures each (see TEST_REPORT.md) |
| CI/CD | GitHub Actions: typecheck → unit → multiplayer → build → Pages |

## What does not exist yet
See KNOWN_ISSUES.md (hosted server, Battle Royale rules, more maps and modes, explosive weapons,
server-side accounts, real-device performance data). Order of work since 2026-12-24, core gameplay first: ROADMAP.md.

On hold, complete as far as it goes and not switched on: Christmas in the logistics hall (`content/season/xmas/README.md`).

## How to verify quickly
```bash
npm install && npm run typecheck && npm test && npm run test:mp
cd apps/game-client && BASE=/ npx vite build && cd ../.. && npm run test:browser && npm run test:online
```
