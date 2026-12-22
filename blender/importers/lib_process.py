"""
Inspection and repair stage of the asset library (documentation/ASSET_VALIDATION_REPORT.md).

For every downloaded model in .asset-cache/lib/<source>/<id>/ this
  1. imports the original glTF, drops lights, cameras, empties and animation, applies all
     transforms and joins the meshes into one object
  2. checks and repairs the mesh: non-finite or loose vertices, degenerate faces, split
     vertices, closed shells whose normals point inwards, missing UVs or normals
  3. sets the real-world size and orientation (overrides.json for sources without a reliable
     scale), puts the origin at the base centre
  4. flat-coloured models: moves the colours into vertex colours, maps every material to one of
     the shared library materials (lib_metal, lib_wood, ...; the client gives those tiled PBR
     detail), box-projects UVs in metres and bakes ambient occlusion into the vertex colours
  5. measures collision boxes (up to three stacked slabs) and writes a report

Sets (several plants, rocks or kit pieces laid out side by side in one file; override "set") are
split into variants: one object per piece, <libId>_v0, _v1, ... A set still counts as one asset.

Output: .asset-cache/stage/<libId>.glb and .json. tools/asset-manager/optimize.mjs turns those
into the files the game ships.

Run: python -I blender/importers/lib_process.py --shard 0/3 [--only id,id] [--force]
"""
import argparse
import json
import math
import os
import random
import re
import sys
import time
import zipfile

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
CACHE = os.path.join(ROOT, ".asset-cache")
STAGE = os.path.join(CACHE, "stage")

HELPER = re.compile(r"(^|[_\-. ])(ucx|ubx|collision|collider|col_mesh|navmesh|backdrop|ground_plane|groundplane|cyclorama)([_\-. ]|$)", re.I)

# shared material classes by the source's material names (flat-coloured models)
CLASS_RULES = [
    ("light", r"^light|lamp|emissive|glow|screen.*on|display.*on|led\b"),
    ("glass", r"glass|window|lens|visor|acrylic|perspex"),
    ("rubber", r"rubber|tyre|tire|tread|soot|gasket"),
    ("leather", r"leather|hide"),
    ("fabric", r"soft|canvas|fabric|cloth|textile|webbing|rope|felt|linen|carpet|tarp|foam|cushion|cotton|wool|net\b|upholst"),
    ("wood", r"wood|walnut|teak|oak|pine|birch|timber|plank|ply|bark|bamboo|wicker|cork|mdf"),
    ("foliage", r"leaf|leaves|foliage|grass|moss|plant|needle|fern|vegetable|green.*stem"),
    ("stone", r"concrete|stone|brick|cement|plaster|ceramic.*rough|asphalt|gravel|rubble|soil|earth|dirt|sand|rock"),
    ("ceramic", r"ceramic|porcelain|enamel|tile|white(ware)?$|ivory|sanitary"),
    ("paper", r"paper|card|label|book|page|parcel|carton"),
    ("chrome", r"chrome|mirror|polished"),
]


def material_class(name, metallic, rough, emission, alpha):
    n = re.sub(r"[-_. ]?\d+$", "", name.lower())
    if emission > 0.05:
        return "light"
    if alpha < 0.95:
        return "glass"
    for cls, rx in CLASS_RULES:
        if re.search(rx, n):
            if cls in ("fabric", "wood", "paper", "leather", "stone") and metallic > 0.6:
                break
            return cls
    if metallic >= 0.6:
        return "chrome" if rough < 0.16 else "metal" if rough < 0.42 else "darkmetal"
    if metallic >= 0.12 or re.search(r"paint|body|lacquer|powder|carcass|accent", n):
        return "paint"
    return "plastic"


def socket(node, *names):
    for n in names:
        if n in node.inputs:
            return node.inputs[n]
    return None


def read_material(mat):
    """(linear rgb, metallic, roughness, emission strength, alpha, textured)"""
    out = [(0.6, 0.6, 0.6), 0.0, 0.7, 0.0, 1.0, False]
    if not mat or not mat.node_tree:
        return out
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return out
    base = socket(bsdf, "Base Color")
    if base.is_linked:
        out[5] = True
        # average colour of the texture (small baked swatches and wood boards)
        img = None
        stack = [base.links[0].from_node]
        while stack and img is None:
            nd = stack.pop()
            if nd.type == "TEX_IMAGE":
                img = nd.image
            else:
                stack += [l.from_node for i in nd.inputs for l in i.links]
        if img and img.size[0]:
            px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            c = px.reshape(-1, 4)[:, :3].mean(axis=0)
            if img.colorspace_settings.name == "sRGB":
                c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
            out[0] = tuple(float(v) for v in c)
    else:
        out[0] = tuple(base.default_value)[:3]
    out[1] = float(socket(bsdf, "Metallic").default_value)
    out[2] = float(socket(bsdf, "Roughness").default_value)
    em, es = socket(bsdf, "Emission Color", "Emission"), socket(bsdf, "Emission Strength")
    if em and es and max(tuple(em.default_value)[:3]) > 0.02:
        out[3] = float(es.default_value)
        if out[3] > 0.05:
            out[0] = tuple(em.default_value)[:3]
    out[4] = float(socket(bsdf, "Alpha").default_value)
    return out


def islands(bm):
    seen = set()
    for f in bm.faces:
        if f in seen:
            continue
        stack, isl = [f], []
        seen.add(f)
        while stack:
            g = stack.pop()
            isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen:
                        seen.add(h)
                        stack.append(h)
        yield isl


def repair(me, rep):
    """Mesh checks and repairs; UVs, colours and custom normals of untouched faces survive."""
    fixed = me.validate(verbose=False, clean_customdata=False)
    if fixed:
        rep["fixes"].append("invalid mesh data corrected")
    bm = bmesh.new()
    bm.from_mesh(me)
    size = max((v.co.length for v in bm.verts), default=1.0) or 1.0
    bad = [v for v in bm.verts if not all(math.isfinite(c) for c in v.co)]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context="VERTS")
        rep["fixes"].append(f"{len(bad)} non-finite vertices removed")
    n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-5)
    rep["weldedVertices"] = n0 - len(bm.verts)
    deg = [f for f in bm.faces if f.calc_area() < size * size * 1e-12]
    if deg:
        bmesh.ops.delete(bm, geom=deg, context="FACES")
        rep["fixes"].append(f"{len(deg)} zero-area faces removed")
    dup, keyset = [], set()
    for f in bm.faces:
        k = tuple(sorted(v.index for v in f.verts))
        if k in keyset:
            dup.append(f)
        keyset.add(k)
    if dup:
        # two faces on the same corners: coincident front/back copies stay when they face apart
        rep["coincidentFaces"] = len(dup)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
        rep["fixes"].append(f"{len(loose)} loose vertices removed")
    # closed shells that are inside out
    flipped = shells = 0
    for isl in islands(bm):
        shells += 1
        edges = {e for f in isl for e in f.edges}
        if any(len(e.link_faces) != 2 for e in edges):
            continue
        vol = 0.0
        for f in isl:
            a = f.verts[0].co
            for i in range(1, len(f.verts) - 1):
                vol += a.dot(f.verts[i].co.cross(f.verts[i + 1].co))
        if vol < 0:
            for f in isl:
                f.normal_flip()
            flipped += 1
    if flipped:
        rep["fixes"].append(f"{flipped} inside-out shells flipped")
    rep["shells"] = shells
    rep["openEdges"] = sum(1 for e in bm.edges if len(e.link_faces) == 1)
    rep["nonManifoldEdges"] = sum(1 for e in bm.edges if len(e.link_faces) > 2)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return flipped


def flat_to_library(ob, rep, floor_ao):
    """Colours to vertex colours, materials to shared classes, metre UVs, baked AO."""
    me = ob.data
    me.calc_loop_triangles()
    mats = [read_material(m) + [m.name if m else "none"] for m in me.materials] or [read_material(None) + ["none"]]
    cls = [material_class(m[6], m[1], m[2], m[3], m[4]) for m in mats]
    order = sorted(set(cls))
    nl, np_ = len(me.loops), len(me.polygons)
    mi = np.empty(np_, dtype=np.int32)
    me.polygons.foreach_get("material_index", mi)
    mi = np.clip(mi, 0, len(mats) - 1)
    ls, lt = np.empty(np_, dtype=np.int32), np.empty(np_, dtype=np.int32)
    me.polygons.foreach_get("loop_start", ls)
    me.polygons.foreach_get("loop_total", lt)
    poly_of_loop = np.repeat(np.arange(np_), lt)
    lv = np.empty(nl, dtype=np.int32)
    me.loops.foreach_get("vertex_index", lv)
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    pn = np.empty(np_ * 3, dtype=np.float32)
    me.polygons.foreach_get("normal", pn)
    pn = pn.reshape(-1, 3)
    ln = np.empty(nl * 3, dtype=np.float32)
    me.corner_normals.foreach_get("vector", ln)
    ln = ln.reshape(-1, 3)
    # colours: the red-brown "mahogany" boards of some packs become neutral weathered timber
    cols = np.array([m[0] for m in mats], dtype=np.float32)
    for i, c in enumerate(cls):
        if c == "wood":
            lum = float(cols[i] @ np.array([0.2126, 0.7152, 0.0722]))
            tone = np.array([1.32, 0.97, 0.62], dtype=np.float32)
            cols[i] = np.clip(tone * max(0.07, min(0.42, lum * 1.15)), 0, 1)
        elif c not in ("light",):
            # keep saturated toy colours in the range of real paint and plastic
            lum = float(cols[i] @ np.array([0.2126, 0.7152, 0.0722]))
            cols[i] = np.clip(lum + (cols[i] - lum) * 0.8, 0.012, 0.82)
    col = cols[mi][poly_of_loop]
    # ambient occlusion per (vertex, normal)
    dims = co.max(axis=0) - co.min(axis=0)
    reach = float(min(0.9, max(0.02, dims.max() * 0.35)))
    verts = [Vector(v) for v in co]
    polys = [tuple(lv[s:s + t]) for s, t in zip(ls, lt)]
    if floor_ao:
        b = len(verts)
        r = float(dims.max()) * 1.5 + 0.5
        z = float(co[:, 2].min()) - 1e-3
        verts += [Vector((-r, -r, z)), Vector((r, -r, z)), Vector((r, r, z)), Vector((-r, r, z))]
        polys.append((b, b + 1, b + 2, b + 3))
    tree = BVHTree.FromPolygons(verts, polys)
    key = np.round(ln * 4).astype(np.int8)
    uniq, inv = np.unique(np.column_stack([lv, key.astype(np.int32)]), axis=0, return_inverse=True)
    rays = 14 if len(uniq) < 9000 else 7
    rng = random.Random(7)
    hemi = []
    for k in range(rays):
        u, v = (k + 0.5) / rays, rng.random()
        r, a = math.sqrt(u), 2 * math.pi * ((k * 0.61803) % 1.0 + v * 0.05)
        hemi.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    ao = np.empty(len(uniq), dtype=np.float32)
    first = np.zeros(len(uniq), dtype=np.int64)
    first[inv.ravel()] = np.arange(nl)
    for i in range(len(uniq)):
        n = Vector(ln[first[i]])
        if n.length < 0.1:
            ao[i] = 1
            continue
        t = n.orthogonal().normalized()
        bt = n.cross(t)
        p = verts[int(uniq[i][0])] + n * (reach * 0.012 + 1e-4)
        occ = 0.0
        for x, y, z in hemi:
            hit = tree.ray_cast(p, t * x + bt * y + n * z, reach)
            if hit[0] is not None:
                occ += 1 - (hit[3] / reach) * 0.8
        ao[i] = 1 - 0.62 * (occ / rays)
    aol = ao[inv.ravel()]
    lights = np.array([c == "light" for c in cls])[mi][poly_of_loop]
    aol = np.where(lights, 1.0, aol)
    rgba = np.column_stack([col * aol[:, None], np.ones(nl, dtype=np.float32)]).astype(np.float32)
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    ca = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    ca.data.foreach_set("color", rgba.ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = 0
    # metre UVs: box projection; wood grain runs along the longest side of each board
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uvl = me.uv_layers.new(name="UVMap")
    p = co[lv]
    an = np.abs(pn)[poly_of_loop]
    ax = np.argmax(an, axis=1)
    uv = np.empty((nl, 2), dtype=np.float32)
    for a, (u, v) in enumerate(((1, 2), (0, 2), (0, 1))):
        m = ax == a
        uv[m, 0], uv[m, 1] = p[m, u], p[m, v]
    if "wood" in cls:
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        wood_i = {i for i, c in enumerate(cls) if c == "wood"}
        for isl in islands(bm):
            if isl[0].material_index not in wood_i:
                continue
            vs = np.array([v.co[:] for f in isl for v in f.verts])
            ext = vs.max(axis=0) - vs.min(axis=0)
            long = int(np.argmax(ext))
            off = rng.random() * 3
            for f in isl:
                s, t = ls[f.index], lt[f.index]
                a = int(np.argmax(np.abs(pn[f.index])))
                other = [k for k in (0, 1, 2) if k != a and k != long] or [(long + 1) % 3]
                q = p[s:s + t]
                along = long if a != long else (long + 2) % 3
                uv[s:s + t, 0] = q[:, other[0]] + off
                uv[s:s + t, 1] = q[:, along] + off * 1.7
        bm.free()
    uvl.data.foreach_set("uv", uv.ravel())
    # shared material slots
    new = np.array([order.index(c) for c in cls], dtype=np.int32)[mi]
    me.materials.clear()
    for c in order:
        m = bpy.data.materials.get("lib_" + c) or bpy.data.materials.new("lib_" + c)
        me.materials.append(m)
    me.polygons.foreach_set("material_index", new)
    me.update()
    rep["materialsBefore"] = len(mats)
    rep["library"] = order
    rep["aoMean"] = round(float(aol.mean()), 3)


def colliders(ob):
    """Up to three stacked boxes that follow the silhouette (glTF axes: x, y up, z front)."""
    me = ob.data
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    P = np.column_stack([co[:, 0], co[:, 2], -co[:, 1]])  # to glTF axes
    lo, hi = P.min(axis=0), P.max(axis=0)
    # sample points on the triangles so large flat faces count at every height
    me.calc_loop_triangles()
    tv = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
    me.loop_triangles.foreach_get("vertices", tv)
    T = P[tv.reshape(-1, 3)]
    if len(T) > 60000:
        T = T[:: len(T) // 60000 + 1]
    h = float(hi[1] - lo[1])
    slabs = 3 if h > 0.9 else 1
    boxes = []
    for s in range(slabs):
        y0, y1 = lo[1] + h * s / slabs, lo[1] + h * (s + 1) / slabs
        ty0, ty1 = T[:, :, 1].min(axis=1), T[:, :, 1].max(axis=1)
        m = (ty1 > y0 + 1e-3) & (ty0 < y1 - 1e-3)
        if not m.any():
            continue
        q = T[m]
        # clip roughly: interpolate edges that cross the slab
        pts = [q.reshape(-1, 3)[(q.reshape(-1, 3)[:, 1] >= y0 - 1e-4) & (q.reshape(-1, 3)[:, 1] <= y1 + 1e-4)]]
        for a, b in ((0, 1), (1, 2), (2, 0)):
            A, B = q[:, a], q[:, b]
            for yy in (y0, y1):
                d = B[:, 1] - A[:, 1]
                ok = np.abs(d) > 1e-6
                t = np.where(ok, (yy - A[:, 1]) / np.where(ok, d, 1), -1)
                k = (t >= 0) & (t <= 1)
                pts.append(A[k] + (B[k] - A[k]) * t[k][:, None])
        Q = np.concatenate(pts)
        if not len(Q):
            continue
        b0, b1 = np.percentile(Q, 1, axis=0), np.percentile(Q, 99, axis=0)
        boxes.append([float(b0[0]), float(y0), float(b0[2]), float(b1[0]), float(y1), float(b1[2])])
    # merge neighbours whose footprint is nearly the same
    out = []
    for b in boxes:
        if out:
            a = out[-1]
            tol = 0.12 * max(hi[0] - lo[0], hi[2] - lo[2]) + 0.02
            if all(abs(a[i] - b[i]) < tol for i in (0, 2, 3, 5)):
                a[0], a[2], a[3], a[5] = min(a[0], b[0]), min(a[2], b[2]), max(a[3], b[3]), max(a[5], b[5])
                a[4] = b[4]
                continue
        out.append(b)
    return [[round(v, 3) for v in b] for b in out], [round(float(v), 4) for v in (hi - lo)]


def split_set(parts, opt):
    """Groups parts whose footprints touch (within `gap` metres); largest groups first."""
    gap = opt.get("gap", 0.004)
    boxes = []
    for me in parts:
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        boxes.append([co.min(axis=0), co.max(axis=0)])
    axes = {"xy": (0, 1), "xz": (0, 2), "xyz": (0, 1, 2)}[opt.get("plane", "xy")]
    groups = [([i], b[0].copy(), b[1].copy()) for i, b in enumerate(boxes)]
    merged = True
    while merged:
        merged = False
        for i in range(len(groups)):
            for j in range(len(groups) - 1, i, -1):
                A, B = groups[i], groups[j]
                if all(A[1][k] - gap <= B[2][k] and B[1][k] - gap <= A[2][k] for k in axes):
                    groups[i] = (A[0] + B[0], np.minimum(A[1], B[1]), np.maximum(A[2], B[2]))
                    groups.pop(j)
                    merged = True
    groups.sort(key=lambda g: -float(np.linalg.norm(g[2] - g[1])))
    return [[parts[i] for i in g[0]] for g in groups[: opt.get("max", 6)]]


def build(name, parts, ov, flat, rep, floor_ok):
    """One finished object (base centre at the origin) from mesh parts."""
    sc = bpy.context.scene
    bpy.ops.object.select_all(action="DESELECT")
    obs = []
    for me in parts:
        ob = bpy.data.objects.new("part", me)
        sc.collection.objects.link(ob)
        ob.select_set(True)
        obs.append(ob)
    # one UV map name for all parts, else joining loses the UVs of some
    no_uv = 0
    for ob in obs:
        uls = ob.data.uv_layers
        if not uls:
            no_uv += 1
            continue
        while len(uls) > 1:
            uls.remove(uls[-1])
        uls[0].name = "UVMap"
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    me = ob.data
    rep["trianglesSource"] = sum(len(p.vertices) - 2 for p in me.polygons)
    rep["verticesSource"] = len(me.vertices)
    rep["partsJoined"] = len(parts)
    repair(me, rep)
    # orientation and size
    M = Matrix.Identity(4)
    for axis, deg in ov.get("rot", []):
        # overrides use glTF axes (y up): x -> x, y -> z, z -> -y
        bl = {"x": Vector((1, 0, 0)), "y": Vector((0, 0, 1)), "z": Vector((0, -1, 0))}[axis]
        M = Matrix.Rotation(math.radians(deg), 4, bl) @ M
    me.transform(M)
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    dims = co.max(axis=0) - co.min(axis=0)
    s = ov.get("scale") or (ov["size"] / float(dims.max()) if ov.get("size") else None)
    if s:
        me.transform(Matrix.Scale(s, 4))
        rep["scaleApplied"] = round(s, 5)
        co *= s
    mn, mx = co.min(axis=0), co.max(axis=0)
    me.transform(Matrix.Translation((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2])))
    me.update()
    if flat:
        flat_to_library(ob, rep, ov.get("floor", floor_ok))
    else:
        if no_uv:
            rep["warnings"].append(f"{no_uv} of {len(parts)} parts have no UVs (plain-colour parts)")
        while me.color_attributes:
            me.color_attributes.remove(me.color_attributes[0])
        rep["materialsBefore"] = len({p.material_index for p in me.polygons})
    rep["colliders"], rep["dims"] = colliders(ob)
    me.calc_loop_triangles()
    rep["triangles"] = len(me.loop_triangles)
    return ob


def process(a, ov):
    t0 = time.time()
    lib = a["id"]
    d = os.path.join(CACHE, "lib", a["source"], a["sourceId"])
    meta = json.load(open(os.path.join(d, "meta.json")))
    rep = {"id": lib, "source": a["source"], "sourceId": a["sourceId"], "fixes": [], "warnings": []}
    src = os.path.join(d, meta["main"])
    if src.endswith(".zip"):
        zd = os.path.join(d, "unzipped")
        with zipfile.ZipFile(src) as z:
            if any(n.startswith("/") or ".." in n.split("/") for n in z.namelist()) or sum(i.file_size for i in z.infolist()) > 900e6:
                raise RuntimeError("archive rejected: unsafe path or size")
            z.extractall(zd)
        src = next(os.path.join(r, f) for r, _, fs in os.walk(zd) for f in fs if f.endswith((".gltf", ".glb")))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src, disable_bone_shape=True)
    sc = bpy.context.scene
    rep["animations"] = len(bpy.data.actions)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    dg = bpy.context.evaluated_depsgraph_get()
    drop_rx = re.compile(ov["drop"], re.I) if ov.get("drop") else None
    has_lod0 = any(re.search(r"_LOD0\b", ob.name, re.I) for ob in sc.objects)
    parts, helpers = [], []
    for ob in list(sc.objects):
        if ob.type != "MESH" or not ob.data.polygons:
            continue
        lower_lod = has_lod0 and re.search(r"_LOD[1-9]\b", ob.name, re.I)
        if lower_lod or HELPER.search(ob.name) or (drop_rx and (drop_rx.search(ob.name) or any(m and drop_rx.search(m.name) for m in ob.data.materials))):
            helpers.append(ob.name)
            continue
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
        me.transform(ob.matrix_world)
        if ob.matrix_world.determinant() < 0:
            me.flip_normals()
        parts.append(me)
    if helpers:
        rep["fixes"].append(f"{len(helpers)} helper or lower-LOD objects dropped: {', '.join(helpers[:4])}")
    if not parts:
        raise RuntimeError("no mesh geometry")
    for ob in list(sc.objects):
        bpy.data.objects.remove(ob)
    textured = any(m and m.node_tree and any(n.type == "TEX_IMAGE" for n in m.node_tree.nodes) for me in parts for m in me.materials)
    miss = [i.name for i in bpy.data.images if i.source == "FILE" and not i.packed_file and not (i.filepath and os.path.exists(bpy.path.abspath(i.filepath)))]
    if miss:
        rep["warnings"].append(f"missing textures: {', '.join(miss[:3])}")
    rep["textures"] = [[i.name, i.size[0], i.size[1]] for i in bpy.data.images if i.size[0]]
    flat = a["source"] == "3dassets" or not textured or ov.get("flat")
    rep["flat"] = bool(flat)
    groups = split_set(parts, ov["set"]) if "set" in ov else [parts]
    if "set" in ov:
        rep["fixes"].append(f"set split into {len(groups)} variants")
    obs, variants = [], []
    totals = {k: 0 for k in ("trianglesSource", "verticesSource", "partsJoined", "weldedVertices", "shells", "openEdges", "nonManifoldEdges", "triangles")}
    fixes = {}
    for i, g in enumerate(groups):
        name = f"{lib}_v{i}" if len(groups) > 1 else lib
        r = {"fixes": [], "warnings": []}
        ob = build(name, g, ov, flat, r, i == 0 and len(groups) == 1)
        obs.append(ob)
        for f in r["fixes"]:
            n, _, what = f.partition(" ")
            if n.isdigit():
                fixes[what] = fixes.get(what, 0) + int(n)
            else:
                fixes[f] = None
        rep["warnings"] += r["warnings"]
        for k in totals:
            totals[k] += r.get(k, 0)
        for k in ("materialsBefore", "library", "aoMean", "scaleApplied"):
            if k in r:
                rep[k] = r[k]
        variants.append({"name": name, "dims": r["dims"], "colliders": r["colliders"]})
    rep["fixes"] += [w if n is None else f"{n} {w}" for w, n in fixes.items()]
    rep.update(totals)
    if not flat:
        for i, m in enumerate(bpy.data.materials):
            m.name = f"x_{lib}_{i}"
    big = max(variants, key=lambda v: max(v["dims"]))
    rep["dims"], rep["colliders"] = big["dims"], big["colliders"]
    if len(variants) > 1:
        rep["variants"] = variants
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    out = os.path.join(STAGE, lib + ".glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True, export_apply=False, export_animations=False, export_skins=False, export_morph=False, export_image_format="AUTO", export_vertex_color="ACTIVE" if flat else "NONE", export_tangents=False, export_extras=False, export_cameras=False, export_lights=False)
    rep["seconds"] = round(time.time() - t0, 2)
    return rep


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shard", default="0/1")
    ap.add_argument("--only")
    ap.add_argument("--source")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args(sys.argv[1:])
    k, n = (int(v) for v in args.shard.split("/"))
    plan = json.load(open(os.path.join(ROOT, "content/assets/plan.json")))["assets"]
    ovp = os.path.join(ROOT, "content/assets/overrides.json")
    ovs = json.load(open(ovp)) if os.path.exists(ovp) else {}
    os.makedirs(STAGE, exist_ok=True)
    only = set(args.only.split(",")) if args.only else None
    todo = [a for a in plan if (not only or a["id"] in only) and (not args.source or a["source"] == args.source)]
    done = bad = 0
    t0 = time.time()
    for i, a in enumerate(todo):
        if i % n != k:
            continue
        ov = ovs.get(a["id"], {})
        jp = os.path.join(STAGE, a["id"] + ".json")
        if ov.get("reject") or not os.path.exists(os.path.join(CACHE, "lib", a["source"], a["sourceId"], "meta.json")):
            continue
        if not args.force and os.path.exists(jp):
            old = json.load(open(jp))
            if old.get("override") == ov and "error" not in old:
                continue
        try:
            rep = process(a, ov)
        except Exception as e:  # noqa: BLE001  one broken model must not stop the batch
            rep = {"id": a["id"], "source": a["source"], "sourceId": a["sourceId"], "error": f"{type(e).__name__}: {e}"[:300]}
            bad += 1
            print("FAIL", a["id"], rep["error"], file=sys.stderr, flush=True)
        rep["override"] = ov
        json.dump(rep, open(jp, "w"), indent=1)
        done += 1
        if done % 50 == 0:
            print(f"SHARD {k}: {done} done, {bad} failed, {time.time() - t0:.0f} s", file=sys.stderr, flush=True)
    print(f"SHARD {k} finished: {done} processed, {bad} failed, {time.time() - t0:.0f} s", file=sys.stderr, flush=True)


main()
