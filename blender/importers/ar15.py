"""
Imports the CC BY 4.0 "AR-15 3D Model – Game-Ready Rifle Asset" (Ace 3D, Sketchfab) and turns it into
the KV-7 Kestrel weapon template plus one gunsmith attachment.

  * rescales to real dimensions (~0.84 m stock to muzzle) and reorients to the Frontline weapon
    convention (forward -Y, up +Z, optic rail at the origin)
  * takes the single body mesh apart into its connected pieces: the vertical grip becomes a_vgrip; the
    scope with its mount, the suppressor and the tall front sight block are left out, because sights
    and muzzle devices of all weapons come from blender/generators/kit.py
  * adds a barrel and a slotted flash hider (own geometry) so the bare rifle has a muzzle
  * writes the anchor empties the client uses: optic_mount, iron_rear, iron_front, under_mount,
    laser_mount, muzzle_mount, muzzle, grip_R, grip_L, eject, and the separate `mag` node for reloads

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
import smart  # noqa: E402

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


def take_apart(body):
    """Sorts the connected pieces of `body` (source coords): the grip becomes an object of its own, what the kit replaces is dropped."""
    def kind(mn, mx):
        if mn.x > 0.43:
            return "suppressor"
        if 0.355 < mn.x and mx.z > 0.11:
            return "front sight"
        if mn.x > -0.235 and mx.x < 0.14 and (mx.z > 0.1045 or (mn.z > 0.09 and mx.x - mn.x < 0.01)):
            return "scope"  # with the two cross pins of its mount
        if 0.12 < mn.x and mx.x < 0.215 and mn.z < -0.1:
            return "vgrip"
        return "rifle"

    bm = bmesh.new()
    bm.from_mesh(body.data)
    # the source splits its vertices along hard edges: pieces are found by place, not by index
    key = {}
    for v in bm.verts:
        key.setdefault((round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5)), []).append(v)
    same = {v: l for l in key.values() for v in l}
    left, of, count = set(bm.faces), {}, {}
    while left:
        f = left.pop()
        stack, piece = [f], [f]
        while stack:
            for v in stack.pop().verts:
                for w in same[v]:
                    for g in w.link_faces:
                        if g in left:
                            left.remove(g)
                            stack.append(g)
                            piece.append(g)
        co = [v.co for g in piece for v in g.verts]
        k = kind(mathutils.Vector(map(min, *co)), mathutils.Vector(map(max, *co)))
        count[k] = count.get(k, 0) + len(piece)
        for g in piece:
            of[g] = k
    print("  pieces (faces):", ", ".join(f"{k} {n}" for k, n in sorted(count.items())))
    out = {}
    for name in ("rifle", "vgrip"):
        c = bm.copy()
        c.faces.ensure_lookup_table()
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(c, geom=[c.faces[f.index] for f in bm.faces if of[f] != name], context="FACES")
        me = bpy.data.meshes.new(name)
        c.to_mesh(me)
        c.free()
        for mat in body.data.materials:
            me.materials.append(mat)
        if name == "rifle":
            body.data = me
        else:
            out[name] = bpy.data.objects.new(name, me)
            bpy.context.scene.collection.objects.link(out[name])
    bm.free()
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
    parts = take_apart(body)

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

    # the rail goes on where the scope's mount was
    for i in range(14):
        fl.box(f"rail_{i}", (0.0212, 0.0052, 0.0048), (0, -0.0705 + i * 0.01, 0.0474), metal, 0.0005, root)
    # barrel in front of the gas block, and a flash hider with open slots
    mm = T(0.438, z=BORE_Z)
    mz = T(0.53, z=BORE_Z)
    fl.cyl("barrel_stub", 0.0088, 0.034, (0, mm.y + 0.013, mm.z), metal, axis="Y", verts=20, parent=root)
    cage = smart.rev("tip", [(mm.y + 0.0015, 0.0094), (mm.y, 0.0108), (mm.y - 0.009, 0.0108), (mm.y - 0.0098, 0.0100), (mm.y - 0.0142, 0.0100), (mm.y - 0.0150, 0.0112), (mz.y + 0.0012, 0.0112), (mz.y, 0.0102), (mz.y, 0.0062), (mz.y + 0.045, 0.0058)], (0, 0, mm.z), metal, 32, root)
    slots = []
    for i in range(5):
        a = (i - 2) * 0.86
        slots.append(fl.box(f"slot_{i}", (0.0036, 0.031, 0.012), (math.sin(a) * 0.0105, mz.y + 0.0285, mm.z + math.cos(a) * 0.0105), metal, 0.0012, rot=(0, a, 0)))
    smart.cut(cage, slots)

    vg_mn, vg_mx = bounds(parts["vgrip"])
    under_mount = mathutils.Vector(((vg_mn.x + vg_mx.x) / 2, (vg_mn.y + vg_mx.y) / 2, vg_mx.z))
    points = {
        "optic_mount": mathutils.Vector((0, 0, RAIL_Z)),
        "iron_rear": T(-0.20, z=P0.z),
        "iron_front": T(0.342, z=P0.z),
        "under_mount": under_mount,
        "laser_mount": T(0.30, y=0.0025 - 0.035, z=0.06),
        "muzzle_mount": mm,
        "muzzle": mz,
        "grip_R": T(-0.25, z=-0.075),
        "grip_L": T(0.22, z=0.011),
        "eject": T(-0.08, y=-0.03, z=0.075),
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

    report.append(attachment("a_vgrip", parts["vgrip"], under_mount, {}, {}))

    with open(REPORT_PATH, "w") as f:
        json.dump(report, f, indent=1)


if __name__ == "__main__":
    main()
