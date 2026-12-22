"""
Grenades, medicine, armour plate and the pouch fallen players leave: one small GLB (props/gear.glb).

The shapes are the ones the HUD icons are drawn from (hud_icons.py), at real size, so what the button
shows is what the hand holds. Colours and soft contact shading are vertex colours; the whole file uses
two materials (matt and metal), which keeps every item at one or two draw calls.

Run: /home/user/.venv-blender/bin/python blender/generators/gear.py, then
node tools/quantize-props.mjs apps/game-client/public/assets/props/gear.glb
"""
import json
import math
import os
import random

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import hud_icons as hi

hi.lathe.__defaults__ = hi.lathe.__defaults__[:-1] + (26,)
OUT = os.path.join(hi.ASSETS, "props", "gear.glb")

# base colours in sRGB hex -> (colour, metal?)
C = {
    "olive": ("#4a5238", False), "olive_dk": ("#343b28", False), "steel": ("#9a9d9f", True), "dark": ("#26282a", True),
    "black": ("#1d1f21", False), "smoke": ("#59625a", False), "white": ("#d9d8d2", False), "cloth": ("#cfc8b8", False),
    "orange": ("#c9581a", False), "green": ("#23714a", False), "tan": ("#8d7a58", False), "tan_dk": ("#6b5b40", False),
    "amber": ("#a5581c", False), "cyan": ("#2c7f96", False), "alu": ("#b9bdc0", True), "ceramic": ("#3b4245", False), "label": ("#e4e1d6", False),
}


def lin(h):
    v = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v]


def paint(objs, table, default):
    """Colour key per object, by the first matching name prefix."""
    for o in objs:
        key = next((c for p, c in table if o.name.split(".")[0].startswith(p)), default)
        o["c"] = key


def finish(name, objs, scale, origin="base", rot=(0, 0, 0)):
    """Joins the parts of an item, scales it to metres, paints and shades it, and hangs it under p_<name>."""
    sx, sy, sz = scale if isinstance(scale, tuple) else (scale,) * 3
    for o in objs:
        for md in o.modifiers:
            if md.type == "BEVEL":
                md.segments = 2
    dg = bpy.context.evaluated_depsgraph_get()
    verts, faces, keys, smooth = [], [], [], []
    m0 = Matrix.Diagonal((sx, sy, sz, 1)) @ Matrix.Rotation(math.radians(rot[2]), 4, "Z") @ Matrix.Rotation(math.radians(rot[1]), 4, "Y") @ Matrix.Rotation(math.radians(rot[0]), 4, "X")
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        b = len(verts)
        mw = m0 @ o.matrix_world
        flip = mw.determinant() < 0
        verts += [mw @ v.co for v in me.vertices]
        for p in me.polygons:
            idx = [b + i for i in p.vertices]
            faces.append(list(reversed(idx)) if flip else idx)
            keys.append(o["c"])
            smooth.append(p.use_smooth)
        ev.to_mesh_clear()
    lo = Vector((min(v.x for v in verts), min(v.y for v in verts), min(v.z for v in verts)))
    hi_ = Vector((max(v.x for v in verts), max(v.y for v in verts), max(v.z for v in verts)))
    mid = (lo + hi_) / 2
    off = Vector((mid.x, mid.y, lo.z if origin == "base" else mid.z))
    verts = [v - off for v in verts]
    size = max(hi_ - lo)
    # soft contact shading: how open each corner is (hemisphere rays against the item itself)
    bvh = BVHTree.FromPolygons(verts, faces)
    rnd = random.Random(3)
    dirs = []
    while len(dirs) < 40:
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
        dirs.append(d)
    vn = [Vector() for _ in verts]
    for f, s_ in zip(faces, smooth):
        if s_:
            n = (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]])
            for v in f:
                vn[v] += n
    root = bpy.data.objects.new(f"p_{name}", None)
    bpy.context.scene.collection.objects.link(root)
    tris = 0
    for metal in (False, True):
        fs = [i for i, k in enumerate(keys) if C[k][1] == metal]
        if not fs:
            continue
        used, vs, nf, cols = {}, [], [], []
        for i in fs:
            f = faces[i]
            a, b, c = verts[f[0]], verts[f[1]], verts[f[2]]
            n = (b - a).cross(c - a).normalized()
            if smooth[i]:
                n = sum((vn[v] for v in f), Vector()).normalized() if any(vn[v].length for v in f) else n
            col = lin(C[keys[i]][0])
            q = []
            for vi in f:
                k = (vi, keys[i], None if smooth[i] else tuple(round(x, 1) for x in n))
                if k not in used:
                    p = verts[vi] + n * size * 0.004
                    op = sum(1 for d in dirs if d.dot(n) > 0.05 and bvh.ray_cast(p, d, size * 0.35)[0] is None)
                    tot = sum(1 for d in dirs if d.dot(n) > 0.05) or 1
                    ao = 0.42 + 0.58 * op / tot
                    used[k] = len(vs)
                    vs.append(verts[vi])
                    cols.append([x * ao for x in col] + [1.0])
                q.append(used[k])
            nf.append((q, smooth[i]))
            tris += len(f) - 2
        me = bpy.data.meshes.new(name + ("_m" if metal else ""))
        me.from_pydata(vs, [], [f for f, _ in nf])
        for p, (_, s) in zip(me.polygons, nf):
            p.use_smooth = s
        at = me.color_attributes.new("Color", "BYTE_COLOR", "POINT")
        at.data.foreach_set("color", [x for c in cols for x in c])
        me.materials.append(MATS[metal])
        o = bpy.data.objects.new(me.name, me)
        o.parent = root
        bpy.context.scene.collection.objects.link(o)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)
    print(f"  {name}: {tris} tris, {', '.join(f'{(hi_ - lo)[i] * 100:.1f}' for i in range(3))} cm")
    return {"asset": f"p_{name}", "tris": tris}


def material(name, metal, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    a = m.node_tree.nodes.new("ShaderNodeVertexColor")
    a.layer_name = "Color"
    m.node_tree.links.new(a.outputs["Color"], b.inputs["Base Color"])
    return m


def untilt(objs, a):
    hi.turn(objs, a)
    return objs


def frag():
    o = untilt(hi.b_frag(), (0, -12, 0))
    paint(o, [("seg", "olive"), ("core", "olive_dk"), ("neck", "dark"), ("head", "dark"), ("lever", "olive_dk")], "steel")
    return finish("g_frag", o, 0.043, "mid")


def smoke():
    o = untilt(hi.b_smoke(), (0, -12, 0))
    paint(o, [("can", "smoke"), ("band", "orange"), ("foot", "olive_dk"), ("neck", "dark"), ("head", "dark"), ("lever", "olive_dk")], "steel")
    return finish("g_smoke", o, (0.05, 0.05, 0.062), "mid")


def flash():
    """Stun grenade: hexagonal ends, perforated steel sleeve."""
    o = [hi.lathe("body", [(0.36, 0.2), (0.36, 1.86)]), hi.lathe("end", [(0.44, 0.0), (0.5, 0.04), (0.5, 0.26), (0.44, 0.3)], steps=6), hi.lathe("end", [(0.44, 1.76), (0.5, 1.8), (0.5, 2.02), (0.44, 2.06)], steps=6)]
    for r in range(3):
        for i in range(8):
            a = math.radians(45 * i + 22.5 * (r % 2))
            o.append(hi.prim("cylinder", "hole", loc=(0.358 * math.cos(a), 0.358 * math.sin(a), 0.62 + r * 0.4), rot=(90, 0, 90 + math.degrees(a)), scale=(0.085, 0.085, 0.02), vertices=12))
    o.append(hi.lathe("ringband", [(0.365, 0.4), (0.372, 0.4), (0.372, 0.47), (0.365, 0.47)]))
    o += hi.fuse_head(2.02, 0.18)
    paint(o, [("body", "steel"), ("end", "dark"), ("hole", "black"), ("ringband", "cyan"), ("neck", "dark"), ("head", "dark"), ("lever", "dark")], "steel")
    return finish("g_flash", o, 0.052, "mid")


def bandage():
    prof = [(0.12, -0.55), (0.62, -0.55), (0.66, -0.5), (0.66, 0.5), (0.62, 0.55), (0.12, 0.55), (0.12, 0.3)]
    o = [hi.lathe("roll", prof, rot=(90, 0, 0)), hi.lathe("core", [(0.2, -0.56), (0.2, 0.56)], rot=(90, 0, 0)), hi.lathe("wrap", [(0.665, -0.24), (0.672, -0.24), (0.672, 0.24), (0.665, 0.24)], rot=(90, 0, 0))]
    o.append(hi.prim("cube", "tail", loc=(0.5, 0, -0.64), scale=(0.52, 0.5, 0.016), rot=(0, 3, 0), bevel=0.01))
    paint(o, [("core", "tan_dk"), ("wrap", "olive")], "cloth")
    return finish("m_bandage", o, 0.052)


def cross_mark(y, z, s, t):
    """A cross from three blocks that do not overlap."""
    r = [hi.prim("cube", "hx", loc=(0, y, z), scale=(s, 0.02, t), bevel=0.006)]
    for k in (-1, 1):
        r.append(hi.prim("cube", "hz", loc=(0, y, z + k * (s + t) / 2), scale=(t, 0.02, (s - t) / 2), bevel=0.006))
    return r


def box(name, w, h, d, body, seam, cross_, handle):
    """Hard medical case standing on its edge; the front faces -Y."""
    o = [hi.slab("body", hi.rounded(w, h, 0.16), d, bevel=0.07, loc=(0, -d / 2, 0))]
    o.append(hi.slab("seam", hi.rounded(w + 0.03, h + 0.03, 0.17), 0.05, bevel=0.012, loc=(0, -0.025, 0)))
    for x in (-w * 0.28, w * 0.28):
        o.append(hi.prim("cube", "latch", loc=(x, 0, h / 2 + 0.03), scale=(0.1, 0.1, 0.045), bevel=0.02))
    o += cross_mark(-d / 2 - 0.012, 0, h * 0.3, h * 0.1)
    for x in (-0.26, 0.26):
        o.append(hi.prim("cube", "grip", loc=(x, 0, h / 2 + 0.12), scale=(0.035, 0.05, 0.12), bevel=0.02))
    o.append(hi.prim("cube", "grip", loc=(0, 0, h / 2 + 0.24), scale=(0.3, 0.05, 0.035), bevel=0.02))
    paint(o, [("seam", seam), ("latch", "steel"), ("h", cross_), ("grip", handle)], body)
    return o


def firstaid():
    # white case, green cross: the red cross on white is a protected emblem
    return finish("m_firstaid", box("f", 2.0, 1.35, 0.62, "white", "black", "green", "black"), 0.11)


def medkit():
    o = hi.b_medkit()
    o += cross_mark(-0.155, -0.14, 0.3, 0.1)
    paint(o, [("pocket", "olive"), ("strap", "olive_dk"), ("handle", "black"), ("h", "white")], "olive_dk")
    return finish("m_medkit", o, 0.125)


def can():
    o = untilt(hi.b_can(), (0, -10, 0))
    o.append(hi.lathe("stripe", [(0.622, 0.5), (0.628, 0.5), (0.628, 1.55), (0.622, 1.55)]))
    o.append(hi.lathe("edge", [(0.623, 1.6), (0.63, 1.6), (0.63, 1.7), (0.623, 1.7)]))
    paint(o, [("body", "dark"), ("stripe", "cyan"), ("edge", "orange")], "alu")
    return finish("m_drink", o, 0.0535)


def pills():
    o = hi.b_pills()
    for q in [q for q in o if q.name.startswith("cap")]:
        o.remove(q)
        bpy.data.objects.remove(q, do_unlink=True)
    paint(o, [("jar", "amber"), ("label", "label"), ("lid", "white"), ("rib", "white")], "white")
    return finish("m_pills", o, 0.036)


def plate():
    o = hi.b_plate()
    untilt(o, (0, -7, 0))
    untilt(o, (0, 0, -24))
    # fabric cover, stitched field and a data label
    o.append(hi.prim("cube", "label", loc=(0, -0.075, 0.18), scale=(0.3, 0.012, 0.16), bevel=0.004))
    for z in (0.26, 0.2, 0.14, 0.1):
        o.append(hi.prim("cube", "ink", loc=(-0.04 if z < 0.25 else 0, -0.09, z), scale=(0.2 if z < 0.25 else 0.24, 0.004, 0.012 if z < 0.25 else 0.02)))
    paint(o, [("face", "tan"), ("label", "label"), ("ink", "black")], "tan_dk")
    return finish("plate", o, 0.165)


def pouch():
    """Tactical pouch: body, flap with buckle, webbing. Lies on the ground where someone fell."""
    o = [hi.slab("body", hi.rounded(1.7, 1.3, 0.2), 0.75, bevel=0.14), hi.slab("flap", hi.rounded(1.78, 0.62, 0.16), 0.84, bevel=0.1, loc=(0, -0.05, 0.42))]
    for x in (-0.42, 0.42):
        o.append(hi.prim("cube", "web", loc=(x, -0.02, -0.05), scale=(0.1, 0.04, 0.62), bevel=0.01))
        o.append(hi.prim("cube", "buckle", loc=(x, -0.085, 0.06), scale=(0.15, 0.03, 0.1), bevel=0.015))
    o.append(hi.prim("cube", "tab", loc=(0, -0.09, 0.2), scale=(0.17, 0.02, 0.07), bevel=0.01))
    paint(o, [("flap", "tan_dk"), ("web", "olive_dk"), ("buckle", "black"), ("tab", "orange")], "tan")
    return finish("pouch", o, 0.15, rot=(-78, 0, 0))


def ammo():
    """Two rifle magazines held together."""
    o = []
    for x in (-0.32, 0.32):
        o.append(hi.slab("mag", [(x + dx + 0.09 * (z / 1.8) ** 2, z) for dx, z in ((-0.24, 0), (0.24, 0), (0.24, 0.6), (0.24, 1.2), (0.24, 1.8), (-0.24, 1.8), (-0.24, 1.2), (-0.24, 0.6))], 0.34, bevel=0.035))
        o.append(hi.prim("cube", "foot", loc=(x, 0.17, -0.03), scale=(0.27, 0.2, 0.05), bevel=0.02))
        for z in (0.45, 0.8, 1.15):
            o.append(hi.prim("cube", "rib", loc=(x + 0.09 * (z / 1.8) ** 2, 0.17, z), scale=(0.2, 0.185, 0.035), bevel=0.01))
        o.append(hi.lathe("tip", [(0.075, 0), (0.075, 0.3), (0.05, 0.42), (0.01, 0.5)], loc=(x + 0.02, 0.17, 1.86), rot=(0, 90, 0)))
    o.append(hi.slab("band", hi.rounded(1.3, 0.2, 0.03), 0.4, bevel=0.02, loc=(0.02, -0.03, 0.62)))
    paint(o, [("mag", "dark"), ("foot", "black"), ("rib", "black"), ("band", "tan_dk")], "alu")
    return finish("ammo", o, 0.1, rot=(-80, 0, 0))


if __name__ == "__main__":
    hi.reset()
    MATS = {False: material("mat_gear", 0.0, 0.62), True: material("mat_gear_metal", 0.85, 0.38)}
    rep = [f() for f in (frag, smoke, flash, bandage, firstaid, medkit, can, pills, plate, pouch, ammo)]
    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_apply=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_normals=True, export_texcoords=False, export_animations=False)
    size = os.path.getsize(OUT)
    with open(os.path.join(os.path.dirname(OUT), "_report_gear.json"), "w") as fh:
        json.dump({"bytes": size, "assets": rep}, fh, indent=1)
    print(f"  gear.glb {size // 1024} KB, {sum(r['tris'] for r in rep)} tris")
