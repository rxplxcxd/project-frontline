"""
Varden Pictures (packages/game-core/src/maps/finalCut.ts): what no library has.

    /home/user/.venv-blender/bin/python blender/generators/studio.py [out.glb]

  studio_*   what a film is shot with: the band round the revolving stage and its drive, trusses, desk, camera on its crane, cases, wind and
             fog machine, monitors, lamps on stands, chairs, props' shelves, braces of the flats, the tank's half ship, gate, caravan
  west_*     the furniture of the four sets; sign_*: names on their fronts, origin on the wall, face to +z
  front_*    windows and doors that are only painted wood, back at z 0, face to +z; street_lamp

Every model stands with its origin on the floor in its middle unless it says otherwise. Coordinates are the game's: x, height, z.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import fl  # noqa: E402

fl.reset()
from shapes import *  # noqa: E402,F403
from shapes import M, box, disc, finish, materials, mesh, outward, painted, root, tube, upright, wheel  # noqa: E402

fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))  # noqa: F405
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/studio.glb")
materials(painted())
m_ = lambda n, c, **k: fl.mat("st" + n, c, **k)
materials({
    "ply": m_("ply", "#b9935f", rough=0.8), "lath": m_("lath", "#9c7850", rough=0.85), "oak": m_("oak", "#6b4527", rough=0.55), "oakd": m_("oakd", "#432a18", rough=0.5), "top": m_("top", "#54301a", rough=0.25),
    "canvas": m_("canvas", "#c9bfa6", rough=0.95), "black": m_("black", "#17191b", rough=0.6), "rubber": m_("rubber", "#1d1e1f", rough=0.9), "chrome": m_("chrome", "#b9bec1", rough=0.25, metal=1),
    "brass": m_("brass", "#a98544", rough=0.35, metal=1), "iron": m_("iron", "#2c2d2e", rough=0.55, metal=1), "lens": m_("lens", "#33424a", rough=0.06), "lamp": m_("lamp", "#fff1cf", emission="#ffd9a0", emission_strength=2.4),
    "red_l": m_("redl", "#5a0a08", emission="#ff2a1c", emission_strength=1.8), "green_l": m_("greenl", "#0c3d20", emission="#46e08a", emission_strength=1.2), "scr": m_("scr", "#16222c", emission="#6fa2c4", emission_strength=0.7),
    "line": m_("line", "#e3e0d2", rough=0.55), "cream": m_("cream", "#e4d8bd", rough=0.6), "teal": m_("teal", "#46685f", rough=0.55), "gold": m_("gold", "#c79a3a", rough=0.5), "blood": m_("blood", "#7d2a1f", rough=0.6),
    "hay": m_("hay", "#b8994f", rough=0.97), "hayd": m_("hayd", "#8d7338", rough=0.97), "blanket": m_("blanket", "#6d3a2e", rough=0.97), "paper": m_("paper", "#d8d0b8", rough=0.9), "blue_c": m_("bluec", "#2d3f5a", rough=0.9),
    "stone": m_("stone", "#8d8579", rough=0.9), "water": m_("water", "#33464a", rough=0.08), "hull_c": m_("hullc", "#7b4a30", rough=0.75), "bottle": m_("bottle", "#3f5a35", rough=0.1), "amber": m_("amber", "#8a4a16", rough=0.12),
})
pi, cos, sin = math.pi, math.cos, math.sin  # noqa: F405


def letters(s, size, at, mat, parent, depth=0.004, turn=0, left=False):
    """Upright letters, read from the game's +z, or from -z when turned."""
    c = bpy.data.curves.new("t" + s, "FONT")
    c.body, c.size, c.extrude, c.align_x = s, size, depth, "LEFT" if left else "CENTER"
    c.resolution_u = 2
    f = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    if os.path.exists(f):
        c.font = bpy.data.fonts.load(f, check_existing=True)
    o = bpy.data.objects.new("t" + s, c)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.view_layer.objects.active
    o.select_set(False)
    o.data.materials.clear()
    o.data.materials.append(M[mat])
    o.rotation_euler = (math.pi / 2, 0, math.pi if turn else 0)
    o.location = (at[0], -at[2], at[1])
    o.parent = parent
    return o


def plank_wall(n, x0, x1, y0, y1, z, t, mat, parent, w=0.18):
    k = max(1, round((x1 - x0) / w))
    for i in range(k):
        a = x0 + (x1 - x0) * i / k
        box(f"{n}{i}", (a + (x1 - x0) / k / 2, (y0 + y1) / 2, z), ((x1 - x0) / k - 0.008, y1 - y0, t), mat, parent, 0.004)


# ---------------------------------------------------------------- the revolving stage
r = root("studio_ring")
N = 96
prof = [(11.9, 0.125), (12.9, 0.125), (12.98, 0.118), (13.02, 0.1), (13.02, 0.0)]
vs, fs = [], []
for i in range(N):
    t = 2 * pi * i / N
    vs += [(q * cos(t), y, q * sin(t)) for q, y in prof]
k = len(prof)
for i in range(N):
    a, c = i * k, (i + 1) % N * k
    fs += [(a + j, c + j, c + j + 1, a + j + 1) for j in range(k - 1)]
mesh("band", vs, fs, "steel", r, sharp=30)
for i in range(32):
    t = 2 * pi * i / 32
    disc(f"bolt{i}", 0.03, 0.012, (12.8 * cos(t), 0.13, 12.8 * sin(t)), "iron", r, "y", 8)
# the quarters are marked at its edge
for q in range(4):
    for j in range(-1, 2):
        t = q * pi / 2 + j * 0.02
        box(f"mark{q}{j}", (12.4 * cos(t), 0.128, 12.4 * sin(t)), (0.9 if q % 2 == 0 else 0.1, 0.006, 0.1 if q % 2 == 0 else 0.9), "yellow", r)

r = root("studio_drive")
upright("post", 0.55, 3.0, (0, 0, 0), "steel", r, 24)
upright("foot", 1.25, 0.3, (0, 0, 0), "tank", r, 28, bevel=0.03)
upright("collar", 0.95, 0.35, (0, 2.5, 0), "dark", r, 28, bevel=0.03)
disc("crown", 1.28, 0.14, (0, 1.3, 0), "iron", r, "y", 40)
for i in range(40):
    t = 2 * pi * i / 40
    box(f"tooth{i}", (1.3 * cos(t), 1.3, 1.3 * sin(t)), (0.09, 0.14, 0.09), "iron", r)
for i in range(8):
    t = 2 * pi * i / 8 + 0.2
    tube(f"arm{i}", [(0.6 * cos(t), 2.3, 0.6 * sin(t)), (1.25 * cos(t), 2.95, 1.25 * sin(t))], 0.06, "yellow", r, 6)
for i in range(12): disc(f"b{i}", 0.05, 0.06, (1.08 * cos(i * pi / 6), 0.31, 1.08 * sin(i * pi / 6)), "iron", r, "y", 6)

r = root("studio_motor")
box("bed", (0, 0.1, 0), (2.0, 0.2, 2.0), "tank", r, 0.03)
disc("motor", 0.42, 1.0, (0.35, 0.68, 0.45), "green", r, "x", 24, bevel=0.03)
for i in range(9): disc(f"rib{i}", 0.45, 0.03, (-0.05 + i * 0.1, 0.68, 0.45), "green", r, "x", 24)
box("terminal", (0.4, 1.16, 0.45), (0.34, 0.16, 0.26), "dark", r, 0.02)
box("gear", (-0.55, 0.65, 0.3), (0.7, 0.9, 1.0), "steel", r, 0.06)
disc("pinion", 0.2, 0.5, (-0.55, 1.2, -0.3), "iron", r, "y", 16)
box("cab", (0.4, 0.75, -0.6), (0.9, 1.1, 0.5), "dark", r, 0.02)
for i in range(3): disc(f"lamp{i}", 0.03, 0.02, (0.2 + i * 0.16, 1.1, -0.86), ("green_l", "red_l", "line")[i], r, "z", 12)
tube("cable", [(0.4, 1.2, 0.45), (0.7, 1.35, 0.1), (0.6, 1.3, -0.5)], 0.03, "rubber", r, 6)

# ---------------------------------------------------------------- steel under the roof, 40 m along z, hangs from its origin
r = root("studio_truss")
for x, y in ((-0.35, -0.1), (0.35, -0.1), (0, -0.75)): tube(f"c{x}", [(x, y, -20), (x, y, 20)], 0.045, "steel", r, 6)
for i in range(40):
    z0, z1 = -20 + i, -19 + i
    for x in (-0.35, 0.35): tube(f"w{x}{i}", [(x, -0.1, z0), (0, -0.75, (z0 + z1) / 2), (x, -0.1, z1)], 0.02, "steel", r, 4, cap=False)
    tube(f"h{i}", [(-0.35, -0.1, z0), (0.35, -0.1, z1)], 0.018, "steel", r, 4, cap=False)
for z in (-9, 0, 9):
    tube(f"rod{z}", [(0, -0.75, z), (0, -2.9, z)], 0.02, "iron", r, 5)

# ---------------------------------------------------------------- round the stage
r = root("studio_desk")  # 2 m along x, whoever works at it stands at +z and looks to -z
box("body", (0, 0.45, 0), (2.0, 0.9, 0.7), "black", r, 0.02)
box("top", (0, 0.93, 0), (2.08, 0.06, 0.8), "ply", r, 0.01)
for i, x in enumerate((-0.62, 0.0)):
    box(f"mon{i}", (x, 1.24, -0.22), (0.54, 0.36, 0.06), "black", r, 0.012)
    box(f"scr{i}", (x, 1.24, -0.186), (0.5, 0.31, 0.01), "scr", r)
    box(f"st{i}", (x, 1.02, -0.24), (0.1, 0.14, 0.05), "dark", r)
box("panel", (0.62, 1.0, 0.0), (0.6, 0.08, 0.5), "steel", r, 0.01)
for i in range(4): disc(f"key{i}", 0.045, 0.03, (0.44 + i * 0.12, 1.055, -0.1), ("green_l", "lamp", "lamp", "red_l")[i], r, "y", 14)
tube("lever", [(0.62, 1.04, 0.12), (0.62, 1.3, 0.2)], 0.016, "chrome", r, 8)
disc("knob", 0.045, 0.09, (0.62, 1.32, 0.205), "red", r, "x", 14)
disc("bell", 0.11, 0.07, (0.86, 1.03, 0.22), "brass", r, "y", 20)
box("script", (-0.3, 0.968, 0.2), (0.22, 0.012, 0.3), "line", r)
box("slate", (-0.72, 0.97, 0.22), (0.3, 0.016, 0.24), "black", r)
box("clap", (-0.72, 0.985, 0.08), (0.3, 0.02, 0.05), "line", r)
letters("STAGE ONE", 0.16, (0, 0.52, 0.352), "line", r)
letters("STAGE ONE", 0.16, (0, 0.52, -0.352), "line", r, turn=1)

r = root("studio_crane")  # its arm goes out over the stage towards +x
for s in (-1, 1):
    tube(f"base{s}", [(-0.85, 0.22, s * 0.6), (0.85, 0.22, s * 0.6)], 0.05, "dark", r, 8)
    for x in (-0.7, 0.7): (disc(f"w{s}{x}", 0.2, 0.1, (x, 0.2, s * 0.75), "rubber", r, "z", 20), disc(f"h{s}{x}", 0.09, 0.12, (x, 0.2, s * 0.75), "chrome", r, "z", 12))
for x in (-0.7, 0.7): tube(f"ax{x}", [(x, 0.22, -0.7), (x, 0.22, 0.7)], 0.045, "dark", r, 8)
box("deck", (0, 0.3, 0), (1.5, 0.06, 1.1), "steel", r, 0.01)
upright("mast", 0.13, 1.9, (0, 0.3, 0), "steel", r, 16)
box("head", (0, 2.25, 0), (0.34, 0.3, 0.3), "dark", r, 0.03)
A, B = (-1.7, 1.75, 0), (4.6, 3.75, 0)
for s in (-1, 1):
    for d in (0, 0.26): tube(f"arm{s}{d}", [(A[0], A[1] + d, s * 0.12), (B[0], B[1] + d * 0.6, s * 0.08)], 0.028, "steel", r, 6)
for i in range(14):
    u, v = i / 14, (i + 0.5) / 14
    p = lambda t, d: (A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + d * (1 - 0.4 * t), 0.0)  # noqa
    tube(f"lat{i}", [p(u, 0), p(v, 0.26), p((i + 1) / 14, 0)], 0.014, "steel", r, 4, cap=False)
for i in range(4): box(f"weight{i}", (-1.62 + i * 0.13, 1.85 + i * 0.04, 0), (0.11, 0.5, 0.5), "tank", r, 0.02)
box("cam", (4.75, 3.5, 0), (0.6, 0.3, 0.22), "black", r, 0.03)
disc("mag1", 0.17, 0.12, (4.6, 3.78, 0), "black", r, "z", 22)
disc("mag2", 0.17, 0.12, (4.9, 3.78, 0), "black", r, "z", 22)
disc("lens", 0.075, 0.24, (5.15, 3.48, 0), "dark", r, "x", 20)
disc("glass", 0.062, 0.02, (5.27, 3.48, 0), "lens", r, "x", 20)
box("hood", (5.36, 3.48, 0), (0.12, 0.24, 0.28), "black", r, 0.01)
tube("wire", [(0, 2.1, 0.1), (1.6, 2.5, 0.16), (4.5, 3.4, 0.12)], 0.012, "rubber", r, 5)

r = root("studio_cases")  # 1.3 m along x, 2.4 m along z
for i, (x, y, z, w, h, d) in enumerate(((0, 0.12, -0.62, 1.2, 0.6, 1.1), (0, 0.12, 0.58, 1.2, 0.8, 1.14), (0.05, 0.72, -0.62, 1.0, 0.38, 0.9))):
    box(f"c{i}", (x, y + h / 2, z), (w, h, d), ("black", "blue_c", "black")[i], r, 0.012)
    for sx in (-1, 1):
        for sz in (-1, 1): tube(f"e{i}{sx}{sz}", [(x + sx * w / 2, y, z + sz * d / 2), (x + sx * w / 2, y + h, z + sz * d / 2)], 0.018, "chrome", r, 5)
    for yy in (y, y + h, y + h * 0.7):
        for sz in (-1, 1): box(f"r{i}{yy}{sz}", (x, yy, z + sz * d / 2), (w, 0.03, 0.02), "chrome", r)
        for sx in (-1, 1): box(f"q{i}{yy}{sx}", (x + sx * w / 2, yy, z), (0.02, 0.03, d), "chrome", r)
    if i < 2:
        for sx in (-1, 1):
            for sz in (-1, 1): disc(f"k{i}{sx}{sz}", 0.06, 0.04, (x + sx * (w / 2 - 0.12), 0.06, z + sz * (d / 2 - 0.12)), "rubber", r, "z", 12)
letters("VARDEN", 0.2, (0, 0.42, 1.153), "line", r)
letters("VARDEN", 0.2, (0, 0.36, -1.173), "line", r, turn=1)
tube("coil", [(0.32 * cos(t * 0.5), 0.95 + t * 0.003, 0.55 + 0.32 * sin(t * 0.5)) for t in range(38)], 0.024, "rubber", r, 6)

r = root("studio_wind")  # blows to +z
for s in (-1, 1):
    tube(f"leg{s}", [(s * 0.7, 0.05, -0.45), (s * 0.55, 0.95, 0), (s * 0.7, 0.05, 0.45)], 0.03, "steel", r, 7)
    for z in (-0.45, 0.45): disc(f"wh{s}{z}", 0.07, 0.05, (s * 0.7, 0.07, z), "rubber", r, "x", 12)
for z in (-0.22, 0.22):
    for q in (0.72, 0.5, 0.28): tube(f"ring{z}{q}", [(q * cos(t * pi / 16), 1.12 + q * sin(t * pi / 16), z) for t in range(33)], 0.014 if q < 0.7 else 0.026, "yellow" if q > 0.7 else "steel", r, 6, cap=False)
    for i in range(12): tube(f"sp{z}{i}", [(0.1 * cos(i * pi / 6), 1.12 + 0.1 * sin(i * pi / 6), z), (0.72 * cos(i * pi / 6), 1.12 + 0.72 * sin(i * pi / 6), z)], 0.008, "steel", r, 4)
for i in range(5):
    t = 2 * pi * i / 5
    c, d = cos(t), sin(t)
    outward(mesh(f"blade{i}", [(0.1 * c - s * 0.07 * d, 1.12 + 0.1 * d + s * 0.07 * c, s * 0.08 + e) for s in (-1, 1) for e in (0, 0.012)] + [(0.64 * c - s * 0.16 * d, 1.12 + 0.64 * d + s * 0.16 * c, s * 0.05 + e) for s in (-1, 1) for e in (0, 0.012)], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], "chrome", r))
disc("hub", 0.13, 0.36, (0, 1.12, -0.06), "dark", r, "z", 18)
disc("motor", 0.2, 0.34, (0, 1.12, -0.38), "green", r, "z", 18)

r = root("studio_fogger")
box("body", (0, 0.36, 0), (0.7, 0.44, 0.5), "steel", r, 0.03)
box("base", (0, 0.1, 0), (0.76, 0.06, 0.56), "dark", r)
for x in (-0.3, 0.3):
    for z in (-0.22, 0.22): disc(f"w{x}{z}", 0.06, 0.04, (x, 0.06, z), "rubber", r, "z", 12)
disc("nozzle", 0.07, 0.3, (-0.48, 0.4, 0), "iron", r, "x", 16, r2=0.1)
upright("can", 0.12, 0.26, (0.12, 0.58, 0), "red", r, 16, bevel=0.01)
tube("handle", [(0.36, 0.5, -0.2), (0.52, 0.85, -0.2), (0.52, 0.85, 0.2), (0.36, 0.5, 0.2)], 0.018, "chrome", r, 6)
disc("dot", 0.025, 0.02, (-0.1, 0.5, 0.255), "green_l", r, "z", 12)
letters("FOG", 0.13, (0.12, 0.32, 0.253), "line", r)

r = root("studio_video")  # 2.2 m along x: where the director looks at the take
box("cart", (0, 0.42, 0), (2.1, 0.06, 0.6), "steel", r, 0.01)
box("low", (0, 0.14, 0), (2.1, 0.05, 0.6), "steel", r, 0.01)
for x in (-1.0, 1.0):
    for z in (-0.26, 0.26): (tube(f"p{x}{z}", [(x, 0.1, z), (x, 0.8, z)], 0.02, "steel", r, 6), disc(f"w{x}{z}", 0.06, 0.04, (x, 0.06, z), "rubber", r, "z", 12))
for i, x in enumerate((-0.66, 0.0, 0.66)):
    box(f"m{i}", (x, 0.76, 0.0), (0.6, 0.52, 0.42), "black", r, 0.02)
    box(f"s{i}", (x, 0.78, -0.215), (0.48, 0.38, 0.01), "scr", r, 0.004)
box("rec", (-0.4, 0.25, 0), (0.9, 0.18, 0.5), "dark", r, 0.01)
box("rec2", (0.55, 0.23, 0), (0.6, 0.14, 0.46), "black", r, 0.01)
box("hood", (0, 1.05, -0.02), (2.0, 0.02, 0.56), "black", r)

r = root("studio_fresnel")  # shines to -z, a little down
for i in range(3):
    t = 2 * pi * i / 3 + 0.5
    tube(f"leg{i}", [(0, 0.55, 0), (0.55 * cos(t), 0.03, 0.55 * sin(t))], 0.018, "dark", r, 6)
    tube(f"br{i}", [(0, 0.25, 0), (0.35 * cos(t), 0.22, 0.35 * sin(t))], 0.01, "dark", r, 5)
tube("mast", [(0, 0.2, 0), (0, 2.1, 0)], 0.022, "chrome", r, 8)
tube("yoke", [(-0.27, 2.45, 0), (-0.27, 2.15, 0), (0, 2.08, 0), (0.27, 2.15, 0), (0.27, 2.45, 0)], 0.018, "dark", r, 6)
C, S = cos(0.3), sin(0.3)
at = lambda y, z: (0, 2.45 + y * C + z * S, z * C - y * S)  # noqa
def barrel(n, q, z0, z1, mat, q2=None):
    vs = []
    for z, w in ((z0, q), (z1, q2 or q)):
        for i in range(24):
            y = w * sin(2 * pi * i / 24)
            p = at(y, z)
            vs.append((w * cos(2 * pi * i / 24), p[1], p[2]))
    outward(mesh(n, vs, [(i, (i + 1) % 24, 24 + (i + 1) % 24, 24 + i) for i in range(24)] + [tuple(range(24)), tuple(range(47, 23, -1))], mat, r, sharp=40))
barrel("can", 0.23, -0.2, 0.22, "red")
barrel("back", 0.2, 0.22, 0.3, "dark", 0.12)
barrel("rim", 0.245, -0.23, -0.19, "black")
barrel("glass", 0.2, -0.236, -0.225, "lamp")
for i in range(4):
    t = i * pi / 2
    vs = []
    for e in (0, 0.008):
        for a, q, z in ((-0.2, 0.24, -0.23), (0.2, 0.24, -0.23), (0.27, 0.42, -0.42), (-0.27, 0.42, -0.42)):
            x, y = a * cos(t) - q * sin(t), a * sin(t) + q * cos(t)
            p = at(y, z - e)
            vs.append((x, p[1], p[2]))
    outward(mesh(f"door{i}", vs, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "black", r))
tube("cable", [(0, 2.3, 0.25), (0.05, 1.5, 0.12), (0.03, 0.4, 0.06), (0.4, 0.015, 0.3), (0.9, 0.015, 0.2)], 0.012, "rubber", r, 5)

r = root("studio_chair")  # the one that folds, its back to +z
for s in (-1, 1):
    tube(f"a{s}", [(s * 0.28, 0.02, -0.2), (-s * 0.28, 0.5, -0.2)], 0.018, "oak", r, 6)
    tube(f"b{s}", [(s * 0.28, 0.02, 0.2), (-s * 0.28, 0.5, 0.2)], 0.018, "oak", r, 6)
    box(f"foot{s}", (s * 0.28, 0.02, 0), (0.04, 0.03, 0.5), "oak", r, 0.006)
    box(f"arm{s}", (s * 0.29, 0.68, 0), (0.06, 0.025, 0.5), "oak", r, 0.006)
    for z in (-0.18, 0.2): tube(f"p{s}{z}", [(s * 0.28, 0.48, z), (s * 0.28, 0.9 if z > 0 else 0.68, z)], 0.014, "oak", r, 6)
box("seat", (0, 0.49, 0), (0.54, 0.02, 0.42), "black", r, 0.006)
box("back", (0, 0.82, 0.205), (0.56, 0.18, 0.02), "black", r, 0.006)
letters("DIRECTOR", 0.085, (0, 0.79, 0.219), "line", r)

r = root("studio_redlamp")  # on a wall, its back at z 0
box("plate", (0, 0, 0.03), (1.5, 0.42, 0.06), "black", r, 0.02)
for s in (-1, 1):
    disc(f"base{s}", 0.1, 0.06, (s * 0.58, 0, 0.09), "steel", r, "z", 18)
    fl.sphere(f"bulb{s}", 0.085, (s * 0.58, -0.17, 0), M["red_l"], parent=r, segs=16, rings=10)
letters("QUIET", 0.17, (0, 0.03, 0.064), "red_l", r)
letters("STAGE TURNS", 0.085, (0, -0.13, 0.064), "line", r)

r = root("studio_brace")  # holds a flat whose back is at z 0, itself at +z
tube("up", [(0, 0.03, 1.3), (0, 2.5, 0.03)], 0.022, "lath", r, 4)
box("foot", (0, 0.03, 0.72), (0.09, 0.05, 1.4), "lath", r, 0.004)
box("post", (0, 1.35, 0.04), (0.08, 2.6, 0.05), "lath", r, 0.004)
tube("mid", [(0, 0.05, 0.7), (0, 1.25, 0.05)], 0.016, "lath", r, 4)
for i in range(2): outward(mesh(f"bag{i}", [(x * (0.16 if y < 0.1 else 0.11), y + 0.05, 1.05 + i * 0.22 + z * (0.12 if y < 0.1 else 0.07)) for y in (0.0, 0.16) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "canvas", r))

r = root("studio_flats")  # 2.4 x 7.4 m, 2.8 m high: flats on edge in a rack
for z in (-3.5, -1.2, 1.2, 3.5):
    for x in (-1.15, 1.15): box(f"p{z}{x}", (x, 1.4, z), (0.09, 2.8, 0.09), "lath", r, 0.006)
    box(f"b{z}", (0, 0.05, z), (2.3, 0.1, 0.12), "lath", r)
    box(f"t{z}", (0, 2.72, z), (2.3, 0.08, 0.09), "lath", r)
cols = ("canvas", "ply", "teal", "ply", "blood", "canvas", "ply", "gold", "ply", "cream", "ply")
for i, c in enumerate(cols):
    x = -1.0 + i * 0.2
    box(f"f{i}", (x, 1.32 - (i * 7 % 3) * 0.05, (i * 5 % 4 - 1.5) * 0.12), (0.025, 2.42 - (i * 7 % 3) * 0.1, 6.9), c, r)
    for z in (-3.0, -1.0, 1.0, 3.0): box(f"r{i}{z}", (x + 0.035, 1.3, z), (0.045, 2.3, 0.07), "lath", r)

r = root("studio_shelf")  # 2.2 m along x, 0.9 deep, 2.9 high, its things to +z
for x in (-1.07, 1.07):
    for z in (-0.4, 0.4): box(f"p{x}{z}", (x, 1.45, z), (0.07, 2.9, 0.07), "lath", r)
for i, y in enumerate((0.12, 1.0, 1.85, 2.7)): box(f"s{i}", (0, y, 0), (2.2, 0.04, 0.88), "ply", r)
box("back", (0, 1.45, -0.42), (2.14, 2.7, 0.02), "ply", r)
def vase(n, at, q, h, mat):
    upright(n + "a", q * 0.6, h * 0.55, at, mat, r, 14, r2=q)
    upright(n + "b", q, h * 0.25, (at[0], at[1] + h * 0.55, at[2]), mat, r, 14, r2=q * 0.4)
    upright(n + "c", q * 0.35, h * 0.2, (at[0], at[1] + h * 0.8, at[2]), mat, r, 12, r2=q * 0.5)
vase("v1", (-0.85, 1.02, 0.1), 0.13, 0.5, "teal"); vase("v2", (-0.5, 1.02, 0.2), 0.1, 0.36, "blood"); vase("v3", (0.9, 1.87, 0.12), 0.14, 0.6, "gold")
box("trunk", (-0.55, 0.38, 0.05), (0.85, 0.46, 0.56), "oak", r, 0.02)
for x in (-0.85, -0.25): box(f"tb{x}", (x, 0.38, 0.05), (0.05, 0.48, 0.58), "brass", r)
box("crate", (0.5, 0.4, 0.0), (0.9, 0.5, 0.6), "lath", r, 0.01)
for i in range(9): box(f"book{i}", (0.05 + i * 0.075, 1.16 + (i % 3) * 0.015, 0.1), (0.06, 0.28 + (i % 3) * 0.03, 0.22), ("blood", "oakd", "teal", "gold")[i % 4], r)
upright("globe_s", 0.1, 0.12, (-0.75, 1.87, 0.1), "oakd", r, 14)
fl.sphere("globe", 0.2, (-0.75, -0.1, 2.18), M["teal"], parent=r, segs=20, rings=14)
tube("mer", [(-0.75 + 0.23 * cos(t * pi / 12), 2.18 + 0.23 * sin(t * pi / 12), 0.1) for t in range(25)], 0.012, "brass", r, 5, cap=False)
box("clock", (-0.2, 2.1, 0.1), (0.3, 0.46, 0.2), "oak", r, 0.02)
disc("dial", 0.11, 0.01, (-0.2, 2.14, 0.205), "line", r, "z", 20)
for i in range(3): (disc(f"hat{i}", 0.2, 0.012, (0.3 + i * 0.02, 1.885 + i * 0.05, 0.05), ("oakd", "black", "canvas")[i], r, "y", 20), upright(f"hatc{i}", 0.11, 0.05, (0.3 + i * 0.02, 1.89 + i * 0.05, 0.05), ("oakd", "black", "canvas")[i], r, 16))
upright("hattop", 0.11, 0.13, (0.34, 1.99, 0.05), "canvas", r, 16, r2=0.09)

r = root("studio_ship")  # the bow of a brig, open behind: 5 m along x, on struts
prof = [(0.0, 0.0), (0.5, 0.25), (0.95, 0.9), (1.25, 1.7), (1.35, 2.5)]
vs, fs = [], []
K = 9
for i in range(K):
    u = i / (K - 1)
    x, w = -2.2 + 4.4 * u, max(0.03, (1 - u ** 2.6))
    for s in (-1, 1): vs += [(x + (y * 0.24 if u > 0.5 else 0) * u, y + 0.0 + 0.5 * u * u * (y / 2.5), s * z * w) for z, y in prof]
n = len(prof)
for i in range(K - 1):
    for s in (0, 1):
        a, c = i * 2 * n + s * n, (i + 1) * 2 * n + s * n
        fs += [((a + j, c + j, c + j + 1, a + j + 1) if s else (a + j + 1, c + j + 1, c + j, a + j)) for j in range(n - 1)]
o = mesh("hull", vs, fs, "hull_c", r, sharp=50)
o2 = mesh("inside", [(x, y, z * 0.96) for x, y, z in vs], [tuple(reversed(f)) for f in fs], "ply", r, sharp=50)
for i in range(K - 1):
    for s in (-1, 1):
        a, c = vs[i * 2 * n + (n if s > 0 else 0) + n - 1], vs[(i + 1) * 2 * n + (n if s > 0 else 0) + n - 1]
        tube(f"rail{i}{s}", [(a[0], a[1] + 0.03, a[2]), (c[0], c[1] + 0.03, c[2])], 0.06, "oakd", r, 5)
        a, c = vs[i * 2 * n + (n if s > 0 else 0) + n - 2], vs[(i + 1) * 2 * n + (n if s > 0 else 0) + n - 2]
        tube(f"wale{i}{s}", [(a[0], a[1], a[2] * 1.02), (c[0], c[1], c[2] * 1.02)], 0.05, "gold", r, 5)
tube("sprit", [(1.6, 2.6, 0), (4.2, 3.7, 0)], 0.09, "oak", r, 8, r2=0.05)
upright("mast", 0.13, 4.6, (-0.9, 0.0, 0), "oak", r, 12, r2=0.09)
tube("yard", [(-0.9, 3.8, -1.6), (-0.9, 3.8, 1.6)], 0.06, "oak", r, 7)
outward(mesh("sail", [(-0.86 + 0.22 * sin(pi * v), 3.75 - v * 1.5, -1.5 + 3 * u) for v in (0, 0.33, 0.66, 1) for u in (0, 0.25, 0.5, 0.75, 1)] + [(-0.88 + 0.22 * sin(pi * v), 3.75 - v * 1.5, -1.5 + 3 * u) for v in (0, 0.33, 0.66, 1) for u in (0, 0.25, 0.5, 0.75, 1)], [(j * 5 + i, j * 5 + i + 1, j * 5 + i + 6, j * 5 + i + 5) for j in range(3) for i in range(4)] + [(20 + j * 5 + i + 5, 20 + j * 5 + i + 6, 20 + j * 5 + i + 1, 20 + j * 5 + i) for j in range(3) for i in range(4)], "canvas", r))
for x in (-1.9, -0.6, 0.7):
    for s in (-1, 1): tube(f"strut{x}{s}", [(x, 0.03, s * 1.35), (x, 1.5, s * 0.7)], 0.045, "lath", r, 4)

r = root("studio_gate")  # stands along x, 6 m between its pillars, seen from +z and -z
for s in (-1, 1):
    box(f"pillar{s}", (s * 3.35, 2.2, 0), (0.7, 4.4, 0.7), "cream", r, 0.02)
    box(f"cap{s}", (s * 3.35, 4.48, 0), (0.9, 0.16, 0.9), "teal", r, 0.02)
    fl.sphere(f"ball{s}", 0.24, (s * 3.35, 0, 4.8), M["line"], parent=r, segs=18, rings=12)
tube("arch", [(-3.1 + 6.2 * i / 16, 4.35 + 1.0 * sin(pi * i / 16), 0) for i in range(17)], 0.05, "iron", r, 7)
tube("bar", [(-3.1, 4.3, 0), (3.1, 4.3, 0)], 0.05, "iron", r, 7)
for t in (0, 1): letters("VARDEN PICTURES", 0.5, (0, 4.52, 0.06 if not t else -0.06), "gold", r, 0.02, turn=t)
for i in range(31):
    x = -2.9 + i * 5.8 / 30
    tube(f"g{i}", [(x, 0.08, 0), (x, 3.9, 0)], 0.014, "iron", r, 5)
for y in (0.12, 2.0, 3.7): box(f"h{y}", (0, y, 0), (6.0, 0.05, 0.04), "iron", r)

r = root("studio_caravan")  # what the star's caravan has besides its walls: 2.5 m along x, 7.4 along z
for s in (-1, 1):
    for z in (-0.55, 0.55): (disc(f"w{s}{z}", 0.32, 0.18, (s * 1.12, 0.32, z), "rubber", r, "x", 22), disc(f"hb{s}{z}", 0.16, 0.2, (s * 1.12, 0.32, z), "chrome", r, "x", 14))
    box(f"arch{s}", (s * 1.29, 0.62, 0), (0.05, 0.1, 2.0), "chrome", r, 0.01)
    box(f"stripe{s}", (s * 1.306, 0.86, 0), (0.012, 0.12, 7.4), "teal", r)
roof = [(-1.32, 2.86), (-1.2, 2.98), (-0.8, 3.06), (0, 3.1), (0.8, 3.06), (1.2, 2.98), (1.32, 2.86)]
k = len(roof)
outward(mesh("roof", [(x, y, z) for z in (-3.8, 3.8) for x, y in roof], [(i, i + 1, k + i + 1, k + i) for i in range(k - 1)] + [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1)), (0, k, 2 * k - 1, k - 1)], "cream", r, sharp=35))
box("vent", (0, 3.15, 1.2), (0.5, 0.14, 0.5), "steel", r, 0.02)
tube("tow", [(0, 0.4, 3.6), (0, 0.35, 4.7)], 0.05, "dark", r, 7)
upright("jack", 0.035, 0.34, (0, 0, 4.5), "steel", r, 8)
letters("*", 0.6, (0, 1.2, 3.77), "gold", r)

r = root("sign_varden")  # over the backlot: 11 m wide, face to +z
letters("VARDEN PICTURES", 1.05, (0, 0, 0.16), "line", r, 0.05)
for y in (-0.12, 1.0): tube(f"rail{y}", [(-5.4, y, 0.06), (5.4, y, 0.06)], 0.03, "iron", r, 6)
for x in (-5, -2.5, 0, 2.5, 5): tube(f"post{x}", [(x, -0.4, 0.05), (x, 1.2, 0.05)], 0.03, "iron", r, 6)

# ---------------------------------------------------------------- the backlot's fronts
r = root("front_window")  # 1.1 x 1.7 m, origin at its sill
box("frame", (0, 0.88, 0.02), (1.24, 1.84, 0.06), "cream", r, 0.012)
for sx in (-1, 1):
    for i, y in enumerate((0.45, 1.27)): box(f"g{sx}{i}", (sx * 0.265, y, 0.052), (0.48, 0.74, 0.008), "lens", r)
box("sill", (0, 0.0, 0.09), (1.36, 0.08, 0.2), "stone", r, 0.012)
box("head", (0, 1.86, 0.07), (1.4, 0.14, 0.14), "cream", r, 0.012)
for sx in (-1, 1):
    box(f"curt{sx}", (sx * 0.4, 0.9, 0.058), (0.18, 1.5, 0.004), "blood", r)

r = root("front_door")
box("frame", (0, 1.2, 0.03), (1.4, 2.44, 0.08), "cream", r, 0.012)
box("leaf", (0, 1.12, 0.075), (1.1, 2.2, 0.03), "teal", r, 0.006)
for y, h in ((0.55, 0.7), (1.55, 0.95)):
    for sx in (-1, 1): box(f"p{y}{sx}", (sx * 0.25, y, 0.094), (0.4, h, 0.012), "teal", r, 0.012)
fl.sphere("knob", 0.035, (0.45, -0.12, 1.05), M["brass"], parent=r, segs=12, rings=8)
box("step", (0, 0.05, 0.25), (1.6, 0.1, 0.4), "stone", r, 0.01)

r = root("street_lamp")
upright("foot", 0.17, 0.35, (0, 0, 0), "iron", r, 12, r2=0.11, bevel=0.01)
upright("post", 0.055, 3.1, (0, 0.3, 0), "iron", r, 12, r2=0.04)
for y in (0.9, 3.3): upright(f"ring{y}", 0.085, 0.06, (0, y, 0), "iron", r, 14)
upright("glass", 0.12, 0.38, (0, 3.45, 0), "lamp", r, 6, r2=0.19)
upright("cap", 0.23, 0.16, (0, 3.83, 0), "iron", r, 6, r2=0.05)
for i in range(6): tube(f"rib{i}", [(0.125 * cos(i * pi / 3), 3.44, 0.125 * sin(i * pi / 3)), (0.2 * cos(i * pi / 3), 3.84, 0.2 * sin(i * pi / 3))], 0.01, "iron", r, 4)

# ---------------------------------------------------------------- the western
for key, words, fg, bg in (("saloon", "SALOON", "gold", "blood"), ("jail", "SHERIFF · JAIL", "line", "oakd"), ("bank", "BANK OF VARDEN", "gold", "teal"), ("stable", "LIVERY STABLE", "line", "oak")):
    r = root("sign_" + key)
    w = 0.62 * len(words) * 0.62 + 0.7
    box("board", (0, 0, 0.03), (w, 0.8, 0.05), bg, r, 0.01)
    for y in (-0.41, 0.41): box(f"rim{y}", (0, y, 0.05), (w + 0.08, 0.06, 0.08), "oakd", r, 0.006)
    for x in (-1, 1): box(f"side{x}", (x * w / 2, 0, 0.05), (0.06, 0.86, 0.08), "oakd", r, 0.006)
    letters(words, 0.5, (0, -0.18, 0.058), fg, r, 0.012)

r = root("west_bar")  # 2.8 m along x: who drinks stands at -z
box("body", (0, 0.52, 0), (2.7, 0.96, 0.6), "oak", r, 0.01)
box("top", (0, 1.08, 0), (2.86, 0.07, 0.74), "top", r, 0.015)
box("plinth", (0, 0.05, 0), (2.76, 0.1, 0.66), "oakd", r)
for i in range(5):
    x = -1.08 + i * 0.54
    box(f"pan{i}", (x, 0.56, -0.305), (0.4, 0.62, 0.02), "oakd", r, 0.01)
    box(f"in{i}", (x, 0.56, -0.316), (0.28, 0.48, 0.016), "oak", r, 0.01)
tube("foot", [(-1.35, 0.2, -0.46), (1.35, 0.2, -0.46)], 0.024, "brass", r, 8)
for x in (-1.1, 0, 1.1): tube(f"fb{x}", [(x, 0.2, -0.46), (x, 0.2, -0.3)], 0.014, "brass", r, 6)
for i, (x, z, h, c) in enumerate(((-0.9, 0.1, 0.28, "bottle"), (-0.78, 0.16, 0.25, "amber"), (0.2, 0.12, 0.3, "amber"), (0.9, 0.05, 0.26, "bottle"))):
    upright(f"bot{i}", 0.038, h * 0.62, (x, 1.115, z), c, r, 12)
    upright(f"nek{i}", 0.038, h * 0.38, (x, 1.115 + h * 0.62, z), c, r, 12, r2=0.013)
for i, x in enumerate((-0.4, -0.1, 0.55)): upright(f"gl{i}", 0.034, 0.08, (x, 1.115, -0.12 + i * 0.05), "lens", r, 12, r2=0.04)

r = root("west_bar_end")  # its short arm, 1.6 m along z
box("body", (0, 0.52, 0), (0.6, 0.96, 1.5), "oak", r, 0.01)
box("top", (0, 1.08, 0), (0.74, 0.07, 1.66), "top", r, 0.015)
box("plinth", (0, 0.05, 0), (0.66, 0.1, 1.56), "oakd", r)
for i in range(3): box(f"pan{i}", (0.305, 0.56, -0.48 + i * 0.48), (0.02, 0.62, 0.36), "oakd", r, 0.01)

r = root("west_table")
upright("top", 0.55, 0.045, (0, 0.74, 0), "top", r, 28, bevel=0.01)
upright("stem", 0.06, 0.7, (0, 0.05, 0), "oakd", r, 14, r2=0.045)
for i in range(4): tube(f"leg{i}", [(0, 0.24, 0), (0.22 * cos(i * pi / 2), 0.12, 0.22 * sin(i * pi / 2)), (0.36 * cos(i * pi / 2), 0.03, 0.36 * sin(i * pi / 2))], 0.03, "oakd", r, 6)
for i in range(5): box(f"card{i}", (0.05 + 0.055 * i, 0.788 + i * 0.001, 0.2 - 0.02 * i), (0.06, 0.002, 0.09), "line", r)
for i in range(3): upright(f"chip{i}", 0.02, 0.02 + i * 0.012, (-0.18 + i * 0.06, 0.785, -0.1), ("blood", "blue_c", "gold")[i], r, 12)
upright("bottle", 0.036, 0.18, (-0.2, 0.785, 0.16), "amber", r, 12); upright("neck", 0.036, 0.1, (-0.2, 0.965, 0.16), "amber", r, 12, r2=0.012)

r = root("west_piano")  # 1.6 m along x, played from -z
box("case", (0, 0.68, 0.1), (1.56, 1.3, 0.42), "oakd", r, 0.012)
box("lid", (0, 1.35, 0.08), (1.62, 0.04, 0.5), "oakd", r, 0.01)
box("shelf", (0, 0.66, -0.2), (1.5, 0.08, 0.32), "oak", r, 0.01)
box("keys", (0, 0.712, -0.24), (1.26, 0.022, 0.16), "line", r)
for i in range(36):
    if i % 7 not in (2, 6): box(f"k{i}", (-0.62 + i * 0.035, 0.729, -0.205), (0.016, 0.016, 0.095), "black", r)
for s in (-1, 1):
    box(f"cheek{s}", (s * 0.7, 0.74, -0.22), (0.1, 0.14, 0.3), "oakd", r, 0.02)
    upright(f"leg{s}", 0.035, 0.62, (s * 0.7, 0, -0.32), "oakd", r, 10, r2=0.05)
    box(f"panel{s}", (s * 0.38, 1.05, -0.115), (0.62, 0.42, 0.014), "oak", r, 0.01)
    tube(f"sconce{s}", [(s * 0.55, 1.1, -0.12), (s * 0.55, 1.06, -0.24), (s * 0.55, 1.14, -0.24)], 0.01, "brass", r, 6)
    upright(f"candle{s}", 0.013, 0.12, (s * 0.55, 1.14, -0.24), "line", r, 8)
box("music", (0, 0.94, -0.13), (0.34, 0.24, 0.01), "paper", r)

r = root("west_doors")  # both wings pushed open to +z, 1.7 m between their posts
for s in (-1, 1):
    a = 1.15
    c, d = cos(a), sin(a)
    for j, (u0, u1, y0, y1) in enumerate(((0, 0.09, 0.45, 1.6), (0.68, 0.77, 0.45, 1.5), (0.09, 0.68, 0.45, 0.56), (0.09, 0.68, 1.38, 1.5), (0.09, 0.68, 0.95, 1.03))):
        vs = [(s * (0.85 - (u * c)) + s * t * d, y, u * d + t * c) for y in (y0, y1) for u, t in ((u0, -0.017), (u1, -0.017), (u1, 0.017), (u0, 0.017))]
        outward(mesh(f"f{s}{j}", vs, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "oak", r))
    for i in range(12):
        y = (0.6 + i * 0.03) if i < 11 else 0.93
        for lo in (0, 0.47 if i < 10 else 0.4):
            u0, u1 = 0.09, 0.68
            vs = [(s * (0.85 - u * c) + s * t * d, y + lo + e, u * d + t * c) for e, t in ((0, -0.014), (0.02, 0.012), (0.026, 0.014), (0.006, -0.012)) for u in (u0, u1)]
            outward(mesh(f"l{s}{i}{lo}", vs, [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6), (6, 7, 1, 0), (0, 2, 4, 6), (1, 7, 5, 3)], "oak", r))

r = root("west_bars")  # 1 m along x (scaled to the length it is given), 2.6 m high
for y in (0.06, 1.3, 2.54): box(f"h{y}", (0, y, 0), (1.0, 0.06, 0.035), "iron", r)
for i in range(8): tube(f"b{i}", [(-0.44 + i * 0.126, 0.03, 0), (-0.44 + i * 0.126, 2.58, 0)], 0.013, "iron", r, 6)

r = root("west_bunk")  # 2 x 0.8 m
box("board", (0, 0.4, 0), (2.0, 0.05, 0.8), "lath", r, 0.006)
for x in (-0.92, 0.92):
    for z in (-0.34, 0.34): box(f"l{x}{z}", (x, 0.2, z), (0.07, 0.4, 0.07), "lath", r)
box("straw", (0, 0.47, 0), (1.9, 0.1, 0.72), "canvas", r, 0.04)
box("cover", (0.3, 0.53, 0), (1.2, 0.03, 0.78), "blanket", r, 0.012)
box("pillow", (-0.75, 0.56, 0), (0.34, 0.1, 0.5), "paper", r, 0.04)

r = root("west_desk")  # 1.8 x 0.9 m, who works at it sits at +z
box("top", (0, 0.77, 0), (1.8, 0.05, 0.9), "top", r, 0.01)
for s in (-1, 1):
    box(f"ped{s}", (s * 0.65, 0.38, 0), (0.42, 0.74, 0.8), "oak", r, 0.01)
    for i in range(3): (box(f"dr{s}{i}", (s * 0.65, 0.16 + i * 0.22, 0.405), (0.36, 0.19, 0.02), "oakd", r, 0.006), fl.sphere(f"kn{s}{i}", 0.014, (s * 0.65, -0.425, 0.16 + i * 0.22), M["brass"], parent=r, segs=8, rings=6))
box("mod", (0, 0.5, -0.38), (0.9, 0.5, 0.03), "oak", r)
box("book", (0.1, 0.81, 0.1), (0.4, 0.03, 0.28), "paper", r, 0.004)
upright("ink", 0.03, 0.05, (0.42, 0.795, 0.0), "black", r, 12)
upright("lampf", 0.07, 0.03, (-0.6, 0.795, -0.2), "brass", r, 16); upright("lampb", 0.05, 0.1, (-0.6, 0.825, -0.2), "brass", r, 16, r2=0.03); upright("lampg", 0.035, 0.18, (-0.6, 0.925, -0.2), "lamp", r, 14, r2=0.025)

r = root("west_rack")  # on a wall: guns that shoot nothing
box("back", (0, 0.3, 0.02), (1.3, 0.8, 0.03), "oakd", r, 0.006)
for i in range(3):
    y = 0.08 + i * 0.24
    tube(f"bar{i}", [(-0.5, y + 0.02, 0.09), (0.25, y + 0.02, 0.09)], 0.012, "iron", r, 7)
    box(f"stock{i}", (0.42, y - 0.02, 0.09), (0.3, 0.08, 0.03), "oak", r, 0.012)
    box(f"fore{i}", (-0.02, y, 0.09), (0.4, 0.03, 0.03), "oak", r, 0.008)
    for x in (-0.35, 0.3): box(f"peg{i}{x}", (x, y - 0.04, 0.07), (0.03, 0.03, 0.1), "oak", r)

r = root("west_teller")  # 1.9 m of the bank's counter: customers at -z
box("body", (0, 0.55, 0), (1.9, 1.06, 0.52), "oak", r, 0.01)
box("top", (0, 1.12, 0), (1.92, 0.06, 0.64), "top", r, 0.012)
for i in range(3): box(f"pan{i}", (-0.62 + i * 0.62, 0.56, -0.268), (0.48, 0.74, 0.02), "oakd", r, 0.012)
for y in (1.2, 2.1): box(f"rail{y}", (0, y, 0), (1.9, 0.05, 0.05), "brass", r, 0.006)
for i in range(20):
    x = -0.92 + i * 1.84 / 19
    if abs(x) > 0.24: tube(f"b{i}", [(x, 1.2, 0), (x, 2.1, 0)], 0.008, "brass", r, 5)
    else: tube(f"b{i}", [(x, 1.62, 0), (x, 2.1, 0)], 0.008, "brass", r, 5)
box("lintel", (0, 1.61, 0), (0.56, 0.03, 0.04), "brass", r)
for x in (-0.27, 0.27): box(f"jamb{x}", (x, 1.4, 0), (0.03, 0.44, 0.04), "brass", r)

r = root("west_safe")  # 1.3 m along x, 1.6 high, its door to +z
box("body", (0, 0.86, 0), (1.2, 1.44, 0.98), "dark", r, 0.03)
for x in (-0.45, 0.45):
    for z in (-0.36, 0.36): disc(f"w{x}{z}", 0.08, 0.08, (x, 0.08, z), "iron", r, "x", 14)
box("door", (0, 0.88, 0.5), (1.0, 1.2, 0.08), "green", r, 0.02)
box("rim", (0, 0.88, 0.543), (0.86, 1.06, 0.012), "gold", r, 0.004); box("field", (0, 0.88, 0.547), (0.82, 1.02, 0.012), "green", r, 0.004)
wheel("wheel", (0.12, 0.8, 0.62), 0.13, "brass", r, "z", 5, 0.014)
disc("dial", 0.07, 0.03, (-0.2, 0.95, 0.56), "brass", r, "z", 24)
for y in (0.45, 1.3): upright(f"hinge{y}", 0.035, 0.16, (-0.52, y, 0.54), "iron", r, 10)
letters("VARDEN", 0.12, (0, 1.2, 0.555), "gold", r)

r = root("west_hay")  # 1.2 x 0.55 x 0.8 m
box("bale", (0, 0.275, 0), (1.18, 0.53, 0.78), "hay", r, 0.05)
for x in (-0.3, 0.3): box(f"twine{x}", (x, 0.275, 0), (0.014, 0.545, 0.795), "oakd", r, 0.004)
import random  # noqa: E402
rnd = random.Random(7)
for i in range(150):
    a = rnd.random() * 6.28; f = rnd.randrange(3); l = 0.05 + rnd.random() * 0.12
    x, y, z = rnd.uniform(-0.57, 0.57), rnd.uniform(0.03, 0.52), rnd.uniform(-0.37, 0.37)
    if f == 0: y, e = 0.54, (l * cos(a), 0.012, l * sin(a))
    elif f == 1: z, e = (0.39 if a > 3 else -0.39), (l * cos(a), l * sin(a), 0.012 if a > 3 else -0.012)
    else: x, e = (0.59 if a > 3 else -0.59), (0.012 if a > 3 else -0.012, l * cos(a), l * sin(a))
    tube(f"s{i}", [(x, y, z), (x + e[0], max(0.01, y + e[1]), z + e[2])], 0.0035, "hayd" if i % 3 else "hay", r, 3)

r = root("west_trough")
for s in (-1, 1):
    box(f"side{s}", (0, 0.3, s * 0.26), (1.2, 0.46, 0.05), "lath", r, 0.006)
    box(f"end{s}", (s * 0.56, 0.3, 0), (0.05, 0.46, 0.5), "lath", r, 0.006)
    box(f"foot{s}", (s * 0.42, 0.04, 0), (0.1, 0.08, 0.62), "oakd", r)
box("floor", (0, 0.1, 0), (1.1, 0.04, 0.5), "lath", r); box("water", (0, 0.42, 0), (1.08, 0.01, 0.48), "water", r)

r = root("west_barrel")
prof = [(0.28, 0.0), (0.33, 0.24), (0.355, 0.46), (0.33, 0.68), (0.28, 0.92)]
K = 20
outward(mesh("staves", [(q * cos(2 * pi * i / K), y, q * sin(2 * pi * i / K)) for q, y in prof for i in range(K)], [(j * K + i, j * K + (i + 1) % K, (j + 1) * K + (i + 1) % K, (j + 1) * K + i) for j in range(4) for i in range(K)] + [tuple(range(K)), tuple(range(5 * K - 1, 4 * K - 1, -1))], "oak", r, sharp=50))
for y, q in ((0.06, 0.298), (0.3, 0.343), (0.62, 0.343), (0.86, 0.298)): upright(f"hoop{y}", q + 0.004, 0.045, (0, y - 0.022, 0), "iron", r, 24)
disc("head", 0.262, 0.01, (0, 0.922, 0), "lath", r, "y", 20)

r = root("west_crate")
box("in", (0, 0.45, 0), (0.74, 0.84, 0.74), "oakd", r)
for s in (-1, 1):
    for i in range(4):
        y = 0.13 + i * 0.215
        box(f"a{s}{i}", (0, y, s * 0.385), (0.8, 0.2, 0.025), "lath", r, 0.004); box(f"b{s}{i}", (s * 0.385, y, 0), (0.025, 0.2, 0.76), "lath", r, 0.004)
        box(f"t{s}{i}", (-0.3 + i * 0.2, 0.885 if s > 0 else 0.02, 0), (0.19, 0.025, 0.8), "lath", r, 0.004)
    for x in (-0.36, 0.36): box(f"c{s}{x}", (x, 0.45, s * 0.405), (0.08, 0.86, 0.02), "lath", r); 
letters("FRAGILE", 0.13, (0, 0.45, 0.399), "black", r, 0.002)

r = root("west_wagon")  # 3 m along x, 1.4 across
box("bed", (0, 0.78, 0), (2.9, 0.06, 1.1), "lath", r)
for s in (-1, 1):
    plank = [0.9, 1.08, 1.26]
    for i, y in enumerate(plank): box(f"s{s}{i}", (0, y, s * 0.55), (2.9, 0.165, 0.03), "lath", r, 0.004)
    for x in (-1.2, 0, 1.2): box(f"p{s}{x}", (x, 1.02, s * 0.58), (0.06, 0.62, 0.04), "oakd", r)
    box(f"e{s}", (s * 1.45, 1.08, 0), (0.03, 0.5, 1.1), "lath", r)
    for x, q in ((-0.95, 0.5), (1.0, 0.42)):
        tube(f"rim{s}{x}", [(x + q * cos(t * pi / 14), q + 0.02 + q * sin(t * pi / 14), s * 0.7) for t in range(29)], 0.035, "oak", r, 6, cap=False)
        tube(f"tyre{s}{x}", [(x + (q + 0.03) * cos(t * pi / 14), q + 0.02 + (q + 0.03) * sin(t * pi / 14), s * 0.7) for t in range(29)], 0.02, "iron", r, 5, cap=False)
        for i in range(12): tube(f"sp{s}{x}{i}", [(x, q + 0.02, s * 0.7), (x + q * cos(i * pi / 6), q + 0.02 + q * sin(i * pi / 6), s * 0.7)], 0.018, "oak", r, 5)
        disc(f"hub{s}{x}", 0.09, 0.2, (x, q + 0.02, s * 0.7), "oakd", r, "z", 14)
for x, q in ((-0.95, 0.52), (1.0, 0.44)): (tube(f"ax{x}", [(x, q, -0.7), (x, q, 0.7)], 0.04, "oakd", r, 6), box(f"bl{x}", (x, 0.68, 0), (0.14, 0.2, 0.9), "oakd", r))
tube("pole", [(1.4, 0.6, 0), (2.0, 0.2, 0)], 0.04, "oak", r, 6)
for i, (x, z) in enumerate(((-0.9, 0.1), (-0.2, -0.1), (0.7, 0.15))): box(f"sack{i}", (x, 1.02, z), (0.6, 0.42, 0.7), "canvas", r, 0.12)

r = root("west_well")  # 1.8 m square with its roof on two posts: a wall of stone round a shaft that is painted black
K = 12
for j in range(4):
    for i in range(K):
        t = 2 * pi * (i + (j % 2) * 0.5) / K
        c, d = cos(t), sin(t)
        vs = [(q * cos(t + a), 0.02 + j * 0.24 + y, q * sin(t + a)) for y in (0, 0.225) for q, a in ((0.62, -0.24), (0.86, -0.245), (0.86, 0.245), (0.62, 0.24))]
        outward(mesh(f"st{j}{i}", vs, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "stone" , r))
upright("dark", 0.64, 0.9, (0, 0, 0), "black", r, 20)
for s in (-1, 1): box(f"post{s}", (0, 1.15, s * 0.74), (0.12, 2.3, 0.12), "lath", r, 0.008)
disc("drum", 0.1, 1.3, (0, 1.5, 0), "oak", r, "z", 14)
tube("rope", [(0.1, 1.5, 0.1), (0.1, 1.12, 0.1)], 0.014, "hay", r, 5)
upright("bucket", 0.11, 0.24, (0.1, 0.9, 0.1), "oak", r, 14, r2=0.14)
tube("crank", [(0, 1.5, 0.82), (0, 1.5, 0.92), (0, 1.25, 0.92), (0, 1.25, 1.05)], 0.018, "iron", r, 6)
for s in (-1, 1):
    vs = [(s * 0.02, 2.62, -0.95), (s * 0.02, 2.62, 0.95), (s * 0.9, 2.12, 0.95), (s * 0.9, 2.12, -0.95)]
    outward(mesh(f"roof{s}", vs + [(x, y - 0.05, z) for x, y, z in vs], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "oakd", r))
    for i in range(4): box(f"sh{s}{i}", (s * (0.14 + i * 0.22), 2.585 - i * 0.125, 0), (0.24, 0.03, 1.94), "lath", r)
# straight planks between the posts: nobody looks through under the roof
for i in range(5): box(f"bd{i}", (0, 1.05 + i * 0.22, 0), (0.05, 0.2, 1.4), "lath", r, 0.004)

finish(OUT, "blender/generators/studio.py")
