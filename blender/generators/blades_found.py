"""
Three blades out of models that were given away (CC BY 4.0, listed in content/ASSET_LICENSES.md and in the credits).

    node tools/asset-manager/am.mjs fetch sketchfab:94e78f6796b144d2ba63ec23abb284a6      (once; and 554aac0e…, 6c92ee0c…)
    /home/user/.venv-blender/bin/python -I blender/generators/blades_found.py [out.glb]

Its origin is the middle of the handle, where the hand closes. With UPRIGHT=1 it is written standing in the fist, its handle along y and the
edge ahead: so the grips are worked out (blender/hands/grip.py, ITEMS["blade_…"]); the game has it lying, point ahead.
Written in Blender's coordinates: x right, -y the game's forward (+z), z up.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apps/game-client/public/assets/weapons/blades.glb")
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
from found import *  # noqa: E402,F403
from found import FROM, SCENE, TAG, Matrix, bpy, box, finish, np, take  # noqa: E402

TAG[0] = "bl"
FROM.update({"field": "94e78f6796b144d2ba63ec23abb284a6", "claw": "554aac0e619e45f0a95b7c15cac7219c", "cane": "6c92ee0cb2214bebabc294bf1af4e00a"})


def axes(o):
    """Turned so that its longest way is z, its thinnest x."""
    v = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    c = v.mean(0)
    _, _, R = np.linalg.svd(v - c, full_matrices=False)
    z, y, x = R
    if np.dot(np.cross(x, y), z) < 0:
        x = -x
    M = Matrix(((*x, 0), (*y, 0), (*z, 0), (0, 0, 0, 1))) @ Matrix.Translation(-c)
    o.data.transform(M)
    return o


def blade(name, o, long, up, ahead, fist):
    """`long` m from end to end; `up`, `ahead`: -1 turns it end for end, or its edge to the other side; `fist`: how far from the lower end the hand closes (m)."""
    axes(o)
    if up < 0:
        o.data.transform(Matrix.Rotation(np.pi, 4, "X"))
    if ahead * up < 0:
        o.data.transform(Matrix.Rotation(np.pi, 4, "Z"))
    lo, hi = box(o)
    o.data.transform(Matrix.Scale(long / float(hi[2] - lo[2]), 4))
    lo, hi = box(o)
    v = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    near = v[abs(v[:, 2] - lo[2] - fist) < 0.03]
    o.data.transform(Matrix.Translation((-(near[:, 0].min() + near[:, 0].max()) / 2, -(near[:, 1].min() + near[:, 1].max()) / 2, -float(lo[2]) - fist)))
    r = bpy.data.objects.new(f"p_blade_{name}", None)
    SCENE.collection.objects.link(r)
    o.name = o.data.name = f"blade_{name}__body"
    o.parent = r
    for m in o.data.materials:
        m.name = f"bl_{name}_wpn_body"  # (so named it takes a camo: engine/paint.ts)
    near = near - near.mean(0)
    print(name, [np.round(k, 3).tolist() for k in box(o)], "handle", np.round(near.max(0) - near.min(0), 4).tolist(), [m.name for m in o.data.materials])


blade("field", take("field"), 0.30, -1, -1, 0.062)
blade("claw", take("claw", "karambit_low_karambit"), 0.20, 1, 1, 0.075)
blade("cane", take("cane", "PH_Mat05"), 0.56, -1, 1, 0.062)
# in the game it is a weapon like the others: it points ahead (-y here), its edge down, and is held at grip_R
if os.environ.get("UPRIGHT") is None:
    for name in ("field", "claw", "cane"):
        o, r = bpy.data.objects[f"blade_{name}__body"], bpy.data.objects[f"p_blade_{name}"]
        o.data.transform(Matrix.Rotation(np.pi / 2, 4, "X"))
        r.name = f"w_{name}"
        o.name = o.data.name = f"{name}_body"
        long = float(-box(o)[0][1])
        for n, y in (("grip_R", 0), ("grip_L", -0.02), ("muzzle", -long)):
            e = bpy.data.objects.new(n if name == "field" else f"{n}.{name}", None)
            e.location = (0, y, 0)
            SCENE.collection.objects.link(e)
            e.parent = r
finish(OUT, {"field": 1024, "claw": 1024, "cane": 1024}, "blender/generators/blades_found.py")
