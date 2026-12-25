"""
Scans of real hands, gloves and sleeves: reading them, looking at them straight from one side, and finding places on them.

    python blender/hands/scan.py see  <scan.gltf> <out.jpg> <view>                      a picture with a ruler round it (shares of the picture)
    python blender/hands/scan.py find <scan.gltf> <view> <name>=<x>,<y> ...             the middle of the scan behind each of these places

A view is dx,dy,dz,ux,uy,uz,cx,cy,cz,size: where the camera looks from, what is up, the middle and the height of the picture, in the
scan's own measures (z up, as Blender reads it).
"""
import json
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def load(path):
    """All meshes of a file as one object, in world space, three corners a face."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if path.endswith(".fbx"):
        bpy.ops.wm.fbx_import(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    parts = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.polygons and "Icosphere" not in o.name]
    for o in list(bpy.context.scene.objects):
        o.select_set(o in parts)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    mw = o.matrix_world.copy()
    o.parent = None
    o.data.transform(mw)
    o.matrix_world = Matrix.Identity(4)
    for x in [x for x in bpy.context.scene.objects if x is not o]:
        bpy.data.objects.remove(x)
    return o


def corners(o):
    v = np.empty(len(o.data.vertices) * 3, np.float32)
    o.data.vertices.foreach_get("co", v)
    return v.reshape(-1, 3).astype(np.float64)


def triangles(o):
    o.data.calc_loop_triangles()
    f = np.empty(len(o.data.loop_triangles) * 3, np.int32)
    o.data.loop_triangles.foreach_get("vertices", f)
    return f.reshape(-1, 3)


def tree(o):
    return BVHTree.FromPolygons(corners(o).tolist(), triangles(o).tolist(), all_triangles=True)


def axes(view):
    q = np.array([float(x) for x in view.split(",")])
    d = q[:3] / np.linalg.norm(q[:3])
    u = q[3:6] - d * (q[3:6] @ d)
    u /= np.linalg.norm(u)
    return d, u, np.cross(u, d), q[6:9], q[9]


def see(o, view, out, side=1400, samples=8):
    from PIL import Image, ImageDraw

    d, u, r, c, s = axes(view)
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.samples, sc.cycles.use_denoising = "CYCLES", samples, True
    sc.render.resolution_x = sc.render.resolution_y = side
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.4, 0.42, 0.45, 1)
    sc.world = w
    sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = Vector(d + u * 0.6 - r * 0.7).to_track_quat("Z", "Y").to_euler()
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    cam.data.type, cam.data.ortho_scale, cam.data.clip_end, cam.data.clip_start = "ORTHO", s, s * 40, s * 0.001
    at = c + d * s * 10
    cam.matrix_world = Matrix([[r[0], u[0], d[0], at[0]], [r[1], u[1], d[1], at[1]], [r[2], u[2], d[2], at[2]], [0, 0, 0, 1]])
    for x in (sun, cam):
        sc.collection.objects.link(x)
    sc.camera, sc.render.filepath = cam, out + ".png"
    bpy.ops.render.render(write_still=True)
    im = Image.open(out + ".png").convert("RGB")
    g = ImageDraw.Draw(im)
    for i in range(1, 20):
        p = i * side // 20
        for a, b in (((p, 0), (p, side)), ((0, p), (side, p))):
            g.line([a, b], fill=(255, 140, 0) if i % 2 == 0 else (120, 90, 60), width=1)
        g.text((p + 2, 2), f"{i / 20:.2f}", fill=(255, 255, 0))
        g.text((2, p + 2), f"{i / 20:.2f}", fill=(255, 255, 0))
    im.save(out, quality=88)


def find(bvh, view, places):
    """For every place of the picture the middle between where a straight look goes in and where it comes out again."""
    d, u, r, c, s = axes(view)
    got = {}
    for name, (x, y) in places.items():
        at = c + r * (x - 0.5) * s + u * (0.5 - y) * s + d * s * 10
        hit = bvh.ray_cast(Vector(at), Vector(-d))
        if hit[0] is None:
            got[name] = None
            continue
        out = bvh.ray_cast(hit[0] + Vector(-d) * s * 1e-4, Vector(-d))
        a, b = np.array(hit[0]), np.array(out[0] if out[0] is not None else hit[0])
        got[name] = {"in": a.round(5).tolist(), "out": b.round(5).tolist(), "mid": ((a + b) / 2).round(5).tolist(), "thick": round(float(np.linalg.norm(a - b)), 5)}
    return got


if __name__ == "__main__":
    o = load(sys.argv[2])
    if sys.argv[1] == "see":
        see(o, sys.argv[4], sys.argv[3])
    else:
        print(json.dumps(find(tree(o), sys.argv[3], {k: tuple(map(float, v.split(","))) for k, v in (a.split("=") for a in sys.argv[4:])}), indent=1))
