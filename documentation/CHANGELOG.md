# Changelog

All dates 2026-12-18 (first development run). Newest first.

## 0.1.0 — vertical slice
### Changed
- Touch HUD layout: ammo and health between the thumb zones, pause/scoreboard buttons in the
  top-right corner, kill feed beside them, radio subtitles above the readouts; the ammo offset
  follows the touch-layout size setting.
- Server sends per-client snapshots with relevance culling (anti-ESP): out-of-sight enemies
  and their positional events are withheld; clients hide withheld players.
- Babylon imported via deep paths through `engine/babylon.ts`: main chunk 8.06 MB → 3.34 MB
  (gzip 1.83 → 0.85 MB), shaders on demand.
- Play screen: map card keeps its width on small screens; Blackwater plan drawn bow-right
  instead of as a rotated sliver.

### Added
- `npm run test:touch`: emulated phone with real multi-touch (stick, look, fire while moving,
  crouch/jump, reload, pause, layout and overlay checks).
- `QUALITY=ultra npm run test:browser` exercises shadows, SSAO, bloom, physics and ragdolls.
- Faction radio chatter: voice lines as subtitles with a synthesized radio chirp (spawn, kill,
  empty-mag reload, win/lose; occasional teammate chatter).
- Online browser test (two Chromium clients + real server) and offline smoke test.
- Content-integrity and bot-callsign unit tests; multiplayer test in CI.
- Documentation set: bibles, architecture, security, ADRs, reports, asset license database.
- Colyseus server (`@colyseus/core` + ws transport): 60 Hz authoritative match, 20 Hz
  snapshots, bot fill to 8, input budgets, protocol versioning, health route.
- Game client: Babylon renderer with quality profiles, Blackwater in four weather variants,
  FPP/TPP, HUD, menus (Play, Gunsmith, Operators, Challenges, Armory, Career, Settings),
  pause/death/end screens, synthesized audio and music, touch/gamepad input, PWA.
- Blender pipeline: procedural weapons, attachments, FP arms, operator and props as GLB.
- game-core: deterministic simulation (movement, collision, weapons, combat, bots + nav,
  modes, factions, operations, progression, net protocol), Blackwater map as code.

### Fixed
- Touch controls did nothing in a match: the HUD layer caught every touch (CSS specificity of
  `#ui > *` beat `.hud { pointer-events: none }`); also stopped desktop clicks from
  re-capturing the mouse. Toasts no longer block taps either.
- Missing physics scene component in the deep-import build blocked boot at quality ≥ Low
  (found by the Ultra run); physics init now degrades instead of breaking boot.
- Pointer lock refused after an online join produced an unhandled rejection; now a click hint.
- Viewmodel/camera springs diverged at low frame rates (now sub-stepped).
- End screen header scrolled out of view on focus.
- Only four distinct bot names appeared (stride shared a factor with the name list).
- Ping stayed inflated after a single long frame (median filter).
- Leave dialog claimed online XP is kept by the server (it is not).
- Suppressed shots by humans still pinged the minimap.
- World name tags now escape player-provided text.
- Characters rendered white (instanced colour buffer replaced vertex colours) → palette texture.
- Server matchmaking 404 (custom HTTP handler) → routes via the transport's Express app.
