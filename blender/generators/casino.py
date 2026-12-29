"""
The gaming hall of High Stakes (packages/game-core/src/maps/highStakes.ts): what no library has.

    /home/user/.venv-blender/bin/python blender/generators/casino.py [out.glb]

  slots5, slots4   machines back to back, five or four to a side; origin in the middle on the floor, fronts to +x and -x
  slotstool        stool before one of them
  roulette, cards  tables for the wheel and for blackjack, 2.5 x 1.4 m
  chandelier       the flower under the dome; origin where it hangs, 5 m down
  piano            grand piano with its bench
  vaultdoor        round door, origin on the floor in its middle, its face to -x; vaultframe: what it shuts
  slat             one slat of a shutter, 1 m wide; slatfoot: its lowest one
  ropepost         post with a stretch of velvet rope, 1.6 m along x
  monitors         wall of screens, 5.2 x 1.9 m, face to -z; its pictures come from the map itself
  winch            the chandelier's, on a wall
  jackpot(lit)     over a machine that can be made to pay out
  painting0..3     framed pictures, 1.2 m, foot at 0, back at z 0
  drape            velvet beside a window, 0.7 x 3.5 m, from the floor
  fx_opal          lamp under a ceiling; fx_sconce: lamp on a wall, front to +z
  crownsign        the name of the house, 9 m, face to +z
  far_*            the Strip and the hotel's own tower

Coordinates below are the game's: x, height, z.
"""
import math
import os
import random
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import casino_art  # noqa: E402
import fl  # noqa: E402
import bmesh  # noqa: E402  (there once bpy is)
from arena_props import rod as _rod  # noqa: E402

bpy = fl.bpy
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/casino.glb")
fl.reset()
TMP = tempfile.mkdtemp()
for f in ("glow", "felt", "wheel", "walls"):
    getattr(casino_art, f)(os.path.join(TMP, f + ".jpg"))


def pictured(name, file, rough=0.5, glow=0.0):
    """A material with one of our pictures: as colour, or shining."""
    m = fl.mat(name, "#ffffff" if not glow else "#050505", rough=rough)
    nt, bsdf = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(file)
    nt.links.new(t.outputs["Color"], bsdf.inputs["Emission Color" if glow else "Base Color"])
    if glow:
        bsdf.inputs["Emission Strength"].default_value = glow
    return m


M = {
    "wood": fl.mat("caswood", "#3a1a0e", rough=0.28), "body": fl.mat("casbody", "#17171b", rough=0.3, metal=0.4), "red": fl.mat("casred", "#6d0f1c", rough=0.35, metal=0.3),
    "chrome": fl.mat("caschrome", "#c9ccd0", rough=0.16, metal=1), "gold": fl.mat("casgold", "#d9a441", rough=0.22, metal=1), "leather": fl.mat("casleather", "#5a1018", rough=0.45), "pad": fl.mat("caspad", "#17120f", rough=0.42),
    "steel": fl.mat("cassteel", "#8f959a", rough=0.32, metal=1), "dark": fl.mat("casdark", "#26292d", rough=0.5, metal=0.6), "white": fl.mat("caswhite", "#eee9dd", rough=0.5), "black": fl.mat("casblack", "#0a0a0c", rough=0.12),
    "velvet": fl.mat("casvelvet", "#64101d", rough=0.9), "petal": fl.mat("caspetal", "#ffe6bf", rough=0.35, emission="#ffb765", emission_strength=0.55), "bulb": fl.mat("casbulb", "#fff1d6", emission="#ffdca0", emission_strength=5),
    "neon": fl.mat("casneon", "#ffd9a0", emission="#ffb040", emission_strength=5), "neonred": fl.mat("casneonred", "#ff6a60", emission="#ff2f3a", emission_strength=5), "lampred": fl.mat("caslampred", "#ff5040", emission="#ff2010", emission_strength=4),
    "chipr": fl.mat("chipr", "#a81c2c", rough=0.4), "chipg": fl.mat("chipg", "#1d6b3c", rough=0.4), "chipb": fl.mat("chipb", "#1c3f86", rough=0.4), "chipk": fl.mat("chipk", "#17171a", rough=0.4),
    "walls": pictured("caswalls", os.path.join(TMP, "walls.jpg"), 0.6), "lamp": fl.mat("lamp", "#ffffff", emission="#ffffff", emission_strength=1),
    "glow": pictured("casglow", os.path.join(TMP, "glow.jpg"), 0.12, 1.6), "felt": pictured("casfelt", os.path.join(TMP, "felt.jpg"), 0.95), "wheel": pictured("caswheel", os.path.join(TMP, "wheel.jpg"), 0.25),
}


# (operators walk through every object of the scene: with thousands of parts each call takes longer than the last)
fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))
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


def thick(n, vs, faces, mat, parent, by, smooth=True):
    """A sheet with two sides."""
    k = len(vs)
    rim = {}
    for f in faces:
        for i, j in zip(f, f[1:] + f[:1]):
            rim[(i, j)] = rim.pop((j, i), None) is None or None
    edge = [e for e, on in rim.items() if on]
    o = mesh(n, list(vs) + [(x, y + by, z) for x, y, z in vs], list(faces) + [tuple(i + k for i in reversed(f)) for f in faces] + [(j, i, i + k, j + k) for i, j in edge], mat, parent, smooth=smooth)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    fl._auto_smooth(o, 50)
    return o


def b(p):
    """Game to Blender: height is z there, and the game's +z is -y."""
    return (p[0], -p[2], p[1])


def rod(n, p, q, r, mat, parent, verts=8):
    return _rod(n, b(p), b(q), r, M[mat], parent, verts)


def box(n, c, s, mat, parent, bevel=0.0):
    return fl.box(n, (s[0], s[2], s[1]), b(c), M[mat], parent=parent, bevel=bevel)


def upright(n, r, h, at, mat, parent, verts=20, r2=None, bevel=0.0):
    return fl.cyl(n, r, h, b((at[0], at[1] + h / 2, at[2])), M[mat], axis="Z", verts=verts, parent=parent, r2=r2, bevel=bevel)


def mesh(n, verts, faces, mat, parent, uvs=None, smooth=False):
    """`verts` in the game's coordinates, faces counter-clockwise seen from outside there (the change of sides turns them round)."""
    bm = bmesh.new()
    vs = [bm.verts.new(b(v)) for v in verts]
    layer = bm.loops.layers.uv.new("UVMap") if uvs else None
    for f in faces:
        k = bm.faces.new([vs[i] for i in f])
        if layer:
            for l, i in zip(k.loops, f):
                l[layer].uv = uvs[i]
    return fl._mesh_obj(n, bm, M[mat], parent, smooth)


def prism(n, outline, y0, y1, mat, parent, bevel=0.0):
    """An outline of (x, z), upright from y0 to y1."""
    bm = bmesh.new()
    lo, hi = [bm.verts.new(b((x, y0, z))) for x, z in outline], [bm.verts.new(b((x, y1, z))) for x, z in outline]
    k = len(outline)
    bm.faces.new(lo), bm.faces.new(hi)
    for i in range(k):
        bm.faces.new((lo[i], lo[(i + 1) % k], hi[(i + 1) % k], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5], offset=bevel, segments=2, affect="EDGES", profile=0.6)
    return fl._mesh_obj(n, bm, M[mat], parent, False)


def cell(i, name=False):
    """Where picture i of the glow sheet lies: u0, v0, u1, v1 (v up)."""
    x, y, h = (i % 3) * 341, (512 + (i // 3) * 170 if name else (i // 3) * 256), 170 if name else 256
    return (x + 1) / 1024, 1 - (y + h - 1) / 1024, (x + 340) / 1024, 1 - (y + 1) / 1024


# ---------------------------------------------------------------- slot machines
PROFILE = [(0.0, 0.0), (0.6, 0.0), (0.62, 0.06), (0.62, 0.7), (0.745, 0.76), (0.745, 0.83), (0.53, 0.905), (0.445, 1.385), (0.52, 1.42), (0.49, 1.86), (0.0, 1.9)]


def machine(parent, z, side, kind, w):
    """One machine; `side` +1 looks to +x."""
    n, hw, s = f"m{side}{z:.2f}", w / 2 - 0.012, side
    at = lambda x, y, k: (s * x, y, z + k)  # noqa: E731
    k = len(PROFILE)
    vs = [at(x, y, -hw) for x, y in PROFILE] + [at(x, y, hw) for x, y in PROFILE]
    front = [(i, i + 1, i + 1 + k, i + k) for i in range(1, k - 1)]
    o = mesh(n, vs, front + [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))], "red" if kind % 2 else "body", parent)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()

    def panel(p0, p1, half, mat, uv, out=0.006):
        (x0, y0), (x1, y1) = p0, p1
        l = math.hypot(x1 - x0, y1 - y0)
        nx, ny = (y1 - y0) / l * out, -(x1 - x0) / l * out
        q = [at(x0 + nx, y0 + ny, -half), at(x0 + nx, y0 + ny, half), at(x1 + nx, y1 + ny, half), at(x1 + nx, y1 + ny, -half)]
        u0, v0, u1, v1 = uv
        # (seen from the front +z is to the left of somebody who looks along -x)
        us = [(u1, v0), (u0, v0), (u0, v1), (u1, v1)] if s > 0 else [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        mesh(n + mat + f"{y0:.2f}", q, [(0, 3, 2, 1) if s > 0 else (0, 1, 2, 3)], mat, parent, us)
    lerp = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)  # noqa: E731
    panel(lerp(PROFILE[6], PROFILE[7], 0.07), lerp(PROFILE[6], PROFILE[7], 0.95), hw - 0.035, "glow", cell(kind))
    panel(lerp(PROFILE[8], PROFILE[9], 0.08), lerp(PROFILE[8], PROFILE[9], 0.94), hw - 0.03, "glow", cell(kind, True))
    panel((0.62, 0.2), (0.62, 0.56), hw - 0.06, "glow", cell((kind + 3) % 6, True))
    # bright metal along the edges and round the screen
    for e in (-1, 1):
        for i in range(2, k - 1):
            p, q = PROFILE[i], PROFILE[i + 1]
            if i < k - 2:
                rod(f"{n}e{e}{i}", at(p[0] + 0.004, p[1], e * hw), at(q[0] + 0.004, q[1], e * hw), 0.012, "chrome", parent, 5)
    rod(n + "c1", at(0.452, 1.4, -hw), at(0.452, 1.4, hw), 0.014, "gold", parent, 6)
    rod(n + "c2", at(0.535, 0.905, -hw), at(0.535, 0.905, hw), 0.012, "gold", parent, 6)
    box(n + "tray", at(0.65, 0.63, 0), (0.1, 0.07, w * 0.5), "chrome", parent)
    # buttons on the slope of the desk, the big one to the right
    for i in range(5):
        t = 0.35
        x, y = lerp(PROFILE[5], PROFILE[6], t)
        right = -s
        box(f"{n}b{i}", at(x, y + 0.008, right * (-0.22 + i * 0.09)), (0.045, 0.02, 0.06), "white" if i < 4 else "red", parent, 0.004)
    upright(n + "big", 0.035, 0.03, at(lerp(PROFILE[5], PROFILE[6], 0.35)[0], lerp(PROFILE[5], PROFILE[6], 0.35)[1], -s * 0.27), "lampred", parent, 12)
    upright(n + "can", 0.03, 0.09, at(0.3, 1.88, 0), "neon", parent, 10)


for name, count, w in (("slots5", 5, 0.76), ("slots4", 4, 0.7)):
    r = root(name)
    for s in (-1, 1):
        for i in range(count):
            machine(r, (i - (count - 1) / 2) * w, s, (i * 2 + (0 if s > 0 else 3) + (1 if count == 4 else 0)) % 6, w)
    L = count * w
    for e in (-1, 1):
        box(f"end{e}", (0, 0.93, e * (L / 2 + 0.006)), (0.98, 1.86, 0.03), "wood", r, 0.006)

r = root("slotstool")
upright("foot", 0.2, 0.025, (0, 0, 0), "chrome", r, 24)
upright("post", 0.028, 0.5, (0, 0.02, 0), "chrome", r, 10)
fl.torus("ring", 0.15, 0.012, b((0, 0.24, 0)), M["chrome"], parent=r, seg=20, mseg=6)
upright("seat", 0.19, 0.09, (0, 0.52, 0), "leather", r, 24, bevel=0.03)
prism("back", [(0.12 + 0.07 * math.cos(a), 0.2 * math.sin(a)) for a in [math.radians(v) for v in range(-75, 76, 15)]] + [(0.08 + 0.06 * math.cos(a), 0.2 * math.sin(a)) for a in [math.radians(v) for v in range(75, -76, -15)]], 0.63, 0.86, "leather", r, 0.012)

# ---------------------------------------------------------------- tables
R = random.Random(11)


def letters(s, size, y, mat, parent, depth=0.06):
    c = bpy.data.curves.new("t" + s, "FONT")
    c.body, c.size, c.extrude, c.align_x = s, size, depth, "CENTER"
    c.resolution_u = 3
    f = "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
    if os.path.exists(f):
        c.font = bpy.data.fonts.load(f)
    o = bpy.data.objects.new("t" + s, c)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.view_layer.objects.active
    o.select_set(False)
    o.data.materials.clear()
    o.data.materials.append(M[mat])
    # upright, readable from the game's +z (Blender's -y)
    o.rotation_euler = (math.pi / 2, 0, 0)
    o.location = b((0, y, 0))
    o.parent = parent
    return o


def chips(parent, x, y, z, n, mat, key):
    upright(f"ch{key}", 0.02, 0.0036 * n, (x, y, z), mat, parent, 12)
    upright(f"cr{key}", 0.0205, 0.0036 * n * 0.3, (x, y + 0.0036 * n * 0.35, z), "white", parent, 12)


def card(parent, x, y, z, turn, key, back=False):
    c, s, w, h = math.cos(turn), math.sin(turn), 0.029, 0.044
    p = [(x + a * c - e * s, y, z + a * s + e * c) for a, e in ((-w, -h), (w, -h), (w, h), (-w, h))]
    mesh(f"cd{key}", p, [(0, 3, 2, 1)], "red" if back else "white", parent)


def legs(parent, xs, w, h):
    for i, x in enumerate(xs):
        box(f"ped{i}", (x, h / 2, 0), (w, h, 0.62), "wood", parent, 0.02)
        box(f"pbase{i}", (x, 0.05, 0), (w + 0.16, 0.1, 0.86), "wood", parent, 0.02)
        box(f"pgold{i}", (x, 0.12, 0), (w + 0.02, 0.025, 0.64), "gold", parent)


r = root("roulette")
legs(r, (-0.75, 0.8), 0.5, 0.78)
box("apron", (0, 0.83, 0), (2.36, 0.12, 1.26), "wood", r, 0.02)
prism("top", [(-1.2, -0.66), (1.2, -0.66), (1.2, 0.66), (-1.2, 0.66)], 0.86, 0.905, "wood", r)
X0, X1, Z = -1.16, 1.16, 0.62
mesh("cloth", [(X0, 0.908, -Z), (X1, 0.908, -Z), (X1, 0.908, Z), (X0, 0.908, Z)], [(0, 3, 2, 1)], "felt", r, [(0, 1), (1, 1), (1, 0.5), (0, 0.5)])
for e in (-1, 1):
    rod(f"rx{e}", (-1.21, 0.915, e * 0.665), (1.21, 0.915, e * 0.665), 0.045, "pad", r, 12)
    rod(f"rz{e}", (e * 1.21, 0.915, -0.665), (e * 1.21, 0.915, 0.665), 0.045, "pad", r, 12)
    for f in (-1, 1):
        fl.sphere(f"rc{e}{f}", 0.045, b((e * 1.21, 0.915, f * 0.665)), M["pad"], segs=12, rings=8, parent=r)
W = (-0.72, 0, 0)
upright("bowl", 0.41, 0.1, (W[0], 0.905, 0), "wood", r, 40, r2=0.43)
fl.torus("brim", 0.415, 0.022, b((W[0], 1.005, 0)), M["wood"], parent=r, seg=40, mseg=8)
fl.torus("brim2", 0.375, 0.008, b((W[0], 1.012, 0)), M["gold"], parent=r, seg=40, mseg=6)
# the wheel lies a little sunk: the ring of numbers, rising to the middle
seg = 37
ring = [(W[0], 1.012 + 0.03, 0)] + [(W[0] + 0.37 * math.cos(a), 1.0 + 0.006, 0.37 * math.sin(a)) for a in [2 * math.pi * i / seg for i in range(seg)]]
mesh("disc", ring, [(0, 1 + (i + 1) % seg, 1 + i) for i in range(seg)], "wheel", r, [(0.5, 0.5)] + [(0.5 + 0.485 * math.cos(2 * math.pi * i / seg), 0.5 - 0.485 * math.sin(2 * math.pi * i / seg)) for i in range(seg)])
upright("hub", 0.035, 0.09, (W[0], 1.02, 0), "gold", r, 16, r2=0.02)
for i in range(4):
    a = i * math.pi / 2 + 0.4
    rod(f"arm{i}", (W[0], 1.085, 0), (W[0] + 0.12 * math.cos(a), 1.075, 0.12 * math.sin(a)), 0.008, "gold", r, 6)
    fl.sphere(f"kn{i}", 0.015, b((W[0] + 0.125 * math.cos(a), 1.075, 0.125 * math.sin(a))), M["gold"], segs=8, rings=6, parent=r)
fl.sphere("ball", 0.012, b((W[0] + 0.24, 1.035, 0.12)), M["white"], segs=8, rings=6, parent=r)
for i in range(16):
    chips(r, 0.02 + R.randrange(12) * 0.104 - 0.19 + 0.05, 0.909, -0.38 + R.randrange(5) * 0.18 - 0.02, R.randrange(2, 12), R.choice(("chipr", "chipg", "chipb", "chipk")), i)
for i in range(4):
    for j in range(3):
        chips(r, -0.16 + j * 0.045, 0.909, -0.56 + i * 0.045, R.randrange(14, 22), ("chipr", "chipg", "chipb", "chipk")[i], f"t{i}{j}")

r = root("cards")
HALF = [(1.2 * math.cos(a), -0.56 + 1.22 * math.sin(a)) for a in [math.pi * i / 24 for i in range(25)]]
legs(r, (-0.45, 0.45), 0.4, 0.78)
prism("top", [(x * 0.97, z * 0.97) for x, z in HALF], 0.8, 0.905, "wood", r)
vs = [(x * 0.95, 0.908, -0.56 + (z + 0.56) * 0.95 + 0.02) for x, z in HALF]
mesh("cloth", vs, [tuple(range(len(vs)))], "felt", r, [(0.5 - x / 2.4, 0.5 - (z + 0.56) / 1.22 * 0.49 - 0.003) for x, _, z in vs])
for i in range(24):
    (x0, z0), (x1, z1) = HALF[i], HALF[i + 1]
    rod(f"rim{i}", (x0, 0.915, z0), (x1, 0.915, z1), 0.045, "pad", r, 10)
rod("rimb", (-1.2, 0.905, -0.6), (1.2, 0.905, -0.6), 0.03, "wood", r, 8)
box("rack", (0, 0.925, -0.46), (0.62, 0.035, 0.12), "gold", r, 0.006)
for i in range(11):
    rod(f"rk{i}", (-0.27 + i * 0.054, 0.945, -0.51), (-0.27 + i * 0.054, 0.945, -0.41), 0.02, ("chipr", "chipg", "chipb", "chipk")[i % 4], r, 10)
box("shoe", (0.62, 0.97, -0.38), (0.13, 0.12, 0.26), "black", r, 0.01)
box("bin", (-0.62, 0.96, -0.4), (0.11, 0.1, 0.16), "black", r, 0.01)
for i in range(7):
    a = math.pi * (0.1 + 0.8 * i / 6)
    x, z, t = 0.92 * math.cos(a), -0.56 + 0.86 * math.sin(a), a - math.pi / 2
    if i % 3 != 1:
        card(r, x * 0.86, 0.911, -0.56 + (z + 0.56) * 0.84, t + 0.1, f"a{i}")
        card(r, x * 0.86 + 0.03, 0.9125, -0.56 + (z + 0.56) * 0.84 + 0.012, t - 0.15, f"b{i}")
        chips(r, x * 1.12, 0.909, -0.56 + (z + 0.56) * 1.08, R.randrange(4, 16), R.choice(("chipr", "chipg", "chipb", "chipk")), f"p{i}")
        chips(r, x * 1.12 + 0.045, 0.909, -0.56 + (z + 0.56) * 1.08, R.randrange(4, 12), R.choice(("chipr", "chipg", "chipb", "chipk")), f"q{i}")
card(r, -0.04, 0.911, -0.28, 0, "d1")
card(r, 0.04, 0.911, -0.28, 0.05, "d2", True)

# ---------------------------------------------------------------- the flower under the dome
r = root("chandelier")
rod("stem", (0, 0, 0), (0, -3.6, 0), 0.05, "gold", r, 12)
upright("rose", 0.35, 0.12, (0, -0.12, 0), "gold", r, 32)
for y, q in ((-1.2, 0.13), (-2.2, 0.17), (-3.4, 0.26)):
    fl.sphere(f"kn{y}", q, b((0, y, 0)), M["gold"], segs=20, rings=12, parent=r)


def petal(parent, key, turn, r0, y0, long, wide, rise, droop):
    """A leaf of glass, cupped, from the calyx outwards."""
    N, K, vs = 7, 4, []
    for i in range(N + 1):
        t = i / N
        w = wide * math.sin(math.pi * min(1, 0.12 + 0.86 * t)) ** 0.8
        x, y = r0 + long * t, y0 + rise * math.sin(t * math.pi * 0.62) - droop * t ** 3
        for j in range(K + 1):
            v = (j / K) * 2 - 1
            z = v * w / 2
            yy = y + 0.22 * w * v * v
            vs.append((x * math.cos(turn) - z * math.sin(turn), yy, x * math.sin(turn) + z * math.cos(turn)))
    fs = []
    for i in range(N):
        for j in range(K):
            q = (i * (K + 1) + j, i * (K + 1) + j + 1, (i + 1) * (K + 1) + j + 1, (i + 1) * (K + 1) + j)
            fs += [q]
    thick(f"pe{key}", vs, fs, "petal", parent, 0.018)
    # a line of gold along its middle
    for i in range(N):
        p, q = vs[i * (K + 1) + K // 2], vs[(i + 1) * (K + 1) + K // 2]
        rod(f"ve{key}{i}", (p[0], p[1] - 0.012, p[2]), (q[0], q[1] - 0.012, q[2]), 0.012, "gold", parent, 4)


for ring_, (n, r0, y0, long, wide, rise, droop) in enumerate(((12, 0.2, -3.3, 2.1, 0.86, 0.75, 0.55), (9, 0.16, -3.15, 1.5, 0.74, 0.95, 0.3), (6, 0.12, -3.0, 0.9, 0.56, 0.95, 0.1))):
    for i in range(n):
        petal(r, f"{ring_}{i}", 2 * math.pi * (i + ring_ * 0.5) / n, r0, y0, long, wide, rise, droop)
for i in range(18):
    a, q = 2 * math.pi * i / 18, 0.55 if i % 2 else 0.95
    p, e = (0.1 * math.cos(a), -3.45, 0.1 * math.sin(a)), (q * math.cos(a), -3.9 - (0.35 if i % 2 else 0), q * math.sin(a))
    rod(f"st{i}", p, e, 0.01, "gold", r, 5)
    fl.sphere(f"bu{i}", 0.055, b((e[0], e[1] - 0.04, e[2])), M["bulb"], segs=10, rings=8, parent=r)
for i in range(24):
    a = 2 * math.pi * i / 24
    fl.sphere(f"up{i}", 0.035, b((1.15 * math.cos(a), -2.75, 1.15 * math.sin(a))), M["bulb"], segs=8, rings=6, parent=r)

# ---------------------------------------------------------------- grand piano: keys to -z
r = root("piano")
CURVE = [(-0.74, -0.75), (0.74, -0.75), (0.74, -0.1), (0.7, 0.25), (0.48, 0.55), (0.3, 0.8), (0.16, 1.05), (-0.1, 1.2), (-0.42, 1.2), (-0.66, 1.05), (-0.74, 0.8)]
prism("case", [p for p in CURVE], 0.66, 0.98, "black", r, 0.012)
prism("board", [(x * 0.94, z * 0.94 + 0.02) for x, z in CURVE[2:]] + [(-0.69, -0.3), (0.69, -0.3)], 0.975, 0.988, "gold", r)
box("keys", (0, 0.76, -0.86), (1.24, 0.05, 0.2), "white", r)
box("slip", (0, 0.72, -0.86), (1.48, 0.06, 0.3), "black", r, 0.006)
for i in range(36):
    if i % 7 not in (2, 6):
        box(f"bk{i}", (-0.6 + i * 0.0342, 0.794, -0.82), (0.013, 0.02, 0.11), "black", r)
for e in (-1, 1):
    box(f"arm{e}", (e * 0.68, 0.8, -0.86), (0.12, 0.14, 0.3), "black", r, 0.01)
vs = [(x, z) for x, z in CURVE[2:]] + [(-0.74, -0.2)]
tilt = math.radians(38)
top = [(-0.74 + (x + 0.74) * math.cos(tilt), 1.0 + (x + 0.74) * math.sin(tilt), z) for x, z in vs]
thick("lid", top, [tuple(range(len(top)))], "black", r, 0.022, False)
rod("prop", (0.5, 0.98, 0.1), (0.24, 1.76, 0.1), 0.01, "gold", r, 6)
box("stand", (0, 1.12, -0.38), (0.7, 0.26, 0.015), "black", r)
for x, z in ((-0.58, -0.6), (0.58, -0.6), (-0.2, 0.9)):
    upright(f"leg{x}", 0.045, 0.66, (x, 0, z), "black", r, 10, r2=0.07)
    fl.sphere(f"cas{x}", 0.035, b((x, 0.035, z)), M["gold"], segs=10, rings=6, parent=r)
rod("ped", (0, 0.1, -0.5), (0, 0.66, -0.3), 0.02, "gold", r, 6)
box("bench", (0, 0.47, -1.35), (0.76, 0.09, 0.34), "leather", r, 0.02)
for x in (-0.33, 0.33):
    for z in (-1.48, -1.22):
        rod(f"bl{x}{z}", (x, 0, z), (x, 0.44, z), 0.02, "black", r, 8)

# ---------------------------------------------------------------- vault door, its face to -x
r = root("vaultdoor")
CY, RAD = 1.15, 1.6


def disc(n, rad, x0, x1, mat, parent, verts=64, bevel=0.0):
    return fl.cyl(n, rad, abs(x1 - x0), b(((x0 + x1) / 2, CY, 0)), M[mat], axis="X", verts=verts, parent=parent, bevel=bevel)


disc("slab", RAD, 0.17, -0.12, "steel", r, bevel=0.02)
disc("face", RAD * 0.86, -0.12, -0.17, "dark", r, bevel=0.01)
disc("mid", RAD * 0.42, -0.17, -0.22, "steel", r, 48, 0.01)
for i in range(24):
    a = 2 * math.pi * i / 24
    disc_at = (0, CY + RAD * 0.93 * math.sin(a), RAD * 0.93 * math.cos(a))
    rod(f"bo{i}", (-0.12, disc_at[1], disc_at[2]), (-0.145, disc_at[1], disc_at[2]), 0.035, "steel", r, 8)
for i in range(8):
    a = 2 * math.pi * (i + 0.5) / 8
    p, q = [(-0.215, CY + k * math.sin(a), k * math.cos(a)) for k in (0.3, RAD * 0.84)]
    rod(f"bar{i}", p, q, 0.05, "steel", r, 10)
    box(f"gu{i}", (-0.19, CY + 0.95 * math.sin(a), 0.95 * math.cos(a)), (0.08, 0.2, 0.2), "gold", r, 0.02)
fl.torus("wheel", 0.36, 0.028, b((-0.42, CY, 0)), M["gold"], parent=r, rot=(0, math.pi / 2, 0), seg=36, mseg=8)
rod("axle", (-0.2, CY, 0), (-0.44, CY, 0), 0.05, "steel", r, 14)
for i in range(5):
    a = 2 * math.pi * i / 5 + 0.3
    rod(f"sp{i}", (-0.42, CY, 0), (-0.42, CY + 0.36 * math.sin(a), 0.36 * math.cos(a)), 0.018, "gold", r, 8)
box("lock", (-0.2, CY - 0.62, 0.0), (0.1, 0.16, 0.24), "black", r, 0.01)
box("lockd", (-0.255, CY - 0.6, 0.0), (0.01, 0.06, 0.16), "lampred", r)
r = root("vaultframe")
# round the opening 2 x 2.3 m, on the side of the door
for e in (-1, 1):
    box(f"fj{e}", (0, 1.18, e * 1.12), (0.16, 2.36, 0.24), "steel", r, 0.015)
box("fh", (0, 2.42, 0), (0.16, 0.24, 2.48), "steel", r, 0.015)
box("rail", (-0.09, 0.012, -1.4), (0.5, 0.024, 6.2), "dark", r)
for z in (-2.9, -1.4, 0.1):
    box(f"stripe{z}", (-0.38, 0.026, z), (0.06, 0.004, 1.3), "gold", r)

# ---------------------------------------------------------------- shutters
r = root("slat")
vs = [(-0.5, y, x) for x, y in ((0.0, 0.0), (0.028, 0.02), (0.03, 0.06), (0.012, 0.115), (-0.012, 0.115), (-0.03, 0.06), (-0.028, 0.02))]
k = len(vs)
o = mesh("s", vs + [(0.5, y, z) for _, y, z in vs], [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)], "steel", r)
bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
r = root("slatfoot")
box("f", (0, 0.05, 0), (1, 0.1, 0.08), "dark", r, 0.01)
for e in (-1, 1):
    box(f"l{e}", (0, 0.05, e * 0.042), (0.9, 0.025, 0.006), "lampred", r)

# ---------------------------------------------------------------- post and rope
r = root("winch")  # on the wall, front to +z: drum, crank, the rope up to the roof
box("plate", (0, 0, 0.02), (0.62, 0.9, 0.04), "wood", r, 0.006)
for e in (-1, 1):
    box(f"cheek{e}", (e * 0.2, 0, 0.13), (0.03, 0.34, 0.2), "gold", r, 0.006)
fl.cyl("drum", 0.085, 0.36, b((0, 0, 0.14)), M["chrome"], axis="X", verts=20, parent=r)
for i in range(9):
    fl.torus(f"turn{i}", 0.092, 0.012, b((-0.15 + i * 0.0375, 0, 0.14)), M["velvet"], parent=r, rot=(0, math.pi / 2, 0), seg=18, mseg=5)
rod("rope", (0.1, 0.08, 0.14), (0.1, 3.2, 0.06), 0.011, "velvet", r, 6)
rod("axle", (0.2, 0, 0.14), (0.3, 0, 0.14), 0.016, "chrome", r, 8)
rod("arm", (0.3, 0, 0.14), (0.3, 0.2, 0.14), 0.014, "gold", r, 8)
rod("grip", (0.3, 0.2, 0.14), (0.42, 0.2, 0.14), 0.02, "wood", r, 10)

# over a machine that can be made to pay out: dark letters, and the same alight
for name, m_, k in (("jackpot", "gold", 1.0), ("jackpotlit", "neon", 1.04)):
    r = root(name)
    for e in (-1, 1):
        rod(f"post{e}", (e * 0.24, 0, 0), (e * 0.24, 0.12, 0), 0.012, "gold", r, 6)
    box("board", (0, 0.26, 0), (0.74, 0.28, 0.05), "red", r, 0.012)
    o = letters("JACKPOT", 0.17 * k, 0, m_, r, 0.012)
    o.location = b((0, 0.21, 0.03))
    o.rotation_euler = (math.pi / 2, 0, 0)
    for i in range(11):
        for q in (0.13, 0.39):
            fl.sphere(f"bulb{i}{q}", 0.014 * k, b((-0.34 + i * 0.068, q, 0.03)), M["neon" if name == "jackpotlit" else "gold"], segs=8, rings=6, parent=r)

# ---------------------------------------------------------------- on the walls
for k in range(4):
    r = root(f"painting{k}")
    u0, v0 = (k % 2) * 0.5, 0.5 - (k // 2) * 0.5
    me = bpy.data.meshes.new("pic"); me.from_pydata([b((x, y, 0.025)) for x, y in ((-0.5, 0.1), (0.5, 0.1), (0.5, 1.1), (-0.5, 1.1))], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name="UVMap")
    for j, (u, v) in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[j].uv = (u0 + 0.004 + u * 0.492, v0 + 0.004 + v * 0.492)
    o = bpy.data.objects.new("pic", me); bpy.context.scene.collection.objects.link(o); o.data.materials.append(M["walls"]); o.parent = r
    box("back", (0, 0.6, 0.008), (1.08, 1.08, 0.016), "wood", r, 0.002)
    for e in (-1, 1):
        box(f"u{e}", (e * 0.55, 0.6, 0.03), (0.1, 1.2, 0.055), "gold", r, 0.014); box(f"ui{e}", (e * 0.5, 0.6, 0.03), (0.024, 1.02, 0.04), "wood", r, 0.004)
        box(f"q{e}", (0, 0.6 + e * 0.55, 0.03), (1.2, 0.1, 0.055), "gold", r, 0.014); box(f"qi{e}", (0, 0.6 + e * 0.5, 0.03), (1.02, 0.024, 0.04), "wood", r, 0.004)

r = root("drape")
N, vs, fs = 28, [], []
for j, (y, w, dep) in enumerate(((3.5, 0.7, 0.045), (2.4, 0.66, 0.055), (1.35, 0.4, 0.05), (1.2, 0.36, 0.045), (1.05, 0.42, 0.055), (0.02, 0.6, 0.07))):
    for i in range(N + 1):
        t = i / N; vs.append((-0.35 + t * w, y, 0.11 + dep * math.sin(t * math.pi * 11)))
for j in range(5):
    for i in range(N): q = j * (N + 1) + i; fs.append((q, q + 1, q + N + 2, q + N + 1))
thick("cloth", vs, fs, "velvet", r, 0.012)
box("tie", (-0.16, 1.2, 0.11), (0.4, 0.05, 0.13), "gold", r, 0.012)

r = root("fx_opal")
upright("plate", 0.2, 0.04, (0, 0.11, 0), "gold", r, 28)
upright("neck", 0.13, 0.12, (0, 0.08, 0), "gold", r, 20)
o = fl.sphere("glass", 0.2, b((0, 0.03, 0)), M["lamp"], segs=24, rings=12, parent=r); o.scale = (1, 1, 0.62)
upright("ring", 0.212, 0.025, (0, 0.03, 0), "gold", r, 28)
fl.sphere("tip", 0.022, b((0, -0.105, 0)), M["gold"], segs=10, rings=8, parent=r)

r = root("fx_sconce")
box("plate", (0, 0, -0.1), (0.1, 0.42, 0.03), "gold", r, 0.01)
rod("arm", (0, -0.1, -0.1), (0, -0.1, 0), 0.014, "gold", r, 8)
upright("cup", 0.06, 0.05, (0, -0.1, 0), "gold", r, 18)
upright("glass", 0.048, 0.3, (0, -0.06, 0), "lamp", r, 18)
upright("cap", 0.055, 0.03, (0, 0.24, 0), "gold", r, 18)

r = root("ropepost")
upright("base", 0.16, 0.03, (0, 0, 0), "gold", r, 28)
upright("po", 0.022, 0.92, (0, 0.02, 0), "gold", r, 12)
fl.sphere("kn", 0.042, b((0, 0.97, 0)), M["gold"], segs=16, rings=10, parent=r)
N = 10
line = [(1.6 * i / N, 0.88 - 0.26 * math.sin(math.pi * i / N), 0) for i in range(N + 1)]
for i in range(N):
    rod(f"r{i}", line[i], line[i + 1], 0.02, "velvet", r, 8)

# ---------------------------------------------------------------- monitors: frames here, the pictures are another material the game fills
r = root("monitors")
import json  # noqa: E402
cams = fl.mat("cascams", "#050505", rough=0.2, emission="#ffffff", emission_strength=1.2)
file = os.path.join(HERE, "casino_cams.jpg")
if os.path.exists(file):
    t = cams.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(file)
    cams.node_tree.links.new(t.outputs["Color"], cams.node_tree.nodes["Principled BSDF"].inputs["Emission Color"])
M["cams"] = cams
box("wall", (0, 1.45, 0.06), (5.3, 1.98, 0.08), "dark", r)
for i in range(4):
    for j in range(3):
        x, y = (i - 1.5) * 1.3, 0.84 + j * 0.63
        box(f"fr{i}{j}", (x, y, 0), (1.26, 0.6, 0.07), "black", r, 0.006)
        w, h = 0.6, 0.27
        q = [(x - w, y - h, -0.037), (x + w, y - h, -0.037), (x + w, y + h, -0.037), (x - w, y + h, -0.037)]
        u0, v0 = i / 4, j / 3
        # seen from -z, +x is to the right
        mesh(f"pi{i}{j}", q, [(0, 1, 2, 3)], "cams", r, [(u0 + .003, v0 + .003), (u0 + .247, v0 + .003), (u0 + .247, v0 + .33), (u0 + .003, v0 + .33)])

# ---------------------------------------------------------------- the name over the door
r = root("crownsign")



letters("MERIDIAN CROWN", 0.95, 0.1, "neon", r)
letters("CASINO  ·  HOTEL", 0.42, -0.62, "neonred", r)
P = [(-1, 0), (-1.15, 1.0), (-0.55, 0.45), (0, 1.25), (0.55, 0.45), (1.15, 1.0), (1, 0), (-1, 0)]
for i in range(len(P) - 1):
    rod(f"cr{i}", (P[i][0], 1.25 + P[i][1], 0), (P[i + 1][0], 1.25 + P[i + 1][1], 0), 0.05, "neon", r, 8)
for x, y in ((-1.15, 1.0), (0, 1.25), (1.15, 1.0)):
    fl.sphere(f"cp{x}", 0.13, b((x, 1.32 + y, 0)), M["neonred"], segs=12, rings=8, parent=r)
box("rail1", (0, 0.02, -0.12), (10.4, 0.06, 0.06), "dark", r)
box("rail2", (0, 0.86, -0.12), (10.4, 0.06, 0.06), "dark", r)

# ---------------------------------------------------------------- the Strip beyond the wall, and the hotel's own tower: one mesh for each side of the horizon (engine/world/skyline.ts), their fronts to +z
for n, c in (("stripa", "#8d8272"), ("stripb", "#4a5058"), ("stripc", "#a59b8c"), ("palmtrunk", "#6b5843"), ("palmleaf", "#27421f")):
    M[n] = fl.mat(n, c, rough=0.8)
for n, c, e in (("lit", "#ffd59a", 1.1), ("litcool", "#cfe2ff", 0.8), ("neonpink", "#ff3fa4", 4), ("neonblue", "#38b6ff", 4), ("neongold", "#ffb545", 4), ("neongreen", "#46ffa0", 3.4), ("neonwhite", "#fff2dc", 4)):
    M[n] = fl.mat(n, c, emission=c, emission_strength=e)
M["pane"] = fl.mat("pane", "#141b20", rough=0.1)


def tower(r, key, x, z, w, d, y0, floors, fh, wall, seed, lit=0.42, bay=3.0, cool=0.2, balcony=False):
    """A slab of hotel rooms: bands of wall and window, some of them lit."""
    rnd = random.Random(seed)
    h = floors * fh
    box(key + "core", (x, y0 + h / 2, z), (w - 0.5, h, d - 0.5), "pane", r)
    for f in range(floors + 1):
        box(f"{key}band{f}", (x, y0 + f * fh + (0.45 if f else 0.3), z), (w, 1.1 if f else 0.8, d), wall, r)
        if balcony and f:
            for e in (-1, 1):
                box(f"{key}bal{f}{e}", (x, y0 + f * fh - 0.05, z + e * (d / 2 + 0.55)), (w - 1, 0.18, 1.1), wall, r)
    for ax, length, off in (("x", w, d), ("z", d, w)):
        n = max(1, round(length / bay))
        for i in range(n + 1):
            p = -length / 2 + i * length / n
            for e in (-1, 1):
                c = (x + p, y0 + h / 2, z + e * (off / 2 - 0.05)) if ax == "x" else (x + e * (off / 2 - 0.05), y0 + h / 2, z + p)
                box(f"{key}pier{ax}{i}{e}", c, (0.5, h, 0.42) if ax == "x" else (0.42, h, 0.5), wall, r)
        for i in range(n):
            p = -length / 2 + (i + 0.5) * length / n
            for f in range(floors):
                for e in (-1, 1):
                    if rnd.random() < lit:
                        m = "litcool" if rnd.random() < cool else "lit"
                        o = off / 2 - 0.22
                        c = (x + p, y0 + f * fh + 2.05, z + e * o) if ax == "x" else (x + e * o, y0 + f * fh + 2.05, z + p)
                        part = 1 if rnd.random() < 0.6 else 0.5
                        s_ = (length / n - 0.7) * part
                        box(f"{key}win{ax}{i}{f}{e}", c, (s_, fh - 1.3, 0.05) if ax == "x" else (0.05, fh - 1.3, s_), m, r)
    box(key + "roof", (x, y0 + h + 0.6, z), (w + 0.4, 0.5, d + 0.4), wall, r)
    return y0 + h + 0.85


def sign(s, size, x, y, z, mat, r, depth=0.12, turn=0.0):
    o = letters(s, size, 0, mat, r, depth)
    o.location = b((x, y, z))
    o.rotation_euler = (math.pi / 2, 0, turn)
    return o


r = root("far_crown")  # stands on the roof of the hotel wing, 27 x 14 m
top = tower(r, "t", 0, 0, 26, 13, 0, 11, 3.4, "stripc", 3, 0.38, 3.2, 0.12, True)
box("pent", (0, top + 1.6, 0), (18, 3.2, 9), "pane", r)
box("pentr", (0, top + 3.4, 0), (19, 0.5, 10), "stripc", r)
sign("THE CROWN", 3.4, 0, top + 4.2, 4.6, "neongold", r, 0.2)
sign("THE CROWN", 3.4, 0, top + 4.2, -4.6, "neongold", r, 0.2, math.pi)
for e in (-1, 1):
    for f in (-1, 1):
        rod(f"edge{e}{f}", (e * 13.1, 0, f * 6.6), (e * 13.1, top, f * 6.6), 0.12, "neongold", r, 6)

r = root("far_strip_a")  # tall slab with a sign on its side
top = tower(r, "t", 0, 0, 34, 15, 0, 22, 3.3, "stripb", 5, 0.4, 3.4, 0.35)
sign("TIDEWATER", 5, 0, top - 7.5, 7.8, "neonblue", r, 0.3)
for i in range(5):
    box(f"rib{i}", (-17 + i * 8.5, top / 2, 7.75), (0.35, top - 12, 0.2), "neonblue", r)
low = tower(r, "p", 0, 10, 60, 24, 0, 3, 5, "stripb", 6, 0.8, 5, 0.1)
box("canopy", (0, 5.4, 25), (26, 0.7, 8), "neonwhite", r)

r = root("far_strip_b")  # three wings that step up to a crown of light
for k, (w, f, z) in enumerate(((44, 12, 4), (30, 18, 0), (16, 25, -4))):
    top = tower(r, f"t{k}", 0, z, w, 16, 0, f, 3.3, "stripa", 10 + k, 0.36, 3.2, 0.15)
    box(f"line{k}", (0, top + 0.1, z + 8.3), (w, 0.5, 0.3), "neonpink", r)
    for e in (-1, 1):
        box(f"side{k}{e}", (e * w / 2, top / 2, z + 8.3), (0.4, top, 0.3), "neonpink", r)
sign("ROSE PALACE", 3.6, 0, 27, 13, "neonpink", r, 0.3)

r = root("far_strip_c")  # low hall under a dome
low = tower(r, "h", 0, 0, 56, 30, 0, 3, 5.5, "stripc", 21, 0.75, 4, 0.1)
fl.sphere("dome", 13, b((0, low - 1, 0)), M["neongreen"], scale=(1, 1, 0.02), segs=32, rings=8, parent=r)
for i in range(16):
    a = 2 * math.pi * i / 16
    pts = [(13 * math.cos(q) * math.cos(a), low - 1 + 11 * math.sin(q), 13 * math.cos(q) * math.sin(a)) for q in [math.pi / 2 * j / 6 for j in range(7)]]
    for j in range(6):
        rod(f"rb{i}{j}", pts[j], pts[j + 1], 0.16, "neongreen", r, 4)
box("pylon", (22, 13, 17), (4, 26, 2), "stripb", r)
for i, c in enumerate(("neongold", "neonwhite", "neongreen", "neongold")):
    box(f"py{i}", (22, 8 + i * 5, 18.1), (3.4, 3.6, 0.2), c, r)
sign("EMERALD", 4, -4, low + 0.6, 15, "neongreen", r, 0.3)

r = root("far_strip_wheel")  # the big wheel
for e in (-1, 1):
    fl.torus(f"rim{e}", 26, 0.4, b((0, 30, e * 1.6)), M["neonwhite"], parent=r, rot=(math.pi / 2, 0, 0), seg=48, mseg=5)
    for f in (-1, 1):
        rod(f"leg{e}{f}", (0, 30, e * 3), (f * 14, 0, e * 6), 0.7, "stripc", r, 8)
for i in range(24):
    a = 2 * math.pi * i / 24
    p = (26 * math.cos(a), 30 + 26 * math.sin(a), 0)
    rod(f"sp{i}", (0, 30, 0), p, 0.1, "neonblue" if i % 2 else "neonpink", r, 4)
    fl.sphere(f"cab{i}", 1.3, b((27.2 * math.cos(a), 30 + 27.2 * math.sin(a), 0)), M["litcool"], segs=8, rings=6, parent=r)
fl.cyl("hub", 1.6, 5, b((0, 30, 0)), M["stripc"], axis="Y", verts=16, parent=r)

r = root("far_palm")
P = [(0.5 * math.sin(t * 0.9), 9.5 * t, 0) for t in [i / 6 for i in range(7)]]
for i in range(6):
    rod(f"tr{i}", P[i], P[i + 1], 0.24 - 0.018 * i, "palmtrunk", r, 7)
rnd = random.Random(4)
for i in range(15):
    a, long, up = 2 * math.pi * i / 15 + rnd.uniform(-0.15, 0.15), rnd.uniform(2.9, 3.6), rnd.uniform(0.1, 1.1)
    vs, N = [], 6
    for j in range(N + 1):
        t = j / N
        d, y, w = 0.1 + long * t, 9.5 + up * math.sin(t * 2.2) - 1.9 * t * t, 0.34 * math.sin(math.pi * min(1, 0.15 + 0.85 * t)) + 0.02
        for q in (-1, 0, 1):
            vs.append((P[-1][0] + d * math.cos(a) - q * w * math.sin(a), y - 0.16 * abs(q), d * math.sin(a) + q * w * math.cos(a)))
    fs = [(j * 3 + q, j * 3 + q + 1, (j + 1) * 3 + q + 1, (j + 1) * 3 + q) for j in range(N) for q in (0, 1)]
    thick(f"le{i}", vs, fs, "palmleaf", r, 0.02)

close()
fl.finalize()
print("total", fl.tri_count(), fl.export_glb(OUT, {"source": "blender/generators/casino.py"}))
