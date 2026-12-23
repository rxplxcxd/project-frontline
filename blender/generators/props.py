"""
Props, containers and light fixtures for Port Meridian maps.

Everything goes into ONE file (props.glb) with a root node per asset named p_<type>,
so the client loads a single request and instantiates by name. Origins sit at the
asset's base unless noted (fixtures: at the light source).
Containers: long axis along X, origin = bottom centre. Doors at Blender +X end.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import fl  # noqa: E402
sys.path.insert(0, os.path.dirname(__file__))
import arena_props  # noqa: E402
import backdrop  # noqa: E402

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "apps", "game-client", "public", "assets", "props")
CH, CW = 2.59, 2.44


def M():
    return {
        "cont": fl.mat("container", "#ffffff", rough=0.62, metal=0.25),
        "cframe": fl.mat("container_frame", "#d0d0d0", rough=0.55, metal=0.35),
        "steel": fl.mat("steel", "#3a3f44", rough=0.45, metal=0.7),
        "dark": fl.mat("dark", "#1b1d20", rough=0.5, metal=0.5),
        "yellow": fl.mat("yellow", "#d6a419", rough=0.55, metal=0.3),
        "orange": fl.mat("orange", "#e2581b", rough=0.5),
        "red": fl.mat("red", "#a3241c", rough=0.5, metal=0.2),
        "white": fl.mat("white", "#e7e7e2", rough=0.5),
        "blue": fl.mat("blue", "#1f4f8a", rough=0.5, metal=0.2),
        "wood": fl.mat("wood", "#8a6a45", rough=0.85),
        "rubber": fl.mat("rubber", "#151515", rough=0.9),
        "glass": fl.mat("glass", "#b9d6e8", rough=0.05, metal=0.0, alpha=0.35),
        "bottle": fl.mat("bottle", "#2f6b3c", rough=0.1, alpha=0.7),
        "lamp": fl.mat("lamp", "#fff2d0", rough=0.3, emission="#ffe2a8", emission_strength=6.0),
        "lampcool": fl.mat("lampcool", "#e8f4ff", rough=0.3, emission="#d8ecff", emission_strength=8.0),
        "screen": fl.mat("screen", "#0f2a2c", rough=0.2, emission="#2fd5c4", emission_strength=1.6),
        "rope": fl.mat("rope", "#b59a62", rough=0.95),
        "plastic": fl.mat("plastic", "#d9d4c4", rough=0.5),
        "green": fl.mat("green", "#2f5b3a", rough=0.6, metal=0.2),
        "tag": fl.mat("tag", "#c9cdd2", rough=0.3, metal=0.9),
        "beacon": fl.mat("beacon", "#ffffff", rough=0.3, emission="#ffffff", emission_strength=3.0),
        # rail yard (Dead Freight) – fictional liveries only, no real operators
        "loco": fl.mat("loco", "#24425f", rough=0.5, metal=0.3),
        "tank": fl.mat("tank", "#2b2e31", rough=0.55, metal=0.35),
        "rust": fl.mat("rust", "#7a3b22", rough=0.85, metal=0.2),
        "redlamp": fl.mat("redlamp", "#ff3b2f", rough=0.3, emission="#ff3b2f", emission_strength=5.0),
    }


def root(name):
    return fl.empty("p_" + name)


# --------------------------------------------------------------------------- containers

def corrugated_side(name, length, y, m, parent, period=0.28, depth=0.035):
    """Long side wall made of trapezoid ribs (outer face toward sign(y))."""
    s = 1 if y > 0 else -1
    n = int(length / period)
    step = length / n
    parts = []
    for i in range(n):
        x = -length / 2 + step * (i + 0.5)
        # inner panel + raised rib alternately
        if i % 2 == 0:
            parts.append(fl.box(f"{name}_{i}", (step * 1.02, 0.02, CH - 0.24), (x, y, CH / 2), m, parent=parent))
        else:
            parts.append(fl.box(f"{name}_{i}", (step * 1.02, 0.02 + depth, CH - 0.24), (x, y + s * depth / 2, CH / 2), m, parent=parent, taper=(0.7, 1.0) if s > 0 else None))
    return fl.join(parts, name)


def container(name, length, m, open_=False, room=False):
    """open_: tunnel (both ends open). room: doors at +X swung open, blind end at -X."""
    r = root(name)
    hl = length / 2
    corr = []
    corr.append(corrugated_side("side_a", length - 0.3, CW / 2 - 0.02, m["cont"], r))
    corr.append(corrugated_side("side_b", length - 0.3, -CW / 2 + 0.02, m["cont"], r))
    # roof with shallow dents
    corr.append(fl.box("roof", (length - 0.3, CW - 0.2, 0.04), (0, 0, CH - 0.06), m["cont"], parent=r))
    for i in range(int(length / 1.2)):
        x = -hl + 0.6 + i * 1.2
        corr.append(fl.box(f"roofrib_{i}", (0.18, CW - 0.24, 0.02), (x, 0, CH - 0.03), m["cont"], parent=r))
    # front (blind) end – corrugated vertically
    for i in range(0 if open_ else 8):
        z = -CW / 2 + 0.15 + i * (CW - 0.3) / 7
        corr.append(fl.box(f"front_{i}", (0.04 if i % 2 else 0.02, (CW - 0.3) / 7 * 1.02, CH - 0.24), (-hl + 0.04, z, CH / 2), m["cont"], parent=r))
    fl.join(corr, "shell")
    # frame: corner posts, rails, castings
    fr = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            fr.append(fl.box(f"post_{sx}{sy}", (0.16, 0.16, CH), (sx * (hl - 0.08), sy * (CW / 2 - 0.08), CH / 2), m["cframe"], parent=r))
            for z in (0.06, CH - 0.06):
                fr.append(fl.box(f"cast_{sx}{sy}{z}", (0.18, 0.17, 0.12), (sx * (hl - 0.09), sy * (CW / 2 - 0.085), z), m["dark"], bevel=0.01, parent=r))
        for z in (0.08, CH - 0.08):
            fr.append(fl.box(f"rail_end_{sx}{z}", (0.12, CW - 0.2, 0.14), (sx * (hl - 0.06), 0, z), m["cframe"], parent=r))
    for sy in (-1, 1):
        for z in (0.08, CH - 0.06):
            fr.append(fl.box(f"rail_{sy}{z}", (length - 0.3, 0.12, 0.13), (0, sy * (CW / 2 - 0.06), z), m["cframe"], parent=r))
    # forklift pockets (20ft)
    if length < 7:
        for sy in (-1, 1):
            for x in (-1.0, 1.0):
                fr.append(fl.box(f"fork_{sy}{x}", (0.36, 0.02, 0.1), (x, sy * (CW / 2 + 0.005), 0.08), m["dark"], parent=r))
    fl.join(fr, "frame")
    # doors at +X
    dx = hl - 0.03
    dr = []
    if open_ or room:
        # doors swung open against the sides: both ends (tunnel) or the door end only (room)
        for ex in ((-1, 1) if open_ else (1,)):
            for sy in (-1, 1):
                d = fl.box(f"door_{ex}{sy}", (CW / 2 - 0.1, 0.04, CH - 0.3), (ex * (hl + 0.02), sy * (CW / 2 + 0.06), CH / 2), m["cont"], parent=r)
                d.location.x += ex * (CW / 4 - 0.05)
    else:
        for sy in (-1, 1):
            dr.append(fl.box(f"door_{sy}", (0.04, CW / 2 - 0.09, CH - 0.3), (dx, sy * (CW / 4 - 0.01), CH / 2), m["cont"], parent=r))
            for k in (0.35, 0.8):
                z0 = sy * (CW / 4 - 0.01) + (k - 0.575) * (CW / 2 - 0.1)
                dr.append(fl.cyl(f"rod_{sy}{k}", 0.018, CH - 0.25, (dx + 0.04, z0, CH / 2), m["dark"], axis="Z", verts=6, parent=r))
                dr.append(fl.box(f"handle_{sy}{k}", (0.05, 0.03, 0.22), (dx + 0.06, z0 + 0.06, 1.1), m["dark"], parent=r))
            for z in (0.4, 1.3, 2.2):
                dr.append(fl.box(f"hinge_{sy}{z}", (0.05, 0.08, 0.1), (dx + 0.03, sy * (CW / 2 - 0.1), z), m["dark"], parent=r))
    # floor (visible from open end)
    fl.box("floor", (length - 0.2, CW - 0.2, 0.05), (0, 0, 0.14), m["wood"], parent=r)
    return r


# --------------------------------------------------------------------------- props

def barrel(m):
    r = root("barrel")
    rings = [(0.0, 0.29, 0.29), (0.02, 0.3, 0.3), (0.3, 0.3, 0.3), (0.31, 0.31, 0.31), (0.33, 0.3, 0.3), (0.58, 0.3, 0.3), (0.59, 0.31, 0.31), (0.61, 0.3, 0.3), (0.86, 0.3, 0.3), (0.88, 0.29, 0.29)]
    fl.loft("drum", rings, m["blue"], verts=20, parent=r)
    fl.cyl("bung", 0.03, 0.02, (0.15, 0, 0.885), m["dark"], axis="Z", verts=8, parent=r)
    return r


def bottle(m):
    r = root("bottle")
    fl.loft("glass", [(0, 0.035, 0.035), (0.18, 0.036, 0.036), (0.22, 0.016, 0.016), (0.28, 0.013, 0.013)], m["bottle"], verts=12, parent=r)
    return r


def cup(m):
    r = root("cup")
    fl.loft("mug", [(0, 0.035, 0.035), (0.09, 0.04, 0.04)], m["white"], verts=12, parent=r)
    fl.torus("handle", 0.025, 0.006, (0.045, 0, 0.045), m["white"], parent=r, rot=(math.pi / 2, 0, 0), seg=10, mseg=5)
    return r


def chair(m):
    r = root("chair")
    fl.box("seat", (0.44, 0.42, 0.05), (0, 0, 0.45), m["dark"], bevel=0.01, parent=r)
    fl.box("back", (0.42, 0.04, 0.38), (0, 0.2, 0.72), m["dark"], bevel=0.01, parent=r)
    for sx in (-1, 1):
        for sy in (-1, 1):
            fl.cyl(f"leg{sx}{sy}", 0.012, 0.45, (sx * 0.19, sy * 0.18, 0.225), m["steel"], axis="Z", verts=6, parent=r)
    return r


def monitor(m):
    r = root("monitor")
    fl.box("base", (0.22, 0.16, 0.02), (0, 0, 0.01), m["dark"], parent=r)
    fl.box("neck", (0.04, 0.03, 0.18), (0, 0.03, 0.1), m["dark"], parent=r)
    fl.box("frame", (0.52, 0.04, 0.32), (0, 0.0, 0.32), m["dark"], bevel=0.005, parent=r)
    fl.box("screen", (0.48, 0.005, 0.28), (0, -0.021, 0.32), m["screen"], parent=r)
    return r


def lifebuoy(m):
    r = root("lifebuoy")
    fl.torus("ring", 0.3, 0.07, (0, 0, 0), m["orange"], parent=r, rot=(math.pi / 2, 0, 0), seg=20, mseg=8)
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        fl.box(f"band{i}", (0.09, 0.16, 0.16), (math.cos(a) * 0.3, 0, math.sin(a) * 0.3), m["white"], parent=r, rot=(0, -a, 0))
    return r


def smallcrate(m):
    r = root("smallcrate")
    fl.box("box", (0.6, 0.6, 0.6), (0, 0, 0.3), m["wood"], bevel=0.01, parent=r)
    for z in (0.06, 0.54):
        fl.box(f"slat{z}", (0.64, 0.64, 0.08), (0, 0, z), m["wood"], parent=r)
    for sx in (-1, 1):
        for sy in (-1, 1):
            fl.box(f"edge{sx}{sy}", (0.08, 0.08, 0.6), (sx * 0.29, sy * 0.29, 0.3), m["wood"], parent=r)
    return r


def extinguisher(m):
    r = root("extinguisher")
    fl.loft("tank", [(0, 0.075, 0.075), (0.5, 0.075, 0.075), (0.56, 0.05, 0.05), (0.6, 0.02, 0.02)], m["red"], verts=14, parent=r)
    fl.box("valve", (0.08, 0.03, 0.05), (0, 0, 0.62), m["dark"], parent=r)
    fl.cyl("hose", 0.012, 0.32, (0.08, 0, 0.45), m["rubber"], axis="Z", verts=6, parent=r)
    return r


def toolbox(m):
    r = root("toolbox")
    fl.box("body", (0.5, 0.22, 0.2), (0, 0, 0.1), m["red"], bevel=0.01, parent=r)
    fl.box("lid", (0.5, 0.22, 0.05), (0, 0, 0.225), m["red"], bevel=0.01, parent=r)
    fl.box("handle", (0.3, 0.03, 0.05), (0, 0, 0.27), m["dark"], parent=r)
    return r


def rope(m):
    r = root("rope")
    parts = []
    for i in range(5):
        parts.append(fl.torus(f"coil{i}", 0.42 - i * 0.025, 0.035, (0, 0, 0.035 + i * 0.06), m["rope"], parent=r, seg=22, mseg=6))
    fl.join(parts, "coil")
    return r


def gascyl(m):
    r = root("gascyl")
    fl.loft("cyl", [(0, 0.11, 0.11), (1.25, 0.11, 0.11), (1.35, 0.06, 0.06), (1.4, 0.03, 0.03)], m["green"], verts=14, parent=r)
    fl.cyl("cap", 0.035, 0.08, (0, 0, 1.44), m["steel"], axis="Z", verts=8, parent=r)
    fl.loft("band", [(1.0, 0.113, 0.113), (1.08, 0.113, 0.113)], m["white"], verts=14, parent=r)
    return r


def lifeboat(m):
    r = root("lifeboat")
    L = 7.2

    def hull_shape(t):
        return t

    rings = []
    for i in range(9):
        t = i / 8
        x = -L / 2 + L * t
        w = math.sin(math.pi * (0.08 + 0.84 * t)) * 1.25
        rings.append((x, w))
    # build hull as loft along X: use loft along Z then rotate
    hull = fl.loft("hull", [(x, w, w * 0.9) for x, w in rings], m["orange"], verts=16, parent=r)
    hull.rotation_euler = (0, math.pi / 2, 0)
    hull.scale = (1.0, 1.0, 1.0)
    hull.location = (0, 0, 1.2)
    # flatten bottom by scaling: loft cross-section circle; scale z (Blender) after rotation → use object scale
    hull.scale = (1.05, 1.0, 1.0)
    fl.box("canopy", (L * 0.7, 2.0, 0.9), (0, 0, 2.15), m["orange"], bevel=0.35, segments=3, parent=r)
    fl.box("rub", (L * 0.86, 2.55, 0.08), (0, 0, 1.25), m["white"], bevel=0.03, parent=r)
    for i in range(5):
        fl.box(f"win{i}", (0.35, 2.02, 0.22), (-1.6 + i * 0.8, 0, 2.3), m["glass"], parent=r)
    fl.box("hatch", (0.9, 0.9, 0.12), (1.4, 0, 2.65), m["white"], bevel=0.04, parent=r)
    return r


def beam(name, a, b, r, material, parent, verts=6):
    """Round bar between two points."""
    from mathutils import Vector
    a, b = Vector(a), Vector(b)
    d = b - a
    o = fl.cyl(name, r, d.length, (a + b) / 2, material, axis="Z", verts=verts, parent=parent)
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d)
    return o


def crane_base(m):
    """Fixed part of the ship's deck crane, standing on a 3 x 3 x 2.7 m machine room (a map box):
    its door, louvres and hazard band, the round pedestal with its caged ladder and the slewing ring."""
    r = root("crane_base")
    H = 1.5
    for k, (x, y) in enumerate(((-H, -H), (H, -H), (H, H), (-H, H))):
        fl.box(f"corner{k}", (0.16, 0.16, 2.7), (x * 0.965, y * 0.965, 1.35), m["yellow"], bevel=0.015, parent=r)
    for side in range(4):
        c, n = math.cos(side * math.pi / 2), math.sin(side * math.pi / 2)
        at = lambda x, y, z: (x * c - y * n, x * n + y * c, z)  # noqa: E731
        rz = (0, 0, side * math.pi / 2)
        fl.box(f"kick{side}", (2.8, 0.03, 0.12), at(0, -H - 0.01, 0.06), m["dark"], parent=r, rot=rz)
        for i in range(11):
            fl.box(f"haz{side}_{i}", (0.254, 0.012, 0.2), at(-1.27 + i * 0.254, -H - 0.006, 0.24), m["dark" if i % 2 else "yellow"], parent=r, rot=rz)
        fl.box(f"cap{side}", (3.04, 0.06, 0.09), at(0, -H - 0.01, 2.66), m["yellow"], bevel=0.01, parent=r, rot=rz)
    # watertight door
    fl.box("door", (0.86, 0.05, 1.86), (-0.55, -H - 0.025, 1.25), m["steel"], bevel=0.02, parent=r)
    fl.box("frame", (1.0, 0.03, 2.0), (-0.55, -H - 0.012, 1.25), m["dark"], bevel=0.012, parent=r)
    fl.torus("wheel", 0.12, 0.014, (-0.55, -H - 0.11, 1.25), m["dark"], parent=r, rot=(math.pi / 2, 0, 0), seg=18, mseg=6)
    fl.cyl("hub", 0.025, 0.09, (-0.55, -H - 0.08, 1.25), m["dark"], axis="Y", verts=8, parent=r)
    for z in (0.55, 1.25, 1.95):
        fl.cyl(f"hinge{z}", 0.022, 0.13, (-1.0, -H - 0.045, z), m["dark"], axis="Z", verts=8, parent=r)
    # louvres on the two flanks, a switch cabinet and its conduit
    for sx in (-1, 1):
        fl.box(f"lframe{sx}", (0.04, 1.3, 0.8), (sx * (H + 0.01), 0.3, 1.8), m["dark"], bevel=0.01, parent=r)
        for i in range(7):
            fl.box(f"lv{sx}{i}", (0.05, 1.2, 0.07), (sx * (H + 0.03), 0.3, 1.5 + i * 0.1), m["steel"], parent=r, rot=(0, sx * 0.6, 0))
    fl.box("cabinet", (0.6, 0.16, 0.8), (0.75, -H - 0.08, 1.5), m["steel"], bevel=0.015, parent=r)
    fl.box("sign", (0.3, 0.01, 0.2), (0.75, -H - 0.165, 1.6), m["yellow"], parent=r)
    fl.cyl("conduit", 0.03, 1.0, (0.62, -H - 0.05, 2.3), m["dark"], axis="Z", verts=8, parent=r)
    # pedestal
    fl.cyl("column", 1.28, 6.0, (0, 0, 5.7), m["yellow"], axis="Z", verts=32, parent=r)
    for z, q, hh in ((2.76, 1.44, 0.1), (5.6, 1.33, 0.08), (8.62, 1.5, 0.14)):
        fl.cyl(f"flange{z}", q, hh, (0, 0, z), m["yellow"], axis="Z", verts=32, parent=r, bevel=0.015)
    for i in range(20):
        a = i * math.pi / 10
        for z in (2.83, 8.52):
            fl.cyl(f"bolt{i}_{z}", 0.028, 0.05, (math.cos(a) * 1.38, math.sin(a) * 1.38, z), m["dark"], axis="Z", verts=6, parent=r, smooth=False)
    for i in range(8):
        a = i * math.pi / 4 + 0.39
        fl.box(f"gusset{i}", (0.22, 0.03, 0.42), (math.cos(a) * 1.36, math.sin(a) * 1.36, 3.0), m["yellow"], parent=r, rot=(0, 0, a))
    fl.cyl("ring", 1.62, 0.3, (0, 0, 8.84), m["dark"], axis="Z", verts=36, parent=r, bevel=0.03)
    # ladder with its hoops
    for y in (-0.21, 0.21):
        fl.cyl(f"stile{y}", 0.022, 5.8, (1.46, y, 5.7), m["steel"], axis="Z", verts=6, parent=r)
    for i in range(19):
        fl.cyl(f"rung{i}", 0.014, 0.42, (1.46, 0, 2.95 + i * 0.3), m["steel"], axis="Y", verts=6, parent=r)
    for i in range(5):
        z = 4.9 + i * 0.85
        P = [(1.46 + 0.62 * math.sin(t), 0.35 * math.cos(t)) for t in [k * math.pi / 6 for k in range(7)]]
        for k in range(6):
            beam(f"hoop{i}{k}", (P[k][0], P[k][1], z), (P[k + 1][0], P[k + 1][1], z), 0.012, m["steel"], r, 5)
    for k in (1, 3, 5):
        t = k * math.pi / 6
        fl.cyl(f"strap{k}", 0.01, 3.5, (1.46 + 0.62 * math.sin(t), 0.35 * math.cos(t), 6.6), m["steel"], axis="Z", verts=5, parent=r)
    return r


def crane_jib(m):
    """Slewing part: machine house, driver's cab, A-frame and a lattice boom raised 24 degrees.
    Origin on the slewing axis at the height of the boom's foot; the boom runs along -Y (game: +Z)."""
    from mathutils import Matrix, Vector
    r = root("crane_jib")
    y0 = m["yellow"]
    fl.box("deck", (3.3, 4.4, 0.16), (0, 0.5, -1.72), m["dark"], bevel=0.02, parent=r)
    fl.box("house", (2.0, 3.1, 1.9), (0.6, 0.75, -0.69), y0, bevel=0.07, segments=2, parent=r)
    fl.box("roof", (2.14, 3.24, 0.07), (0.6, 0.75, 0.29), m["steel"], bevel=0.02, parent=r)
    for i in range(6):
        fl.box(f"rib{i}", (0.03, 0.05, 1.7), (1.61, -0.5 + i * 0.5, -0.7), y0, parent=r)
        fl.box(f"slat{i}", (1.2, 0.04, 0.08), (0.6, 2.32, -1.1 + i * 0.13), m["dark"], parent=r, rot=(0.6, 0, 0))
    fl.box("weight", (3.1, 0.75, 1.25), (0, 2.95, -1.0), m["dark"], bevel=0.05, segments=2, parent=r)
    fl.cyl("exhaust", 0.07, 0.8, (1.2, 1.9, 0.7), m["rust"], axis="Z", verts=12, parent=r)
    fl.cyl("cowl", 0.1, 0.12, (1.2, 1.9, 1.1), m["rust"], axis="Z", verts=12, parent=r)
    # cab: corner posts, glass all round
    cx, cy, cz, w, d, hh = -1.12, -0.85, -0.68, 1.15, 1.7, 1.9
    fl.box("cabfloor", (w, d, 0.5), (cx, cy, cz - hh / 2 + 0.25), y0, bevel=0.03, parent=r)
    fl.box("cabroof", (w + 0.12, d + 0.2, 0.12), (cx, cy - 0.04, cz + hh / 2 - 0.06), y0, bevel=0.03, parent=r)
    for sx in (-1, 1):
        for sy in (-1, 1):
            fl.box(f"post{sx}{sy}", (0.07, 0.07, hh - 0.5), (cx + sx * (w / 2 - 0.035), cy + sy * (d / 2 - 0.035), cz + 0.2), y0, parent=r)
        fl.box(f"sglass{sx}", (0.015, d - 0.14, 1.26), (cx + sx * (w / 2 - 0.03), cy, cz + 0.19), m["glass"], parent=r)
    fl.box("fglass", (w - 0.14, 0.015, 1.26), (cx, cy - d / 2 + 0.03, cz + 0.19), m["glass"], parent=r)
    fl.box("seat", (0.42, 0.45, 0.7), (cx, cy + 0.35, cz - 0.1), m["dark"], bevel=0.05, parent=r)
    for x in (-0.48, 1.66):
        fl.cyl(f"rail{x}", 0.018, 3.1, (x, 0.75, 1.2), m["steel"], axis="Y", verts=6, parent=r)
        for k in range(4):
            fl.cyl(f"stan{x}{k}", 0.018, 0.9, (x, -0.75 + k * 1.0, 0.76), m["steel"], axis="Z", verts=6, parent=r)
    # A-frame that carries the topping wires
    apex = Vector((0.35, 1.4, 3.1))
    for x in (-0.45, 1.15):
        beam(f"fa{x}", (x, -0.75, 0.2), apex, 0.07, y0, r, 8)
        beam(f"fb{x}", (x, 2.2, 0.2), apex, 0.07, y0, r, 8)
    fl.cyl("apex", 0.22, 0.5, apex, m["dark"], axis="X", verts=16, parent=r)
    # lattice boom
    L, a, bays = 21.0, math.radians(24), 15
    foot = Vector((0.35, -0.95, -0.35))
    turn = Matrix.Rotation(-a, 4, "X")
    P = lambda x, t, z: foot + turn @ Vector((x, -t, z))  # noqa: E731
    half = lambda t: 0.2 + 0.32 * min(1.0, t / 2.5) * (1.0 - 0.55 * max(0.0, (t - 12) / 9))  # noqa: E731
    ts = [i * L / bays for i in range(bays + 1)]
    for i in range(bays):
        t0, t1 = ts[i], ts[i + 1]
        h0, h1 = half(t0), half(t1)
        for sx in (-1, 1):
            for sz in (-1, 1):
                beam(f"ch{i}{sx}{sz}", P(sx * h0, t0, sz * h0), P(sx * h1, t1, sz * h1), 0.05, y0, r, 7)
            k = 1 if i % 2 else -1
            beam(f"ds{i}{sx}", P(sx * h0, t0, k * h0), P(sx * h1, t1, -k * h1), 0.026, y0, r, 5)
            beam(f"dt{i}{sx}", P(k * h0, t0, sx * h0), P(-k * h1, t1, sx * h1), 0.026, y0, r, 5)
        for sz in (-1, 1):
            beam(f"cr{i}{sz}", P(-h1, t1, sz * h1), P(h1, t1, sz * h1), 0.026, y0, r, 5)
    for sx in (-1, 1):
        fl.box(f"lug{sx}", (0.08, 0.5, 0.5), foot + Vector((sx * 0.24, 0.1, -0.1)), m["dark"], bevel=0.02, parent=r)
    tip = P(0, L + 0.3, 0)
    fl.cyl("sheave", 0.34, 0.12, tip, m["dark"], axis="X", verts=20, parent=r)
    for sx in (-1, 1):
        fl.box(f"cheek{sx}", (0.03, 0.9, 0.5), tip + Vector((sx * 0.14, 0.15, 0)), y0, bevel=0.05, parent=r, rot=(-a, 0, 0))
        beam(f"top{sx}", apex + Vector((sx * 0.18, 0, 0.15)), P(sx * 0.12, L - 0.4, 0.3), 0.014, m["dark"], r, 5)
    beam("hoist", apex + Vector((0, 0, 0.1)), P(0, L, 0.34), 0.012, m["dark"], r, 5)
    # hook block on its falls
    drop = 8.0
    for sx in (-0.06, 0.06):
        beam(f"fall{sx}", tip + Vector((sx, -0.32, 0)), tip + Vector((sx, -0.32, -drop)), 0.012, m["dark"], r, 5)
    h = tip + Vector((0, -0.32, -drop - 0.3))
    fl.box("block", (0.24, 0.36, 0.6), h, y0, bevel=0.06, segments=2, parent=r)
    fl.cyl("bsheave", 0.2, 0.26, h + Vector((0, 0, 0.1)), m["dark"], axis="X", verts=16, parent=r)
    fl.cyl("shank", 0.035, 0.25, h + Vector((0, 0, -0.4)), m["dark"], axis="Z", verts=8, parent=r)
    for k in range(7):
        t0, t1 = -0.5 + k * 0.62, -0.5 + (k + 1) * 0.62
        q = lambda t: h + Vector((0, 0.13 * math.cos(t), -0.63 - 0.13 * math.sin(t)))  # noqa: E731
        beam(f"hook{k}", q(t0), q(t1), 0.036 - 0.003 * k, m["dark"], r, 8)
    return r


def bollard(m):
    r = root("bollard")
    for sy in (-0.35, 0.35):
        fl.cyl(f"post{sy}", 0.14, 0.55, (0, sy, 0.3), m["dark"], axis="Z", verts=12, parent=r, r2=0.12)
        fl.cyl(f"cap{sy}", 0.18, 0.06, (0, sy, 0.6), m["dark"], axis="Z", verts=12, parent=r)
    fl.box("plate", (0.5, 1.2, 0.06), (0, 0, 0.03), m["dark"], parent=r)
    return r


def dogtag(m):
    r = root("dogtag")
    fl.box("tag", (0.06, 0.004, 0.1), (0, 0, 0.0), m["tag"], bevel=0.01, segments=2, parent=r)
    fl.torus("chain", 0.06, 0.004, (0, 0, 0.08), m["tag"], parent=r, rot=(math.pi / 2, 0, 0), seg=16, mseg=4)
    return r


def beacon(m):
    """Capture-point beacon: tripod with emissive light ring (recoloured per owner)."""
    r = root("beacon")
    for i in range(3):
        a = i * 2 * math.pi / 3
        leg = fl.cyl(f"leg{i}", 0.025, 1.2, (math.cos(a) * 0.25, math.sin(a) * 0.25, 0.55), m["dark"], axis="Z", verts=6, parent=r)
        leg.rotation_euler = (math.sin(a) * -0.35, math.cos(a) * 0.35, 0)
    fl.cyl("mast", 0.05, 0.5, (0, 0, 1.3), m["steel"], axis="Z", verts=8, parent=r)
    fl.cyl("light", 0.12, 0.25, (0, 0, 1.65), m["beacon"], axis="Z", verts=14, parent=r)
    fl.cyl("cap", 0.14, 0.04, (0, 0, 1.8), m["dark"], axis="Z", verts=14, parent=r)
    return r


# --------------------------------------------------------------------------- rail yard
# Rolling stock: origin = ballast top under the vehicle centre, long axis X.

def bogie(m):
    """Two-axle freight truck; wheels stand on rail tops 0.27 above the ballast."""
    r = root("bogie")
    wz = 0.69
    for sx in (-0.9, 0.9):
        fl.cyl(f"axle{sx}", 0.07, 1.7, (sx, 0, wz), m["dark"], axis="Y", verts=8, parent=r)
        for sy in (-0.72, 0.72):
            fl.cyl(f"wheel{sx}{sy}", 0.42, 0.13, (sx, sy, wz), m["dark"], axis="Y", verts=18, parent=r)
            fl.cyl(f"hub{sx}{sy}", 0.16, 0.16, (sx, sy * 1.08, wz), m["steel"], axis="Y", verts=10, parent=r)
    for sy in (-0.86, 0.86):
        fl.box(f"side{sy}", (2.5, 0.12, 0.34), (0, sy, wz + 0.02), m["dark"], bevel=0.02, parent=r, taper=None)
        fl.box(f"sidelow{sy}", (1.2, 0.12, 0.22), (0, sy, wz - 0.22), m["dark"], parent=r)
        for sx in (-0.25, 0.0, 0.25):
            fl.cyl(f"spring{sy}{sx}", 0.07, 0.22, (sx, sy, wz + 0.26), m["rust"], axis="Z", verts=8, parent=r)
    fl.box("bolster", (0.45, 1.9, 0.26), (0, 0, wz + 0.3), m["dark"], parent=r)
    return r


def tankcar(m):
    r = root("tankcar")
    cz, tr, L = 2.3, 1.35, 11.0
    fl.cyl("tank", tr, L, (0, 0, cz), m["tank"], axis="X", verts=28, parent=r)
    for sx in (-1, 1):
        fl.sphere(f"head{sx}", tr, (sx * L / 2, 0, cz), m["tank"], scale=(0.32, 1, 1), segs=28, rings=12, parent=r)
        fl.cyl(f"band{sx}", tr + 0.02, 0.1, (sx * 3.2, 0, cz), m["dark"], axis="X", verts=28, parent=r)
        fl.box(f"platform{sx}", (1.0, 2.6, 0.08), (sx * 5.7, 0, 0.98), m["dark"], parent=r)
        fl.box(f"sill{sx}", (0.5, 2.5, 0.3), (sx * 5.8, 0, 0.8), m["dark"], parent=r)
        for sy in (-1, 1):
            fl.cyl(f"post{sx}{sy}", 0.025, 1.0, (sx * 6.15, sy * 1.25, 1.5), m["yellow"], axis="Z", verts=6, parent=r)
        fl.cyl(f"endrail{sx}", 0.025, 2.5, (sx * 6.15, 0, 2.0), m["yellow"], axis="Y", verts=6, parent=r)
    fl.box("centresill", (11.6, 0.45, 0.35), (0, 0, 0.92), m["dark"], parent=r)
    for sy in (-1, 1):
        fl.cyl(f"handrail{sy}", 0.025, 10.6, (0, sy * (tr + 0.12), cz - 0.1), m["steel"], axis="X", verts=6, parent=r)
    fl.cyl("dome", 0.42, 0.36, (0, 0, cz + tr + 0.12), m["tank"], axis="Z", verts=18, parent=r)
    fl.cyl("domecap", 0.46, 0.06, (0, 0, cz + tr + 0.32), m["dark"], axis="Z", verts=18, parent=r)
    fl.box("walk", (2.2, 1.1, 0.05), (0, 0, cz + tr + 0.02), m["dark"], parent=r)
    # side ladder + hazard placards (blank fictional diamond)
    for sy in (-1, 1):
        for lx in (-0.22, 0.22):
            fl.box(f"ladder{sy}{lx}", (0.04, 0.04, 2.6), (lx, sy * (tr + 0.05), 2.2), m["yellow"], parent=r)
        for k in range(8):
            fl.box(f"rung{sy}{k}", (0.44, 0.03, 0.03), (0, sy * (tr + 0.05), 1.05 + k * 0.32), m["yellow"], parent=r)
        fl.box(f"placard{sy}", (0.5, 0.02, 0.5), (3.9, sy * (tr + 0.005), cz + 0.2), m["orange"], parent=r, rot=(0, math.pi / 4, 0))
    return r


def loco(m):
    """Diesel switcher in the fictional Meridian South Rail livery: cab at -X, long hood to +X."""
    r = root("loco")
    fl.box("frame", (17.0, 2.3, 0.42), (0, 0, 1.0), m["dark"], parent=r)
    fl.box("deck", (17.6, 3.2, 0.12), (0, 0, 1.19), m["dark"], parent=r)
    fl.box("fueltank", (5.2, 2.0, 0.75), (0, 0, 0.62), m["dark"], bevel=0.08, parent=r)
    # cab
    fl.box("cab", (3.8, 2.8, 2.95), (-6.6, 0, 2.725), m["loco"], bevel=0.04, parent=r)
    fl.box("cabroof", (4.0, 2.9, 0.12), (-6.6, 0, 4.22), m["dark"], bevel=0.04, parent=r)
    for sy in (-0.62, 0.62):
        fl.box(f"winF{sy}", (0.04, 0.95, 0.75), (-8.51, sy, 3.45), m["glass"], parent=r)
        fl.box(f"winB{sy}", (0.04, 0.8, 0.75), (-4.69, sy * 1.15, 3.45), m["glass"], parent=r)
    for sy in (-1, 1):
        fl.box(f"winS{sy}", (1.6, 0.04, 0.8), (-6.4, sy * 1.41, 3.4), m["glass"], parent=r)
        fl.box(f"door{sy}", (0.85, 0.03, 2.0), (-7.6, sy * 1.41, 2.4), m["dark"], parent=r)
    # long hood with doors, radiator and exhaust
    fl.box("hood", (12.6, 1.8, 2.55), (1.6, 0, 2.525), m["loco"], bevel=0.06, parent=r)
    fl.box("nose", (0.8, 1.8, 1.3), (8.3, 0, 1.9), m["loco"], bevel=0.05, parent=r)
    for i in range(7):
        x = -3.9 + i * 1.6
        for sy in (-1, 1):
            fl.box(f"seam{i}{sy}", (0.03, 0.02, 2.2), (x, sy * 0.905, 2.5), m["dark"], parent=r)
    fl.box("radiator", (2.6, 1.5, 0.08), (6.2, 0, 3.81), m["dark"], parent=r)
    for i in range(2):
        fl.cyl(f"fan{i}", 0.55, 0.06, (5.6 + i * 1.3, 0, 3.86), m["steel"], axis="Z", verts=16, parent=r)
    fl.cyl("stack", 0.16, 0.5, (0.4, 0, 4.05), m["dark"], axis="Z", verts=10, parent=r)
    fl.cyl("horn", 0.07, 0.45, (-5.2, 0.4, 4.4), m["steel"], axis="X", verts=8, parent=r)
    # safety yellow: stripe along the frame, chevron ends, handrails
    for sy in (-1, 1):
        fl.box(f"stripe{sy}", (17.0, 0.03, 0.16), (0, sy * 1.16, 1.0), m["yellow"], parent=r)
        fl.cyl(f"rail{sy}", 0.025, 16.4, (0, sy * 1.5, 2.2), m["yellow"], axis="X", verts=6, parent=r)
        for i in range(12):
            fl.cyl(f"stanch{sy}{i}", 0.02, 0.95, (-8.1 + i * 1.46, sy * 1.5, 1.72), m["yellow"], axis="Z", verts=5, parent=r)
        for sx in (-1, 1):
            fl.box(f"step{sy}{sx}", (0.6, 0.35, 0.05), (sx * 8.4, sy * 1.45, 0.55), m["yellow"], parent=r)
    for sx in (-1, 1):
        fl.box(f"endplate{sx}", (0.06, 3.2, 0.5), (sx * 8.82, 0, 1.0), m["yellow"], parent=r)
        fl.box(f"headlight{sx}", (0.06, 0.5, 0.22), (sx * (8.72 if sx > 0 else 8.54), 0, 2.45 if sx > 0 else 3.95), m["lamp"], parent=r)
        for sy in (-1, 1):
            fl.cyl(f"marker{sx}{sy}", 0.07, 0.05, (sx * 8.86, sy * 1.2, 1.35), m["redlamp"] if sx < 0 else m["lamp"], axis="X", verts=10, parent=r)
    return r


def watertower(m):
    r = root("watertower")
    for sx in (-1.8, 1.8):
        for sy in (-1.8, 1.8):
            fl.box(f"leg{sx}{sy}", (0.32, 0.32, 8.2), (sx, sy, 4.1), m["steel"], parent=r)
    for z in (2.6, 5.4):
        for s in (-1.8, 1.8):
            fl.box(f"tieX{z}{s}", (3.6, 0.12, 0.12), (0, s, z), m["steel"], parent=r)
            fl.box(f"tieY{z}{s}", (0.12, 3.6, 0.12), (s, 0, z), m["steel"], parent=r)
    for s in (-1.8, 1.8):
        fl.box(f"braceA{s}", (0.08, 0.08, 4.4), (0, s, 4.0), m["steel"], parent=r, rot=(0, 0.69, 0))
        fl.box(f"braceB{s}", (0.08, 0.08, 4.4), (s, 0, 4.0), m["steel"], parent=r, rot=(0.69, 0, 0))
    fl.box("deck", (5.8, 5.8, 0.18), (0, 0, 8.1), m["dark"], parent=r)
    fl.cyl("tank", 2.6, 4.2, (0, 0, 10.35), m["rust"], axis="Z", verts=32, parent=r)
    for z in (9.0, 10.4, 11.8):
        fl.cyl(f"hoop{z}", 2.63, 0.08, (0, 0, z), m["dark"], axis="Z", verts=32, parent=r)
    fl.cyl("roof", 2.75, 1.3, (0, 0, 13.1), m["dark"], axis="Z", verts=32, r2=0.25, parent=r)
    fl.cyl("vent", 0.25, 0.4, (0, 0, 13.9), m["dark"], axis="Z", verts=10, parent=r)
    fl.torus("balcony", 2.95, 0.035, (0, 0, 9.1), m["steel"], parent=r, seg=32, mseg=5)
    for i in range(12):
        a = i * math.pi / 6
        fl.cyl(f"bpost{i}", 0.02, 1.0, (math.cos(a) * 2.95, math.sin(a) * 2.95, 8.65), m["steel"], axis="Z", verts=4, parent=r)
    # water crane arm hanging over road 3
    fl.cyl("spout", 0.2, 3.2, (0, -3.9, 8.7), m["rust"], axis="Y", verts=12, parent=r)
    fl.cyl("spoutend", 0.17, 1.4, (0, -5.5, 8.1), m["rust"], axis="Z", verts=12, parent=r, rot=(0.5, 0, 0))
    for lx in (-0.2, 0.2):
        fl.box(f"ladder{lx}", (0.04, 0.04, 8.2), (1.95 + lx * 0.1, 1.95 + lx, 4.1), m["steel"], parent=r)
    for k in range(26):
        fl.box(f"rung{k}", (0.04, 0.42, 0.03), (1.95, 1.95, 0.3 + k * 0.3), m["steel"], parent=r)
    return r


def fueltank(m):
    r = root("fueltank")
    cz, tr, L = 1.9, 1.38, 7.2
    fl.cyl("shell", tr, L, (0, 0, cz), m["white"], axis="X", verts=28, parent=r)
    for sx in (-1, 1):
        fl.sphere(f"head{sx}", tr, (sx * L / 2, 0, cz), m["white"], scale=(0.28, 1, 1), segs=28, rings=12, parent=r)
    for x in (-2.8, 0, 2.8):
        fl.box(f"saddle{x}", (0.45, 2.3, 0.75), (x, 0, 0.38), m["dark"], parent=r)
        fl.cyl(f"strap{x}", tr + 0.02, 0.08, (x, 0, cz), m["dark"], axis="X", verts=28, parent=r)
    fl.cyl("manway", 0.35, 0.3, (1.5, 0, cz + tr + 0.1), m["dark"], axis="Z", verts=14, parent=r)
    fl.cyl("pipe", 0.08, 2.2, (-3.7, 0.9, 0.9), m["yellow"], axis="Z", verts=8, parent=r)
    fl.cyl("pipe2", 0.08, 2.0, (-4.6, 0.9, 0.0 + 0.2), m["yellow"], axis="X", verts=8, parent=r)
    fl.box("placard", (0.02, 0.6, 0.6), (-4.0 + 0.01, 0, cz + 0.3), m["orange"], parent=r, rot=(math.pi / 4, 0, 0))
    return r


def signal(m):
    """Three-aspect yard signal showing red."""
    r = root("signal")
    fl.box("base", (0.6, 0.6, 0.3), (0, 0, 0.15), m["dark"], parent=r)
    fl.cyl("post", 0.08, 3.9, (0, 0, 2.2), m["steel"], axis="Z", verts=10, parent=r)
    fl.box("head", (0.32, 0.36, 1.05), (0.0, 0, 4.3), m["dark"], bevel=0.04, parent=r)
    fl.box("plate", (0.04, 0.7, 1.4), (0.16, 0, 4.3), m["dark"], parent=r)
    for i, mt in enumerate((m["redlamp"], m["dark"], m["dark"])):
        z = 4.62 - i * 0.32
        fl.cyl(f"lens{i}", 0.1, 0.05, (-0.17, 0, z), mt, axis="X", verts=12, parent=r)
        fl.box(f"visor{i}", (0.2, 0.26, 0.03), (-0.26, 0, z + 0.12), m["dark"], parent=r)
    for k in range(10):
        fl.box(f"rung{k}", (0.03, 0.3, 0.03), (0.12, 0, 0.6 + k * 0.32), m["steel"], parent=r)
    return r


def buffer(m):
    """Buffer stop at the end of a shed road (buffers face -X)."""
    r = root("buffer")
    fl.box("beam", (0.35, 2.7, 0.45), (0, 0, 0.92), m["red"], bevel=0.02, parent=r)
    for k in range(4):
        fl.box(f"stripe{k}", (0.36, 0.3, 0.46), (0, -1.05 + k * 0.7, 0.92), m["white"], parent=r)
    for sy in (-0.88, 0.88):
        fl.cyl(f"buf{sy}", 0.1, 0.5, (-0.4, sy, 0.92), m["steel"], axis="X", verts=10, parent=r)
        fl.cyl(f"head{sy}", 0.22, 0.06, (-0.66, sy, 0.92), m["dark"], axis="X", verts=16, parent=r)
        fl.box(f"strut{sy}", (0.14, 0.14, 1.5), (0.55, sy, 0.55), m["rust"], parent=r, rot=(0, -0.75, 0))
        fl.box(f"sole{sy}", (1.6, 0.16, 0.12), (0.5, sy * 0.72, 0.2), m["rust"], parent=r)
    return r


def fixture_flood(m):
    r = root("fx_flood")
    fl.box("housing", (0.5, 0.25, 0.4), (0, 0.12, 0), m["dark"], bevel=0.02, parent=r)
    fl.box("lens", (0.44, 0.01, 0.34), (0, -0.005, 0), m["lampcool"], parent=r)
    fl.box("yoke", (0.6, 0.05, 0.05), (0, 0.2, -0.25), m["dark"], parent=r)
    return r


def fixture_bulkhead(m):
    r = root("fx_bulkhead")
    fl.box("base", (0.3, 0.06, 0.2), (0, 0.05, 0), m["dark"], bevel=0.02, parent=r)
    fl.sphere("globe", 0.1, (0, -0.02, 0), m["lamp"], scale=(1.3, 0.6, 0.85), parent=r)
    for i in range(3):
        fl.box(f"cage{i}", (0.02, 0.16, 0.2), (-0.1 + i * 0.1, -0.03, 0), m["dark"], parent=r)
    return r


def fixture_hanging(m):
    r = root("fx_hanging")
    fl.loft("shade", [(0.0, 0.2, 0.2), (0.12, 0.08, 0.08), (0.16, 0.03, 0.03)], m["dark"], verts=14, parent=r, cap=False)
    fl.sphere("bulb", 0.05, (0, 0, 0.02), m["lamp"], parent=r)
    fl.cyl("wire", 0.006, 1.6, (0, 0, 0.95), m["dark"], axis="Z", verts=4, parent=r)
    return r


def fixture_nav(m):
    r = root("fx_nav")
    fl.cyl("lens", 0.07, 0.14, (0, 0, 0), m["lamp"], axis="Z", verts=10, parent=r)
    fl.cyl("cap", 0.08, 0.03, (0, 0, 0.085), m["dark"], axis="Z", verts=10, parent=r)
    return r


def build():
    fl.reset()
    m = M()
    builders = [
        lambda: container("c20", 6.06, m), lambda: container("c40", 12.19, m), lambda: container("c40_open", 12.19, m, True),
        lambda: container("c20_open", 6.06, m, True),
        lambda: container("c20_room", 6.06, m, room=True), lambda: container("c40_room", 12.19, m, room=True),
        lambda: barrel(m), lambda: bottle(m), lambda: cup(m), lambda: chair(m), lambda: monitor(m), lambda: lifebuoy(m),
        lambda: smallcrate(m), lambda: extinguisher(m), lambda: toolbox(m), lambda: rope(m), lambda: gascyl(m),
        lambda: lifeboat(m), lambda: crane_base(m), lambda: crane_jib(m), lambda: bollard(m), lambda: dogtag(m), lambda: beacon(m),
        lambda: fixture_flood(m), lambda: fixture_bulkhead(m), lambda: fixture_hanging(m), lambda: fixture_nav(m),
        lambda: bogie(m), lambda: tankcar(m), lambda: loco(m), lambda: watertower(m), lambda: fueltank(m),
        lambda: signal(m), lambda: buffer(m),
    ] + arena_props.builders(m) + backdrop.builders(m)
    report = []
    for b in builders:
        r = b()
        before = fl.tri_count([o for o in fl.descendants(r) if o.type == "MESH"])
        fl.consolidate(r, keep=())
        report.append({"asset": r.name, "tris": before})
    fl.finalize()
    for o in fl.bpy.context.scene.objects:
        if o.type == "MESH" and o.data.materials and o.data.materials[0].name in ("mat_container", "mat_container_frame", "mat_wood"):
            fl.box_uv(o, 0.5)
    size = fl.export_glb(os.path.join(OUT, "props.glb"), {"set": "port-meridian-props-v1"})
    tris = fl.tri_count()
    for r in report:
        print(f"  {r['asset']}: {r['tris']} tris")
    print(f"  props.glb total {tris} tris, {size // 1024} KB")
    return report, size


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    rep, size = build()
    with open(os.path.join(OUT, "_report.json"), "w") as fh:
        json.dump({"bytes": size, "assets": rep}, fh, indent=1)
