"""
What takes two hands: the medical box, the first-aid pouch, the armour plate and the front of the vest it goes into, and the pouch the fallen leave.
One file with one texture set: public/assets/weapons/bags.glb. What fits into one hand is in items.py.

    [DRAFT=1] [ONLY=plate] OUT=<dir> [PREVIEW=<dir>] [SIZE=2048 SAMPLES=20] /home/user/.venv-blender/bin/python blender/generators/bags.py
    node tools/pack-glb.mjs --weapon <dir>/bags.glb        # and node tools/manifest-sync.mjs

Two of them are other people's work: the box is "Medical Box" of Poly Haven (CC0), the pouch "Tactical FIRST AID KIT" by ruskoschey (CC BY 4.0), with a
white cross on green in place of its red one, a lining, and a front that opens. First:
    node tools/asset-manager/batch.mjs polyhaven --only ph_medical_box
    node tools/asset-manager/am.mjs fetch sketchfab:011c33c121284bc88bb765a85511dae1
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "lib"), HERE]
import bpy  # noqa: E402  (before mathutils)
import bmesh  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix as M, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

import gun  # noqa: E402
from gun import B, rrect, slab, tube, turn, wire  # noqa: E402
from items import CACHE, TMP, cloth, saved, write  # noqa: E402
from thing import Things, sheet  # noqa: E402

RAD = math.radians


# ---------------------------------------------------------------------- other people's models
def fetched(path, place, pictures=None):
    """
    The meshes of a glTF file in Blender's axes, `place` applied, each with its texture layer named "src".
    pictures: a dict that gets the paths of the pictures inside the file, under "colour", "orm" and "normal".
    """
    had = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    new = [o for o in bpy.data.objects if o not in had]
    if pictures is not None:
        nodes = [x for o in new if o.type == "MESH" for m in o.data.materials for x in m.node_tree.nodes]
        bsdf = next(x for x in nodes if x.type == "BSDF_PRINCIPLED")
        for role, sock in (("colour", "Base Color"), ("orm", "Roughness"), ("normal", "Normal")):
            x = bsdf.inputs[sock].links[0].from_node
            while x.type != "TEX_IMAGE":
                x = next(i.links[0].from_node for i in x.inputs if i.links)
            pictures[role] = os.path.join(TMP, f"src_{role}.png")
            with open(pictures[role], "wb") as f:
                f.write(x.image.packed_file.data)
    out = {}
    for o in new:
        if o.type != "MESH":
            continue
        c = bpy.data.objects.new(o.name, o.data.copy())
        bpy.context.scene.collection.objects.link(c)
        c.data.transform(place @ o.matrix_world)
        for l in list(c.data.uv_layers)[1:]:
            c.data.uv_layers.remove(l)
        c.data.uv_layers[0].name = "src"
        if c.data.has_custom_normals:
            bpy.context.view_layer.objects.active = c
            c.select_set(True)
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        out[o.name] = c
    for o in new:
        bpy.data.objects.remove(o)
    return out


def dressed(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.material_index = 0
        p.use_smooth = True
    return o


def bowl(name, rings, mat, towards):
    """The inside of something open: rings [(z, outline)…] from its rim to its floor, which is closed. Seen from `towards` (the sign of z)."""
    bm = bmesh.new()
    vs = [[bm.verts.new(B(a, b, z)) for a, b in lp] for z, lp in rings]
    for p, q in zip(vs, vs[1:]):
        for i in range(len(p)):
            j = (i + 1) % len(p)
            gun.quad(bm, p[i], p[j], q[j], q[i])
    floor = bm.faces.new(vs[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    if (floor.normal @ B(0, 0, towards)) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return dressed(o, mat)


def loft(name, rows, mat, ends=True):
    """A skin over closed sections given as points in space."""
    bm = bmesh.new()
    vs = [[bm.verts.new(B(*p)) for p in r] for r in rows]
    for p, q in zip(vs, vs[1:]):
        for i in range(len(p)):
            j = (i + 1) % len(p)
            gun.quad(bm, p[i], p[j], q[j], q[i])
    if ends:
        bm.faces.new(vs[0])
        bm.faces.new(vs[-1])
    return gun.mesh(name, bm, mat)


def smooth(pts, k=4):
    """More points along a line, on a curve through all of them."""
    p = [Vector(q) for q in pts]
    p = [p[0] * 2 - p[1], *p, p[-1] * 2 - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(k):
            t = i / k
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*out, p[-2]]


def band(name, line, y, h, t, mat):
    """Webbing that runs along x: `line` of (x, z) for its far side, `h` high, `t` thick towards the viewer (negative: away)."""
    e = min(0.0006, h * 0.1)
    return loft(name, [[(x, y - h / 2 + e, z), (x, y + h / 2 - e, z), (x, y + h / 2, z - t * 0.5), (x, y + h / 2 - e, z - t), (x, y - h / 2 + e, z - t), (x, y - h / 2, z - t * 0.5)] for x, z in line], mat)


# ---------------------------------------------------------------------- printed matter
def cross(d, x, y, s, ground="#1f7a4c", ink="#f1efe6"):
    """A white cross on green: the red one on white is a protected emblem."""
    d.rounded_rectangle((x - s, y - s, x + s, y + s), s * 0.16, fill=ground)
    k = s * 0.24
    d.rectangle((x - k, y - s * 0.72, x + k, y + s * 0.72), fill=ink)
    d.rectangle((x - s * 0.72, y - k, x + s * 0.72, y + k), fill=ink)


def packet_art(name, title, second):
    long = len(title) > 10
    W, H = (900, 460) if long else (560, 400)
    im = Image.new("RGBA", (W, H), "#e9e8e2")
    d = ImageDraw.Draw(im)
    for x in range(0, W, 14):
        d.line((x, 0, x, 26), fill="#d2d1ca", width=5)
        d.line((x, H - 26, x, H), fill="#d2d1ca", width=5)
    d.rectangle((0, 40, W, 118), fill="#1f7a4c")
    write(d, (24, 100), title, 62, "#f4f3ee", 700, 0.03)
    write(d, (24, 178), second, 44, "#1f3a2c", 700, 0.02)
    write(d, (24, 226), "STERILE UNLESS OPENED OR DAMAGED", 26, "#40554a", 600, 0.02)
    write(d, (24, 340), "MERIDIAN MEDICAL SUPPLY   LOT 26-0930", 24, "#40554a", 600, 0.02)
    cross(d, W - 82, 226, 44)
    return saved(im, name)


def label(name, lines, W=1150, H=760, ground="#dcd9cc", bar="#c4561b"):
    """A sewn-in label: a coloured head line, then rows of (text, size, weight)."""
    im = Image.new("RGBA", (W, H), ground)
    d = ImageDraw.Draw(im)
    d.rectangle((14, 14, W - 15, H - 15), outline="#4a4a42", width=5)
    head = lines[0]
    d.rectangle((14, 14, W - 15, 150), fill=bar)
    write(d, (W / 2, 114), head, 104, "#f6f4ec", 700, 0.03, "ms")
    y = 176
    for t, px, w in lines[1:]:
        y += px
        write(d, (46, y), t, px, "#1d1f1c", w, 0.02)
        y += int(px * 0.32)
    return saved(im, name)


# ---------------------------------------------------------------------- the medical box
BOX = 0.5  # the model is made for a truck


def medkit(t, F):
    """A green tin box with a lid on hinges; the latch looks at whoever holds it. Its foot is at the origin's height."""
    src = os.path.join(CACHE, "lib", "polyhaven", "medical_box")
    pic = os.path.join(src, "textures", "medical_box_")
    m = t.picture("box", pic + "diff_1k.jpg", pic + "arm_1k.jpg", pic + "nor_gl_1k.jpg", ao=0.02, dirt=0.35)
    got = fetched(os.path.join(src, "medical_box.gltf"), M.Rotation(math.pi, 4, "Z") @ M.Scale(BOX, 4))
    low = -0.0245
    for o in got.values():
        o.data.transform(M.Translation((0, 0, low)))
        dressed(o, m)
    t.put("body", got["medical_box"], got["medical_box_latch"], got["medical_box_handle"])
    t.put("lid", got["medical_box_lid"])
    t.put("latch", got["medical_box_latch_rings"])
    # (where the lid turns: at the far edge)
    t.pivot("lid", 0, low + 0.067 * BOX, 0.169 * BOX)
    t.pivot("latch", 0, low + 0.0350 * BOX, -0.171 * BOX)
    # what lies in it: packets on edge, a roll of plaster, a brown bottle; the pad and the bandage are taken from the hand's own models
    paper = t.finish("packet", "#e9e8e2", 0.55, 0.0, wear=0.0, scratch=0.0, dirt=0.4, dust=0.0, edge=0.0010, ao=0.010, fine=2.2, grain=0.01, bump=0.10,
                     marks=[dict(image=packet_art("packet", "GAUZE", "10 x 10 CM"), art=True, face="top", at=(-0.0800, 0.0340), size=(0.0700, 0.0560), beyond=low + 0.010, rough=0.5)])
    y = low + 0.0060
    for i in range(4):
        t.put("body", slab("packet", rrect(0.0600, 0.0720, 0.0020, 0.0340, -0.0800), 0.0046, paper, y + 0.0030 + i * 0.0050, bevel=0.0016, seg=2, plane="top", shape=lambda u, v, n, i=i: (u + i * 0.0014, v + (i % 2) * 0.0018, n)))
    t.put("body", turn("plaster", [(y, 0.0150), (y, 0.0232), (y + 0.0008, 0.0240), (y + 0.0112, 0.0240), (y + 0.0120, 0.0232), (y + 0.0120, 0.0150), (y + 0.0110, 0.0145), (y + 0.0030, 0.0145), (y + 0.0030, 0)], F["plaster"], 0.0940, 0, 0.0460, "y", 36))
    # long packets and a folded cloth in the middle, under what is taken out
    for art, w, d, x, z, n in (("TRIANGULAR BANDAGE", 0.0960, 0.0480, 0.0060, -0.0420, 2), ("BURN DRESSING", 0.0940, 0.0500, 0.0050, 0.0400, 2)):
        key = "packet_" + art[:4].lower()
        m2 = t.finish(key, "#e9e8e2" if n == 2 else "#d9c79a", 0.55, 0.0, wear=0.0, scratch=0.0, dirt=0.4, dust=0.0, edge=0.0010, ao=0.010, fine=2.2, grain=0.01, bump=0.10,
                      marks=[dict(image=packet_art(key, art, "SINGLE USE"), art=True, face="top", at=(x, z), size=(w * 0.94, w * 0.94 / 1.96), beyond=low + 0.008, rough=0.5)])
        for i in range(n):
            t.put("body", slab("packet", rrect(d, w, 0.0020, z - i * 0.0010, x + i * 0.0016), 0.0044, m2, y + 0.0028 + i * 0.0048, bevel=0.0016, seg=2, plane="top"))
    b = F["bottle"]
    o = turn("bottle", [(0, 0), (0, 0.0128), (0.0010, 0.0138), (0.0340, 0.0138), (0.0390, 0.0110), (0.0408, 0.0078), (0.0440, 0.0078), (0.0440, 0)], b, 0.0800, y + 0.0140, -0.0310, "x", 28)
    c = turn("lid_", [(0.0428, 0.0090), (0.0434, 0.0096), (0.0540, 0.0096), (0.0548, 0.0088), (0.0548, 0)], F["white"], 0.0800, y + 0.0140, -0.0310, "x", 28)
    for q in (o, c):
        q.data.transform(M.Translation(B(-0.1940, 0, -0.0090)))
    t.put("body", o, c)
    t.point("pad", -0.0020, y + 0.0172, 0.0000)
    # (it lies there, its axis along z)
    t.point("roll", 0.0920, y + 0.0215, -0.0360)
    t.point("grip_L", -0.258 * BOX, 0, 0)
    t.point("grip_R", 0.258 * BOX, 0, 0)


# ---------------------------------------------------------------------- the pouch
POUCH = 0.05


def pouch_colour(path):
    """The model's colours with a white cross on green on its patch."""
    a = np.asarray(Image.open(path).convert("RGB"), np.float32) / 255
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w] / np.float32(h)
    patch = (x > 0.790) & (x < 0.968) & (y > 0.814) & (y < 1.0)
    red = np.clip((a[..., 0] - a[..., 1] * 1.6) * 6, 0, 1) * patch
    ground = patch & (a.max(-1) < 0.42) | (red > 0.02)
    green, white = np.float32([0.115, 0.36, 0.215]), np.float32([0.90, 0.89, 0.84])
    lum = (a.mean(-1) / 0.125).clip(0.6, 1.5)[..., None]
    out = np.where(ground[..., None], green * lum, a)
    out = out * (1 - red[..., None]) + white * red[..., None]
    p = os.path.join(TMP, "pouch.png")
    Image.fromarray((out.clip(0, 1) * 255).astype(np.uint8)).save(p)
    return p


def firstaid(t, F):
    """The pouch stands upright with its patch towards whoever holds it; the front half falls open about the lower edge."""
    src, pic = os.path.join(CACHE, "sketchfab__011c33c121284bc88bb765a85511dae1", "model.glb"), {}
    # its middle to the origin, its front to the near side
    k = POUCH
    one = next(iter(fetched(src, M.Rotation(math.pi, 4, "Z") @ M.Scale(k, 4) @ M.Translation((0.121, 0, -0.060)), pic).values()))
    m = t.picture("pouch", pouch_colour(pic["colour"]), pic["orm"], pic["normal"], ao=0.02, dirt=0.3)
    bm = bmesh.new()
    bm.from_mesh(one.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4 * k)
    bm.to_mesh(one.data)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    one.select_set(True)
    bpy.context.view_layer.objects.active = one
    bpy.ops.mesh.separate(type="LOOSE")
    shell = [[], []]
    for o in list(bpy.context.selected_objects):
        y = [v.co.y for v in o.data.vertices]
        mid = (min(y) + max(y)) / 2 / k
        n = len(shell[0])
        shell[0] += [o.matrix_world @ v.co for v in o.data.vertices]
        shell[1] += [[n + i for i in p.vertices] for p in o.data.polygons]
        dressed(o, m)
        t.put("front" if mid > 0.2 else "body", o)  # (the near side is +y here)
    foot = -1.66 * k
    t.pivot("front", 0, foot, 0)
    # a lining in both halves, straps across it, and what they hold
    W, H, r = 2.36 * k, 3.18 * k, 0.52 * k
    wall = BVHTree.FromPolygons(*shell)

    def inside(z, line, gap=0.0009):
        """An outline kept on this side of the pouch's own cloth, which is nowhere quite as wide as it is drawn."""
        share = []
        for x, y in line:
            hit = wall.ray_cast(Vector(B(0, 0, z)), Vector(B(x, y, 0)).normalized(), 0.2)
            share.append(min(1.0, (hit[3] - gap) / math.hypot(x, y)) if hit[0] else 1.0)
        n = len(share)
        share = [min(share[i - 1], share[i], share[(i + 1) % n]) for i in range(n)]
        return [(x * c, y * c) for (x, y), c in zip(line, share)]

    def tray(s):
        return [(s * d * k, inside(s * d * k, rrect(W - 2 * i * k, H - 2 * i * k, max(0.004, r - i * k * 0.6), seg=5))) for d, i in ((0.05, 0.0), (0.42, 0.02), (0.60, 0.10), (0.72, 0.24), (0.76, 0.40))]
    t.put("body", bowl("lining", tray(1), F["lining"], -1))
    t.put("front", bowl("lining", tray(-1), F["lining"], 1))
    z = 0.76 * k
    # near side of the back half: two elastic straps; the injector stands on the left, scissors and packets on the right
    for y in (-0.0300, 0.0270):
        # up over what it holds, down to the lining in between
        xs = [-W / 2 + 0.0035 + (W - 0.007) * i / 34 for i in range(35)]
        t.put("body", band("strap", [(x, z - 0.0005 - 0.0245 * math.exp(-((x + 0.0330) / 0.0140) ** 4) - 0.0094 * math.exp(-((x - 0.0245) / 0.0272) ** 6)) for x in xs], y, 0.0200, 0.0012, F["elastic"]))
    pk = t.finish("packet2", "#e9e8e2", 0.55, 0.0, wear=0.0, scratch=0.0, dirt=0.4, dust=0.0, edge=0.0010, ao=0.010, fine=2.2, grain=0.01, bump=0.10, marks=[
        dict(image=packet_art("packet2", "COMPRESS", "10 x 12 CM"), art=True, face="near", at=(0.0240, 0.0060), size=(0.0500, 0.0357), beyond=-z + 0.0010, rough=0.5)])
    for i in range(2):
        t.put("body", slab("packet", rrect(0.0520, 0.0900, 0.0020, 0.0240 + i * 0.0012, -0.0040 + i * 0.0030), 0.0032, pk, z - 0.0022 - i * 0.0034, bevel=0.0012, seg=2, plane="front"))
    t.point("pen", -0.0330, 0.0000, z - 0.0135)
    # the front half has a pocket of net and a roll of plaster behind it
    t.put("front", slab("pocket", [(-W / 2 + 0.005, -H / 2 + 0.012, 0.012), (W / 2 - 0.005, -H / 2 + 0.012, 0.012), (W / 2 - 0.004, 0.0100, 0.002), (-W / 2 + 0.004, 0.0100, 0.002)], 0.0012, F["hem"], -z + 0.0100, bevel=0.0004, seg=1, plane="front"),
          slab("edge", [(-W / 2 + 0.004, 0.0060), (W / 2 - 0.004, 0.0060), (W / 2 - 0.004, 0.0130), (-W / 2 + 0.004, 0.0130)], 0.0022, F["elastic"], -z + 0.0100, bevel=0.0006, seg=1, plane="front"),
          turn("plaster", [(-z + 0.0010, 0), (-z + 0.0010, 0.0230), (-z + 0.0018, 0.0240), (-z + 0.0080, 0.0240), (-z + 0.0088, 0.0230), (-z + 0.0088, 0)], F["plaster"], -0.0240, 0.0100, 0, "z", 32))
    t.point("zip", 0.0, 1.72 * k, 0.0)
    t.point("back", 0, 0, 1.1 * k)


# ---------------------------------------------------------------------- the plate
PLATE = 0.250, 0.316, 0.0215  # width, height, thickness
BEND = 0.95  # how much it curves about the body, 1/m


def plate_half(y):
    """Half its width at a height from its middle: the upper corners are cut for the shoulders, the lower ones rounded."""
    W, H, _ = PLATE
    top, bottom = H / 2, -H / 2
    w = W / 2
    if y > top - 0.088:
        w = W / 2 - (y - (top - 0.088)) * 0.045 / 0.088
    r = 0.022
    if y < bottom + r:
        w = W / 2 - r + math.sqrt(max(0.0, r * r - (bottom + r - y) ** 2))
    r = 0.012
    if y > top - r:
        w -= r - math.sqrt(max(0.0, r * r - (y - (top - r)) ** 2))
    return w


def plate_loop(w, th, n=13):
    """A cross section (x, z), curved: its middle lies furthest away from the body."""
    out = []
    for i in range(n):
        x = -w + 2 * w * i / (n - 1)
        out.append((x * (1 - 0.012), -BEND * x * x - th / 2 * (1 - 0.55 * abs(x / w) ** 14)))
    for i in range(n):
        x = w - 2 * w * i / (n - 1)
        out.append((x * (1 - 0.012), -BEND * x * x + th / 2 * (1 - 0.55 * abs(x / w) ** 14)))
    return out


def plate(t, F):
    """A ceramic plate in its fabric cover, upright, its strike face away from whoever puts it in."""
    W, H, T = PLATE
    front = label("strike", ["STRIKE FACE", ("CORVANE DEFENSE", 74, 700), ("BALLISTIC INSERT CP-4   SIZE M", 58, 700), ("STOPS RIFLE FIRE UP TO 7.62 x 51", 46, 600), ("HANDLE WITH CARE: CERAMIC INSIDE", 46, 600), ("LOT 26-1182   MADE IN PORT MERIDIAN", 40, 600)])
    back = label("bodyside", ["BODY SIDE", ("THIS SIDE TOWARDS WEARER", 78, 700), ("CP-4   SIZE M   2.6 KG", 66, 700), ("INSPECT AFTER EVERY DROP AND HIT", 48, 600), ("DO NOT OPEN COVER.  WIPE CLEAN ONLY.", 48, 600), ("SERIAL 26-1182-0457", 54, 700)], bar="#23403a")
    cover = t.finish("cover", "#3b4136", 0.82, 0.0, wear=0.35, scratch=0.12, dirt=0.75, dust=0.16, edge=0.0030, ao=0.020, fine=1.6, grain=0.05, bump=0.25, weave=dict(tone=F["threads"][0], height=F["threads"][1], size=0.150, much=0.34, deep=0.0007), marks=[
        dict(image=front, art=True, face="far", at=(0, 0.034), size=(0.128, 0.0846), beyond=0.0, rough=0.6), dict(image=back, art=True, face="near", at=(0, 0.040), size=(0.128, 0.0846), beyond=0.0, rough=0.6)])
    top, bottom = H / 2, -H / 2
    ys = [bottom, bottom + 0.0015, bottom + 0.0060, bottom + 0.0130, bottom + 0.0220, -0.0900, -0.0450, 0.0, 0.0400, top - 0.0880, top - 0.0600, top - 0.0300, top - 0.0120, top - 0.0050, top - 0.0012, top]

    def thick(y):
        d = min(y - bottom, top - y)
        return T * (0.42 + 0.58 * math.sqrt(max(0.0, 1 - max(0.0, 1 - d / 0.0110) ** 2)))
    t.put("body", tube("cover", [(y, plate_loop(plate_half(y), thick(y))) for y in ys], cover, ends=(0, 0), axis="y"))
    # piping round the edge, and a loop to pull it out by
    edge = [(plate_half(y), y) for y in (bottom, bottom + 0.0010, bottom + 0.0040, bottom + 0.0090, bottom + 0.0150, bottom + 0.0220, -0.06, 0.0, top - 0.088, top - 0.044, top - 0.0120, top - 0.0070, top - 0.0030, top)]
    line = [(x * 0.990, y) for x, y in edge] + [(-x * 0.990, y) for x, y in reversed(edge)]
    line.append(line[0])
    t.put("body", wire("piping", [(x, y, -BEND * x * x) for x, y in line], 0.0030, F["binding"], 8))
    pull = [(-0.0150, top - 0.0350, -0.0125), (-0.0150, top - 0.0020, -0.0128), (-0.0148, top + 0.0100, -0.0060), (-0.0148, top + 0.0170, 0.0), (-0.0148, top + 0.0100, 0.0060), (-0.0150, top - 0.0020, 0.0128), (-0.0150, top - 0.0350, 0.0125)]
    out = [(z, y) for _, y, z in pull]
    t.put("body", sheet("pull", out, 0.0250, 0.0016, F["binding"], bend=0.012))
    t.point("top", 0, top, 0)


# ---------------------------------------------------------------------- the front of the vest
VEST = 0.284, 0.330


def molle(y, w, mat, z, n=6):
    """One row of webbing on the far side, sewn down every four centimetres, standing off in between."""
    xs = [-w / 2 + w * i / (n * 5) for i in range(n * 5 + 1)]
    return band("web", [(x, z + 0.0028 * abs(math.sin(math.pi * (x + w / 2) / w * n)) ** 0.6 - BEND * x * x) for x in xs], y, 0.0250, -0.0015, mat)


def sewn(w, h, th, top_cut, n=13):
    """Sections for a soft panel that curves about the chest, its upper corners cut like the plate's."""
    def half(y):
        k = max(0.0, (y - (h / 2 - 0.095)) / 0.095)
        r = 0.014
        c = max(0.0, y - (h / 2 - r))
        return w / 2 - k * top_cut - (r - math.sqrt(max(0.0, r * r - c * c)))
    ys = [-h / 2, -h / 2 + 0.004, -h / 2 + 0.03, -0.06, 0.0, h / 2 - 0.095, h / 2 - 0.05, h / 2 - 0.014, h / 2 - 0.004, h / 2]
    out = []
    for y in ys:
        d = min(y + h / 2, h / 2 - y)
        out.append((y, plate_loop(half(y), th * (0.55 + 0.45 * min(1.0, d / 0.006)), n)))
    return out, half


def vest(t, F):
    """
    The front of a plate carrier as its wearer sees it: a padded panel against the chest, before it the panel with the webbing, open on top.
    The origin is the middle of the upper edge of the pocket; the parts: body (padding, shoulder straps), front (turns about its lower edge), flap.
    """
    W, H = VEST
    dy = -H / 2 - 0.004
    pad, _ = sewn(W, H, 0.0130, 0.048)
    o = tube("padding", pad, F["mesh"], ends=(0, 0), axis="y")
    o.data.transform(M.Translation(B(0, dy, -0.0200)))
    t.put("body", o)
    # ribs of padding on the wearer's side, and binding along the upper edge
    for x in (-0.066, 0.0, 0.066):
        q = tube("rib", [(y, [(x + a, -BEND * x * x + b) for a, b in rrect(0.0480, 0.0120, 0.0055)]) for y in (-H / 2 + 0.020, -H / 2 + 0.034, 0.0, H / 2 - 0.074, H / 2 - 0.060)], F["mesh"], ends=(0.0040, 0.0040), axis="y")
        q.data.transform(M.Translation(B(0, dy, -0.0262)))
        t.put("body", q)
    face, half = sewn(W + 0.004, H - 0.006, 0.0060, 0.050)
    f = tube("face", face, F["cordura"], ends=(0, 0), axis="y")
    f.data.transform(M.Translation(B(0, dy - 0.003, 0.0060)))
    t.put("front", f)
    for i in range(5):
        y = 0.040 - i * 0.0380
        w = 2 * half(y) - 0.030
        q = molle(y, w, F["webbing"], 0.0105)
        q.data.transform(M.Translation(B(0, dy - 0.003, 0.0)))
        t.put("front", q)
    # a field of loop tape with a name on it, above the webbing
    t.put("front", _moved(slab("patch", rrect(0.1100, 0.0420, 0.0030, 0, H / 2 - 0.058), 0.0022, F["loop"], 0.0100, bevel=0.0006, seg=1, plane="front"), 0, dy - 0.003, 0))
    t.pivot("front", 0, -H - 0.004, 0.0040)
    # binding tape along both upper edges
    for g, z, k in (("body", -0.0200, 0.0050), ("front", 0.0060, 0.0034)):
        w = half(H / 2 - 0.014) - 0.004
        t.put(g, wire("binding", [(-w + 2 * w * i / 16, dy + H / 2 - (0.003 if g == "front" else 0.0), z - BEND * (-w + 2 * w * i / 16) ** 2) for i in range(17)], k, F["binding"], 10))
    # the flap that shuts the pocket: a tongue of hook tape, hinged on the padding's edge
    t.put("flap", slab("flap", [(-0.0850, 0.0, 0.002), (0.0850, 0.0, 0.002), (0.0800, 0.0560, 0.010), (-0.0800, 0.0560, 0.010)], 0.0034, F["cordura"], -0.0180, bevel=0.0010, seg=2, plane="front", shape=lambda u, v, n: (u, v, n - BEND * u * u)),
          slab("hook", rrect(0.1400, 0.0360, 0.003, 0, 0.0310), 0.0016, F["loop"], -0.0157, bevel=0.0004, seg=1, plane="front", shape=lambda u, v, n: (u, v, n - BEND * u * u)))
    t.pivot("flap", 0, 0.0, -0.0180)
    # shoulder straps, over the edge and back to where the shoulders are: they end behind the eye that looks down on them
    for s in (-1, 1):
        path = smooth([(0.0, -0.050, -0.0060), (0.004, 0.0, -0.0180), (0.014, 0.040, -0.0480), (0.028, 0.066, -0.1050), (0.040, 0.066, -0.1800), (0.046, 0.034, -0.2800), (0.050, -0.030, -0.4000), (0.052, -0.100, -0.5200)])
        rows = []
        for i, (dx, y, z) in enumerate(path):
            a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
            d = Vector((0, b[1] - a[1], b[2] - a[2])).normalized()
            n = Vector((0, -d.z, d.y))
            x, th = s * (0.076 + dx), 0.0060 + 0.0080 * min(1.0, i / 4)
            rows.append([(x + u, y + n.y * v, z + n.z * v) for u, v in rrect(0.0560, th, th * 0.42, seg=2)])
        t.put("body", loft("strap", rows, F["cordura"]))
        # an edge of tape on both sides of it
        for e in (-0.0275, 0.0275):
            t.put("body", wire("hem", [(s * (0.076 + dx) + e, y, z) for dx, y, z in path[2:]], 0.0036, F["binding"], 6))
    t.point("edge_L", -half(H / 2 - 0.05) + 0.020, -0.010, 0.0060)


def _moved(o, x, y, z):
    o.data.transform(M.Translation(B(x, y, z)))
    return o


# ---------------------------------------------------------------------- what the fallen leave
def pouch(t, F):
    """A pouch that lies on its back, its flap up: whatever is in it is shown on top. The foot is at the origin."""
    w, d, h = 0.178, 0.132, 0.070

    def box(k, r):
        return rrect(w * k, d * k, r, seg=4)
    t.put("body", tube("bag", [(0, box(0.86, 0.026)), (h * 0.12, box(0.97, 0.030)), (h * 0.5, box(1.0, 0.030)), (h * 0.84, box(0.985, 0.030)), (h, box(0.90, 0.026))], F["coyote"], ends=(0.0040, 0.0060), axis="y"))
    t.put("body", tube("flap", [(h * 0.60, box(1.035, 0.030)), (h * 0.86, box(1.03, 0.030)), (h * 1.05, box(0.93, 0.026))], F["coyote2"], ends=(0.0014, 0.0080), axis="y"))
    for x in (-0.048, 0.048):
        t.put("body", tube("strap", [(-0.0010, [(x + a, b) for a, b in rrect(0.0250, d * 0.90, 0.004)]), (h * 0.14, [(x + a, b) for a, b in rrect(0.0250, d * 1.000 + 0.004, 0.004)]), (h * 0.60, [(x + a, b) for a, b in rrect(0.0250, d * 1.040 + 0.004, 0.004)]),
                                   (h * 0.88, [(x + a, b) for a, b in rrect(0.0250, d * 1.034 + 0.003, 0.004)]), (h * 1.05 + 0.0022, [(x + a, b) for a, b in rrect(0.0250, d * 0.93, 0.004)])], F["webbing2"], ends=(0.0010, 0.0010), axis="y"))
        t.put("body", slab("buckle", rrect(0.0330, 0.0300, 0.0040, x, h * 0.50), 0.0080, F["plastic"], -d / 2 * 1.04 - 0.0050, bevel=0.0020, seg=2, plane="front"),
              slab("tongue", rrect(0.0170, 0.0120, 0.0030, x, h * 0.50), 0.0030, F["plastic"], -d / 2 * 1.04 - 0.0098, bevel=0.0008, seg=1, plane="front"))
    t.point("top", 0, h * 1.05, 0)


BUILD = [("m_medkit", medkit, 0.80), ("m_firstaid", firstaid, 1.05), ("plate", plate, 0.92), ("vest", vest, 0.66), ("pouch", pouch, 0.55)]


def main():
    out, draft = os.environ.get("OUT", TMP), bool(os.environ.get("DRAFT"))
    only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
    os.makedirs(out, exist_ok=True)
    t = Things("bags", int(os.environ.get("SIZE", "2048")), int(os.environ.get("SAMPLES", "20")))
    tone, height = cloth()

    def fabric(key, colour, size=0.120, much=0.34, deep=0.0006, **k):
        return t.finish(key, colour, k.pop("rough", 0.84), 0.0, **{**dict(wear=0.25, scratch=0.0, dirt=0.70, dust=0.14, edge=0.0022, ao=0.018, fine=1.8, grain=0.05, bump=0.20, weave=dict(tone=tone, height=height, size=size, much=much, deep=deep)), **k})
    F = dict(
        threads=(tone, height),
        lining=fabric("lining", "#8f8a78", dirt=0.6, dust=0.05), hem=fabric("hem", "#3c4038"), elastic=fabric("elastic", "#25282a", size=0.070, much=0.30), plaster=fabric("plaster", "#d8c9a8", size=0.090, much=0.14, deep=0.0003),
        bottle=t.finish("bottle", "#4a210a", 0.14, 0.0, wear=0.0, scratch=0.05, dirt=0.2, dust=0.0, edge=0.0010, ao=0.010, fine=2.0, grain=0.0, bump=0.03),
        white=t.finish("white", "#e6e5e0", 0.40, 0.0, wear=0.0, scratch=0.1, dirt=0.35, dust=0.0, edge=0.0010, ao=0.010, fine=2.0, grain=0.01, bump=0.05),
        binding=fabric("binding", "#2a2e28", size=0.080, much=0.30), mesh=fabric("mesh", "#30342e", size=0.260, much=0.55, deep=0.0014), cordura=fabric("cordura", "#5a5c4a"), webbing=fabric("webbing", "#53553f", size=0.080, much=0.30),
        loop=fabric("loop", "#3d4034", size=0.200, much=0.42, deep=0.0011), coyote=fabric("coyote", "#7a6a4c"), coyote2=fabric("coyote2", "#6e5f43"), webbing2=fabric("webbing2", "#4b4a34", size=0.080, much=0.30),
        plastic=t.finish("plastic", "#1c1e20", 0.46, 0.0, wear=0.35, scratch=0.3, dirt=0.5, dust=0.10, edge=0.0012, ao=0.010, fine=2.2, grain=0.03, bump=0.15),
    )
    for n, f, w in BUILD:
        if not only or n in only:
            with t.thing(n, w):
                f(t, F)
    t.build(os.path.join(out, "bags.glb"), draft, only)
    if os.environ.get("PREVIEW"):
        os.makedirs(os.environ["PREVIEW"], exist_ok=True)
        t.look(os.environ["PREVIEW"], samples=int(os.environ.get("PSAMPLES", "16")))


if __name__ == "__main__":
    main()
