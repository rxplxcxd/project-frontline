"""
Turns selected CC0 models from 3dassets.dev (see blender/vendor/3dassets/SOURCE.md) into map props.

Output: apps/game-client/public/assets/props/props_ext.glb, same layout as props.glb (one root
empty per asset named p_<type>, origin at the base centre, long axis along Blender +X, metres).
The client loads it next to props.glb, so maps place these with m.prop('<type>', ...).

  * imports each source GLB (metres, glTF +Y up, +Z front) and turns its front to Blender +X
  * drops the source animations (wheel roll, lid open/close): map props are static
  * replaces the vehicles' plain source wheels with full wheel assemblies (blender/lib/wheels.py:
    tyre with sidewall and tread, rim, hub, nuts, brake disc and calliper) and lifts the body so
    the tyres stand on the ground
  * recolours the vehicle body paint per variant so a car park is not a row of identical blue cars
  * merges duplicate materials by name so the client gets one material per surface type
  * welds the unshared vertices of the source (flat colours, no textures: UVs dropped) and keeps
    hard edges above 30 degrees, which cuts the exported size to about a third
  * writes _report_ext.json with triangle counts and bounds per prop

Run: python -I blender/importers/ext_props.py   (bpy module; see blender/README.md)
"""
import json
import math
import os
import sys

import bpy  # noqa: I001
import bmesh
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
import fl  # noqa: E402
import wheels  # noqa: E402

VENDOR = os.path.join(HERE, "..", "vendor", "3dassets")
OUT = os.path.join(HERE, "..", "..", "apps", "game-client", "public", "assets", "props")

SEDAN = "transport-collection-hd-executive-sedan-cfa7dfcf.glb"
VAN = "transport-collection-hd-panel-van-76d0553e.glb"
SUV = "transport-collection-hd-touring-suv-f8566c14.glb"
FPS = "fps-weapon-set-and-firing-range-"
WILD = "wipe-day-survival-island-"

# (prop type, source file, body paint as sRGB hex or None to keep)
PROPS = [
    ("car_sedan", SEDAN, "#6e1f22"),  # oxblood
    ("car_suv", SUV, "#3b4438"),  # dark olive grey
    ("van", VAN, "#d9d6cc"),  # fleet white
    ("ammo_can", FPS + "ammo-can-88f7c12d.glb", None),
    ("gun_case", FPS + "gun-case-58a57a5a.glb", None),
    ("ammo_box", FPS + "intermediate-ammo-box-14840d01.glb", None),
    ("helmet", FPS + "ballistic-helmet-ecff617d.glb", None),
    ("plate_carrier", FPS + "plate-carrier-beeb0c3c.glb", None),
    ("backpack", FPS + "backpack-cfdca16b.glb", None),
    # Meridian Island vegetation and rocks (the client draws them as tinted thin instances)
    ("tree_pine", WILD + "pine-tree-dfc88d2b.glb", None),
    ("tree_broad", WILD + "birch-tree-e0a47b23.glb", None),
    ("tree_dead", WILD + "dead-tree-c66812b4.glb", None),
    ("rock", WILD + "boulder-15612e36.glb", None),
    ("rock_small", WILD + "boulder-small-b17bb08b.glb", None),
    ("rock_shore", WILD + "shoreline-rock-15780204.glb", None),
    ("bush", WILD + "berry-bush-0694adfc.glb", None),
    ("grass_clump", WILD + "tall-grass-clump-99fa2311.glb", None),
    ("log", WILD + "fallen-log-94c04ea8.glb", None),
    ("stump", WILD + "tree-stump-8a1f9d3f.glb", None),
]


# Vehicles whose source wheels are replaced by procedural wheel assemblies (blender/lib/wheels.py):
# the sources have a smooth band of rubber around a shiny disc, sunk 8 cm into the ground.
VEHICLES = {"car_sedan": "alloy", "car_suv": "dark", "van": "steel"}


def replace_wheels(name, meshes, style):
    """Swaps the source wheels for full assemblies of the same size and lifts the body so the
    tyres stand on the ground. Returns the meshes to keep and the wheel report."""
    groups = {}
    keep = [o for o in meshes if not o.name.split(".")[0].startswith("wheel-")]
    for o in meshes:
        base = o.name.split(".")[0]
        if base.startswith("wheel-") and "/" in base:
            groups.setdefault(base.split("/")[0], []).append(o)
    if len(groups) < 4:
        raise RuntimeError(f"{name}: expected 4 source wheels, found {sorted(groups)}")
    found = []
    for wname, parts in sorted(groups.items()):
        tyre = next((o for o in parts if o.name.split(".")[0].endswith("/rubber")), parts[0])
        lo, hi = bounds([tyre])
        cx, cy, cz = ((lo[i] + hi[i]) / 2 for i in range(3))
        radius = (hi[2] - lo[2]) / 2
        width = hi[1] - lo[1]
        found.append((wname, (cx, cy, cz), radius, width))
        for o in parts:
            bpy.data.objects.remove(o, do_unlink=True)
    # lift: the lowest tyre point 8 mm into the ground (a loaded tyre's contact patch)
    lift = max(r - c[2] for _, c, r, _ in found) - 0.008
    for o in keep:
        o.location.z += lift
    report = []
    new = []
    for wname, (cx, cy, cz), radius, width in found:
        objs = wheels.build_wheel(f"{name}_{wname}", (cx, cy, cz + lift), radius, width, 1.0 if cy > 0 else -1.0, style)
        new.extend(objs)
        report.append({"wheel": wname, "centre": [round(cx, 3), round(cy, 3), round(cz + lift, 3)], "radius": round(radius, 3), "width": round(width, 3)})
    for o in keep:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
        o.select_set(False)
    return keep, new, {"lift": round(lift, 3), "style": style, "wheels": report}


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def import_prop(name, src, paint):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(VENDOR, src))
    new = [o for o in bpy.data.objects if o not in before]
    root = fl.empty("p_" + name)
    # front (glTF +Z = Blender -Y) -> Blender +X, about the source origin (base centre)
    turn = mathutils.Matrix.Rotation(math.pi / 2, 4, "Z")
    for o in new:
        o.animation_data_clear()
        if o.type == "MESH":
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = turn @ mw
    meshes = [o for o in new if o.type == "MESH"]
    for o in [o for o in new if o.type != "MESH"]:
        bpy.data.objects.remove(o, do_unlink=True)
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.select_set(False)
    wheel_report = None
    new_wheels = []
    if name in VEHICLES:
        meshes, new_wheels, wheel_report = replace_wheels(name, meshes, VEHICLES[name])
    for o in meshes:
        weld(o)
        o.name = f"{name}_{o.name}"
        o.parent = root
        if paint:
            for i, slot in enumerate(o.material_slots):
                m = slot.material
                if m and m.name.split(".")[0] == "paint":
                    key = f"paint_{name}"
                    nm = bpy.data.materials.get(key) or m.copy()
                    nm.name = key
                    bsdf = nm.node_tree.nodes.get("Principled BSDF") if nm.use_nodes else None
                    if bsdf:
                        bsdf.inputs["Base Color"].default_value = hex_lin(paint)
                    o.material_slots[i].material = nm
    for o in new_wheels:
        o.parent = root
    import_prop.wheels[name] = wheel_report
    return root, meshes + new_wheels


import_prop.wheels = {}


def weld(o):
    """Source meshes repeat every vertex per triangle; share them and keep only real hard edges."""
    me = o.data
    textured = any(
        n.type == "TEX_IMAGE" for slot in o.material_slots if slot.material and slot.material.use_nodes for n in slot.material.node_tree.nodes
    )
    if not textured:
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(30))
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    if hasattr(me, "set_sharp_from_angle"):
        me.set_sharp_from_angle(angle=math.radians(30))


def merge_materials():
    """Imports create paint.001, glass.002 ...: point every slot at the first of each name."""
    canon = {}
    for m in bpy.data.materials:
        canon.setdefault(m.name.split(".")[0], m)
    for o in bpy.data.objects:
        for slot in getattr(o, "material_slots", []):
            if slot.material:
                slot.material = canon[slot.material.name.split(".")[0]]


def bounds(objs):
    lo = mathutils.Vector((1e9, 1e9, 1e9))
    hi = -lo
    for o in objs:
        for v in o.bound_box:
            w = o.matrix_world @ mathutils.Vector(v)
            lo = mathutils.Vector(map(min, lo, w))
            hi = mathutils.Vector(map(max, hi, w))
    return [round(x, 3) for x in lo], [round(x, 3) for x in hi]


def build():
    fl.reset()
    report = {}
    for x, (name, src, paint) in enumerate(PROPS):
        root, meshes = import_prop(name, src, paint)
        lo, hi = bounds(meshes)
        report[name] = {"source": src, "tris": fl.tri_count(meshes), "min": lo, "max": hi}
        if import_prop.wheels.get(name):
            report[name]["wheel_assembly"] = import_prop.wheels[name]
        root.location.y = x * 8.0  # spread out only for inspection; the client re-roots per asset
    merge_materials()
    for o in bpy.data.objects:
        if o.type == "EMPTY" and o.name.startswith("p_"):
            o.location = (0, 0, 0)
    size = fl.export_glb(os.path.join(OUT, "props_ext.glb"), {"source": "blender/importers/ext_props.py"})
    with open(os.path.join(OUT, "_report_ext.json"), "w") as fh:
        json.dump({"bytes": size, "assets": report}, fh, indent=1)
    return report, size


if __name__ == "__main__":
    rep, size = build()
    print(json.dumps({"bytes": size, "props": {k: v["tris"] for k, v in rep.items()}}))
