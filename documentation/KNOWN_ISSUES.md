# Known Issues

Severity: 🔴 blocks a goal · 🟠 important · 🟡 minor. Update this file every session.

## Performance & platform
- 🟠 **Unmeasured on real hardware.** The build environment has no GPU; all FPS numbers come
  from SwiftShader (7–12 FPS at Potato, 1280×720). Real desktop/mobile numbers are needed.
- 🟠 **8.06 MB main JS chunk (1.83 MB gzip)**, caused by importing `@babylonjs/core` through its
  barrel. Fix: deep imports (`@babylonjs/core/Meshes/mesh` etc.) + manual chunks; expected
  < 3 MB. Havok WASM adds 2 MB (loaded only when physics props/ragdolls are enabled).
- 🟡 WebGPU is not shipped. A hidden `graphicsApi` setting exists; the renderer is WebGL2 only.
- 🟡 Below 10 FPS the client simulates at most 6 steps per frame, so a very slow device runs
  its own player in slow motion (consistent with the server, never faster).
- 🟡 Displayed ping includes main-thread frame time (measured in the page). Accurate at
  normal frame rates; inflated under software rendering.

## Online
- 🔴 **No hosted dedicated server.** Online play needs someone to run `npm run server` and
  share a `ws://`/`wss://` URL. Hosting is an owner decision (accounts/payment policy).
- 🟠 Progression earned online is applied to the local profile, not server-verified.
- 🟠 Snapshots include every player regardless of visibility (wallhack data exposure).
- 🟡 Private matches have no invite codes/lobby browser; rooms are matched by mode only.
- 🟡 Not yet tested under artificial latency, jitter and packet loss.

## Content & features
- 🟠 One playable map (Blackwater). Dead Freight has operations written but no map yet.
- 🟠 Modes Search & Destroy, King of the Hill, Capture the Flag not implemented.
- 🟡 Destruction tiers 2–3 (breakable glass/panels, scripted events) not implemented; tier 1
  (physics-reactive props) is cosmetic and client-side.
- 🟡 The ship's collision is static; ship motion is suggested by horizon/camera rocking only.
- 🟡 Gyro aiming setting is stored but not implemented (not shown in the UI).
- 🟡 Profile import is missing (export exists).
- 🟡 Character animation is procedural (joint poses), no motion capture; ragdolls need
  quality ≥ Low.
- 🟡 Audio is fully synthesized: consistent and license-free, but less realistic than recorded
  foley. CC0 sample libraries are a candidate once network access is granted.

## Testing gaps
- 🟠 Touch controls and gamepad are implemented but not covered by automated tests or real
  devices.
- 🟡 The deployed GitHub Pages URL cannot be opened from the build sandbox; deploy status is
  taken from the Actions job result.
