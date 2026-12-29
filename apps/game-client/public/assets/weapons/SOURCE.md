# Weapons and what one carries

`w_*.glb`, `kit.glb` (sights, muzzles, grips), `optics.glb` (further sights, `SET=optics`) and `optics2.glb` (two in one, thermal, night vision, `SET=optics2`), `lamp.glb` (the light on the weapon, `SET=lamp`) are our own models, built by `blender/generators/guns.py` and `kit.py`.
Every maker, name and marking on them is made up.

`items.glb` (grenades, can, jar with tablets, auto-injector, bandage, compress) is our own, built by `blender/generators/items.py`.

`bags.glb` is built by `blender/generators/bags.py`. Plate, vest and the pouch of the fallen are our own; two things in it are other
people's work, changed:

| Model | By | Licence | What was changed |
|---|---|---|---|
| [Medical Box](https://polyhaven.com/a/medical_box) | Ulan Cabanilla, Poly Haven | CC0 1.0 | lid and latch that open, a tray and what lies in it, own markings, baked anew |
| [Tactical FIRST AID KIT](https://sketchfab.com/3d-models/tactical-first-aid-kit-011c33c121284bc88bb765a85511dae1) | Ruslan Koschey | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | white cross on green in place of the red one, a front that opens, a lining and what is in it, baked anew |

The weave of straps and pouches comes from [Rough Linen](https://polyhaven.com/a/rough_linen) by colormass and Rico Cilliers
(Poly Haven, CC0 1.0).

The pictures inside the GLB files are 512 pixels wide; the finer ones in `fine/` are fetched when a weapon is really carried.
