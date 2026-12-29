"""
Deepwater (packages/game-core/src/maps/deepwater.ts): what makes two decks on legs a drilling platform from half a mile away.

    /home/user/.venv-blender/bin/python blender/generators/offshore.py [out.glb]

  far_derrick   the tower over the wells, 36 m, on the four columns the map builds for it; origin in the middle on its floor
  far_flare     the boom of the flare with its two pipes, burner at the end; origin where it leaves the deck
  far_braces    diagonals between the legs of one platform, origin in its middle at the level of the sea
  far_pedestal  the deck crane with its jib laid down, origin at the foot of the pedestal
  far_platform  another platform a mile off, lit
  far_supply    a supply ship standing by, lit

Nobody can touch any of it (engine/world/skyline.ts makes one mesh of it all). Coordinates below are the game's: x, height, z.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import fl  # noqa: E402
from arena_props import rod as _rod, root  # noqa: E402

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/rig.glb")
fl.reset()
M = {
    "red": fl.mat("rigred", "#8f3a26", rough=0.6, metal=0.2), "white": fl.mat("rigwhite", "#b9bbb6", rough=0.6, metal=0.2),
    "grey": fl.mat("riggrey", "#59615f", rough=0.6, metal=0.3), "dark": fl.mat("rigdark", "#2b2f31", rough=0.7, metal=0.3),
    "yellow": fl.mat("rigyellow", "#a8801f", rough=0.6, metal=0.2), "hull": fl.mat("righull", "#23303f", rough=0.6, metal=0.2), "orange": fl.mat("rigorange", "#a5491d", rough=0.6),
    "lamp": fl.mat("lamp", "#ffe2b0", emission="#ffb56a", emission_strength=5), "cool": fl.mat("lampcool", "#dfeaff", emission="#cfe0ff", emission_strength=5),
    "redlamp": fl.mat("redlamp", "#ff3020", emission="#ff2a18", emission_strength=6),
}


def b(p):
    """Game to Blender: height is z there, and the game's +z is -y."""
    return (p[0], -p[2], p[1])


def rod(n, p, q, r, mat, parent, verts=6):
    return _rod(n, b(p), b(q), r, M[mat], parent, verts)


def box(n, c, s, mat, parent):
    return fl.box(n, (s[0], s[2], s[1]), b(c), M[mat], parent=parent)


def lattice(name, a0, a1, w0, w1, bays, r, mat, parent, up=(0, 1, 0)):
    """Four chords from a0 to a1 with crosses on every side; w0, w1: half widths at both ends."""
    from mathutils import Vector
    A, B, U = Vector(a0), Vector(a1), Vector(up)
    d = (B - A).normalized()
    s = d.cross(U).normalized()
    u = s.cross(d).normalized()
    at = lambda t, i: A + (B - A) * t + (s * (1 if i in (0, 3) else -1) + u * (1 if i < 2 else -1)) * (w0 + (w1 - w0) * t)  # noqa: E731
    for i in range(4):
        rod(f"{name}c{i}", at(0, i), at(1, i), r, mat, parent, 6)
        k = (i + 1) % 4
        for j in range(bays):
            t, t2 = j / bays, (j + 1) / bays
            rod(f"{name}h{i}{j}", at(t2, i), at(t2, k), r * 0.6, mat, parent, 4)
            rod(f"{name}x{i}{j}", at(t, i), at(t2, k), r * 0.5, mat, parent, 4)
            rod(f"{name}y{i}{j}", at(t, k), at(t2, i), r * 0.5, mat, parent, 4)


# ---------------------------------------------------------------- derrick
r = root("far_derrick")
lattice("d", (0, 0.4, 0), (0, 33, 0), 4.6, 1.25, 9, 0.17, "red", r, (0, 0, 1))
for s in (-1, 1):
    box(f"b{s}", (0, 0.2, s * 4.7), (10.2, 0.5, 0.6), "red", r)
    box(f"e{s}", (s * 4.7, 0.2, 0), (0.6, 0.5, 10.2), "red", r)
# the wind wall round the drill floor, crown block, the platform of the derrickman
for s in (-1, 1):
    box(f"w{s}", (0, 2.6, s * 4.45), (8.6, 3.6, 0.1), "white", r)
    box(f"v{s}", (s * 4.45, 2.6, 0), (0.1, 3.6, 8.6), "white", r)
box("crown", (0, 33.4, 0), (3.4, 0.7, 3.4), "yellow", r)
box("crown2", (0, 34.4, 0), (1.6, 1.4, 2.2), "grey", r)
box("monkey", (1.4, 21.5, 0), (3.2, 0.12, 3.6), "grey", r)
box("cabm", (2.6, 22.6, 0), (0.1, 2.1, 3.6), "white", r)
# travelling block, hook, top drive and the string that goes down
for x in (-0.35, -0.12, 0.12, 0.35):
    rod(f"rope{x}", (x, 14.6, 0), (x, 33, 0), 0.03, "dark", r, 4)
box("block", (0, 14, 0), (1.1, 1.7, 0.7), "yellow", r)
box("drive", (0, 11.9, 0), (0.9, 2, 0.9), "grey", r)
rod("string", (0, 0, 0), (0, 11, 0), 0.09, "dark", r, 8)
for i in range(9):
    rod(f"stand{i}", (2.4 + (i % 3) * 0.28, 0.4, -1 + (i // 3) * 0.3), (1.9 + (i % 3) * 0.12, 21.4, -0.6 + (i // 3) * 0.2), 0.075, "dark", r, 5)
for i, y in enumerate((7.5, 15, 22.5, 30)):
    w = 4.6 - 3.35 * (y - 0.4) / 32.6 + 0.2
    for sx, sz in ((-1, -1), (1, 1)) if i % 2 else ((1, -1), (-1, 1)):
        fl.sphere(f"l{i}{sx}", 0.16, b((sx * w, y, sz * w)), M["lamp"], segs=8, rings=5, parent=r)
fl.sphere("bcn", 0.24, b((0, 35.4, 0)), M["redlamp"], segs=8, rings=6, parent=r)

# ---------------------------------------------------------------- flare boom, out over the sea and up
r = root("far_flare")
END = (0, 30, 24)
lattice("f", (0, 0.4, 0), END, 1.25, 0.6, 11, 0.12, "yellow", r)
for x in (-0.35, 0.35):
    rod(f"gas{x}", (x, 0.6, 0.4), (x * 0.6, END[1] + 0.6, END[2] - 0.4), 0.17, "grey", r, 8)
rod("tipa", (0, END[1], END[2]), (0, END[1] + 2.6, END[2] + 0.3), 0.32, "dark", r, 10)
box("deck", (0, END[1] + 0.1, END[2] - 0.8), (2.4, 0.1, 2.6), "grey", r)
box("shield", (0, END[1] + 1.4, END[2] - 1.9), (2.4, 2.4, 0.08), "dark", r)
for x in (-1.1, 1.1):
    rod(f"stay{x}", (x, 4.6, -1.6), (x * 0.5, END[1] * 0.6, END[2] * 0.6), 0.06, "dark", r, 5)

# ---------------------------------------------------------------- braces of one platform, on the outside of its legs
r = root("far_braces")
LX, LZ, LO, HI = 17.6, 15.7, 0.4, 5.4
for z in (-LZ, LZ):
    rod(f"k1{z}", (-LX + 1.4, LO, z), (0, HI, z), 0.34, "yellow", r, 10)
    rod(f"k2{z}", (LX - 1.4, LO, z), (0, HI, z), 0.34, "yellow", r, 10)
for x in (-LX, LX):
    rod(f"j1{x}", (x, LO, -LZ + 1.4), (x, HI, 0), 0.34, "yellow", r, 10)
    rod(f"j2{x}", (x, LO, LZ - 1.4), (x, HI, 0), 0.34, "yellow", r, 10)
# risers and conductors, down into the water
for i, (x, z) in enumerate(((-2, -3), (0, -3), (2, -3), (-2, 3), (0, 3), (2, 3))):
    rod(f"ris{i}", (x, -3, z), (x, 5.6, z), 0.3, "grey", r, 12)

# ---------------------------------------------------------------- pedestal crane
r = root("far_pedestal")
rod("ped", (0, 0, 0), (0, 6.4, 0), 0.75, "yellow", r, 16)
box("ring", (0, 6.6, 0), (2.4, 0.5, 2.4), "dark", r)
box("house", (0, 8.2, 1.4), (2.6, 2.8, 4.2), "yellow", r)
box("cab", (1.9, 8, -0.6), (1.4, 2, 1.9), "white", r)
fl.box("cabg", (1.44, 0.06, 1.1), b((1.9, 8.3, -1.55)), fl.mat("pane", "#141b20", rough=0.12), parent=r)
JIB = (0, 17, -25)
lattice("j", (0, 7.6, -0.8), JIB, 0.75, 0.35, 11, 0.09, "yellow", r)
rod("mast", (0, 9.6, 2.2), (0, 14.4, 1.2), 0.16, "yellow", r, 6)
for x in (-0.5, 0.5):
    rod(f"st{x}", (x * 0.4, 14.4, 1.2), (x * 0.5, JIB[1] + 0.3, JIB[2]), 0.035, "dark", r, 4)
rod("rope", (0, JIB[1], JIB[2]), (0, 11.5, JIB[2]), 0.035, "dark", r, 4)
box("hook", (0, 11.2, JIB[2]), (0.4, 0.8, 0.3), "yellow", r)
fl.sphere("jl", 0.16, b((0, JIB[1] + 0.5, JIB[2])), M["redlamp"], segs=8, rings=5, parent=r)

# ---------------------------------------------------------------- another platform, far off
r = root("far_platform")
for sx in (-1, 1):
    for sz in (-1, 1):
        rod(f"l{sx}{sz}", (sx * 16, -4, sz * 13), (sx * 16, 14, sz * 13), 1.7, "red", r, 10)
box("d0", (0, 14.6, 0), (44, 1.4, 34), "grey", r)
box("d1", (-6, 19, 0), (28, 6, 26), "white", r)
box("d2", (15, 20.5, 2), (11, 10, 20), "grey", r)
box("d3", (-6, 22.6, 0), (32, 1, 30), "grey", r)
box("d4", (-13, 26, 0), (12, 6, 20), "white", r)
lattice("t", (6, 23, 0), (6, 60, 0), 5, 1.4, 6, 0.3, "red", r, (0, 0, 1))
lattice("fb", (-22, 22, 0), (-48, 40, 0), 1.4, 0.8, 5, 0.25, "yellow", r)
import random  # noqa: E402
R = random.Random(4)
for i in range(46):
    y = R.choice((13.7, 16.5, 18.4, 21.7, 24.5, 26.8))
    side = R.choice((-1, 1))
    fl.box(f"pl{i}", (0.7, 0.3, 0.45), b((R.uniform(-20, 20), y, side * (17.2 if y < 15 else 13.3 if y < 22 else 10.4))), M["lamp" if R.random() < 0.75 else "cool"], parent=r)
for i in range(6):
    fl.sphere(f"tl{i}", 0.35, b((6 + (5 - i * 0.6), 28 + i * 6, 0)), M["lamp"], segs=6, rings=4, parent=r)
fl.sphere("tb", 0.5, b((6, 61, 0)), M["redlamp"], segs=6, rings=4, parent=r)

# ---------------------------------------------------------------- supply ship: wheelhouse forward, long open deck aft
r = root("far_supply")
box("h0", (0, 1, 0), (62, 6, 14), "hull", r)
box("h1", (24, 5, 0), (18, 3, 13.4), "hull", r)
box("bow", (33, 2.4, 0), (6, 6.4, 8), "hull", r)
box("s1", (22, 9, 0), (13, 5, 12), "orange", r)
box("s2", (23, 13, 0), (9, 3.4, 10), "white", r)
box("s2w", (23, 13.4, 0), (9.2, 1.2, 10.2), "dark", r)
rod("mast", (21, 14, 0), (21, 23, 0), 0.25, "white", r, 6)
rod("fun", (16, 11, 4), (15.6, 16, 4), 0.9, "orange", r, 10)
rod("fun2", (16, 11, -4), (15.6, 16, -4), 0.9, "orange", r, 10)
for i in range(5):
    box(f"cg{i}", (-22 + i * 6.4, 5.2, (-3 if i % 2 else 2.6)), (5.8, 2.4, 2.4), ("yellow", "grey", "red")[i % 3], r)
for i, (x, y, z) in enumerate(((16, 12, 6.2), (16, 12, -6.2), (29, 11.7, 5), (29, 11.7, -5), (22, 8, 6.1), (25, 8, 6.1), (22, 8, -6.1), (25, 8, -6.1), (-30, 7, 0))):
    fl.box(f"sl{i}", (0.6, 0.4, 0.35), b((x, y, z)), M["lamp"], parent=r)
fl.sphere("top", 0.35, b((21, 23.3, 0)), M["cool"], segs=6, rings=4, parent=r)

names = ("far_derrick", "far_flare", "far_braces", "far_pedestal", "far_platform", "far_supply")
for o in [o for o in fl.bpy.context.scene.objects if o.type == "EMPTY" and o.name.replace("p_", "") in names]:
    n = fl.tri_count([q for q in fl.descendants(o) if q.type == "MESH"])
    fl.consolidate(o, ())
    print(o.name, n)
fl.finalize()
print("total", fl.tri_count(), fl.export_glb(OUT, {"source": "blender/generators/offshore.py"}))
