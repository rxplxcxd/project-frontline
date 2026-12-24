"""
Pictures of finished looks, to judge them before the game sees them:

    python blender/people/view.py <folder> <out.jpg> <look> [look ...] [--views front,back,left,face] [--height 900] [--pose rest|bind]

Reads the plain GLB with Blender's own importer, so the skin is checked by somebody else's code too.
"""
import argparse
import math
import os

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

VIEWS = {  # camera position round the figure in degrees, height it looks at, how much of the figure is in the picture, lens
    "front": (0, 0.92, 2.05, 70), "back": (180, 0.92, 2.05, 70), "left": (55, 0.92, 2.05, 70), "right": (-55, 0.92, 2.05, 70),
    "face": (18, 1.60, 0.42, 85), "faceback": (160, 1.60, 0.42, 85), "chest": (12, 1.30, 0.72, 80), "chestback": (190, 1.30, 0.72, 80), "hand": (30, 1.42, 0.5, 80), "feet": (125, 0.22, 0.55, 80),
}


def load(folder, look, pose):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(folder, look + ".glb"), bone_heuristic="BLENDER")
    arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    if pose == "bind":
        arm.data.pose_position = "REST"
    pic = {k: bpy.data.images.load(os.path.join(folder, f"{look}_{k}.png")) for k in ("colour", "normal", "orm")}
    for k in ("normal", "orm"):
        pic[k].colorspace_settings.name = "Non-Color"
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        if not o.data.materials or not o.data.uv_layers:
            o.hide_render = True
            continue
        kind = o.name.split(".")[0]
        m = bpy.data.materials.new("m_" + kind)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes["Principled BSDF"]
        t = {}
        for k, im in pic.items():
            t[k] = nt.nodes.new("ShaderNodeTexImage")
            t[k].image = im
        s = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(t["orm"].outputs[0], s.inputs[0])
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs[0].default_value = 0.5
        nt.links.new(t["colour"].outputs[0], mix.inputs[6])
        nt.links.new(s.outputs[0], mix.inputs[7])
        nt.links.new(mix.outputs[2], b.inputs["Base Color"])
        nt.links.new(s.outputs[1], b.inputs["Roughness"])
        nt.links.new(s.outputs[2], b.inputs["Metallic"])
        # the shipped maps are made for the frame the engine derives from the run of the picture; Blender's own is near enough
        n = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(t["normal"].outputs[0], n.inputs["Color"])
        nt.links.new(n.outputs[0], b.inputs["Normal"])
        if kind != "body":
            nt.links.new(t["colour"].outputs[1], b.inputs["Alpha"])
        o.data.materials.clear()
        o.data.materials.append(m)


def stage(height, samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device, sc.cycles.samples, sc.cycles.use_denoising = "CPU", samples, True
    sc.view_settings.view_transform = "AgX"
    sc.render.resolution_y = height
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.46, 0.52, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    for at, power, size, col in (((-2.2, -2.6, 3.2), 190, 1.6, (1, 0.95, 0.88)), ((2.6, 1.8, 2.6), 170, 1.2, (0.8, 0.9, 1)), ((0.3, -3.2, 1.2), 40, 2.0, (1, 1, 1))):
        l = bpy.data.lights.new("l", "AREA")
        l.energy, l.size, l.color = power, size, col
        o = bpy.data.objects.new("l", l)
        o.location = at
        o.rotation_euler = (Vector((0, 0, 1)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)


def shoot(view, path, wide):
    sc = bpy.context.scene
    ang, z, tall, lens = VIEWS[view]
    c = bpy.data.cameras.new("c")
    c.lens, c.sensor_fit, c.sensor_height = lens, "VERTICAL", 36
    d = tall / 2 / math.tan(math.atan(18 / lens))
    a = math.radians(ang)
    o = bpy.data.objects.new("c", c)
    o.location = (math.sin(a) * d, -math.cos(a) * d, z + 0.02 * d)
    o.rotation_euler = (Vector((0, 0, z)) - o.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
    sc.camera = o
    sc.render.resolution_x = round(sc.render.resolution_y * wide)
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder"), ap.add_argument("out"), ap.add_argument("looks", nargs="+")
    ap.add_argument("--views", default="front,back,face")
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--pose", default="rest")
    a = ap.parse_args()
    rows = []
    for look in a.looks:
        load(a.folder, look, a.pose)
        stage(a.height, a.samples)
        row = []
        for v in a.views.split(","):
            p = f"{a.out}.{look}.{v}.png"
            shoot(v, p, 1.0 if v.startswith(("face", "chest", "hand", "feet")) else 0.62 if a.pose == "bind" else 0.95)
            row.append(np.asarray(Image.open(p).convert("RGB")))
            os.remove(p)
        rows.append(np.concatenate(row, 1))
    w = max(r.shape[1] for r in rows)
    Image.fromarray(np.concatenate([np.pad(r, ((0, 0), (0, w - r.shape[1]), (0, 0))) for r in rows], 0)).save(a.out, quality=90)


if __name__ == "__main__":
    main()
