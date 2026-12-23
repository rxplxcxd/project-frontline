"""
What stands beyond the fence: the harbour's container cranes and the halls of the freight district.
Nobody gets there, so there is no collision; the shapes have to hold up at 15 to 150 metres.

Built into props.glb by props.py. Front is -Y (game: +Z): the boom of a crane, the doors of a hall.
"""
import math

import bmesh

import fl
from arena_props import rod, root

PI = math.pi


def prism(name, w, d, h, loc, material, parent):
    """Gable: a ridge along X over a rectangle."""
    bm = bmesh.new()
    v = [bm.verts.new((x + loc[0], y + loc[1], z + loc[2])) for x in (-w / 2, w / 2) for y, z in ((-d / 2, 0), (d / 2, 0), (0, h))]
    for f in ((0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return fl._mesh_obj(name, bm, material, parent)


# --------------------------------------------------------------------------- cranes

def crane(m, name, raised):
    """Ship-to-shore container crane, 46 m tall: portal on rails, twin girder, boom (over the ship or
    folded up), pylon with stays, machinery house, trolley with the driver's cab and a box on the ropes."""
    r = root(name)
    c, d = m["crane"], m["dark"]
    GX, GY, H = 7.4, 8.5, 27.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            fl.box(f"leg{sx}{sy}", (1.3, 1.5, H - 1.2), (sx * GX, sy * GY, 1.2 + (H - 1.2) / 2), c, parent=r)
            fl.box(f"bogie{sx}{sy}", (4.6, 0.9, 0.7), (sx * GX, sy * GY, 1.0), d, parent=r)
            for i in range(4):
                fl.cyl(f"wh{sx}{sy}{i}", 0.4, 0.5, (sx * GX - 1.65 + i * 1.1, sy * GY, 0.4), d, axis="Y", verts=10, parent=r)
            fl.box(f"foot{sx}{sy}", (2.0, 1.1, 0.7), (sx * GX, sy * GY, 1.6), c, parent=r)
        fl.box(f"port{sx}", (1.0, 2 * GY - 1.4, 1.5), (sx * GX, 0, 11.5), c, parent=r)
        fl.box(f"top{sx}", (1.1, 2 * GY + 3.4, 1.5), (sx * GX, 0, H + 0.2), c, parent=r)
        rod(f"dia{sx}", (sx * GX, GY, 12.0), (sx * GX, -GY, H - 0.6), 0.34, c, r, 8)
    for sy in (-1, 1):
        fl.box(f"sill{sy}", (2 * GX - 1.2, 1.0, 1.2), (0, sy * GY, 2.6), c, parent=r)
        fl.box(f"beam{sy}", (2 * GX + 1.3, 1.2, 1.7), (0, sy * GY, H + 0.3), c, parent=r)
        rod(f"kn{sy}a", (-GX, sy * GY, H - 5.5), (-GX + 4.8, sy * GY, H), 0.26, c, r, 6)
        rod(f"kn{sy}b", (GX, sy * GY, H - 5.5), (GX - 4.8, sy * GY, H), 0.26, c, r, 6)
    # twin girder over the portal with its walkways
    back, hinge, gz = GY + 11.5, -GY - 2.6, H + 2.0
    for sx in (-1, 1):
        fl.box(f"gir{sx}", (0.85, back - hinge, 1.9), (sx * 2.3, (back + hinge) / 2, gz), c, parent=r)
        fl.box(f"walk{sx}", (0.8, back - hinge, 0.08), (sx * 3.15, (back + hinge) / 2, gz - 0.6), d, parent=r)
        for h in (0.0, 0.5):
            fl.box(f"wr{sx}{h}", (0.05, back - hinge, 0.05), (sx * 3.52, (back + hinge) / 2, gz - 0.05 + h), m["yellow"], parent=r)
    for i in range(4):
        fl.box(f"tie{i}", (4.4, 0.5, 0.9), (0, back - 0.3 - i * (back - hinge - 0.6) / 3, gz + 0.3), c, parent=r)
    # boom: 34 m, over the water or folded up
    a, L = (1.36 if raised else 0.0), 34.0
    at = lambda s, x=0.0, h=0.0: (x, hinge - s * math.cos(a) + h * math.sin(a), gz + s * math.sin(a) + h * math.cos(a))  # noqa: E731
    for sx in (-1, 1):
        fl.box(f"boom{sx}", (0.8, L, 1.7), at(L / 2, sx * 2.3), c, parent=r, rot=(-a, 0, 0), taper=None)
        fl.box(f"bw{sx}", (0.7, L, 0.07), at(L / 2, sx * 3.05, -0.5), d, parent=r, rot=(-a, 0, 0))
        fl.box(f"brl{sx}", (0.05, L, 0.05), at(L / 2, sx * 3.38, 0.5), m["yellow"], parent=r, rot=(-a, 0, 0))
    for i in range(6):
        fl.box(f"btie{i}", (4.4, 0.4, 0.8), at(0.8 + i * (L - 1.4) / 5, 0, 0.3), c, parent=r, rot=(-a, 0, 0))
    # pylon over the water side legs, stays
    top = (0, -GY + 1.6, H + 19.0)
    for sx in (-1, 1):
        rod(f"py{sx}", (sx * (GX - 1.2), -GY, H + 1.0), (sx * 1.3, top[1], top[2]), 0.52, c, r, 8)
        rod(f"pb{sx}", (sx * 2.3, GY + 1.0, gz + 0.9), (sx * 1.3, top[1], top[2] - 0.4), 0.3, c, r, 8)
        fold = at(L * 0.86, sx * 2.3, 0.9)
        mid = at(L * 0.45, sx * 2.3, 0.9)
        if raised:
            # the links of the stays fold beside the pylon
            k = (sx * 2.0, top[1] - 1.5, top[2] - 9.0)
            rod(f"s1{sx}", (sx * 1.3, top[1], top[2]), k, 0.16, d, r, 6)
            rod(f"s2{sx}", k, fold, 0.16, d, r, 6)
        else:
            rod(f"s1{sx}", (sx * 1.3, top[1], top[2]), fold, 0.17, d, r, 6)
            rod(f"s2{sx}", (sx * 1.3, top[1], top[2]), mid, 0.17, d, r, 6)
    fl.box("cap", (3.6, 1.4, 1.1), top, c, parent=r)
    fl.box("cross", (2 * GX * 0.52, 0.7, 0.8), (0, -GY + 0.8, H + 10.2), c, parent=r)
    fl.sphere("bcn", 0.28, (0, top[1], top[2] + 0.85), m["redlamp"], segs=8, rings=6, parent=r)
    # machinery house at the back
    fl.box("house", (6.6, 8.4, 4.4), (0, GY + 6.6, gz + 3.2), m["white"], parent=r)
    fl.box("hroof", (7.0, 8.8, 0.25), (0, GY + 6.6, gz + 5.5), d, parent=r)
    for sx in (-1, 1):
        for i in range(3):
            fl.box(f"hw{sx}{i}", (0.06, 1.3, 1.0), (sx * 3.31, GY + 4.2 + i * 2.4, gz + 3.6), m["pane"], parent=r)
    # stairs up one leg: landings and flights
    for i in range(6):
        z = 3.4 + i * 4.0
        fl.box(f"ld{i}", (1.5, 1.3, 0.1), (GX + 1.4, GY + (-1.6 if i % 2 else 1.6), z), d, parent=r)
        if i < 5:
            s = -1 if i % 2 else 1
            rod(f"fl{i}", (GX + 1.4, GY + s * 1.6, z), (GX + 1.4, GY - s * 1.6, z + 4.0), 0.12, d, r, 4)
    # trolley, cab, ropes and the box
    ty = 1.0 if raised else hinge - 13.0
    fl.box("trol", (6.2, 3.8, 0.9), (0, ty, gz - 1.5), d, parent=r)
    fl.box("cab", (2.0, 2.4, 2.3), (2.0, ty - 2.6, gz - 3.3), m["white"], parent=r)
    fl.box("cabg", (2.06, 1.7, 1.3), (2.0, ty - 3.0, gz - 3.3), m["pane"], parent=r)
    low = H - 6.5 if raised else H - 13.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            rod(f"rp{sx}{sy}", (sx * 1.6, ty + sy * 0.9, gz - 1.8), (sx * 1.6, ty + sy * 0.9, low + 0.4), 0.035, d, r, 4)
    fl.box("spr", (12.0, 2.3, 0.45), (0, ty, low), m["yellow"], parent=r)
    if not raised:
        fl.box("load", (12.19, 2.44, 2.59), (0, ty, low - 1.55), m["blue"], parent=r)
    for sy in (-0.7, 0.2, 1.1):
        fl.box(f"flood{sy}", (4.6, 0.5, 0.3), (0, sy * GY, gz - 1.2), m["lampcool"], parent=r)
    return r


# --------------------------------------------------------------------------- halls

def door(m, r, i, x, y, w=4.2, h=4.6):
    """Roller door with its frame, guide posts and a number plate's lamp."""
    fl.box(f"df{i}", (w + 0.5, 0.22, h + 0.35), (x, y, (h + 0.35) / 2), m["dark"], parent=r)
    fl.box(f"dl{i}", (w, 0.26, h), (x, y - 0.02, h / 2), m["white"], parent=r)
    for k in range(9):
        fl.box(f"dg{i}{k}", (w, 0.05, 0.05), (x, y - 0.14, 0.45 + k * h / 9.6), m["dark"], parent=r)
    for sx in (-1, 1):
        fl.cyl(f"db{i}{sx}", 0.13, 1.1, (x + sx * (w / 2 + 0.35), y - 0.75, 0.55), m["yellow"], axis="Z", verts=8, parent=r)
    fl.box(f"dn{i}", (0.7, 0.34, 0.24), (x, y - 0.12, h + 0.75), m["lamp"], parent=r)


def windows(m, r, tag, x0, x1, y, z, n, w=1.5, h=0.9, side=-1):
    for i in range(n):
        x = x0 + (i + 0.5) * (x1 - x0) / n
        fl.box(f"wf{tag}{i}", (w + 0.16, 0.12, h + 0.16), (x, y, z), m["dark"], parent=r)
        fl.box(f"wp{tag}{i}", (w, 0.16, h), (x, y + side * 0.005, z), m["pane"], parent=r)
        fl.box(f"wm{tag}{i}", (0.06, 0.19, h), (x, y, z), m["dark"], parent=r)


def hall_gable(m):
    """Shed 24 x 14 m with a pitched roof: three roller doors, a window band, vents on the ridge."""
    r = root("far_hall_a")
    w, d, h, a = 24.0, 14.0, 7.6, 0.24
    rise = d / 2 * math.tan(a)
    fl.box("plinth", (w + 0.16, d + 0.16, 0.9), (0, 0, 0.45), m["wallc"], parent=r)
    fl.box("walls", (w, d, h - 0.8), (0, 0, 0.8 + (h - 0.8) / 2), m["clad"], parent=r)
    prism("gable", w, d, rise, (0, 0, h), m["clad"], r)
    s = (d / 2 + 0.7) / math.cos(a)
    for sy in (-1, 1):
        y = sy * (d / 4 + 0.35)
        z = h + rise / 2 - 0.35 * math.tan(a) + 0.13
        fl.box(f"roof{sy}", (w + 1.2, s, 0.2), (0, y, z), m["sheet"], parent=r, rot=(-sy * a, 0, 0))
        for i in range(4):  # roof lights
            fl.box(f"sky{sy}{i}", (1.3, s * 0.62, 0.05), (-8.4 + i * 5.6, y, z + 0.11), m["pane"], parent=r, rot=(-sy * a, 0, 0))
        fl.box(f"gut{sy}", (w + 1.2, 0.2, 0.2), (0, sy * (d / 2 + 0.78), h - 0.12), m["dark"], parent=r)
        for x in (-w / 2 + 0.3, 0.2, w / 2 - 0.3):
            fl.cyl(f"pipe{sy}{x}", 0.08, h - 0.4, (x, sy * (d / 2 + 0.1), h / 2 - 0.1), m["dark"], axis="Z", verts=8, parent=r)
    fl.box("ridge", (w + 1.2, 0.55, 0.14), (0, 0, h + rise + 0.2), m["dark"], parent=r)
    for i in range(3):
        fl.cyl(f"vent{i}", 0.42, 0.8, (-7 + i * 7, 0, h + rise + 0.6), m["dark"], axis="Z", verts=12, parent=r)
        fl.cyl(f"vcap{i}", 0.62, 0.16, (-7 + i * 7, 0, h + rise + 1.05), m["sheet"], axis="Z", verts=12, parent=r)
    for i, x in enumerate((-7.6, 0.0, 7.6)):
        door(m, r, i, x, -d / 2 - 0.05)
    windows(m, r, "f", -w / 2 + 1, w / 2 - 1, -d / 2 - 0.03, h - 0.95, 11)
    windows(m, r, "b", -w / 2 + 1, w / 2 - 1, d / 2 + 0.03, h - 0.95, 11, side=1)
    fl.box("pd", (1.0, 0.18, 2.1), (3.9, -d / 2 - 0.05, 1.05), m["blue"], parent=r)
    for sx in (-1, 1):  # louvre in each gable, a flue on one side
        fl.box(f"lou{sx}", (0.12, 2.0, 0.9), (sx * (w / 2 + 0.02), 0, h + 0.35), m["dark"], parent=r)
    fl.box("ac", (0.9, 1.8, 1.5), (w / 2 + 0.55, 3.0, 0.95), m["white"], parent=r)
    fl.cyl("flue", 0.2, h + 1.6, (w / 2 + 0.32, -3.6, (h + 1.6) / 2), m["sheet"], axis="Z", verts=10, parent=r)
    return r


def hall_dock(m):
    """Warehouse 26 x 15 m with a flat roof: loading docks under a canopy, two floors of offices at one end."""
    r = root("far_hall_b")
    w, d, h = 26.0, 15.0, 9.4
    fl.box("plinth", (w + 0.16, d + 0.16, 1.2), (0, 0, 0.6), m["wallc"], parent=r)
    fl.box("walls", (w, d, h - 1.1), (0, 0, 1.1 + (h - 1.1) / 2), m["cladb"], parent=r)
    fl.box("cap", (w + 0.3, d + 0.3, 0.35), (0, 0, h + 0.1), m["dark"], parent=r)
    # dock: platform, four doors with rubber seals, canopy on rods
    x0, n = -11.4, 4
    fl.box("dock", (16.6, 2.0, 1.15), (x0 + 7.3, -d / 2 - 1.0, 0.575), m["wallc"], parent=r)
    for i in range(n):
        x = x0 + 1.1 + i * 4.1
        fl.box(f"seal{i}", (3.3, 0.5, 3.4), (x, -d / 2 - 0.2, 1.15 + 1.7), m["rubber"], parent=r)
        fl.box(f"leaf{i}", (2.6, 0.56, 2.9), (x, -d / 2 - 0.2, 1.15 + 1.45), m["white"], parent=r)
        for k in range(5):
            fl.box(f"lg{i}{k}", (2.6, 0.05, 0.05), (x, -d / 2 - 0.49, 1.6 + k * 0.55), m["dark"], parent=r)
        fl.box(f"buf{i}a", (0.3, 0.25, 0.6), (x - 1.2, -d / 2 - 2.1, 0.8), m["rubber"], parent=r)
        fl.box(f"buf{i}b", (0.3, 0.25, 0.6), (x + 1.2, -d / 2 - 2.1, 0.8), m["rubber"], parent=r)
        rod(f"cr{i}", (x + 2.0, -d / 2, 7.0), (x + 2.0, -d / 2 - 2.8, 5.35), 0.05, m["dark"], r, 5)
    fl.box("canopy", (16.6, 3.0, 0.22), (x0 + 7.3, -d / 2 - 1.5, 5.25), m["sheet"], parent=r)
    # offices
    ox = w / 2 - 3.9
    fl.box("office", (7.6, 0.5, h - 1.4), (ox, -d / 2 - 0.2, 0.2 + (h - 1.4) / 2), m["white"], parent=r)
    for z in (2.0, 5.4):
        windows(m, r, f"o{z}", ox - 3.4, ox + 3.4, -d / 2 - 0.46, z, 4, 1.3, 1.5)
    fl.box("entry", (1.8, 0.62, 2.4), (ox - 2.9, -d / 2 - 0.2, 1.2), m["pane"], parent=r)
    fl.box("porch", (2.8, 1.5, 0.16), (ox - 2.9, -d / 2 - 1.0, 2.75), m["dark"], parent=r)
    windows(m, r, "b", -w / 2 + 1, w / 2 - 1, d / 2 + 0.03, h - 1.4, 9, 2.0, 0.9, side=1)
    # roof plant
    for i, (x, y, sx, sz) in enumerate(((-7, 2, 3.4, 1.5), (0.5, -1.5, 2.2, 1.9), (7.5, 2.5, 4.2, 1.3))):
        fl.box(f"ac{i}", (sx, 2.0, sz), (x, y, h + 0.35 + sz / 2), m["white"], parent=r)
        fl.cyl(f"acf{i}", 0.6, 0.14, (x, y, h + 0.4 + sz), m["dark"], axis="Z", verts=12, parent=r)
    fl.cyl("stack", 0.28, 3.4, (4.2, 4.6, h + 1.9), m["sheet"], axis="Z", verts=10, parent=r)
    # ladder on the side
    for sy in (-0.25, 0.25):
        fl.box(f"ls{sy}", (0.06, 0.05, h - 1.8), (-w / 2 - 0.2, 2 + sy, 2.4 + (h - 1.8) / 2), m["dark"], parent=r)
    for k in range(18):
        fl.box(f"lr{k}", (0.04, 0.5, 0.04), (-w / 2 - 0.2, 2, 2.6 + k * 0.42), m["dark"], parent=r)
    return r


def materials(m):
    m.update({
        "crane": fl.mat("crane", "#4f6b7d", rough=0.5, metal=0.2),
        "pane": fl.mat("pane", "#141b20", rough=0.12, metal=0.0),
        "clad": fl.mat("clad", "#8b8f8e", rough=0.6, metal=0.3),
        "cladb": fl.mat("cladb", "#7a6f5c", rough=0.6, metal=0.2),
        "sheet": fl.mat("sheet", "#5d6466", rough=0.6, metal=0.3),
        "wallc": fl.mat("wallc", "#7d7a74", rough=0.9),
    })
    return m


def builders(m):
    materials(m)
    return [lambda: crane(m, "far_crane", False), lambda: crane(m, "far_crane_up", True), lambda: hall_gable(m), lambda: hall_dock(m)]
