"""
Small pictures of what is worth carrying off (Salvage), for bag, prompts and stash: the very models of the game, each lit the same.

    /home/user/.venv-blender/bin/python -I blender/generators/salvage_pictures.py
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "apps/game-client/public/assets/goods")
TURN = {"camera": 30, "microscope": 40, "tools": -25, "suitcase": -20, "laptop": -20, "fuel": 25, "gold": -15, "lantern": 20, "books": 25, "watch": -30}
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "apps/game-client/public/assets/props/salvage.glb"))
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.samples = 48
s.cycles.use_denoising = False
s.render.film_transparent = True
s.render.resolution_x = s.render.resolution_y = 288
s.view_settings.view_transform = "Standard"
w = bpy.data.worlds.new("w")
s.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.8, 0.86, 0.95, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 1.5
for rot, power in (((0.7, 0.2, 0.6), 4.5), ((1.0, -0.3, 3.6), 2.0)):
    l = bpy.data.objects.new("l", bpy.data.lights.new("l", "SUN"))
    l.data.energy, l.rotation_euler = power, rot
    s.collection.objects.link(l)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
cam.data.type = "ORTHO"
cam.data.clip_start = 0.01
s.collection.objects.link(cam)
s.camera = cam
roots = [o for o in bpy.data.objects if o.name.startswith("p_sv_")]
for r in roots:
    name = r.name[5:]
    if name in ("boat", "safe_open"):
        continue
    for o in bpy.data.objects:
        if o.type == "MESH":
            q = o
            while q.parent:
                q = q.parent
            o.hide_render = q is not r
    r.rotation_mode = "XYZ"
    r.rotation_euler.z = math.radians(TURN.get(name, 0))
    bpy.context.view_layer.update()
    d = Vector((0, -math.cos(0.62), math.sin(0.62)))
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    m = cam.matrix_world.to_3x3()
    P = [o.matrix_world @ v.co for o in [r, *r.children_recursive] if o.type == "MESH" for v in o.data.vertices]
    x, y = [p.dot(m.col[0]) for p in P], [p.dot(m.col[1]) for p in P]
    cam.data.ortho_scale = max(max(x) - min(x), max(y) - min(y)) * 1.06
    cam.location = m.col[0] * (max(x) + min(x)) / 2 + m.col[1] * (max(y) + min(y)) / 2 + d * 5
    s.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
print("pictures", len(roots) - 2)
