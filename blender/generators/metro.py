"""
Kronplatz (packages/game-core/src/maps/lastTrain.ts): what no library has.

    /home/user/.venv-blender/bin/python blender/generators/metro.py [out.glb]

  metro_mid, metro_end    a coach of the train, 12.6 m along x, 2.8 m wide, its floor at 0, rails at -1.1; the end one has its cab at +x
  metro_leaf              a door's leaf, 0.8 m from x 0 to +x, 2.1 m high, its outside to +z
  metro_track             6 m of track along x: rails, blocks, the third rail at -z; origin on the bed
  metro_escalator         both sides, handrails and combs of one escalator, 1.4 m wide between them: from (0, 0) to x 12.6, 7.2 m lower
  metro_desk              the signal desk, 3.2 m along x: whoever stands at -z reads the line on it
  metro_lever             the red handle on it
  metro_transformer       2.6 x 1.7 m, 2.5 m high, with fins and three insulators
  metro_board_a .. _d     hangs from its origin, 3 m along x, lit letters on both sides: to the harbour, to the depot, the way out, no service
  metro_name              the station's name in white on green enamel, 4.6 m wide, its back at z 0 and its face to +z; origin in its middle
  metro_map               the network in a frame, 1.9 x 1.3 m, the same way round; metro_ticket: a machine that sells tickets, its back at z -0.3
  metro_gate              what one goes through with a ticket: 1.44 m along x, 0.32 m wide, 1.03 m high, its wings drawn in; readers at both ends
  metro_clock             hangs from its origin, a face to each side along x
  metro_buffer            the end of a siding, to +x
  metro_vault             8 m of the vault over the lower platforms, along x: hangs from its origin, 15.9 m wide, its feet 1.5 m lower; ribs of brick at both ends; metro_vault_end: 2 m of it
  metro_old               what the old coach has besides its walls: bogies, a rounded roof, brass rails, lamps; 16 m along x

Coordinates below are the game's: x, height, z.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import fl  # noqa: E402

fl.reset()
from shapes import *  # noqa: E402,F403
from shapes import M, box, disc, finish, materials, mesh, painted, root, tube, upright  # noqa: E402

fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))  # noqa: F405
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/metro.glb")
materials(painted())
materials({
    "ivory": fl.mat("mtivory", "#d9d2bd", rough=0.42), "oxide": fl.mat("mtoxide", "#7c2620", rough=0.42), "door": fl.mat("mtdoor", "#d79a1e", rough=0.4),
    "in": fl.mat("mtin", "#cfcab8", rough=0.6), "seat": fl.mat("mtseat", "#8a3d22", rough=0.85), "seat2": fl.mat("mtseat2", "#3b4d46", rough=0.85), "floor": fl.mat("mtfloor", "#565a5a", rough=0.8),
    "chrome": fl.mat("mtchrome", "#b9bec1", rough=0.25, metal=1), "brass": fl.mat("mtbrass", "#a98544", rough=0.35, metal=1), "black": fl.mat("mtblack", "#17191b", rough=0.6), "rubber": fl.mat("mtrubber", "#1f2123", rough=0.9),
    "glass": fl.mat("mtglass", "#5b6a6c", rough=0.06), "tube": fl.mat("mttube", "#fff6df", emission="#ffedc8", emission_strength=2.2), "head": fl.mat("mthead", "#fff8ea", emission="#fff1d6", emission_strength=3.2),
    "tail": fl.mat("mttail", "#5a0a08", emission="#ff2a1c", emission_strength=1.6), "rail": fl.mat("mtrail", "#a39b92", rough=0.3, metal=1), "block": fl.mat("mtblock", "#77746c", rough=0.95), "cover": fl.mat("mtcover", "#b9a05a", rough=0.8),
    "vault": fl.mat("mtvault", "#c9c0a8", rough=0.55), "cream": fl.mat("mtcream", "#ddd5c0", rough=0.5), "brickred": fl.mat("mtbrickred", "#7a4634", rough=0.85),
    "face": fl.mat("mtface", "#20302b", rough=0.5), "line": fl.mat("mtline", "#e3e0d2", rough=0.5), "lampg": fl.mat("mtlampg", "#0c3d20", emission="#46e08a", emission_strength=1.6), "lampr": fl.mat("mtlampr", "#4a0d0a", emission="#ff4633", emission_strength=1.6),
    "lampy": fl.mat("mtlampy", "#4a350a", emission="#ffbe45", emission_strength=1.5), "ceramic": fl.mat("mtceramic", "#7a4a33", rough=0.25), "oak": fl.mat("mtoak", "#6a4326", rough=0.55), "felt": fl.mat("mtfelt", "#3d5a45", rough=0.9),
})
L, HW, DW, H = 12.6, 1.4, 0.8, 2.2  # length and half width of a coach, half a door, height inside
DOORS = (-2.8, 2.8)


def quad(n, a, b, c, d, mat, parent):
    return mesh(n, [a, b, c, d], [(0, 1, 2, 3)], mat, parent)


def shell(r, cab):
    """The body: a section drawn round, cut open where doors and windows are."""
    x0, x1 = -L / 2 + 0.06, L / 2 - 0.06
    end = x1 - 1.52 if cab else x1
    for s in (-1, 1):
        cuts = [x0, DOORS[0] - DW, DOORS[0] + DW, DOORS[1] - DW, DOORS[1] + DW, x1]
        for k in range(0, 6, 2):
            a, e = cuts[k], cuts[k + 1]
            w = e - a
            mid = (a + e) / 2
            # below the windows: oxide red, a rounded skirt under it; an ivory band above
            box(f"low{s}{k}", (mid, 0.36, s * (HW - 0.045)), (w, 0.98, 0.09), "oxide", r, 0.012)
            box(f"strip{s}{k}", (mid, 0.87, s * (HW - 0.035)), (w, 0.035, 0.09), "chrome", r)
            box(f"up{s}{k}", (mid, 2.06, s * (HW - 0.045)), (w, 0.44, 0.09), "ivory", r, 0.012)
            box(f"in{s}{k}", (mid, 0.46, s * (HW - 0.105)), (w - 0.02, 0.92, 0.03), "in", r)
            box(f"inup{s}{k}", (mid, 2.02, s * (HW - 0.105)), (w - 0.02, 0.36, 0.03), "in", r)
            wide = w - 0.5
            n = 1 if wide < 2.6 else 2
            for p in (a + 0.125, e - 0.125): box(f"post{s}{k}{p:.1f}", (p, 1.37, s * (HW - 0.06)), (0.25, 0.96, 0.12), "ivory", r, 0.01)
            for q in range(n):
                g = wide / n
                cx = a + 0.25 + g * (q + 0.5)
                for y in (0.93, 1.81): box(f"fr{s}{k}{q}{y}", (cx, y, s * (HW - 0.055)), (g, 0.05, 0.075), "black", r)
                for e2 in (-1, 1): box(f"fv{s}{k}{q}{e2}", (cx + e2 * (g / 2 - 0.02), 1.37, s * (HW - 0.055)), (0.05, 0.9, 0.075), "black", r)
                box(f"vent{s}{k}{q}", (cx, 1.62, s * (HW - 0.055)), (g - 0.08, 0.025, 0.05), "black", r)
        for x in DOORS:
            box(f"over{s}{x}", (x, 2.19, s * (HW - 0.045)), (DW * 2, 0.18, 0.09), "ivory", r)
            box(f"sill{s}{x}", (x, -0.02, s * (HW - 0.03)), (DW * 2, 0.05, 0.1), "chrome", r)
            for e2 in (-1, 1): box(f"jamb{s}{x}{e2}", (x + e2 * (DW + 0.02), 1.05, s * (HW - 0.05)), (0.05, 2.1, 0.115), "chrome", r)
            box(f"doorlamp{s}{x}", (x, 2.36, s * (HW - 0.01)), (0.16, 0.05, 0.04), "lampy", r)
    # floor, ceiling, a rounded roof
    box("floor", (0, -0.035, 0), (L - 0.12, 0.07, HW * 2 - 0.14), "floor", r)
    box("ceil", (0, H + 0.015, 0), (L - 0.12, 0.03, HW * 2 - 0.16), "in", r)
    arc = [(HW, 2.27), (HW - 0.05, 2.4), (HW - 0.25, 2.5), (0.6, 2.56), (0, 2.58)]
    prof = arc + [(-z, y) for z, y in reversed(arc[:-1])]
    vs = [(x, y, z) for x in (x0, x1) for z, y in prof]
    m = len(prof)
    from shapes import outward
    outward(mesh("roof", vs, [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)] + [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))], "dark", r, sharp=35))
    for x in (-3.4, 3.4): box(f"ac{x}", (x, 2.6, 0), (1.9, 0.09, 1.1), "steel", r, 0.03)
    # under the floor: sole bar, boxes, bogies
    box("sole", (0, -0.24, 0), (L - 0.16, 0.34, HW * 2 - 0.12), "dark", r, 0.02)
    for x, w in ((-0.9, 1.5), (1.0, 1.3)): box(f"case{x}", (x, -0.62, 0), (w, 0.42, 2.0), "steel", r, 0.02)
    for bx in (-4.4, 4.4):
        for s in (-1, 1):
            box(f"frame{bx}{s}", (bx, -0.62, s * 0.92), (2.5, 0.16, 0.12), "dark", r, 0.02)
            for e2 in (-0.85, 0.85):
                disc(f"wheel{bx}{s}{e2}", 0.36, 0.11, (bx + e2, -0.74, s * 0.74), "rail", r, "z", 22)
                box(f"axle{bx}{s}{e2}", (bx + e2, -0.66, s * 0.98), (0.26, 0.24, 0.12), "steel", r, 0.02)
        for e2 in (-0.85, 0.85): tube(f"ax{bx}{e2}", [(bx + e2, -0.74, -0.7), (bx + e2, -0.74, 0.7)], 0.05, "dark", r, 8)
    # benches along the windows, screens beside the doors
    for s in (-1, 1):
        for a, e in ((x0 + (0.32 if cab else 0.35), DOORS[0] - DW - 0.12), (DOORS[0] + DW + 0.12, DOORS[1] - DW - 0.12), (DOORS[1] + DW + 0.12, end - 0.32)):
            if e - a < 0.6: continue
            n = max(1, round((e - a) / 0.48))
            g = (e - a) / n
            for i in range(n):
                cx, c = a + g * (i + 0.5), "seat" if (i % 4) != 3 else "seat2"
                box(f"seat{s}{a:.1f}{i}", (cx, 0.43, s * (HW - 0.36)), (g - 0.025, 0.07, 0.44), c, r, 0.025)
                box(f"back{s}{a:.1f}{i}", (cx, 0.7, s * (HW - 0.155)), (g - 0.025, 0.44, 0.06), c, r, 0.02)
            box(f"plinth{s}{a:.1f}", ((a + e) / 2, 0.2, s * (HW - 0.32)), (e - a, 0.4, 0.34), "in", r)
            for x in (a - 0.03, e + 0.03):
                box(f"scr{s}{x:.1f}", (x, 0.62, s * (HW - 0.36)), (0.025, 1.0, 0.48), "in", r)
                tube(f"grab{s}{x:.1f}", [(x, 1.1, s * (HW - 0.62)), (x, H, s * (HW - 0.62))], 0.017, "chrome", r, 7)
        tube(f"hand{s}", [(x0 + 0.2, 1.95, s * 0.62), (end - 0.2, 1.95, s * 0.62)], 0.016, "chrome", r, 7)
        for i in range(9):
            x = x0 + 0.7 + i * (end - x0 - 1.4) / 8
            tube(f"han{s}{i}", [(x, H, s * 0.62), (x, 1.95, s * 0.62)], 0.012, "chrome", r, 5)
        box(f"tube{s}", ((x0 + end) / 2, H - 0.02, s * 0.42), (end - x0 - 0.8, 0.035, 0.13), "tube", r)
        for i in range(3): box(f"ad{s}{i}", (x0 + 1.6 + i * 4.0, 1.96, s * (HW - 0.125)), (1.1, 0.22, 0.01), ("felt", "oxide", "face")[i], r)
    for x in DOORS: tube(f"pole{x}", [(x, 0, 0), (x, H, 0)], 0.019, "chrome", r, 8)
    # the way to the next coach
    for e2 in ((-1,) if cab else (-1, 1)):
        X = e2 * (L / 2 - 0.09)
        for s in (-1, 1): box(f"bulk{e2}{s}", (X, H / 2, s * 0.94), (0.1, H, 0.82), "in", r)
        box(f"bulkt{e2}", (X, 2.08, 0), (0.1, 0.24, 1.08), "in", r)
        for i in range(3):
            for s in (-1, 1): box(f"bel{e2}{i}{s}", (e2 * (L / 2 - 0.02 - i * 0.02), 1.02, s * (0.6 + 0.03 * (i % 2))), (0.03, 2.1, 0.12), "rubber", r)
    if cab:
        X = x1 - 1.5
        box("cabwall", (X - 0.02, H / 2, 0), (0.07, H, HW * 2 - 0.2), "in", r)
        box("cabdoor", (X - 0.065, 1.0, 0.2), (0.03, 1.94, 0.68), "door", r, 0.01)
        box("cabpane", (X - 0.085, 1.45, 0.2), (0.012, 0.6, 0.36), "black", r)
        disc("knob", 0.03, 0.05, (X - 0.1, 0.98, -0.05), "chrome", r, "x", 10)
        # the front: a face with one wide window, lamps under it
        f = [(HW, -0.1), (HW, 2.25), (0.9, 2.52), (-0.9, 2.52), (-HW, 2.25), (-HW, -0.1)]
        nose = [(x1 - 0.02, y, z) for z, y in f] + [(x1 + 0.06, y if y > 0 else 0.0, z * 0.93) for z, y in f]
        k = len(f)
        outward(mesh("front", nose, [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], "ivory", r))
        box("band", (x1 + 0.055, 0.45, 0), (0.03, 0.72, 2.5), "oxide", r)
        box("pane", (x1 + 0.06, 1.55, 0), (0.03, 0.86, 2.2), "glass", r, 0.02)
        box("wiper", (x1 + 0.085, 1.28, 0.3), (0.012, 0.03, 0.8), "black", r)
        box("dest", (x1 + 0.06, 2.2, 0), (0.03, 0.24, 1.3), "black", r)
        box("destl", (x1 + 0.078, 2.2, 0), (0.008, 0.14, 1.1), "lampy", r)
        for s in (-1, 1):
            disc(f"lamp{s}", 0.13, 0.05, (x1 + 0.075, 0.55, s * 0.95), "chrome", r, "x", 18)
            disc(f"beam{s}", 0.105, 0.06, (x1 + 0.08, 0.55, s * 0.95), "head", r, "x", 18)
            disc(f"tail{s}", 0.055, 0.06, (x1 + 0.078, 0.55, s * 0.68), "tail", r, "x", 12)
        box("coup", (x1 + 0.12, -0.45, 0), (0.34, 0.24, 0.3), "dark", r, 0.03)
        box("pilot", (x1 - 0.02, -0.55, 0), (0.12, 0.4, 2.3), "dark", r, 0.02)


r = root("metro_mid")
shell(r, False)
r = root("metro_end")
shell(r, True)

r = root("metro_leaf")
box("low", (0.4, 0.46, 0), (0.79, 0.92, 0.045), "door", r, 0.008)
box("top", (0.4, 1.975, 0), (0.79, 0.25, 0.045), "door", r, 0.008)
for x in (0.07, 0.73): box(f"stile{x}", (x, 1.38, 0), (0.14, 0.96, 0.045), "door", r, 0.006)
for y in (0.94, 1.83): box(f"gum{y}", (0.4, y, 0), (0.53, 0.03, 0.055), "black", r)
for x in (0.15, 0.65): box(f"gumv{x}", (x, 1.385, 0), (0.03, 0.9, 0.055), "black", r)
box("edge", (0.012, 1.05, 0), (0.024, 2.1, 0.06), "rubber", r)
box("grip", (0.1, 1.05, -0.035), (0.03, 0.34, 0.03), "chrome", r)

r = root("metro_track")
for s in (-1, 1):
    box(f"foot{s}", (0, 0.115, s * 0.7175), (6, 0.03, 0.14), "steel", r)
    box(f"web{s}", (0, 0.17, s * 0.7175), (6, 0.1, 0.025), "steel", r)
    box(f"head{s}", (0, 0.235, s * 0.7175), (6, 0.04, 0.07), "rail", r, 0.008)
for i in range(8):
    x = -2.625 + i * 0.75
    box(f"sleep{i}", (x, 0.05, 0), (0.24, 0.1, 2.2), "block", r, 0.012)
    for s in (-1, 1): box(f"clip{i}{s}", (x, 0.13, s * 0.7175), (0.12, 0.03, 0.26), "rust", r)
box("third", (0, 0.32, -1.25), (6, 0.07, 0.07), "rail", r)
box("cov", (0, 0.4, -1.27), (6, 0.03, 0.17), "cover", r)
box("covs", (0, 0.34, -1.355), (6, 0.15, 0.02), "cover", r)
for x in (-1.5, 1.5): box(f"iso{x}", (x, 0.15, -1.26), (0.1, 0.27, 0.1), "ceramic", r)

r = root("metro_escalator")
RUN, DROP = 12.6, 7.2
for s in (-1, 1):
    z = s * 0.74
    # the skirt and the glass-less steel side with its rounded head and foot
    side = [(-0.7, 0.0), (-0.7, 0.86), (0.2, 0.92), (RUN + 0.2, 0.92 - DROP), (RUN + 1.0, 0.86 - DROP), (RUN + 1.0, -DROP), (RUN, -DROP - 0.02), (0.0, -0.02)]
    k = len(side)
    vs = [(x, y, z + t) for t in (-0.035, 0.035) for x, y in side]
    outward = __import__("shapes").outward
    outward(mesh(f"side{s}", vs, [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], "steel", r))
    hand = [(-0.72, 0.5), (-0.86, 0.72), (-0.7, 0.93), (0.2, 0.99), (RUN + 0.2, 0.99 - DROP), (RUN + 1.0, 0.93 - DROP), (RUN + 1.16, 0.72 - DROP), (RUN + 1.02, 0.5 - DROP)]
    tube(f"hand{s}", [(x, y, z) for x, y in hand], 0.045, "rubber", r, 8)
    tube(f"trim{s}", [(x, y - 0.06, z) for x, y in hand[2:6]], 0.02, "chrome", r, 6)
for x, y, w in ((-0.35, 0.006, 0.62), (RUN + 0.2, -DROP + 0.006, 1.34)):
    box(f"comb{x:.1f}", (x, y, 0), (w, 0.012, 1.4), "chrome", r)
    for i in range(6): box(f"rib{x:.1f}{i}", (x - 0.25 + i * 0.1, y + 0.008, 0), (0.03, 0.008, 1.36), "black", r)
for s in (-1, 1): box(f"yel{s}", (0.03, 0.01, s * 0.6), (0.1, 0.016, 0.18), "yellow", r)

r = root("metro_desk")
box("body", (0, 0.36, 0.12), (3.2, 0.72, 0.5), "green", r, 0.02)
box("kick", (0, 0.05, 0.1), (3.1, 0.1, 0.42), "black", r)
outward = __import__("shapes").outward
top = [(-0.32, 0.74), (-0.32, 0.8), (0.06, 0.92), (0.4, 1.28), (0.44, 1.28), (0.44, 0.7)]
k = len(top)
vs = [(x, y, z) for x in (-1.62, 1.62) for z, y in top]
outward(mesh("top", vs, [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)], "felt", r))


def slope(n, x, u, w, h, mat, d=0.006):
    """A plate on the slanted face: `u` up it from its foot (0..0.495), d above it."""
    ny, nz = 0.6873, -0.7264  # the face's normal
    ty, tz = 0.7264, 0.6873
    p = lambda a, q: (x + a, 0.92 + ty * q + ny * d, 0.06 + tz * q + nz * d)  # noqa: E731
    return quad(n, p(-w / 2, u - h / 2), p(-w / 2, u + h / 2), p(w / 2, u + h / 2), p(w / 2, u - h / 2), mat, r)


slope("plate", 0, 0.25, 3.0, 0.42, "face")
for u in (0.34, 0.16): slope(f"line{u}", 0, u, 2.7, 0.014, "line", 0.01)
for x in (-1.35, 1.35): slope(f"turn{x}", x, 0.25, 0.014, 0.19, "line", 0.01)
for i, x in enumerate((-1.1, -0.7, -0.3, 0.1, 0.5, 0.9, 1.2)):
    for u in (0.34, 0.16): slope(f"dot{i}{u}", x, u, 0.05, 0.05, ("lampy", "lampg", "lampg", "lampr", "lampg", "lampy", "lampg")[(i + (u < 0.2) * 3) % 7], 0.014)
for x in (-0.5, 0.5): slope(f"st{x}", x, 0.25, 0.4, 0.05, "line", 0.01)
for i in range(12): box(f"sw{i}", (-1.3 + i * 0.12, 0.89, -0.05), (0.03, 0.05, 0.03), "chrome" if i % 3 else "lampr", r, 0.005)
box("mic", (1.2, 0.9, -0.08), (0.12, 0.03, 0.12), "black", r, 0.01)
tube("neck", [(1.2, 0.9, -0.08), (1.2, 1.12, -0.06), (1.16, 1.22, -0.16)], 0.008, "chrome", r, 6)
tube("cap", [(1.16, 1.22, -0.16), (1.14, 1.24, -0.2)], 0.02, "black", r, 8)
box("log", (0.72, 0.875, -0.1), (0.3, 0.02, 0.22), "line", r)
box("mug", (0.36, 0.92, -0.16), (0.08, 0.09, 0.08), "oxide", r, 0.02)

r = root("metro_lever")
box("base", (0, 0.02, 0), (0.16, 0.04, 0.22), "black", r, 0.01)
tube("arm", [(0, 0.03, 0.04), (0, 0.3, -0.06)], 0.014, "chrome", r, 8)
tube("grip", [(-0.06, 0.31, -0.065), (0.06, 0.31, -0.065)], 0.022, "red", r, 10)

r = root("metro_transformer")
box("base", (0, 0.08, 0), (2.6, 0.16, 1.5), "dark", r, 0.02)
box("tank", (0, 0.95, 0), (2.2, 1.6, 0.9), "green", r, 0.03)
box("lid", (0, 1.78, 0), (2.34, 0.08, 1.04), "green", r, 0.015)
for s in (-1, 1):
    for i in range(13): box(f"fin{s}{i}", (-0.96 + i * 0.16, 0.92, s * 0.62), (0.03, 1.3, 0.34), "green", r)
    tube(f"pipe{s}", [(-1.02, 1.6, s * 0.62), (1.02, 1.6, s * 0.62)], 0.045, "green", r, 8)
for i, x in enumerate((-0.7, 0, 0.7)):
    upright(f"bush{i}", 0.06, 0.6, (x, 1.8, 0), "ceramic", r, 12, r2=0.045)
    for j in range(5): upright(f"shed{i}{j}", 0.11, 0.025, (x, 1.88 + j * 0.095, 0), "ceramic", r, 14, r2=0.07)
    upright(f"pin{i}", 0.02, 0.12, (x, 2.38, 0), "chrome", r, 8)
disc("cons", 0.17, 1.0, (0.4, 2.05, -0.36), "green", r, "x", 16, bevel=0.02)
box("panel", (1.16, 1.0, 0), (0.12, 0.6, 0.5), "steel", r, 0.015)
box("warn", (1.225, 1.12, 0), (0.008, 0.22, 0.22), "yellow", r)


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


for key, big, small, mat in (("a", "4  HARBOUR", "via Sunfall Beach", "lampy"), ("b", "4  DEPOT", "ends here", "lampy"), ("c", "EXIT", "Crown Square", "lampg"), ("d", "NO SERVICE", "do not board", "lampr")):
    r = root("metro_board_" + key)
    for x in (-1.1, 1.1): tube(f"rod{x}", [(x, 0, 0), (x, -0.7, 0)], 0.018, "steel", r, 6)
    box("case", (0, -1.05, 0), (3.0, 0.7, 0.2), "dark", r, 0.02)
    for s in (-1, 1):
        box(f"face{s}", (0, -1.05, s * 0.103), (2.86, 0.58, 0.006), "black", r)
        letters(big, 0.26, (0, -1.06, s * 0.108), mat, r, turn=s < 0)
        letters(small, 0.12, (0, -1.25, s * 0.108), mat, r, turn=s < 0)

r = root("metro_name")
box("frame", (0, 0, 0.02), (4.6, 0.72, 0.04), "line", r, 0.01)
box("plate", (0, 0, 0.032), (4.5, 0.62, 0.04), "face", r, 0.008)
letters("KRONPLATZ", 0.5, (0, -0.18, 0.054), "line", r)

r = root("metro_map")
box("frame", (0, 0, 0.025), (1.9, 1.3, 0.05), "chrome", r, 0.012)
box("sheet", (0, 0, 0.048), (1.8, 1.2, 0.01), "line", r)
letters("METRO  PORT MERIDIAN", 0.085, (0, 0.48, 0.055), "face", r, 0.002)
NET = {"oxide": [(-0.8, -0.3), (-0.45, -0.3), (-0.1, 0.05), (0.35, 0.05), (0.75, 0.38)], "door": [(-0.75, 0.3), (-0.3, 0.3), (0.0, 0.05), (0.0, -0.45)], "lampg": [(-0.8, 0.05), (0.55, 0.05), (0.8, -0.2)], "tank": [(-0.45, -0.48), (-0.45, 0.1), (-0.2, 0.36), (0.3, 0.36), (0.3, -0.35), (0.8, -0.35)]}
for i, (mat, pts) in enumerate(NET.items()):
    z = 0.056 + i * 0.002
    for k in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[k], pts[k + 1]
        d = math.hypot(x1 - x0, y1 - y0)
        nx, ny = -(y1 - y0) / d * 0.013, (x1 - x0) / d * 0.013
        quad(f"ln{i}{k}", (x0 - nx, y0 - ny, z), (x1 - nx, y1 - ny, z), (x1 + nx, y1 + ny, z), (x0 + nx, y0 + ny, z), mat, r)
        n = max(1, round(d / 0.17))
        for j in range(n + (k == len(pts) - 2)):
            disc(f"st{i}{k}{j}", 0.018, 0.004, (x0 + (x1 - x0) * j / n, y0 + (y1 - y0) * j / n, z + 0.003), "black", r, "z", 8)
disc("here", 0.034, 0.006, (0.0, 0.05, 0.068), "lampr", r, "z", 14)

r = root("metro_ticket")
box("body", (0, 0.98, 0), (0.92, 1.9, 0.6), "oxide", r, 0.03)
box("foot", (0, 0.03, 0), (0.86, 0.06, 0.54), "black", r)
box("panel", (0, 1.28, 0.302), (0.8, 0.84, 0.02), "steel", r, 0.01)
box("screen", (-0.1, 1.42, 0.315), (0.46, 0.34, 0.01), "lampg", r, 0.004)
for i in range(12): box(f"key{i}", (0.24 + (i % 3) * 0.05, 1.5 - (i // 3) * 0.05, 0.316), (0.035, 0.035, 0.014), "line", r, 0.004)
box("coin", (0.29, 1.24, 0.316), (0.04, 0.08, 0.012), "chrome", r)
box("notes", (-0.1, 1.08, 0.318), (0.24, 0.05, 0.02), "black", r)
box("tray", (0, 0.72, 0.3), (0.44, 0.18, 0.03), "black", r, 0.01)
box("lip", (0, 0.635, 0.33), (0.46, 0.02, 0.08), "chrome", r)
box("head", (0, 1.83, 0.302), (0.8, 0.14, 0.02), "face", r)
letters("TICKETS", 0.1, (0, 1.795, 0.314), "line", r)

r = root("metro_gate")
box("foot", (0, 0.04, 0), (1.3, 0.08, 0.26), "black", r)
box("body", (0, 0.5, 0), (1.42, 0.9, 0.3), "steel", r, 0.05)
box("top", (0, 0.985, 0), (1.46, 0.07, 0.33), "chrome", r, 0.03)
for s in (-1, 1):
    # enamel in the colour of the station, and the slot the wing comes out of
    for x in (-0.38, 0.38): box(f"plate{s}{x}", (x, 0.5, s * 0.152), (0.5, 0.68, 0.012), "face", r, 0.01)
    box(f"slot{s}", (0, 0.56, s * 0.151), (0.05, 0.72, 0.012), "black", r)
    box(f"wing{s}", (0, 0.58, s * 0.175), (0.022, 0.6, 0.05), "glass", r, 0.006)
    # at each end: a reader that slopes towards whoever comes, a lamp under it
    box(f"head{s}", (s * 0.57, 1.05, 0), (0.24, 0.08, 0.24), "black", r, 0.03)
    disc(f"read{s}", 0.062, 0.008, (s * 0.58, 1.095, 0), "line", r, "y", 20)
    disc(f"dot{s}", 0.022, 0.01, (s * 0.58, 1.1, 0), "face", r, "y", 14)
    box(f"mouth{s}", (s * 0.42, 1.024, 0), (0.02, 0.012, 0.1), "black", r)
    box(f"screen{s}", (s * 0.712, 0.74, 0), (0.012, 0.16, 0.16), "black", r, 0.008)
    go = "lampg" if s < 0 else "lampr"
    if s < 0:
        box("bar", (-0.721, 0.735, 0), (0.006, 0.08, 0.022), go, r)
        for t in (-1, 1): tube(f"tip{t}", [(-0.722, 0.79, 0), (-0.722, 0.755, t * 0.035)], 0.009, go, r, 6)
    else: box("bar", (0.721, 0.74, 0), (0.006, 0.024, 0.1), go, r)

r = root("metro_clock")
tube("rod", [(0, 0, 0), (0, -0.5, 0)], 0.02, "steel", r, 7)
disc("case", 0.36, 0.16, (0, -0.86, 0), "dark", r, "x", 28, bevel=0.015)
for s in (-1, 1):
    disc(f"dial{s}", 0.32, 0.01, (s * 0.083, -0.86, 0), "tube", r, "x", 28)
    for i in range(12):
        t = math.pi / 6 * i
        tube(f"m{s}{i}", [(s * 0.09, -0.86 + q * math.cos(t), q * math.sin(t)) for q in (0.24 if i % 3 else 0.21, 0.29)], 0.008 if i % 3 else 0.013, "black", r, 4)
    for q, t, w in ((0.17, 0.9, 0.014), (0.26, 5.6, 0.009)): tube(f"h{s}{q}", [(s * 0.093, -0.86 - 0.04 * math.cos(t), -0.04 * math.sin(t) * s), (s * 0.093, -0.86 + q * math.cos(t), q * math.sin(t) * s)], w, "black", r, 5)

r = root("metro_buffer")
for s in (-1, 1):
    tube(f"leg{s}", [(-1.0, 0, s * 0.72), (0, 0.95, s * 0.72)], 0.06, "red", r, 8)
    tube(f"up{s}", [(0, 0, s * 0.72), (0, 1.0, s * 0.72)], 0.06, "red", r, 8)
box("beam", (0.08, 0.95, 0), (0.18, 0.3, 2.1), "red", r, 0.02)
for i in range(4): box(f"str{i}", (0.175, 0.95, -0.78 + i * 0.52), (0.008, 0.28, 0.24), "line", r)
for s in (-1, 1): disc(f"pad{s}", 0.17, 0.12, (0.26, 0.95, s * 0.72), "steel", r, "x", 18)

r = root("metro_vault")
VW, VD = 7.95, 1.45
at = lambda t, off=0.0: (-0.06 - off - VD * (1 - math.sqrt(max(0.0, 1 - t * t))) ** 0.9, t * VW)  # noqa: F405,E731  (height, z) for t from -1 to 1
bow = [math.sin(math.radians(-88 + 176 * i / 28)) for i in range(29)]  # noqa: F405


def strip(n, x0, x1, off, mat, edge=0.0):
    """A band of the vault from x0 to x1, `off` below its face; with `edge` its two sides as well."""
    k = len(bow)
    vs = [(x, *at(t, off)) for x in (x0, x1) for t in bow]
    mesh(n, vs, [(i, k + i, k + i + 1, i + 1) for i in range(k - 1)], mat, r, sharp=40)
    if edge:
        for q, x in enumerate((x0, x1)):
            vs = [(x, *at(t, o)) for o in (off, off - edge) for t in bow]
            mesh(f"{n}e{q}", vs, [((i, i + 1, k + i + 1, k + i) if q == 0 else (i, k + i, k + i + 1, i + 1)) for i in range(k - 1)], mat, r, sharp=40)


def vault(half, thin):
    strip("vault", -half, half, 0, "vault")
    for x0, x1 in ((-half, -half + 0.28), (half - 0.28, half)): strip(f"rib{x0}", x0, x1, 0.16, "brickred", 0.17)
    for x in thin: strip(f"thin{x}", x - 0.05, x + 0.05, 0.05, "cream", 0.055)
    for i in (4, 8, 12, 16, 20, 24):
        h, z = at(bow[i])
        tube(f"long{i}", [(-half + 0.28, h - 0.01, z), (half - 0.28, h - 0.01, z)], 0.05, "cream", r, 5, cap=False)


vault(4, (-2, 0, 2))
r = root("metro_vault_end")
vault(1, ())

r = root("metro_old")
OX = 8.0
arc = [(1.42, 2.6), (1.3, 2.74), (0.95, 2.9), (0.5, 2.98), (0, 3.0)]
prof = arc + [(-z, y) for z, y in reversed(arc[:-1])]
m = len(prof)
vs = [(x, y, z) for x in (-OX - 0.25, OX + 0.25) for z, y in prof]
outward(mesh("roof", vs, [(i, i + 1, m + i + 1, m + i) for i in range(m - 1)] + [tuple(range(m)), tuple(range(2 * m - 1, m - 1, -1))], "felt", r, sharp=35))
for bx in (-5, 5):
    for s in (-1, 1):
        box(f"frame{bx}{s}", (bx, 0.3, s * 1.0), (2.2, 0.14, 0.1), "dark", r, 0.02)
        for e2 in (-0.7, 0.7): disc(f"wheel{bx}{s}{e2}", 0.32, 0.1, (bx + e2, 0.32, s * 0.8), "rust", r, "z", 20)
for s in (-1, 1):
    tube(f"brass{s}", [(-5.2, 2.2, s * 0.6), (5.2, 2.2, s * 0.6)], 0.016, "brass", r, 7)
    for i in range(12):
        x = -5.0 + i * 10 / 11
        tube(f"strap{s}{i}", [(x, 2.2, s * 0.6), (x, 1.98, s * 0.6)], 0.012, "oak", r, 4)
        tube(f"ring{s}{i}", [(x + 0.055 * math.cos(t * 0.785), 1.92 + 0.055 * math.sin(t * 0.785), s * 0.6) for t in range(9)], 0.008, "brass", r, 4, cap=False)  # noqa: F405
    box(f"rail{s}", (0, 0.46, s * 1.44), (16, 0.07, 0.05), "brass", r)
for x in (-5, -1.7, 1.7, 5):
    upright(f"rose{x}", 0.09, 0.03, (x, 2.57, 0), "brass", r, 14)
    fl.sphere(f"globe{x}", 0.09, (x, 0, 2.47), M["line"], parent=r, segs=12, rings=8)

finish(OUT, "blender/generators/metro.py")
