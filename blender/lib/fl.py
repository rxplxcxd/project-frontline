"""
PROJECT: FRONTLINE — headless Blender helper library.

Conventions
-----------
* Units are metres.
* Forward of every asset is Blender -Y (becomes +Z in Babylon after the glTF
  right->left handed conversion). Up is +Z (becomes +Y).
* Blender +X becomes Babylon -X, so "right side" details go on Blender -X.
* Materials are named `mat_<slot>`; the client re-tints slots at runtime.
"""
import math
import os

import bpy  # noqa: I001  (must be imported before addon_utils / bmesh)
import addon_utils
import bmesh
from mathutils import Matrix, Vector  # noqa: F401

addon_utils.enable("io_scene_gltf2", default_set=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


_mats = {}


def mat(name, color, rough=0.6, metal=0.0, emission=None, emission_strength=1.0, alpha=1.0):
    """Principled material, cached by name. color: hex string or rgb tuple 0..1."""
    key = "mat_" + name
    m = bpy.data.materials.get(key)
    if m:
        return m
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    rgb = hex_rgb(color) if isinstance(color, str) else color
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emission:
        e = hex_rgb(emission) if isinstance(emission, str) else emission
        bsdf.inputs["Emission Color"].default_value = (*e, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    return m


def hex_rgb(h):
    h = h.lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    # convert sRGB -> linear for Blender's base color input
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def _link(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def _mesh_obj(name, bm, material, parent=None, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    if material is not None:
        obj.data.materials.append(material)
    return _link(obj, parent)


def empty(name, loc=(0, 0, 0), parent=None, rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    e.location = loc
    e.rotation_euler = rot
    return _link(e, parent)


def box(name, size, loc=(0, 0, 0), material=None, bevel=0.0, parent=None, rot=(0, 0, 0), segments=1, taper=None):
    """Axis-aligned box (size x,y,z) centred at loc. Optional bevel applied.
    taper: (sx, sz) scale of the -Y end face (for wedge shapes)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
        if taper and v.co.y < 0:
            v.co.x *= taper[0]
            v.co.z *= taper[1]
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments, affect="EDGES", profile=0.5)
    obj = _mesh_obj(name, bm, material, parent)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def cyl(name, r, depth, loc=(0, 0, 0), material=None, axis="Y", verts=16, parent=None, r2=None, bevel=0.0, rot=None, smooth=True):
    """Cylinder (optionally tapered to r2) along an axis."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=verts, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    if bevel > 0:
        rim = [e for e in bm.edges if len(e.link_faces) == 2 and abs(e.verts[0].co.z) > depth / 2 - 1e-4 and abs(e.verts[1].co.z) > depth / 2 - 1e-4]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=2, affect="EDGES", profile=0.5)
    obj = _mesh_obj(name, bm, material, parent, smooth=smooth)
    if axis == "Y":
        obj.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == "X":
        obj.rotation_euler = (0, math.pi / 2, 0)
    if rot is not None:
        obj.rotation_euler = rot
    obj.location = loc
    _auto_smooth(obj)
    return obj


def sphere(name, r, loc=(0, 0, 0), material=None, scale=(1, 1, 1), segs=16, rings=10, parent=None, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co.x *= scale[0]
        v.co.y *= scale[1]
        v.co.z *= scale[2]
    obj = _mesh_obj(name, bm, material, parent, smooth=True)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def torus(name, major, minor, loc=(0, 0, 0), material=None, parent=None, rot=(0, 0, 0), seg=24, mseg=10):
    bm = bmesh.new()
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(mseg):
            b = 2 * math.pi * j / mseg
            x = (major + minor * math.cos(b)) * math.cos(a)
            y = (major + minor * math.cos(b)) * math.sin(a)
            z = minor * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        verts.append(ring)
    for i in range(seg):
        for j in range(mseg):
            a = verts[i][j]
            b = verts[(i + 1) % seg][j]
            c = verts[(i + 1) % seg][(j + 1) % mseg]
            d = verts[i][(j + 1) % mseg]
            bm.faces.new((a, b, c, d))
    obj = _mesh_obj(name, bm, material, parent, smooth=True)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def loft(name, rings, material=None, verts=12, parent=None, loc=(0, 0, 0), smooth=True, cap=True, shape=None):
    """Lofted tube along +Z through rings [(z, rx, ry, (ox, oy))...].
    shape(angle)-> radius multiplier for non-elliptic cross sections."""
    bm = bmesh.new()
    loops = []
    for ring in rings:
        z, rx, ry = ring[0], ring[1], ring[2]
        off = ring[3] if len(ring) > 3 else (0, 0)
        loop = []
        for i in range(verts):
            a = 2 * math.pi * i / verts
            k = shape(a) if shape else 1.0
            loop.append(bm.verts.new((off[0] + math.cos(a) * rx * k, off[1] + math.sin(a) * ry * k, z)))
        loops.append(loop)
    for r in range(len(loops) - 1):
        for i in range(verts):
            a = loops[r][i]
            b = loops[r][(i + 1) % verts]
            c = loops[r + 1][(i + 1) % verts]
            d = loops[r + 1][i]
            bm.faces.new((a, b, c, d))
    if cap:
        bm.faces.new(list(reversed(loops[0])))
        bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = _mesh_obj(name, bm, material, parent, smooth=smooth)
    obj.location = loc
    _auto_smooth(obj)
    return obj


def _auto_smooth(obj, angle=40):
    """Mark sharp edges by angle (glTF exports split normals)."""
    try:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
        obj.select_set(False)
    except Exception:
        pass


def subdivide(obj, levels=1):
    m = obj.modifiers.new("subsurf", "SUBSURF")
    m.levels = levels
    m.render_levels = levels
    apply_mods(obj)
    for p in obj.data.polygons:
        p.use_smooth = True


def apply_mods(obj):
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception:
            obj.modifiers.remove(m)


def join(objs, name):
    """Joins meshes into the first object, keeps its parent."""
    objs = [o for o in objs if o is not None]
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    return o


def tri_count(objs=None):
    n = 0
    for o in objs or bpy.context.scene.objects:
        if o.type == "MESH":
            for p in o.data.polygons:
                n += len(p.vertices) - 2
    return n


def export_glb(path, extras=None):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if extras:
        bpy.context.scene["frontline"] = extras
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    return os.path.getsize(path)


def box_uv(obj, scale=1.0):
    """Cube projection UVs so tiled textures map sensibly."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            co = obj.matrix_world @ l.vert.co if False else l.vert.co
            if ax == 0:
                l[uv].uv = (co.y * scale, co.z * scale)
            elif ax == 1:
                l[uv].uv = (co.x * scale, co.z * scale)
            else:
                l[uv].uv = (co.x * scale, co.y * scale)
    bm.to_mesh(me)
    bm.free()


def finalize(root_objs=None):
    """Add box UVs to every mesh lacking UVs."""
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and not o.data.uv_layers:
            box_uv(o, 1.0)


def descendants(obj):
    out = []
    for c in obj.children:
        out.append(c)
        out.extend(descendants(c))
    return out


def consolidate(root, keep=("mag", "bolt", "scope")):
    """Merge static meshes under root by material to cut draw calls.
    Nodes named in `keep` stay separate (with their own subtree merged into them)."""
    kept = [o for o in descendants(root) if o.name.split(".")[0] in keep]
    kept_sub = set()
    for k in kept:
        sub = [d for d in descendants(k) if d.type == "MESH"]
        for d in descendants(k):
            kept_sub.add(d.name)
        if k.type == "MESH" and sub:
            join([k] + sub, k.name)
        elif k.type == "EMPTY" and sub:
            # merge subtree meshes by material, keep under the empty
            groups = {}
            for d in sub:
                key = d.data.materials[0].name if d.data.materials else "none"
                groups.setdefault(key, []).append(d)
            for key, objs in groups.items():
                j = join(objs, k.name + "_" + key)
                j.parent = k
    groups = {}
    for o in descendants(root):
        if o.type != "MESH" or o.name in kept_sub or o in kept:
            continue
        key = o.data.materials[0].name if o.data.materials else "none"
        groups.setdefault(key, []).append(o)
    for key, objs in groups.items():
        # bake into root space: join keeps the active object's parent
        objs.sort(key=lambda o: 0 if o.parent == root else 1)
        j = join(objs, "body_" + key.replace("mat_", ""))
        if j.parent != root:
            mw = j.matrix_world.copy()
            j.parent = root
            j.matrix_world = mw
