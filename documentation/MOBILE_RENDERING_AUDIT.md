# Mobile Rendering Audit

Status: v1.1 (Milestone A). Scope: the owner's report that the 3D view is blurry on iPhone, plus a
check of every step between the scene and the screen. The owner's iPhone screenshots were **not
attached** to the directive, so all measurements below come from emulation (Playwright Chromium,
iPhone user agent, 844×390 CSS px, DPR 3, SwiftShader with `?assumeGpu=1` so the GPU code path
runs). A check on a real iPhone is still open.

The full defect register with before/after images is in [QUALITY_AUDIT.md](QUALITY_AUDIT.md)
(rows 1–5, 15–18). This document is the mobile view of it.

## 1. Pipeline, step by step

| Step | What happens | Finding | Result |
|---|---|---|---|
| Canvas CSS size | `100vw × 100dvh`, safe-area aware | Fills the viewport, re-resolved on resize and orientation change | OK |
| Backing store | CSS size × render density (`engine.setHardwareScalingLevel(1/density)`) | Was 0.8 px per CSS px on iPhone (Auto → old `low`): 675×312 for a 2532×1170 panel, **26.7 % linear** | Fixed: adaptive density with a floor (§2) |
| Dynamic resolution | Frame-time governor (p90 over 1 s windows) | Used to cut up to 45 % on top of #2 | Never goes below the profile floor; then (Auto only) steps to the profile's `fallback` |
| Anti-aliasing | FXAA or MSAA 4× on the HDR target | FXAA on a low-res buffer smeared edges | MSAA 4× on Mobile High, Competitive, PC High/Ultra; FXAA only on Mobile Balanced and PC Performance; never stacked |
| Sharpen | Post-process | Off before | 0.1–0.3 per profile to offset the remaining upscale |
| Film grain, chromatic aberration, DoF, motion blur | — | Grain was on from `medium` up and read as noise | Grain removed; the others are not used |
| Texture filtering | Trilinear + anisotropic | Aniso 1–4 on the old low profiles | Aniso 4 (mobile balanced), 8, 16 |
| Texture size | 512 / 1024 | Old `low` loaded 256 px | Min 512; scanned CC0 materials ship 1024 + 512 variants |
| Mip-maps | Generated for all world textures | — | OK |
| Detail maps | Scan-derived metal/mineral detail on painted steel | New in v1.1 | Keeps decks/hulls crisp up close at one extra fetch |
| HUD | DOM at full DPR | Sharp; made the 3D look worse by contrast | Unchanged; the 3D is now close to it |
| Map thumbnail / minimap | Canvas 2D | Rasterised at 1× | Drawn at screen DPR (up to 3× / 2×) |
| Geometry | Map boxes | All boxes were rendered inside-out (inverted winding): far inner faces, wrong lighting | Fixed in `mapRenderer.pushBox` (QUALITY_AUDIT #18) |

## 2. Graphics profiles (v1.1)

Six profiles replace the four of v1.0. Mobile profiles save on shadows, light count, particles and
view distance — never on sharpness. Source: `apps/game-client/src/engine/quality.ts`.

| Profile | Family | Pixel budget | Floor (px/CSS px on DPR ≥ 2) | AA | Shadows | Textures | Bloom | View | Governor falls back to |
|---|---|---|---|---|---|---|---|---|---|
| Mobile Balanced | mobile | 1.4 MP | 1.5 | FXAA + sharpen 0.25 | off | 512 | off | 240 m | — |
| Mobile High | mobile | 2.2 MP | 2.0 | MSAA 4× | 1024 | 1024 | on | 320 m | Mobile Balanced |
| PC Performance | pc | 1.0 MP | 1.25 | FXAA + sharpen 0.3 | off | 512 | off | 220 m | — |
| Competitive | competitive | 1.8 MP | 1.5 | MSAA 4× | 1024 | 512 | off | 320 m | PC Performance |
| PC High | pc | 2.8 MP | 1.75 | MSAA 4× | 2048 | 1024 | on | 420 m | PC Performance |
| PC Ultra | pc | 8.3 MP | 2.0 | MSAA 4× + SSAO | 4096 | 1024 | on | 600 m | PC High |

Auto picks: iPhone/iPad (Apple GPU) and 8-core/6 GB Android → **Mobile High**; other phones →
Mobile Balanced; Intel/integrated desktop GPUs → Competitive; 8+ cores → PC High. Old saved ids
migrate (`performance` → Mobile Balanced on phones, PC Performance on desktops; `high`/`ultra` →
Mobile High on phones).

### Computed render size per device (from `resolveDensity`, before dynamic resolution)

Percent = linear share of the native panel; floor = the lowest the governor may go.

| Device | Mobile Balanced | Mobile High | PC Performance | Competitive | PC High | PC Ultra |
|---|---|---|---|---|---|---|
| iPhone 15 landscape (844×390 @3) | 1688×780 (67 %, floor 50 %) | 2182×1008 (86 %, floor 67 %) | 1471×680 (58 %, floor 42 %) | 1974×912 (78 %, floor 50 %) | 2462×1137 (97 %, floor 58 %) | 2532×1170 (100 %, floor 67 %) |
| iPhone SE landscape (667×375 @2) | 1334×750 (100 %, floor 75 %) | 1334×750 (100 %, floor 100 %) | 1334×750 (100 %, floor 63 %) | 1334×750 (100 %, floor 75 %) | 1334×750 (100 %, floor 88 %) | 1334×750 (100 %, floor 100 %) |
| iPad 11 landscape (1194×834 @2) | 1791×1251 (75 %) | 2388×1668 (100 %) | 1493×1043 (63 %) | 1791×1251 (75 %) | 2090×1460 (88 %) | 2388×1668 (100 %) |
| Android 20:9 (915×412 @2.625) | 1763×794 (73 %, floor 57 %) | 2210×995 (92 %, floor 76 %) | 1490×671 (62 %, floor 48 %) | 1999×900 (83 %, floor 57 %) | 2402×1082 (100 %, floor 67 %) | 2402×1082 (100 %, floor 76 %) |
| Laptop 1512×945 @2 | 2268×1418 (75 %) | 3024×1890 (100 %) | 1890×1181 (63 %) | 2268×1418 (75 %) | 2646×1654 (88 %) | 3024×1890 (100 %) |
| Desktop 1920×1080 @1 | native | native | native | native | native | native |

Before v1.0's fix the same iPhone rendered at 26.7 % (old `low`), 33 % (`medium`) or 50 % (`high`).
What Auto now picks on an iPhone 15 renders at **86 %** and never goes below 67 %.

## 3. Tests

- Unit (`tests/unit/core.test.ts`, "adaptive render resolution"): every profile keeps a phone at or
  above its floor and never above native; standard-DPR desktops stay native; only the software
  rasteriser may go below native; old ids migrate; six profiles, fallback chains end without
  cycles, both mobile profiles keep a floor ≥ 1.5.
- Browser smoke/touch tests run the GPU code path in emulation and record render size, DPR and
  profile in `tests/browser/out/report.json`.

## 4. Open

1. **Real iPhone frame times and a side-by-side photo** — the owner's screenshots were not
   attached; nothing here has been measured on Apple silicon.
2. WebGPU path: planned, not active (WebGL2 everywhere).
3. Hold interiors on Blackwater still use procedural materials (low-frequency detail).
4. Light seam at the roof/side join inside tunnel containers (QUALITY_AUDIT #6).
