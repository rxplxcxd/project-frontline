"""
Field 9 (packages/game-core/src/maps/paperWings.ts): what no library has.

    /home/user/.venv-blender/bin/python blender/generators/wings.py [out.glb]

  wide_*      4 m of a widebody's hull along z, its keel in the sand: open (torn end to +z), plain, door (cabin door to +x), cargo and torn
              (the hold open to +x); wide_seats, wide_galley, wide_nose
  tube_*      4 m of a small hull: plain, door (+x), doors (both sides), bones (only its ribs)
  jet_*       the engine on its stand (inlet to +z), its fan, the grid before it, beacons, the desk (whoever runs it stands at -z)
  blast_wall, noise_wall(_short), ballast_block, lamp_mast, tower_mast, wing_wall(_short), wing_bridge, wing_flat, cockpit, tail_fin
  drift, drift_hatch   heaps of sand; dead_engine, gear_leg, seat_stack, field_bus, field_sign

Every model stands with its origin on the floor in its middle unless it says otherwise. Coordinates are the game's: x, height, z.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import fl  # noqa: E402

fl.reset()
from shapes import *  # noqa: E402,F403
from shapes import M, box, disc, finish, materials, mesh, outward, painted, root, tube, upright  # noqa: E402
import random  # noqa: E402

fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))  # noqa: F405
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/wings.glb")
materials(painted())
m_ = lambda n, c, **k: fl.mat("pw" + n, c, **k)
materials({
    "white": m_("white", "#cfcbbd", rough=0.5), "belly": m_("belly", "#8d918f", rough=0.55, metal=0.4), "band": m_("band", "#8c4a2c", rough=0.55), "band2": m_("band2", "#3f6470", rough=0.55),
    "alu": m_("alu", "#a9aca8", rough=0.42, metal=0.9), "alud": m_("alud", "#6f736f", rough=0.5, metal=0.9), "prime": m_("prime", "#7d8a4c", rough=0.7), "lining": m_("lining", "#d5cfbd", rough=0.75), "liner": m_("liner", "#a5a596", rough=0.8),
    "pane": m_("pane", "#b7ac93", rough=0.35), "black": m_("black", "#17191b", rough=0.6), "rubber": m_("rubber", "#1d1e1f", rough=0.9), "titan": m_("titan", "#8a7d70", rough=0.38, metal=1), "burnt": m_("burnt", "#5b4638", rough=0.5, metal=1),
    "chrome": m_("chrome", "#b9bec1", rough=0.25, metal=1), "conc": m_("conc", "#a39c8d", rough=0.95), "hazard": m_("hazard", "#c79a1e", rough=0.6), "red": m_("red", "#93261c", rough=0.5), "seat": m_("seat", "#4b5f78", rough=0.95), "seat2": m_("seat2", "#8a5236", rough=0.95),
    "sand": m_("sand", "#c9a878", rough=1.0), "wood": m_("wood", "#8d6f4a", rough=0.88), "tarp": m_("tarp", "#77806c", rough=0.95), "strap": m_("strap", "#b5622a", rough=0.9), "lamp": m_("lamp", "#fff1cf", emission="#ffe0ae", emission_strength=2.0),
    "amber": m_("amber", "#8a5410", rough=0.15), "scr": m_("scr", "#16222c", emission="#7fd0a0", emission_strength=0.7), "gauge": m_("gauge", "#e6e1cf", rough=0.4), "wire": m_("wire", "#b0672a", rough=0.6), "grey": m_("grey", "#59605f", rough=0.6),
})
pi, cos, sin = math.pi, math.cos, math.sin  # noqa: F405
rnd = random.Random(9)
sq = lambda v: math.sqrt(max(0.0, v))  # noqa: F405, E731


def skin(n, r, yc, z0, z1, parent, tone, inner=False, cuts=(), lo=-pi, hi=pi, step=12, jag=None):
    """Part of a round wall. The angle runs from the top (0) to +x (pi/2); `tone` names the paint at an angle; `cuts`: (angle, angle, z, z)."""
    ths = {lo, hi, *(lo + (hi - lo) * i / max(1, round((hi - lo) * 180 / pi / step)) for i in range(1, max(1, round((hi - lo) * 180 / pi / step))))}
    zs = {z0, z1}
    for a, b, c, d in cuts: ths |= {a, b}; zs |= {c, d}
    for e in getattr(tone, "edges", ()): ths |= {e, -e} if lo < -e else {e}
    T, Z = sorted(ths), sorted(zs)
    T = [t for i, t in enumerate(T) if i == 0 or t - T[i - 1] > 1e-4]
    parts = {}
    for i in range(len(T) - 1):
        a, b = T[i], T[i + 1]
        mid = (a + b) / 2
        for j in range(len(Z) - 1):
            c, d = Z[j], Z[j + 1]
            if any(p < mid < q and u < (c + d) / 2 < v for p, q, u, v in cuts): continue
            parts.setdefault(tone(mid), []).append((a, b, c, d))
    for mat, cells in parts.items():
        vs, fs, index = [], [], {}
        def v(t, z):
            k = (round(t, 5), round(z, 5))
            if k not in index:
                index[k] = len(vs)
                e = jag(t) if jag and abs(z - z1) < 1e-6 else 0
                vs.append((r * sin(t), yc + r * cos(t), z + e))
            return index[k]
        for a, b, c, d in cells:
            q = [v(a, c), v(b, c), v(b, d), v(a, d)]
            fs.append(q[::-1] if inner else q)
        mesh(f"{n}{mat}{inner}", vs, fs, mat, parent, smooth=True, sharp=40)


def lip(n, r0, r1, yc, cut, mat, parent):
    """What one sees of the wall's thickness round an opening."""
    a, b, c, d = cut
    p = lambda r, t, z: (r * sin(t), yc + r * cos(t), z)  # noqa: E731
    k = 5
    for z, f in ((c, 0), (d, 1)):
        ts = [a + (b - a) * i / k for i in range(k + 1)]
        vs = [p(r, t, z) for t in ts for r in (r0, r1)]
        mesh(f"{n}l{z:.2f}", vs, [((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) if f else (2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i)) for i in range(k)], mat, parent)
    for t, f in ((a, 0), (b, 1)):
        q = [p(r0, t, c), p(r1, t, c), p(r1, t, d), p(r0, t, d)]
        mesh(f"{n}t{t:.2f}", q, [(0, 1, 2, 3) if f else (3, 2, 1, 0)], mat, parent)


def paint(bands):
    """Paint by the angle from the top: [(until angle, material)]."""
    f = lambda t: next(m for a, m in bands if abs(t) <= a + 1e-6)  # noqa: E731
    f.edges = [a for a, _ in bands[:-1]]
    return f


def ribs(n, r, yc, zs, parent, mat, lo, hi, d=0.07, w=0.05, k=18):
    for z in zs:
        ts = [lo + (hi - lo) * i / k for i in range(k + 1)]
        vs = [(q * sin(t), yc + q * cos(t), z + e) for t in ts for q, e in ((r, -w / 2), (r, w / 2), (r - d, w / 2), (r - d, -w / 2))]
        fs = [tuple(4 * i + a for a in q) for i in range(k) for q in ()]
        for i in range(k):
            for a in range(4): fs.append((4 * i + a, 4 * i + (a + 1) % 4, 4 * i + 4 + (a + 1) % 4, 4 * i + 4 + a))
        outward(mesh(f"{n}{z:.2f}", vs, fs + [(3, 2, 1, 0), tuple(4 * k + a for a in range(4))], mat, parent))


ang = lambda y, r, yc: math.acos(max(-1, min(1, (y - yc) / r)))  # noqa: F405, E731  the angle at which the wall is so high

# ---------------------------------------------------------------- the big hull
R, YC, HOLD, CAB, SKY = 3.05, 2.95, 0.45, 2.85, 5.05
LIVERY = paint([(ang(4.62, R, YC), "white"), (ang(4.5, R, YC), "band"), (ang(3.7, R, YC), "white"), (ang(3.35, R, YC), "band"), (ang(1.9, R, YC), "white"), (pi, "belly")])
tears = [rnd.uniform(-0.05, 0.62) for _ in range(40)]
jagged = lambda t: tears[int((t + pi) * 6) % 40]  # noqa: E731


def wide(name, cabin=False, hold=False, end=False, torn=False):
    r = root(name)
    cuts, inn = [], []
    if cabin:
        cuts.append((ang(4.95, R, YC), ang(CAB, R, YC), -0.65, 0.65))
        inn.append((ang(4.95, R - 0.13, YC), ang(CAB, R - 0.13, YC), -0.65, 0.65))
    if hold: cuts.append((ang(2.6, R, YC), ang(0.42, R, YC), -1.2, 1.2))
    skin("out", R, YC, -2, 2, r, LIVERY, cuts=cuts, jag=jagged if end else None)
    # the cabin's lining, with its bins; down to its floor
    a = ang(CAB, R - 0.13, YC)
    skin("in", R - 0.13, YC, -2, 1.98, r, paint([(0.62, "white"), (pi, "lining")]), inner=True, cuts=inn, lo=-a, hi=a)
    box("ceil", (0, SKY + 0.02, 0), (2.3, 0.04, 4), "white", r)
    for s in (-1, 1):
        if not (cabin and s > 0):
            box(f"bin{s}", (s * 1.93, 4.78, 0), (0.78, 0.4, 3.98), "lining", r, 0.05)
            for z in (-1, 1): box(f"bl{s}{z}", (s * 1.535, 4.72, z), (0.012, 0.3, 1.9), "white", r)
        # windows gone blind with sand, seen from both sides
        for i in range(7):
            z = -1.68 + 0.56 * i
            if cabin and s > 0 and abs(z) < 0.95: continue
            t = ang(4.12, R, YC)
            for q, w in ((R + 0.006, "pane"), (R - 0.136, "pane")):
                x, y = q * sin(t), YC + q * cos(t)
                vs = [(s * (x + dx), y + dy, z + dz) for dx, dy, dz in ((0.075, -0.18, -0.12), (0.075, -0.18, 0.12), (-0.075, 0.18, 0.12), (-0.075, 0.18, -0.12))]
                mesh(f"w{s}{i}{q:.2f}", vs, [(0, 1, 2, 3) if (s > 0) != (q > R) else (3, 2, 1, 0)], w, r)
                outward(mesh(f"wf{s}{i}{q:.2f}", [(s * (x + k * dx * 1.22 + (0.004 if q > R else -0.004)), y + dy * 1.22, z + dz * 1.3) for k in (1, 0.98) for dx, dy, dz in ((0.075, -0.18, -0.12), (0.075, -0.18, 0.12), (-0.075, 0.18, 0.12), (-0.075, 0.18, -0.12))], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "alu", r))
        # the hold: flat liners between ribs
        if not (hold and s > 0):
            box(f"liner{s}", (s * 1.95, 1.56, 0), (0.05, 2.24, 3.96), "liner", r)
            for i in range(7): box(f"lr{s}{i}", (s * 1.905, 1.56, -1.8 + i * 0.6), (0.05, 2.24, 0.06), "alud", r)
            box(f"rubbing{s}", (s * 1.9, 0.95, 0), (0.06, 0.16, 3.98), "prime", r)
        else:
            for q in (-1, 1): box(f"liner{q}", (s * 1.95, 1.56, q * 1.6), (0.05, 2.24, 0.78), "liner", r)
            for q in (-1, 1): box(f"side{q}", (s * 2.42, 1.5, q * 1.22), (1.0, 2.12, 0.04), "prime", r)
            box("over", (s * 2.42, 2.62, 0), (1.0, 0.06, 2.4), "prime", r)
    for x in (-1.1, -0.4, 0.4, 1.1): box(f"track{x}", (x, HOLD + 0.012, 0), (0.09, 0.024, 4), "alu", r)
    for i in range(8): box(f"beam{i}", (0, CAB - 0.215, -1.75 + 0.5 * i), (3.84, 0.1, 0.05), "prime", r)
    if cabin:
        lip("door", R, R - 0.13, YC, cuts[0], "alu", r)
        # the leaf, swung out and along the wall
        c, d = cuts[0][0], cuts[0][1]
        skin("leaf", R + 0.17, YC, 0.8, 2.05, r, LIVERY, lo=c, hi=d, step=8)
        skin("leafin", R + 0.1, YC, 0.8, 2.05, r, paint([(pi, "alud")]), inner=True, lo=c, hi=d, step=8)
        for y in (3.4, 4.4): tube(f"hinge{y}", [((R + 0.02) * sin(ang(y, R, YC)), y, 0.6), ((R + 0.13) * sin(ang(y, R, YC)), y, 0.95)], 0.03, "alu", r, 6)
    if hold and not torn:
        # the cargo door stands up like a lid
        t0, t1 = cuts[0][0], cuts[0][1]
        px, py = R * sin(t0), YC + R * cos(t0)
        turn = 1.9
        pts = []
        for i in range(6):
            t = t0 + (t1 - t0) * i / 5
            dx, dy = R * sin(t) - px, YC + R * cos(t) - py
            pts.append((px + 0.05 + dx * cos(turn) - dy * sin(turn), py + 0.05 + dx * sin(turn) + dy * cos(turn)))
        vs = [(x, y, z) for x, y in pts for z in (-1.18, 1.18)] + [(x - 0.03, y - 0.07, z) for x, y in pts for z in (-1.18, 1.18)]
        n = 2 * len(pts)
        fs = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(5)] + [(n + 2 * i + 2, n + 2 * i + 3, n + 2 * i + 1, n + 2 * i) for i in range(5)] + [(0, 2 * 5, n + 10, n), (1, n + 1, n + 11, 11), (0, n, n + 1, 1), (10, 11, n + 11, n + 10)]
        for i in range(5): fs += [(2 * i, 2 * i + 2, n + 2 * i + 2, n + 2 * i), (2 * i + 1, n + 2 * i + 1, n + 2 * i + 3, 2 * i + 3)]
        fs = [f for f in fs if f not in ((0, 10, n + 10, n), (1, n + 1, n + 11, 11))]
        outward(mesh("lid", vs, fs, "white", r, smooth=True, sharp=40))
        for z in (-1.05, 1.05): tube(f"strut{z}", [(R * 0.99, 2.3, z), (pts[3][0], pts[3][1], z)], 0.025, "chrome", r, 6)
    if torn:
        # bent sheet round a hole somebody has cut
        for i in range(11):
            t = cuts[0][0] + (cuts[0][1] - cuts[0][0]) * rnd.random()
            for s in ((-1,), (1,), (-1, 1))[i % 3]:
                z, w, l = s * 1.2, rnd.uniform(0.12, 0.3), rnd.uniform(0.1, 0.32)
                p = lambda tt, q, zz: (q * sin(tt), YC + q * cos(tt), zz)  # noqa: E731
                q = [p(t - w / R, R, z), p(t + w / R, R, z), p(t, R + l * 0.6, z - s * l)]
                mesh(f"tear{i}{s}", q, [(0, 1, 2)], "alu", r); mesh(f"tearb{i}{s}", q, [(2, 1, 0)], "alud", r)
    if end:
        ribs("rib", R - 0.01, YC, (1.9, 1.4), r, "prime", -pi, pi, 0.11, 0.06, 26)
        for i in range(9):
            t = -1.2 + i * 0.3
            tube(f"wire{i}", [((R - 0.16) * sin(t), YC + (R - 0.16) * cos(t), 1.9), ((R - 0.2) * sin(t + 0.05), YC + (R - 0.25) * cos(t + 0.05), 2.2 + rnd.random() * 0.4), ((R - 0.3) * sin(t), YC + (R - 0.75 - rnd.random() * 0.5) * cos(t), 2.35 + rnd.random() * 0.4)], 0.012, ("wire", "black", "red")[i % 3], r, 4)
        box("floorend", (0, CAB - 0.1, 2.06), (5.3, 0.1, 0.16), "alud", r)


wide("wide_open", end=True)
wide("wide_plain")
wide("wide_door", cabin=True)
wide("wide_cargo", hold=True)
wide("wide_torn", hold=True, torn=True)


def seat(n, x, z, mat, r, y=0.0):
    box(f"{n}c", (x, y + 0.43, z), (0.46, 0.13, 0.48), mat, r, 0.04)
    box(f"{n}b", (x, y + 0.82, z + 0.27), (0.45, 0.72, 0.11), mat, r, 0.04)
    box(f"{n}h", (x, y + 1.1, z + 0.225), (0.3, 0.18, 0.05), "lining", r, 0.02)
    box(f"{n}t", (x, y + 0.72, z + 0.335), (0.4, 0.26, 0.02), "liner", r)


r = root("wide_seats")  # three together, looking to -z
for i, x in enumerate((-0.53, 0, 0.53)): seat(f"s{i}", x, 0, "seat", r)
for x in (-0.79, -0.265, 0.265, 0.79): box(f"arm{x}", (x, 0.62, 0.02), (0.05, 0.05, 0.42), "alud", r, 0.012)
for x in (-0.5, 0.5):
    for z in (-0.18, 0.2): box(f"leg{x}{z}", (x, 0.19, z), (0.04, 0.38, 0.04), "alu", r)
    box(f"foot{x}", (x, 0.015, 0), (0.05, 0.03, 0.62), "alu", r)

r = root("wide_galley")
box("body", (0, 1.02, 0.1), (1.6, 2.04, 1.0), "lining", r, 0.01)
box("top", (0, 1.02, -0.45), (1.6, 0.04, 0.2), "chrome", r)
for i in range(4): box(f"cart{i}", (-0.58 + i * 0.385, 0.5, -0.405), (0.35, 0.92, 0.03), "alu", r, 0.008); box(f"ch{i}", (-0.58 + i * 0.385, 0.86, -0.43), (0.2, 0.025, 0.03), "red", r)
for i in range(3): box(f"up{i}", (-0.52 + i * 0.52, 1.72, -0.405), (0.48, 0.5, 0.02), "white", r, 0.008); box(f"uh{i}", (-0.52 + i * 0.52, 1.52, -0.42), (0.16, 0.02, 0.02), "alud", r)
box("oven", (0.4, 1.24, -0.405), (0.6, 0.34, 0.02), "black", r)
box("spout", (-0.4, 1.25, -0.44), (0.2, 0.16, 0.1), "chrome", r)

r = root("wide_nose")  # the point to -z, 4.2 m long
K, N = 14, 24
rows = []
for j in range(K + 1):
    u = j / K
    q, z = R * sq(1 - (1 - u) ** 2.1), -2.1 + 4.2 * u
    rows.append([(q * sin(2 * pi * i / N), YC - 0.9 * (1 - u) ** 1.6 + q * cos(2 * pi * i / N), z) for i in range(N)])
for lo, hi, mat in ((0, 9, "white"), (9, 15, "belly"), (15, 24, "white")):
    vs, fs = [], []
    for j in range(K + 1): vs += [rows[j][i % N] for i in range(lo, hi + 1)]
    w = hi - lo + 1
    for j in range(K):
        for i in range(w - 1): fs.append((j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i))
    outward(mesh(f"nose{lo}", vs, fs, mat, r, smooth=True, sharp=50))
for i in range(-3, 4):
    if not i: continue
    t = i * 0.23 - 0.09 * (1 if i > 0 else -1)
    j = 6
    def at(tt, u, up=0.02):
        q = R * sq(1 - (1 - u) ** 2.1) + up
        return (q * sin(tt), YC - 0.9 * (1 - u) ** 1.6 + q * cos(tt), -2.1 + 4.2 * u)
    outward(mesh(f"screen{i}", [at(t - 0.095, 0.27), at(t + 0.095, 0.27), at(t + 0.095, 0.42), at(t - 0.095, 0.42)] + [at(t - 0.095, 0.27, 0), at(t + 0.095, 0.27, 0), at(t + 0.095, 0.42, 0), at(t - 0.095, 0.42, 0)], [(0, 1, 2, 3), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], "black", r))

# ---------------------------------------------------------------- the small hulls
r_, yc, fl_ = 1.98, 1.86, 0.62
TUBE = paint([(ang(2.75, r_, yc), "white"), (ang(1.75, r_, yc), "band2"), (ang(1.45, r_, yc), "white"), (pi, "belly")])


def small(name, sides=(), bones=False):
    r = root(name)
    if bones:
        ribs("rib", r_, yc, (-1.9, -1.4, -0.9, -0.4, 0.1, 0.6, 1.1, 1.6), r, "prime", -2.25, 2.25, 0.09, 0.05, 20)
        for i in range(11):
            t = -2.1 + i * 0.42
            q = r_ - 0.03
            box(f"str{i}", (q * sin(t), yc + q * cos(t), 0), (0.045, 0.045, 4), "alud", r)
        skin("belly", r_, yc, -2, 2, r, TUBE, lo=ang(1.6, r_, yc), hi=pi); skin("bellyb", r_, yc, -2, 2, r, TUBE, lo=-pi, hi=-ang(1.6, r_, yc))
        skin("bin", r_ - 0.05, yc, -2, 2, r, paint([(pi, "prime")]), inner=True, lo=ang(1.6, r_, yc), hi=pi); skin("binb", r_ - 0.05, yc, -2, 2, r, paint([(pi, "prime")]), inner=True, lo=-pi, hi=-ang(1.6, r_, yc))
        return
    cuts = [((ang(2.72, r_, yc), ang(fl_, r_, yc)) if s > 0 else (-ang(fl_, r_, yc), -ang(2.72, r_, yc))) + (-0.7, 0.7) for s in sides]
    inn = [((ang(2.72, r_ - 0.1, yc), ang(fl_, r_ - 0.1, yc)) if s > 0 else (-ang(fl_, r_ - 0.1, yc), -ang(2.72, r_ - 0.1, yc))) + (-0.7, 0.7) for s in sides]
    skin("out", r_, yc, -2, 2, r, TUBE, cuts=cuts)
    a = ang(0.5, r_ - 0.1, yc)
    skin("in", r_ - 0.1, yc, -2, 2, r, paint([(0.75, "white"), (pi, "lining")]), inner=True, cuts=inn, lo=-a, hi=a)
    ribs("rib", r_ - 0.09, yc, (-1.96, 1.96), r, "prime", -a, a, 0.05, 0.06, 20)
    for c in cuts: lip(f"d{c[0]:.1f}", r_, r_ - 0.1, yc, c, "alu", r)
    for s in (-1, 1):
        for i in range(7):
            z = -1.68 + 0.56 * i
            if s in sides and abs(z) < 1: continue
            t = ang(2.18, r_, yc)
            for q in (r_ + 0.006, r_ - 0.106):
                x, y = q * sin(t), yc + q * cos(t)
                f = [(s * (x + 0.026), y - 0.15, z - 0.1), (s * (x + 0.026), y - 0.15, z + 0.1), (s * (x - 0.03), y + 0.15, z + 0.1), (s * (x - 0.03), y + 0.15, z - 0.1)]
                mesh(f"w{s}{i}{q:.2f}", f, [(0, 1, 2, 3) if (s > 0) != (q > r_) else (3, 2, 1, 0)], "pane", r)
    for s in (-1, 1):
        if s not in sides: box(f"bin{s}", (s * 1.12, 3.06, 0), (0.62, 0.3, 3.96), "lining", r, 0.05)


small("tube_plain")
small("tube_door", (1,))
small("tube_doors", (1, -1))
small("tube_bones", bones=True)


# ---------------------------------------------------------------- the engine and what belongs to it
def rings(n, prof, mat, parent, k=32, x=0.0, y=0.0, inside=False):
    """Something turned round the z axis: [(z, radius)]."""
    vs = [(x + q * cos(2 * pi * i / k), y + q * sin(2 * pi * i / k), z) for z, q in prof for i in range(k)]
    fs = [(j * k + i, j * k + (i + 1) % k, (j + 1) * k + (i + 1) % k, (j + 1) * k + i) for j in range(len(prof) - 1) for i in range(k)]
    o = outward(mesh(n, vs, fs, mat, parent, smooth=True, sharp=35))
    return o


EY = 2.55
r = root("jet_stand")  # 5.2 m along z: inlet to +z, nozzle to -z
rings("cowl", [(2.05, 1.18), (2.45, 1.2), (2.6, 1.3), (2.55, 1.4), (2.3, 1.48), (1.5, 1.5), (0.9, 1.46), (0.85, 1.3)], "white", r, 40, y=EY)
rings("duct", [(2.05, 1.18), (0.9, 1.2)], "alud", r, 40, y=EY)
rings("case", [(0.95, 1.3), (0.9, 1.02), (0.5, 0.92), (0.2, 0.8), (-0.4, 0.76), (-0.5, 0.86), (-0.7, 0.86), (-0.8, 0.74), (-1.4, 0.78), (-1.5, 0.9), (-1.7, 0.9), (-1.85, 0.8), (-2.2, 0.72), (-2.6, 0.6)], "titan", r, 36, y=EY)
rings("nozzle", [(-2.6, 0.6), (-2.6, 0.56), (-2.0, 0.6)], "burnt", r, 36, y=EY)
rings("cone", [(-2.0, 0.3), (-2.3, 0.26), (-2.58, 0.05)], "burnt", r, 24, y=EY)
mesh("dark", [(0.6 * cos(2 * pi * i / 24), EY + 0.6 * sin(2 * pi * i / 24), -2.0) for i in range(24)], [tuple(range(24)), tuple(range(24))[::-1]], "black", r)
mesh("dark2", [(1.17 * cos(2 * pi * i / 24), EY + 1.17 * sin(2 * pi * i / 24), 1.5) for i in range(24)], [tuple(range(24)), tuple(range(24))[::-1]], "black", r)
for i, z in enumerate((0.55, 0.05, -0.62, -1.1, -1.6)): disc(f"fl{i}", (0.97, 0.84, 0.9, 0.82, 0.94)[i], 0.05, (0, EY, z), "alu", r, "z", 32)
for i in range(14):  # pipes and wires along the case
    t = 2 * pi * i / 14 + 0.2
    q = 0.92 + 0.05 * (i % 3)
    tube(f"p{i}", [(q * cos(t), EY + q * sin(t), 0.75), (q * cos(t + 0.12), EY + q * sin(t + 0.12), 0.1), (q * cos(t + 0.02), EY + q * sin(t + 0.02), -0.6), ((q - 0.02) * cos(t + 0.2), EY + (q - 0.02) * sin(t + 0.2), -1.45)], (0.03, 0.02, 0.045)[i % 3], ("chrome", "wire", "alud", "black")[i % 4], r, 6)
box("gearbox", (0, EY - 0.98, -0.1), (0.9, 0.34, 1.0), "grey", r, 0.04)
for i, x in enumerate((-0.3, 0, 0.3)): disc(f"pump{i}", 0.11, 0.3, (x, EY - 1.02, 0.5), "alu", r, "z", 14)
for s in (-1, 1):  # the frame it hangs in
    for z in (-1.6, 1.2):
        box(f"leg{s}{z}", (s * 1.72 * 0.8, 2.25, z), (0.16, 4.1, 0.2), "hazard", r, 0.01)
        tube(f"stay{s}{z}", [(s * 1.38, 0.55, z), (s * 0.86, EY - 0.35, z)], 0.05, "grey", r, 8)
    box(f"beam{s}", (s * 1.38, 4.36, -0.2), (0.2, 0.26, 3.6), "hazard", r, 0.01)
    box(f"foot{s}", (s * 1.2, 0.25, -0.1), (0.5, 0.5, 4.8), "conc", r, 0.03)
for z in (-1.6, 1.2): box(f"cross{z}", (0, 4.36, z), (2.8, 0.24, 0.22), "hazard", r, 0.01); box(f"hang{z}", (0, 3.75 if z < 0 else 4.1, z), (0.2, 1.1 if z < 0 else 0.4, 0.14), "grey", r)
tube("fuel", [(1.38, 0.62, -2.2), (1.1, 0.75, -1.2), (0.6, EY - 1.15, -0.4)], 0.05, "rubber", r, 8)
tube("air", [(-1.38, 0.62, 2.2), (-1.5, 1.1, 1.0), (-0.95, EY - 0.3, 0.2)], 0.075, "hazard", r, 8)

r = root("jet_fan")  # its middle at the origin, turning round z; seen from +z
rings("spin", [(0.62, 0.02), (0.55, 0.12), (0.3, 0.27), (0.02, 0.33), (-0.06, 0.33)], "grey", r, 20)
for i in range(22):
    t = 2 * pi * i / 22
    a = lambda q, z, e: (q * cos(t + e), q * sin(t + e), z)  # noqa: E731
    vs = [a(0.3, 0.1, 0), a(0.7, 0.13, 0.06), a(1.14, 0.12, 0.1), a(1.14, -0.02, 0.24), a(0.7, -0.03, 0.24), a(0.3, -0.05, 0.22)]
    mesh(f"b{i}", vs, [(0, 1, 4, 5), (1, 2, 3, 4)], "titan", r); mesh(f"bb{i}", vs, [(5, 4, 1, 0), (4, 3, 2, 1)], "titan", r)
tube("mark", [(0.05 + 0.02 * j, 0.03 * j * (1 if j < 5 else 1.3), 0.6 - 0.06 * j) for j in range(8)], 0.018, "gauge", r, 5)

r = root("jet_grid")
for x in (-1.75, 1.75): box(f"p{x}", (x, 1.8, 0), (0.12, 3.6, 0.12), "hazard", r)
for y in (0.12, 3.54): box(f"b{y}", (0, y, 0), (3.5, 0.12, 0.12), "hazard", r)
for i in range(18): tube(f"v{i}", [(-1.62 + i * 0.19, 0.15, 0), (-1.62 + i * 0.19, 3.5, 0)], 0.012, "alu", r, 4)
for i in range(18): tube(f"h{i}", [(-1.7, 0.3 + i * 0.185, 0.015), (1.7, 0.3 + i * 0.185, 0.015)], 0.012, "alu", r, 4)
for x in (-1.75, 1.75): tube(f"s{x}", [(x, 3.0, 0), (x, 0.05, -0.6)], 0.04, "hazard", r, 6)
box("plate", (0, 1.9, 0.05), (1.0, 0.34, 0.02), "red", r)

r = root("jet_beacon")
upright("post", 0.05, 2.0, (0, 0, 0), "hazard", r, 12)
upright("base", 0.2, 0.08, (0, 0, 0), "conc", r, 16)
box("arm", (0, 2.02, 0), (0.44, 0.06, 0.1), "grey", r)
for s in (-1, 1): upright(f"l{s}", 0.085, 0.2, (s * 0.16, 2.05, 0), "amber", r, 14, r2=0.06); upright(f"c{s}", 0.095, 0.03, (s * 0.16, 2.05, 0), "black", r, 14)
box("horn", (0, 1.7, 0.09), (0.2, 0.2, 0.12), "red", r, 0.03)

r = root("jet_desk")  # 3.4 m along x; whoever runs it stands at -z
box("body", (0, 0.4, 0.06), (3.4, 0.8, 0.62), "grey", r, 0.02)
outward(mesh("slope", [(-1.7, 0.8, -0.36), (1.7, 0.8, -0.36), (1.7, 1.06, 0.36), (-1.7, 1.06, 0.36), (-1.7, 0.72, -0.36), (1.7, 0.72, -0.36), (1.7, 0.72, 0.36), (-1.7, 0.72, 0.36)], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "liner", r))
on = lambda x, d, up=0.0: (x, 0.93 + d * 0.361 + up, d)  # noqa: E731
for i in range(6):
    x, d = -1.4 + i * 0.27, 0.16
    disc(f"g{i}", 0.1, 0.03, on(x, d, 0.02), "gauge", r, "y", 18); box(f"n{i}", on(x + 0.02, d, 0.04), (0.012, 0.006, 0.12), "red", r)
for i in range(12): box(f"sw{i}", on(-1.42 + i * 0.13, -0.1, 0.03), (0.03, 0.05, 0.03), "chrome" if i % 3 else "red", r)
for x in (0.55, 0.75):  # throttle and fuel
    box(f"slot{x}", on(x, 0, 0.012), (0.05, 0.02, 0.44), "black", r)
    tube(f"lv{x}", [on(x, 0.06), on(x, -0.02, 0.24)], 0.014, "chrome", r, 6); box(f"kn{x}", on(x, -0.03, 0.27), (0.07, 0.08, 0.06), "red" if x > 0.6 else "black", r, 0.015)
box("mon", (1.25, 1.24, 0.2), (0.56, 0.42, 0.06), "black", r, 0.01); box("scr", (1.25, 1.24, 0.165), (0.5, 0.35, 0.01), "scr", r)
upright("big", 0.06, 0.05, on(0.2, -0.05, 0.01), "red", r, 16)

r = root("blast_wall")  # 4.4 m along x
outward(mesh("w", [(x, y, z) for x in (-2.2, 2.2) for y, z in ((0, -0.32), (0.18, -0.32), (0.45, -0.17), (1.35, -0.12), (1.35, 0.12), (0.45, 0.17), (0.18, 0.32), (0, 0.32))], [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)] + [tuple(range(8)), tuple(range(8, 16))], "conc", r, sharp=20))
for i in range(5): box(f"m{i}", (-1.8 + i * 0.9, 1.2, 0), (0.42, 0.16, 0.262), "hazard", r)

for name, w in (("noise_wall", 7.6), ("noise_wall_short", 5.2)):
    r = root(name)  # along x
    k = round(w / 1.9)
    for i in range(k + 1): box(f"p{i}", (-w / 2 + 0.08 + i * (w - 0.16) / k, 1.65, 0), (0.16, 3.3, 0.24), "alud", r)
    for j in range(5):
        box(f"c{j}", (0, 0.34 + j * 0.63, 0), (w - 0.1, 0.6, 0.12), ("belly", "tarp")[j % 2], r, 0.015)
    for i in range(k):
        x = -w / 2 + 0.08 + (i + 0.5) * (w - 0.16) / k
        for j in range(5):
            for s in (-1, 1): box(f"sl{i}{j}{s}", (x, 0.34 + j * 0.63, s * 0.066), (1.4, 0.34, 0.012), "black" if rnd.random() < 0.06 else "alu", r)
    box("cap", (0, 3.24, 0), (w, 0.06, 0.3), "alud", r)

r = root("ballast_block")
box("b", (0, 0.68, 0), (1.5, 1.36, 1.0), "conc", r, 0.05)
for x in (-0.45, 0.45): tube(f"e{x}", [(x - 0.1, 1.34, 0), (x - 0.08, 1.44, 0), (x + 0.08, 1.44, 0), (x + 0.1, 1.34, 0)], 0.022, "alud", r, 6)
for s in (-1, 1): box(f"n{s}", (0, 0.9, s * 0.503), (0.7, 0.3, 0.006), "hazard", r); tube(f"ch{s}", [(s * 0.76, 0.5, 0.2), (s * 0.95, 0.03, 0.4)], 0.03, "alud", r, 6)

r = root("lamp_mast")  # looks to -z
upright("p", 0.09, 7.2, (0, 0, 0), "alud", r, 12, r2=0.06)
upright("f", 0.3, 0.3, (0, 0, 0), "conc", r, 12)
box("arm", (0, 7.2, -0.05), (1.1, 0.08, 0.08), "alud", r)
for x in (-0.36, 0.36): box(f"h{x}", (x, 7.24, -0.2), (0.44, 0.3, 0.2), "black", r, 0.03); box(f"l{x}", (x, 7.18, -0.305), (0.36, 0.22, 0.01), "lamp", r)

r = root("tower_mast")
for i, (x, z, h) in enumerate(((0, 0, 4.2), (-2.6, 1.4, 2.4), (2.8, -1.2, 2.8))): upright(f"m{i}", 0.035, h, (x, 0, z), "alu", r, 8, r2=0.012)
for i in range(5): tube(f"y{i}", [(-0.5 + i * 0.05, 2.4 + i * 0.35, 0), (0.5 - i * 0.05, 2.4 + i * 0.35, 0)], 0.012, "alu", r, 5)
rings("dish", [(0.0, 0.05), (0.1, 0.35), (0.3, 0.6)], "white", r, 20, x=1.4, y=0.9)
upright("dp", 0.05, 0.9, (1.4, 0, 0), "alud", r, 8)
box("unit", (-1.2, 0.4, -1.4), (1.3, 0.8, 0.9), "liner", r, 0.03)
box("rot", (0, 4.3, 0), (1.6, 0.18, 0.12), "red", r, 0.03)


# ---------------------------------------------------------------- wings
def foil(n, c0, c1, x0, x1, t0, t1, mat, r, plane, sweep=0.0):
    """A wing between two profiles: `plane(chord position 0..1, height, along)` puts a point where it belongs."""
    pr = [(0, 0), (0.02, 0.3), (0.12, 0.78), (0.35, 1), (0.65, 0.72), (1, 0.06), (1, -0.02), (0.6, -0.3), (0.2, -0.42), (0.03, -0.22)]
    vs = []
    for c, t, at, s in ((c0, t0, x0, 0), (c1, t1, x1, sweep)): vs += [plane(s + u * c, h * t, at) for u, h in pr]
    k = len(pr)
    return outward(mesh(n, vs, [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)] + [tuple(range(k)), tuple(range(k, 2 * k))], mat, r, smooth=True, sharp=30))


for name, ln in (("wing_wall", 6.4), ("wing_wall_short", 5.2)):
    r = root(name)  # along z, 2.9 m high: wings on edge in a rack
    for i, (x, mat, h) in enumerate(((-0.34, "white", 2.88), (0.02, "alu", 2.74), (0.37, "white", 2.82))):
        a, b = (h, h - 0.5) if i % 2 else (h - 0.42, h)
        foil(f"w{i}", a, b, -ln / 2 + 0.04 * i, ln / 2 - 0.05 * i, 0.15, 0.12, mat, r, lambda c, t, z, x=x: (x + t, 0.06 + c, z))
        box(f"band{i}", (x + 0.13, 0.4, 0.4 * i), (0.012, 0.3, ln * 0.5), "band" if i != 1 else "alud", r)
    for z in (-ln / 2 + 0.5, 0, ln / 2 - 0.5):
        box(f"base{z}", (0, 0.06, z), (1.12, 0.14, 0.2), "wood", r, 0.01)
        for s in (-1, 1): box(f"up{s}{z}", (s * 0.52, 1.1, z), (0.09, 2.2, 0.14), "wood", r, 0.01)
        tube(f"st{z}", [(-0.52, 2.1, z), (-0.2, 2.98, z), (0.25, 2.96, z), (0.52, 2.1, z)], 0.02, "strap", r, 4)
    foil("skin", 2.3, 2.5, -ln / 2 + 0.3, ln / 2 - 0.6, 0.02, 0.02, "alu", r, lambda c, t, z: (0.6 - 0.05 * c + t, 0.02 + c, z))

r = root("wing_bridge")  # 20.8 m along z, its walkway 1.5 m wide at 3.1 m; stands on trestles
Y = 3.1
for s in (-1, 1):
    outward(mesh(f"wing{s}", [(x, y, z) for z, k in ((0, 1.0), (s * 10.4, 0.86)) for x, y in ((-0.75, Y), (0.75, Y), (0.75 + 0.5 * k, Y - 0.12), (0.7, Y - 0.3 * k), (-0.6, Y - 0.34 * k), (-0.75 - 0.32 * k, Y - 0.2))], [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)] + [tuple(range(6)), tuple(range(6, 12))], "alu", r, sharp=25))
    box(f"walk{s}", (0, Y + 0.004, s * 5.2), (1.1, 0.012, 10.3), "grey", r)
    for x in (-0.56, 0.56): box(f"line{s}{x}", (x, Y + 0.008, s * 5.2), (0.05, 0.012, 10.3), "red", r)
    box(f"letters{s}", (1.02, Y - 0.07, s * 6), (0.3, 0.012, 2.4), "band", r)
    for z in (1.6, 9.0):
        for x in (-0.55, 0.55): box(f"t{s}{z}{x}", (x, (Y - 0.3) / 2, s * z), (0.13, Y - 0.3, 0.13), "wood", r)
        for y in (0.5, Y - 0.42): box(f"tc{s}{z}{y}", (0, y, s * z), (1.5, 0.12, 0.16), "wood", r)
        tube(f"tx{s}{z}", [(-0.55, 0.5, s * z), (0.55, Y - 0.5, s * z)], 0.045, "wood", r, 4)

r = root("wing_flat")  # 7.6 m along x on low cradles, 2.6 m deep, 1.0 m high
foil("w", 2.6, 1.7, -3.8, 3.8, 0.34, 0.2, "white", r, lambda c, t, x: (x, 0.66 + t, c - 1.3), 0.5)
box("flap", (-1.6, 0.68, 1.1), (3.2, 0.07, 0.5), "alu", r, 0.02)
box("root", (-3.82, 0.7, -0.2), (0.06, 0.42, 1.8), "prime", r)
for x in (-2.8, 0, 2.6): box(f"c{x}", (x, 0.28, 0.0), (0.2, 0.56, 1.9), "wood", r, 0.01)
disc("tank", 0.2, 0.05, (-1.0, 1.0, -0.4), "alud", r, "y", 14)

# ---------------------------------------------------------------- the two posts
r = root("cockpit")  # 3.2 m along x, open to +z, looking out to -z over a sill 1 m high; a wall to +x
for s, x in ((-1, -1.6), (1, 1.56)): box(f"side{s}", (x, 0.5 if s < 0 else 0.95, -0.35), (0.08, 1.0 if s < 0 else 1.9, 2.5), "white", r, 0.02)
box("sill", (0, 0.5, -1.5), (3.2, 1.0, 0.2), "white", r, 0.03)
box("stripe", (0, 0.72, -1.61), (3.2, 0.2, 0.02), "band2", r)
for i, x in enumerate((-1.55, -0.62, 0.62, 1.52)): tube(f"post{i}", [(x, 0.98, -1.52), (x * 0.92, 1.95, -1.0)], 0.045, "white", r, 6)
outward(mesh("brow", [(-1.5, 1.93, -1.06), (1.5, 1.93, -1.06), (1.5, 2.06, 0.9), (-1.5, 2.06, 0.9), (-1.5, 1.99, -1.06), (1.5, 1.99, -1.06), (1.5, 2.12, 0.9), (-1.5, 2.12, 0.9)], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "white", r))
for x in (-1.45, 1.45): tube(f"bp{x}", [(x, 0, 0.85), (x, 2.08, 0.85)], 0.035, "prime", r, 6)
box("panel", (0, 0.86, -1.2), (2.9, 0.34, 0.4), "black", r, 0.03)
for i in range(10): disc(f"g{i}", 0.07, 0.02, (-1.2 + i * 0.27, 0.9, -0.99), "gauge", r, "z", 14)
for i in range(3): box(f"sc{i}", (-0.8 + i * 0.8, 0.76, -0.99), (0.2, 0.1, 0.015), "scr", r)
box("pedestal", (0, 0.35, -0.75), (0.4, 0.7, 0.5), "black", r, 0.03)
for i in range(3): tube(f"th{i}", [(-0.1 + i * 0.1, 0.7, -0.72), (-0.1 + i * 0.1, 0.88, -0.66)], 0.014, "gauge", r, 5)
for x in (-0.75, 0.75):
    seat(f"s{x}", x, -0.15, "seat2", r)
    tube(f"y{x}", [(x, 0.1, -0.95), (x, 0.68, -0.8)], 0.025, "alud", r, 6); tube(f"yh{x}", [(x - 0.16, 0.8, -0.8), (x - 0.13, 0.68, -0.78), (x + 0.13, 0.68, -0.78), (x + 0.16, 0.8, -0.8)], 0.02, "black", r, 6)
box("floor", (0, 0.012, -0.35), (3.1, 0.024, 2.4), "grey", r)

r = root("tail_fin")  # 4.2 m along x at its foot, 7.4 m high, a hand thick
foil("fin", 4.2, 1.8, 0.1, 7.4, 0.16, 0.09, "white", r, lambda c, t, y: (c - 2.1, y, t), 2.2)
foil("stripe", 3.115, 2.49, 3.4, 5.3, 0.136, 0.118, "band2", r, lambda c, t, y: (c - 1.105, y, t), 0.572)
box("rud", (2.06, 1.4, 0), (0.04, 2.2, 0.05), "alud", r)
for s in (-1, 1): tube(f"st{s}", [(-0.6, 2.6, 0), (-0.6, 0.05, s * 1.3)], 0.06, "wood", r, 6); tube(f"su{s}", [(1.4, 2.6, 0), (1.4, 0.05, s * 1.3)], 0.06, "wood", r, 6)


# ---------------------------------------------------------------- sand, and what lies about
def heap(name, w, d, h):
    r = root(name)  # w along x
    nx, nz = 18, 14
    vs = []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = -1 + 2 * i / nx, -1 + 2 * j / nz
            x, z = u * (w / 2 + 0.55), v * (d / 2 + 0.75)
            f = max(0, 1 - abs(u) ** 5) * (0.5 + 0.5 * cos(pi * max(-1, min(1, v * 0.98)))) ** 0.75
            y = h * f * (1 + 0.05 * sin(u * 5 + 1) + 0.035 * sin(v * 9 + u * 3)) - 0.03
            vs.append((x, max(-0.06, y), z + 0.16 * f * sin(u * 3)))
    fs = [(j * (nx + 1) + i + 1, j * (nx + 1) + i, (j + 1) * (nx + 1) + i, (j + 1) * (nx + 1) + i + 1) for j in range(nz) for i in range(nx)]
    o = mesh("s", vs, fs, "sand", r, smooth=True, sharp=80)
    return o


heap("drift", 2.6, 1.7, 2.1)
heap("drift_hatch", 3.4, 1.6, 2.3)

r = root("dead_engine")  # on a pallet, 2.6 m along x, 1.5 m high
box("pal", (0, 0.1, 0), (2.5, 0.18, 1.5), "wood", r, 0.01)
for x in (-0.8, 0.8): box(f"cr{x}", (x, 0.35, 0), (0.16, 0.5, 1.2), "hazard", r, 0.01)
PROF = [(-1.3, 0.34), (-1.0, 0.46), (-0.4, 0.5), (0.2, 0.52), (0.5, 0.62), (0.9, 0.62), (1.0, 0.5)]
K = 24
vs = [(z, 0.94 + q * cos(2 * pi * i / K), q * sin(2 * pi * i / K)) for z, q in PROF for i in range(K)]
outward(mesh("core", vs, [(j * K + i, j * K + (i + 1) % K, (j + 1) * K + (i + 1) % K, (j + 1) * K + i) for j in range(len(PROF) - 1) for i in range(K)] + [tuple(range(K)), tuple(range(len(vs) - K, len(vs)))], "titan", r, smooth=True, sharp=30))
for i in range(9):
    t = 2 * pi * i / 9
    tube(f"p{i}", [(-0.95, 0.94 + 0.52 * cos(t), 0.52 * sin(t)), (0.1, 0.94 + 0.58 * cos(t + 0.2), 0.58 * sin(t + 0.2)), (0.5, 0.94 + 0.66 * cos(t), 0.66 * sin(t))], 0.022, ("wire", "alu", "black")[i % 3], r, 5)
box("tarp", (0.75, 1.42, 0), (0.9, 0.3, 1.0), "tarp", r, 0.12)

r = root("gear_leg")  # a main gear lying propped up, 1.2 x 1.4 m, 1.5 m high
for x in (-0.4, 0.4):
    disc(f"t{x}", 0.56, 0.36, (x, 0.56, 0), "rubber", r, "x", 28, bevel=0.07); disc(f"r{x}", 0.28, 0.375, (x, 0.56, 0), "alu", r, "x", 20)
tube("ax", [(-0.5, 0.56, 0), (0.5, 0.56, 0)], 0.09, "alud", r, 10)
tube("leg", [(0, 0.56, 0), (0, 1.5, -0.5)], 0.11, "chrome", r, 12); tube("cyl", [(0, 1.0, -0.24), (0, 1.75, -0.64)], 0.16, "white", r, 12)
tube("brace", [(0.02, 1.2, -0.35), (0.4, 0.05, -0.95)], 0.05, "white", r, 6); tube("brace2", [(-0.02, 1.2, -0.35), (-0.4, 0.05, -0.95)], 0.05, "white", r, 6)

r = root("seat_stack")  # rows thrown on a heap: 2.2 x 1.4 m, 1.5 m high
for i, (x, y, z, mat) in enumerate(((-0.55, 0, 0.1, "seat"), (0, 0, 0.1, "seat"), (0.55, 0, 0.1, "seat"), (-0.3, 0.52, -0.05, "seat2"), (0.25, 0.52, -0.05, "seat2"), (0.8, 0.0, -0.45, "seat2"), (-0.9, 0.0, -0.4, "seat"))): seat(f"s{i}", x, z, mat, r, y - 0.32 if y == 0 else y)

r = root("field_bus")  # an airport bus, 8.6 m along x, half in the sand: 2.0 m of it stand out
box("low", (0, 0.42, 0), (8.6, 0.9, 2.6), "band2", r, 0.06)
box("up", (0, 1.62, 0), (8.6, 0.72, 2.6), "white", r, 0.1)
box("roof", (0, 2.02, 0), (8.3, 0.12, 2.3), "white", r, 0.05)
for s in (-1, 1):
    box(f"g{s}", (0, 1.08, s * 1.27), (8.2, 0.62, 0.05), "pane", r)
    for i in range(8): box(f"m{s}{i}", (-4.1 + i * 1.171, 1.08, s * 1.285), (0.08, 0.66, 0.05), "black", r)
    box(f"door{s}", (s * 1.75, 0.95, s * 1.3), (1.1, 1.5, 0.03), "grey", r)
box("front", (4.3, 1.1, 0), (0.04, 0.72, 2.2), "pane", r); box("sign", (4.31, 1.68, 0), (0.03, 0.24, 1.5), "black", r)
for i, (x, w) in enumerate(((-3.2, 2.6), (-0.4, 3.2), (2.9, 2.2))): box(f"sill{i}", (x, 0.05, 1.42), (w, 0.3, 0.7), "sand", r, 0.12)

r = root("field_sign")  # 3.2 m along x, 2.6 m high, face to +z
for x in (-1.3, 1.3): box(f"p{x}", (x, 1.3, 0), (0.12, 2.6, 0.1), "alud", r)
box("b", (0, 1.95, 0.07), (3.2, 1.2, 0.05), "band2", r, 0.01)


def letters(s, size, at, mat, parent, depth=0.004):
    c = bpy.data.curves.new("t" + s, "FONT")  # noqa: F405
    c.body, c.size, c.extrude, c.align_x, c.resolution_u = s, size, depth, "CENTER", 2
    f = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    if os.path.exists(f): c.font = bpy.data.fonts.load(f, check_existing=True)  # noqa: F405
    o = bpy.data.objects.new("t" + s, c)  # noqa: F405
    bpy.context.scene.collection.objects.link(o)  # noqa: F405
    bpy.context.view_layer.objects.active = o  # noqa: F405
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")  # noqa: F405
    o = bpy.context.view_layer.objects.active  # noqa: F405
    o.select_set(False)
    o.data.materials.clear()
    o.data.materials.append(M[mat])
    o.rotation_euler = (pi / 2, 0, 0)
    o.location = (at[0], -at[2], at[1])
    o.parent = parent


letters("FIELD 9", 0.52, (0, 1.98, 0.1), "gauge", r)
letters("LONG STAY PARKING", 0.2, (0, 1.56, 0.1), "gauge", r)

finish(OUT, "blender/generators/wings.py")
