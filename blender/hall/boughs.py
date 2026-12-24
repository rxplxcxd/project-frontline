"""
Fir boughs for the season's decorations: single scanned twigs (Poly Haven, fir_sapling_medium, CC0) set
along a stem as thick as on a tree from the market, taken from above into one picture with an outline.

  python blender/hall/boughs.py <out dir>

Writes bough_col.png (with alpha), bough_nor.png and bough_orm.png, four fields side by side and above each other:
two long boughs, the crown of a tree, and a short thick piece for wreaths and garlands.
"""
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
TWIGS = os.path.join(HERE, '..', '..', '.asset-cache', 'polyhaven__fir_sapling_medium', 'textures', 'fir_sapling_medium_twigs_')
#        box in the sheet (thousandths, from the top left), foot of the stem
SHEET = {'a': ((190, 40, 430, 314), (305, 312)), 'b': ((650, 38, 940, 372), (808, 369)), 'c': ((304, 398, 642, 778), (483, 775)), 'd': ((632, 450, 960, 832), (790, 829)),
         'e': ((494, 256, 634, 401), (540, 399)), 'f': ((384, 286, 464, 381), (433, 379)), 'g': ((536, 96, 592, 231), (558, 229))}
REAL = .92                      # metres the whole sheet is wide
SIDE = 1024
#        field, metres across, foot of the bough in it (shares of the field)
FIELDS = {'long_a': ((0, 0), 1.34, (.5, .02)), 'long_b': ((1, 0), 1.34, (.5, .02)), 'crown': ((0, 1), 1.0, (.5, .5)), 'short': ((1, 1), .62, (.5, .03))}


def material():
    m = bpy.data.materials.new('twig')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    N = t.nodes.new
    pic = lambda f, raw: (setattr(q := N('ShaderNodeTexImage'), 'image', bpy.data.images.load(os.path.abspath(TWIGS + f))), setattr(q.image.colorspace_settings, 'name', 'Non-Color' if raw else 'sRGB'), q)[2]
    col, alp, nor = pic('diff_2k.png', 0), pic('alpha_2k.png', 1), pic('nor_gl_2k.png', 1)
    # a piece of the thick branch reaches into the box of one twig
    w = alp.image.size[0]
    v = np.empty(w * w * 4, np.float32)
    alp.image.pixels.foreach_get(v)
    v = v.reshape(w, w, 4)
    v[int(w * .2):int(w * .3), int(w * .886):] = 0
    alp.image.pixels.foreach_set(v.ravel())
    out, mix, clear, shine = N('ShaderNodeOutputMaterial'), N('ShaderNodeMixShader'), N('ShaderNodeBsdfTransparent'), N('ShaderNodeEmission')
    bump, geo, view = N('ShaderNodeNormalMap'), N('ShaderNodeNewGeometry'), N('ShaderNodeVectorTransform')
    ao = N('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value = .09
    ao.samples = 8
    t.links.new(nor.outputs[0], bump.inputs['Color'])
    t.links.new(bump.outputs[0], view.inputs[0])
    view.vector_type, view.convert_from, view.convert_to = 'NORMAL', 'WORLD', 'CAMERA'
    half = N('ShaderNodeVectorMath')
    half.operation = 'MULTIPLY_ADD'
    half.inputs[1].default_value = half.inputs[2].default_value = (.5, .5, .5)
    t.links.new(view.outputs[0], half.inputs[0])
    edge = N('ShaderNodeMath')
    edge.operation = 'GREATER_THAN'
    edge.inputs[1].default_value = .35
    t.links.new(alp.outputs[0], edge.inputs[0])
    t.links.new(edge.outputs[0], mix.inputs[0])
    t.links.new(clear.outputs[0], mix.inputs[1])
    t.links.new(shine.outputs[0], mix.inputs[2])
    t.links.new(mix.outputs[0], out.inputs[0])

    def show(what):
        t.links.new({'col': col.outputs[0], 'nor': half.outputs[0], 'ao': ao.outputs[1]}[what], shine.inputs[0])
    return m, show


def twig(me, kind, at, turn, size, tilt, roll, z):
    """One twig: a sheet bent a little over its length. `turn`: degrees from the direction of the stem."""
    (x0, y0, x1, y1), (fx, fy) = SHEET[kind]
    M = Matrix.Translation((*at, z)) @ Matrix.Rotation(math.radians(-turn), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'X') @ Matrix.Rotation(math.radians(roll), 4, 'Y')
    k = REAL / 1000 * size
    n = 4
    for i in range(n):
        q = []
        for u, v in ((0, i), (1, i), (1, i + 1), (0, i + 1)):
            px, py = x0 + (x1 - x0) * u, y1 + (y0 - y1) * v / n
            w = v / n
            p = M @ Vector(((px - fx) * k, (fy - py) * k, -.05 * size * w * w))
            q.append(((p.x, p.y, p.z), (px / 1000, 1 - py / 1000)))
        me.append(q)


def bough(rnd, L, width, dense):
    """A stem along +y with twigs on both sides and on top."""
    me = []
    n = int(L / dense)
    for i in range(n):
        s = i / n                       # 0 at the trunk
        y = .02 + s * L * .86
        x = .03 * math.sin(s * 4.2 + rnd.uniform(-.3, .3))
        reach = width * (1 - .62 * s ** 1.5) * min(1, .5 + s * 2.6)
        for side in (-1, 1):
            k = rnd.choice('bcdca')
            long = (SHEET[k][1][1] - SHEET[k][0][1]) * REAL / 1000
            twig(me, k, (x, y), side * rnd.uniform(38, 62) * (1 - .3 * s), reach / long * rnd.uniform(.82, 1.08), rnd.uniform(-14, 6), rnd.uniform(-24, 24), rnd.uniform(-.035, .01))
        # what stands up and forward from the stem
        k = rnd.choice('egae')
        twig(me, k, (x, y), rnd.uniform(-30, 30), rnd.uniform(.8, 1.15), rnd.uniform(4, 24), rnd.uniform(-40, 40), rnd.uniform(.01, .045))
    twig(me, 'c', (0, .02 + L * .74), rnd.uniform(-5, 5), L * .28 / .345, -4, 0, .02)
    twig(me, 'd', (.01, .02 + L * .66), rnd.uniform(-12, 12), L * .3 / .35, -2, 8, .0)
    return me


def crown(rnd):
    """Looking down on the last whorls of a tree."""
    me = []
    for ring, (n, r, z) in enumerate(((9, .47, 0), (9, .4, .05), (7, .3, .1), (6, .18, .15))):
        for i in range(n):
            a = 360 / n * i + ring * 23 + rnd.uniform(-9, 9)
            k = rnd.choice('bcd')
            long = (SHEET[k][1][1] - SHEET[k][0][1]) * REAL / 1000
            twig(me, k, (0, 0), a, r / long * rnd.uniform(.9, 1.06), rnd.uniform(-12, 0), rnd.uniform(-15, 15), z)
    return me


def field(name, me):
    (fx, fy), wide, (ax, ay) = FIELDS[name]
    m = bpy.data.meshes.new(name)
    co = [c for q in me for c, _ in q]
    m.from_pydata(co, [], [tuple(range(i * 4, i * 4 + 4)) for i in range(len(me))])
    uv = m.uv_layers.new(name='uv')
    for i, (_, t) in enumerate(v for q in me for v in q):
        uv.data[i].uv = t
    ob = bpy.data.objects.new(name, m)
    s = 1 / wide
    ob.matrix_world = Matrix.Translation((fx + ax, fy + ay, 0)) @ Matrix.Diagonal((s, s, s, 1))
    bpy.context.scene.collection.objects.link(ob)
    return ob


def main(out):
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.use_denoising = False
    sc.cycles.transparent_max_bounces = 64
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Raw'
    sc.render.resolution_x = sc.render.resolution_y = SIDE
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    m, show = material()
    r = random.Random(24)
    for name, me in (('long_a', bough(r, 1.28, .40, .075)), ('long_b', bough(r, 1.28, .36, .07)), ('crown', crown(r)), ('short', bough(r, .58, .26, .05))):
        field(name, me).data.materials.append(m)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type, cam.data.ortho_scale = 'ORTHO', 2
    cam.location = (1, 1, 5)
    sc.collection.objects.link(cam)
    sc.camera = cam
    got = {}
    for what, spp in (('col', 48), ('nor', 32), ('ao', 32)):
        show(what)
        sc.cycles.samples = spp
        sc.render.filepath = os.path.join(out, what + '.exr')
        bpy.ops.render.render(write_still=True)
        i = bpy.data.images.load(sc.render.filepath, check_existing=False)
        i.colorspace_settings.name = 'Non-Color'
        a = np.empty(SIDE * SIDE * 4, np.float32)
        i.pixels.foreach_get(a)
        got[what] = a.reshape(SIDE, SIDE, 4)[::-1]
        os.remove(sc.render.filepath)
    A = got['col'][..., 3:]
    # specks that hang in the air
    from scipy.ndimage import label
    half = SIDE // 2
    for y in (0, half):
        for x in (0, half):
            q = A[y:y + half, x:x + half, 0]
            l, n = label(q > .08)
            if n > 1:
                q[l != 1 + np.argmax(np.bincount(l.ravel())[1:])] = 0
    # what is seen through gaps keeps the colour of the needles beside it, so that no edge gets dark or bright
    from scipy.ndimage import distance_transform_edt, gaussian_filter
    i = distance_transform_edt(A[..., 0] < .5, return_distances=False, return_indices=True)
    fill = lambda v: v[tuple(i)]
    un = lambda v: v[..., :3] / np.maximum(v[..., 3:], 1e-4)
    col, nor, ao = fill(un(got['col'])), fill(un(got['nor'])) * 2 - 1, fill(un(got['ao']))[..., :1]
    nor[..., 2] = np.maximum(nor[..., 2], .15)
    nor /= np.linalg.norm(nor, axis=-1, keepdims=True)
    s = np.clip(col, 0, 1)
    s = np.where(s <= .0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - .055)
    b = lambda v: np.round(np.clip(v, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(b(np.concatenate([s, A], -1))).save(os.path.join(out, 'bough_col.png'))
    Image.fromarray(b(nor * .5 + .5)).save(os.path.join(out, 'bough_nor.png'))
    q = np.clip(ao * 1.05, 0, 1)
    Image.fromarray(b(np.concatenate([q, np.full_like(q, .62), np.zeros_like(q)], -1))).save(os.path.join(out, 'bough_orm.png'))
    print('boughs: covered', [round(float((A[(1 - y) * SIDE // 2:(2 - y) * SIDE // 2, x * SIDE // 2:(x + 1) * SIDE // 2] > .5).mean()), 2) for (x, y), _, _ in FIELDS.values()])


if __name__ == '__main__':
    main(sys.argv[1])
