"""Headless preview render of a model file for the asset manager.

Usage: python -I blender/tools/preview.py -- <model.glb|.gltf|.fbx|.obj> <out.png> [size]
Imports the file into an empty scene, frames it from a 3/4 view with a neutral studio light and
renders with Cycles on the CPU. Prints a JSON line with the imported bounds (Blender units = m).
"""
import json
import math
import os
import sys

import bpy  # noqa: I001
import mathutils

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
src, out = argv[0], argv[1]
size = int(argv[2]) if len(argv) > 2 else 512

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = os.path.splitext(src)[1].lower()
if ext in (".glb", ".gltf"):
    bpy.ops.import_scene.gltf(filepath=src)
elif ext == ".fbx":
    bpy.ops.import_scene.fbx(filepath=src)
elif ext == ".obj":
    bpy.ops.wm.obj_import(filepath=src)
else:
    raise SystemExit(f"unsupported: {ext}")

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise SystemExit("no meshes")
bpy.context.view_layer.update()
lo = mathutils.Vector((math.inf,) * 3)
hi = mathutils.Vector((-math.inf,) * 3)
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ mathutils.Vector(c)
        lo = mathutils.Vector(map(min, lo, w))
        hi = mathutils.Vector(map(max, hi, w))
center = (lo + hi) / 2
dims = hi - lo
radius = max(dims.length / 2, 1e-4)

scene = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.data.lens = 50
direction = mathutils.Vector((1.0, -1.25, 0.7)).normalized()
dist = radius / math.sin(math.radians(39.6 / 2)) * 1.08
cam.location = center + direction * dist
cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.clip_start = dist / 1000
cam.data.clip_end = dist * 10
scene.camera = cam

for rot, energy in (((math.radians(50), 0, math.radians(35)), 4.0), ((math.radians(65), 0, math.radians(-140)), 1.5)):
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = energy
    sun.rotation_euler = rot
    scene.collection.objects.link(sun)
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.34, 0.37, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
scene.world = world

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 24
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = size
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
print("PREVIEW_JSON " + json.dumps({"bounds_m": [round(v, 3) for v in dims], "triangles": tris, "objects": len(meshes)}))
