"""
Building blocks for weapons, in the game's own coordinates: x to the right (the side brass leaves by), y up,
z towards the muzzle, metres. Everything ends up in Blender's (forward -Y, up +Z, +X = the game's left).

    g = Gun("vx9")
    steel = g.finish("steel", "#1d1f21", .4, .85, bare="#8d9093")
    g.put("body", slab("lower", [(0, 0), (.1, 0, .004), ...], .03, steel))
    g.point("muzzle", 0, .008, .345)
    g.build(out)

Shapes: `slab` (sheet or milled part from an outline, with holes and rounded edges), `tube` (a body through cross
sections), `turn` (turned part), `grip`, `rail`, `screw`, `pin`, `wire`; `carve` cuts one out of another.
Edges are to be rounded by a corner radius or a bevel: normals follow the large faces (smart.Set.soften), so flat stays
flat and an edge looks rounded. A corner left sharp stays sharp.
"""
import math
import os
import tempfile

import bpy
import bmesh
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

import fl
import smart

TMP = tempfile.mkdtemp(prefix="gun_")
RAD = math.radians


def B(x, y, z):
    """A point of the game in Blender."""
    return Vector((-x, -z, y))


# ---------------------------------------------------------------------- outlines
def rounded(pts, seg=4):
    """Corners (a, b[, r]) of an outline: r rounds one off with an arc. Always the same number of points for the same corners."""
    out, n = [], len(pts)
    for i, p in enumerate(pts):
        r = p[2] if len(p) > 2 else 0
        c = Vector(p[:2])
        if r <= 0:
            out.append((c.x, c.y))
            continue
        a, b = Vector(pts[i - 1][:2]) - c, Vector(pts[(i + 1) % n][:2]) - c
        la, lb = a.length, b.length
        a, b = a / la, b / lb
        ang = math.acos(max(-1, min(1, a.dot(b))))
        if ang > math.pi - 0.02:
            out += [(c.x, c.y)] if seg < 1 else [tuple(c + (b * (k / seg - 0.5) if k / seg > 0.5 else a * (0.5 - k / seg)) * min(r, la, lb) * 0.5) for k in range(seg + 1)]
            continue
        d = min(r / math.tan(ang / 2), 0.49 * la, 0.49 * lb)
        q = d * math.tan(ang / 2)
        mid = c + (a + b).normalized() * (q / math.sin(ang / 2))
        s, e = c + a * d - mid, c + b * d - mid
        a0, a1 = math.atan2(s.y, s.x), math.atan2(e.y, e.x)
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(seg + 1):
            t = a0 + da * k / seg
            out.append((mid.x + math.cos(t) * q, mid.y + math.sin(t) * q))
    return out


def area(loop):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1])) / 2


def inset(loop, d):
    """The outline moved to its left by d (inwards when it runs counter-clockwise)."""
    out, n = [], len(loop)
    for i in range(n):
        p, a, b = Vector(loop[i]), Vector(loop[i - 1]), Vector(loop[(i + 1) % n])
        u, v = (p - a), (b - p)
        if u.length < 1e-9 or v.length < 1e-9:
            u = u if u.length > 1e-9 else v
            v = v if v.length > 1e-9 else u
        n1, n2 = Vector((-u.y, u.x)).normalized(), Vector((-v.y, v.x)).normalized()
        m = n1 + n2
        if m.length < 1e-6:
            m = n1
        m.normalize()
        out.append(p + m * (d / max(0.35, m.dot(n1))))
    # a rounding smaller than the inset would fold over: its points meet where the straight lines beside it do
    U = [(Vector(loop[(i + 1) % n]) - Vector(loop[i])) for i in range(n)]
    for _ in range(3):
        bad = [U[i].length < 1e-9 or (out[(i + 1) % n] - out[i]).dot(U[i]) < 0 for i in range(n)]
        if not any(b and U[i].length > 1e-9 for i, b in enumerate(bad)) or all(bad):
            break
        for a in [i for i in range(n) if bad[i] and not bad[i - 1]]:
            b = a
            while bad[(b + 1) % n]:
                b += 1
            u, v = U[a - 1].normalized(), U[(b + 1) % n].normalized()
            p, q = Vector(loop[a]) + Vector((-u.y, u.x)) * d, Vector(loop[(b + 1) % n]) + Vector((-v.y, v.x)) * d
            c = u.x * v.y - u.y * v.x
            x = p + u * (((q - p).x * v.y - (q - p).y * v.x) / c) if abs(c) > 0.05 else (p + q) / 2
            for i in range(a, b + 2):
                out[i % n] = x
    return [tuple(p) for p in out]


def rrect(w, h, r, cx=0.0, cy=0.0, seg=4):
    """Rounded rectangle as a closed outline."""
    return rounded([(cx - w / 2, cy - h / 2, r), (cx + w / 2, cy - h / 2, r), (cx + w / 2, cy + h / 2, r), (cx - w / 2, cy + h / 2, r)], seg)


def mirror(half, seg=2):
    """Cross section from its right half, listed from the bottom up: (x, y[, r]) with x >= 0."""
    left = [(-p[0], *p[1:]) for p in reversed(half) if p[0] > 1e-9]
    return rounded(list(half) + left, seg)


def move(loop, dx=0.0, dy=0.0, k=1.0, ky=None):
    return [(p[0] * k + dx, p[1] * (k if ky is None else ky) + dy) for p in loop]


def turned(pts, deg, about=(0, 0)):
    """An outline turned about a point (corner radii are kept)."""
    c, s = math.cos(RAD(deg)), math.sin(RAD(deg))
    return [(about[0] + (p[0] - about[0]) * c - (p[1] - about[1]) * s, about[1] + (p[0] - about[0]) * s + (p[1] - about[1]) * c, *p[2:]) for p in pts]


def raked(z0, z1, y0, y1, r=0.0, rake=0.25):
    """A slot leaning forward by the maker's angle (rake = way along z per way up)."""
    m = (y0 + y1) / 2
    return [(z0 + (y0 - m) * rake, y0, r), (z1 + (y0 - m) * rake, y0, r), (z1 + (y1 - m) * rake, y1, r), (z0 + (y1 - m) * rake, y1, r)]


# ---------------------------------------------------------------------- meshes
def mesh(name, bm, mat):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    if mat is not None:
        me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


PLANES = {
    "side": lambda u, v, n: B(n, v, u),  # outline (z, y), thickness across
    "top": lambda u, v, n: B(v, n, u),  # outline (z, x), thickness upwards
    "front": lambda u, v, n: B(u, v, n),  # outline (x, y), thickness along the barrel
}


def slab(name, outline, w, mat=None, at=0.0, holes=(), bevel=0.0012, seg=2, plane="side", shape=None, arc=4):
    """A part of even thickness w, its middle at `at`. Outline and holes: corners (a, b[, r]). shape(u, v, n) → (u, v, n) bends it afterwards."""
    loops = []
    for i, o in enumerate([outline, *holes]):
        lp = rounded(o, arc)
        if (area(lp) > 0) != (i == 0):
            lp.reverse()
        loops.append(lp)
    b = min(bevel, w * 0.49)
    steps = [(0.0, 0.0)] if b <= 0 else [(b * (1 - math.sin(k / seg * math.pi / 2)), b * (1 - math.cos(k / seg * math.pi / 2))) for k in range(seg + 1)]
    # from one face over the wall to the other: (how far in from the outline, height)
    rows = [(i, -w / 2 + d) for i, d in steps] + [(i, w / 2 - d) for i, d in reversed(steps)]
    P, bm, grid = PLANES[plane], bmesh.new(), []
    for lp in loops:
        rings = {}
        ring = []
        for i, h in rows:
            if i not in rings:
                rings[i] = inset(lp, i) if i > 0 else lp
            row = []
            for u, v in rings[i]:
                q = (u, v, at + h)
                row.append(bm.verts.new(P(*(shape(*q) if shape else q))))
            ring.append(row)
        for a, c in zip(ring, ring[1:]):
            for k in range(len(lp)):
                j = (k + 1) % len(lp)
                quad(bm, a[k], a[j], c[j], c[k])
        grid.append(ring)
    flat = [[Vector((*p, 0)) for p in (inset(lp, steps[0][0]) if steps[0][0] > 0 else lp)] for lp in loops]
    tris = tessellate_polygon(flat)
    for side in (0, -1):
        vs = [v for ring in grid for v in ring[side]]
        for t in tris:
            face(bm, [vs[k] for k in t])
    tidy(bm)
    return mesh(name, bm, mat)


def quad(bm, *v):
    face(bm, v)


def face(bm, v):
    v = [x for i, x in enumerate(v) if x not in v[:i]]
    if len(v) > 2:
        try:
            bm.faces.new(v)
        except ValueError:
            pass


def tidy(bm):
    """Triangles of a flat face become few large faces again: better normals, fewer texture islands."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_limit(bm, angle_limit=RAD(0.5), verts=[], edges=[e for e in bm.edges if len(e.link_faces) == 2 and len(e.link_faces[0].verts) == 3 and len(e.link_faces[1].verts) == 3])


def tube(name, stations, mat=None, ends=(0.001, 0.001), seg=2, wall=0.0, deep=0.03, axis="z", shape=None):
    """
    A body through cross sections [(z, outline), ...] with equal numbers of points. `ends`: how far its ends are rounded.
    wall > 0: its front end is open, with walls that thick, `deep` deep. axis 'y': sections lie flat, (x, z) at a height.
    shape(x, y, z) → (x, y, z) bends it afterwards.
    """
    def P(a, b, t):
        q = (a, b, t) if axis == "z" else (a, t, b)
        return B(*(shape(*q) if shape else q))
    up = 1 if stations[-1][0] > stations[0][0] else -1
    S = [(t, lp if area(lp) > 0 else list(reversed(lp))) for t, lp in stations]
    rows = []
    b0, b1 = ends
    if b0 > 0:
        t, lp = S[0]
        nx = (S[1][0] - t) * up
        for k in range(seg):
            a = k / seg * math.pi / 2
            rows.append((t + up * min(b0, nx * 0.9) * (1 - math.cos(a)), inset(lp, b0 * (1 - math.sin(a)))))
        rows.append((t + up * min(b0, nx * 0.9), lp))
        S = [(t + up * min(b0, nx * 0.9), lp), *S[1:]][1:]
    tail = []
    if b1 > 0:
        t, lp = S[-1]
        S = S[:-1]
        prev = (S[-1] if S else rows[-1])[0]
        d = min(b1, abs(t - prev) * 0.9)
        tail = [(t - up * d, lp)] + [(t - up * d * (1 - math.sin(k / seg * math.pi / 2)), inset(lp, b1 * (1 - math.cos(k / seg * math.pi / 2)))) for k in range(1, seg + 1)]
        end = (t, inset(lp, b1))
    else:
        end = S[-1]
    rows += S + tail
    if wall > 0:
        t, lp = end
        rows += [(t, inset(lp, max(0.0004, wall - b1))), (t - up * deep, inset(lp, max(0.0004, wall - b1)))]
    bm = bmesh.new()
    vs = [[bm.verts.new(P(a, b, t)) for a, b in lp] for t, lp in rows]
    n = len(vs[0])
    for lp in vs:
        assert len(lp) == n, f"{name}: sections with {n} and {len(lp)} points"
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            quad(bm, a[i], a[j], b[j], b[i])
    face(bm, vs[0])
    face(bm, vs[-1])
    return mesh(name, bm, mat)


def turn(name, prof, mat=None, x=0.0, y=0.0, z=0.0, axis="z", seg=24, shape=None, phase=0.0):
    """Turned part: profile [(along, radius), ...] about an axis through (x, y, z). shape(angle, along) scales the radius (flutes, flats)."""
    P = {"z": lambda t, c, s: B(x + c, y + s, z + t), "x": lambda t, c, s: B(x + t, y + c, z + s), "y": lambda t, c, s: B(x + c, y + t, z + s)}[axis]
    bm = bmesh.new()
    rows = []
    for t, r in prof:
        if r <= 1e-7:
            rows.append([bm.verts.new(P(t, 0, 0))])
            continue
        row = []
        for i in range(seg):
            a = 2 * math.pi * (i + phase) / seg
            k = r * (shape(a, t) if shape else 1.0)
            row.append(bm.verts.new(P(t, math.cos(a) * k, math.sin(a) * k)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            quad(bm, a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)])
    for r in (rows[0], rows[-1]):
        if len(r) > 1:
            face(bm, r)
    return mesh(name, bm, mat)


def hexa(a):
    """Radius of a hexagon about its corners' circle, for `turn(shape=…)`."""
    return math.cos(math.pi / 6) / math.cos((a % (math.pi / 3)) - math.pi / 6)


def screw(x, y, z, mat, axis="x", r=0.0032, h=0.0014, way=1, kind="hex"):
    """Head of a screw with its socket; `way`: which way it looks along its axis."""
    f = way
    if kind == "slot":
        o = turn("screw", [(0, r), (f * h * 0.7, r), (f * h, r * 0.8)], mat, x, y, z, axis, 14)
        c = slab("cut", rrect(r * 2.4, r * 0.34, 0), h, None, plane="front", bevel=0)
        place(c, axis, x, y, z, f * h)
        return carve(o, c)
    # the socket is a six-sided hole
    bm_prof = [(0, r), (f * h * 0.62, r), (f * h, r * 0.82), (f * h, r * 0.56), (f * h * 0.25, r * 0.5), (f * h * 0.25, 0)]
    o = turn("screw", bm_prof, mat, x, y, z, axis, 12, shape=lambda a, t, z1=f * h * 0.25: 1.0)
    return o


def pin(y, z, mat, w, r=0.0024, x=0.0, seg=12):
    """A pin through the weapon, w wide."""
    return turn("pin", [(-w / 2, r * 0.72), (-w / 2 + 0.0005, r), (w / 2 - 0.0005, r), (w / 2, r * 0.72)], mat, x, y, z, "x", seg)


def place(o, axis, x, y, z, along=0.0):
    """Moves something made about the origin with its thickness along z so that this points along an axis."""
    from mathutils import Matrix
    # thickness is along the game's z = Blender's -y
    r = {"z": Matrix.Identity(4), "x": Matrix.Rotation(math.pi / 2, 4, "Z"), "y": Matrix.Rotation(-math.pi / 2, 4, "X")}[axis]
    d = {"z": (0, 0, along), "x": (along, 0, 0), "y": (0, along, 0)}[axis]
    o.data.transform(Matrix.Translation(B(x + d[0], y + d[1], z + d[2])) @ r)
    return o


def wire(name, pts, r, mat=None, seg=10, bend=0.0):
    """A bent bar along points (x, y, z); `bend` rounds its corners off."""
    if bend > 0 and len(pts) > 2:
        out = [pts[0]]
        for a, p, c in zip(pts, pts[1:], pts[2:]):
            a, p, c = Vector(a), Vector(p), Vector(c)
            u, v = a - p, c - p
            d = min(bend, u.length * 0.49, v.length * 0.49)
            u, v = p + u.normalized() * d, p + v.normalized() * d
            out += [tuple(u.lerp(p, t).lerp(p.lerp(v, t), t)) for t in (0, 0.25, 0.5, 0.75, 1)]
        pts = [*out, pts[-1]]
    P = [B(*p) for p in pts]
    bm = bmesh.new()
    rows, side = [], None
    for i, p in enumerate(P):
        d = ((P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])).normalized()
        side = d.orthogonal().normalized() if side is None else (side - d * side.dot(d)).normalized()
        up = d.cross(side)
        rows.append([bm.verts.new(p + (side * math.cos(2 * math.pi * k / seg) + up * math.sin(2 * math.pi * k / seg)) * r) for k in range(seg)])
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            quad(bm, a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i])
    face(bm, rows[0])
    face(bm, rows[-1])
    return mesh(name, bm, mat)


def rail(z0, z1, y, mat, x=0.0, roll=0.0, w=0.0212, feet=None, first=0.004):
    """
    Accessory rail (MIL-STD-1913 sizes): y is the height of its top, the line optics stand on. roll: degrees about the
    barrel axis at (x, y) for one on the side; feet: how far its base goes down.
    """
    from mathutils import Matrix
    h, low = 0.0094, 0.0094 - 0.003  # height above the flat, of which teeth
    t = [(w / 2 - 0.0025, -0.0061), (w / 2, -0.0036), (w / 2, -0.0024), (w / 2 - 0.0024, 0.0)]
    tooth = [(p[0], p[1]) for p in t] + [(-p[0], p[1]) for p in reversed(t)]
    base = [(0.0078, -(feet or h)), (0.0078, -0.0061), (w / 2 - 0.0025, -0.0061), (w / 2 - 0.0006, -0.0042), (w / 2 - 0.0012, -0.003)]
    base = base + [(-p[0], p[1]) for p in reversed(base)]
    parts = [slab("rail", base, z1 - z0, mat, (z0 + z1) / 2, bevel=0.0004, seg=1, plane="front")]
    n = int((z1 - z0 - first) / 0.01001)
    for i in range(n + 1):
        c = z0 + first / 2 + 0.00239 + i * 0.01001
        if c + 0.0024 > z1:
            break
        parts.append(slab("tooth", tooth, 0.00478, mat, c, bevel=0.0004, seg=1, plane="front"))
    o = fl.join(parts, "rail")
    m = Matrix.Translation(B(x, y, 0)) @ Matrix.Rotation(RAD(roll), 4, "Y")
    o.data.transform(m)
    return o


def grip(name, top, foot, stations, mat, seg=22, ends=(0.0, 0.004), square=2.6):
    """
    A handle along the line from `top` to `foot` (z, y): stations (share of the way, width, to the front, to the back),
    measured across the line. square: 2 = oval, more = fuller.
    """
    a, b = Vector(top), Vector(foot)
    d = (b - a)
    L = d.length
    d /= L
    f = Vector((-d.y, d.x))  # across the line, towards the muzzle
    if f.x < 0:
        f = -f
    rows = []

    def ring(t, w, fr, bk, cut=0.0):
        c = a + d * (L * t)
        row = []
        for i in range(seg):
            an = 2 * math.pi * i / seg
            cx, sx = math.cos(an), math.sin(an)
            k = 2 / square
            x = math.copysign(abs(sx) ** k, sx) * (w / 2 - cut)
            q = math.copysign(abs(cx) ** k, cx) * ((fr if cx > 0 else bk) - cut)
            p = c + f * q
            row.append((x, p.y, p.x))
        return row
    st = list(stations)
    if ends[0] > 0:
        rows.append(ring(st[0][0], *st[0][1:], ends[0]))
        st[0] = (st[0][0] + ends[0] / L, *st[0][1:])
    e = st[-1]
    if ends[1] > 0:
        st[-1] = (e[0] - ends[1] / L, *e[1:])
    rows += [ring(*s) for s in st]
    if ends[1] > 0:
        rows += [ring(e[0] - ends[1] / L * 0.3, *e[1:], ends[1] * 0.3), ring(e[0], *e[1:], ends[1])]
    bm = bmesh.new()
    vs = [[bm.verts.new(B(*p)) for p in r] for r in rows]
    for p, q in zip(vs, vs[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            quad(bm, p[i], p[j], q[j], q[i])
    face(bm, vs[0])
    face(bm, vs[-1])
    return mesh(name, bm, mat)


def volume(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    v = bm.calc_volume()
    bm.free()
    return v


def carve(o, *tools):
    """Cuts tools out of a part; they are used up. Those of one list must not touch each other; the next one or list is cut afterwards."""
    mat = o.data.materials[0]
    for t in tools:
        flat = list(t) if isinstance(t, (list, tuple)) else [t]
        tool = fl.join(flat, "tool") if len(flat) > 1 else flat[0]
        was, whole = volume(o), o.data.copy()
        for solver in ("MANIFOLD", "EXACT", "FLOAT"):
            o.data = whole.copy()
            bpy.context.view_layer.update()
            md = o.modifiers.new("cut", "BOOLEAN")
            md.operation, md.solver, md.object = "DIFFERENCE", solver, tool
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier=md.name)
            left = volume(o)
            if 0.02 * was < left < was * 0.99999:
                break
            print(f"  {o.name} without {tool.name} ({len(flat)}): {solver} {was * 1e6:.2f} -> {left * 1e6:.2f} cm3")
        else:
            raise RuntimeError(f"{tool.name} cannot be cut out of {o.name}")
        bpy.data.objects.remove(tool, do_unlink=True)
    me = o.data
    # the walls of a cut belong to what is cut
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
        p.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=2e-6)
    bm.to_mesh(me)
    bm.free()
    me.validate(clean_customdata=False)
    return o


def chamfer(o, w, over=60, seg=1, where=None):
    """Breaks the sharp edges of a part (those steeper than `over` degrees), for example after carving. where(x, y, z): only there."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    es = []
    for e in bm.edges:
        if len(e.link_faces) != 2 or abs(e.calc_face_angle(0.0)) < RAD(over):
            continue
        m = (e.verts[0].co + e.verts[1].co) / 2
        if where is None or where(-m.x, m.z, -m.y):
            es.append(e)
    bmesh.ops.bevel(bm, geom=es, offset=w, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True, miter_outer="ARC" if seg > 1 else "SHARP")
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=2e-6)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(o.data)
    bm.free()
    o.data.validate(clean_customdata=False)
    return o


def copy(o, dx=0.0, dy=0.0, dz=0.0, flip=False, name=None):
    """A second one of a part, moved, or mirrored to the other side."""
    from mathutils import Matrix
    c = bpy.data.objects.new(name or o.name, o.data.copy())
    bpy.context.scene.collection.objects.link(c)
    if flip:
        c.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        c.data.flip_normals()
    c.data.transform(Matrix.Translation(B(dx, dy, dz)))
    return c


# ---------------------------------------------------------------------- what can be seen
EYE = Vector((-0.14, 0.20, -0.36))  # of the player, from the weapon held at the hip


def sphere_dirs(n):
    out = []
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r, a = math.sqrt(1 - y * y), i * math.pi * (3 - math.sqrt(5))
        out.append(Vector((math.cos(a) * r, y, math.sin(a) * r)))
    return out


def seen(o, rays=90, reach=0.8):
    """For each face of a part the share of the directions before it that lead out into the open."""
    from mathutils.bvhtree import BVHTree
    me = o.data
    me.calc_loop_triangles()
    co = [v.co.copy() for v in me.vertices]
    tree = BVHTree.FromPolygons(co, [tuple(t.vertices) for t in me.loop_triangles], all_triangles=True)
    dirs, share = sphere_dirs(rays), [0.0] * len(me.polygons)
    for t in me.loop_triangles:
        if share[t.polygon_index] > 0.4:
            continue
        n = me.polygons[t.polygon_index].normal
        ahead = [d for d in dirs if d.dot(n) > 0.05]
        a, b, c = (co[i] for i in t.vertices)
        m = (a + b + c) / 3
        for p in (m, m.lerp(a, 0.97), m.lerp(b, 0.97), m.lerp(c, 0.97), m.lerp((a + b) / 2, 0.97), m.lerp((b + c) / 2, 0.97), m.lerp((c + a) / 2, 0.97)):
            q = p + n * 3e-5
            free = sum(tree.ray_cast(q, d, reach)[0] is None for d in ahead) / max(1, len(ahead))
            if free > share[t.polygon_index]:
                share[t.polygon_index] = free
    return share


def strip(o):
    """Takes away the faces nobody can ever see, inside other parts; returns how many."""
    gone = {i for i, s in enumerate(seen(o)) if s <= 0}
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in gone], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    return len(gone)


def worth(o):
    """How finely each face is to be painted: what the player has before the eye most, what is hidden or below least."""
    out = []
    for p, open_ in zip(o.data.polygons, seen(o, 48)):
        c, n = p.center, p.normal
        v = Vector((-c.x, c.z, -c.y)) - EYE
        d = v.length
        ahead = v.z / d > 0.55
        w = (0.5 + 0.5 * min(1.0, open_ / 0.3)) * (min(1.35, max(0.8, 0.5 / d)) if ahead else 0.8)
        w *= 1.2 if ahead and -(-n.x * v.x + n.z * v.y - n.y * v.z) / d > 0.1 else 0.9
        out.append(w * (0.8 if n.z < -0.8 else 1.0))
    return out


# ---------------------------------------------------------------------- lettering
def lettering(text, bold=True, track=0.04, lines=1.12):
    """Text as a grey picture in the game's own typeface; returns (path, width / height)."""
    import sys
    from PIL import Image, ImageDraw, ImageFont
    sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "hall"))
    from fonts import folder
    px = 96
    font = ImageFont.truetype(os.path.join(folder(), "b700.ttf" if bold else "b600.ttf"), px)
    rows = text.split("\n")
    gap = track * px

    def width(t):
        return sum(font.getlength(c) + gap for c in t) - gap
    w, h = int(max(width(t) for t in rows)) + 12, int(px * 0.74 + (len(rows) - 1) * px * lines) + 12
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    for i, t in enumerate(rows):
        x = 6.0
        for c in t:
            d.text((x, 6 + px * 0.70 + i * px * lines), c, fill=255, font=font, anchor="ls")
            x += font.getlength(c) + gap
    p = os.path.join(TMP, f"{abs(hash((text, bold, track))):x}.png")
    im.save(p)
    return p, w / h


def mark(text, z, y, h, side="left", colour="#c9c6bb", beyond=0.0, bold=True, track=0.04, engrave=0.0, strength=1.0):
    """Lettering on a side of the weapon, h high (all its lines together), centred at (z, y). engrave > 0: cut into it."""
    p, k = lettering(text, bold, track)
    left = side == "left"
    return dict(image=p, side="+x" if left else "-x", beyond=beyond if left else -beyond, at=(-z, y), size=(h * k, h), colour=colour, flip=1 if left else -1, engrave=engrave, strength=strength)


# ---------------------------------------------------------------------- the weapon
class Gun:
    # the parts the game moves, changes or takes off on their own (engine/assets.ts); all else is "body"
    NODES = ("mag", "bolt", "tip", "barrel", "trigger", "charge", "shell")
    FAR = 1900, 0.11  # triangles of the whole weapon in somebody else's hands: that many, or that share of all if it is more

    def __init__(self, id, size=1024, samples=20):
        fl.reset()
        self.id, self.samples = id, samples
        self.S = smart.Set("wpn_" + id, size, solid=True)
        self.root = fl.empty("w_" + id)
        self.parts, self.paint, self.pivots, self.plain = {}, set(), {}, {}

    def finish(self, key, colour, rough, metal=0.0, paint=False, **k):
        """A finish of blender/lib/smart.py; paint: a weapon camo goes over it."""
        m = self.S.finish(key, colour, rough, metal, **k)
        self.plain[m.name] = (colour, rough, metal)
        if paint:
            self.paint.add(m.name)
        return m

    def put(self, group, *parts):
        for p in parts:
            if isinstance(p, (list, tuple)):
                self.put(group, *p)
            else:
                assert len(p.data.materials) == 1 and p.data.materials[0], f"{p.name}: materials {list(p.data.materials)}"
                self.parts.setdefault(group, []).append(p)

    def point(self, name, x, y, z):
        fl.empty(name, B(x, y, z), self.root)

    def pivot(self, group, x, y, z):
        """Where a moving part turns or is held."""
        self.pivots[group] = (x, y, z)

    def barrel(self, a, b, short, long, y):
        """
        The "barrel" group can be had shorter and longer: what of it lies between a and b (nothing but plain barrel) gives way, what
        lies beyond b goes along, with all that stands on it (muzzle device, front sight). short, long: by how much.
        """
        for n, z in dict(barrel_a=a, barrel_b=b, barrel_short=b + short, barrel_long=b + long).items():
            self.point(n, 0, y, z)

    @staticmethod
    def layers(parts):
        """
        Sorts the parts of a group into as few layers as possible in which no two touch, and marks their faces with the layer. Each
        layer is baked as an object: what is let into something else would make that look thin there, and worn.
        """
        box, of = [], []
        for o in parts:
            co = [o.matrix_world @ v.co for v in o.data.vertices]
            box.append(([min(c[i] for c in co) - 0.001 for i in range(3)], [max(c[i] for c in co) + 0.001 for i in range(3)]))
        for i, (lo, hi) in enumerate(box):
            taken = {of[j] for j in range(i) if all(box[j][0][k] < hi[k] and box[j][1][k] > lo[k] for k in range(3))}
            of.append(next(k for k in range(len(parts) + 1) if k not in taken))
            a = parts[i].data.attributes.new("layer", "INT", "FACE")
            a.data.foreach_set("value", [of[i]] * len(parts[i].data.polygons))

    @staticmethod
    def split(o, values):
        """An object for each layer of a group, each with the values of its faces."""
        of = [d.value for d in o.data.attributes["layer"].data]
        out = []
        for k in sorted(set(of)):
            c = o.copy()
            c.data = o.data.copy()
            c.name = f"{o.name}.layer{k}"
            bpy.context.scene.collection.objects.link(c)
            bm = bmesh.new()
            bm.from_mesh(c.data)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i, l in enumerate(of) if l != k], context="FACES")
            bm.to_mesh(c.data)
            bm.free()
            out.append((c, [v for v, l in zip(values, of) if l == k]))
        return out

    def far(self, obs):
        """The whole weapon once more, with few triangles: small parts left out, the rest made simpler."""
        parts = []
        for g, o in obs.items():
            if g != "trigger":
                c = o.copy()
                c.data = o.data.copy()
                bpy.context.scene.collection.objects.link(c)
                parts.append(c)
        one = fl.join(parts, "far")
        bm = bmesh.new()
        bm.from_mesh(one.data)
        left, small = set(bm.verts), []
        while left:
            stack = [left.pop()]
            piece = list(stack)
            while stack:
                for e in stack.pop().link_edges:
                    for v in e.verts:
                        if v in left:
                            left.remove(v)
                            stack.append(v)
                            piece.append(v)
            lo, hi = [min(v.co[i] for v in piece) for i in range(3)], [max(v.co[i] for v in piece) for i in range(3)]
            if math.dist(lo, hi) < 0.016:
                small += piece
        bmesh.ops.delete(bm, geom=small, context="VERTS")
        bm.to_mesh(one.data)
        bm.free()
        n = fl.tri_count([one])
        few = max(self.FAR[0], n * self.FAR[1])
        if n > few:
            md = one.modifiers.new("few", "DECIMATE")
            md.ratio, md.use_collapse_triangulate = few / n, True
            bpy.context.view_layer.objects.active = one
            bpy.ops.object.modifier_apply(modifier=md.name)
        smart.Set.soften(one)
        one.parent = self.root
        return one

    def build(self, path, draft=False, extras=None):
        if os.environ.get("COUNT"):
            many = sorted(((fl.tri_count([o]), g, o.name) for g, parts in self.parts.items() for o in parts), reverse=True)
            print("  " + ", ".join(f"{g}/{n} {t}" for t, g, n in many[:24]))
        for parts in self.parts.values():
            self.layers(parts)
        obs = {g: fl.join(parts, g) for g, parts in self.parts.items()}
        for g, o in obs.items():
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            o.data.validate(clean_customdata=False)
        before = fl.tri_count(obs.values())
        gone = sum(strip(o) for o in obs.values())
        print(f"  w_{self.id}: {gone} faces nobody can see taken away, {before} -> {fl.tri_count(obs.values())} triangles", flush=True)
        if draft:
            for o in obs.values():
                for i, m in enumerate(list(o.data.materials)):
                    c, r, k = self.plain[m.name]
                    o.data.materials[i] = fl.mat("draft_" + m.name, c, rough=r, metal=k)
                smart.Set.soften(o)
        else:
            names = {n: f"wpn_{'body' if n in self.paint else 'metal'}_{self.id}" for n in self.S.fins}
            cut = {g: self.split(o, worth(o)) for g, o in obs.items()}
            for o in obs.values():
                bpy.data.objects.remove(o)
            all_ = [c for l in cut.values() for c in l]
            print(f"  w_{self.id}: baked in {len(all_)} layers ({', '.join(f'{g} {len(l)}' for g, l in cut.items() if len(l) > 1)})", flush=True)
            self.S.bake([o for o, _ in all_], samples=self.samples, faces={o.name: v for o, v in all_}, margin=0.0035 if self.S.size <= 1024 else 0.0026, names=names, soft=True, apart=[[o for o, _ in l] for l in cut.values()])
            obs = {g: fl.join([o for o, _ in l], g) for g, l in cut.items()}
        for o in obs.values():
            o.data.attributes.remove(o.data.attributes["layer"])
        far = self.far(obs) if "body" in obs and fl.tri_count(obs.values()) > self.FAR[0] * 2 else None
        for g, o in obs.items():
            p = self.pivots.get(g)
            if p:
                o.data.transform(__import__("mathutils").Matrix.Translation(-B(*p)))
                o.location = B(*p)
            o.parent = self.root
        n = fl.tri_count(obs.values())
        size = fl.export_glb(path, extras or {})
        if far:
            print(f"  w_{self.id}: from afar {fl.tri_count([far])} triangles")
            if os.environ.get("FAR"):  # a look at that version
                for o in obs.values():
                    o.hide_render = True
            else:
                far.hide_render = True
        print(f"  w_{self.id}: {n} triangles ({', '.join(f'{g} {fl.tri_count([o])}' for g, o in obs.items())}), {size // 1024} KB")
        return obs


def preview(out, views, size=(1400, 700), samples=40, light=1.0, transform="AgX"):
    """Pictures of what stands in the scene. views: name -> (eye x, y, z, target x, y, z, lens mm), in the game's coordinates."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.36, 0.4, 0.45, 1), 0.55 * light
    for at, e, s in (((-0.9, 1.5, 0.5), 34, 0.9), ((1.3, 0.8, -0.6), 16, 1.2), ((-0.2, 0.7, -1.4), 10, 0.7), ((0.3, -0.9, 0.7), 5, 1.0)):
        li = bpy.data.lights.new("l", "AREA")
        li.energy, li.size = e * light, s
        lo = bpy.data.objects.new("l", li)
        lo.location = B(*at)
        lo.rotation_euler = (-lo.location).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(lo)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    cam.data.clip_start = 0.004
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.view_settings.view_transform = transform
    for name, v in views.items():
        a, b = B(*v[:3]), B(*v[3:6])
        cam.location = a
        cam.rotation_euler = (b - a).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = v[6]
        sc.render.filepath = os.path.join(out, name + ".png")
        bpy.ops.render.render(write_still=True)
