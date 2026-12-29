"""
What the generators of a map's own models share: shapes told in the game's coordinates (x, height, z), one mesh per material at the end.

    from shapes import *            # box, tube, upright, disc, mesh, root ...
    materials({"name": fl.mat(...)})
"""
import math

import fl
import bmesh  # noqa: E402  (there once bpy is)
from mathutils import Vector

bpy = fl.bpy
M = {}


def materials(more):
    M.update(more)


DONE = []


def close():
    """Makes one mesh per material of the model begun last."""
    if DONE:
        n = fl.tri_count([q for q in fl.descendants(DONE[-1]) if q.type == "MESH"])
        fl.box_uv and [fl.box_uv(q, 1.0) for q in fl.descendants(DONE[-1]) if q.type == "MESH" and not q.data.uv_layers]
        bpy.context.view_layer.update()
        fl.consolidate(DONE[-1], ())
        print(DONE[-1].name, n, len(fl.descendants(DONE[-1])))


def root(name):
    close()
    DONE.append(fl.empty("p_" + name))
    return DONE[-1]


def b(p):
    """Game to Blender: height is z there, and the game's +z is -y."""
    return (p[0], -p[2], p[1])


def mesh(n, verts, faces, mat, parent, uvs=None, smooth=False, sharp=None, normals=None):
    """`verts` in the game's coordinates, faces counter-clockwise seen from outside there."""
    me = bpy.data.meshes.new(n)
    me.from_pydata([b(v) for v in verts], [], [tuple(f) for f in faces])
    if uvs:
        l = me.uv_layers.new(name="UVMap")
        for p in me.polygons:
            for i in p.loop_indices:
                l.data[i].uv = uvs[me.loops[i].vertex_index]
    o = bpy.data.objects.new(n, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    me.materials.append(M[mat])
    if smooth or sharp or normals:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if sharp:
        fl._auto_smooth(o, sharp)
    if normals:
        me.normals_split_custom_set_from_vertices([Vector(b(v)).normalized() for v in normals])
    return o


def outward(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def tube(n, pts, r, mat, parent, verts=6, r2=None, cap=True):
    """A bent pole through points, getting thinner towards its end."""
    P = [Vector(p) for p in pts]
    k, vs, fs = len(P), [], []
    side = None
    for i, p in enumerate(P):
        d = (P[min(i + 1, k - 1)] - P[max(i - 1, 0)]).normalized()
        a = (side or (Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))))
        a = (a - d * a.dot(d)).normalized()
        side, c = a, d.cross(a)
        q = r + ((r2 if r2 is not None else r) - r) * i / max(1, k - 1)
        for j in range(verts):
            t = 2 * math.pi * j / verts
            vs.append(tuple(p + (a * math.cos(t) + c * math.sin(t)) * q))
    for i in range(k - 1):
        for j in range(verts):
            fs.append((i * verts + j, i * verts + (j + 1) % verts, (i + 1) * verts + (j + 1) % verts, (i + 1) * verts + j))
    if cap:
        fs += [tuple(range(verts)), tuple((k - 1) * verts + j for j in reversed(range(verts)))]
    return outward(mesh(n, vs, fs, mat, parent, sharp=50))


def box(n, c, s, mat, parent, bevel=0.0):
    return fl.box(n, (s[0], s[2], s[1]), b(c), M[mat], parent=parent, bevel=bevel)


def upright(n, r, h, at, mat, parent, verts=20, r2=None, bevel=0.0):
    return fl.cyl(n, r, h, b((at[0], at[1] + h / 2, at[2])), M[mat], axis="Z", verts=verts, parent=parent, r2=r2, bevel=bevel)


def disc(n, r, d, at, mat, parent, axis="z", verts=20, r2=None, bevel=0.0):
    """A drum along one of the game's axes, its middle at `at`."""
    return fl.cyl(n, r, d, b(at), M[mat], axis={"x": "X", "z": "Y", "y": "Z"}[axis], verts=verts, parent=parent, r2=r2, bevel=bevel)


def wheel(n, at, r, mat, parent, normal="z", spokes=4, thick=0.02):
    """A hand wheel, seen along `normal`."""
    p = lambda t, q: (at[0] + q * math.cos(t), at[1] + q * math.sin(t), at[2]) if normal == "z" else (at[0], at[1] + q * math.sin(t), at[2] + q * math.cos(t))  # noqa: E731
    tube(n, [p(2 * math.pi * j / 20, r) for j in range(21)], thick, mat, parent, 6, cap=False)
    for j in range(spokes):
        t = math.pi * 2 / spokes * j + 0.4
        tube(f"{n}s{j}", [p(t, 0.01), p(t, r)], thick * 0.7, mat, parent, 5)
    disc(n + "h", r * 0.2, thick * 3, at, mat, parent, normal, 10)


def painted():
    """Materials named like the game's own surfaces (materialTable.ts, prop_*), laid on there in metres."""
    return {k: fl.mat(k, c, rough=0.5) for k, c in dict(steel="#5a6064", dark="#41464a", yellow="#c08f27", orange="#b9501f", red="#8c2a22", blue="#2a4d74", green="#3a573f", white="#cfcfc8", tank="#4a4e51", rust="#6b3a26", wood="#7a5c3c").items()}


def finish(out, source):
    close()
    print("total", fl.tri_count(), fl.export_glb(out, {"source": source}))
