"""
Procedural road wheels: a rubber tyre with a curved sidewall and a staggered tread, a rim
(alloy spokes, dark six-spoke or a pressed steel wheel with vent holes and hub cap), hub, wheel
nuts, brake disc and calliper, and a dark wheel well behind the spokes so the gaps read as depth.

Built for vehicles whose source wheels were too plain (a smooth band of rubber around a shiny
disc). Sizes come from the source wheel (centre, outer radius, width), so the new wheel sits in
the same arch. Local frame: axle along +Y (outboard side), the wheel turns in the XZ plane.

  build_wheel(name, centre, radius, width, outboard, style)  -> list of objects

Rim style: "alloy" (5 split spokes), "dark" (6 spokes), "steel" (pressed steel, vent holes, cap).
Triangle budget per wheel: tyre ~1.7k, rim 0.5-0.9k.
"""
import math

import bmesh
import bpy
import mathutils

SEG = 40  # around the wheel

MATS = {
    # name: (sRGB hex, roughness, metallic, double sided)
    "tyre": ("#1c1d1f", 0.9, 0.0, False),
    "rim_alloy": ("#a7abb0", 0.42, 0.7, True),
    "rim_dark": ("#3b3e42", 0.45, 0.6, True),
    "rim_steel": ("#575a5e", 0.5, 0.4, True),
    "hubcap": ("#b9bcbf", 0.35, 0.75, True),
    "brake": ("#56585a", 0.5, 0.8, True),
    "calliper": ("#8f2a1d", 0.45, 0.2, False),
}


def _lin(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    hexc, rough, metal, double = MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*_lin(hexc), 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.use_backface_culling = not double
    return m


class _Builder:
    """Collects geometry per material in wheel-local space, then places it in the world."""

    def __init__(self, centre, outboard):
        self.bm = {}
        self.c = mathutils.Vector(centre)
        self.s = 1.0 if outboard >= 0 else -1.0

    def _bm(self, mat):
        if mat not in self.bm:
            self.bm[mat] = bmesh.new()
        return self.bm[mat]

    def P(self, x, y, z):
        """wheel-local (x, axial y, z) -> world (Blender: axle along world Y, outboard sign s)."""
        return self.c + mathutils.Vector((x, self.s * y, z))

    def revolve(self, mat, prof, seg=SEG, mod=None, flat=False, cap_start=False, cap_end=False):
        """Revolves a profile of (axial y, radius) points about the axle; mod(j, i, r) -> r."""
        bm = self._bm(mat)
        rings = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for i, (y, r) in enumerate(prof):
                rr = mod(j, i, r) if mod else r
                ring.append(bm.verts.new(self.P(rr * ca, y, rr * sa)))
            rings.append(ring)
        faces = []
        for j in range(seg):
            a, b = rings[j], rings[(j + 1) % seg]
            for i in range(len(prof) - 1):
                f = bm.faces.new((a[i], b[i], b[i + 1], a[i + 1]))
                f.smooth = not flat
                faces.append(f)
        for cap, idx in ((cap_start, 0), (cap_end, len(prof) - 1)):
            if cap and prof[idx][1] > 1e-4:
                f = bm.faces.new([rings[j][idx] for j in range(seg)])
                f.smooth = False
        return faces

    def box(self, mat, pts):
        """8 corner points (local) of a hexahedron: bottom 4 then top 4, same order."""
        bm = self._bm(mat)
        v = [bm.verts.new(self.P(*p)) for p in pts]
        for q in ((0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
            f = bm.faces.new([v[k] for k in q])
            f.smooth = False

    def disc(self, mat, y, r, seg=SEG, cx=0.0, cz=0.0, r_in=0.0):
        """Flat disc (or ring when r_in > 0) facing outboard at axial y."""
        bm = self._bm(mat)
        outer = [bm.verts.new(self.P(cx + r * math.cos(2 * math.pi * j / seg), y, cz + r * math.sin(2 * math.pi * j / seg))) for j in range(seg)]
        if r_in <= 0:
            bm.faces.new(outer).smooth = False
            return
        inner = [bm.verts.new(self.P(cx + r_in * math.cos(2 * math.pi * j / seg), y, cz + r_in * math.sin(2 * math.pi * j / seg))) for j in range(seg)]
        for j in range(seg):
            k = (j + 1) % seg
            bm.faces.new((outer[j], outer[k], inner[k], inner[j])).smooth = False

    def finish(self, name, parent=None):
        objs = []
        for mat, bm in self.bm.items():
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            me = bpy.data.meshes.new(f"{name}_{mat}")
            bm.to_mesh(me)
            bm.free()
            o = bpy.data.objects.new(f"{name}_{mat}", me)
            o.data.materials.append(material(mat))
            bpy.context.scene.collection.objects.link(o)
            if parent is not None:
                o.parent = parent
            objs.append(o)
        return objs


def _tyre(b, R, w, Rb):
    h = R - Rb
    g = min(0.011, R * 0.025)  # groove depth
    half = [
        (0.80 * w, Rb),
        (0.95 * w, Rb + 0.30 * h),
        (0.99 * w, Rb + 0.62 * h),
        (0.88 * w, Rb + 0.90 * h),
        (0.70 * w, R - 0.002),
        (0.62 * w, R),
        (0.42 * w, R),
        (0.38 * w, R - g),
        (0.26 * w, R - g),
        (0.22 * w, R),
        (0.0, R),
    ]
    prof = half + [(-y, r) for (y, r) in reversed(half[:-1])]
    n = len(prof)
    # staggered lateral sipes in the shoulder blocks (indices 4..6 outboard, mirrored inboard)
    outer_blk = {4, 5, 6}
    inner_blk = {n - 1 - i for i in outer_blk}

    def mod(j, i, r):
        if i in outer_blk and j % 3 == 0:
            return r - g * 0.9
        if i in inner_blk and j % 3 == 1:
            return r - g * 0.9
        return r

    b.revolve("tyre", prof, mod=mod)
    # the wheel well behind the rim: closes the view through the spokes
    b.disc("tyre", -0.55 * w, Rb - 0.01)


def _rim_barrel(b, w, Rb, mat):
    prof = [
        (0.80 * w, Rb + 0.02),  # flange lip, overlaps the tyre bead
        (0.86 * w, Rb + 0.012),
        (0.84 * w, Rb - 0.004),
        (0.70 * w, Rb - 0.012),
        (-0.70 * w, Rb - 0.014),
        (-0.82 * w, Rb + 0.01),
    ]
    b.revolve(mat, prof, flat=False)


def _brake(b, w, Rb):
    rd = Rb * 0.72
    b.revolve("brake", [(0.12 * w, rd), (-0.02 * w, rd)], seg=32, cap_start=True)
    # calliper: a curved block at the rear top of the disc
    for k in range(3):
        a0 = math.radians(95 + k * 14)
        a1 = math.radians(95 + (k + 1) * 14)
        ri, ro = rd - 0.055, rd + 0.012
        y0, y1 = -0.06 * w, 0.24 * w
        pts = []
        for y in (y0, y1):
            pts.extend([(ri * math.cos(a0), y, ri * math.sin(a0)), (ro * math.cos(a0), y, ro * math.sin(a0)), (ro * math.cos(a1), y, ro * math.sin(a1)), (ri * math.cos(a1), y, ri * math.sin(a1))])
        b.box("calliper", pts)


def _hub(b, w, Rb, mat, nuts=5, cap="hubcap"):
    rh = Rb * 0.33
    y = 0.50 * w
    b.revolve(mat, [(y - 0.03, rh), (y, rh), (y + 0.006, rh * 0.92)], seg=32, cap_end=True)
    # wheel nuts on a pitch circle
    pc = rh * 0.62
    for k in range(nuts):
        a = 2 * math.pi * k / nuts + math.pi / 2
        cx, cz = pc * math.cos(a), pc * math.sin(a)
        _nut(b, cx, cz, y + 0.006, 0.011)
    # centre cap
    b.revolve(cap, [(y + 0.004, rh * 0.36), (y + 0.016, rh * 0.32), (y + 0.02, rh * 0.18)], seg=24, cap_end=True)


def _nut(b, cx, cz, y, r):
    bm = b._bm("rim_dark")
    n = 6
    base = [bm.verts.new(b.P(cx + r * math.cos(2 * math.pi * k / n), y, cz + r * math.sin(2 * math.pi * k / n))) for k in range(n)]
    top = [bm.verts.new(b.P(cx + r * 0.8 * math.cos(2 * math.pi * k / n), y + 0.014, cz + r * 0.8 * math.sin(2 * math.pi * k / n))) for k in range(n)]
    for k in range(n):
        m = (k + 1) % n
        bm.faces.new((base[k], base[m], top[m], top[k])).smooth = False
    bm.faces.new(top).smooth = False


def _spokes(b, w, Rb, mat, count, split):
    """Spokes from the hub out to the lip, dished: the outer end sits further out than the hub."""
    rh = Rb * 0.30
    ro = Rb - 0.006
    for k in range(count):
        base = 2 * math.pi * k / count + math.pi / 2
        for off in ((-split / 2, split / 2) if split else (0.0,)):
            a = base + off
            wi, wo = (0.034, 0.03) if split else (0.07, 0.055)  # widths at hub and rim
            t = 0.028  # depth along the axle
            yi, yo = 0.52 * w, 0.74 * w  # dish
            pts = []
            for dy in (-t, 0.0):
                c, s = math.cos(a), math.sin(a)
                px, pz = -s, c  # sideways in the wheel plane
                p0 = (rh * c - px * wi / 2, yi + dy, rh * s - pz * wi / 2)
                p1 = (ro * c - px * wo / 2, yo + dy, ro * s - pz * wo / 2)
                p2 = (ro * c + px * wo / 2, yo + dy, ro * s + pz * wo / 2)
                p3 = (rh * c + px * wi / 2, yi + dy, rh * s + pz * wi / 2)
                pts.extend([p0, p1, p2, p3])
            b.box(mat, pts)


def _steel_face(b, w, Rb):
    """Pressed steel centre: a dished disc with eight vent holes (dark insets)."""
    y_lip, y_hub = 0.70 * w, 0.46 * w
    prof = [(y_lip, Rb - 0.01), (y_lip - 0.01, Rb * 0.86), (y_hub + 0.04, Rb * 0.62), (y_hub + 0.02, Rb * 0.42), (y_hub, Rb * 0.3)]
    b.revolve("rim_steel", prof, seg=SEG)
    rv = Rb * 0.73
    # axial position of the pressed face at the vent radius (profile runs outer -> inner)
    yv = prof[0][0]
    for (y0, r0), (y1, r1) in zip(prof, prof[1:]):
        if r1 <= rv <= r0:
            yv = y0 + (y1 - y0) * (r0 - rv) / (r0 - r1)
            break
    for k in range(8):
        a = 2 * math.pi * k / 8 + math.pi / 8
        # vent holes: dark insets just proud of the pressed face
        b.disc("tyre", yv + 0.004, 0.03, seg=12, cx=rv * math.cos(a), cz=rv * math.sin(a))
    # chrome-free hub cap
    b.revolve("hubcap", [(y_hub - 0.01, Rb * 0.34), (y_hub + 0.02, Rb * 0.33), (y_hub + 0.045, Rb * 0.2), (y_hub + 0.05, 0.001)], seg=32)


def build_wheel(name, centre, radius, width, outboard, style="alloy", parent=None):
    R, w = radius, width / 2
    Rb = R * 0.62  # bead seat: 17" rim in a 0.7 m tyre
    b = _Builder(centre, outboard)
    _tyre(b, R, w, Rb)
    if style == "steel":
        _rim_barrel(b, w, Rb, "rim_steel")
        _steel_face(b, w, Rb)
        _brake(b, w, Rb)
    else:
        mat = "rim_dark" if style == "dark" else "rim_alloy"
        _rim_barrel(b, w, Rb, mat)
        _spokes(b, w, Rb, mat, 6 if style == "dark" else 5, 0.0 if style == "dark" else math.radians(9))
        _hub(b, w, Rb, mat)
        _brake(b, w, Rb)
    return b.finish(name, parent)
