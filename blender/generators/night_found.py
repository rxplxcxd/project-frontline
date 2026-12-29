"""
Night Watch: what stands about on a map to be bought, opened, nailed on and switched on, out of models others have given away.

    /home/user/.venv-blender/bin/python -I blender/generators/night_found.py [out.glb]

  n_board0..2  one board, 1 m long along x, its middle at the origin, its flat side to the front
  n_perk       the machine a perk comes out of; n_kit: a crate with grenades and plates; n_bench: the bench; n_power: the generator
  n_chest, n_lid   the crate nobody knows what is in, its lid turning about its back edge (origin there)
  n_bell       the bell of a Bellwether, hanging from the origin
Everything else stands on the ground in its middle, its front to -y (the game's +z).
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/night.glb")
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
from found import *  # noqa: E402,F403
from found import FROM, TAG, SCENE, bpy, box, finish, fit, math, np, root, take, thin, turn, Matrix, Vector  # noqa: E402

TAG[0] = "nw"
FROM.update({
    "perk": "eb605bea59574e43a6abc4109798d36d", "power": "eeca52951b2848f79dcef7cc9854fa8f", "bench": "9634d6a81a494925a909512c8048f446",
    "chest": "45f93c78e5174036801bfb535c139ac7", "board": "7ff4d3d795ab4f199d275a322f557b78", "bell": "82a59a8d2fed401ea8a9681ce7cfc3b0", "kit": "819ffa35626044608f497dbb6e405afc",
})


def islands(o):
    """The pieces of a mesh that do not hang together, as objects of their own."""
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=max(box(o)[1] - box(o)[0]) * 1e-5)
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    return list(bpy.context.selected_objects)


# boards: the longest whole ones of three panels, each stretched to a metre, 13 cm wide
n = 0
for panel in ("floor_dmg1.003", "floor_dmg1.001", "floor_dmg2.001"):
    parts = islands(take("board", panel))
    parts.sort(key=lambda o: -max(box(o)[1] - box(o)[0]))
    print(panel, [np.round(box(p)[1] - box(p)[0], 2).tolist() for p in parts[:5]])
    p = parts[0]
    for q in parts[1:]:
        bpy.data.objects.remove(q)
    lo, hi = box(p)
    if hi[1] - lo[1] > hi[0] - lo[0]:
        turn(p, ("Z", 90))
        lo, hi = box(p)
    c, s = (lo + hi) / 2, hi - lo
    p.data.transform(Matrix.Rotation(math.radians(90), 4, "X") @ Matrix.Diagonal((1 / s[0], 0.15 / s[1], 0.032 / s[2], 1)) @ Matrix.Translation(-Vector(c)))
    root(f"n_board{n}", p)
    n += 1

root("n_perk", thin(outward(fit(take("perk"), 1.86, 2)), 5200))
root("n_power", thin(fit(outward(take("power")), 0.95, 2), 6500))
root("n_bench", thin(fit(outward(take("bench")), 2.3, 0), 9000))
root("n_kit", fit(turn(outward(take("kit")), ("Z", 90)), 0.95, 0))
c = fit(outward(take("chest")), 1.25, 0)
h = box(c)[1][2]
parts = islands(c)
lid = [p for p in parts if (box(p)[0][2] + box(p)[1][2]) / 2 > h * 0.6]
print("chest", h, len(parts), len(lid), sorted((round(float(box(p)[0][2]), 2), round(float(box(p)[1][2]), 2)) for p in parts))
root("n_chest", *[p for p in parts if p not in lid])
if lid:
    for p in lid:
        p.data.transform(Matrix.Translation((0, -0.33, -0.62)))
    root("n_lid", *lid)
b = fit(take("bell"), 0.16, 0)
root("n_bell", b.data.transform(Matrix.Translation((0, 0, -box(b)[1][2]))) or b)
finish(OUT, {"perk": 1024, "power": 1024, "bench": 1024, "chest": 1024, "board": 512, "bell": 256, "kit": 512}, "blender/generators/night_found.py")
