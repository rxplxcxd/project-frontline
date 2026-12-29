"""
Twigs full of leaves as pictures, for the crowns of lagoon.py: four of them on one page, modelled leaf by leaf and looked at from above.

  leaves.webp    colour, and where there is none
  leaves_n.webp  how they lie (normals, +y up)

    mangrove, mangrove       glossy, 9 cm, in rosettes at the ends of their twigs
    sea grape, sea grape     round, 16 cm, red ribs, some of them old

    python -I blender/generators/leafcards.py blender/textures/lagoon
"""
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy import ndimage

OUT, SIDE = sys.argv[1], 512  # of one twig
mesh_v, mesh_f, mesh_c = [], [], []


def leaf(at, way, up, long, wide, round_, col, rib, q, bend):
    """A leaf from `at` along `way`, `up` the side one sees; folded along its rib, its tip hanging."""
    a = Vector(way).normalized()
    s = a.cross(Vector(up)).normalized()
    n = s.cross(a).normalized()
    if n.z < 0: n, s = -n, -s
    N, K, k0 = 16, 12, len(mesh_v)
    tone, turn = q.uniform(0.78, 1.18), q.uniform(-0.15, 0.15)
    for i in range(N + 1):
        t = i / N
        w = (math.sin(math.pi * t ** (0.86 if round_ else 0.9)) ** (0.5 if round_ else 0.8)) * wide / 2 if 0 < i < N else 0.0008
        if round_ and t < 0.12: w = max(w, wide * 0.18 * (t / 0.12) ** 0.5)
        for j in range(K + 1):
            u = j / K * 2 - 1
            u = math.copysign(abs(u) ** 1.7, u)  # (closer together at the rib)
            wave = 0.035 * wide * math.sin(t * 9 + u * 2 + turn * 20)
            p = Vector(at) + a * long * t + s * (u * w) + n * (abs(u) * w * 0.32 - bend * long * t * t + wave * abs(u))
            mesh_v.append(tuple(p))
            # ribs: one along it, others off to both sides
            side = abs(((t - abs(u) * 0.16) * (7 if round_ else 11)) % 1 - 0.5) * 2
            vein = max(max(0.0, 1 - abs(u) * w / (0.0026 if round_ else 0.0013)), 0.35 * max(0.0, (side - 0.82) / 0.18))
            edge = 0.9 + 0.1 * (1 - abs(u))
            c = [x * tone * edge * (1 + 0.12 * math.sin(t * 5 + turn * 30)) for x in col]
            mesh_c.append(tuple(x * (1 - vein) + y * vein for x, y in zip(c, rib)))
    for i in range(N):
        for j in range(K):
            v = k0 + i * (K + 1) + j
            mesh_f.append((v, v + 1, v + K + 2, v + K + 1))


def twig(pts, r, col):
    P = [Vector(p) for p in pts]
    for a, b_ in zip(P, P[1:]):
        d = (b_ - a).normalized()
        s = d.cross(Vector((0, 0, 1))).normalized()
        k0 = len(mesh_v)
        for p in (a, b_):
            for j in range(6):
                t = 2 * math.pi * j / 6
                mesh_v.append(tuple(p + (s * math.cos(t) + s.cross(d) * math.sin(t)) * r))
                mesh_c.append(col)
        for j in range(6): mesh_f.append((k0 + j, k0 + (j + 1) % 6, k0 + 6 + (j + 1) % 6, k0 + 6 + j))


def mangrove(o, q):
    """Cell of 0.8 m: a branch that forks, a rosette at every end."""
    ends = []
    for i in range(420):
        a = q.uniform(-1.3, 1.3) + math.pi / 2
        far = q.uniform(0.1, 0.72)
        e = Vector((math.cos(a) * far * 0.72, -0.36 + math.sin(a) * far, q.uniform(-0.02, 0.16)))
        if len(ends) > 34 or abs(e.x) > 0.31 or e.y > 0.31 or any((e.xy - w.xy).length < 0.085 for w in ends): continue
        ends.append(e)
        twig([o + Vector((0, -0.4, 0)), o + Vector((e.x * 0.45, -0.3 + (e.y + 0.3) * 0.5, e.z * 0.4)), o + e], 0.0035, (0.17, 0.12, 0.06))
    for e in ends:
        g = q.uniform(0, 1)
        col = (0.075 + 0.07 * g, 0.16 + 0.085 * g, 0.03 + 0.012 * g) if q.random() > 0.07 else (0.42, 0.33, 0.06)
        for i in range(9):
            t, inner = 2 * math.pi * i * 0.382 + g * 6, i / 9
            up = 0.25 + inner * 0.75
            w = Vector((math.cos(t), math.sin(t), up))
            leaf(o + e + Vector((0, 0, inner * 0.02)), w, (0, 0, 1), q.uniform(0.075, 0.1) * (1 - 0.3 * inner), q.uniform(0.036, 0.045) * (1 - 0.25 * inner), False, col, (0.24, 0.3, 0.1), q, 0.18)


def grape(o, q):
    """Cell of 1.0 m: three shoots, big round leaves to both sides."""
    for i in range(6):
        a = math.pi / 2 + (i - 2.5) * 0.4 + q.uniform(-0.08, 0.08)
        d, z = Vector((math.cos(a), math.sin(a), 0)), q.uniform(0, 0.12)
        far = min(0.8, 0.4 / max(0.01, abs(d.x)))
        twig([o + Vector((0, -0.5, 0)), o + Vector((0, -0.5, z)) + d * far], 0.006, (0.26, 0.16, 0.09))
        n = int(far / 0.075)
        for k in range(1, n):
            p, side = Vector((0, -0.5, z)) + d * (far * k / n), 1 if k % 2 else -1
            w = Matrix.Rotation(side * q.uniform(0.7, 1.2), 3, "Z") @ d
            p += w * 0.02
            if abs(p.x + w.x * 0.16) > 0.48 or not -0.46 < p.y + w.y * 0.16 < 0.48: continue
            g, old = q.uniform(0, 1), q.random()
            col = (0.11 + 0.07 * g, 0.2 + 0.07 * g, 0.055 + 0.02 * g) if old > 0.12 else (0.36, 0.2, 0.05) if old > 0.05 else (0.36, 0.09, 0.05)
            s = q.uniform(0.12, 0.175)
            leaf(o + p + Vector((0, 0, 0.004 * k)), w + Vector((0, 0, q.uniform(0.05, 0.5))), (q.uniform(-0.3, 0.3), q.uniform(-0.3, 0.3), 1), s, s * 1.12, True, col, (0.4, 0.2, 0.12), q, 0.12)


bpy.ops.wm.read_factory_settings(use_empty=True)
cells = [(mangrove, 0.8, 3), (mangrove, 0.8, 8), (grape, 1.0, 5), (grape, 1.0, 12)]
sc = bpy.context.scene
sc.render.engine, sc.cycles.samples, sc.cycles.use_denoising = "CYCLES", 24, False
sc.render.resolution_x = sc.render.resolution_y = SIDE
sc.render.film_transparent = True
sc.view_settings.view_transform = "Raw"
sc.render.image_settings.file_format, sc.render.image_settings.color_mode, sc.render.image_settings.color_depth = "PNG", "RGBA", "16"
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
cam.data.type, cam.location, sc.camera = "ORTHO", (0, 0, 3), cam
page_c, page_n = np.zeros((SIDE * 2, SIDE * 2, 4), np.float32), np.zeros((SIDE * 2, SIDE * 2, 3), np.float32)
for i, (make, size, seed) in enumerate(cells):
    mesh_v.clear(), mesh_f.clear(), mesh_c.clear()
    make(Vector((0, 0, 0)), random.Random(seed))
    me = bpy.data.meshes.new("leaves")
    me.from_pydata(mesh_v, [], mesh_f)
    me.shade_smooth()
    at = me.color_attributes.new("c", "FLOAT_COLOR", "POINT")
    at.data.foreach_set("color", np.c_[np.array(mesh_c, np.float32), np.ones(len(mesh_c), np.float32)].ravel())
    o = bpy.data.objects.new("leaves", me)
    sc.collection.objects.link(o)
    cam.data.ortho_scale = size
    got = []
    for what in ("colour", "normal"):
        m = bpy.data.materials.new(what)
        m.use_nodes = True
        t = m.node_tree
        t.nodes.clear()
        e, out = t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial")
        t.links.new(e.outputs[0], out.inputs[0])
        if what == "colour":
            a, ao, mul = t.nodes.new("ShaderNodeVertexColor"), t.nodes.new("ShaderNodeAmbientOcclusion"), t.nodes.new("ShaderNodeMixRGB")
            a.layer_name, ao.inputs["Distance"].default_value, mul.blend_type, mul.inputs[0].default_value = "c", 0.1, "MULTIPLY", 0.8
            t.links.new(a.outputs[0], mul.inputs[1]), t.links.new(ao.outputs["Color"], mul.inputs[2]), t.links.new(mul.outputs[0], e.inputs[0])
        else:
            g, k = t.nodes.new("ShaderNodeNewGeometry"), t.nodes.new("ShaderNodeVectorMath")
            k.operation = "MULTIPLY_ADD"
            k.inputs[1].default_value = k.inputs[2].default_value = (0.5, 0.5, 0.5)
            t.links.new(g.outputs["Normal"], k.inputs[0]), t.links.new(k.outputs[0], e.inputs[0])
        me.materials.clear()
        me.materials.append(m)
        f = os.path.join(bpy.app.tempdir, what + ".png")
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f)
        im.colorspace_settings.name = "Non-Color"
        got.append(np.array(im.pixels[:], np.float32).reshape(SIDE, SIDE, 4)[::-1])
        bpy.data.images.remove(im)
    bpy.data.objects.remove(o)
    c, n = got
    y, x = (i // 2) * SIDE, (i % 2) * SIDE
    # colours run on under the edge, so that nothing dark shows round a leaf from afar
    near = ndimage.distance_transform_edt(c[..., 3] < 0.6, return_distances=False, return_indices=True)
    page_c[y:y + SIDE, x:x + SIDE, :3] = np.where(c[..., 3:] > 0.6, c[..., :3] / np.maximum(c[..., 3:], 0.01), c[near[0], near[1], :3])
    page_c[y:y + SIDE, x:x + SIDE, 3] = c[..., 3]
    page_n[y:y + SIDE, x:x + SIDE] = n[near[0], near[1], :3]
    print(make.__name__, len(mesh_f), "faces, covered", round(float((c[..., 3] > 0.5).mean()), 2))
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-6) ** (1 / 2.4) - 0.055)  # noqa: E731
u8 = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)  # noqa: E731
os.makedirs(OUT, exist_ok=True)
Image.fromarray(np.dstack([u8(srgb(page_c[..., :3])), u8(page_c[..., 3])]), "RGBA").save(os.path.join(OUT, "leaves.webp"), quality=86, method=6, exact=True)
Image.fromarray(u8(page_n)).save(os.path.join(OUT, "leaves_n.webp"), quality=84, method=6)
