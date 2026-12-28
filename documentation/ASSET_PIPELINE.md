# Asset Pipeline

## 1. Policy
- Our own work first where it carries the game's identity (weapons, gear, hall, maps); real scans and
  photographs where nothing drawn comes close (people, hands, materials, furniture, sounds).
- External assets come only from free sources with a recorded licence (`content/ASSET_LICENSES.md`,
  `content/asset-manifest.json`, for the model library `content/assets/ASSET_REGISTRY.json`): CC0 first,
  CC BY with the author named in Settings → Credits, MIT with its notice. The menu hall takes CC0 only.
  If a source ever needs a licence to be accepted, stop and ask the owner.
- **No model whose author has marked it "NoAI"** on Sketchfab, whatever its licence says: an AI looks at
  everything that goes through these tools. `tools/asset-manager` refuses such models. If a model that is
  already in the maps has to go, `content/assets/overrides.json` keeps its measurements (`was`) and names the
  one shown in its place (`standIn`): the maps are drawn up as before, and nothing else moves.
- Never: paid assets, ripped or extracted game assets, "free" models of unclear origin, real
  logos, insignia or trademarks.
- Large archives: `am.mjs fetch oga:<page> --kind audio --pick <words in the path>` takes single files out
  of a ZIP without fetching all of it.

## 2. Blender (headless, `bpy`)
- Install once: `python3.13 -m venv ~/.venv-blender && ~/.venv-blender/bin/pip install bpy==5.3.1`
  (Blender 5.3 as a Python module; no GUI, no Blender download needed).
- Run: `BLENDER_PY=~/.venv-blender/bin/python npm run assets` (`scripts/build-assets.sh`).
- Library `blender/lib/fl.py`: primitives (box with bevel/taper, cylinder, sphere, torus,
  loft from rings), materials named `mat_<slot>`, box UVs, auto-smooth, modifier application,
  `consolidate()` (joins meshes per material but keeps animated parts `mag`/`bolt`/`scope`
  separate), triangle counting, glTF export with `extras` (sockets) and a JSON report.
- Axis convention: Blender −Y forward, +Z up → Babylon +Z forward, +Y up after glTF
  conversion; right-side details go on Blender −X.

### Generators
| Script | Output (`apps/game-client/public/assets/…`) | Contents |
|---|---|---|
| `generators/guns.py` | `weapons/w_*.glb`, `weapons/fine/` | the six weapons: bevelled parts with sockets (optic, muzzle, barrel, underbarrel, magazine, laser, grips, eject, sight), standard, long and short barrels, moving bolt, trigger and magazine, one mesh with few triangles for others' hands; wear, dirt and engravings baked into colour, normal and occlusion/roughness/metal. `tools/pack-glb.mjs --weapon` takes the uppermost cartridge out of the magazine and a shell out of the M-12's holder as parts of their own (`tools/lib/rounds.mjs`), so that an empty magazine is seen to be empty and a shell can lie in the hand |
| `generators/kit.py` | `weapons/kit.glb`, `weapons/fine/` | sights, optics, muzzle devices, vertical and angled grip, laser; baked the same way |
| `hands/*.py` (then `tools/pack-hands.mjs`) | `hands/*.glb`, `hands/tone/`, `hands/grips.json` | one's own hands, forearms, gloves and sleeves from five scans (CC BY 4.0), dyed and painted for each of the 27 people; 24 grips on weapons and 18 on gear for two sizes of hand. The scans are not in the repository, see `blender/hands/SOURCE.md` |
| `people/build.py`, `clips.py`, `portraits.py` (then `tools/pack-people.mjs`) | `people/*.glb`, `people/fine/`, `people/moves.gz`, `people/face/` | the 27 people from the figures of the Microsoft Rocketbox library (MIT): real marks off, own ones on, dyed, one page each, on our skeleton; their recorded movements; their portraits. The originals are not in the repository, see `blender/people/SOURCE.md` and `CHARACTER_ANIMATION_PIPELINE.md` |
| `generators/props.py` | `props/props.glb` | 20/40 ft containers (closed/open), barrels, crates, chairs, monitors, lifebuoys, extinguishers, toolboxes, bottles, cups … |
| `generators/field_flag.py` | `props/flag.glb` | the pole, its foot and the finely divided cloth of Capture the Flag; the emblem is painted in the game, the cloth waves in the shader |

### Current budgets (from the generator reports)
| Asset | Triangles | Bytes |
|---|---|---|
| KV-7 / SR-3 / VX-9 / LR-50 / M-12 / P9 | 27,577 / 27,258 / 19,903 / 17,809 / 15,590 / 9,036 | 482 / 461 / 377 / 327 / 322 / 233 kB with pictures of 512 px |
| The same from afar | 2,863 / 2,860 / 1,900 / 1,900 / 1,900 / 1,900 | in the same files |
| Kit (sights, optics, muzzle devices, grips, laser) | 22 parts | 709 kB |
| Finer pictures per weapon, fetched for the one in the hands | – | 1,024 px on phones, 2,048 px on PCs |
| One's own arms, both, as worn | 34,700 (hand 13,424, sleeve 3,920) | 230 to 390 kB with relief, 60 to 90 kB of colours per person |
| People (27) | near 5,900 to 13,900, from afar 2,600 to 4,200 | 159 to 351 kB each with pictures of 512 px; 1,024 and 2,048 px beside them |
| Their movements | – | 97 kB |
| Props atlas (18 meshes) | 80–1968 each | 727 kB total |
Targets: weapon ≤ 30k triangles in the own hands and ≤ 3k in others', operator ≤ 15k, prop ≤ 2k.

### Weapons, step by step
`OUT=<dir> SIZE=2048 SAMPLES=12 python blender/generators/guns.py <weapon …>` models, unwraps and bakes (12 to 17 minutes per weapon on
four cores; `DRAFT=1` for a quick look, `PREVIEW=<dir>` for pictures). Parts are baked in layers of those that do not touch
each other, so that no edge is worn where another part covers it. Then
`node tools/pack-glb.mjs --weapon <glb …>` puts pictures of 512 pixels into the model and those of 1,024 and 2,048 beside it
(`weapons/fine/`), and `node tools/visual-manifest.mjs` and `node tools/manifest-sync.mjs` write down what is there.
`tests/unit/sights.test.ts` then looks through every sight with every attachment.

## 3. Runtime-generated content (client)
- **Textures** (`engine/textures.ts`, worker `texWorker.ts`): value-noise/fbm painters produce
  albedo + normal/roughness sets for steel, deck, rust, grating, concrete, wood, container
  paints and water at the quality profile's texture size (256–1024). Camos are finished pictures since 0.10.0
  (`tools/materials/camos.py`).
- **Map geometry**: built from the map's collision boxes (TypeScript), merged per chunk and
  material; containers and props are instanced from the Blender GLBs.
- **Audio** (`audio/synth.ts`): every sound is synthesized into AudioBuffers at boot —
  gunshots per weapon sound profile (close/distant/suppressed), mechanics, footsteps per
  material, impacts, whizz, UI tones, radio chirps, weather loops, thunder, creaks, foghorn,
  reverb impulses per zone type, and a generative music system using faction motifs.
- **Icons**: `public/icons/icon.svg` (original reticle + freighter mark) rasterised to PNG
  with headless Chromium.

## 4. Adding an asset
1. Write or extend a generator; keep sockets as named empties.
2. Run the generator; check the `_report.json` budget.
3. Register it in `content/asset-manifest.json` (id, path, origin `procedural`, license
   `project-original`), or for an external file: source URL, author, license, date, checksum.
4. Load it via `engine/assets.ts`; never reference a file that is not in the manifest.

## 5. Vehicle wheel standard
Every vehicle that ships in a props GLB must pass `npm run validate:wheels`
(`blender/tools/validate_wheels.py`, then `tools/vehicles/wheel_sheets.py`). `npm run assets`
runs the same checks without renders as its last step and stops on a failure.

- **Naming**: wheel meshes are `<vehicle>_wheel-<front|rear>-<left|right>_<material>`, with at
  least a `tyre` and one `rim_*` material. `blender/lib/wheels.py` builds assemblies with this
  naming (`build_wheel(name, centre, radius, width, outboard, style)`, styles `alloy`, `dark`,
  `steel`).
- **Checks per wheel** (measured on the exported geometry, metres):

| Check | Limit |
|---|---|
| tyre and rim present | yes |
| rim (bead) radius / tyre radius | 0.55–0.75 (real cars about 0.58–0.70) |
| tyre width / diameter | 0.18–0.45 |
| axle across the car | tyre extent along the car = diameter ± 3 cm |
| ground contact | lowest tyre point −2 cm … +0.5 cm |
| fit | inside the body length; outer face at most 6 cm outside the body |
| pairs | left and right wheel of an axle: same radius and height ± 1 cm |

- **Previews**: front, rear, left, right, front 3/4, rear 3/4 and a wheel close-up per vehicle,
  Cycles CPU (EEVEE needs EGL, which the container lacks), joined into
  `documentation/quality/vehicles/<vehicle>-sheet.jpg`; figures in `wheels-report.json`.
- **Importing a new vehicle**: add it to `VEHICLES` in `blender/importers/ext_props.py` with a
  rim style. `replace_wheels()` measures the source tyres, removes them, rests the body on the
  ground and builds new assemblies in their place. Keep a source wheel only if it already has a
  tread, a sidewall and a rim inside the tyre, and passes the gate.
