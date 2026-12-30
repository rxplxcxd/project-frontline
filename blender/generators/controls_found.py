"""
What hands turn, throw and press on the maps, out of models others have given away (CC BY 4.0, listed in content/ASSET_LICENSES.md and in
the credits): a valve's hand wheel, a knife switch of about 1900 taken apart into plate and arm, a mushroom button and the box it sits on, a box
with two buttons.

    node tools/asset-manager/am.mjs fetch sketchfab:<id>      (every id in FROM, once)
    /home/user/.venv-blender/bin/python -I blender/generators/controls_found.py [out.glb]

Names and origins are those engine/world/controls.ts asks for. Whoever works it stands at -y (the game's +z).
  p_hand_wheel    turns about y, its origin in the middle of the rim; the spindle goes away from whoever turns it
  p_knife_plate, p_knife_arm   origin of both where the blades turn; the arm as it stands when it is closed: upright
  p_push_box, p_push_knob      origin of both in the middle of the lid; the knob goes in along y
  p_pair_box, p_pair_knob      the same with a red and a green button, the green one the knob
and what holds them where there is nothing to hold them (plain, made here), each with the origin of what it holds:
  p_desk_case     the case a desk's handle and its button sit in, 0.2 m of it below the handle
  p_push_mast     0.5 m of post under the box with the button
  p_wheel_stem    the gear box behind a wheel, back to 0.16 m
and what watches a house (engine/world/eyes.ts):
  p_cctv          a camera, 0.42 m; its origin in the middle of the lens, which looks along the game's +z
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apps/game-client/public/assets/props/controls.glb")
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
from found import *  # noqa: E402,F403
from found import FROM, SCENE, TAG, Matrix, bpy, box, finish, join, move, root, source, take, thin, turn  # noqa: E402

TAG[0] = "ct"
FROM.update({"wheel": "629d9deb3e4e4ac6af28c8136933a919", "knife": "033dd717e4b04e46b6da85195085b8f3", "push": "a7e7c1772d764c3b913cccac66932236",
             "pair": "95c7f0b6bb33451f88111a16125be74d", "cctv": "e0657ce75f374f1e911e00f710046572"})


def scale(o, k):
    o.data.transform(Matrix.Scale(k, 4))
    return o


# ---- the wheel: 40 cm over the rim
w = take("wheel", "object 2")
lo, hi = box(w)
move(w, -(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, 0)
scale(w, 0.4 / (hi[0] - lo[0]))
root("hand_wheel", thin(turn(w, ("X", -90)), 1500))
print("wheel", box(w))

# ---- the knife switch: the closed one of the four, what turns taken off what stays
K = 1.2
o = take("knife", "Object_6")
bpy.ops.object.select_all(action="DESELECT")
o.select_set(True)
bpy.context.view_layer.objects.active = o
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-5)
bpy.ops.mesh.separate(type="LOOSE")
bpy.ops.object.mode_set(mode="OBJECT")
parts = list(bpy.context.selected_objects)
arm, plate = [], []
for p in parts:
    lo, hi = box(p)
    wide, tall = hi[0] - lo[0], hi[2] - lo[2]
    # handle, both blades, the bar across them and what holds the handle to it: all that reaches above the upper jaws or spans the blades
    goes = hi[2] > 0.115 or (0.09 < wide < 0.15 and lo[1] < -0.022 and lo[2] > 0.08)
    if tall > 0.2 and wide > 0.12:
        goes = False
    (arm if goes else plate).append(p)
print("arm", len(arm), [tuple(round(float(v), 3) for v in (*box(p)[0], *box(p)[1])) for p in arm])
at = (0.2925, 0.049, 0.056)
for name, obs, most in (("p_knife_arm", arm, 1800), ("p_knife_plate", plate, 3200)):
    j = join(obs)
    root(name[2:], thin(scale(move(j, *at), K), most))
    print(name, box(j))

# ---- the mushroom button: the lid looks at whoever presses
for name in ("p_push_box", "p_push_knob"):
    got = []
    for k, me in source("push").items():
        if (k == "1") == (name == "p_push_knob"):
            got.append(bpy.data.objects.new(k, me.copy()))
            SCENE.collection.objects.link(got[-1])
    j = join(got)
    root(name[2:], turn(j, ("X", 90)))
    print(name, box(j))

# ---- two buttons: without the words on them
box_, knob = [], []
for k, me in source("pair").items():
    mats = [m.name for m in me.materials]
    if any("Label" in m or "Hazard" in m for m in mats):
        continue
    ob = bpy.data.objects.new(k, me.copy())
    SCENE.collection.objects.link(ob)
    (knob if any("Open_Green" in m for m in mats) else box_).append(ob)
for name, obs in (("p_pair_box", box_), ("p_pair_knob", knob)):
    j = join(obs)
    move(j, 0, 0.108, 0.0465)
    root(name[2:], thin(j, 2400))
    print(name, box(j))

# ---- what holds them
import fl  # noqa: E402

steel, dark, yellow = fl.mat("steel", "#8a8f94", 0.45, 0.8), fl.mat("dark", "#23272b", 0.6, 0.3), fl.mat("yellow", "#d9a21b", 0.5, 0.1)
for name, list_ in (
    ("p_desk_case", [((0.17, 0.12, 0.5), (0, 0.065, 0.05), steel, 0.012), ((0.13, 0.012, 0.4), (0, 0.002, 0.06), dark, 0.003), ((0.21, 0.16, 0.025), (0, 0.065, -0.195), dark, 0.004)]),
    ("p_push_mast", [((0.05, 0.05, 0.42), (0, 0.07, -0.29), steel, 0.006), ((0.14, 0.14, 0.02), (0, 0.07, -0.49), dark, 0.003)]),
    ("p_wheel_stem", [((0.12, 0.09, 0.14), (0, 0.115, 0), yellow, 0.012), ((0.05, 0.05, 0.05), (0, 0.055, 0), dark, 0.008)]),
):
    root(name[2:], join([fl.box(f"{name}{i}", size, at, m, bevel=b) for i, (size, at, m, b) in enumerate(list_)]))

# ---- the camera
c = take("cctv")
lo, hi = box(c)
k = 2 / (hi[1] - lo[1])
root("cctv", scale(move(c, -(lo[0] + hi[0]) / 2, 0.86 / k, -0.4 / k), 0.21 * k))
print("cctv", box(c))

finish(OUT, {"cctv": 512, "wheel": 512, "knife": 512, "push": 256, "pair": 128}, "blender/generators/controls_found.py")
