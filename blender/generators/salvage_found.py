"""
Salvage: what is worth carrying off the island, the safe and the boat, out of models others have given away (CC BY 4.0, listed in
content/ASSET_LICENSES.md and in the credits). Brings them to the game's size, origin and number of triangles; writing and emblems go.

    node tools/asset-manager/am.mjs fetch sketchfab:<id>      (every id in FROM, once)
    /home/user/.venv-blender/bin/python -I blender/generators/salvage_found.py [out.glb]

The names are those royaleView.ts asks for (p_sv_<id of the thing>, p_sv_safe, p_sv_safe_open, p_sv_boat).
Written in Blender's coordinates: x right, -y the game's forward (+z), z up. Everything stands on the ground in its middle.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apps/game-client/public/assets/props/salvage.glb")
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
from found import *  # noqa: E402,F403
from found import FROM, TAG, blank, bpy, box, dark, finish, fit, math, move, root, take, thin, turn, Matrix  # noqa: E402

TAG[0] = "sv"
FROM.update({
    "binoculars": "063c8a88876040959c7d99bdf1ece98d", "radio": "0b44c0e7c01c4ba883d748640c022d8e", "papers": "11390179bba7462484d344e2fe22c703",
    "gold": "194d2227c82549fcba14a37342ea3d08", "suitcase": "1c927d3999e643bcaba078f03b7b2ee7", "microscope": "20f74d0ddc3b458ea4bc3bd05fb1cf43",
    "tools": "31b3d48ddc8f4b40a4099647fa016305", "sextant": "39a7bf5a9da94c2c9ca2d9a34d71435f", "goblets": "517ba524257c4367a1034ae0883e9d7b",
    "books": "57df56d0e5804dc78898e17c4ae95dce", "fuel": "612cdbbed93242c0b158c01fe2b5ea34", "multimeter": "79ac684e66b34554ba869bd2fc3c2653",
    "safe": "8f5ed6f1b2f0400f8630349e7b484a99", "pearls": "badddc19523f4dc08344e8da5b143dae", "watch": "8ea0583721724e6f9a51764f47f7775f",
    "boat": "c40f322698204ac7a31c4aa0c9332019", "camera": "d3b3cf9bca394379bdb8e203f1c6930b", "lantern": "de28cba29f58414c914298f648da90bf",
    "ship": "f791868a8b5f4996a49a3c8cd99336f6", "laptop": "ea5d19672e7940a38c05342c677af68e",
})
long = lambda o: max(range(3), key=lambda i: (box(o)[1] - box(o)[0])[i])  # noqa: E731


def flat(o):
    """Lies on its broadest side, the longest edge across."""
    s = list(box(o)[1] - box(o)[0])
    low = s.index(min(s))
    if low == 0:
        o = turn(o, ("Y", 90))
    elif low == 1:
        o = turn(o, ("X", 90))
    return turn(o, ("Z", 90)) if (box(o)[1] - box(o)[0])[1] > (box(o)[1] - box(o)[0])[0] else o


def put(name, o, size, tris, spin=0):
    root("sv_" + name, thin(turn(fit(o, size, long(o)), ("Z", spin)), tris))


put("binoculars", take("binoculars"), 0.21, 1900, 20)
put("radio", flat(take("radio")), 0.25, 1800, 30)
put("papers", flat(take("papers")), 0.36, 900)
put("gold", take("gold"), 0.34, 400)
put("suitcase", flat(take("suitcase")), 0.56, 2600)
put("microscope", take("microscope"), 0.36, 4200)
put("tools", take("tools"), 0.5, 1000)
put("sextant", take("sextant"), 0.3, 4600)
put("books", take("books"), 0.42, 2400)
put("fuel", take("fuel"), 0.47, 1700)
put("multimeter", flat(take("multimeter")), 0.2, 1500)
put("camera", take("camera"), 0.24, 2200)
put("lantern", take("lantern"), 0.36, 3000)
put("pearls", flat(take("pearls")), 0.2, 2600)
put("watch", flat(take("watch", "Object_4")), 0.25, 1400)
put("laptop", take("laptop", "lod0", "static", "_key_"), 0.36, 2600)
# three of the five goblets, close together
cups = [fit(take("goblets", n), 0.15, 2) for n in ("Object_4", "Object_8", "Object_6")]
root("sv_goblets", *(thin(move(c, x, y, 0), 1300) for c, x, y in zip(cups, (-0.055, 0.05, 0.0), (0.0, 0.02, -0.075))))

# ---------------------------------------------------------------- the safe: 0.62 m high, its door to the front; open, the door stands out
door = ("Door_", "Handle", "Lock_")
whole = take("safe")
lo, hi = box(whole)
print("safe", lo, hi, "door", *box(take("safe", *door)))
K = 0.62 / (hi[2] - lo[2])
mid = Matrix.Scale(K, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))
whole.data.transform(mid)
root("sv_safe", whole)
rest, leaf = take("safe", but=door), take("safe", *door)
rest.data.transform(mid)
leaf.data.transform(mid)
a, b = box(leaf)
front = -1 if a[1] + b[1] < 0 else 1
hinge = (float(b[0]), float(a[1] if front < 0 else b[1]), 0)
leaf.data.transform(Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(105 * -front * -1), 4, "Z") @ Matrix.Translation([-v for v in hinge]))
root("sv_safe_open", rest, leaf)

# ---------------------------------------------------------------- the boat: 5.4 m, its bow to the front, its keel 0.25 m under water, the screw at the bottom of all
boat = take("boat", but=("flag",))
# its fourteen materials share three pictures: three are enough
one = {k: next(m for m in boat.data.materials if m.name == "sv_boat_" + v) for v, ks in {"brown": ("brown", "material", "black"), "metal2": ("metal2", "tackle", "rope", "battery"), "plastic": ("plastic", "wood", "glow", "leather", "wires", "metal", "paddle")}.items() for k in ks}
names = [m.name[8:] for m in boat.data.materials]
three = list(dict.fromkeys(one.values()))
for p in boat.data.polygons:
    p.material_index = three.index(one[names[p.material_index]])
for i in range(len(names) - 1, -1, -1):
    if i < 3:
        boat.data.materials[i] = three[i]
    else:
        boat.data.materials.pop(index=i)
root("sv_boat", move(turn(fit(boat, 5.4, 0), ("Z", -90)), 0, 0, -1.15))

# ---------------------------------------------------------------- the cutter: 11 m, bow to the front, it draws 0.9 m
ship = take("ship")
print("ship", *box(ship), [m.name for m in ship.data.materials])
root("sv_ship", move(turn(thin(fit(ship, 11, long(ship)), 15000), ("Z", 0)), 0, 0, -0.9))

dark("laptop")
blank("laptop", "mat_wellcreat", (0.2, 0.395, 0.3, 0.435), (0.7, 0.5, 0.8, 0.6), (0.65, 0.105, 0.86, 0.165))
blank("papers", "Folder", (0.2, 0.38, 0.33, 0.48), (0.51, 0.2, 0.62, 0.31))
blank("camera", "initial", (0.49, 0.44, 0.545, 0.57))
finish(OUT, {"boat": 512, "ship": 1024, "safe": 512, "laptop": 512, "suitcase": 512}, "blender/generators/salvage_found.py")
