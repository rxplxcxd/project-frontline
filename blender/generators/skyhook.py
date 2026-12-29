"""
Meridian One (packages/game-core/src/maps/skyhook.ts): what no library has.

    /home/user/.venv-blender/bin/python blender/generators/skyhook.py [out.glb]

  hoist_cage     the lift on the mast: 3 m along x, 2.4 m deep, open to -z; hoist_mast (from 9 m below to 16 m above its origin), hoist_gate (portal)
  gondola_*      red and blue: 4.5 m along z, open to +x; yellow: 4.5 m along x, open at both ends; gondola_davit (reaches out to +z)
  gate_*         gates of mesh along x: 2.0, 2.7 and 3.4 m
  scaffold_bay, gallery_bay   4.4 m of what stands outside to the south, over the whole height; bridge_bay (5.4 m), duct_trays (8 m)
  safety_net     4.4 x 6.4 m, the building at +x
  rebar_head, board_stack, work_light, call_box, tower_crane, banner_frame, hidden_bar, reel_table, helmet_cash, planter_green
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import bpy  # noqa: E402
import fl  # noqa: E402

fl.reset()
from shapes import *  # noqa: E402,F403
from shapes import M, box, disc, finish, materials, mesh, painted, root, tube, upright  # noqa: E402
import random  # noqa: E402

fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))  # noqa: F405
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/skyhook.glb")
materials(painted())
m_ = lambda n, c, **k: fl.mat("sk" + n, c, **k)
materials({
    "yel": m_("yel", "#c99a17", rough=0.5), "red": m_("red", "#9c2a1e", rough=0.45), "blue": m_("blue", "#2a5a86", rough=0.45), "galv": m_("galv", "#9aa09f", rough=0.45, metal=0.85), "galvd": m_("galvd", "#5f6463", rough=0.5, metal=0.85),
    "black": m_("black", "#17191b", rough=0.65), "rope": m_("rope", "#3b3e40", rough=0.5, metal=0.7), "plank": m_("plank", "#a58457", rough=0.9), "plank2": m_("plank2", "#8a6b43", rough=0.92), "ply": m_("ply", "#b58e55", rough=0.85),
    "net": m_("net", "#d07a22", rough=0.9), "rust": m_("rust", "#7a4a2f", rough=0.9, metal=0.3), "lamp": m_("lamp", "#fff1cf", emission="#ffe6b0", emission_strength=6), "amber": m_("amber", "#8a5410", emission="#ff9a20", emission_strength=1.2),
    "grn": m_("grn", "#1e6b3c", emission="#38d878", emission_strength=1.6), "alu": m_("alu", "#b5b9ba", rough=0.35, metal=0.9), "hazard": m_("hazard", "#c79a1e", rough=0.6), "grey": m_("grey", "#565b5e", rough=0.7),
    "white": m_("white", "#d9d8d0", rough=0.6), "conc": m_("conc", "#98958d", rough=0.95), "copper": m_("copper", "#a25a34", rough=0.4, metal=0.9), "brass": m_("brass", "#a98440", rough=0.35, metal=0.9), "felt": m_("felt", "#1f5a3a", rough=0.95),
    "water": m_("water", "#4d6f7c", rough=0.1), "rag": m_("rag", "#cfc7b4", rough=0.95), "wire": m_("wire", "#20262a", rough=0.6), "wire2": m_("wire2", "#7d3324", rough=0.6), "bottle": m_("bottle", "#2d4a34", rough=0.15), "bottle2": m_("bottle2", "#7a4a1c", rough=0.15),
    "note": m_("note", "#7f9a7c", rough=0.9),
})
pi, cos, sin = math.pi, math.cos, math.sin  # noqa: F405
rnd = random.Random(44)
FH, TOP = 3.8, 11.4


def lattice(n, a, b, half, mat, r, along="y", step=0.75, th=0.03, brace=0.018):
    """A lattice girder of square section between two ends of an axis; the cross-section is centred on the other two."""
    (x0, y0, z0), (x1, y1, z1) = a, b
    L = {"x": x1 - x0, "y": y1 - y0, "z": z1 - z0}[along]
    k = max(1, round(L / step))
    def at(t, u, v):
        if along == "y": return (x0 + u, y0 + t, z0 + v)
        if along == "x": return (x0 + t, y0 + u, z0 + v)
        return (x0 + u, y0 + v, z0 + t)
    c = [(-half, -half), (half, -half), (half, half), (-half, half)]
    for i, (u, v) in enumerate(c): tube(f"{n}c{i}", [at(0, u, v), at(L, u, v)], th, mat, r, 6)
    for j in range(k):
        t0, t1 = L * j / k, L * (j + 1) / k
        for i in range(4):
            p, q = c[i], c[(i + 1) % 4]
            if j % 2: p, q = q, p
            tube(f"{n}b{j}{i}", [at(t0, *p), at(t1, *q)], brace, mat, r, 4, cap=False)
        if j % 2 == 0:
            for i in range(4): tube(f"{n}h{j}{i}", [at(t0, *c[i]), at(t0, *c[(i + 1) % 4])], brace, mat, r, 4, cap=False)


def meshwork(n, x0, x1, y0, y1, z, mat, r, step=0.1, t=0.006, axis="x"):
    """Welded mesh between two heights: thin flat bars. axis x: in the plane z = const."""
    nx, ny = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / step))
    for i in range(1, nx):
        x = x0 + (x1 - x0) * i / nx
        box(f"{n}v{i}", (x, (y0 + y1) / 2, z) if axis == "x" else (z, (y0 + y1) / 2, x), (t, y1 - y0, t) if axis == "x" else (t, y1 - y0, t), mat, r)
    for i in range(1, ny):
        y = y0 + (y1 - y0) * i / ny
        box(f"{n}h{i}", ((x0 + x1) / 2, y, z) if axis == "x" else (z, y, (x0 + x1) / 2), (x1 - x0, t, t) if axis == "x" else (t, t, x1 - x0), mat, r)


def frame(n, x0, x1, y0, y1, z, w, mat, r, axis="x"):
    P = (lambda x, y: (x, y, z)) if axis == "x" else (lambda x, y: (z, y, x))
    S = (lambda a, b: (a, b, w)) if axis == "x" else (lambda a, b: (w, b, a))
    box(n + "a", P((x0 + x1) / 2, y0 + w / 2), S(x1 - x0, w), mat, r, 0.004); box(n + "b", P((x0 + x1) / 2, y1 - w / 2), S(x1 - x0, w), mat, r, 0.004)
    box(n + "c", P(x0 + w / 2, (y0 + y1) / 2), S(w, y1 - y0 - 2 * w), mat, r, 0.004); box(n + "d", P(x1 - w / 2, (y0 + y1) / 2), S(w, y1 - y0 - 2 * w), mat, r, 0.004)


# ------------------------------------------------------------------ the lift on the mast
r = root("hoist_cage")
box("floor", (0, -0.03, 0), (3.0, 0.06, 2.4), "galvd", r); box("sub", (0, -0.1, 0), (2.9, 0.08, 2.3), "yel", r, 0.01)
for i in range(12): box(f"tr{i}", (-1.37 + i * 0.249, 0.002, 0), (0.03, 0.008, 2.3), "galv", r)
for x in (-1.46, 1.46):
    for z in (-1.16, 1.16): box(f"p{x}{z}", (x, 1.05, z), (0.07, 2.1, 0.07), "yel", r, 0.008)
for z in (1.16,):
    for i in range(3): meshwork(f"b{i}", -1.42 + i * 0.95, -1.42 + (i + 1) * 0.95, 0.62, 2.05, z, "galvd", r, 0.13)
    box("bk", (0, 0.32, z), (2.86, 0.6, 0.02), "yel", r); box("br", (0, 1.04, z), (2.86, 0.06, 0.05), "yel", r)
for x in (-1.46, 1.46):
    meshwork(f"s{x}", -1.12, 1.12, 0.62, 2.05, x, "galvd", r, 0.13, axis="z")
    box(f"k{x}", (x, 0.32, 0), (0.02, 0.6, 2.26), "yel", r); box(f"r{x}", (x, 1.04, 0), (0.05, 0.06, 2.26), "yel", r)
box("roof", (0, 2.13, 0), (3.0, 0.05, 2.4), "galvd", r, 0.01)
for x in (-1.46, 0, 1.46): box(f"rr{x}", (x, 2.19, 0), (0.07, 0.07, 2.4), "yel", r, 0.008)
box("motor", (0, 2.5, 0.62), (0.9, 0.55, 0.6), "red", r, 0.03); upright("mot", 0.16, 0.5, (0.62, 2.3, 0.62), "grey", r, 14); upright("mot2", 0.16, 0.5, (-0.62, 2.3, 0.62), "grey", r, 14)
box("lampb", (0, 2.07, -0.3), (0.9, 0.05, 0.12), "white", r, 0.01); box("lamp", (0, 2.04, -0.3), (0.82, 0.02, 0.08), "lamp", r)
box("panel", (1.4, 1.25, -0.7), (0.06, 0.36, 0.26), "grey", r, 0.01); box("led", (1.365, 1.36, -0.7), (0.01, 0.05, 0.16), "grn", r)
for i in range(4): disc(f"bt{i}", 0.02, 0.012, (1.362, 1.26 - i * 0.055, -0.7), "white" if i else "red", r, "x", 10)
for i in range(6): box(f"hz{i}", (-1.25 + i * 0.5, -0.05, -1.21), (0.25, 0.1, 0.012), "hazard" if i % 2 else "black", r)

r = root("hoist_mast")
lattice("m", (0, -9, 0), (0, TOP + 4.6, 0), 0.3, "yel", r, "y", 0.75, 0.038, 0.016)
box("rack", (0, (TOP - 4.4) / 2, -0.34), (0.06, TOP + 13.4, 0.05), "galvd", r)
for i in range(5):  # ties to the slabs
    y = i * FH - 0.2 if i < 4 else -4.0
    for s in (-1, 1): tube(f"t{i}{s}", [(s * 0.3, y, -0.3), (s * 1.75, y, -2.95)], 0.035, "galv", r, 8)
    tube(f"u{i}", [(-1.02, y, -1.62), (1.02, y, -1.62)], 0.025, "galv", r, 6)
box("head", (0, TOP + 4.66, 0), (0.8, 0.12, 0.8), "yel", r, 0.01); upright("beacon", 0.07, 0.16, (0, TOP + 4.72, 0), "amber", r, 12)

r = root("hoist_gate")
for x in (-1.45, 1.45):
    box(f"p{x}", (x, 1.7, 0), (0.09, 3.4, 0.12), "yel", r, 0.008); box(f"f{x}", (x, 0.02, 0), (0.2, 0.03, 0.24), "galvd", r)
box("h", (0, 2.45, 0.02), (2.82, 0.14, 0.06), "yel", r, 0.008)
for i in range(8): box(f"hz{i}", (-1.22 + i * 0.35, 2.45, -0.014), (0.175, 0.12, 0.008), "black", r)
box("lb", (0, 2.62, 0), (0.34, 0.14, 0.12), "grey", r, 0.01); box("la", (0, 2.62, -0.065), (0.28, 0.08, 0.01), "amber", r)
box("sill", (0, 0.012, 0.03), (2.8, 0.024, 0.14), "galv", r)

for n, w in (("gate_small", 2.0), ("gate_mid", 2.7), ("gate_wide", 3.4)):
    r = root(n)
    h = w / 2
    frame("f", -h + 0.02, h - 0.02, 0.08, 1.14, 0, 0.045, "red", r)
    k = 2 if w < 3 else 3
    for i in range(k):
        a, b_ = -h + 0.06 + (w - 0.12) * i / k, -h + 0.06 + (w - 0.12) * (i + 1) / k
        meshwork(f"m{i}", a, b_, 0.13, 1.09, 0, "galvd", r, 0.12)
        if i: box(f"s{i}", (a, 0.61, 0), (0.035, 0.98, 0.035), "red", r)
    box("sign", (0, 0.72, -0.03), (0.44, 0.3, 0.008), "hazard", r); box("sign2", (0, 0.72, 0.03), (0.44, 0.3, 0.008), "hazard", r)
    for s in (-1, 1): box(f"bar{s}", (0, 0.68, s * 0.036), (0.05, 0.12, 0.006), "black", r); box(f"dot{s}", (0, 0.8, s * 0.036), (0.05, 0.03, 0.006), "black", r)


# ------------------------------------------------------------------ gondolas
def gondola(name, col, along, wide, ends):
    """Told along z and turned for the yellow one: a tray of aluminium, mesh and rails round it, two stirrups with their winches."""
    r = root(name)
    P = (lambda a, y, b: (b, y, a)) if along == "z" else (lambda a, y, b: (a, y, -b))
    S = (lambda a, y, b: (b, y, a)) if along == "z" else (lambda a, y, b: (a, y, b))
    B = lambda n, c, s, mat, bv=0.0: box(n, P(*c), S(*s), mat, r, bv)  # noqa: E731
    h, w = 2.25, wide / 2
    B("floor", (0, -0.025, 0), (4.5, 0.05, wide), "alu")
    for i in range(3): B(f"sk{i}", (0, -0.09, -w + 0.1 + i * (wide - 0.2) / 2), (4.5, 0.09, 0.05), "galvd")
    for i in range(18): B(f"rib{i}", (-2.12 + i * 0.25, 0.004, 0), (0.02, 0.008, wide - 0.08), "galvd")
    shut = (-1,) if not ends else (-1, 1)  # -b is the far side; the near one (+b) is where one gets off
    for s in shut:
        B(f"toe{s}", (0, 0.09, s * (w - 0.02)), (4.5, 0.18, 0.02), col)
        for y in (0.56, 1.02): B(f"rl{s}{y}", (0, y, s * (w - 0.025)), (4.5, 0.045, 0.045), col, 0.008)
        for i in range(7): B(f"ps{s}{i}", (-h + 0.03 + i * (4.44 / 6), 0.53, s * (w - 0.025)), (0.04, 1.0, 0.04), col)
        for i in range(44): B(f"wv{s}{i}", (-2.2 + i * 0.1023, 0.37, s * (w - 0.03)), (0.006, 0.38, 0.006), "galvd")
        for y in (0.28, 0.38, 0.48): B(f"wh{s}{y}", (0, y, s * (w - 0.03)), (4.44, 0.006, 0.006), "galvd")
    if not ends:
        for s in (-1, 1):
            for y in (0.56, 1.02): B(f"er{s}{y}", (s * (h - 0.025), y, 0), (0.045, 0.045, wide), col, 0.008)
            B(f"et{s}", (s * (h - 0.02), 0.09, 0), (0.02, 0.18, wide), col)
    for s in (-1, 1):
        a = s * 1.95
        if ends:  # hangs on two ropes across the gap: arms up to its rollers
            for q in (-1, 1): B(f"arm{s}{q}", (a, 1.36, q * (w - 0.025)), (0.06, 2.72, 0.05), col, 0.008)
            B(f"cross{s}", (a, 2.72, 0), (0.08, 0.08, wide), col, 0.008)
            for q in (-1, 1): disc(f"wh{s}{q}", 0.12, 0.05, P(a, 2.86, q * (w - 0.12)), "black", r, "z" if along == "x" else "x", 16)
        else:
            B(f"st{s}", (a, 0.95, -w + 0.05), (0.07, 1.9, 0.07), col, 0.008); B(f"sa{s}", (a, 1.92, -w / 2 + 0.05), (0.07, 0.07, w), col, 0.008)
            B(f"win{s}", (a, 0.72, -w + 0.22), (0.34, 0.5, 0.28), "grey", 0.03); disc(f"dr{s}", 0.12, 0.3, P(a, 0.98, -w + 0.22), "galvd", r, "x" if along == "x" else "z", 14)
            disc(f"pl{s}", 0.09, 0.04, P(a, 1.92, 0), "black", r, "x" if along == "x" else "z", 14)
            B(f"led{s}", (a, 0.9, -w + 0.365), (0.12, 0.04, 0.01), "grn")
    B("pan", (0.0, 1.0, -w + 0.12), (0.4, 0.28, 0.12), "grey", 0.012)
    for i, c in enumerate(("grn", "white", "red")): B(f"pb{i}", (-0.11 + i * 0.11, 1.03, -w + 0.185), (0.05, 0.05, 0.02), c)
    return r


r = gondola("gondola_red", "red", "z", 1.2, False)
box("tool", (-0.3, 0.13, 1.35), (0.32, 0.26, 0.5), "yel", r, 0.02); box("bag", (-0.32, 0.11, 0.7), (0.3, 0.22, 0.42), "conc", r, 0.05)
r = gondola("gondola_blue", "blue", "z", 1.2, False)
for i, (z, c) in enumerate(((0.62, "yel"), (-0.7, "white"))):
    upright(f"bk{i}", 0.13, 0.26, (-0.32, 0.01, z), c, r, 16, 0.15); upright(f"wt{i}", 0.13, 0.01, (-0.32, 0.225, z), "water", r, 16)
tube("pole", [(-0.42, 0.02, -0.3), (-0.5, 1.5, -0.2)], 0.012, "alu", r, 6); box("sq", (-0.5, 1.5, -0.2), (0.03, 0.03, 0.36), "black", r)
box("rag", (-0.545, 0.99, 0.3), (0.05, 0.2, 0.28), "rag", r, 0.01)
r = gondola("gondola_yellow", "yel", "x", 1.5, True)

r = root("gondola_davit")  # stands on the top slab, 3.9 m wide along x, reaches 1.35 m over the edge to +z
for s in (-1, 1):
    x = s * 1.95
    box(f"ft{s}", (x, 0.06, -0.9), (0.16, 0.12, 2.6), "galvd", r, 0.01); box(f"up{s}", (x, 1.35, -0.3), (0.14, 2.5, 0.14), "yel", r, 0.01)
    box(f"arm{s}", (x, 2.62, 0.35), (0.14, 0.2, 2.3), "yel", r, 0.01); tube(f"br{s}", [(x, 0.2, -1.9), (x, 2.5, -0.35)], 0.045, "yel", r, 8); tube(f"b2{s}", [(x, 1.9, -0.25), (x, 2.55, 0.7)], 0.035, "yel", r, 8)
    for i in range(3): box(f"w{s}{i}", (x, 0.27 + i * 0.27, -1.75), (0.62, 0.25, 0.5), "conc", r, 0.02)
    disc(f"pl{s}", 0.15, 0.06, (x, 2.62, 1.32), "black", r, "x", 18)
tube("tie", [(-1.95, 2.4, -0.3), (1.95, 2.4, -0.3)], 0.04, "yel", r, 8)

r = root("call_box")  # face to -z
box("post", (0, 0.55, 0), (0.09, 1.1, 0.09), "galvd", r, 0.008); box("foot", (0, 0.012, 0), (0.26, 0.024, 0.26), "galvd", r)
box("b", (0, 1.24, -0.02), (0.24, 0.34, 0.14), "yel", r, 0.015); disc("btn", 0.045, 0.03, (0, 1.2, -0.1), "grn", r, "z", 18); disc("ring", 0.062, 0.02, (0, 1.2, -0.095), "black", r, "z", 18)
box("tag", (0, 1.33, -0.092), (0.18, 0.05, 0.006), "white", r); upright("bea", 0.035, 0.07, (0, 1.41, -0.02), "amber", r, 12)


# ------------------------------------------------------------------ outside to the south, the bridge, the duct
def bay(name, tone, boards):
    r = root(name)
    zs = (-1.62, 0.0, 1.56)
    for x in (-2.2,):
        for z in zs:
            tube(f"s{x}{z}", [(x, -9, z), (x, TOP + (1.2 if z < 1 else 0.0), z)], 0.03, tone, r, 8)
            for i in range(5): upright(f"c{x}{z}{i}", 0.045, 0.07, (x, i * FH - 0.55 if i < 4 else -5, z), "galvd", r, 8)
    for i in range(5):
        y = i * FH - 0.2 if i < 4 else -4.6
        for z in zs: tube(f"l{i}{z}", [(-2.2, y, z), (2.2, y, z)], 0.026, tone, r, 6, cap=False)
        tube(f"t{i}", [(-2.2, y, zs[0]), (-2.2, y, zs[2])], 0.026, tone, r, 6, cap=False)
        if i < 4 and boards:
            for k in range(5): box(f"e{i}{k}", (-1.76 + k * 0.88, y + 0.06, 1.5), (0.84, 0.035, 0.05), "plank2", r)
    for i in range(3): tube(f"d{i}", [(-2.2 if i % 2 else 2.2, i * FH - 0.2, zs[0] - 0.03), (2.2 if i % 2 else -2.2, (i + 1) * FH - 0.2, zs[0] - 0.03)], 0.022, tone, r, 6, cap=False)
    tube("dd", [(-2.2, -9, zs[0]), (2.2, -4.6, zs[0])], 0.022, tone, r, 6, cap=False)
    for i in (1, 3): tube(f"an{i}", [(0, i * FH - 0.24, 0), (0, i * FH - 0.24, 1.7)], 0.03, "galvd", r, 6)
    return r


bay("scaffold_bay", "galv", True)
bay("gallery_bay", "grey", False)

r = root("bridge_bay")  # 5.4 m along x, the deck at 0
for z in (-1.95, 1.95):
    for y in (-0.22, -0.95): tube(f"c{z}{y}", [(-2.7, y, z), (2.7, y, z)], 0.045, "galv", r, 8, cap=False)
    for i in range(5):
        x = -2.7 + i * 1.35
        tube(f"v{z}{i}", [(x, -0.95, z), (x, -0.16, z)], 0.028, "galv", r, 6, cap=False)
        if i < 4: tube(f"d{z}{i}", [(x, -0.95 if i % 2 else -0.22, z), (x + 1.35, -0.22 if i % 2 else -0.95, z)], 0.024, "galv", r, 6, cap=False)
for i in range(5): tube(f"x{i}", [(-2.7 + i * 1.35, -0.22, -1.95), (-2.7 + i * 1.35, -0.22, 1.95)], 0.035, "galv", r, 6, cap=False)
for i in range(4): tube(f"xx{i}", [(-2.7 + i * 1.35, -0.95, -1.95 if i % 2 else 1.95), (-1.35 + i * 1.35, -0.95, 1.95 if i % 2 else -1.95)], 0.022, "galv", r, 6, cap=False)
for z in (-2.02, 2.02): tube(f"p{z}", [(0, -0.95, z), (0, 2.75, z)], 0.032, "galv", r, 8)
tube("ov", [(0, 2.7, -2.02), (0, 2.7, 2.02)], 0.028, "galv", r, 6)
for z in (-2.02, 2.02): tube(f"wire{z}", [(-2.7, 2.62, z), (-1.3, 2.52, z), (0, 2.66, z), (1.4, 2.5, z), (2.7, 2.62, z)], 0.009, "wire", r, 5)

r = root("duct_trays")  # 8 m along x under a ceiling at 2.75
for z, w in ((-1.45, 0.4), (1.42, 0.46)):
    for y in (1.98, 2.36):
        for s in (-1, 1): box(f"tr{z}{y}{s}", (0, y, z + s * w / 2), (8.0, 0.07, 0.012), "galv", r)
        for i in range(20): box(f"rg{z}{y}{i}", (-3.9 + i * 0.41, y - 0.02, z), (0.03, 0.012, w), "galv", r)
        for k in range(4 if y < 2.2 else 3):
            zz = z - w / 2 + 0.07 + k * (w - 0.12) / 3
            tube(f"cb{z}{y}{k}", [(-4 + 8 * i / 8, y + 0.012 + 0.012 * rnd.random(), zz + 0.02 * rnd.uniform(-1, 1)) for i in range(9)], 0.022 + 0.008 * (k % 2), ("wire", "wire2", "wire", "grey")[k], r, 6)
    for i in range(4): tube(f"h{z}{i}", [(-3 + i * 2, 1.94, z), (-3 + i * 2, 2.75, z)], 0.01, "galvd", r, 5)
tube("pipe", [(-4, 2.5, 0.75), (4, 2.5, 0.75)], 0.075, "copper", r, 12); tube("pipe2", [(-4, 2.55, 0.5), (4, 2.55, 0.5)], 0.05, "white", r, 10)
for i in range(3): box(f"cl{i}", (-2.6 + i * 2.6, 2.6, 0.63), (0.05, 0.3, 0.5), "galvd", r)

# ------------------------------------------------------------------ nets, bare steel, stacks, lamps
r = root("safety_net")
X, Z = 2.2, 3.2
N1, N2 = 14, 20
def sag(u, v): return -0.12 - 0.42 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2) + 0.12 * (1 - u)  # noqa: E302, E704
for i in range(N1 + 1):
    u = i / N1; tube(f"a{i}", [(-X + 2 * X * u, sag(u, j / 8), -Z + 2 * Z * j / 8) for j in range(9)], 0.007, "net", r, 3, cap=False)
for j in range(N2 + 1):
    v = j / N2; tube(f"b{j}", [(-X + 2 * X * i / 6, sag(i / 6, v), -Z + 2 * Z * v) for i in range(7)], 0.007, "net", r, 3, cap=False)
tube("edge", [(-X, 0.02, -Z), (-X, 0.02, Z)], 0.035, "galv", r, 8); tube("edge2", [(X, -0.1, -Z), (X, -0.1, Z)], 0.03, "galv", r, 8)
for z in (-Z + 0.15, 0, Z - 0.15):
    tube(f"arm{z}", [(X, -0.1, z), (-X, 0.02, z)], 0.03, "galv", r, 8); tube(f"st{z}", [(-X + 0.2, 0.0, z), (X, 2.1, z)], 0.02, "galv", r, 6); box(f"pl{z}", (X - 0.02, 2.1, z), (0.04, 0.25, 0.2), "galvd", r)

r = root("rebar_head")  # on top of a column 0.6 m square
for i in range(12):
    a = [(-0.22, -0.22), (0, -0.22), (0.22, -0.22), (0.22, 0), (0.22, 0.22), (0, 0.22), (-0.22, 0.22), (-0.22, 0), (-0.11, -0.22), (0.11, 0.22), (0.22, -0.11), (-0.22, 0.11)][i]
    h = 0.75 + 0.35 * rnd.random(); tube(f"r{i}", [(a[0], -0.05, a[1]), (a[0] + 0.02 * rnd.uniform(-1, 1), h * 0.6, a[1]), (a[0] + 0.09 * rnd.uniform(-1, 1), h, a[1] + 0.09 * rnd.uniform(-1, 1))], 0.012, "rust", r, 5)
    if i % 3 == 0: disc(f"cap{i}", 0.022, 0.03, (a[0], h, a[1]), "net", r, "y", 8)
for y in (0.12, 0.36, 0.6): tube(f"q{y}", [(-0.235, y, -0.235), (0.235, y, -0.235), (0.235, y, 0.235), (-0.235, y, 0.235), (-0.235, y, -0.235)], 0.007, "rust", r, 4)

r = root("board_stack")  # 1.5 x 1.2 m, 1.25 m high
y = 0.0
for k in range(5):
    for z in (-0.4, 0.4): box(f"bl{k}{z}", (0, y + 0.04, z), (0.1, 0.08, 0.1) if k else (1.3, 0.08, 0.1), "plank2", r)
    y += 0.08
    for j in range(3):
        for i in range(5): box(f"b{k}{j}{i}", (rnd.uniform(-0.03, 0.03), y + 0.027, -0.48 + i * 0.24), (1.48, 0.05, 0.225), ("plank", "plank2", "ply")[(i * 7 + j * 3 + k) % 3], r)
        y += 0.055
for x in (-0.5, 0.5): box(f"st{x}", (x, 0.63, 0), (0.03, 1.25, 1.22), "black", r)

r = root("work_light")  # two lamps on a tripod, 2.1 m high, light to -z
for a in range(3): tube(f"l{a}", [(0.55 * sin(a * 2.094), 0.0, 0.55 * cos(a * 2.094)), (0, 0.95, 0)], 0.018, "yel", r, 6)
tube("m", [(0, 0.5, 0), (0, 1.9, 0)], 0.022, "yel", r, 8); box("bar", (0, 1.9, 0), (0.8, 0.04, 0.04), "yel", r)
for s in (-1, 1):
    box(f"h{s}", (s * 0.28, 2.02, 0.0), (0.36, 0.28, 0.1), "yel", r, 0.02); box(f"g{s}", (s * 0.28, 2.02, -0.055), (0.31, 0.23, 0.01), "lamp", r)
    for i in range(4): box(f"gr{s}{i}", (s * 0.28 - 0.12 + i * 0.08, 2.02, -0.075), (0.006, 0.25, 0.006), "black", r)

# ------------------------------------------------------------------ only to look at
r = root("tower_crane")  # its foot far below; the jib along +x, 34 m over the origin
lattice("mast", (0, -60, 0), (0, 32, 0), 0.9, "yel", r, "y", 1.8, 0.09, 0.05)
box("slew", (0, 32.4, 0), (2.4, 0.9, 2.4), "yel", r, 0.05); box("cab", (1.3, 32.2, -1.7), (1.7, 1.9, 1.4), "white", r, 0.08); box("glass", (2.05, 32.4, -1.7), (0.3, 1.2, 1.3), "black", r, 0.04)
lattice("jib", (1, 34, 0), (46, 34, 0), 0.65, "yel", r, "x", 1.5, 0.06, 0.035); lattice("tail", (-14, 34, 0), (-1, 34, 0), 0.65, "yel", r, "x", 1.5, 0.06, 0.035)
lattice("top", (0, 32.8, 0), (0, 41, 0), 0.5, "yel", r, "y", 1.4, 0.06, 0.035)
for x in (18, 40, -12): tube(f"pend{x}", [(0, 41, 0), (x, 34.7, 0)], 0.035, "rope", r, 5)
for i in range(4): box(f"cw{i}", (-13.2 + i * 0.75, 33.1, 0), (0.65, 2.4, 1.6), "conc", r, 0.03)
tube("hook1", [(28, 33.4, 0), (28, 22, 0)], 0.03, "rope", r, 5); box("hook", (28, 21.6, 0), (0.4, 0.8, 0.3), "red", r, 0.05); upright("bea", 0.18, 0.35, (0, 41, 0), "amber", r, 12); upright("bea2", 0.16, 0.3, (46, 34.7, 0), "amber", r, 12)

r = root("banner_frame")  # 6 m along z, 5 m high, face to +x
for z in (-3, 0, 3): tube(f"p{z}", [(0, 0, z), (0, 5, z)], 0.04, "galvd", r, 6)
for y in (0.05, 4.95): tube(f"h{y}", [(0, y, -3), (0, y, 3)], 0.035, "galvd", r, 6)

# ------------------------------------------------------------------ what nobody was to find
r = root("hidden_bar")  # 2.6 m along x, one stands at -z
box("body", (0, 0.5, 0), (2.6, 1.0, 0.5), "ply", r, 0.01); box("top", (0, 1.03, -0.04), (2.74, 0.06, 0.66), "copper", r, 0.012)
for i in range(6): box(f"pn{i}", (-1.08 + i * 0.432, 0.52, -0.26), (0.36, 0.78, 0.02), "plank2", r, 0.006)
tube("foot", [(-1.25, 0.18, -0.4), (1.25, 0.18, -0.4)], 0.02, "brass", r, 8)
for i in range(9):
    x, z, h = -1.05 + i * 0.26, 0.08 + 0.05 * (i % 2), 0.2 + 0.03 * (i % 3); upright(f"bo{i}", 0.036, h, (x, 1.06, z), ("bottle", "bottle2", "white")[i % 3], r, 10); upright(f"nk{i}", 0.013, 0.09, (x, 1.06 + h, z), ("bottle", "bottle2", "white")[i % 3], r, 8)

r = root("reel_table")  # a cable drum as a roulette table, 1.5 m across, 0.86 m high
disc("a", 0.75, 0.06, (0, 0.03, 0), "plank2", r, "y", 32); disc("b", 0.75, 0.06, (0, 0.82, 0), "plank", r, "y", 32); upright("c", 0.3, 0.74, (0, 0.06, 0), "plank2", r, 20)
disc("felt", 0.68, 0.008, (0, 0.856, 0), "felt", r, "y", 32); disc("bowl", 0.27, 0.05, (0.18, 0.88, 0.1), "brass", r, "y", 28); disc("wh", 0.23, 0.02, (0.18, 0.91, 0.1), "black", r, "y", 28)
for i in range(16): box(f"s{i}", (0.18 + 0.19 * sin(i * pi / 8), 0.922, 0.1 + 0.19 * cos(i * pi / 8)), (0.04, 0.006, 0.04), "red" if i % 2 else "white", r)
upright("sp", 0.02, 0.07, (0.18, 0.91, 0.1), "brass", r, 10)
for i in range(7): upright(f"ch{i}", 0.02, 0.012 * (1 + i % 4), (-0.32 + 0.1 * (i % 4), 0.86, -0.3 + 0.13 * (i // 4)), ("red", "white", "blue")[i % 3], r, 12)

r = root("helmet_cash")  # a helmet upside down with the takings in it
mesh("shell", [(rr * sin(a * pi / 8), y, rr * 1.15 * cos(a * pi / 8)) for rr, y in ((0.05, 0.0), (0.1, 0.03), (0.13, 0.09), (0.14, 0.15)) for a in range(16)],
     [f for k in range(3) for a in range(16) for f in ([k * 16 + a, (k + 1) * 16 + a, (k + 1) * 16 + (a + 1) % 16, k * 16 + (a + 1) % 16], [k * 16 + (a + 1) % 16, (k + 1) * 16 + (a + 1) % 16, (k + 1) * 16 + a, k * 16 + a])], "yel", r)
for i in range(7): box(f"n{i}", (rnd.uniform(-0.05, 0.05), 0.1 + i * 0.011, rnd.uniform(-0.05, 0.05)), (0.14, 0.008, 0.07), "note", r)

# ------------------------------------------------------------------ who cleans the glass (tools/people/pose.mjs bends one of our people)
# face to +z like the model; `cleaner` without its working arm, `cleaner_arm` from the shoulder (0.204 to the side, 1.382 high), `cleaner_duck` on its heels
POSE = os.path.realpath(os.path.join(HERE, "..", "..", ".asset-cache", "cleaner", "pose.glb"))
was = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=POSE)
folk = {o.name: o for o in bpy.data.objects if o not in was and o.type == "MESH"}


def person(name, part, head=None):
    r = root(name)
    o = folk[part]
    o.parent = r
    o.matrix_parent_inverse.identity()
    if head:  # a helmet, its rim and strap
        x, y, z, tip = head
        c, s = cos(tip), sin(tip)
        at = lambda dx, dy, dz: (x + dx, y + dy * c - dz * s, z + dy * s + dz * c)
        rings = [(0.142, 0.0), (0.138, 0.035), (0.122, 0.078), (0.092, 0.112), (0.05, 0.132), (0.001, 0.138)]
        n = 20
        mesh("shell", [at(R * sin(a * 2 * pi / n), h, R * 1.14 * cos(a * 2 * pi / n)) for R, h in rings for a in range(n)],
             [f for k in range(len(rings) - 1) for a in range(n) for f in ([k * n + a, k * n + (a + 1) % n, (k + 1) * n + (a + 1) % n, (k + 1) * n + a],)], "white", r)
        mesh("brim", [at(R * sin(a * 2 * pi / n), h, R * 1.14 * cos(a * 2 * pi / n) + (0.045 * max(0, cos(a * 2 * pi / n)) if R > 0.143 else 0)) for R, h in ((0.14, 0.004), (0.162, -0.004), (0.162, -0.012), (0.14, -0.006)) for a in range(n)],
             [[k * n + a, ((k + 1) % 4) * n + a, ((k + 1) % 4) * n + (a + 1) % n, k * n + (a + 1) % n] for k in range(4) for a in range(n)], "white", r)
    return r


person("cleaner", "body", (0, 1.665, 0.11, 0.1))
r = person("cleaner_arm", "arm")
# what it holds: a squeegee, as wide as a pane's third
hx, hy, hz = -0.13, 0.215, 0.53
tube("grip", [(hx, hy - 0.1, hz + 0.02), (hx - 0.01, hy + 0.2, hz + 0.12)], 0.016, "yel", r, 10)
box("blade", (hx - 0.01, hy + 0.22, hz + 0.13), (0.42, 0.03, 0.03), "alu", r, 0.004); box("lip", (hx - 0.01, hy + 0.235, hz + 0.145), (0.42, 0.012, 0.02), "black", r)
person("cleaner_duck", "duck", (0, 0.815, 0.555, 1.1))

finish(OUT, "blender/generators/skyhook.py")
