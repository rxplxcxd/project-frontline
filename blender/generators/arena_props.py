"""
Machinery and fittings of the two arenas that no free library has at the right size: the ship's
bridge (consoles, conning stand, chart table), deck winches and windlass, masts, vents and pumps;
the signal box's lever frame, the pallet racks and the road trailer of the rail yard.

Built into props.glb by props.py. Every piece fills the cover box it replaces in the map
(packages/game-core/src/maps/*.ts): what you see is what stops a bullet. The front is -Y (game: +Z).
"""
import math

import fl

PI = math.pi


def root(name):
    return fl.empty("p_" + name)


def rod(name, a, b, r, material, parent, verts=6):
    from mathutils import Vector
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat("Z", "Y").to_euler()
    return fl.cyl(name, r, (b - a).length, tuple((a + b) / 2), material, axis="Z", verts=verts, parent=parent, rot=tuple(q))


def wheel(name, loc, r, material, parent, rot=(0, 0, 0), spokes=5):
    """Valve or steering wheel: rim, spokes and hub, lying flat before `rot`."""
    from mathutils import Euler, Vector
    e = Euler(rot).to_matrix()
    fl.torus(name, r, r * 0.09, loc, material, parent=parent, rot=rot, seg=18, mseg=6)
    for i in range(spokes):
        a = i * 2 * PI / spokes
        rod(f"{name}_s{i}", loc, tuple(Vector(loc) + e @ Vector((math.cos(a) * r, math.sin(a) * r, 0))), r * 0.055, material, parent, 5)
    fl.sphere(f"{name}_h", r * 0.17, loc, material, segs=8, rings=5, parent=parent)


# --------------------------------------------------------------------------- bridge of the ship

def console(m, name, kind):
    """2 m of bridge console, 1 m deep, 1.1 m high, low enough to look over. Kinds: a = two radar and
    chart screens, b = engine telegraph, thruster levers and gauges."""
    r = root(name)
    fl.box("kick", (1.98, 0.7, 0.12), (0, 0.08, 0.06), m["dark"], parent=r)
    fl.box("body", (1.985, 0.72, 0.62), (0, 0.13, 0.43), m["steel"], bevel=0.012, parent=r)
    for i in range(3):
        fl.box(f"door{i}", (0.62, 0.02, 0.52), (-0.66 + i * 0.66, -0.235, 0.43), m["steel"], bevel=0.008, parent=r)
        fl.box(f"grip{i}", (0.14, 0.025, 0.022), (-0.5 + i * 0.66, -0.25, 0.62), m["dark"], parent=r)
    # desk edge with a wooden handrail
    fl.box("desk", (1.99, 0.42, 0.05), (0, -0.28, 0.765), m["dark"], bevel=0.01, parent=r)
    fl.cyl("rail", 0.022, 1.96, (0, -0.475, 0.8), m["wood"], axis="X", verts=10, parent=r)
    # sloping panel and hood
    tilt = 0.46
    fl.box("panel", (1.99, 0.62, 0.04), (0, 0.16, 0.92), m["steel"], bevel=0.006, parent=r, rot=(tilt, 0, 0))
    fl.box("back", (1.985, 0.06, 1.02), (0, 0.465, 0.55), m["steel"], bevel=0.008, parent=r)
    fl.box("hood", (1.99, 0.17, 0.035), (0, 0.41, 1.085), m["dark"], bevel=0.008, parent=r)
    for sx in (-0.98, 0.98):  # end plates under the slope
        fl.box(f"end{sx}", (0.02, 0.5, 0.2), (sx, 0.2, 0.8), m["steel"], parent=r)
        fl.box(f"endb{sx}", (0.02, 0.22, 0.22), (sx, 0.34, 0.97), m["steel"], parent=r)
    up = lambda x, v, h: (x, 0.16 + v * math.cos(tilt) - h * math.sin(tilt), 0.92 + v * math.sin(tilt) + h * math.cos(tilt))  # noqa: E731
    rt = (tilt, 0, 0)
    if kind == "a":
        for sx in (-0.52, 0.52):
            fl.box(f"bezel{sx}", (0.78, 0.44, 0.02), up(sx, 0.05, 0.025), m["dark"], bevel=0.008, parent=r, rot=rt)
            fl.box(f"screen{sx}", (0.68, 0.36, 0.006), up(sx, 0.05, 0.037), m["screen"], parent=r, rot=rt)
            fl.box(f"keys{sx}", (0.42, 0.14, 0.018), (sx - 0.06, -0.28, 0.8), m["dark"], bevel=0.004, parent=r)
            for i in range(3):
                for j in range(8):
                    fl.box(f"k{sx}{i}{j}", (0.04, 0.03, 0.012), (sx - 0.24 + j * 0.05, -0.32 + i * 0.04, 0.812), m["plastic"], parent=r)
            fl.sphere(f"ball{sx}", 0.032, (sx + 0.25, -0.28, 0.795), m["red"], segs=10, rings=6, parent=r)
            for i in range(7):
                fl.cyl(f"knob{sx}{i}", 0.014, 0.02, up(sx - 0.3 + i * 0.1, -0.24, 0.03), m["plastic" if i % 3 else "orange"], axis="Z", verts=8, parent=r, rot=rt)
    else:
        for sx in (-0.16, 0.16):
            fl.box(f"quad{sx}", (0.22, 0.34, 0.09), (sx, -0.26, 0.82), m["dark"], bevel=0.02, segments=2, parent=r)
            fl.box(f"slot{sx}", (0.03, 0.27, 0.006), (sx, -0.26, 0.868), m["plastic"], parent=r)
            rod(f"lever{sx}", (sx, -0.26, 0.86), (sx, -0.2 - sx * 0.35, 1.0), 0.011, m["tag"], r, 8)
            fl.sphere(f"grip{sx}", 0.03, (sx, -0.2 - sx * 0.35, 1.02), m["red" if sx > 0 else "green"], segs=10, rings=6, parent=r)
        for i in range(6):
            x = -0.78 + i * 0.312
            fl.cyl(f"gr{i}", 0.105, 0.03, up(x, 0.13, 0.03), m["dark"], axis="Z", verts=20, parent=r, rot=rt)
            fl.cyl(f"gf{i}", 0.09, 0.008, up(x, 0.13, 0.047), m["white"], axis="Z", verts=20, parent=r, rot=rt)
            fl.box(f"gn{i}", (0.008, 0.075, 0.004), up(x + 0.02, 0.15, 0.053), m["red"], parent=r, rot=(tilt, 0, 0.5 - i * 0.35))
        for j in range(2):
            for i in range(16):
                c = m[("green", "plastic", "orange", "plastic", "red", "plastic", "plastic", "blue")[(i * 5 + j * 3) % 8]]
                fl.box(f"b{j}{i}", (0.045, 0.035, 0.018), up(-0.84 + i * 0.112, -0.1 - j * 0.08, 0.028), c, bevel=0.004, parent=r, rot=rt)
        fl.box("phone", (0.075, 0.24, 0.05), (0.72, -0.27, 0.815), m["dark"], bevel=0.015, segments=2, parent=r)
        fl.box("horn", (0.05, 0.05, 0.06), (0.72, -0.36, 0.84), m["dark"], bevel=0.015, parent=r)
    return r


def helm(m):
    """Conning stand, 1.2 x 1.2 x 1.0 m: a steering column between two wings on a raised plate."""
    r = root("helm")
    fl.box("plate", (1.2, 1.2, 0.05), (0, 0, 0.025), m["dark"], bevel=0.008, parent=r)
    fl.box("front", (1.16, 0.42, 0.84), (0, 0.37, 0.46), m["steel"], bevel=0.02, segments=2, parent=r)
    for sx in (-1, 1):
        fl.box(f"wing{sx}", (0.26, 0.82, 0.8), (sx * 0.45, -0.17, 0.45), m["steel"], bevel=0.02, segments=2, parent=r)
        fl.box(f"top{sx}", (0.28, 0.84, 0.035), (sx * 0.45, -0.17, 0.866), m["wood"], bevel=0.01, parent=r)
        for i in range(5):
            fl.box(f"btn{sx}{i}", (0.05, 0.04, 0.02), (sx * 0.45, -0.45 + i * 0.09, 0.89), m[("red", "green", "plastic", "orange", "plastic")[i]], bevel=0.004, parent=r)
    fl.box("desk", (1.18, 0.44, 0.05), (0, 0.36, 0.9), m["dark"], bevel=0.01, parent=r)
    # compass repeater, rudder indicator
    fl.cyl("binnacle", 0.13, 0.09, (0, 0.38, 0.96), m["dark"], axis="Z", verts=20, parent=r, bevel=0.012)
    fl.cyl("card", 0.105, 0.01, (0, 0.38, 1.0), m["white"], axis="Z", verts=20, parent=r)
    fl.box("needle", (0.012, 0.17, 0.004), (0, 0.38, 1.007), m["red"], parent=r, rot=(0, 0, 0.6))
    for sx in (-0.34, 0.34):
        fl.box(f"ind{sx}", (0.26, 0.14, 0.02), (sx, 0.32, 0.935), m["screen"], parent=r, rot=(0.25, 0, 0))
    # wheel
    fl.cyl("shaft", 0.03, 0.22, (0, 0.08, 0.8), m["tag"], axis="Y", verts=10, parent=r)
    wheel("wheel", (0, -0.03, 0.8), 0.19, m["wood"], r, rot=(PI / 2, 0, 0), spokes=6)
    return r


def chart_table(m):
    """2.4 x 1.4 x 0.9 m plan chest with a chart, dividers, a lamp and rolled charts."""
    r = root("chart_table")
    fl.box("plinth", (2.3, 1.28, 0.08), (0, 0, 0.04), m["dark"], parent=r)
    fl.box("body", (2.34, 1.32, 0.76), (0, 0, 0.45), m["wood"], bevel=0.01, parent=r)
    fl.box("top", (2.4, 1.4, 0.045), (0, 0, 0.852), m["wood"], bevel=0.01, parent=r)
    for sy, w in ((-0.69, 2.4), (0.69, 2.4)):
        fl.box(f"lip{sy}", (w, 0.025, 0.05), (0, sy, 0.885), m["wood"], bevel=0.005, parent=r)
    for sx in (-1.19, 1.19):
        fl.box(f"lipx{sx}", (0.025, 1.36, 0.05), (sx, 0, 0.885), m["wood"], bevel=0.005, parent=r)
    for s in (-1, 1):
        for c in (-0.585, 0.585):
            for i in range(6):
                fl.box(f"dr{s}{c}{i}", (1.12, 0.018, 0.108), (c, s * 0.665, 0.15 + i * 0.12), m["wood"], bevel=0.006, parent=r)
                for k in (-0.34, 0.34):
                    fl.box(f"pull{s}{c}{i}{k}", (0.11, 0.022, 0.03), (c + k, s * 0.68, 0.15 + i * 0.12), m["tag"], bevel=0.005, parent=r)
    fl.box("chart", (1.25, 0.86, 0.004), (-0.3, -0.05, 0.878), m["white"], parent=r, rot=(0, 0, 0.05))
    for i in range(7):
        fl.box(f"mer{i}", (0.005, 0.82, 0.001), (-0.85 + i * 0.185, -0.05, 0.8808), m["blue"], parent=r, rot=(0, 0, 0.05))
    for i in range(5):
        fl.box(f"par{i}", (1.2, 0.005, 0.001), (-0.3, -0.37 + i * 0.165, 0.8809), m["blue"], parent=r, rot=(0, 0, 0.05))
    for i, (x, y, w, d, a) in enumerate(((-0.62, 0.2, 0.36, 0.2, 0.4), (-0.45, 0.28, 0.24, 0.12, -0.3), (0.05, -0.28, 0.3, 0.16, 0.8))):
        fl.box(f"land{i}", (w, d, 0.0012), (x, y, 0.881), m["green"], bevel=0.0, parent=r, rot=(0, 0, a))
    for k in (0, 0.05):
        fl.box(f"ruler{k}", (0.46, 0.035, 0.008), (-0.2 + k, -0.1 + k * 1.6, 0.886), m["dark"], parent=r, rot=(0, 0, 0.7))
    for i in range(4):
        fl.cyl(f"roll{i}", 0.032, 0.95, (0.72 + (i % 2) * 0.07 + (i // 2) * 0.035, 0.05, 0.908 + (i // 2) * 0.058), m["white"], axis="Y", verts=10, parent=r)
    rod("larm", (0.98, 0.6, 0.87), (0.7, 0.42, 1.28), 0.012, m["dark"], r, 8)
    fl.cyl("lhead", 0.03, 0.14, (0.66, 0.37, 1.26), m["dark"], axis="Z", verts=14, parent=r, r2=0.09, rot=(PI, 0, 0))
    fl.cyl("lfoot", 0.07, 0.02, (0.98, 0.6, 0.885), m["dark"], axis="Z", verts=14, parent=r)
    return r


# --------------------------------------------------------------------------- deck machinery

def winch(m, name, w, d, h, chain=False):
    """Mooring winch (or anchor windlass with `chain`), drum along X, filling w x d x h."""
    r = root(name)
    y = m["steel"]
    fl.box("bed", (w, d * 0.98, 0.12), (0, 0, 0.06), y, bevel=0.015, parent=r)
    for sy in (-1, 1):
        fl.box(f"beam{sy}", (w, 0.12, 0.1), (0, sy * d * 0.36, 0.16), y, bevel=0.01, parent=r)
    cz, R = 0.2 + (h - 0.2) * 0.5, (h - 0.24) * 0.5
    gear = w * 0.27
    x0, x1 = -w / 2 + 0.05, w / 2 - gear - 0.02   # drum side, gear side
    head = 0.3 if w > 1.8 else 0.0
    # cheeks
    for x in (x0 + head + 0.03, x1 - 0.03):
        fl.cyl(f"cheek{x:.2f}", R * 0.97, 0.05, (x, 0, cz), m["orange"], axis="X", verts=28, parent=r, bevel=0.008)
        fl.box(f"stand{x:.2f}", (0.09, d * 0.62, cz), (x + (0.07 if x > 0 else -0.07), 0, cz / 2 + 0.05), y, bevel=0.01, parent=r)
        fl.cyl(f"bear{x:.2f}", 0.13, 0.13, (x + (0.07 if x > 0 else -0.07), 0, cz + 0.02), m["dark"], axis="X", verts=16, parent=r, bevel=0.01)
    a, b = x0 + head + 0.06, x1 - 0.06
    if chain:
        mid = (a + b) / 2
        fl.cyl("gypsy", R * 0.72, 0.34, (mid, 0, cz), m["dark"], axis="X", verts=10, parent=r, bevel=0.03, smooth=False)
        for sx in (-0.2, 0.2):
            fl.cyl(f"gflange{sx}", R * 0.86, 0.06, (mid + sx, 0, cz), m["dark"], axis="X", verts=20, parent=r, bevel=0.01)
        fl.cyl("shaftc", 0.09, b - a + 0.1, (mid, 0, cz), m["tag"], axis="X", verts=12, parent=r)
        # chain over the gypsy, down to its pipe and forward to the stopper
        n = 22
        for i in range(n):
            t = i / (n - 1)
            if t < 0.62:
                an = PI * 0.95 - t / 0.62 * PI * 0.95
                p = (mid, -math.cos(an) * (R * 0.8), cz + math.sin(an) * (R * 0.8))
                ax = an
            else:
                k = (t - 0.62) / 0.38
                p = (mid, -R * 0.8 - (k * (d / 2 - R * 0.8)) * 0.98, cz - k * (cz - 0.2))
                ax = 0.6
            fl.torus(f"link{i}", 0.066, 0.02, p, m["rust"], parent=r, rot=(ax, PI / 2 if i % 2 else 0, 0), seg=10, mseg=5)
        fl.cyl("pipe", 0.17, 0.16, (mid, d * 0.36, 0.16), m["dark"], axis="Z", verts=16, parent=r)
        fl.box("stopper", (0.36, 0.2, 0.26), (mid, -d * 0.43, 0.22), m["orange"], bevel=0.02, parent=r)
    else:
        turns = max(5, int((b - a) / 0.075))
        st = (b - a) / turns
        rings = [(i * st + k * st, R * (0.6 + g), R * (0.6 + g)) for i in range(turns) for k, g in ((0.0, 0.0), (0.22, 0.075), (0.5, 0.1), (0.78, 0.075))]
        fl.loft("rope", rings + [(b - a, R * 0.6, R * 0.6)], m["rope"], verts=20, parent=r, loc=(a, 0, cz)).rotation_euler = (0, PI / 2, 0)
        rod("lead", ((a + b) / 2 + 0.08, -R * 0.2, cz + R * 0.6), ((a + b) / 2 - 0.02, -d * 0.48, 0.16), 0.032, m["rope"], r, 8)
    if head:
        fl.cyl("warp", R * 0.42, head, (x0 + head / 2, 0, cz), m["tag"], axis="X", verts=18, parent=r, r2=R * 0.32)
        fl.cyl("warpf", R * 0.55, 0.035, (x0 + 0.02, 0, cz), m["tag"], axis="X", verts=18, parent=r)
    # gear box, motor with fins, brake wheel
    gx = w / 2 - gear / 2
    fl.box("gear", (gear * 0.86, d * 0.62, h * 0.72), (gx, 0, 0.14 + h * 0.36), y, bevel=0.05, segments=2, parent=r)
    for i in range(8):
        a2 = i * PI / 4
        fl.cyl(f"gb{i}", 0.016, 0.03, (gx + gear * 0.44, math.cos(a2) * d * 0.2, 0.14 + h * 0.36 + math.sin(a2) * h * 0.24), m["dark"], axis="X", verts=6, parent=r, smooth=False)
    fl.cyl("motor", min(0.2, h * 0.17), d * 0.3, (gx, d * 0.32, h * 0.66), m["blue"], axis="Y", verts=18, parent=r, bevel=0.015)
    for i in range(6):
        fl.cyl(f"fin{i}", min(0.215, h * 0.182), 0.012, (gx, d * 0.2 + i * d * 0.045, h * 0.66), m["blue"], axis="Y", verts=18, parent=r)
    rod("bstem", (gx - gear * 0.2, -d * 0.3, h * 0.5), (gx - gear * 0.2, -d * 0.4, h * 0.86), 0.016, m["dark"], r, 8)
    wheel("brake", (gx - gear * 0.2, -d * 0.4, h * 0.88), 0.13, m["red"], r, rot=(0.35, 0, 0), spokes=4)
    fl.box("ctrl", (0.2, 0.12, 0.3), (gx + gear * 0.18, -d * 0.36, h * 0.6), m["dark"], bevel=0.012, parent=r)
    for i, c in enumerate(("green", "red")):
        fl.cyl(f"cb{i}", 0.02, 0.02, (gx + gear * 0.18 - 0.04 + i * 0.08, -d * 0.36 - 0.065, h * 0.64), m[c], axis="Y", verts=10, parent=r)
    # lifting eyes and drain
    for sx in (-1, 1):
        for sy in (-1, 1):
            fl.torus(f"eye{sx}{sy}", 0.035, 0.01, (sx * (w / 2 - 0.08), sy * (d / 2 - 0.08), 0.15), m["dark"], parent=r, rot=(PI / 2, 0, 0), seg=10, mseg=5)
    return r


def pump(m):
    """Bilge and ballast pump on its skid, 2.2 x 1.4 x 1.2 m: motor, coupling guard, volute, pipework."""
    r = root("pump")
    fl.box("skid", (2.2, 1.4, 0.05), (0, 0, 0.1), m["dark"], parent=r)
    for sy in (-0.62, 0.62):
        fl.box(f"i{sy}", (2.2, 0.12, 0.12), (0, sy, 0.06), m["steel"], bevel=0.01, parent=r)
    fl.box("ped", (1.0, 0.5, 0.26), (0.5, 0, 0.25), m["steel"], bevel=0.01, parent=r)
    fl.cyl("motor", 0.28, 0.86, (0.55, 0, 0.66), m["blue"], axis="X", verts=24, parent=r, bevel=0.02)
    for i in range(14):
        a = i * 2 * PI / 14
        fl.box(f"fin{i}", (0.7, 0.012, 0.05), (0.53, math.cos(a) * 0.295, 0.66 + math.sin(a) * 0.295), m["blue"], parent=r, rot=(a - PI / 2, 0, 0))
    fl.cyl("fan", 0.27, 0.12, (1.03, 0, 0.66), m["dark"], axis="X", verts=24, parent=r, bevel=0.03)
    fl.box("tbox", (0.24, 0.2, 0.14), (0.5, 0, 0.98), m["dark"], bevel=0.015, parent=r)
    fl.cyl("guard", 0.13, 0.34, (-0.02, 0, 0.62), m["yellow"], axis="X", verts=16, parent=r)
    # volute, suction to the front, discharge upwards
    fl.cyl("volute", 0.36, 0.26, (-0.36, 0, 0.6), m["green"], axis="X", verts=26, parent=r, bevel=0.05)
    fl.box("vfoot", (0.24, 0.5, 0.24), (-0.36, 0, 0.24), m["green"], bevel=0.02, parent=r)
    pipes = [((-0.5, 0, 0.6), (-0.86, 0, 0.6)), ((-0.86, 0, 0.6), (-0.86, -0.68, 0.6)), ((-0.36, 0.26, 0.7), (-0.36, 0.26, 1.16)), ((-0.36, 0.26, 1.1), (0.9, 0.52, 1.1))]
    for i, (a, b) in enumerate(pipes):
        rod(f"pipe{i}", a, b, 0.105, m["steel"], r, 16)
    fl.sphere("el0", 0.112, (-0.86, 0, 0.6), m["steel"], segs=14, rings=8, parent=r)
    fl.sphere("el1", 0.112, (-0.36, 0.26, 1.1), m["steel"], segs=14, rings=8, parent=r)
    for i, (p, ax) in enumerate((((-0.55, 0, 0.6), "X"), ((-0.86, -0.3, 0.6), "Y"), ((-0.86, -0.66, 0.6), "Y"), ((-0.36, 0.26, 0.86), "Z"))):
        for k in (-0.022, 0.022):
            q = (p[0] + (k if ax == "X" else 0), p[1] + (k if ax == "Y" else 0), p[2] + (k if ax == "Z" else 0))
            fl.cyl(f"fl{i}{k}", 0.165, 0.032, q, m["steel"], axis=ax, verts=18, parent=r)
        for j in range(6):
            a = j * PI / 3
            c, s = math.cos(a) * 0.135, math.sin(a) * 0.135
            q = {"X": (p[0], p[1] + c, p[2] + s), "Y": (p[0] + c, p[1], p[2] + s), "Z": (p[0] + c, p[1] + s, p[2])}[ax]
            fl.cyl(f"bo{i}{j}", 0.014, 0.12, q, m["dark"], axis=ax, verts=6, parent=r, smooth=False)
    fl.cyl("bonnet", 0.09, 0.2, (-0.86, -0.48, 0.76), m["green"], axis="Z", verts=14, parent=r)
    fl.cyl("stem", 0.016, 0.2, (-0.86, -0.48, 0.94), m["tag"], axis="Z", verts=8, parent=r)
    wheel("valve", (-0.86, -0.48, 1.03), 0.14, m["red"], r)
    # gauges on a stand
    fl.box("gpost", (0.05, 0.05, 0.95), (0.05, -0.6, 0.6), m["steel"], parent=r)
    fl.box("gplate", (0.44, 0.03, 0.26), (0.05, -0.63, 1.03), m["steel"], bevel=0.008, parent=r)
    for sx in (-0.1, 0.1):
        fl.cyl(f"g{sx}", 0.075, 0.03, (0.05 + sx, -0.655, 1.04), m["dark"], axis="Y", verts=16, parent=r)
        fl.cyl(f"gf{sx}", 0.062, 0.006, (0.05 + sx, -0.673, 1.04), m["white"], axis="Y", verts=16, parent=r)
        fl.box(f"gn{sx}", (0.006, 0.004, 0.05), (0.05 + sx, -0.678, 1.055), m["red"], parent=r, rot=(0, 0.6 + sx * 4, 0))
    return r


def vent_house(m):
    """Hold ventilation housing against the bulwark, 2.4 x 1.2 x 1.3 m, with two mushroom vents."""
    r = root("vent_house")
    fl.box("coaming", (2.4, 1.2, 0.14), (0, 0, 0.07), m["dark"], bevel=0.01, parent=r)
    fl.box("body", (2.3, 1.1, 0.8), (0, 0, 0.52), m["steel"], bevel=0.02, segments=2, parent=r)
    for sy in (-1, 1):
        for sx in (-0.57, 0.57):
            fl.box(f"fr{sx}{sy}", (0.98, 0.04, 0.56), (sx, sy * 0.555, 0.52), m["steel"], bevel=0.008, parent=r)
            for i in range(6):
                fl.box(f"lv{sx}{sy}{i}", (0.9, 0.05, 0.07), (sx, sy * 0.575, 0.31 + i * 0.085), m["steel"], parent=r, rot=(sy * 0.65, 0, 0))
    fl.box("lid", (2.38, 1.18, 0.05), (0, 0, 0.94), m["steel"], bevel=0.012, parent=r)
    for sx in (-0.6, 0.6):
        fl.cyl(f"neck{sx}", 0.24, 0.2, (sx, 0, 1.04), m["steel"], axis="Z", verts=20, parent=r)
        fl.loft(f"cap{sx}", [(0, 0.42, 0.42), (0.05, 0.43, 0.43), (0.13, 0.34, 0.34), (0.18, 0.12, 0.12)], m["orange"], verts=24, parent=r, loc=(sx, 0, 1.12))
    wheel("damper", (0, -0.62, 0.62), 0.13, m["red"], r, rot=(PI / 2, 0, 0), spokes=5)
    fl.cyl("dstem", 0.02, 0.1, (0, -0.58, 0.62), m["dark"], axis="Y", verts=8, parent=r)
    return r


def mast(m, name, h, radar=True):
    """Tapered steel mast of height h: ladder, crosstree with lamps and aerials, two radar scanners."""
    r = root(name)
    R = 0.3 if h > 8 else 0.2
    fl.cyl("foot", R * 1.6, 0.06, (0, 0, 0.03), m["dark"], axis="Z", verts=20, parent=r)
    for i in range(6):
        a = i * PI / 3
        fl.box(f"gus{i}", (R * 0.7, 0.025, 0.4), (math.cos(a) * R * 1.2, math.sin(a) * R * 1.2, 0.22), m["white"], parent=r, rot=(0, 0, a))
    fl.cyl("pole", R, h, (0, 0, h / 2), m["white"], axis="Z", verts=20, parent=r, r2=R * 0.55)
    for z in (h * 0.58, h * 0.86):
        w = 2.6 if z < h * 0.7 else 1.7
        fl.cyl(f"yard{z:.1f}", 0.05, w, (0, 0, z), m["white"], axis="X", verts=10, parent=r)
        for sx in (-1, 1):
            rod(f"stay{z:.1f}{sx}", (sx * w * 0.46, 0, z), (sx * R * 0.7, 0, z - 0.6), 0.022, m["white"], r)
            fl.cyl(f"lamp{z:.1f}{sx}", 0.06, 0.13, (sx * w * 0.46, 0, z + 0.12), m["dark"], axis="Z", verts=10, parent=r)
    fl.box("plat", (1.1, 1.3, 0.05), (0, -0.45, h * 0.66), m["dark"], parent=r)
    for i in range(4):
        x = -0.52 if i % 2 else 0.52
        y = -1.05 if i < 2 else 0.1
        fl.cyl(f"ps{i}", 0.018, 0.9, (x, y, h * 0.66 + 0.45), m["white"], axis="Z", verts=6, parent=r)
    for z in (0.45, 0.9):
        rod(f"pr{z}", (-0.52, -1.05, h * 0.66 + z), (0.52, -1.05, h * 0.66 + z), 0.016, m["white"], r)
        for x in (-0.52, 0.52):
            rod(f"ps{z}{x}", (x, -1.05, h * 0.66 + z), (x, 0.1, h * 0.66 + z), 0.016, m["white"], r)
    if radar:
        for k, (y, z, w, a) in enumerate(((-0.55, h * 0.66 + 0.1, 2.0, 0.5), (0, h, 1.5, -0.7))):
            fl.cyl(f"rp{k}", 0.13, 0.3, (0, y, z + 0.15), m["white"], axis="Z", verts=16, parent=r, bevel=0.02)
            fl.box(f"rs{k}", (w, 0.12, 0.16), (0, y, z + 0.4), m["white"], bevel=0.03, segments=2, parent=r, rot=(0, 0, a))
    for i, (x, z, l) in enumerate(((-0.8, h * 0.86, 1.5), (0.6, h * 0.86, 2.0), (1.15, h * 0.58, 1.6))):
        fl.cyl(f"whip{i}", 0.012, l, (x, 0, z + l / 2), m["dark"], axis="Z", verts=5, parent=r, r2=0.005)
    fl.sphere("dome", 0.22, (-1.1, 0, h * 0.58 + 0.24), m["white"], segs=14, rings=8, parent=r)
    # ladder up the back
    for sx in (-0.17, 0.17):
        rod(f"lst{sx}", (sx, R + 0.16, 0.3), (sx, R * 0.62 + 0.16, h * 0.84), 0.016, m["steel"], r)
    n = int(h * 0.8 / 0.32)
    for i in range(n):
        t = i / n
        y = R + 0.16 - R * 0.38 * t
        rod(f"rung{i}", (-0.17, y, 0.45 + t * h * 0.8), (0.17, y, 0.45 + t * h * 0.8), 0.011, m["steel"], r, 5)
    return r


# --------------------------------------------------------------------------- rail yard

def frame_lever(m, name, colour):
    """One lever of the frame that can be pulled, beside the still ones: origin where it turns, the way it stands at rest."""
    r = root(name)
    fl.box("blade", (0.026, 0.044, 0.7), (0, 0, 0.33), m[colour], bevel=0.007, segments=2, parent=r)
    fl.box("neck", (0.022, 0.032, 0.07), (0, 0, 0.705), m["dark"], bevel=0.006, segments=2, parent=r)
    rod("handle", (0, 0, 0.7), (0, 0, 0.94), 0.0155, m["tag"], r, 14)
    fl.sphere("knob", 0.0185, (0, 0, 0.945), m["tag"], segs=14, rings=8, parent=r)
    # the plate with its number, screwed to the front
    fl.box("plate", (0.05, 0.006, 0.07), (0, -0.0255, 0.52), m["white"], bevel=0.003, parent=r)
    for z in (0.495, 0.545):
        fl.cyl(f"screw{z}", 0.004, 0.004, (0, -0.030, z), m["steel"], axis="Y", verts=8, parent=r)
    # the rod from the catch down to the bolt that holds it
    rod("pull", (0, -0.034, 0.06), (0, -0.034, 0.66), 0.0055, m["tag"], r, 8)
    for z in (0.12, 0.4):
        fl.box(f"eye{z}", (0.018, 0.018, 0.022), (0, -0.030, z), m["dark"], bevel=0.003, parent=r)
    return r


def lever_catch(m):
    """What one squeezes to the handle before the lever comes free: origin where it turns."""
    r = root("lever_catch")
    fl.box("lug", (0.02, 0.026, 0.03), (0, 0.006, 0), m["dark"], bevel=0.004, parent=r)
    rod("grip", (0, 0, 0), (0, -0.026, 0.05), 0.0065, m["tag"], r, 10)
    rod("grip2", (0, -0.026, 0.05), (0, -0.026, 0.21), 0.0065, m["tag"], r, 10)
    fl.sphere("end", 0.009, (0, -0.026, 0.212), m["tag"], segs=10, rings=6, parent=r)
    return r


def lever_frame(m):
    """The signal box's lever frame, 4.2 x 0.6 x 0.9 m, levers a little taller."""
    r = root("lever_frame")
    fl.box("base", (4.2, 0.6, 0.16), (0, 0, 0.08), m["dark"], bevel=0.012, parent=r)
    fl.box("case", (4.16, 0.46, 0.52), (0, 0.05, 0.42), m["green"], bevel=0.015, parent=r)
    # the curved quadrant the levers run in
    fl.loft("quad", [(-2.08, 0.27, 0.2), (2.08, 0.27, 0.2)], m["steel"], verts=20, parent=r, loc=(0, 0.02, 0.68)).rotation_euler = (0, PI / 2, 0)
    cols = ["red", "red", "blue", "steel", "red", "yellow", "steel", "blue", "blue", "red", "white", "white", "steel", "red", "yellow", "red", "steel", "blue", "white", "red", "steel", "yellow", "red", "blue", "steel", "red"]
    thrown = {3, 9, 10, 17, 20}
    for i, c in enumerate(cols):
        # (two are models of their own, `frame_lever`: the points, and the signal that asks for a train)
        if i in (9, 16):
            fl.box(f"num{i}", (0.07, 0.012, 0.055), (-1.95 + i * 0.156, -0.185, 0.56), m["white"], bevel=0.004, parent=r)
            continue
        x = -1.95 + i * 0.156
        s = 0.32 if i in thrown else -0.16
        a, b = (x, 0.02, 0.62), (x, 0.02 - math.sin(s) * 0.78, 0.62 + math.cos(s) * 0.74)
        rod(f"lev{i}", a, b, 0.017, m[c], r, 8)
        e = (x, b[1] - math.sin(s) * 0.14, b[2] + math.cos(s) * 0.14)
        rod(f"hnd{i}", b, e, 0.013, m["tag"], r, 8)
        rod(f"lat{i}", (x, b[1] - 0.045, b[2] - 0.14), (x, e[1] - 0.05, e[2] - 0.03), 0.007, m["tag"], r, 5)
        fl.box(f"num{i}", (0.07, 0.012, 0.055), (x, -0.185, 0.56), m["white"], bevel=0.004, parent=r)
    # block shelf behind with instruments and bells
    # it hangs from the ceiling above the windows, so that it never hides what is outside
    for x in (-1.9, -0.63, 0.63, 1.9):
        rod(f"sp{x}", (x, 0.3, 2.3), (x, 0.3, 2.96), 0.014, m["dark"], r)
    fl.box("shelf", (4.1, 0.2, 0.03), (0, 0.22, 2.3), m["wood"], bevel=0.006, parent=r)
    for i, x in enumerate((-1.5, -0.75, 0.05, 0.8, 1.5)):
        fl.box(f"inst{i}", (0.28, 0.16, 0.36), (x, 0.22, 2.495), m["wood"], bevel=0.02, segments=2, parent=r)
        fl.cyl(f"dial{i}", 0.09, 0.012, (x, 0.135, 2.54), m["white"], axis="Y", verts=18, parent=r)
        fl.box(f"ndl{i}", (0.01, 0.006, 0.1), (x, 0.127, 2.555), m["dark"], parent=r, rot=(0, (-0.6, 0, 0.6, 0, -0.6)[i], 0))
        fl.sphere(f"bell{i}", 0.05, (x + 0.24, 0.2, 2.36), m["tag"], segs=12, rings=7, parent=r)
    return r


def rack_bay(m):
    """One 3 m bay of pallet racking: two lattice frames, three pairs of beams, boards on the middle one."""
    r = root("rack_bay")
    for sx in (-1.5, 1.5):
        for sy in (-0.56, 0.56):
            fl.box(f"up{sx}{sy}", (0.09, 0.07, 3.2), (sx, sy, 1.6), m["blue"], bevel=0.006, parent=r)
            fl.box(f"ft{sx}{sy}", (0.16, 0.14, 0.012), (sx, sy, 0.006), m["dark"], parent=r)
        for i in range(5):
            z0, z1 = 0.25 + i * 0.6, 0.85 + i * 0.6
            a, b = (sx, -0.54, z0), (sx, 0.54, z1)
            rod(f"lat{sx}{i}", a if i % 2 else (sx, 0.54, z0), b if i % 2 else (sx, -0.54, z1), 0.015, m["blue"], r)
    for z in (1.65, 3.1):
        for sy in (-0.56, 0.56):
            fl.box(f"beam{z}{sy}", (2.92, 0.05, 0.11), (0, sy, z - 0.055), m["orange"], bevel=0.008, parent=r)
            for sx in (-1.44, 1.44):
                fl.box(f"clip{z}{sy}{sx}", (0.02, 0.07, 0.2), (sx, sy, z - 0.06), m["orange"], parent=r)
        for i in range(9):
            fl.box(f"bd{z}{i}", (0.26, 1.16, 0.022), (-1.3 + i * 0.325, 0, z + 0.011), m["wood"], parent=r)
    fl.box("sign", (0.24, 0.01, 0.16), (-1.0, -0.59, 1.6), m["yellow"], parent=r)
    return r


def road_trailer(m):
    """Running gear and frame of an 11.5 m box trailer: its body is a map box from 1.15 m up.
    Long axis X, king pin at +X."""
    r = root("road_trailer")
    for sy in (-0.45, 0.45):
        fl.box(f"rail{sy}", (11.2, 0.14, 0.3), (0, sy, 0.97), m["dark"], bevel=0.01, parent=r)
    for i in range(15):
        fl.box(f"x{i}", (0.06, 2.36, 0.1), (-5.5 + i * 0.785, 0, 1.09), m["dark"], parent=r)
    for ax in (-4.2, -2.9, -1.6):
        fl.cyl(f"axle{ax}", 0.07, 2.2, (ax, 0, 0.52), m["dark"], axis="Y", verts=12, parent=r)
        for sy in (-1, 1):
            for k in (0, 1):
                y = sy * (1.08 - k * 0.32)
                prof = [(-0.13, 0.3, 0.3), (-0.13, 0.46, 0.46), (-0.1, 0.51, 0.51), (0.1, 0.51, 0.51), (0.13, 0.46, 0.46), (0.13, 0.3, 0.3)]
                fl.loft(f"ty{ax}{sy}{k}", prof, m["rubber"], verts=24, parent=r, loc=(ax, y, 0.52), cap=False).rotation_euler = (PI / 2, 0, 0)
                if k == 0:
                    fl.loft(f"rim{ax}{sy}", [(-0.12, 0.3, 0.3), (-0.11, 0.27, 0.27), (-0.02, 0.2, 0.2), (-0.02, 0.02, 0.02)], m["steel"], verts=20, parent=r, loc=(ax, y, 0.52), cap=False).rotation_euler = (sy * PI / 2, 0, 0)
                    fl.cyl(f"disc{ax}{sy}", 0.3, 0.03, (ax, y, 0.52), m["steel"], axis="Y", verts=20, parent=r)
            fl.cyl(f"hub{ax}{sy}", 0.11, 0.1, (ax, sy * 1.18, 0.52), m["dark"], axis="Y", verts=12, parent=r)
            for j in range(8):
                a = j * PI / 4
                fl.cyl(f"nut{ax}{sy}{j}", 0.014, 0.03, (ax + math.cos(a) * 0.17, sy * 1.17, 0.52 + math.sin(a) * 0.17), m["tag"], axis="Y", verts=6, parent=r, smooth=False)
            fl.box(f"spring{ax}{sy}", (1.0, 0.08, 0.05), (ax, sy * 0.58, 0.68), m["dark"], parent=r)
    for sy in (-1, 1):
        fl.box(f"leg{sy}", (0.12, 0.12, 0.92), (2.6, sy * 0.85, 0.58), m["steel"], bevel=0.008, parent=r)
        fl.box(f"shoe{sy}", (0.3, 0.26, 0.04), (2.6, sy * 0.85, 0.02), m["dark"], parent=r)
        rod(f"brace{sy}", (2.6, sy * 0.85, 0.4), (3.6, sy * 0.5, 0.95), 0.03, m["steel"], r)
        for z in (0.55, 0.85):
            fl.box(f"guard{sy}{z}", (3.1, 0.03, 0.1), (0.75, sy * 1.2, z), m["tag"], bevel=0.008, parent=r)
        for x in (-0.7, 0.75, 2.2):
            fl.box(f"gp{sy}{x}", (0.06, 0.05, 0.6), (x, sy * 1.17, 0.8), m["dark"], parent=r)
        fl.box(f"flap{sy}", (0.02, 0.56, 0.5), (-4.95, sy * 0.95, 0.5), m["rubber"], parent=r)
        for i in range(5):
            fl.box(f"mk{sy}{i}", (0.1, 0.012, 0.05), (-5.2 + i * 2.6, sy * 1.262, 1.21), m["orange"], parent=r)
    rod("cross", (2.6, -0.85, 0.35), (2.6, 0.85, 0.75), 0.022, m["steel"], r)
    fl.cyl("crank", 0.014, 0.3, (2.6, 1.05, 0.8), m["tag"], axis="Y", verts=6, parent=r)
    # rear: under-run bar, lights, doors with their lock rods
    fl.box("bar", (0.1, 2.3, 0.14), (-5.650, 0, 0.6), m["dark"], bevel=0.015, parent=r)
    for sy in (-1, 1):
        fl.box(f"barp{sy}", (0.08, 0.08, 0.5), (-5.590, sy * 0.55, 0.86), m["dark"], parent=r)
        fl.box(f"tail{sy}", (0.05, 0.42, 0.13), (-5.710, sy * 0.95, 0.98), m["red"], bevel=0.01, parent=r)
        fl.box(f"door{sy}", (0.03, 1.18, 2.66), (-5.765, sy * 0.605, 2.55), m["steel"], bevel=0.008, parent=r)
        for y in (0.22, 0.95):
            fl.cyl(f"lr{sy}{y}", 0.017, 2.7, (-5.800, sy * y, 2.55), m["tag"], axis="Z", verts=8, parent=r)
            fl.box(f"lh{sy}{y}", (0.03, 0.26, 0.05), (-5.820, sy * (y - 0.12), 1.9), m["tag"], bevel=0.006, parent=r)
        for z in (1.5, 2.3, 3.1, 3.7):
            fl.box(f"hi{sy}{z}", (0.04, 0.12, 0.07), (-5.780, sy * 1.17, z), m["dark"], parent=r)
    fl.box("plate", (0.012, 0.5, 0.12), (-5.720, 0, 0.98), m["white"], parent=r)
    fl.cyl("spare", 0.3, 0.2, (1.2, 0, 0.62), m["rubber"], axis="Z", verts=20, parent=r)
    fl.box("tank", (0.9, 0.5, 0.5), (0.2, -0.85, 0.62), m["steel"], bevel=0.08, segments=3, parent=r)
    return r


def relay_cabinet(m, name, w, d, h):
    """Trackside relay cabinet on its concrete feet: doors, louvres, rain roof, number plate."""
    r = root(name)
    for sx in (-1, 1):
        fl.box(f"foot{sx}", (0.14, d, 0.12), (sx * (w / 2 - 0.12), 0, 0.06), m["plastic"], bevel=0.01, parent=r)
    fl.box("body", (w * 0.96, d * 0.9, h - 0.2), (0, 0, 0.12 + (h - 0.2) / 2), m["steel"], bevel=0.012, parent=r)
    fl.box("roof", (w, d, 0.05), (0, 0, h - 0.05), m["steel"], bevel=0.015, parent=r, rot=(0.03, 0, 0))
    n = 2 if w > 1 else 1
    dw = w * 0.9 / n
    for i in range(n):
        x = -w * 0.45 + dw * (i + 0.5)
        fl.box(f"door{i}", (dw - 0.03, 0.025, h - 0.32), (x, -d * 0.45 - 0.008, 0.12 + (h - 0.2) / 2), m["steel"], bevel=0.008, parent=r)
        for k in range(4):
            fl.box(f"lv{i}{k}", (dw * 0.5, 0.02, 0.03), (x, -d * 0.45 - 0.024, h - 0.4 + k * 0.05), m["dark"], parent=r, rot=(0.5, 0, 0))
        fl.box(f"grip{i}", (0.03, 0.04, 0.12), (x + dw * 0.4 * (1 if i == 0 else -1) * (1 if n > 1 else 1), -d * 0.45 - 0.03, h * 0.52), m["tag"], bevel=0.005, parent=r)
        for z in (0.3, h - 0.34):
            fl.cyl(f"hin{i}{z}", 0.012, 0.09, (x - dw * 0.47 * (1 if i == 0 else -1), -d * 0.45 - 0.022, z), m["dark"], axis="Z", verts=6, parent=r)
    fl.box("sign", (0.16, 0.008, 0.12), (-w * 0.45 + dw * 0.5, -d * 0.45 - 0.024, h * 0.52), m["yellow"], parent=r)
    fl.cyl("duct", 0.05, 0.12, (w * 0.3, d * 0.3, 0.06), m["dark"], axis="Z", verts=10, parent=r)
    return r


def light_mast(m):
    """15 m yard lighting mast: tapered pole, ladder, head frame with six floodlights."""
    r = root("light_mast")
    fl.cyl("flange", 0.36, 0.05, (0, 0, 0.62), m["dark"], axis="Z", verts=20, parent=r)
    for i in range(8):
        a = i * PI / 4
        fl.cyl(f"bolt{i}", 0.025, 0.12, (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.68), m["dark"], axis="Z", verts=6, parent=r, smooth=False)
    fl.cyl("pole", 0.24, 14.3, (0, 0, 7.75), m["steel"], axis="Z", verts=14, parent=r, r2=0.12)
    fl.box("hatch", (0.16, 0.03, 0.4), (0, -0.235, 1.5), m["dark"], bevel=0.01, parent=r)
    for sy in (-0.35, 0.35):
        fl.cyl(f"bar{sy}", 0.045, 2.6, (0, sy, 14.6), m["steel"], axis="X", verts=8, parent=r)
    fl.box("plat", (1.5, 0.9, 0.04), (0, 0, 14.1), m["dark"], parent=r)
    for x in (-0.95, 0, 0.95):
        for sy in (-1, 1):
            fl.box(f"fl{x}{sy}", (0.62, 0.16, 0.44), (x, sy * 0.52, 14.68), m["dark"], bevel=0.03, segments=2, parent=r, rot=(-sy * 0.75, 0, 0))
            fl.box(f"gl{x}{sy}", (0.54, 0.02, 0.36), (x, sy * 0.58, 14.62), m["glass"], parent=r, rot=(-sy * 0.75, 0, 0))
    for sx in (-0.16, 0.16):
        rod(f"st{sx}", (sx, 0.36, 2.6), (sx, 0.26, 14.1), 0.014, m["steel"], r, 5)
    for i in range(33):
        t = i / 33
        fl.cyl(f"rg{i}", 0.01, 0.32, (0, 0.36 - 0.1 * t, 2.8 + t * 11.3), m["steel"], axis="X", verts=5, parent=r)
    fl.cyl("rod", 0.012, 1.2, (0, 0, 15.5), m["dark"], axis="Z", verts=5, parent=r)
    return r


def builders(m):
    return [
        lambda: console(m, "bridge_console", "a"), lambda: console(m, "bridge_console_b", "b"), lambda: helm(m), lambda: chart_table(m),
        lambda: winch(m, "winch", 1.4, 1.4, 0.9), lambda: winch(m, "winch_large", 2.4, 1.6, 1.4), lambda: winch(m, "windlass", 2.4, 1.6, 1.2, chain=True),
        lambda: pump(m), lambda: vent_house(m), lambda: mast(m, "mast_radar", 4.6), lambda: mast(m, "mast_fore", 12.0, radar=False),
        lambda: lever_frame(m), lambda: frame_lever(m, "frame_lever", "steel"), lambda: frame_lever(m, "frame_lever_red", "red"), lambda: lever_catch(m), lambda: rack_bay(m), lambda: road_trailer(m),
        lambda: relay_cabinet(m, "relay_cabinet", 1.6, 0.8, 1.2), lambda: relay_cabinet(m, "relay_small", 0.6, 0.6, 1.0), lambda: light_mast(m),
    ]
