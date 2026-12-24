"""
Small things on the desks that no free model did well enough: keyboard, mouse, desk telephone, mug.

    python blender/hall/own.py [out dir]

Writes <cache>/own__hall/<name>.glb, metres, front towards +z like every model of the hall (models.json,
`own:<name>`), each with one small picture: letters on the keys, scuffed plastic, chipped enamel.
"""
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fonts

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../../.asset-cache/own__hall')
FONTS = fonts.folder()
os.makedirs(OUT, exist_ok=True)
S = 512
rng = np.random.default_rng(7)


def font(size, weight='600'):
    for f in sorted(os.listdir(FONTS)):
        if weight in f and f.endswith('.ttf'):
            return ImageFont.truetype(os.path.join(FONTS, f), size)
    return ImageFont.load_default()


class Sheet:
    """One picture for a thing: patches of plastic, enamel and glass, and what is written on it."""

    def __init__(self, base):
        self.im = Image.new('RGB', (S, S), base)
        self.d = ImageDraw.Draw(self.im)
        self.rough = Image.new('L', (S, S), 150)
        self.r = ImageDraw.Draw(self.rough)

    def patch(self, box, col, rough=150):
        self.d.rectangle(box, fill=col)
        self.r.rectangle(box, fill=rough)

    def save(self, name):
        a = np.asarray(self.im).astype(np.float32)
        # hands and years: broad unevenness, fine grain, a few light scuffs
        wide = np.asarray(Image.fromarray((rng.random((12, 12)) * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC)).astype(np.float32) / 255 - .5
        a = a * (1 + wide[..., None] * .22) + rng.normal(0, 2.2, (S, S, 1))
        im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(im, 'RGBA')
        for _ in range(60):
            x, y = rng.integers(0, S, 2)
            t = rng.random() * math.tau
            n = 3 + rng.random() * 12
            d.line((x, y, x + math.cos(t) * n, y + math.sin(t) * n), fill=(225, 220, 208, int(12 + rng.random() * 26)), width=1)
        col, orm = os.path.join(OUT, f'{name}_col.png'), os.path.join(OUT, f'{name}_orm.png')
        im.save(col)
        r = np.asarray(self.rough.filter(ImageFilter.GaussianBlur(1))).astype(np.float32) + wide * 40
        o = np.zeros((S, S, 3), np.uint8)
        o[..., 0] = 255
        o[..., 1] = np.clip(r, 20, 255)
        Image.fromarray(o).save(orm)
        return col, orm


class Thing:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')

    def paint(self, faces, box):
        """Lays faces flat into a box of the picture: each by its own two longest directions."""
        x0, y0, x1, y1 = [v / S for v in box]
        for f in faces:
            n = f.normal
            a = np.array((1, 0, 0)) if abs(n.x) < .9 else np.array((0, 1, 0))
            b = np.cross(np.array(n), a)
            P = [(np.dot(np.array(l.vert.co), a), np.dot(np.array(l.vert.co), b)) for l in f.loops]
            lo, hi = np.min(P, 0), np.max(P, 0)
            for l, p in zip(f.loops, P):
                s = (np.array(p) - lo) / np.maximum(hi - lo, 1e-6)
                l[self.uv].uv = (x0 + (x1 - x0) * (.1 + .8 * s[0]), 1 - (y0 + (y1 - y0) * (.1 + .8 * s[1])))

    def exact(self, face, box, up=(0, 1, 0)):
        """The picture's box exactly on a face, its head towards `up`."""
        x0, y0, x1, y1 = [v / S for v in box]
        n, u = np.array(face.normal), np.array(up, float)
        u = u - n * np.dot(u, n)
        u /= np.linalg.norm(u)
        r = np.cross(u, n)
        P = [(np.dot(np.array(l.vert.co), r), np.dot(np.array(l.vert.co), u)) for l in face.loops]
        lo, hi = np.min(P, 0), np.max(P, 0)
        for l, p in zip(face.loops, P):
            s = (np.array(p) - lo) / np.maximum(hi - lo, 1e-6)
            l[self.uv].uv = (x0 + (x1 - x0) * s[0], 1 - (y1 + (y0 - y1) * s[1]))

    def hull(self, bottom, top, cap=False):
        """A block between two outlines with the same number of corners; returns (top, sides)."""
        a, b = [self.bm.verts.new(p) for p in bottom], [self.bm.verts.new(p) for p in top]
        n = len(a)
        t = self.bm.faces.new(b)
        sides = [self.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
        if cap:
            sides.append(self.bm.faces.new(a[::-1]))
        self.bm.normal_update()
        return t, sides

    def bevel(self, faces, w, seg=2):
        e = {e for f in faces for e in f.edges}
        r = bmesh.ops.bevel(self.bm, geom=list(e), offset=w, segments=seg, profile=.6, affect='EDGES', clamp_overlap=True)
        self.bm.normal_update()
        return r['faces']

    def write(self, sheet, sharp=38):
        col, orm = sheet.save(self.name)
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces[:])
        self.bm.to_mesh(me)
        o = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(o)
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(sharp))
        m = bpy.data.materials.new(self.name)
        m.use_nodes = True
        t, b = m.node_tree, m.node_tree.nodes['Principled BSDF']
        c = t.nodes.new('ShaderNodeTexImage')
        c.image = bpy.data.images.load(col)
        t.links.new(c.outputs[0], b.inputs['Base Color'])
        r = t.nodes.new('ShaderNodeTexImage')
        r.image = bpy.data.images.load(orm)
        r.image.colorspace_settings.name = 'Non-Color'
        s = t.nodes.new('ShaderNodeSeparateColor')
        t.links.new(r.outputs[0], s.inputs[0])
        t.links.new(s.outputs[1], b.inputs['Roughness'])
        t.links.new(s.outputs[2], b.inputs['Metallic'])
        me.materials.append(m)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f'{self.name}.glb'), use_selection=True, export_yup=True)
        print(self.name, len(me.polygons), 'triangles')


# Blender: x to the right, y away from who sits there, z up; the front looks to -y, which becomes +z in the file.
def ring(x0, y0, x1, y1, z0, z1=None, r=0., n=3):
    """Rectangle with round corners, anticlockwise from above; z may rise from the front to the back."""
    z1 = z0 if z1 is None else z1
    pts = []
    for cx, cy, a in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for i in range(n if r else 1):
            t = math.radians(a + (90 * i / (n - 1) if r else 45))
            pts.append((cx + r * math.cos(t), cy + r * math.sin(t)) if r else (cx, cy))
    return [(x, y, z0 + (z1 - z0) * (y - y0) / (y1 - y0)) for x, y in pts]


def keyboard():
    U = .01905
    rows = [
        (0, [('Esc', 0, 1)] + [(f'F{i + 1}', 2 + i + (i // 4) * .5, 1) for i in range(12)] + [('Prt', 15.25, 1), ('Scr', 16.25, 1), ('Brk', 17.25, 1)]),
        (1.3, [(c, i, 1) for i, c in enumerate('`1234567890-=')] + [('Back', 13, 2), ('Ins', 15.25, 1), ('Hom', 16.25, 1), ('PgU', 17.25, 1)]),
        (2.3, [('Tab', 0, 1.5)] + [(c, 1.5 + i, 1) for i, c in enumerate('QWERTYUIOP[]')] + [('\\', 13.5, 1.5), ('Del', 15.25, 1), ('End', 16.25, 1), ('PgD', 17.25, 1)]),
        (3.3, [('Caps', 0, 1.75)] + [(c, 1.75 + i, 1) for i, c in enumerate("ASDFGHJKL;'")] + [('Enter', 12.75, 2.25)]),
        (4.3, [('Shift', 0, 2.25)] + [(c, 2.25 + i, 1) for i, c in enumerate('ZXCVBNM,./')] + [('Shift', 12.25, 2.75), ('^', 16.25, 1)]),
        (5.3, [('Ctrl', 0, 1.25), ('', 1.25, 1.25), ('Alt', 2.5, 1.25), ('', 3.75, 6.25), ('Alt', 10, 1.25), ('Fn', 11.25, 1.25), ('', 12.5, 1.25), ('Ctrl', 13.75, 1.25), ('<', 15.25, 1), ('v', 16.25, 1), ('>', 17.25, 1)]),
    ]
    s, t = Sheet((38, 40, 43)), Thing('keyboard')
    s.patch((0, 448, 511, 511), (31, 33, 36), 165)
    W, D = 18.25 * U, 6.3 * U
    m = .0085
    z = lambda y: .013 + (y + D / 2 + m) / (D + 2 * m) * .012
    # the case, rising to the back
    x0, x1, y0, y1 = -W / 2 - m, W / 2 + m, -D / 2 - m, D / 2 + m
    top, sides = t.hull(ring(x0, y0, x1, y1, .002, r=.006), ring(x0, y0, x1, y1, .013, .025, r=.006))
    edge = t.bevel([top], .0018, 2)
    t.paint([f for f in t.bm.faces], (0, 448, 511, 511))
    # keys: tapered, their tops slightly smaller, each with its own place in the picture
    n = sum(len(r) for _, r in rows)
    cols = 12
    cw, ch, i = S // cols, 448 // math.ceil(n / cols), 0
    f1, f2 = font(19), font(13)
    for ky, keys in rows:
        for label, kx, kw in keys:
            cx, cy = (kx + kw / 2) * U - W / 2, D / 2 - (ky + .5) * U
            w, d, h = kw * U / 2 - .0006, U / 2 - .0006, z(cy)
            tilt = .0125 / (D + 2 * m)
            face, side = t.hull(
                [(cx + a * w, cy + b * d, h - .001 + b * d * tilt) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                [(cx + a * (w - .0024), cy + .0008 + b * (d - .0024), h + .0082 + b * d * tilt) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            c = (i % cols * cw, i // cols * ch)
            i += 1
            grey = 46 if len(label) == 1 or label == '' else 38
            s.patch((c[0], c[1], c[0] + cw - 1, c[1] + ch - 1), (grey, grey + 2, grey + 5), 120)
            box = (c[0] + 3, c[1] + 3, c[0] + cw - 4, c[1] + ch - 4)
            if label:
                # a wide key stretches its square of the picture: what is written on it is squeezed before
                b = Image.new('L', (120, 26), 0)
                ImageDraw.Draw(b).text((0, 0), label, font=f1 if len(label) == 1 else f2, fill=255)
                b = b.resize((max(8, round(120 / kw)), 26), Image.LANCZOS)
                b = b.crop((0, 0, min(b.width, box[2] - box[0] - 5), 26))
                s.im.paste((196, 200, 204), (box[0] + max(3, round(5 / kw)), box[1] + 3), b)
            t.exact(face, box)
            t.paint(side, (c[0] + 2, c[1] + ch - 9, c[0] + cw - 3, c[1] + ch - 3))
    t.write(s, 30)


def mouse():
    s, t = Sheet((36, 38, 41)), Thing('mouse')
    s.patch((0, 0, 511, 300), (40, 42, 45), 105)
    s.patch((0, 301, 511, 511), (24, 25, 27), 170)
    n, k = 20, 6
    rows = []
    for j in range(k + 1):
        e = j / k
        rows.append([t.bm.verts.new((.031 * math.copysign(abs(math.cos(a)) ** .8, math.cos(a)) * math.cos(e * 1.45) ** .55 * (1 - .06 * math.sin(a)),
                                     .057 * math.copysign(abs(math.sin(a)) ** .85, math.sin(a)) * math.cos(e * 1.45) ** .6,
                                     .003 + .034 * math.sin(e * 1.57) ** .9 * (1 + .12 * math.sin(a) * (1 - e)))) for a in (math.tau * i / n for i in range(n))])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            t.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    t.bm.faces.new(rows[-1])
    t.bm.normal_update()
    t.paint(t.bm.faces[:], (20, 20, 490, 280))
    # the wheel
    before = set(t.bm.faces)
    bmesh.ops.create_cone(t.bm, cap_ends=True, segments=14, radius1=.0105, radius2=.0105, depth=.007, matrix=__import__('mathutils').Matrix.Translation((0, .026, .0275)) @ __import__('mathutils').Matrix.Rotation(math.pi / 2, 4, 'Y'))
    t.bm.normal_update()
    t.paint([f for f in t.bm.faces if f not in before], (20, 320, 200, 480))
    t.write(s, 50)


def phone():
    s, t = Sheet((44, 46, 49)), Thing('phone')
    s.patch((0, 0, 511, 180), (41, 43, 46), 120)
    s.patch((0, 181, 255, 330), (30, 38, 34), 40)
    f1, f2 = font(40), font(20)
    s.d.text((16, 196), '10:42', font=f1, fill=(120, 150, 128))
    s.d.text((16, 252), 'Line 1   Gate', font=f2, fill=(120, 150, 128))
    x0, x1, y0, y1 = -.1, .1, -.1, .1
    top, side = t.hull(ring(x0, y0, x1, y1, 0, r=.012), ring(x0 + .003, y0 + .003, x1 - .003, y1 - .003, .028, .07, r=.012))
    edge = t.bevel([top], .004, 2)
    t.paint(t.bm.faces[:], (10, 10, 500, 170))
    up = lambda y: .028 + (y + .097) / .194 * .042
    slope = .042 / .194

    def block(cx, cy, w, d, h, box, r=.0, inset=.0015, exact=False, base=0.):
        f, sd = t.hull(ring(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, up(cy - d / 2) + base - .002, up(cy + d / 2) + base - .002, r=r),
                       ring(cx - w / 2 + inset, cy - d / 2 + inset, cx + w / 2 - inset, cy + d / 2 - inset, up(cy - d / 2) + base + h, up(cy + d / 2) + base + h, r=max(0, r - inset)))
        (t.exact(f, box) if exact else t.paint([f], box))
        t.paint(sd, (10, 10, 500, 170))
        return f, sd
    # display, number keys, line keys
    block(.032, .062, .096, .042, .003, (0, 181, 255, 330), exact=True)
    i = 0
    for r in range(4):
        for c in range(3):
            x, y = 262 + i % 6 * 41, 186 + i // 6 * 41
            s.patch((x, y, x + 39, y + 39), (62, 64, 67), 110)
            s.d.text((x + 12, y + 4), '123456789*0#'[i], font=font(27), fill=(214, 217, 220))
            block(.004 + c * .0195, .017 - r * .0185, .0155, .0135, .0035, (x, y, x + 39, y + 39), exact=True)
            i += 1
    for r in range(5):
        y = 272
        s.patch((262 + r * 41, y, 301 + r * 41, y + 39), (62, 64, 67) if r else (128, 40, 32), 110)
        block(.074, .019 - r * .0165, .022, .0095, .003, (262 + r * 41, y, 301 + r * 41, y + 39))
    def part(cx, cy, w, d, h, r, inset, base, round_):
        # rounding an edge replaces the faces beside it: everything new is painted afterwards
        old = set(t.bm.faces)
        f, _ = block(cx, cy, w, d, h, (10, 350, 500, 500), r=r, inset=inset, base=base)
        t.bevel([f], round_, 2)
        t.paint([q for q in t.bm.faces if q not in old], (10, 350, 500, 500))

    # handset lying on the left: two ends and the grip between them
    s.patch((0, 340, 511, 511), (34, 36, 39), 95)
    for cy in (.066, -.066):
        part(-.062, cy, .05, .052, .026, .016, .005, .006, .005)
    part(-.062, 0, .034, .1, .012, .0, .004, .026, .003)
    t.write(s, 42)


def mug():
    s, t = Sheet((226, 224, 216)), Thing('mug')
    s.patch((0, 0, 511, 330), (228, 226, 218), 60)
    s.patch((0, 331, 511, 400), (30, 44, 74), 70)
    s.patch((0, 401, 511, 511), (58, 34, 20), 40)
    d = s.d
    for _ in range(9):
        x, y, r = rng.integers(0, S), rng.integers(200, 330), 3 + rng.random() * 9
        d.ellipse((x - r, y - r * .7, x + r, y + r * .7), fill=(28, 26, 26))
    n = 24
    prof = [(.039, 0, 0), (.0405, .004, 0), (.0405, .078, 0), (.0418, .080, 1), (.0405, .0815, 1), (.0385, .079, 1), (.0385, .058, 0), (0, .058, 2)]
    rows = [[t.bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in (math.tau * i / n for i in range(n))] if r else [t.bm.verts.new((0, 0, z))] for r, z, _ in prof]
    for j, (a, b) in enumerate(zip(rows, rows[1:])):
        kind = prof[j + 1][2]
        for i in range(n):
            f = t.bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]) if len(b) > 1 else (a[i], a[(i + 1) % n], b[0]))
            u = [i / n, (i + 1) / n, (i + 1) / n, i / n]
            v0, v1 = [(20, 320), (340, 392), (410, 500)][kind]
            for l, x, y in zip(f.loops, u, (v1, v1, v0, v0)):
                l[t.uv].uv = (x, 1 - y / S)
    # the handle
    ring_ = []
    for i in range(9):
        a = math.radians(-78 + 156 * i / 8)
        c, o = np.array((.0405 + .024 * math.cos(a) - .004, 0, .041 + .024 * math.sin(a))), np.array((math.cos(a), 0, math.sin(a)))
        ring_.append([t.bm.verts.new(c + o * .0028 * math.cos(b) + np.array((0, 1, 0)) * .0065 * math.sin(b)) for b in (math.tau * k / 8 for k in range(8))])
    for a, b in zip(ring_, ring_[1:]):
        for k in range(8):
            f = t.bm.faces.new((a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]))
            t.bm.normal_update()
            t.paint([f], (340, 40, 500, 180))
    bmesh.ops.recalc_face_normals(t.bm, faces=t.bm.faces[-64:])
    t.write(s, 40)


bpy.ops.wm.read_factory_settings(use_empty=True)
for f in (keyboard, mouse, phone, mug):
    f()
