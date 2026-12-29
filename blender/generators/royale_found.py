"""
Battle Royale: the plane, the canopies and what lies about, out of models others have given away (CC BY 4.0, listed in
content/ASSET_LICENSES.md and in the credits). Brings them to the game's size, origin and number of triangles.

    node tools/asset-manager/am.mjs fetch sketchfab:<id>      (every id in FROM, once)
    /home/user/.venv-blender/bin/python -I blender/generators/royale_found.py [out.glb]

The names are those royaleView.ts asks for (p_br_plane, p_br_prop, p_br_canopy ...); one mesh per material under each.
Written in Blender's coordinates: x right, -y the game's forward (+z), z up. Everything that lies about stands on the ground in its middle.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apps/game-client/public/assets/props/royale.glb")
sys.path.insert(0, os.path.join(HERE, "..", "lib"))
from found import *  # noqa: E402,F403
from found import FROM, bpy, box, finish, fit, math, move, root, stain, take, thin, turn, Matrix, Vector  # noqa: E402

FROM.update({
    "plane": "1706174dc8d54cccb07fe8176f9d53d3", "canopy": "c6208b577e6b4d83a8bd5d5402ee485e", "round": "af52e08feebc4d94a244692212ac25bb",
    "can": "7769cee68de94d56ab1f15065091e917", "cartons": "0a8390f8452646509cffddc304bc95db", "rounds": "31b78afb6f544b0386d02be2d7aad5d8",
    "case": "d5d50decc3464768ad979bbee29e51af", "soft": "7c41d35e505c4057abe60f89537408bd", "carrier": "7cab57de2b844a60a43af4fd8b61a4a4",
    "pack1": "95a4fc7300584384b56ce3add58dbc9f", "pack2": "9fa2da2c42234b58896e8d23393cac24", "pack3": "fbcbbb7fc57f47e3ac52e286fb324c37",
    "crate": "819ffa35626044608f497dbb6e405afc",
})
# ---------------------------------------------------------------- the plane: 42 m across, wheels up, propellers apart
S = 42 / 3674.4
MID = Vector((0, -84.0, -189.0))  # the middle of its hull in the file
props = ("Cylinder.002_", "Cylinder.005_", "Cylinder.007_", "Cylinder.008_")
hull = take("plane", but=(*props, "Cylinder_"))
hull.data.transform(Matrix.Scale(S, 4) @ Matrix.Translation(-MID))
root("br_plane", thin(hull, 26000))
prop = take("plane", "Cylinder.002_")
lo, hi = box(prop)
for n in props:
    a, b = box(take("plane", n))
    c = (a + b) / 2
    print("propeller", n, "at x %.2f, height %.2f, forward %.2f" % ((c[0] - MID[0]) * S, (c[2] - MID[2]) * S, -(c[1] - MID[1]) * S), "radius %.2f" % ((b[0] - a[0]) / 2 * S))
    bpy.data.objects.remove(bpy.context.view_layer.objects.active)
prop.data.transform(Matrix.Scale(S, 4) @ Matrix.Translation(-Vector((lo + hi) / 2)))
root("br_prop", thin(prop, 900))

# ---------------------------------------------------------------- canopies
c = fit(take("canopy"), 8.6, 0)
root("br_canopy", move(c, 0, 0, -0.35))
root("br_round", thin(fit(take("round"), 7.4, 2), 5200))

# ---------------------------------------------------------------- rounds: a box of its own shape and colour for each kind, some loose ones by it
def loose(kind, *at):
    out = []
    for x, y, a in at:
        o = fit(take("rounds", kind), {"9 x 19 JHP.003": 0.031, "12 gauge 00 buckshot.003": 0.07, "7.62 x 30 FMJ.003": 0.057, "7.62 x 51 NATO.003": 0.071}[kind] * 0.9, 0)
        out.append(move(turn(thin(o, 260), ("Z", a)), x, y, 0))
    return out


green = fit(take("cartons", "7.62x25"), 0.14, 0)
root("br_ammo_light", green, move(turn(fit(take("cartons", "7.62x25"), 0.14, 0), ("Z", 24)), 0.02, 0.01, box(green)[1][2]), *loose("9 x 19 JHP.003", (0.12, -0.03, 20), (0.13, 0.03, 95), (-0.12, -0.05, 150)))
root("br_ammo_medium", thin(fit(take("can"), 0.3, 0), 2600), *loose("7.62 x 30 FMJ.003", (0.19, -0.04, 25), (0.2, 0.03, 100), (-0.18, -0.06, 60)))
root("br_ammo_heavy", thin(turn(fit(take("case"), 0.42, 1), ("Z", 90)), 2600), *loose("7.62 x 51 NATO.003", (0.25, -0.05, 15), (0.26, 0.03, 80), (-0.24, -0.08, 130)))
red = turn(fit(take("cartons", "12x70"), 0.17, 1), ("Z", 80))
root("br_ammo_shell", red, *loose("12 gauge 00 buckshot.003", (0.15, -0.04, 30), (0.15, 0.04, 100), (-0.14, -0.05, 160)))

# ---------------------------------------------------------------- vests on their backs, packs on their feet
for n, key, part, w in (("br_vest1", "soft", ("Vest_1_T1_",), 0.46), ("br_vest2", "soft", ("Vest_1_T2_",), 0.46), ("br_vest3", "carrier", (), 0.56)):
    v = turn(take(key, *part), ("X", -90))
    fit(v, w, 0).data.transform(Matrix.Diagonal((1, 1, 0.66, 1)))  # cloth that lies sags
    root(n, thin(v, 5200))
root("br_pack1", fit(take("pack1"), 0.5, 2))
root("br_pack2", fit(take("pack2"), 0.6, 2))
root("br_pack3", thin(fit(take("pack3"), 0.72, 2), 7000))

# ---------------------------------------------------------------- the crate: 1.6 m along x; open, its lid leans against it
K = 1.6 / 301.2
C = Vector((4.2, 4.7, 3.9))
side = Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Scale(K, 4) @ Matrix.Translation(-C)
shut = take("crate")
shut.data.transform(side)
root("br_crate", shut)
low, lid = take("crate", "caisse"), take("crate", "couvercle")
low.data.transform(side)
lid.data.transform(side)
lo, hi = box(lid)
lid.data.transform(Matrix.Translation((0, hi[1], lo[2])) @ Matrix.Rotation(math.radians(-104), 4, "X") @ Matrix.Translation((0, -hi[1], -lo[2])))
root("br_crate_open", low, lid)

stain("pack2", 0.62, 0.55, 0.4)
finish(OUT, {"plane": 2048, "canopy": 1024, "round": 1024, "crate": 1024, "soft": 512, "carrier": 1024, "pack": 1024, "cartons": 1024, "rounds": 256}, "blender/generators/royale_found.py")
