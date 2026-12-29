"""
The portal crane over the level crossing of the rail yard: what stands and what runs on it. An own design.

  p_yard_crane     four legs, two box girders and their end beams, walkway and ladder, two desks at the feet (game: the legs at -x +z and +x -z);
                   origin on the ground under the middle, legs at x +-3.65, y +-8.55, top of the girders at 10.9 m
  p_crane_trolley  the frame that runs along the girders with winch, motor and lamps; origin on the ground
  p_crane_lever, p_crane_start   what moves at a desk: a T-handle in its slot and the green button over it, each with its origin where it turns or stands
  p_crane_spreader the frame that holds a 20 ft container, origin at the foot of the container (2.6 m high)

Run: python -I blender/generators/yard_crane.py && node tools/pack-glb.mjs apps/game-client/public/assets/props/crane.glb
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
import fl  # noqa: E402
from mathutils import Vector  # noqa: E402

OUT = os.path.join(HERE, "..", "..", "apps", "game-client", "public", "assets", "props", "crane.glb")
fl.reset()
# (names of the game's own painted steels, see materialTable.ts prop_*)
Y = fl.mat("yellow", "#d6a419", 0.55, 0.3)
D = fl.mat("dark", "#2b2e31", 0.6, 0.4)
S = fl.mat("steel", "#6d7478", 0.5, 0.6)
R = fl.mat("red", "#a3231c", 0.5, 0.2)
W = fl.mat("white", "#d8d8d2", 0.6, 0.0)

LX, LY, TOP, GH = 3.65, 8.55, 10.2, 0.72


def rod(name, a, b, r, m, p, verts=6):
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat("Z", "Y").to_euler()
    return fl.cyl(name, r, (b - a).length, tuple((a + b) / 2), m, axis="Z", verts=verts, parent=p, rot=tuple(q))


def lattice(name, a, b, w, m, p, n):
    """Two flanges and zigzag bars between a and b, w wide along x."""
    a, b = Vector(a), Vector(b)
    side = Vector((w / 2, 0, 0))
    for s in (-1, 1):
        rod(f"{name}f{s}", a + side * s, b + side * s, 0.045, m, p, 8)
    for i in range(n):
        s = -1 if i % 2 else 1
        rod(f"{name}z{i}", a.lerp(b, i / n) + side * s, a.lerp(b, (i + 1) / n) - side * s, 0.028, m, p)


crane = fl.empty("p_yard_crane")
for sx in (-1, 1):
    x = sx * LX
    for sy in (-1, 1):
        y = sy * LY
        t = f"{sx}{sy}"
        fl.box("foot" + t, (0.62, 0.62, 0.16), (x, y, 0.08), D, 0.012, crane)
        fl.box("shoe" + t, (0.5, 0.5, 0.05), (x, y, 0.185), S, 0.006, crane)
        for bx in (-0.23, 0.23):
            for by in (-0.23, 0.23):
                fl.cyl(f"nut{t}{bx}{by}", 0.026, 0.05, (x + bx, y + by, 0.18), D, "Z", 6, crane, smooth=False)
        fl.box("leg" + t, (0.34, 0.34, TOP - 0.2), (x, y, 0.2 + (TOP - 0.2) / 2), Y, 0.014, crane)
        # stiffeners at the joints and a hazard band at eye level
        for z in (2.6, 5.1, 7.6):
            fl.box(f"ring{t}{z}", (0.4, 0.4, 0.07), (x, y, z), Y, 0.008, crane)
        for i in range(4):
            fl.box(f"band{t}{i}", (0.352, 0.352, 0.14), (x, y, 1.62 + i * 0.28), D, 0.0, crane)
        fl.box("knee" + t, (0.26, 0.9, 0.22), (x, y - sy * 0.55, TOP - 0.42), Y, 0.012, crane, (sy * 0.78, 0, 0))
        fl.box("cap" + t, (0.54, 0.6, 0.06), (x, y, TOP - 0.02), S, 0.006, crane)
    # girder: a box with flanges, stiffened every metre and a half, a rail on it
    L = 2 * LY + 1.9
    fl.box(f"web{sx}", (0.34, L, GH - 0.1), (x, 0, TOP + GH / 2), Y, 0.0, crane)
    for z in (TOP + 0.025, TOP + GH - 0.025):
        fl.box(f"fl{sx}{z}", (0.5, L, 0.05), (x, 0, z), Y, 0.006, crane)
    n = 13
    for i in range(n):
        y = -L / 2 + 0.25 + i * (L - 0.5) / (n - 1)
        for s in (-1, 1):
            fl.box(f"st{sx}{i}{s}", (0.07, 0.03, GH - 0.1), (x + s * 0.205, y, TOP + GH / 2), Y, 0.0, crane)
    fl.box(f"rail{sx}", (0.07, L - 0.2, 0.09), (x, 0, TOP + GH + 0.045), S, 0.008, crane)
    for sy in (-1, 1):
        fl.box(f"stop{sx}{sy}", (0.24, 0.12, 0.34), (x, sy * (L / 2 - 0.12), TOP + GH + 0.17), R, 0.012, crane)
# end beams: lattice, so that the sky shows through
for sy in (-1, 1):
    y = sy * (LY + 0.68)
    for z in (TOP + 0.12, TOP + GH - 0.1):
        fl.box(f"eb{sy}{z}", (2 * LX, 0.12, 0.12), (0, y, z), Y, 0.008, crane)
    for i in range(10):
        a = -LX + 0.25 + i * (2 * LX - 0.5) / 10
        b = a + (2 * LX - 0.5) / 10
        rod(f"ez{sy}{i}", (a, y, TOP + (0.16 if i % 2 else GH - 0.14)), (b, y, TOP + (GH - 0.14 if i % 2 else 0.16)), 0.03, Y, crane)
    # portal brace between the legs, high above whoever rides on the wagons
    for z in (8.05, 8.75):
        fl.box(f"pb{sy}{z}", (2 * LX - 0.3, 0.1, 0.1), (0, sy * LY, z), Y, 0.008, crane)
    for i in range(10):
        a = -LX + 0.2 + i * (2 * LX - 0.4) / 10
        b = a + (2 * LX - 0.4) / 10
        rod(f"pz{sy}{i}", (a, sy * LY, 8.1 if i % 2 else 8.7), (b, sy * LY, 8.7 if i % 2 else 8.1), 0.026, Y, crane)
# walkway outside the west girder, its rail, and the ladder up the north-west leg
wx = -LX - 0.72
fl.box("walk", (0.72, 2 * LY + 1.2, 0.05), (wx, 0, TOP + 0.36), D, 0.004, crane)
for i in range(9):
    y = -LY + i * 2 * LY / 8
    fl.box(f"brk{i}", (0.8, 0.06, 0.07), (wx + 0.05, y, TOP + 0.3), Y, 0.0, crane)
    rod(f"post{i}", (wx - 0.34, y, TOP + 0.38), (wx - 0.34, y, TOP + 1.42), 0.02, Y, crane)
for z in (0.9, 1.42):
    rod(f"hr{z}", (wx - 0.34, -LY, TOP + z), (wx - 0.34, LY, TOP + z), 0.02, Y, crane, 8)
ly = -LY - 0.02
for s in (-0.2, 0.2):
    rod(f"lad{s}", (-LX - 0.34, ly + s, 2.6), (-LX - 0.34, ly + s, TOP + 1.3), 0.02, S, crane, 8)
for i in range(29):
    z = 2.75 + i * 0.3
    rod(f"rung{i}", (-LX - 0.34, ly - 0.2, z), (-LX - 0.34, ly + 0.2, z), 0.012, S, crane)
for i in range(6):
    z = 4.6 + i * 1.05
    fl.torus(f"cage{i}", 0.36, 0.014, (-LX - 0.62, ly, z), S, crane, seg=16, mseg=5)
# desks at two feet: a box at the leg with a slot for the lever, lamps and a hood (game x = -x, z = -y)
for dx, dy in ((LX, -LY), (-LX, LY)):
    s = 1 if dx < 0 else -1
    x = dx + s * 0.26
    t = f"{dx}"
    fl.box("dbox" + t, (0.2, 0.42, 0.62), (x, dy, 1.18), D, 0.014, crane)
    fl.box("dface" + t, (0.03, 0.36, 0.5), (x + s * 0.105, dy, 1.2), S, 0.006, crane)
    fl.box("dhood" + t, (0.34, 0.48, 0.03), (x + s * 0.05, dy, 1.52), Y, 0.006, crane, (0, s * 0.2, 0))
    for i, m in enumerate((R, None, W)):
        y = dy - 0.11 + i * 0.11
        fl.cyl(f"ring{t}{i}", 0.034, 0.02, (x + s * 0.124, y, 1.36), D, "X", 18, crane, bevel=0.003)
        if m:
            fl.cyl(f"btn{t}{i}", 0.024, 0.03, (x + s * 0.136, y, 1.36), m, "X", 16, crane, bevel=0.005)
    fl.box("gate" + t, (0.014, 0.1, 0.17), (x + s * 0.124, dy, 1.13), D, 0.004, crane)
    for z in (1.062, 1.198):
        fl.box(f"stop{t}{z}", (0.03, 0.07, 0.016), (x + s * 0.132, dy, z), Y, 0.004, crane)
    rod("cond" + t, (x, dy + 0.12, 0.87), (x, dy + 0.12, 0.2), 0.02, D, crane, 8)

trolley = fl.empty("p_crane_trolley")
Z = TOP + GH + 0.09
for sy in (-1, 1):
    fl.box(f"beam{sy}", (2 * LX + 0.3, 0.2, 0.3), (0, sy * 0.95, Z + 0.33), D, 0.012, trolley)
    for sx in (-1, 1):
        fl.cyl(f"whl{sx}{sy}", 0.17, 0.1, (sx * LX, sy * 0.95, Z + 0.17), S, "X", 24, trolley, bevel=0.012)
        fl.box(f"box{sx}{sy}", (0.26, 0.44, 0.2), (sx * LX, sy * 0.95, Z + 0.34), Y, 0.012, trolley)
for sx in (-1, 1):
    fl.box(f"end{sx}", (0.22, 1.9, 0.24), (sx * (LX - 0.05), 0, Z + 0.33), D, 0.012, trolley)
    fl.box(f"mid{sx}", (0.16, 1.9, 0.2), (sx * 1.35, 0, Z + 0.33), D, 0.01, trolley)
fl.box("deck", (4.4, 1.7, 0.04), (0, 0, Z + 0.45), D, 0.004, trolley)
# winch: two drums on one shaft, brake, gear and motor under a hood
rod("shaft", (-2.5, 0, Z + 0.86), (2.0, 0, Z + 0.86), 0.05, S, trolley, 12)
for sx in (-1, 1):
    fl.cyl(f"drum{sx}", 0.27, 0.9, (sx * 1.2 - 0.25, 0, Z + 0.86), D, "X", 26, trolley)
    for e in (-0.47, 0.47):
        fl.cyl(f"flg{sx}{e}", 0.36, 0.04, (sx * 1.2 - 0.25 + e, 0, Z + 0.86), Y, "X", 26, trolley, bevel=0.006)
    for i in range(9):
        fl.torus(f"rp{sx}{i}", 0.275, 0.019, (sx * 1.2 - 0.25 - 0.36 + i * 0.09, 0, Z + 0.86), S, trolley, (0, math.pi / 2, 0), 22, 5)
    fl.box(f"bear{sx}", (0.12, 0.4, 0.56), (sx * 1.95 - 0.25, 0, Z + 0.72), Y, 0.014, trolley)
fl.box("gear", (0.5, 0.66, 0.6), (2.15, 0.05, Z + 0.78), Y, 0.03, trolley)
fl.cyl("motor", 0.23, 0.8, (2.3, -0.62, Z + 0.72), S, "X", 22, trolley, bevel=0.02)
for i in range(7):
    fl.torus(f"fin{i}", 0.235, 0.012, (2.02 + i * 0.09, -0.62, Z + 0.72), D, trolley, (0, math.pi / 2, 0), 22, 4)
fl.box("cab", (0.7, 1.1, 0.9), (-2.95, 0, Z + 0.93), S, 0.02, trolley)
fl.box("cabd", (0.02, 0.7, 0.72), (-3.31, 0, Z + 0.93), D, 0.004, trolley)
for sx in (-2.4, 2.4):
    for sy in (-0.9, 0.9):
        fl.cyl(f"shv{sx}{sy}", 0.19, 0.06, (sx, sy, Z + 0.1), S, "X", 22, trolley, bevel=0.008)
        fl.box(f"shp{sx}{sy}", (0.13, 0.1, 0.34), (sx, sy, Z + 0.18), D, 0.006, trolley)
for sx in (-3.4, 3.4):  # sockets of the two lamps
    fl.cyl(f"lmp{sx}", 0.1, 0.12, (sx, -1.2, TOP + 1.26), D, "Z", 16, trolley)

spreader = fl.empty("p_crane_spreader")
H = 2.6
for sy in (-1, 1):
    fl.box(f"long{sy}", (5.9, 0.14, 0.18), (0, sy * 0.72, H + 0.2), Y, 0.012, spreader)
for x in (-2.95, -1.5, 0, 1.5, 2.95):
    fl.box(f"cr{x}", (0.18 if abs(x) > 2 else 0.12, 2.3 if abs(x) > 2 else 1.44, 0.18), (x, 0, H + 0.2), Y, 0.01, spreader)
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = sx * 2.95, sy * 1.13
        fl.box(f"cn{sx}{sy}", (0.24, 0.22, 0.26), (x, y, H + 0.14), D, 0.012, spreader)
        fl.box(f"gd{sx}{sy}", (0.2, 0.03, 0.5), (x, y + sy * 0.11, H - 0.06), Y, 0.006, spreader, (sy * 0.09, 0, 0))
        fl.box(f"gx{sx}{sy}", (0.03, 0.2, 0.5), (x + sx * 0.12, y, H - 0.06), Y, 0.006, spreader, (0, -sx * 0.09, 0))
for sx in (-2.4, 2.4):
    for sy in (-0.9, 0.9):
        fl.cyl(f"sh{sx}{sy}", 0.17, 0.06, (sx, sy, H + 0.46), S, "X", 22, spreader, bevel=0.008)
        fl.box(f"sp{sx}{sy}", (0.13, 0.12, 0.34), (sx, sy, H + 0.4), D, 0.006, spreader)
fl.box("hyd", (0.8, 0.5, 0.3), (0.5, 0, H + 0.44), S, 0.02, spreader)
fl.cyl("cable", 0.05, 0.5, (-0.5, 0, H + 0.5), D, "Z", 12, spreader)

# the handle: an arm out of the slot and a bar across it, for the whole fist; front -y
lever = fl.empty("p_crane_lever")
fl.box("arm", (0.022, 0.2, 0.022), (0, -0.09, 0), S, 0.005, lever)
fl.cyl("tee", 0.0165, 0.145, (0, -0.2, 0), D, "X", 16, lever, bevel=0.004)
fl.cyl("hub", 0.02, 0.05, (0, -0.19, 0), S, "X", 14, lever, bevel=0.004)
start = fl.empty("p_crane_start")
fl.cyl("cap", 0.025, 0.034, (0, -0.012, 0), fl.mat("green", "#1d8a3e", 0.45, 0.1), "Y", 18, start, bevel=0.006)

for r in (crane, trolley, spreader, lever, start):
    fl.consolidate(r, ())
print("tris", fl.tri_count())
print(fl.export_glb(OUT, {"source": "blender/generators/yard_crane.py"}))
