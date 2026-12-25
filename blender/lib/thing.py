"""
What is held in hands and taken apart there: grenades with a pin and a lever, a jar with a lid, a box that opens.
Several things share one texture set; every moving part is a node of its own, with its origin where it turns or is held.

    t = Things("items", 2048)
    steel = t.finish("steel", "#8d9093", .35, .95)
    with t.thing("g_frag", weight=1.2):
        t.put("body", gun.turn(...))
        t.put("pin", gun.wire(...))
        t.pivot("pin", x, y, z)
    t.build(out)

All in the game's coordinates as in gun.py: x right, y up, z away from whoever holds it; the origin is the middle of the thing.
The file has a node p_<thing> with one node per part under it, each with one mesh.
"""
import math
import os
from contextlib import contextmanager

import bpy
import numpy as np
from mathutils import Matrix, Vector

import fl
import gun
import smart


class Things:
    def __init__(self, id, size=2048, samples=20):
        fl.reset()
        self.id, self.samples = id, samples
        self.S = smart.Set("wpn_" + id, size, solid=True)
        self.all, self.now, self.plain = {}, None, {}

    # ------------------------------------------------------------------ making
    def finish(self, key, colour, rough, metal=0.0, **k):
        m = self.S.finish(key, colour, rough, metal, **k)
        self.plain[m.name] = (colour, rough, metal)
        return m

    def picture(self, key, colour, orm, normal, **k):
        m = self.S.picture(key, colour, orm, normal, **k)
        self.plain[m.name] = ("#8a8a80", 0.7, 0.0)
        return m

    @contextmanager
    def thing(self, name, weight=1.0):
        self.now = self.all[name] = dict(parts={}, pivots={}, points={}, weight=weight, weights={})
        yield
        self.now = None

    def put(self, group, *parts, weight=None):
        """Parts that move together. weight: how finely this one is painted, against the rest of the thing."""
        for p in parts:
            if isinstance(p, (list, tuple)):
                self.put(group, *p)
            else:
                assert len(p.data.materials) == 1 and p.data.materials[0], f"{p.name}: materials {list(p.data.materials)}"
                self.now["parts"].setdefault(group, []).append(p)
        if weight:
            self.now["weights"][group] = weight

    def pivot(self, group, x, y, z):
        self.now["pivots"][group] = (x, y, z)

    def point(self, name, x, y, z):
        self.now["points"][name] = (x, y, z)

    # ------------------------------------------------------------------ the file
    def build(self, path, draft=False, only=None):
        todo = {n: t for n, t in self.all.items() if not only or n in only}
        for n, t in self.all.items():
            if n not in todo:
                for l in t["parts"].values():
                    for o in l:
                        bpy.data.objects.remove(o)
        cut, joined, gone = {}, {}, 0
        for n, t in todo.items():
            for g, parts in t["parts"].items():
                for o in parts:
                    fl.apply_mods(o)
                gun.Gun.layers(parts)
                o = fl.join(parts, f"{n}__{g}")
                bpy.ops.object.select_all(action="DESELECT")
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
                o.data.validate(clean_customdata=False)
                gone += gun.strip(o)
                joined[n, g] = o
        print(f"  {self.id}: {gone} faces nobody can see taken away, {fl.tri_count(joined.values())} triangles", flush=True)
        if draft:
            for o in joined.values():
                for i, m in enumerate(list(o.data.materials)):
                    c, r, k = self.plain[m.name]
                    o.data.materials[i] = fl.mat("draft_" + m.name, c, rough=r, metal=k)
                smart.Set.soften(o)
        else:
            for (n, g), o in joined.items():
                t = todo[n]
                k = t["weight"] * t["weights"].get(g, 1.0)
                # what lies open is looked at, what lies in a corner is not
                w = [k * (0.55 + 0.45 * min(1.0, s / 0.35)) for s in gun.seen(o, 48)]
                cut[n, g] = gun.Gun.split(o, w)
                bpy.data.objects.remove(o)
            all_ = [c for l in cut.values() for c in l]
            print(f"  {self.id}: baked in {len(all_)} layers", flush=True)
            self.S.bake([o for o, _ in all_], samples=self.samples, faces={o.name: v for o, v in all_}, margin=0.0022, soft=True, apart=[[o for o, _ in l] for l in cut.values()])
            joined = {k: fl.join([o for o, _ in l], f"{k[0]}__{k[1]}") for k, l in cut.items()}
        roots = {}
        for (n, g), o in joined.items():
            t = todo[n]
            if n not in roots:
                roots[n] = fl.empty("p_" + n)
                for q, at in t["points"].items():
                    fl.empty(f"{n}__at_{q}", gun.B(*at), roots[n])
            o.data.attributes.remove(o.data.attributes["layer"])
            at = gun.B(*t["pivots"].get(g, (0, 0, 0)))
            o.data.transform(Matrix.Translation(-at))
            o.location = at
            o.parent = roots[n]
        size = fl.export_glb(path)
        for n in todo:
            mine = {g: o for (m, g), o in joined.items() if m == n}
            v = [o.matrix_basis @ x.co for o in mine.values() for x in o.data.vertices]
            lo, hi = [min(p[i] for p in v) for i in range(3)], [max(p[i] for p in v) for i in range(3)]
            print(f"  {n}: {fl.tri_count(mine.values())} triangles ({', '.join(f'{g} {fl.tri_count([o])}' for g, o in mine.items())}), "
                  f"x {-hi[0] * 1000:.0f}..{-lo[0] * 1000:.0f} y {lo[2] * 1000:.0f}..{hi[2] * 1000:.0f} z {-hi[1] * 1000:.0f}..{-lo[1] * 1000:.0f} mm")
        print(f"  {os.path.basename(path)}: {fl.tri_count(joined.values())} triangles, {size // 1024} KB")
        self.roots, self.joined = roots, joined
        return joined

    # ------------------------------------------------------------------ a look at them
    def look(self, folder, size=(460, 460), samples=24, turned=None):
        """Every thing by itself, from the near side a little above and from the far side; `turned`: parts moved for it, {(thing, part): Matrix}."""
        out = []
        for n, r in self.roots.items():
            for m, q in self.roots.items():
                for o in fl.descendants(q):
                    o.hide_render = m != n
            v = [o.matrix_world @ x.co for (m, _), o in self.joined.items() if m == n for x in o.data.vertices]
            lo, hi = Vector([min(p[i] for p in v) for i in range(3)]), Vector([max(p[i] for p in v) for i in range(3)])
            mid, rad = (lo + hi) / 2, (hi - lo).length / 2
            mid = (-mid.x, mid.z, -mid.y)
            d = rad * 3.6
            views = {}
            for k, (x, y, z) in dict(near=(-0.42, 0.42, -0.8), far=(0.55, 0.3, 0.78), top=(-0.05, 0.9, -0.42)).items():
                l = math.sqrt(x * x + y * y + z * z)
                views[f"{n}_{k}"] = (mid[0] + x / l * d, mid[1] + y / l * d, mid[2] + z / l * d, *mid, 62)
            gun.preview(folder, views, size=size, samples=samples, light=0.9, transform="AgX")
            out += [os.path.join(folder, k + ".png") for k in views]
            for o in [o for o in bpy.context.scene.objects if o.type in ("LIGHT", "CAMERA")]:
                bpy.data.objects.remove(o)
        return out


# ---------------------------------------------------------------------- shapes for such things
def along(path, bend=0.004, seg=5):
    """A bent line through corners (a, b), its corners rounded off."""
    P = [Vector(p) for p in path]
    out = [P[0]]
    for a, p, c in zip(P, P[1:], P[2:]):
        u, v = a - p, c - p
        d = min(bend, u.length * 0.49, v.length * 0.49)
        u, v = p + u.normalized() * d, p + v.normalized() * d
        out += [u.lerp(p, t / seg).lerp(p.lerp(v, t / seg), t / seg) for t in range(seg + 1)]
    return [*out, P[-1]]


def sheet(name, path, w, t, mat, rim=0.0, taper=None, bend=0.004, at=0.0):
    """
    Pressed sheet metal, w wide across x, t thick, along a line (z, y); rim: how far its two edges are folded over (to the right of the line's
    way). taper(share of the way) scales its width.
    """
    P = along(path, bend)
    n = []
    for i in range(len(P)):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        n.append(Vector((d.y, -d.x)))
    L = [0.0]
    for a, b in zip(P, P[1:]):
        L.append(L[-1] + (b - a).length)

    def wide(u, v, k):
        if not taper:
            return u, v, k
        q = Vector((u, v))
        i = min(range(len(P)), key=lambda i: (P[i] - q).length_squared)
        return u, v, at + (k - at) * taper(L[i] / L[-1])

    def strip(lo, hi):
        return [tuple(p + m * lo) for p, m in zip(P, n)] + [tuple(p + m * hi) for p, m in reversed(list(zip(P, n)))]
    out = [gun.slab(name, strip(-t / 2, t / 2), w, mat, at, bevel=t * 0.3, seg=1, shape=wide, arc=0)]
    if rim:
        for s in (-1, 1):
            out.append(gun.slab(name + "_rim", strip(-t / 2, rim), t, mat, at + s * (w - t) / 2, bevel=t * 0.25, seg=1, shape=wide, arc=0))
    return out


def ring(name, major, minor, mat, x=0.0, y=0.0, z=0.0, turns=1.0, pitch=0.0, start=0.0, seg=44, sides=8):
    """A ring of wire in the plane across z; more than one turn: a split ring, its coils `pitch` apart."""
    n = max(8, int(seg * turns))
    pts = [(x + math.cos(start + 2 * math.pi * turns * i / n) * major, y + math.sin(start + 2 * math.pi * turns * i / n) * major, z + (i / n - 0.5) * pitch) for i in range(n + 1)]
    return gun.wire(name, pts, minor, mat, sides)


def round_mark(path_ratio, at, y, h, r, **k):
    """Lettering about an upright thing: `at` degrees from the near side to the right, y its middle, h its height on a radius r."""
    p, q = path_ratio
    return dict(image=p, face="round", at=(at, y), size=(h * q, h), round=r, **k)


def flat_mark(path_ratio, face, x, y, h, beyond=0.0, **k):
    p, q = path_ratio
    return dict(image=p, face=face, at=(x, y), size=(h * q, h), beyond=beyond, **k)


def pillow(depth, w, h, sharp=3.0):
    """For slab(shape=…): the faces of a sewn thing bulge in the middle and thin out to their seams."""
    def f(u, v, n):
        k = 1 - (abs(u) / (w / 2)) ** sharp * 0.92
        q = 1 - (abs(v) / (h / 2)) ** sharp * 0.92
        return u, v, n * (0.35 + 0.65 * max(0.0, min(1.0, k)) * max(0.0, min(1.0, q))) * depth
    return f
