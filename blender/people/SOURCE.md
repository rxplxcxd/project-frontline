# Where the game's people come from

**Microsoft Rocketbox Avatar Library**, <https://github.com/microsoft/Microsoft-Rocketbox>, commit
`0943055db6ec570bcef9f2c8b41c9e5467c808f9`, looked at and downloaded on 2026-12-24.

- **Licence: MIT**, Copyright (c) 2020 Microsoft (`LICENSE.md` of the library, "Updated license to MIT", 12/2020). It allows
  commercial use, changes and passing on, on one condition: the copyright notice and the licence text travel with every copy.
  The text lies beside the finished figures (`apps/game-client/public/assets/people/LICENSE.txt`), the game names the library
  under Settings, Credits.
- The original models and pictures are **not** in this repository (several gigabytes). To run the generator, fetch them
  yourself and point `ROCKETBOX` at the folder:

```
git clone --depth 1 --filter=blob:none --no-checkout https://github.com/microsoft/Microsoft-Rocketbox
git checkout HEAD -- "Assets/Avatars/Professions/Police_Male_06/Export/Police_Male_06.fbx" "Assets/Avatars/Professions/Police_Male_06/Textures"   # and so on, see cast.py
ROCKETBOX=<folder> python blender/people/build.py --out <dir> --size 2048
```

## What is taken

The bodies, heads, clothes and pictures of 29 of the 115 people; `cast.py` says who becomes whom. Of the 417 recorded
movements (motion capture, same licence) those for standing, walking, running and kneeling; `clips.py` names them. Not used:
its weapons and other things, its skeleton.

Falling, dying and the grip of a pistol come from the **Universal Animation Library** (Standard) by Quaternius, CC0 1.0
(`blender/vendor/quaternius-ual/`).

## What is changed

1. **Every real mark is taken off**: flags, ranks, unit badges, names, the lettering of police, fire brigades, the American
   army and of brands. The cloth beneath is healed from its surroundings (`cloth.py`).
2. **Our own marks are sewn on**: emblems, names and stripes of the nine invented factions, drawn by `patches.py` from the
   same shapes the interface uses (`apps/game-client/src/ui/emblems.ts`).
3. **Dyed in the factions' colours**; the printed camouflage gets three new tones, folds and wear stay.
4. **Heads, helmets and bodies are recombined** so that no face appears twice.
5. What nobody can see (cloth under vests, inner sides of pouches) is left out, all pictures are laid out anew on one page per
   person (`atlas.py`), roughness and metal are worked out from the library's shine maps.
6. The figures hang on the game's own skeleton (`rig.py`, `skeleton.json`) and stand with their eyes at 1.63 m, where a head
   shot has to hit.
7. The movements are carried over to that skeleton joint by joint, cut into loops of one step with each foot, calmed in the
   upper body (which aims in the game), and kneeling and running are bent so that the head stays where the game hits it.

## Files

| File | What it does |
|---|---|
| `source.py` | reads a person of the library: mesh, joints, weights, pages |
| `atlas.py` | pieces of the cutting sheet, what is hidden, the new page, carrying colour and relief over |
| `cloth.py` | healing, dyeing, camouflage, plain cloth |
| `patches.py` | badges, names, stripes, identity card, prints, and sewing them on |
| `cast.py` | the 27 people: who, what is taken off, which colours, which badges |
| `rig.py` | hangs a figure onto the game's skeleton |
| `build.py` | main program |
| `clips.py` | carries the recorded movements over and writes `moves.gz` (read by `engine/moves.ts`) |
| `view.py` | pictures of finished people, standing or in movement, to judge them |

`node tools/pack-people.mjs <dir>` then makes them ready for the game.
