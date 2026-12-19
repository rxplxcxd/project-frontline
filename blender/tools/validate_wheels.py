"""Wheel validation for every vehicle in a props GLB (run before integrating any vehicle).

Usage: python -I blender/tools/validate_wheels.py -- [props.glb] [out_dir] [--no-render]
Defaults: apps/game-client/public/assets/props/props_ext.glb, documentation/quality/vehicles/

A vehicle is any p_<type> root with meshes named like "<type>_wheel-<pos>_<material>". For each
wheel it checks, from the exported geometry:
  * a tyre (material "tyre") and a rim (any "rim_*") exist
  * the rim sits inside the tyre: bead/outer radius 0.55-0.75 (real cars about 0.58-0.70)
  * tyre width / diameter 0.18-0.45, the axle is horizontal and across the car (lateral axis)
  * the tyre touches the ground: lowest point between -2 cm and +0.5 cm
  * the wheel is inside the car's length and its outer face is not far outside the body
  * four or more wheels, left and right pairs at the same height and radius
Unless --no-render: seven Cycles views per vehicle (front, rear, left, right, front 3/4, rear 3/4,
wheel close-up) as PNG plus wheels-report.json into out_dir (tools/vehicles/wheel_sheets.py
then joins them into one sheet per vehicle). Exit code 1 on any failed check.
"""
import json
import math
import os
import sys

import bpy  # noqa: I001
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
flags = {a for a in argv if a.startswith("--")}
pos = [a for a in argv if not a.startswith("--")]
SRC = pos[0] if len(pos) > 0 else os.path.join(ROOT, "apps/game-client/public/assets/props/props_ext.glb")
OUT = pos[1] if len(pos) > 1 else os.path.join(ROOT, "documentation/quality/vehicles")
RENDER = "--no-render" not in flags


def bounds(objs):
    pts = [o.matrix_world @ mathutils.Vector(c) for o in objs for c in o.bound_box]
    lo = mathutils.Vector([min(p[i] for p in pts) for i in range(3)])
    hi = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def mat_of(o):
    return o.material_slots[0].material.name.split(".")[0] if o.material_slots and o.material_slots[0].material else ""


def check_vehicle(root):
    meshes = [o for o in root.children_recursive if o.type == "MESH"]
    wheels = {}
    for o in meshes:
        n = o.name.split(".")[0]
        if "_wheel-" not in n:
            continue
        key = n.split("_wheel-")[1].split("_")[0]
        wheels.setdefault(key, []).append(o)
    body = [o for o in meshes if "_wheel-" not in o.name]
    blo, bhi = bounds(body)
    problems, rows = [], []
    if len(wheels) < 4:
        problems.append(f"only {len(wheels)} wheels")
    for key, parts in sorted(wheels.items()):
        tyre = [o for o in parts if mat_of(o) == "tyre"]
        rim = [o for o in parts if mat_of(o).startswith("rim_")]
        if not tyre or not rim:
            problems.append(f"{key}: tyre {len(tyre)} rim {len(rim)}")
            continue
        tlo, thi = bounds(tyre)
        rlo, rhi = bounds(rim)
        R = (thi.z - tlo.z) / 2
        along = thi.x - tlo.x  # tyre extent along the car = diameter if the axle is lateral
        width = thi.y - tlo.y
        rr = (rhi.z - rlo.z) / 2
        row = {
            "wheel": key,
            "radius": round(R, 3),
            "width": round(width, 3),
            "rim_ratio": round(rr / R, 3),
            "width_ratio": round(width / (2 * R), 3),
            "ground": round(tlo.z, 3),
            "centre": [round((tlo.x + thi.x) / 2, 3), round((tlo.y + thi.y) / 2, 3), round((tlo.z + thi.z) / 2, 3)],
        }
        rows.append(row)
        if not 0.55 <= row["rim_ratio"] <= 0.75:
            problems.append(f"{key}: rim/tyre radius {row['rim_ratio']}")
        if not 0.18 <= row["width_ratio"] <= 0.45:
            problems.append(f"{key}: width/diameter {row['width_ratio']}")
        if abs(along - 2 * R) > 0.03:
            problems.append(f"{key}: axle not lateral (length {along:.3f} vs diameter {2 * R:.3f})")
        if not -0.02 <= tlo.z <= 0.005:
            problems.append(f"{key}: tyre bottom at {tlo.z:.3f} m")
        if tlo.x < blo.x - 0.05 or thi.x > bhi.x + 0.05:
            problems.append(f"{key}: outside the body length")
        if thi.y > bhi.y + 0.06 or tlo.y < blo.y - 0.06:
            problems.append(f"{key}: sticks out of the body by more than 6 cm")
    # pairs: same radius and centre height left and right
    for a in rows:
        for b in rows:
            if a is b or abs(a["centre"][0] - b["centre"][0]) > 0.05 or a["centre"][1] * b["centre"][1] >= 0:
                continue
            if abs(a["radius"] - b["radius"]) > 0.01 or abs(a["centre"][2] - b["centre"][2]) > 0.01:
                problems.append(f"{a['wheel']}/{b['wheel']}: left and right differ")
    return {"wheels": rows, "problems": sorted(set(problems)), "body_min": [round(v, 3) for v in blo], "body_max": [round(v, 3) for v in bhi]}


def render_views(root, name, rows):
    sc = bpy.context.scene
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o not in root.children_recursive and o.name != "ground"
    lo, hi = bounds([o for o in root.children_recursive if o.type == "MESH"])
    ctr = (lo + hi) / 2
    d = (hi - lo).length * 0.95
    V = {
        "front": ctr + mathutils.Vector((d * 1.05, 0, d * 0.12)),
        "rear": ctr + mathutils.Vector((-d * 1.05, 0, d * 0.12)),
        "left": ctr + mathutils.Vector((0, d * 1.05, d * 0.1)),
        "right": ctr + mathutils.Vector((0, -d * 1.05, d * 0.1)),
        "front34": ctr + mathutils.Vector((d * 0.75, d * 0.75, d * 0.35)),
        "rear34": ctr + mathutils.Vector((-d * 0.75, -d * 0.75, d * 0.35)),
    }
    cam = sc.camera
    files = []
    for v, p in V.items():
        cam.location = p
        cam.rotation_euler = (ctr - p).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(OUT, f"{name}-{v}.png")
        bpy.ops.render.render(write_still=True)
        files.append(sc.render.filepath)
    # close-up of the front wheel on the +Y side
    fw = max((r for r in rows if r["centre"][1] > 0), key=lambda r: r["centre"][0], default=None)
    if fw:
        c = mathutils.Vector(fw["centre"])
        p = c + mathutils.Vector((0.7, 1.5, 0.2))
        cam.location = p
        cam.rotation_euler = (c - p).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(OUT, f"{name}-wheel.png")
        bpy.ops.render.render(write_still=True)
        files.append(sc.render.filepath)
    return files


def setup_scene():
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 20
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = 480, 300
    sc.world = bpy.data.worlds.new("w")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.62, 0.7, 1)
    sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    bpy.ops.object.light_add(type="SUN", rotation=(math.radians(50), math.radians(10), math.radians(-35)))
    bpy.context.active_object.data.energy = 3.5
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    g = bpy.context.active_object
    g.name = "ground"
    gm = bpy.data.materials.new("ground_mat")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.3, 0.29, 0.27, 1)
    g.data.materials.append(gm)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 40
    sc.collection.objects.link(cam)
    sc.camera = cam


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SRC)
    roots = [o for o in bpy.data.objects if o.name.startswith("p_") and o.type == "EMPTY"]
    vehicles = [r for r in roots if any("_wheel-" in c.name for c in r.children_recursive)]
    for r in roots:
        r.location = (0, 0, 0)
    bpy.context.view_layer.update()
    if RENDER:
        os.makedirs(OUT, exist_ok=True)
        setup_scene()
    report = {"source": os.path.relpath(SRC, ROOT), "vehicles": {}}
    ok = bool(vehicles)
    for r in vehicles:
        name = r.name[2:].split(".")[0]
        res = check_vehicle(r)
        if RENDER:
            res["views"] = [os.path.relpath(f, ROOT) for f in render_views(r, name, res["wheels"])]
        report["vehicles"][name] = res
        ok = ok and not res["problems"]
        print(f"{name}: {len(res['wheels'])} wheels, " + ("OK" if not res["problems"] else "; ".join(res["problems"])))
    report["ok"] = ok
    if RENDER:  # the quick gate in scripts/build-assets.sh only prints
        with open(os.path.join(OUT, "wheels-report.json"), "w") as fh:
            json.dump(report, fh, indent=1)
    sys.exit(0 if ok else 1)


main()
