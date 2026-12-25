# Hands, gloves and sleeves of the first-person view

What the player sees of themself: real scanned hands, forearms, gloves and sleeves, dressed like the person they play, closed round
every weapon and everything that can be held. Sources, authors and licences (CC BY 4.0, CC0): `apps/game-client/public/assets/hands/SOURCE.md`;
the downloads with their hashes: `content/asset-library.json`.

The scans themselves are not in this repository. Fetch them with `node tools/asset-manager/am.mjs fetch sketchfab:<id at the end of the page's address>`.

**Rule:** nothing its author has marked "NoAI" on Sketchfab, whatever the licence says (`documentation/ASSET_PIPELINE.md`). A scan of tactical
gloves was taken out for that reason before it was ever published; `sewn.py` makes our own.

## How it is made

`W` = work folder, `B` = folder for bakes, `O` = folder of the finished pictures, all outside the repository.

```
P=~/.venv-blender/bin/python
$P base.py <MakeHuman data> W/base.npz                          # hand and forearm of the base body, with joints
$P fit.py  W/base.npz arm <arm scan> W/fit_arm.npz              # drawn over the scan, guided by the marks in marks.json
$P rig.py  W/fit_arm.npz W/skin.npz                             # the common skeleton: joints, axes, weights
$P sheet.py W/skin.npz W/sheet.npz                              # one cutting sheet for everything that is a hand
$P fit.py  W/skin.npz <mark> <scan> W/fit_<x>.npz               # every further hand or glove
$P fine.py W/skin.npz W/sheet.npz W/fit_<x>.npz <mark> <scan> W/fine_<x>.npz      # four faces for one, laid on the scan again
$P rig.py  W/fine_<x>.npz W/<x>_fine.npz W/skin.npz             # the same bone lengths for all
$P bake.py <scan> W/fine_<x>.npz B/<x> 2048 [hand|arm|both] [mirror] [shape] [loose]
$P sewn.py W B                                                  # the field glove, on the shape of the leather one
$P sleeve.py <army|bomber|shirt> <scan> W/skin.npz W/sl_<x>.npz # a sleeve with its cuff; then bake.py … arm loose
$P look.py W B O [relief] [person …]                            # cleans the bakes, paints everybody (people.json)
$P grip.py <weapons folder> …                                   # closes the hands round weapons, magazines, shells and gear
$P out.py  W/skin.npz O <name>=<file> …                         # plain models
$P grips.py W/skin.npz O/grips.json <set>=<size>:<file> …       # what the game needs to know about the grips
node tools/pack-hands.mjs O                                     # ready for the game
```

| File | What it does |
|---|---|
| `base.py` | hand and forearm of the base body, cut at the middle of the upper arm |
| `scan.py` | reads a scan, takes doubled skins and floating bits out |
| `fit.py`, `fine.py`, `marks.json` | draw the common mesh over a scan: first stiffly by marked places, then softer until it lies on it |
| `rig.py`, `pose.py` | joints, axes and weights; how a hand is bent (23 angles) |
| `sheet.py` | the cutting sheet |
| `bake.py`, `tone.py`, `look.py`, `people.json` | relief, shade and colour of the scans, cleaned; skin tones, nails, dyes, camouflage, badges |
| `sewn.py` | our own field glove: ribbed cloth, knuckle guard, leather finger caps, doubled palm, strap; all reckoned in metres on the hand |
| `sleeve.py` | sleeves with folds and cuff |
| `grip.py`, `grips.py` | closes finger by finger until skin meets metal: 30 grips on weapons (grip, handguard, magazine, bolt, slide, handle, shell in the hand and at the port) and 18 on gear, for two sizes of hand, bare and gloved; the wrist stays within what a wrist can do |
| `out.py` | writes plain models |

## In the game

`apps/game-client/src/engine/hands/`: `bones.ts` (shoulder, elbow, wrist and fingers from one grip to the next), `arm.ts` (one arm on the
graphics card, the right one is the left one mirrored), `wear.ts` (who wears what; loads only what the player needs).
`tests/unit/hands.test.ts` checks for every person, weapon and movement that no finger reaches into metal, none hangs in the air and no
wrist bends further than a wrist does.

To look at them: `npx tsx tools/look/hands.ts <out.jpg> <weapon> <action>` (without a browser),
`node tools/look/hold.mjs <map> …` (in the finished game, frozen in any pose).
