"""
Imports the CC BY 4.0 "AR-15 3D Model – Game-Ready Rifle Asset" (Ace 3D, Sketchfab) and turns it into
the KV-7 Kestrel weapon template plus three gunsmith attachments.

  * rescales to real dimensions (~0.84 m stock to muzzle) and reorients to the Frontline weapon
    convention (forward -Y, up +Z, optic rail at the origin)
  * splits the single body mesh by region into rifle / scope (a_ranger) / vertical grip (a_vgrip) /
    suppressor (a_suppressor) so the gunsmith can add and remove them
  * adds a folding rear sight and an A2-style flash hider (own geometry) so the bare rifle has iron
    sights and a muzzle
  * writes the anchor empties the client uses: optic_mount, under_mount, laser_mount, muzzle_mount,
    muzzle, grip_R, grip_L, eject, sight, sight_front, and the separate `mag` node for reloads

Run: python blender/importers/ar15.py   (bpy module; see blender/README.md)
Source + license: blender/vendor/ar15-ace3d/SOURCE.md
"""
import json
import math
import os
import sys

import bpy  # noqa: I001  (must be imported before bmesh)
import bmesh
import mathutils

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
import fl  # noqa: E402

SRC = os.path.join(HERE, "..", "vendor", "ar15-ace3d", "ar15_sketchfab.glb")
OUT = os.path.join(HERE, "..", "..", "apps", "game-client", "public", "assets", "weapons")
REPORT_PATH = os.path.join(OUT, "_report_vendor.json")

S = 0.76  # model units -> metres (source is modelled ~1.3x real size)
P0 = mathutils.Vector((-0.045, 0.0025, 0.104))  # source point that becomes the optic rail origin
RAIL_Z = 0.05  # height of the optic rail top in weapon space
BORE_Z = 0.051  # source bore axis height
MATERIAL = "ar15_ace"


def T(x, y=0.0025, z=0.0):
    """Source coords (muzzle +X, up +Z, right -Y) -> weapon coords (muzzle -Y, up +Z, right -X)."""
    return mathutils.Vector((S * (y - P0.y), -S * (x - P0.x), RAIL_Z + S * (z - P0.z)))


def to_weapon_space(obj):
    m = mathutils.Matrix.Translation((0, 0, RAIL_Z)) @ mathutils.Matrix.Scale(S, 4) @ mathutils.Matrix.Rotation(-math.pi / 2, 4, "Z") @ mathutils.Matrix.Translation(-P0)
    obj.data.transform(m)
    obj.matrix_world = mathutils.Matrix.Identity(4)


def split_regions(body):
    """Moves faces of `body` into new objects by face-centroid region (source coords)."""
    regions = {
        "scope": lambda c: -0.225 <= c.x <= 0.135 and c.z > 0.1045,
        "vgrip": lambda c: 0.09 <= c.x <= 0.215 and c.z < -0.02,
        "suppressor": lambda c: c.x > 0.437,
    }
    out = {}
    for name, test in regions.items():
        bm = bmesh.new()
        bm.from_mesh(body.data)
        sel = [f for f in bm.faces if test(f.calc_center_median())]
        keep = [f for f in bm.faces if not test(f.calc_center_median())]
        # new mesh with only the region
        bm_r = bm.copy()
        bmesh.ops.delete(bm_r, geom=[f for f in bm_r.faces if not test(f.calc_center_median())], context="FACES")
        me = bpy.data.meshes.new(name)
        bm_r.to_mesh(me)
        for mat in body.data.materials:
            me.materials.append(mat)
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        out[name] = obj
        bmesh.ops.delete(bm, geom=sel, context="FACES")
        bm.to_mesh(body.data)
        bm.free()
        bm_r.free()
        print(f"  region {name}: {len(sel)} faces (body keeps {len(keep)})")
    return out


def bounds(obj):
    vs = [v.co for v in obj.data.vertices]
    mn = mathutils.Vector(map(min, *vs))
    mx = mathutils.Vector(map(max, *vs))
    return mn, mx


def shift(obj, by):
    obj.data.transform(mathutils.Matrix.Translation(-by))


def tris(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == "MESH")


def export(root, path, extras):
    bpy.ops.object.select_all(action="DESELECT")
    for o in [root] + fl.descendants(root):
        o.select_set(True)
    bpy.context.scene["frontline"] = extras
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=90,
    )
    size = os.path.getsize(path)
    t = tris([o for o in fl.descendants(root) if o.type == "MESH"])
    print(f"  {os.path.basename(path)}: {t} tris, {size // 1024} KB")
    return {"asset": os.path.basename(path)[:-4], "tris": t, "bytes": size, "source": "vendor/ar15-ace3d"}


def main():
    fl.reset()
    bpy.ops.import_scene.gltf(filepath=SRC)
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("Icosphere")]
    for o in bpy.data.objects:
        if o.type == "MESH" and o.name.startswith("Icosphere"):
            bpy.data.objects.remove(o)
    # bake world transforms, drop the importer's empties
    for o in meshes:
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = mathutils.Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o)
    mat = meshes[0].data.materials[0]
    mat.name = MATERIAL
    body = next(o for o in meshes if o.name.startswith("Main_body"))
    trigger = next(o for o in meshes if o.name.startswith("Trigger"))
    mag = next(o for o in meshes if o.name.startswith("Magazine"))
    parts = split_regions(body)

    for o in [body, trigger, mag, *parts.values()]:
        to_weapon_space(o)
    body.name = "receiver"
    trigger.name = "trigger"

    metal = fl.mat("wpn_metal", "#17181a", rough=0.38, metal=0.85)

    # ---------------------------------------------------------------- rifle
    root = fl.empty("w_kv7")
    for o in (body, trigger):
        o.parent = root
    # magazine: origin at the top centre (insertion point) so reload animation pivots correctly
    mn, mx = bounds(mag)
    top = mathutils.Vector(((mn.x + mx.x) / 2, (mn.y + mx.y) / 2, mx.z))
    shift(mag, top)
    mag.location = top
    mag.name = "mag"
    mag.parent = root

    # flash hider + barrel stub at the cut where the suppressor was
    mm = T(0.438, z=BORE_Z)
    mz = T(0.53, z=BORE_Z)
    fl.cyl("barrel_stub", 0.0095, 0.03, (0, mm.y + 0.012, mm.z), metal, axis="Y", verts=12, parent=root)
    hider_len = mm.y - mz.y
    fl.cyl("flash_hider", 0.0112, hider_len, (0, (mm.y + mz.y) / 2, mm.z), metal, axis="Y", verts=14, parent=root)
    for i in range(3):
        a = math.pi / 2 + (i - 1) * 0.9
        fl.box(f"hider_slot_{i}", (0.0035, hider_len * 0.6, 0.0035), (math.cos(a) * 0.0108, mz.y + hider_len * 0.38, mm.z + math.sin(a) * 0.0108), fl.mat("wpn_detail", "#6c6e70", rough=0.3, metal=0.9), parent=root)

    # folding rear sight (own geometry) on the rear of the upper rail
    rs = T(-0.20, z=0.104)
    ap = T(-0.20, z=0.140)  # aperture centre: level with the front sight post tip
    # thin ghost-ring: 9 mm hole in a 3 mm frame, so the sight picture stays open when aiming
    hole = 0.0045
    rim = 0.003
    half_w = hole + rim
    y = rs.y
    fl.box("rs_base", (0.024, 0.02, 0.01), (0, y, rs.z + 0.005), metal, bevel=0.0015, parent=root)
    plate_lo, plate_hi = rs.z + 0.008, ap.z + hole + rim
    fl.box("rs_bot", (2 * half_w, 0.003, (ap.z - hole) - plate_lo), (0, y, (plate_lo + ap.z - hole) / 2), metal, parent=root)
    fl.box("rs_top", (2 * half_w, 0.003, rim), (0, y, ap.z + hole + rim / 2), metal, parent=root)
    for sx in (1, -1):
        fl.box(f"rs_side_{sx}", (rim, 0.003, 2 * hole), (sx * (hole + rim / 2), y, ap.z), metal, parent=root)
        fl.box(f"rs_ear_{sx}", (0.0025, 0.012, plate_hi - plate_lo - 0.004), (sx * (half_w + 0.003), y, (plate_lo + plate_hi - 0.004) / 2), metal, bevel=0.0008, parent=root)

    sc_mn, sc_mx = bounds(parts["scope"])
    vg_mn, vg_mx = bounds(parts["vgrip"])
    su_mn, su_mx = bounds(parts["suppressor"])
    optic_mount = mathutils.Vector(((sc_mn.x + sc_mx.x) / 2, (sc_mn.y + sc_mx.y) / 2, sc_mn.z))
    under_mount = mathutils.Vector(((vg_mn.x + vg_mx.x) / 2, (vg_mn.y + vg_mx.y) / 2, vg_mx.z))
    points = {
        "optic_mount": optic_mount,
        "under_mount": under_mount,
        "laser_mount": T(0.30, y=0.0025 - 0.035, z=0.06),
        "muzzle_mount": mm,
        "muzzle": mz,
        "grip_R": T(-0.25, z=-0.075),
        "grip_L": T(0.22, z=0.011),
        "eject": T(-0.08, y=-0.03, z=0.075),
        "sight": mathutils.Vector((0, ap.y + 0.075, ap.z)),  # ~7.5 cm eye relief behind the peep
        "sight_front": T(0.425, z=0.140),
    }
    for k, v in points.items():
        fl.empty(k, tuple(v), root)
    fl.consolidate(root)
    report = [export(root, os.path.join(OUT, "w_kv7.glb"), {"source": "AR-15 by Ace 3D (CC BY 4.0)", "points": {k: list(v) for k, v in points.items()}})]

    # hide the rifle from the attachment exports
    for o in [root] + fl.descendants(root):
        o.hide_set(True)

    # ---------------------------------------------------------------- attachments
    def attachment(name, obj, origin, pts, extras):
        r = fl.empty(name)
        shift(obj, origin)
        obj.parent = r
        for k, v in pts.items():
            fl.empty(k, tuple(v), r)
        out = export(r, os.path.join(OUT, name + ".glb"), extras)
        for o in [r] + fl.descendants(r):
            o.hide_set(True)
        return out

    # scope: eye point 3 cm behind the eyepiece on the tube axis
    sc = parts["scope"]
    rear = [v.co for v in sc.data.vertices if v.co.y > sc_mx.y - 0.012]
    axis_z = sum(c.z for c in rear) / len(rear)
    axis_x = sum(c.x for c in rear) / len(rear)
    report.append(attachment("a_ranger", sc, optic_mount, {"sight": mathutils.Vector((axis_x - optic_mount.x, sc_mx.y - optic_mount.y + 0.03, axis_z - optic_mount.z))}, {"sightHeight": axis_z - optic_mount.z}))
    report.append(attachment("a_vgrip", parts["vgrip"], under_mount, {}, {}))
    su = parts["suppressor"]
    su_origin = mathutils.Vector((0, su_mx.y, mm.z))
    report.append(attachment("a_suppressor", su, su_origin, {"muzzle": mathutils.Vector((0, su_mn.y - su_origin.y - 0.005, 0))}, {"length": su_mx.y - su_mn.y}))

    with open(REPORT_PATH, "w") as f:
        json.dump(report, f, indent=1)


if __name__ == "__main__":
    main()
