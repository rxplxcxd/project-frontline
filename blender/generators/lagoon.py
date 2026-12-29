"""
The resort of Sunfall (packages/game-core/src/maps/sunfall.ts): what no library has.

    npx tsx tools/world/rock.ts > .asset-cache/sunfall_rock.json
    /home/user/.venv-blender/bin/python blender/generators/lagoon.py .asset-cache/sunfall_rock.json [out.glb]

  lagoon_disc         round deck, radius 7.4 m; origin on its planks
  lagoon_roof*        roofs of palm leaves over a bungalow, the round bar, the beach bar and the hotel; origin at the height
                      of the walls' top edge, seen from below as well
  lagoon_parasol      a roof of leaves on a post, origin at its foot
  lagoon_lamp         woven lamp, origin in its middle; lagoon_lantern: on a deck, its light at 1.02 m; lagoon_head: on a mast
  lagoon_hedge        plants in a planter of 1.4 x 0.6 m; seagrape: 2 m of hedge along x, 2.1 m high
  lagoon_sluice       the wheel that holds the sea, 1 m high, its face to +z
  lagoon_fisher, _runabout, _pontoon, _rowboat   boats, y 0 at the waterline
  lagoon_stone1..3    boulders 1.25 m across; lagoon_rock: the whole rock with its cave, in the map's own coordinates
  palm1..3, mangrove1..2, jungle1..2   trees; origin on the ground
  lagoon_dial, _hand  the clock of the tide, 1.5 m across, face to +z, and what moves on it

Coordinates below are the game's: x, height, z.
"""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import fl  # noqa: E402
import bmesh  # noqa: E402  (there once bpy is)
import numpy as np  # noqa: E402
from mathutils import Vector, noise  # noqa: E402

bpy = fl.bpy
ROCK = json.load(open(sys.argv[1]))
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/lagoon.glb")
TEX = os.path.join(HERE, "..", "..", "apps/game-client/public/assets/textures")
fl.reset()
fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))

# plank, pile, bamboo, rock: the game's own photographed surfaces (materialTable.ts, prop_*), laid on in metres
M = {
    "plank": fl.mat("plank", "#a08f78", rough=0.8), "pile": fl.mat("pile", "#6b5f55", rough=0.9), "bamboo": fl.mat("bamboo", "#b79a6c", rough=0.7), "rock": fl.mat("rock", "#8b7a68", rough=0.95),
    "rope": fl.mat("lgrope", "#a8946c", rough=0.95), "white": fl.mat("lgwhite", "#e9e6dc", rough=0.45), "blue": fl.mat("lgblue", "#1f6f9c", rough=0.4), "red": fl.mat("lgred", "#b3352a", rough=0.42),
    "teal": fl.mat("lgteal", "#2f8f88", rough=0.42), "yellow": fl.mat("lgyellow", "#d9a62e", rough=0.45), "inside": fl.mat("lginside", "#b9a27c", rough=0.7), "dark": fl.mat("lgdark", "#24282b", rough=0.5, metal=0.5),
    "steel": fl.mat("lgsteel", "#a9b0b4", rough=0.3, metal=1), "glow": fl.mat("lgglow", "#fff0d2", emission="#ffbf6e", emission_strength=2.2), "wicker": fl.mat("lgwicker", "#8a6538", rough=0.85),
    "glass": fl.mat("lgglass", "#9fb9bd", rough=0.08), "cushion": fl.mat("lgcushion", "#e6e0d2", rough=0.9), "float": fl.mat("lgfloat", "#5e6a70", rough=0.6), "net": fl.mat("lgnet", "#2f6b62", rough=0.95),
    "palmleaf": fl.mat("lgpalm", "#5f7d2e", rough=0.5), "palmold": fl.mat("lgpalmold", "#a48b4c", rough=0.75), "palmyoung": fl.mat("lgpalmyoung", "#86a03c", rough=0.45), "coconut": fl.mat("lgcoco", "#7a7a34", rough=0.6),
    "mangrove": fl.mat("lgmangrove", "#3f6a2a", rough=0.42), "mangrove2": fl.mat("lgmangrove2", "#5c8434", rough=0.42), "grape": fl.mat("lggrape", "#5b8038", rough=0.4), "grape2": fl.mat("lggrape2", "#7d9a48", rough=0.4),
    "grapered": fl.mat("lggrapered", "#a2603a", rough=0.5), "shade": fl.mat("lgshade", "#2c4119", rough=1), "fern": fl.mat("lgfern", "#6d9436", rough=0.5), "flower": fl.mat("lgflower", "#d9434f", rough=0.6),
    "jungle": fl.mat("lgjungle", "#3c5f26", rough=0.6), "jungle2": fl.mat("lgjungle2", "#577a30", rough=0.6),
}


def pictured(name, tex, tint):
    """One of the game's surfaces with the model's own coordinates."""
    m = fl.mat(name, "#ffffff", rough=0.9)
    nt, bsdf = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    im = lambda f, data: (lambda i: (setattr(i.colorspace_settings, "name", "Non-Color") if data else None, i)[1])(bpy.data.images.load(os.path.abspath(os.path.join(TEX, tex, "512", f))))  # noqa: E731
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = im("albedo.webp", False)
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    n, k = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeNormalMap")
    n.image = im("normal.jpg", True)
    nt.links.new(n.outputs["Color"], k.inputs["Color"])
    nt.links.new(k.outputs["Normal"], bsdf.inputs["Normal"])
    return m


M["thatch"] = pictured("lgthatch", "thatch", None)


def leafy():
    """The page of twigs (leafcards.py), cut out."""
    m = fl.mat("lgleaves", "#ffffff", rough=0.5)
    nt, bsdf = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    t, n, k, cut = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeNormalMap"), nt.nodes.new("ShaderNodeMath")
    t.image, n.image = (bpy.data.images.load(os.path.abspath(os.path.join(HERE, "..", "textures", "lagoon", f))) for f in ("leaves.webp", "leaves_n.webp"))
    n.image.colorspace_settings.name = "Non-Color"
    cut.operation, cut.inputs[1].default_value = "GREATER_THAN", 0.4
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"]), nt.links.new(t.outputs["Alpha"], cut.inputs[0]), nt.links.new(cut.outputs[0], bsdf.inputs["Alpha"])
    nt.links.new(n.outputs["Color"], k.inputs["Color"]), nt.links.new(k.outputs["Normal"], bsdf.inputs["Normal"])
    return m


M["leaves"] = leafy()
DONE = []


def close():
    """Makes one mesh per material of the model begun last."""
    if DONE:
        n = fl.tri_count([q for q in fl.descendants(DONE[-1]) if q.type == "MESH"])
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


class Leaves:
    """Many leaves as one mesh: two-sided sheets whose light is that of the crown they belong to."""

    def __init__(self, soft=0.6):
        self.v, self.f, self.n, self.soft = [], [], [], soft

    def leaf(self, at, along, across, long, wide, out, fold=0.12, tip=0.0):
        """A leaf from `at`: four corners and a rib, folded a little along it."""
        a, s = Vector(along).normalized(), Vector(across).normalized()
        nrm = a.cross(s).normalized()
        if nrm.dot(Vector(out)) < 0:
            nrm = -nrm
        p, k = Vector(at), len(self.v)
        mid = p + a * long * 0.5 - nrm * fold * wide
        pts = [p, mid + s * wide / 2 + nrm * fold * wide * 1.6, p + a * long - nrm * tip * long, mid - s * wide / 2 + nrm * fold * wide * 1.6, mid]
        m = (nrm * (1 - self.soft) + Vector(out).normalized() * self.soft).normalized()
        for i, q in enumerate(pts):
            self.v.append(tuple(q))
            self.n.append(tuple((m + s * (0.25 if i == 1 else -0.25 if i == 3 else 0)).normalized()))
        self.f += [(k, k + 1, k + 4), (k + 1, k + 2, k + 4), (k + 2, k + 3, k + 4), (k + 3, k, k + 4)]

    def make(self, n, mat, parent):
        return mesh(n, self.v, self.f, mat, parent, normals=self.n) if self.v else None


# ---------------------------------------------------------------- roofs of palm leaves
def thatched(r, hx, hz, high, ridge, rnd, eave=0.55, layers=3, round_=0, rafters=True, along="x"):
    """
    A hipped roof (`ridge`: half its length along the longer side; 0 and `round_` corners: a cone), in layers one over the other, each
    with a ragged edge; below them a lining and the poles that carry it. Eaves hang `eave` below the origin's height.
    """
    if round_:
        ring = lambda q: [(hx * q * math.cos(2 * math.pi * i / round_), hz * q * math.sin(2 * math.pi * i / round_)) for i in range(round_)]  # noqa: E731
    else:
        rx, rz = (ridge, 0.0) if along == "x" else (0.0, ridge)

        def ring(q):
            # walk round the rectangle, denser than its corners, so that the edge can be ragged and the hips bend
            X, Z = rx + (hx - rx) * q, rz + (hz - rz) * q
            nx, nz, out = max(3, int(hx * 2 / 0.7)), max(3, int(hz * 2 / 0.7)), []
            for i in range(nx): out.append((-X + 2 * X * i / nx, -Z))
            for i in range(nz): out.append((X, -Z + 2 * Z * i / nz))
            for i in range(nx): out.append((X - 2 * X * i / nx, Z))
            for i in range(nz): out.append((-X, Z - 2 * Z * i / nz))
            return out
    prof = lambda q: high * (1 - q) ** 1.12 - eave * q ** 3  # height above the origin; the slope bends out at the eaves  # noqa: E731
    slope = math.hypot(min(hx, hz), high + eave)
    vs, fs, uv = [], [], []
    for L in range(layers):
        q0, q1 = L / layers, (L + 1) / layers + (0.05 if L < layers - 1 else 0)
        q0 = max(0.0, q0 - 0.02)
        steps, lift = 3, 0.16 * (layers - 1 - L) / layers + 0.17
        start = len(vs)
        n = len(ring(1))
        around = 0.0
        for s in range(steps + 1):
            q = q0 + (q1 - q0) * s / steps
            pts = ring(q)
            for i in range(n + 1):
                x, z = pts[i % n]
                rag = rnd.uniform(-0.09, 0.05) if s == steps else rnd.uniform(-0.02, 0.02)
                if i == n:
                    vs.append(vs[start + s * (n + 1)])
                else:
                    y = prof(q) + lift + (rag if s == steps else rag * 0.8)
                    vs.append((x, y, z))
                a = math.atan2(z / hz, x / hx) if not round_ else 2 * math.pi * i / n
                per = 2 * (hx + hz) if not round_ else 2 * math.pi * hx
                uv.append((per * i / n / 1.1, -q * slope / 1.1 + L * 0.37))
        # the cut edge of the layer: down and back in
        for s in (1, 2):
            for i in range(n + 1):
                x, y, z = vs[start + steps * (n + 1) + i]
                k = 0.985 if s == 1 else 0.93
                vs.append((x * k, y - (0.13 if s == 1 else 0.05) - (rnd.uniform(0, 0.05) if i < n else 0), z * k))
                u, v = uv[start + steps * (n + 1) + i]
                uv.append((u, v - 0.12 * s))
        for s in range(steps + 2):
            for i in range(n):
                a, c = start + s * (n + 1) + i, start + (s + 1) * (n + 1) + i
                fs.append((a, a + 1, c + 1, c))
    o = mesh("thatch", vs, fs, "thatch", r, uv, sharp=55)
    # which way round the ring runs decides the side the faces look to: all of this looks up and out
    up = sum(p.normal.z * p.area for p in o.data.polygons)
    if up < 0:
        o.data.flip_normals()
    # lining, seen from the room
    vs, fs, uv, n, start = [], [], [], len(ring(1)), 0
    for s in range(4):
        q = max(0.001, s / 3 * 0.97)
        for i in range(n + 1):
            x, z = ring(q)[i % n]
            vs.append((x, prof(q) + 0.05, z))
            uv.append((i * 0.6, q * slope / 1.1))
    for s in range(3):
        for i in range(n):
            a, c = s * (n + 1) + i, (s + 1) * (n + 1) + i
            fs.append((a, a + 1, c + 1, c))
    o = mesh("lining", vs, fs, "thatch", r, uv, smooth=True)
    if sum(p.normal.z * p.area for p in o.data.polygons) > 0:
        o.data.flip_normals()
    if not rafters:
        return
    pole = lambda n, p, q, k=0.045: tube(n, [p, q], k, "bamboo", r, 6)  # noqa: E731
    pts, one = ring(0.96), ring(0.02)
    for i in range(0, n, 2 if round_ else 2):
        (x0, z0), (x1, z1) = pts[i], one[i]
        mid = ring(0.5)[i]
        tube(f"raf{i}", [(x0, prof(0.96) - 0.01, z0), (mid[0], prof(0.5) - 0.01, mid[1]), (x1, prof(0.02) - 0.02, z1)], 0.035, "bamboo", r, 5)
    for q in (0.3, 0.62):
        p = ring(q)
        c = [(x, prof(q) - 0.06, z) for x, z in p]
        for i in range(0, n, 3):
            pole(f"lat{q}{i}", c[i], c[min(i + 3, n) % n], 0.028)


rnd = random.Random(5)
thatched(root("lagoon_roof"), 3.7, 4.35, 2.35, 1.0, rnd, along="z")
thatched(root("lagoon_roof_round"), 6.5, 6.5, 3.3, 0, rnd, layers=4, round_=36)
thatched(root("lagoon_roof_bar"), 6.2, 4.5, 2.3, 2.6, rnd)
thatched(root("lagoon_roof_hotel"), 21.0, 6.3, 3.6, 15.5, rnd, layers=5, eave=0.3, rafters=False)

r = root("lagoon_parasol")  # its post is a box of the map; ribs, leaves
thatched(r, 1.55, 1.55, 0.72, 0, rnd, eave=0.12, layers=2, round_=18, rafters=False)
for c in r.children: c.location.z += 2.12
for i in range(6):
    a = 2 * math.pi * i / 6
    tube(f"rib{i}", [(0.08 * math.cos(a), 1.75, 0.08 * math.sin(a)), (1.05 * math.cos(a), 2.3, 1.05 * math.sin(a))], 0.022, "bamboo", r, 5)

# ---------------------------------------------------------------- decks and lamps
r = root("lagoon_disc")
n, R = 56, 7.4
ring = [(R * math.cos(2 * math.pi * i / n), R * math.sin(2 * math.pi * i / n)) for i in range(n)]
top = mesh("top", [(x, 0, z) for x, z in ring], [tuple(reversed(range(n)))], "plank", r)
if top.data.polygons[0].normal.z < 0: top.data.flip_normals()
under = mesh("under", [(x, -0.2, z) for x, z in ring], [tuple(range(n))], "plank", r)
if under.data.polygons[0].normal.z > 0: under.data.flip_normals()
outward(mesh("rim", [(x * k, y, z * k) for k, y in ((1.0, 0.05), (1.012, 0.05), (1.012, -0.3), (0.985, -0.3), (0.985, 0.05)) for x, z in ring], [(L * n + i, L * n + (i + 1) % n, (L + 1) * n + (i + 1) % n, (L + 1) * n + i) for L in range(4) for i in range(n)], "pile", r, sharp=40))
for k in range(-6, 7, 2):
    h = math.sqrt(R * R - k * k) - 0.15
    box(f"beam{k}", (0, -0.3, k), (2 * h, 0.2, 0.14), "pile", r)
for i in range(n // 2):
    a, c = ring[i * 2], ring[(i * 2 + 1) % n]
    if min(abs(a[0]), abs(a[1])) > 1.7:  # rope along the edge, away from the jetties
        upright(f"stub{i}", 0.05, 0.5, (a[0] * 0.985, 0, a[1] * 0.985), "pile", r, 8)
        d = ring[(i * 2 + 2) % n]
        if min(abs(d[0]), abs(d[1])) > 1.7:
            tube(f"rope{i}", [(a[0] * 0.985, 0.45, a[1] * 0.985), ((a[0] + d[0]) / 2 * 0.985, 0.36, (a[1] + d[1]) / 2 * 0.985), (d[0] * 0.985, 0.45, d[1] * 0.985)], 0.018, "rope", r, 5, cap=False)

r = root("lagoon_lamp")  # a woven ball with the light inside
fl.sphere("core", 0.13, b((0, 0, 0)), M["glow"], segs=12, rings=8, parent=r)
for i in range(7):
    a = math.pi * i / 7
    tube(f"hoop{i}", [(0.21 * math.cos(t) * math.cos(a), 0.17 * math.sin(t), 0.21 * math.cos(t) * math.sin(a)) for t in [2 * math.pi * j / 14 for j in range(15)]], 0.009, "wicker", r, 4, cap=False)
for y in (-0.11, -0.04, 0.04, 0.11):
    q = 0.21 * math.sqrt(1 - (y / 0.17) ** 2)
    tube(f"band{y}", [(q * math.cos(t), y, q * math.sin(t)) for t in [2 * math.pi * j / 14 for j in range(15)]], 0.009, "wicker", r, 4, cap=False)
tube("cord", [(0, 0.17, 0), (0, 0.5, 0)], 0.008, "dark", r, 4)

r = root("lagoon_lantern")
box("foot", (0, 0.03, 0), (0.26, 0.06, 0.26), "pile", r, 0.008)
box("post", (0, 0.43, 0), (0.11, 0.8, 0.11), "pile", r, 0.012)
box("plate", (0, 0.86, 0), (0.26, 0.03, 0.26), "dark", r)
for x in (-0.11, 0.11):
    for z in (-0.11, 0.11): box(f"c{x}{z}", (x, 1.02, z), (0.018, 0.3, 0.018), "dark", r)
upright("wick", 0.06, 0.2, (0, 0.9, 0), "glow", r, 10)
fl.cyl("cap", 0.2, 0.1, b((0, 1.21, 0)), M["dark"], axis="Z", verts=4, parent=r, r2=0.05, rot=(0, 0, math.pi / 4))
tube("ring", [(0.05 * math.cos(t), 1.3 + 0.05 * math.sin(t), 0) for t in [2 * math.pi * j / 10 for j in range(11)]], 0.008, "dark", r, 4, cap=False)

r = root("lagoon_head")
fl.cyl("shade", 0.34, 0.2, b((0, 0.02, 0)), M["dark"], axis="Z", verts=20, parent=r, r2=0.07)
upright("bulb", 0.1, 0.1, (0, -0.16, 0), "glow", r, 12, 0.06)
upright("pin", 0.05, 0.14, (0, 0.1, 0), "dark", r, 8)

# ---------------------------------------------------------------- green
def spin(a, up=0.0):
    return Vector((math.cos(a) * math.cos(up), math.sin(up), math.sin(a) * math.cos(up)))


def palm(name, seed, height, lean, fronds):
    r, q = root(name), random.Random(seed)
    P = [Vector((lean * (t ** 1.8), height * t, 0.25 * lean * math.sin(3 * t))) for t in [i / 9 for i in range(10)]]
    tube("trunk", P, 0.2, "pile", r, 9, 0.105)
    tube("root", [P[0] - Vector((0, 0.15, 0)), P[0] + Vector((0, 0.35, 0)), P[0] + Vector((0, 0.7, 0))], 0.31, "pile", r, 9, 0.18)
    top = P[-1]
    sets = {"palmleaf": Leaves(0.45), "palmold": Leaves(0.45), "palmyoung": Leaves(0.45)}
    ribs = []
    for i in range(fronds):
        t = i / fronds
        a, up = i * 2.39996 + q.uniform(-0.12, 0.12), 1.25 - 1.75 * t + q.uniform(-0.1, 0.1)
        kind = "palmyoung" if t < 0.16 else "palmold" if t > 0.86 else "palmleaf"
        long, S, N = q.uniform(2.7, 3.3) * (0.7 if t < 0.1 else 1), sets[kind], 11
        # the rib leaves the heart steeply and hangs over under its own weight
        pts, p, e = [top.copy()], top.copy(), up
        for j in range(N):
            p = p + spin(a, e) * long / N
            e -= (0.17 + 0.05 * t) * (0.6 + j / N)
            pts.append(p.copy())
        ribs.append((pts, kind))
        side = Vector((-math.sin(a), 0, math.cos(a)))
        for j in range(1, N * 2):
            w = j / (2 * N)
            at = pts[j // 2].lerp(pts[min(N, j // 2 + 1)], (j % 2) / 2)
            d = (pts[min(N, j // 2 + 1)] - pts[j // 2]).normalized()
            size = 0.72 * math.sin(math.pi * min(1, 0.12 + 0.86 * w)) ** 0.7 + 0.08
            for s in (-1, 1):
                hang = 0.28 + 0.5 * t + q.uniform(-0.08, 0.12)
                along = (side * s * 0.86 + d * 0.62 - Vector((0, 1, 0)) * hang)
                S.leaf(at, along, d, size * q.uniform(0.9, 1.08), 0.085, Vector((0, 1, 0)) * 0.9 + side * s * 0.25, 0.25, 0.1)
    for i, (pts, kind) in enumerate(ribs):
        tube(f"rib{i}", pts[::2] + [pts[-1]], 0.024, kind, r, 3, 0.006, cap=False)
    for k, S in sets.items(): S.make(k, k, r)
    for i in range(7):
        c = top + spin(i * 0.9, -0.5) * 0.24 - Vector((0, 0.12, 0))
        fl.sphere(f"nut{i}", 0.115, b(tuple(c)), M["coconut"], segs=8, rings=6, parent=r)


palm("palm1", 3, 7.2, 1.1, 21)
palm("palm2", 8, 8.4, 0.5, 23)
palm("palm3", 14, 6.0, 1.9, 20)


def cloud(S, q, c, rad, n, size, wide):
    """Leaves on the outside of a ball, tips outwards and a little down."""
    for _ in range(n):
        a, up = q.uniform(0, 2 * math.pi), math.asin(q.uniform(-0.75, 1))
        o = spin(a, up)
        k = q.uniform(0.72, 1.03)
        at = Vector(c) + Vector((o.x * rad[0], o.y * rad[1], o.z * rad[2])) * k
        t = o.cross(Vector((0, 1, 0)))
        t = t.normalized() if t.length > 0.1 else Vector((1, 0, 0))
        g = (o * 0.75 + t * q.uniform(-1, 1) + Vector((0, q.uniform(-0.7, 0.35), 0))).normalized()
        across = g.cross(o)
        across = (across.normalized() if across.length > 0.1 else t) + o * q.uniform(-0.35, 0.35)
        S.leaf(at, g, across, size * q.uniform(0.75, 1.2), wide * q.uniform(0.8, 1.15), o)


class Twigs:
    """Crowns of twigs: bent sheets with a picture of forty leaves, lit like the ball they stand on."""

    def __init__(self, cells, soft=0.72):
        self.v, self.f, self.n, self.t, self.cells, self.soft = [], [], [], [], cells, soft

    def around(self, q, c, rad, n, size, low=-0.6):
        """`n` of them on a ball, their stalks inwards."""
        for i in range(n):
            up, a = low + (1 - low) * (i + q.uniform(0.2, 0.8)) / n, i * 2.39996 + q.uniform(-0.4, 0.4)
            o = spin(a, math.asin(max(-1, min(1, up))))
            t = o.cross(Vector((0, 1, 0)))
            t = t.normalized() if t.length > 0.1 else Vector((1, 0, 0))
            rise = t.cross(o) if t.cross(o).y > 0 else -t.cross(o)
            face = (o + t * q.uniform(-0.55, 0.55) + rise * q.uniform(-0.5, 0.35)).normalized()
            g = (rise + t * q.uniform(-0.9, 0.9) + o * 0.35)
            g = (g - face * g.dot(face)).normalized()
            s, k = g.cross(face).normalized(), size * q.uniform(0.82, 1.18)
            at = Vector(c) + Vector((o.x * rad[0], o.y * rad[1], o.z * rad[2])) * q.uniform(0.72, 1.0)
            cell, side = self.cells[q.randrange(len(self.cells))], 1 if q.random() > 0.5 else -1
            first = len(self.v)
            for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1), (0, 0)):
                self.v.append(tuple(at + s * (x * k / 2) + g * (y * k / 2) + face * (0.13 * k if not x else 0)))
                m = face * (1 - self.soft) + o * self.soft + (s * x + g * y) * 0.22
                self.n.append(tuple(m.normalized()))
                self.t.append(((cell % 2 + 0.5 + side * x * 0.495) / 2, (1.5 - cell // 2 + y * 0.495) / 2))
            self.f += [(first + i0, first + i1, first + 4) for i0, i1 in ((0, 1), (1, 2), (2, 3), (3, 0))]

    def make(self, n, parent):
        return mesh(n, self.v, self.f, "leaves", parent, uvs=self.t, normals=self.n)


def blob(n, c, rad, mat, parent, seed, amp=0.2, detail=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
    for v in bm.verts:
        d = 1 + amp * noise.noise(v.co * 1.7 + Vector((seed * 3.1, seed, 0)))
        v.co = Vector((c[0] + v.co.x * rad[0] * d, -(c[2] + v.co.y * rad[2] * d), c[1] + v.co.z * rad[1] * d))
    return fl._mesh_obj(n, bm, M[mat], parent, True)


def mangrove(name, seed):
    r, q = root(name), random.Random(seed)
    knee = Vector((0.1, 1.35, 0))
    for i in range(9):
        a = 2 * math.pi * i / 9 + q.uniform(-0.25, 0.25)
        far, y = q.uniform(0.75, 1.5), q.uniform(0.75, 1.75)
        o = Vector((math.cos(a), 0, math.sin(a)))
        tube(f"root{i}", [Vector((0.02, y, 0)) + o * 0.05, o * far * 0.42 + Vector((0, y * 0.97, 0)), o * far * 0.8 + Vector((0, y * 0.6, 0)), o * far + Vector((0, y * 0.2, 0)), o * far * 1.04 - Vector((0, 0.35, 0))], q.uniform(0.045, 0.07), "pile", r, 6, 0.03)
    tube("trunk", [(0, 0.55, 0), tuple(knee), (0.05, 2.3, 0.1), (0.2, 3.2, -0.05)], 0.13, "pile", r, 8, 0.07)
    T = Twigs((0, 1))
    for i in range(6):
        a = 2 * math.pi * i / 6 + q.uniform(-0.3, 0.3)
        o, y = Vector((math.cos(a), 0, math.sin(a))), q.uniform(1.6, 2.7)
        tip = o * q.uniform(0.9, 1.45) + Vector((0, y + q.uniform(0.7, 1.2), 0))
        tube(f"arm{i}", [(0.06, y, 0.04), tuple(o * 0.55 + Vector((0, y + 0.35, 0))), tuple(tip)], 0.055, "pile", r, 5, 0.02)
        s = q.uniform(0.62, 0.9)
        blob(f"in{i}", tuple(tip), (s * 0.55, s * 0.34, s * 0.55), "shade", r, seed + i, 0.4, 1)
        T.around(q, tip, (s * 0.8, s * 0.55, s * 0.8), 21, 0.86)
    blob("in", (0.15, 3.5, 0), (0.6, 0.36, 0.6), "shade", r, seed + 20, 0.4, 1)
    T.around(q, (0.15, 3.5, 0), (0.85, 0.65, 0.85), 26, 0.9, -0.3)
    T.make("leaves", r)


mangrove("mangrove1", 21)
mangrove("mangrove2", 33)

r, q = root("seagrape"), random.Random(6)  # big round leaves, right down to the ground
T = Twigs((2, 3), 0.6)
for i, (x, y, k) in enumerate([(-0.72, 0.55, 0.62), (0.0, 0.5, 0.66), (0.74, 0.58, 0.62), (-0.5, 1.25, 0.6), (0.32, 1.3, 0.64), (0.8, 1.35, 0.45), (-0.12, 1.72, 0.42)]):
    blob(f"in{i}", (x, y, 0), (k * 0.86, k * 0.92, 0.34), "shade", r, i + 2, 0.25, 1)
    T.around(q, (x, y, 0), (k * 0.8, k * 0.85, 0.4), 17, 0.92, -0.85)
T.make("leaves", r)

r, q = root("lagoon_hedge"), random.Random(9)  # strelitzia and ferns
A, B, C = Leaves(0.4), Leaves(0.4), Leaves(0.3)
for i in range(46):
    x, z = q.uniform(-0.6, 0.6), q.uniform(-0.2, 0.2)
    a, up = q.uniform(0, 2 * math.pi), q.uniform(0.75, 1.4)
    o = spin(a, up)
    base, long = Vector((x, 0, z)), q.uniform(0.35, 0.8)
    (A if i % 3 else B).leaf(base + o * long * 0.35, o, o.cross(Vector((0, 1, 0))), long, 0.17, Vector((o.x * 0.6, 0.8, o.z * 0.6)), 0.2, 0.15)
for i in range(60):
    a = q.uniform(0, 2 * math.pi)
    o = spin(a, q.uniform(-0.15, 0.7))
    B.leaf(Vector((q.uniform(-0.62, 0.62), 0.02, q.uniform(-0.22, 0.22))), o, Vector((-math.sin(a), 0, math.cos(a))), q.uniform(0.25, 0.45), 0.09, (0, 1, 0), 0.2, 0.3)
for i in range(9):
    p = Vector((q.uniform(-0.5, 0.5), q.uniform(0.5, 0.75), q.uniform(-0.15, 0.15)))
    for j in range(4): C.leaf(p, spin(j * 1.6 + i, 0.6), Vector((0, 0, 1)), 0.1, 0.05, (0, 1, 0))
blob("in", (0, 0.05, 0), (0.62, 0.2, 0.24), "shade", r, 3, 0.2, 1)
A.make("a", "fern", r), B.make("b", "grape", r), C.make("c", "flower", r)


def jungle(name, seed, tall):
    """A tree of the hills behind the hotel, looked at from 30 m and more."""
    r, q = root(name), random.Random(seed)
    tube("trunk", [(0, -0.5, 0), (0.1, tall * 0.5, 0.1), (0, tall * 0.8, 0)], 0.24, "pile", r, 6, 0.12)
    T = Twigs((0, 1), 0.8)
    for i in range(6):
        a, d = 2 * math.pi * i / 5, 0 if i == 5 else q.uniform(1.4, 2.1)
        c, k = (d * math.cos(a), tall * q.uniform(0.66, 0.86) if i < 5 else tall * 0.95, d * math.sin(a)), q.uniform(1.3, 1.8)
        blob(f"in{i}", c, (k * 0.62, k * 0.42, k * 0.62), "shade", r, seed + i, 0.5, 1)
        T.around(q, c, (k * 0.8, k * 0.58, k * 0.8), 26, 1.9)
    T.make("leaves", r)


jungle("jungle1", 41, 6.5)
jungle("jungle2", 52, 8.5)

# ---------------------------------------------------------------- boats
def hull(r, L, B, draft, side, skin, stripe, along="z", bow=1.6, stern=0.82, deep=0.12, inner="inside", bench=()):
    """An open boat: ribs from stern to bow, outside, inside and gunwale."""
    N, prof = 15, [(0.0, -draft), (0.42, -draft * 0.86), (0.8, -draft * 0.2), (0.95, side * 0.45), (1.0, side)]
    to = (lambda u, y, w: (w, y, u)) if along == "z" else (lambda u, y, w: (u, y, w))
    rows, half = [], []
    for i in range(N + 1):
        t = i / N
        u = -L / 2 + L * t
        k = (stern + (1 - stern) * math.sin(math.pi / 2 * min(1, t / 0.4))) * (1 - max(0, (t - 0.45) / 0.55) ** (1.15 + bow)) + 0.012
        rise = side * 0.42 * max(0, (t - 0.4) / 0.6) ** 2 + side * 0.08 * max(0, (0.25 - t) / 0.25)
        keel = draft * 0.8 * max(0, (t - 0.72) / 0.28) ** 2
        half.append((u, k, rise, keel))
    vs, fs = [], []
    P = len(prof)
    for u, k, rise, keel in half:
        for s in (-1, 1):
            for w, y in prof:
                yy = y + rise * max(0, (y + draft) / (side + draft)) + keel * max(0, 1 - (y + draft) / (side + draft))
                vs.append(to(u, yy, s * w * k * B / 2))
    ix = lambda i, s, j: i * 2 * P + (P if s > 0 else 0) + j  # noqa: E731
    lower, upper = [], []
    for i in range(N):
        for s in (-1, 1):
            for j in range(P - 1):
                f = (ix(i, s, j), ix(i + 1, s, j), ix(i + 1, s, j + 1), ix(i, s, j + 1))
                (upper if j == P - 2 else lower).append(f)
    stern_f = tuple(ix(0, -1, j) for j in reversed(range(P))) + tuple(ix(0, 1, j) for j in range(1, P))
    lower.append(stern_f)
    o = mesh("hull", vs, lower + upper, skin, r, sharp=45)
    outward(o)
    o.data.materials.append(M[stripe])
    for p in o.data.polygons:
        if p.index >= len(lower): p.material_index = 1
    # out is out: a hull is open above, so the middle decides
    c = sum((p.normal.dot(p.center - Vector(b(to(0, side * 0.3, 0)))) * p.area for p in o.data.polygons))
    if c < 0: o.data.flip_normals()
    # inside: a flat bottom and the walls
    vi, fi = [], []
    floor = -draft + deep
    for u, k, rise, keel in half:
        uu, kk = u * 0.985, max(0.004, k - 0.05)
        for w, y in ((-0.96, side + rise), (-0.7, floor + keel), (0.7, floor + keel), (0.96, side + rise)):
            vi.append(to(uu, y - 0.01, w * kk * B / 2))
    for i in range(N):
        for j in range(3): fi.append((i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4))
    fi.append((3, 2, 1, 0))
    o = mesh("in", vi, fi, inner, r, sharp=40)
    outward(o)
    c = sum((p.normal.dot(p.center - Vector(b(to(0, side * 0.6, 0)))) * p.area for p in o.data.polygons))
    if c > 0: o.data.flip_normals()
    for s in (-1, 1):
        tube(f"rail{s}", [to(u, side + rise + 0.01, s * (k - 0.012) * B / 2) for u, k, rise, keel in half], 0.035, "pile", r, 6)
    for i, t in enumerate(bench):
        u, k, rise, keel = half[int(t * N)]
        box(f"bench{i}", to(u, side * 0.62, 0), (B * k * 0.9, 0.035, 0.26) if along == "z" else (0.26, 0.035, B * k * 0.9), "plank", r, 0.006)
    return half, to


def motor(r, at, to, k=1.0):
    u, y, w = at
    box("cowl", to(u - 0.1 * k, y + 0.42 * k, w), (0.3 * k, 0.36 * k, 0.4 * k), "dark", r, 0.05)
    box("leg", to(u - 0.12 * k, y - 0.15 * k, w), (0.09 * k, 0.8 * k, 0.16 * k), "dark", r, 0.02)
    tube("tiller", [to(u + 0.05, y + 0.38 * k, w), to(u + 0.55 * k, y + 0.48 * k, w)], 0.018, "dark", r, 6)


r = root("lagoon_rowboat")
hull(r, 3.4, 1.42, 0.18, 0.36, "teal", "white", bench=(0.22, 0.48, 0.72))
for s in (-1, 1):
    tube(f"oar{s}", [(s * 0.3, 0.33, -1.2), (s * 0.42, 0.34, 0.9)], 0.022, "bamboo", r, 6)
    box(f"blade{s}", (s * 0.435, 0.34, 1.1), (0.13, 0.02, 0.45), "bamboo", r)

r = root("lagoon_fisher")  # painted hull, a mast for the lamp, nets and crates
half, to = hull(r, 7.4, 2.4, 0.35, 0.62, "blue", "white", bench=(0.3, 0.62), bow=1.4)
box("deck", (0, 0.5, 2.35), (1.5, 0.05, 1.3), "plank", r)
box("bin", (0, 0.32, 0.1), (1.5, 0.6, 1.1), "white", r, 0.03)
box("lid", (0, 0.64, 0.1), (1.56, 0.05, 1.16), "teal", r, 0.01)
tube("mast", [(0, 0.3, 1.5), (0, 2.6, 1.5)], 0.05, "pile", r, 8, 0.035)
tube("boom", [(0, 1.5, 1.5), (0, 1.9, -1.6)], 0.035, "pile", r, 6)
tube("stay", [(0, 2.55, 1.5), (0, 0.98, 3.5)], 0.01, "rope", r, 4)
fl.sphere("lamp", 0.07, b((0, 2.66, 1.5)), M["white"], segs=8, rings=6, parent=r)
blob("net", (0.1, 0.28, -1.5), (0.75, 0.28, 0.62), "net", r, 5, 0.5, 3)
for i in range(6): fl.sphere(f"fl{i}", 0.075, b((0.1 + 0.55 * math.cos(i * 1.1), 0.44 + 0.08 * math.sin(i * 2.3), -1.5 + 0.42 * math.sin(i * 1.1))), M["red"], segs=8, rings=6, parent=r)
motor(r, (-3.7, 0.55, 0), to, 1.15)

r = root("lagoon_runabout")
half, to = hull(r, 6.4, 2.15, 0.3, 0.56, "white", "red", along="x", bench=(0.18,), inner="cushion")
o = mesh("fore", [to(u, 0.56 + rise + 0.03, s * (k - 0.03) * 2.15 / 2) for u, k, rise, keel in half[8:] for s in (-1, 1)], [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(half[8:]) - 1)], "white", r, sharp=30)
if sum(p.normal.z for p in o.data.polygons) < 0: o.data.flip_normals()
box("dash", (0.28, 0.52, 0), (0.24, 0.3, 1.7), "white", r, 0.04)
outward(mesh("pane", [(0.36, 0.68, -0.9), (0.36, 0.68, 0.9), (0.1, 1.02, 0.76), (0.1, 1.02, -0.76), (0.34, 0.68, -0.9), (0.34, 0.68, 0.9), (0.08, 1.02, 0.76), (0.08, 1.02, -0.76)], [(0, 1, 2, 3), (7, 6, 5, 4), (3, 2, 6, 7), (0, 3, 7, 4), (1, 5, 6, 2)], "glass", r))
for z in (-0.48, 0.48):
    box(f"seat{z}", (-0.5, 0.22, z), (0.5, 0.36, 0.52), "cushion", r, 0.05)
    box(f"back{z}", (-0.76, 0.58, z), (0.1, 0.44, 0.52), "cushion", r, 0.04)
tube("wheel", [(0.13 + 0.05 * math.sin(t), 0.72 + 0.15 * math.sin(t), 0.48 + 0.16 * math.cos(t)) for t in [2 * math.pi * j / 14 for j in range(15)]], 0.014, "dark", r, 5, cap=False)
motor(r, (-3.2, 0.5, 0), to, 1.2)

r = root("lagoon_pontoon")
for x in (-0.85, 0.85):
    fl.cyl(f"tank{x}", 0.3, 6.0, b((x, -0.02, 0)), M["float"], axis="Y", verts=14, parent=r)
box("floor", (0, 0.33, 0), (2.6, 0.1, 6.4), "plank", r, 0.01)
for z in (-3.1, 3.1): box(f"end{z}", (0, 0.3, z), (2.6, 0.2, 0.12), "pile", r)
for x in (-1.2, 1.2):
    for z in (-2.9, 0, 2.9): upright(f"cl{x}{z}", 0.03, 0.12, (x, 0.38, z), "steel", r, 8)

# ---------------------------------------------------------------- stone
def broken(p, size, tilt=0.55):
    """How far a point stands out of a wall that broke along planes: each cell its own flat face, a little askew."""
    q = Vector(p) / size
    d, pts = noise.voronoi(q)
    c = pts[0]
    a = Vector((noise.cell(c * 7.1), noise.cell(c * 7.1 + Vector((31, 0, 0))), noise.cell(c * 7.1 + Vector((0, 57, 0)))))
    return (noise.cell(c * 7.1 + Vector((5, 5, 5))) - 0.5) + a.normalized().dot(q - c) * tilt if a.length > 0 else 0, d[1] - d[0]


def stone(name, seed):
    r = root(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1)
    o = Vector((seed * 7.3, seed * 1.9, 4))
    for v in bm.verts:
        p = v.co.copy()
        f, _ = broken(p + o, 0.95, 0.5)
        d = 0.64 + 0.2 * noise.noise(p * 0.9 + o) + 0.09 * f + 0.025 * noise.noise(p * 5 + o)
        v.co = Vector((p.x * d, p.y * d * (0.86 + 0.06 * seed), max(-0.25, 0.42 + p.z * d * 0.98)))
    o = fl._mesh_obj("s", bm, M["rock"], r, True)
    o.modifiers.new("d", "DECIMATE").ratio = 0.22
    fl.apply_mods(o)
    fl._auto_smooth(o, 34)


for i in (1, 2, 3): stone(f"lagoon_stone{i}", i)

r = root("lagoon_rock")  # all boxes of the rock as one thing, eaten by the sea
bm = bmesh.new()
for x0, y0, z0, x1, y1, z1 in [(-q[3], q[1], q[2], -q[0], q[4], q[5]) for q in ROCK]:  # (the game mirrors x on the way in)
    e = 0.02
    q = [bm.verts.new(b((x, y, z))) for x in (x0 - e, x1 + e) for y in (max(y0, -2) - e, y1 + (0 if y1 > 7.3 and y1 < 7.5 else e)) for z in (z0 - e, z1 + e)]
    for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)): bm.faces.new([q[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
o = fl._mesh_obj("rock", bm, M["rock"], r, True)
m = o.modifiers.new("v", "REMESH"); m.mode = "VOXEL"; m.voxel_size = 0.17; m.adaptivity = 0
fl.apply_mods(o)
m = o.modifiers.new("s", "SMOOTH"); m.factor = 0.5; m.iterations = 3
fl.apply_mods(o)
me = o.data
co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
nr = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("normal", nr); nr = nr.reshape(-1, 3)
for i, (p, n) in enumerate(zip(co.copy(), nr)):
    v, k = Vector(p), Vector(p) * 0.42
    big, mid = noise.noise(k + Vector((3, 1, 7))), noise.noise(Vector((p[0] * 1.1, p[1] * 1.1, p[2] * 2.2)))
    f, gap = broken((p[0], p[1], p[2] * 1.7), 2.1, 0.4)
    g, _ = broken((p[0], p[1], p[2] * 1.6 + 40), 0.8, 0.4)
    crack = max(0.0, 1 - gap * 9)
    flat = max(0.0, n[2]) ** 2 if p[2] < 7.55 else 0.5 * max(0.0, n[2]) ** 2  # what one walks on stays where one stands
    d = -0.13 + 0.13 * big + 0.34 * f + 0.1 * g - 0.12 * crack + 0.05 * mid
    d = min(0.15, max(-0.42, d)) * (1 - flat) + flat * (-0.02 + 0.03 * mid + 0.02 * g)
    co[i] = p + n * d
me.vertices.foreach_set("co", co.ravel()); me.update()
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if max(v.co.z for v in f.verts) < -1.45], context="FACES")
bm.to_mesh(me); bm.free()
o.modifiers.new("d", "DECIMATE").ratio = min(1, 21000 / fl.tri_count([o]))
fl.apply_mods(o)
fl._auto_smooth(o, 32)

# ---------------------------------------------------------------- what the sea obeys, and what shows it
r = root("lagoon_sluice")
box("foot", (0, 0.04, 0), (0.62, 0.08, 0.5), "dark", r, 0.01)
box("body", (0, 0.42, -0.04), (0.44, 0.72, 0.36), "teal", r, 0.03)
box("sign", (0, 0.5, 0.145), (0.3, 0.22, 0.012), "white", r)
box("line", (0, 0.5, 0.153), (0.24, 0.03, 0.006), "blue", r)
upright("spindle", 0.035, 0.32, (0, 0.74, 0.0), "steel", r, 10)
W = lambda t, q: (q * math.cos(t), 1.0, q * math.sin(t))  # noqa: E731
tube("wheel", [W(2 * math.pi * j / 24, 0.29) for j in range(25)], 0.024, "red", r, 7, cap=False)
for j in range(4): tube(f"sp{j}", [W(math.pi / 2 * j, 0.03), W(math.pi / 2 * j, 0.29)], 0.016, "red", r, 6)
upright("hub", 0.06, 0.07, (0, 0.965, 0), "red", r, 10)
tube("pipe", [(0.16, 0.1, -0.1), (0.3, 0.1, -0.1), (0.42, 0.0, -0.1), (0.42, -0.6, -0.1)], 0.05, "dark", r, 8)

r = root("lagoon_dial")  # once round: high, falling, low, rising
fl.cyl("face", 0.75, 0.06, b((0, 0, 0)), M["white"], axis="Y", verts=40, parent=r)
tube("rim", [(0.76 * math.cos(t), 0.76 * math.sin(t), 0.02) for t in [2 * math.pi * j / 40 for j in range(41)]], 0.045, "pile", r, 6, cap=False)


def arc(n, a0, a1, q0, q1, mat, z):
    k = max(2, int((a1 - a0) / 0.12))
    p = lambda t, q: (-q * math.sin(t), q * math.cos(t), z)  # noqa: E731
    o = mesh(n, [p(a0 + (a1 - a0) * i / k, q) for i in range(k + 1) for q in (q0, q1)], [(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1) for i in range(k)], mat, r)
    if o.data.polygons[0].normal.y > 0: o.data.flip_normals()  # the game's +z


T = [0, 60, 150, 210, 300]
for i, c in enumerate(("blue", "teal", "yellow", "teal")): arc(f"q{i}", 2 * math.pi * T[i] / 300 + 0.02, 2 * math.pi * T[i + 1] / 300 - 0.02, 0.47, 0.66, c, 0.036)
for i in range(24):
    t = 2 * math.pi * i / 24
    arc(f"t{i}", t - 0.012, t + 0.012, 0.67 if i % 6 else 0.6, 0.71, "dark", 0.04)
r = root("lagoon_hand")
mesh("hand", [(-0.035, -0.12, 0.06), (0.035, -0.12, 0.06), (0.012, 0.62, 0.06), (-0.012, 0.62, 0.06)], [(0, 1, 2, 3)], "dark", r)
o = r.children[0]
if o.data.polygons[0].normal.y > 0: o.data.flip_normals()
fl.cyl("pin", 0.06, 0.05, b((0, 0, 0.06)), M["red"], axis="Y", verts=14, parent=r)

close()
print("total", fl.tri_count(), fl.export_glb(OUT, {"source": "blender/generators/lagoon.py"}))
