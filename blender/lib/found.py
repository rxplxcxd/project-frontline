"""
Models others have given away, brought to a game's size, origin and number of triangles and put together under the names the game asks for.

    from found import *
    FROM.update({"crate": "<id at sketchfab>"}); TAG[0] = "br"
    root("br_crate", thin(fit(take("crate"), 1.6), 4000))
    finish(OUT, {"crate": 1024}, "blender/generators/...")

They are fetched with `node tools/asset-manager/am.mjs fetch sketchfab:<id>` and listed in content/ASSET_LICENSES.md and in the credits.
Written in Blender's coordinates: x right, -y the game's forward (+z), z up.
"""
import glob
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
bpy.ops.wm.read_factory_settings(use_empty=True)
SCENE = bpy.context.scene
SRC, FROM, TAG = {}, {}, ["br"]


def source(key):
    """The meshes of a model, in world coordinates, kept aside."""
    if key not in SRC:
        before, mats = set(bpy.data.objects), set(bpy.data.materials)
        bpy.ops.import_scene.gltf(filepath=glob.glob(os.path.join(ROOT, ".asset-cache", f"sketchfab__{FROM[key]}", "*.glb"))[0])
        bpy.context.view_layer.update()
        new = [o for o in bpy.data.objects if o not in before]
        got = {}
        for o in new:
            if o.type == "MESH":
                me = o.data.copy()
                if me.shape_keys:  # as it lies in the file
                    bare = bpy.data.objects.new("bare", me)
                    bare.shape_key_clear()
                    bpy.data.objects.remove(bare)
                me.transform(o.matrix_world)
                if o.matrix_world.determinant() < 0:
                    me.flip_normals()
                got[o.name] = me
        for o in new:
            bpy.data.objects.remove(o)
        for m in list(bpy.data.materials):  # renaming sorts them anew
            if m not in mats:
                m.name = f"{TAG[0]}_{key}_{m.name}"[:40]
        SRC[key] = got
    return SRC[key]


def take(key, *names, but=()):
    """Copies of the parts whose names hold one of `names` (all without any), as one object."""
    obs = []
    for n, me in source(key).items():
        if (not names or any(k in n for k in names)) and not any(k in n for k in but):
            o = bpy.data.objects.new(n, me.copy())
            SCENE.collection.objects.link(o)
            obs.append(o)
    assert obs, (key, names, list(source(key)))
    return join(obs)


def join(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        for l in list(o.data.uv_layers)[1:]:
            o.data.uv_layers.remove(l)
        if o.data.uv_layers:
            o.data.uv_layers[0].name = "UVMap"
        for c in list(o.data.color_attributes):
            o.data.color_attributes.remove(c)
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def box(o):
    v = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    return v.min(0), v.max(0)


def turn(o, *spins):
    m = Matrix()
    for ax, deg in spins:
        m = Matrix.Rotation(math.radians(deg), 4, ax) @ m
    o.data.transform(m)
    return o


def outward(o):
    """Some models come with faces the wrong way about, which their makers hid by drawing both sides: the game draws only fronts."""
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    was = [f.normal.copy() for f in b.faces]
    k = b.copy()
    bmesh.ops.remove_doubles(k, verts=k.verts, dist=1e-6 * max(o.dimensions))
    if len(k.faces) == len(was):
        bmesh.ops.recalc_face_normals(k, faces=k.faces)
        k.faces.ensure_lookup_table()
        turned = [f for f, g, w in zip(b.faces, k.faces, was) if g.normal.dot(w) < 0]
    else:
        turned = []
    for f in turned:
        f.normal_flip()
    print("TURNED", o.name, len(turned), "of", len(was), "" if len(k.faces) == len(was) else "(faces fell together)")
    if turned:
        b.to_mesh(o.data)
        o.data.normals_split_custom_set([(0, 0, 0)] * len(o.data.loops)) if o.data.has_custom_normals else None
    return o


def fit(o, size, axis=0, stand=True):
    """Uniformly, so that it is `size` long on `axis`; in the middle, on the ground (or around its middle)."""
    lo, hi = box(o)
    o.data.transform(Matrix.Scale(size / (hi[axis] - lo[axis]), 4))
    lo, hi = box(o)
    c = (lo + hi) / 2
    o.data.transform(Matrix.Translation((-c[0], -c[1], -lo[2] if stand else -c[2])))
    return o


def move(o, x, y, z):
    o.data.transform(Matrix.Translation((x, y, z)))
    return o


def thin(o, tris):
    """Down to so many triangles."""
    o.data.calc_loop_triangles()
    n = len(o.data.loop_triangles)
    if n > tris:
        bpy.context.view_layer.objects.active = o
        weld = o.modifiers.new("w", "WELD")
        weld.merge_threshold = max(box(o)[1] - box(o)[0]) * 1e-5
        d = o.modifiers.new("d", "DECIMATE")
        d.ratio = tris / n
        d.use_collapse_triangulate = True
        for m in ("w", "d"):
            bpy.ops.object.modifier_apply(modifier=m)
        o.data.set_sharp_from_angle(angle=math.radians(42))
    return o


def pictures(limit):
    """Every picture down to its size; what only glows or has no use goes."""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        for n in [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]:
            im, most = n.image, next((v for k, v in limit.items() if m.name.startswith(f"{TAG[0]}_{k}")), 512)
            role = {l.to_socket.name for o in n.outputs for l in o.links} | {l.to_node.type for o in n.outputs for l in o.links}
            if "BSDF_PRINCIPLED" not in role or "Base Color" not in role:
                most //= 2  # normals and roughness may be coarser
            if max(im.size) > most:
                k = most / max(im.size)
                im.scale(max(1, round(im.size[0] * k)), max(1, round(im.size[1] * k)))


def stain(key, r, g, b):
    """Dyes the cloth of a model: its colour picture times a colour."""
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.name.startswith(f"{TAG[0]}_{key}") else ():
            if n.type == "TEX_IMAGE" and n.image and any(l.to_socket.name == "Base Color" for o in n.outputs for l in o.links):
                a = np.empty(len(n.image.pixels), np.float32)
                n.image.pixels.foreach_get(a)
                a = a.reshape(-1, 4) * np.array([r, g, b, 1], np.float32)
                n.image.pixels.foreach_set(a.ravel())
                n.image.pack()


def root(name, *obs):
    r = bpy.data.objects.new("p_" + name, None)
    SCENE.collection.objects.link(r)
    o = join(list(obs))
    o.name = name
    o.parent = r
    lo, hi = box(o)
    o.data.calc_loop_triangles()
    print(f"{name:14} {len(o.data.loop_triangles):6} triangles, {len(o.data.materials)} materials, {np.round(lo, 2)} .. {np.round(hi, 2)}")


def finish(out, limit, source):
    """Writes the file; `limit`: longest side of the pictures of each model."""
    for me in [m for d in SRC.values() for m in d.values()]:
        bpy.data.meshes.remove(me)
    pictures(limit)
    # nothing here is glass: drawn as such it would be sorted wrongly and shine through
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.use_nodes else ():
            if n.type == "BSDF_PRINCIPLED":
                for l in list(n.inputs["Alpha"].links):
                    m.node_tree.links.remove(l)
                n.inputs["Alpha"].default_value = 1
    SCENE["frontline"] = {"source": source}
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_apply=True, export_yup=True, export_extras=True, export_cameras=False, export_lights=False, export_animations=False, export_image_format="WEBP", export_image_quality=82)
    print("file", round(os.path.getsize(out) / 1e6, 2), "MB")


def blank(key, mat, *spots):
    """Paints over writing and emblems: each spot (left, top, right, bottom, 0 to 1 of the picture) takes the colours of its own edge."""
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.name.startswith(f"{TAG[0]}_{key}_{mat}"[:40]) else ():
            if n.type != "TEX_IMAGE" or not n.image or not any(l.to_socket.name == "Base Color" for o in n.outputs for l in o.links):
                continue
            w, h = n.image.size
            a = np.empty(w * h * 4, np.float32)
            n.image.pixels.foreach_get(a)
            a = a.reshape(h, w, 4)
            for x0, y0, x1, y1 in spots:
                l, r, b, t = int(x0 * w), int(x1 * w), int((1 - y1) * h), int((1 - y0) * h)
                k = np.linspace(0, 1, r - l)[None, :, None]
                a[b:t, l:r] = a[b:t, l:l + 1] * (1 - k) + a[b:t, r:r + 1] * k
            n.image.pixels.foreach_set(a.ravel())
            n.image.pack()


def dark(key):
    """Its screen is off: somebody else's desktop does not shine out of it."""
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.name.startswith(f"{TAG[0]}_{key}") else ():
            if n.type == "BSDF_PRINCIPLED":
                for l in list(n.inputs["Emission Color"].links):
                    m.node_tree.links.remove(l)
                n.inputs["Emission Strength"].default_value = 0
