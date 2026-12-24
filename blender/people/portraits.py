"""
Portraits of the people for the menu and the match: head and shoulders, turned a little, looking at whoever looks, without a background.

    python blender/people/portraits.py <folder of finished looks> <moves.gz> <out folder> [look ...] [--height 320] [--samples 64]

Writes <look>.webp. The folder is the one blender/people/build.py wrote (plain GLB and pictures); they stand as in the game.
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import view  # noqa: E402

#: how far the body turns away from the camera (degrees), how much of the figure is in the picture and what is in its middle, lens
TURN, TALL, MIDDLE, LENS = 28, 0.56, 1.55, 90
LIGHTS = (  # where, power, size, colour: a lamp of the hall from the upper left, daylight behind, a little from below
    ((-1.5, -1.7, 2.7), 70, 0.7, (1, 0.9, 0.78)), ((1.5, 1.2, 2.3), 95, 0.6, (0.74, 0.86, 1)), ((-1.3, 1.6, 2.0), 40, 0.6, (0.8, 0.9, 1)), ((0.7, -2.4, 1.3), 14, 1.6, (0.92, 0.95, 1)),
)


def stage(height, samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising = "CPU", samples, True
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.film_transparent = True
    sc.render.resolution_y, sc.render.resolution_x = height, round(height * 0.8)
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.40, 0.45, 0.52, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.22
    for at, power, size, col in LIGHTS:
        l = bpy.data.lights.new("l", "AREA")
        l.energy, l.size, l.color = power, size, col
        o = bpy.data.objects.new("l", l)
        o.location = at
        o.rotation_euler = (Vector((0, 0, 1.5)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder"), ap.add_argument("moves"), ap.add_argument("out"), ap.add_argument("looks", nargs="*")
    ap.add_argument("--height", type=int, default=320), ap.add_argument("--samples", type=int, default=64)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    moves = view.Moves(a.moves)
    looks = a.looks or sorted(f[:-4] for f in os.listdir(a.folder) if f.endswith(".glb"))
    for look in looks:
        view.load(a.folder, look, "rest")
        skin = view.Skin(os.path.join(a.folder, look + ".glb"))
        kind = min(moves.head["kinds"], key=lambda k: abs(moves.head["kinds"][k]["thigh"] - skin.thigh))
        # the one in the middle turns the other way: three of them side by side do not look like stamps
        ang = math.radians(TURN) * (1 if int(look[-1]) != 1 else -1)
        # neck and head turn to the camera, wherever the recording has them look, and the eyes do the rest
        rot, pelvis = moves.pose(kind, "idle", 0.3)
        skin.bend(rot, pelvis)
        i = skin.names.index("Head")
        ahead = (skin.world["Head"] @ skin.ibm[i])[:3, :3] @ np.array([0, 0, 1.0])
        left = ang - math.atan2(ahead[0], ahead[2])
        got = skin.bend(rot, pelvis, {"neck_01": left * 0.35, "Head": left * 0.5, "eye_l": left * 0.15, "eye_r": left * 0.15})
        for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render]:
            view.placed(o, got)
            o.hide_render = True
        stage(a.height, a.samples)
        c = bpy.data.cameras.new("c")
        c.lens, c.sensor_fit, c.sensor_height = LENS, "VERTICAL", 36
        d = TALL / 2 / math.tan(math.atan(18 / LENS))
        o = bpy.data.objects.new("c", c)
        o.location = (math.sin(ang) * d, -math.cos(ang) * d, MIDDLE + 0.03)
        o.rotation_euler = (Vector((0, 0, MIDDLE)) - o.location).to_track_quat("-Z", "Y").to_euler()
        sc = bpy.context.scene
        sc.collection.objects.link(o)
        sc.camera = o
        p = os.path.join(a.out, look + ".png")
        sc.render.filepath = p
        sc.render.image_settings.file_format, sc.render.image_settings.color_mode = "PNG", "RGBA"
        bpy.ops.render.render(write_still=True)
        Image.open(p).save(os.path.join(a.out, look + ".webp"), quality=86, alpha_quality=90, method=6)
        os.remove(p)
        print("portrait", look, os.path.getsize(os.path.join(a.out, look + ".webp")), flush=True)


if __name__ == "__main__":
    main()
