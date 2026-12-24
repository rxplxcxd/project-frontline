"""
The player's arms as seen in first person: sleeves, gloves and a watch, one node for each side with the hand's middle at
its origin and the forearm towards +Y. Weapons are in guns.py, what goes on to them in kit.py.

Run: /home/user/.venv-blender/bin/python blender/generators/arms.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import fl  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "apps", "game-client", "public", "assets", "weapons")


def arms():
    fl.reset()
    glove = fl.mat("glove", "#2b2a28", rough=0.85)
    sleeve = fl.mat("sleeve", "#33404a", rough=0.9)
    skin = fl.mat("skin", "#c99a7a", rough=0.6)
    watch = fl.mat("detail", "#111111", rough=0.4, metal=0.6)
    for side, sx in (("R", -1), ("L", 1)):
        root = fl.empty("arm_" + side)
        # hand pivot at origin, forearm extends towards +Y (back towards the elbow)
        fl.box("palm", (0.075, 0.09, 0.034), (0, 0.0, 0.0), glove, bevel=0.014, segments=3, parent=root)
        fl.box("fingers", (0.072, 0.03, 0.05), (sx * 0.004, -0.048, -0.02), glove, bevel=0.012, segments=2, parent=root)
        fl.cyl("thumb", 0.011, 0.055, (sx * -0.038, -0.03, 0.012), glove, parent=root, rot=(math.pi / 2 - 0.4, 0, sx * 0.6))
        fl.box("knuckle_pad", (0.07, 0.03, 0.01), (0, -0.03, 0.019), fl.mat("rubber", "#151515", rough=0.9), bevel=0.004, parent=root)
        fl.loft("forearm", [(0.03, 0.034, 0.03), (0.09, 0.042, 0.036), (0.2, 0.047, 0.042), (0.32, 0.05, 0.045)], skin, verts=14, parent=root, loc=(0, 0, 0)).rotation_euler = (-math.pi / 2, 0, 0)
        fl.loft("sleeve", [(0.1, 0.05, 0.046), (0.18, 0.054, 0.05), (0.42, 0.058, 0.054)], sleeve, verts=14, parent=root).rotation_euler = (-math.pi / 2, 0, 0)
        fl.loft("cuff", [(0.04, 0.04, 0.036), (0.07, 0.042, 0.037)], glove, verts=14, parent=root).rotation_euler = (-math.pi / 2, 0, 0)
        if side == "L":
            fl.box("watch", (0.03, 0.03, 0.012), (0, 0.085, 0.04), watch, bevel=0.003, parent=root)
    fl.finalize()
    path = os.path.join(OUT, "arms.glb")
    fl.export_glb(path)
    print(f"arms.glb: {fl.tri_count()} triangles, {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    arms()
