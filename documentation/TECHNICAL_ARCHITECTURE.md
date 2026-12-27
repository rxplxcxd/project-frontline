# Technical Architecture

## 1. Stack (versions as installed)
| Layer | Choice | Version |
|---|---|---|
| Language | TypeScript (strict) | 5.9 |
| Renderer | Babylon.js, WebGL2 engine | @babylonjs/core 9.40 |
| Physics (cosmetic) | Havok WASM via Babylon plugin | @babylonjs/havok 1.3.14 |
| Multiplayer | Colyseus core + ws transport, custom snapshot protocol | @colyseus/core 0.18.30, @colyseus/sdk 0.18.10 |
| Build | Vite (Rolldown) | 8.4 |
| Tests | Vitest (unit), Playwright + Chromium (browser), tsx (multiplayer) | vitest 4.1, playwright 1.63 |
| Assets | Headless Blender via pip `bpy` | bpy 5.3.1 |
| Hosting | GitHub Pages (static PWA) via Actions | — |

## 2. Repository
```
packages/game-core     deterministic simulation, data tables, maps-as-code, net protocol
apps/game-client       Babylon client, UI, audio, input, sessions (offline / online), PWA
apps/game-server       Colyseus room running the same Match authoritatively
blender/               generators (weapons, gear, props) and importers + shared lib (fl.py)
tools/                 light bake, skies, materials, sound bank, asset manager, map planning,
                       picture tools (look/), flow audit
tests/unit             vitest: movement, combat, bots, progression, net encoding
tests/multiplayer      real server + two protocol clients
tests/browser          Playwright smoke (offline) and online (two browsers + server)
documentation/         bibles, ADRs, reports, state
content/               asset license database
```

## 3. Simulation (`packages/game-core`)
- `CollisionWorld`: axis-aligned boxes with flags (SLIPPERY, INVISIBLE, NO_WALK,
  SHOOT_THROUGH, …), material per box (footsteps, penetration, impacts), ray slab tests,
  ground queries. Maps are TypeScript builders (`MapBuilder`) producing boxes, zones, spawns,
  capture points, lights and props — no binary level format.
- `stepMovement`: fixed-step character controller (walk/sprint/crouch/slide/jump, step-up,
  mantle/vault detection, slippery surfaces). Pure function of state + input + world.
- `Match`: players, weapons (fire timing, reload, swap, spread/recoil), hitscan with penetration
  and falloff, spawn selection, modes (TDM/FFA/KC/DOM/Training), medals, XP events, bots,
  match end. `step(dt, stepHumans)` lets the server/client step humans themselves.
- Where a shot goes: the client sends the point under its sights with the trigger (`PlayerInput.at`), the simulation shoots from the eye to
  that point if it lies within 37° of the view, spread is added afterwards. [WEAPON_HANDLING.md](WEAPON_HANDLING.md).
- Lag compensation: each player keeps a short position history; a shot from a human is traced
  against targets rewound by that shooter's `rewind` time (the moment the shooter's picture showed, sent with the trigger; server-capped at 400 ms).
- `BotBrain`: perception (FOV cone + LOS raycast + hearing radius + teammate callouts),
  states roam/engage/search/retreat, aim model (reaction delay, error that decays while
  tracking, headshot bias), burst discipline, strafing, cover, objective play. Bots produce
  the same `PlayerInput` humans do.
- `NavGrid`: walkable cells generated from the collision world with jump/drop/mantle links;
  A* paths for bots.
- `NavGrid` is updated in place when something breaks or a heap of debris closes a way.
- `Destruction` (`src/destruction/`): reads any map into things made of cells, takes shots, blows,
  collisions and blasts, works out what breaks, falls or is thrown, and emits events. See
  [DESTRUCTION.md](DESTRUCTION.md).
- Progression (`progression.ts`) is pure: `applyMatch(profile, summary)` returns the new
  profile; challenges refresh by day/week keys.

## 4. Client (`apps/game-client`)
```
main.ts          boot, menu ↔ match flow, settings application, SW registration
engine/          renderer (quality profiles, post FX), stage (everything 3D that lives
                 for the session), mapRenderer (merged chunk meshes, instanced props, lamps),
                 world/ (baked light, surfaces, box and terrain meshes, sea, rain, haze),
                 libraryRenderer (streams the model library around the camera), atmosphere
                 (sky, fog, rain, lightning, weather variants), materials + textures (photo
                 scans, procedural in a worker), characters (skinned rigs with palette texture
                 + ragdolls), viewmodel (weapon and things in hand, attachments, camo, inspect),
                 hands/ (one's own hands, gloves and sleeves: who wears what, arms and fingers
                 as sums), wreck/ (everything that breaks), impacts, bulletMarks, sparks, blasts, debris, puffs,
                 effects (tracers, casings, particles), physics (Havok), assets (GLB loading)
game/            Game (per match: camera, events → feedback, HUD frame), sessions
                 (LocalSession: runs Match; NetSession: predicts + interpolates), input
                 (keyboard/mouse/pointer lock, gamepad, touch), menuScene (3D lobby)
net/             NetSession
ui/              menu, hud, pause and death screens, results/ (moment, rewards, report; see
                 MENU_AND_RESULTS.md), focusNav (arrow keys and controller for every screen), dom helpers
audio/           WebAudio engine (buses, HRTF on high quality, reverb impulses per zone
                 type), recorded sounds of the world (worldSounds), a synthesizer for weapons,
                 steps, ambience and music
```
Four rules of the client since 0.18.0: whoever wants another canvas size asks `Renderer`, which carries it out before the next picture ([ADR-007](adr/ADR-007-render-lifecycle.md)) · phones
have one layout, sideways ([ADR-008](adr/ADR-008-orientation.md)) · every file comes through `core/files.ts` ([ADR-009](adr/ADR-009-loading.md)) · places that carry people are simulated in their own axes
(planned with V3, [decision 39](DECISION_LOG.md)). What Zombies and Extraction need: [ADR-011](adr/ADR-011-zombies-extraction.md).

Babylon is imported **only** through `engine/babylon.ts` (deep imports of the registering
modules plus explicit side-effect imports for scene components: shadows, depth/geometry/prepass
renderers, particles, physics, picking, glTF 2.0 loader). This cut the main chunk from 8.06 MB
to 3.34 MB; shaders are split into on-demand chunks by Babylon.

Rendering notes:
- Light: one material plugin (`engine/world/worldLight.ts`) gives every surface, model, weapon and
  character the light baked for the map and weather, plus wear, wetness and the bevelled look of edges.
  Outdoor light from a prefiltered photographed sky. See [LIGHT_AND_MATERIALS.md](LIGHT_AND_MATERIALS.md).
- Map geometry is merged per chunk and material (few draw calls); props and characters are
  thin instances. Babylon's instanced `color` buffer replaces vertex colours, so characters use
  a 16×64 palette texture addressed by UVs; the instance colour carries only light-probe tint
  and hit flash.
- Instance sources live at y = −5000 so map point lights never affect them; the menu uses
  dedicated lights limited to character and weapon meshes.
- Quality profiles (Performance/Competitive/High/Ultra, `engine/quality.ts`) set a pixel budget
  and density floor/cap, AA (FXAA or MSAA 4×), sharpen, anisotropy, shadows, texture size,
  bloom/SSAO, max lights, rain, particles, decals, physics props, ragdolls, view distance.
  `resolveDensity()` turns budget + CSS size + DPR into render pixels per CSS pixel; on DPR ≥ 2
  screens a floor (1.25–2.0) keeps the 3D image sharp. Auto-detection: software renderer →
  Performance; phones → Competitive (Apple GPU or ≥ 6 GB / 8 cores) else Performance;
  integrated GPU → Competitive; else High. The governor lowers density only to the floor, then
  steps the Auto profile down. Details and measurements: `QUALITY_AUDIT.md`.
- **No shader is built in the middle of a match.** Behind the briefing card, before every match,
  `Stage.settle()` sets the weather, furnishes the first place (`LibraryRenderer.prime`) and waits until
  every shader is ready (`warm`). Things that are not on the map yet get a crumb out of sight: broken
  walls, heaps, loose parts, dark lamps, tracers, casings, scorch marks, an opponent, every weapon and
  item in the hand. Whatever is new and may appear later needs such a crumb too; `tools/look/stalls.mjs`
  plays a match chapter by chapter and names everything that was forgotten.
- Four habits of Babylon that cost frames, and what keeps them away. Use these helpers for new code:
  - loading any model raises the light limit of every material, which asks for other shaders →
    `limitLights()` in `engine/lightLimit.ts` pins it (never set `maxSimultaneousLights` directly);
  - changing the exposure or a texture of a material sends every surface of the map looking for its
    shader → `Renderer.expose()`, and `unseen()` in `engine/unseen.ts` for a material not in use yet;
  - a shader is thrown away with the last thing that uses it → one unseen figure stays (`Stage.stand`);
  - the width of a model's index list is part of a shader's name → set to one value in `worldLight.ts`.
- WebGPU: Babylon supports it, but the client ships WebGL2 only for now (see ADR-002).

### How a map gets onto the screen without filling the memory
A phone closes a page that takes too much, without a word. What the large map needs is therefore held down at
every step (measured with `tools/look/memory.mjs`, targets in section 7):
- **Pictures lie squeezed on the graphics card** (`engine/pictures/`): workers fetch, unpack and encode them to
  ASTC 4x4 (phones, Apple) or BC7/BC5 (other computers), four times smaller than plain ones, with every smaller
  size. At the start the encoder checks its own work on the graphics card and is switched off if anything is
  wrong; `?pics=off|astc|bc` forces a kind. Baked light keeps every texel in place (`exact`).
- **Shared buffers** (`engine/world/pages.ts`): walls, terrain and furniture live in a few large buffers instead of
  26,000 small ones; corners are packed into 16 to 28 bytes.
- **No second copy in the page.** What is on the graphics card is not kept in JavaScript as well. If the browser
  takes the graphics away, the page starts anew (`core/revive.ts`, at most twice in ten minutes) and says so.
- **Worked out beforehand:** the ways of the bots (`assets/nav`, `tools/nav/build.ts`), the map pictures of the
  menu (`assets/maps`, `tools/look/cards.mjs`), the light's layout. A stamp in each file says for which state of the
  map it was made; unit tests fail when a map has moved on.
- **The placed pieces of the island are a file** (`assets/maps/meridian_island.library.gz`, written by `tools/world/furnish.ts`):
  `fetchMap(id)` brings it before anybody calls `getMap(id)`; tools and tests get it through `tools/world/given.ts`.
- **Built in slices** (`core/pace.ts`): long loops hand the thread back, so that the clean-up can run and the card
  moves on; a load can be called off at every step.
- **Furniture is streamed** around the camera (`libraryRenderer.ts`) within a budget of 60, 90, 220 or 600 MB by
  quality; phones get smaller pictures for small pieces.
- **Every file is asked for up to three times** (`core/files.ts`). What stays away ends the load with a plain
  message, "Try again" and "Back to menu". It never ends in a grey world.
- **A diary** (`core/diary.ts`) remembers the last step across a crash: the next start names it and offers lighter
  graphics or a small map.
- A copy of a material shares the pictures of the original (`engine/copyMaterial.ts`): Babylon's `clone()` copies
  every texture, and nobody throws those copies away.

## 5. Networking
```
client                                   server (Colyseus room 'frontline', filterBy mode)
  'where' ─────────────────────────────▶ 'where' {map, operation}: the client loads that map
  'ready' ─────────────────────────────▶ welcome {protocol, you, mode, map, seed, operation,
                                          teamFactions, difficulty, time, broken, drops};
                                          only now the player spawns and snapshots flow
  'in' [NetInput×≤8] @ 60 Hz steps ─────▶ queue (≤12), ≤1 input/tick (2 when behind),
                                          input credit budget (refill 1/tick, cap 10)
  ◀───────────────────────────── 'snap' @ 20 Hz {t, acks, players (quantised), events}
  ◀───────────────────────────── 'roster' @ 1 Hz + on join/leave {names, teams, scores}
  'ping' t ─────────────────────────────▶ 'pong' t;  'rtt' ms (median of 5) → shown ping
  'loadout' ────────────────────────────▶ validated against weapon/attachment tables
```
- Inputs are quantised (`encodeInput`) and the client predicts with the *decoded* input, so
  prediction and server use identical numbers.
- Reconciliation: on each snapshot the predicted position at the acked sequence is compared
  with the server's; above 6 cm (1.5 m during mantles) the client snaps to the server state and
  replays pending inputs.
- Remote players are interpolated 100 ms behind the server clock; the local match clock is
  steered toward server time and hard-resynced beyond 0.75 s.
- **What others do with body and hands** (protocol 7) is told whole in every snapshot while it goes on: the climb with its start,
  goal, edge and time (`packMantle`), the rope and its ends (`packZip`), the thing in the hands, its phase and since when
  (`packDoing`), sprinting. The client runs it on by its own clock between two snapshots, so a lost one changes nothing.
- Only cosmetic events for the local player (shot, reload, empty, swap, move) come from local
  prediction; hits, kills, XP and score always come from the server. Locally, remote players
  are permanently "protected" so predicted shots can never deal damage.
- **Relevance culling** (`game-core/relevance.ts`): every client gets its own snapshot with
  only the players it could see or hear (self, teammates, < 10 m, line of sight from the eye
  or a ±0.55 m peek offset to head/chest/lead position, audible shots), lingering 0.6 s.
  Positional events are filtered likewise; hit events keep the damage but drop the attacker
  position for third parties. The client hides players it receives no data for and pings
  the minimap at the shot origin instead of a live position.
- **The body** (effort, stress, cold; WEAPON_HANDLING.md section 5) is counted by the server for everybody and told to its owner only
  (`NetPlayer.bd`, three numbers). Whether a reload goes wrong is the server's word (`reload` event with `slip`); it reaches the
  owner long before the magazine arrives at the well, so both ends show the same reload to the tick.
- **Destruction** travels as events in the snapshots (`break`, `moved`, `rubble`, `burst`): outcomes, not
  damage. Every client applies them to the same map and has the same solid world. The welcome message
  carries everything broken so far.
- **Broken connections**: a line counts as dead after 20 to 24 s without an answer (a browser that builds
  shaders does not answer pings). A dropped player keeps the place for 20 s, stands still meanwhile, and
  gets the current state again after reconnecting (the SDK retries by itself).
- **Tests without a network** (`tests/unit/loopback.ts`): the real `FrontlineRoom` and the real `NetSession` talk through an object that
  stands in for the transport, with delay, jitter and frame rate of one's choice and a clock of the test's own.
- Server settings by environment: `MATCH_SECONDS` (length of a match), `RELOAD_FUMBLES` (0 to 1, how often reloads go wrong under heavy
  fire; 0 = never).
- Server room: 60 Hz `setSimulationInterval`, `TARGET_PLAYERS = 8` (bots fill and leave as
  humans join), protocol version check on join, name sanitising, malformed-message tolerance,
  idle kick after 60 s (180 s while loading), match restart 12 s after the end.

## 6. PWA & deployment
- `manifest.webmanifest` (fullscreen, landscape), icons generated from `icons/icon.svg`.
- `sw.js` is registered with `?v=<commit>-<build time>`: new deploys get a new cache; HTML is
  network-first, other same-origin GETs cache-first.
- `.github/workflows/pages.yml`: `npm ci` → typecheck → unit tests → multiplayer test →
  `vite build` with `BASE=/<repo>/` → Pages deploy.
- The dedicated server is not hosted anywhere yet (no paid hosting without approval); players
  can enter any `ws://`/`wss://` server URL in the Online dialog.

## 7. Performance budget (targets)
| Profile | Target | Draw calls | Triangles | Notes |
|---|---|---|---|---|
| Performance | 60 FPS on phones and old iGPUs | < 150 | < 250k | no shadows, FXAA, sharpen |
| Competitive | 60–120 FPS on 2020+ iGPU / recent phones | < 350 | < 1M | 1k shadows, MSAA, no bloom |
| High/Ultra | 120+ FPS on discrete GPU | < 500 | < 2M | 2–4k shadows, SSAO on Ultra |

Memory, the large map with the profile `mobile-high`, counted by `tools/look/memory.mjs`:

| What | Target | Measured (0.9.4) | 0.9.3 |
|---|---|---|---|
| The page's process, worst moment | <= 1,200 MB | 951 to 1,023 MB | 1,494 MB |
| The page's process while playing, first match | <= 750 MB | 673 to 718 MB | 1,090 MB |
| ... after nine matches in a row | <= 900 MB | 838 MB | not measured |
| Textures | <= 250 MB (`mobile-balanced`: 200) | 208 to 252 MB (129) | 777 MB |
| Graphics memory, worst moment | <= 400 MB | 331 to 380 MB | 941 MB |

Not in these numbers: the pictures being drawn themselves at a phone's full resolution, about 150 MB. Real phones
cannot be measured from here.

Measured so far only under SwiftShader (no GPU in the build environment): 5–12 FPS at Performance,
1280×720 (software rendering uses its own 0.35 MP budget). Real-hardware numbers are an open item in KNOWN_ISSUES.md.
