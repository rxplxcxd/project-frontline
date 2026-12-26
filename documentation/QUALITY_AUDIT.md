# Quality Audit — Visual, Environment, Animation, Mobile

Directive: *CRITICAL QUALITY & ASSET INTEGRATION* (2026-12-18). Status of this file: first full pass.
Every row names the defect, the cause category, what we measured, what changed and what is still open.
Nothing here is marked fixed without a measurement, a test or a screenshot behind it.

## How this audit was done
- The owner's iPhone screenshots were **not attached** to the directive, so every reported defect was
  reproduced on our side first:
  - iPhone in landscape emulated in Playwright: 844×390 CSS px at DPR 3 (iPhone 12–15 class), touch on.
  - Desktop: 1280×720 at DPR 1.
  - The container has no GPU (Chromium + SwiftShader). Frame rates measured here are **not**
    representative of a phone; resolutions, scaling factors and screenshots are. GPU code paths were
    exercised with the `?assumeGpu=1` test hook, which makes device detection ignore the software
    renderer.
- Visual tour of Blackwater with a camera script (open containers from inside, stacks, cargo hold,
  bridge, bow, stern, all stairwells). Screenshots in `documentation/quality/`.
- Geometry and collision checked in code: every spawn ray-cast for open view, every hold stairwell
  walked up and down with the real movement code (unit tests).

## Defect register

Cause categories: 1 Rendering · 2 Model quality · 3 Materials · 4 Textures · 5 Geometry ·
6 Asset import · 7 Object placement · 8 Collision · 9 Animation · 10 UI · 11 Responsive layout ·
12 Mobile performance.

| # | Reported / found | Cat. | Root cause (measured) | Change | Status |
|---|---|---|---|---|---|
| 1 | 3D world very blurry on iPhone | 1, 12 | Auto picked the old `low` profile on iPhones; it capped the render density at 0.8 px per CSS px: **675×312 rendered for a 2532×1170 screen (26.7 % linear)**. `medium` gave 33 %, `high` 50 %. The frame-time governor could cut a further 45 % on top. | Adaptive resolution (see "Rendering" below): pixel budget per profile, floor of 1.25 px/CSS px on DPR ≥ 2 screens that the governor never goes under. Performance profile now renders **1471×679 (58 %)**, Competitive 1973×912 (78 %), High 2461×1137 (97 %). | Fixed and measured in emulation; check on a real iPhone still open |
| 2 | 3D blurrier than the HUD | 1 | The HUD is DOM text, drawn by the browser at the full DPR 3; the 3D canvas was drawn at 0.8 px/CSS px and upscaled ×3.75. | Same as #1; plus film grain removed (it was on from `medium` up and reads as noise/blur on small screens) and a light sharpen pass on every profile. | Fixed |
| 3 | Poor anti-aliasing / shimmering | 1 | FXAA only, on a low-res buffer. | MSAA 4× (WebGL2) on Competitive/High/Ultra, FXAA on Performance; FXAA never stacked on MSAA. | Fixed |
| 4 | Poor texture quality | 4, 3 | `low` used 256 px textures and anisotropic filtering 1–4, so floors and walls smeared at grazing angles. | Minimum texture size 512 on every profile (1024 High, 4096 Ultra), anisotropic 4/8/8/16. | Fixed for filtering and size |
| 5 | Blurry environment details | 4, 3 | Beyond #1 and #4: our procedural wall/deck textures are low-frequency (large stains, few sharp details). The cargo-hold pump room reads as plain grey-green blocks (`env-hold-pumproom-walls.jpg`). | — | Improved in v1.1: six CC0 Poly Haven scans replace the procedural concrete, brick, corrugated iron, asphalt, gravel and crate wood (1024 px, 512 px on phone profiles); scan-derived detail maps sit on the painted-steel materials so decks, hulls and wagons stay crisp up close (`tex-scans-*.jpg`). Hold interiors still procedural |
| 6 | Missing container walls | 5, 7 | Container shells are closed (checked: side, roof and end panels in `props.glb`, 2 cm boxes). What does look like a missing wall: containers in a row touch, so the **brand decal of the neighbour sat 1.5 cm inside the open tunnel container** and showed through its wall (`env-container-decal-bleed-before.jpg`). | Decals only on sides that are not covered by another container (`sideCovered`). | Fixed (`…-after.jpg`). A thin seam of light at the roof/side join inside tunnel containers is still visible: **open** |
| 7 | Bad object placement | 7 | **16 spawns faced a wall closer than 5 m** (13 on Blackwater, 3 on Dead Freight), e.g. stern quarters 1.85 m, hold 1.65 m. | `orientSpawns()` turns each such spawn toward the nearest open direction (11.25° steps, keeps the designer's heading where possible). Unit test: every spawn on every playable map has ≥ 5 m open view. | Fixed + tested |
| 8 | Problematic stairs and transitions | 5, 7, 8 | Hold stairwells S2–S5 opened toward a container row that ended **0.21 m** from the opening: the only way in was over the railing. A crate overlapped the bottom of S4. | S2–S5 now open toward the cross-aisle (+x), railing moved to the closed side, crate moved. Unit tests walk all six hold stairwells up and down with the real movement code, no jumping. | Fixed + tested |
| 9 | Stairs look broken | 5 | Each step was a 0.35 m slab of alpha-tested grating; seen from below a flight read as a lattice cage, solid (concrete) steps floated. | Open stairs: thin grating treads between two steel stringers; solid stairs are filled down to the floor. Collision unchanged. | Fixed (`env-stairs-before/after.jpg`) |
| 10 | Incomplete or wrong collisions | 8 | Railings were drawn as solid 1.05 m slabs although bullets pass through them (shoot-through by design), so what you saw and what happened disagreed. Grating stairs blocked bullets although you can see through them. | Railings drawn as posts, handrail, mid-rail and toe board (collision unchanged). Grating stair slabs are shoot-through. Map boxes are visual and collision at the same time by construction, so the remaining mismatch risk is limited to props and to visual-only boxes. | Fixed for railings/stairs; prop colliders vs. meshes: **open** (needs a scripted audit) |
| 11 | Daylight "ghost dome" | 1, 3 | Found in the tour: the fake volumetric floodlight cones were drawn in daylight and peaked at their open far end, leaving a hard bright ellipse in mid-air (`env-daylight-beam-before.jpg`). | Beams scale with sky darkness (off in day/dawn, half at dusk, full at night) and fade out toward the far end. | Fixed |
| 12 | Unnatural character animations | 9, 2 | The third-person operator was a rigid segmented model from our Blender script, moved by procedural code: no skeleton, no clips, no blending. The rifle was held at an odd high angle. | Skinned 65-bone body (Quaternius UBC, CC0) with Universal Animation Library clips (CC0) blended at the real movement speed, legs turned to the movement direction (reverse playback for backpedal), spine aim twist and two-bone IK for both hands on each weapon's grip and handguard points; ragdoll on the new skeleton. Gear refitted onto the body in Blender. Two bugs found in game and fixed: frozen culling box (rigs vanished after moving), corpses stayed red. | **Fixed** (`char-menu-before/after.jpg`, `char-ingame-*.jpg`). Remaining: no strafe/backpedal/rifle clips in the free UAL (reverse playback + IK instead), reload is an IK pose, not a clip |
| 13 | Insufficient weapon models | 2, 6 | All weapons were primitive procedural meshes. | KV-7 rebuilt from "AR-15 3D Model – Game-Ready Rifle Asset" by Ace 3D (CC BY 4.0): 11.8k triangles, PBR textures, split into rifle, scope, vertical grip and suppressor, re-anchored to our weapon system. Attribution in Settings → Credits. | **Done** in 0.11.0: all six weapons are own models of 9,000 to 27,600 triangles with baked wear; the AR-15 is out of the game |
| 14 | Primitive first-person arms | 2, 9 | Box-and-cylinder arms. BAMEN "FREE FPS Arms" (CC BY) was downloaded and checked: no animations, and a 100× scale mismatch between bones and mesh. | Deferred in favour of arms cut from the UBC body, so first and third person match. | **Done** in 0.15.0: hands, gloves and sleeves from 3D scans, coloured like the person one plays, with solved grips for every weapon and thing |
| 15 | Mobile menus not optimized | 10, 11 | iPhone landscape (390 px tall): header, tab bar, a huge DEPLOY heading and the featured card filled the screen; mode cards and the Deploy button were below the fold (`before-iphone-menu.jpg`). Map thumbnail and HUD minimap were rasterised at 1× and looked soft. | Landscape-phone layout (`max-height: 520px`): slim header and tabs, two columns, compact operation card and mode cards (≥ 44 px touch height), Deploy bar pinned to the bottom of the column. Thumbnail and HUD minimap drawn at the screen's pixel density (up to 3× / 2×). Touch test checks that Deploy and every mode card are on screen without scrolling. | Fixed (`after-iphone-menu.jpg`; 844×390 and 667×375 checked) |
| 16 | Unreliable touch | 10 | Fixed in `db6bcae` (pointer capture per control, separate touch HUD layout); automated touch test 18/18. | — | Fixed in emulation; real-device check open |
| 17 | Mobile performance | 12 | Adaptive governor existed but traded sharpness first. | Governor now lowers resolution only down to the floor, then (Auto only) steps down a profile after three slow windows; it never blurs below the floor. | Needs real-device frame times |
| 18 | Flat, untextured ground; crates that look like open boxes; dark decks (found in the v1.1 texture work) | 5, 1 | **Every map box rendered inside-out.** `mapRenderer.pushBox` wound its quads so Babylon's back-face culling dropped each outward face and drew the far inner face instead. Measured: switching culling off changed the image (it must not for closed boxes); the Dead Freight ground slab (0.6 m thick) showed its underside, which sat below the far-ground plane, so the whole yard floor showed as the flat colour of that plane. Lighting used outward normals on faces seen from the back, so walls and decks read darker. | Index order reversed in `pushBox`. Before/after: `map-winding-ground-before-after.jpg`, `map-winding-blackwater-before-after.jpg`. | Fixed |
| 19 | Collision vs. visuals mismatch risk; floating or intersecting objects (directive v1.1 A3/A4) | 7, 8 | No automated check existed: every placement was eyeballed. | `validateMap()` with 18 checks over every playable map, run in unit tests (zero errors required). Collision profiles as data. Found and fixed with it: z-fighting stair treads flush with the hold floor (Blackwater, 6 places); three placement mistakes in the new Dead Freight features before any playtest. See `maps/MAP_BUILDING.md`. | Fixed + tested; 25/24 z-fight pairs remain as warnings |

## Rendering (section B)

### Before → after on the same scene (emulated iPhone, 844×390 CSS px, DPR 3)
| Profile | Render size | px per CSS px | % of native (linear) |
|---|---|---|---|
| before: low (what Auto picked on iPhone) | 675×312 | 0.80 | 26.7 % |
| before: medium | 844×390 | 1.00 | 33.3 % |
| before: high | 1266×585 | 1.50 | 50.0 % |
| **after: Performance** | 1471×679 | 1.74 | 58.1 % |
| **after: Competitive** | 1973×912 | 2.34 | 77.9 % |
| **after: High** | 2461×1137 | 2.92 | 97.2 % |

Desktop 1280×720 at DPR 1 renders native in every profile. Side by side crop:
`documentation/quality/sharpness-iphone-crop.jpg` (before low / after Performance / after High).

### What decides the resolution
`resolveDensity()` in `engine/quality.ts`:
- each profile has a pixel budget (Performance 1.0 MP, Competitive 1.8, High 2.8, Ultra 8.3);
- density = √(budget / CSS pixels), clamped between a floor and `min(DPR, profile max)`;
- the floor is 1.25 (Performance), 1.5, 1.75, 2.0 px/CSS px on DPR ≥ 2 screens, 1.0 on DPR 1;
- the resolution-scale slider (0.75–1.5) multiplies the budget, never the floor;
- software rendering (no GPU) keeps a 0.35 MP budget with a 0.5 floor, so CI stays usable.

Since 0.18.0 the automatic sharpness settles instead of swinging (`engine/governor.ts`: down after 90 slow frames, up after 4 s of calm, twice as long a wait
after each failed attempt), and the canvas changes its size only directly before a picture is drawn (ADR-007): the cause of black flashes on phones.

### Checked and ruled out
| Item | Finding |
|---|---|
| Canvas CSS size vs. backing store | Canvas fills the viewport; backing store = CSS size × density, re-resolved on resize and orientation change. |
| Depth of field, motion blur | Not used anywhere. |
| Bloom | Off on Performance and Competitive, mild on High/Ultra. |
| Chromatic aberration, grain | Aberration 0; grain removed. |
| Mipmaps | All generated textures have mipmaps; anisotropic filtering now set per profile. |
| WebGPU | Not used: the WebGL2 path is what we test, and Babylon falls back to WebGL1 by itself (MSAA is then off). Switching to WebGPU would be a decision for the owner, not a silent change. |

### Debug overlay
Settings → Graphics → "Render & performance overlay", or F3, or `?debug` in the URL. Shows API and GPU,
profile, AA, sharpen, anisotropy, CSS size and DPR, render size and px/CSS px (with target and floor),
hardware scaling, fps, average and p95 frame time, draw calls, triangles, meshes and an estimate of
texture memory.

## Asset acquisition (section C)
Register with licenses, hashes and decisions: `content/ASSET_LICENSES.md` (section "External asset
register"). In short: AR-15 by Ace 3D shipped until 0.10.1 (CC BY 4.0), then replaced by an own model; Quaternius UBC + UAL (CC0) shipped as the
third-person operator; S.W.A.T. Operator rejected (real police insignia on its patch texture); BAMEN arms
deferred; Mixamo not used without the owner's own account.

## Still open, in priority order
1. Dedicated strafe/rifle/reload clips for other players (#12 remainder); one's own arms are done since 0.15.0 (#14).
2. Scans for the remaining procedural materials (hull paint, hold walls, sleepers) (#5).
3. Remaining weapons on real models (#13).
4. Prop collider audit (#10) and the light seam in tunnel containers (#6).
5. Real-device numbers for #1, #16 and #17 — needs the owner's phone.
