"""Paints the ground of an island for its map: what grows or lies where, heights by colour, the sea by its depth, roads and rails. No light:
chart.py builds it up and lights it. Called by plan.ts. Needs numpy, scipy and Pillow."""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

DIR, OUT = sys.argv[1:3]
M = json.load(open(f"{DIR}/map.json"))
NX, NZ, CELL, X0, Z0 = M["nx"], M["nz"], M["cell"], M["x0"], M["z0"]
BIG = 4800
K = BIG / ((NX - 1) * CELL)  # pixels per metre
W, H = BIG, round((NZ - 1) * CELL * K)
rng = np.random.default_rng(7)

yy, xx = np.meshgrid((np.arange(H) + 0.5) / K / CELL, (np.arange(W) + 0.5) / K / CELL, indexing="ij")


def field(name, kind=np.float32):
    return np.fromfile(f"{DIR}/{name}", kind).reshape(NZ, NX)


def grow(a, order=3):
    return nd.map_coordinates(a.astype(np.float32), [yy, xx], order=order, mode="nearest")


def noise(scale, octaves=4):
    out, amp = np.zeros((H, W), np.float32), 1.0
    for o in range(octaves):
        s = scale / 2**o
        g = rng.standard_normal((int(H / s) + 4, int(W / s) + 4)).astype(np.float32)
        gy, gx = np.meshgrid(np.arange(H) / s, np.arange(W) / s, indexing="ij")
        out += amp * nd.map_coordinates(g, [gy, gx], order=3 if s > 3 else 1, mode="reflect")
        amp *= 0.55
    return out / out.std()


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, k):
    return a + (b - a) * (k[..., None] if k.ndim == 2 else k)


def rgb(hexa):
    return np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


h0, w0, m0 = field("h.f32"), field("w.f32"), field("m.u8", np.uint8)
h = grow(h0)
# the level of the water goes on under its banks, so that the shore is where both meet and not where a cell ends
wet = w0 > h0
near = nd.distance_transform_edt(~wet, return_distances=False, return_indices=True)
level = grow(nd.gaussian_filter(w0[tuple(near)], 1.0), 1)
close = grow(nd.distance_transform_edt(~wet).astype(np.float32), 1)
deep = np.where(close < 2.2, level - h, -1.0)
deep = nd.gaussian_filter(deep, 0.7)
fresh = level > M["sea"] + 0.4
land = 1 - step(-0.12, 0.12, deep)
n1, n2, n3 = noise(260), noise(60), noise(9, 3)

# ---------------------------------------------------------------- the ground
COL = {
    "sand": "#dfcfa0", "grass": "#667f42", "rock": "#99917f", "mud": "#7f8a55", "road": "#a3a09a", "pad": "#b7b3a8", "basalt": "#57504c", "lava": "#d9481a",
    "forest": "#4f7040", "field": "#ad8a5a", "crop": "#cdb765", "ballast": "#918a7e", "dirt": "#b09570",
}
ground = np.zeros((H, W, 3), np.float32)
total = np.zeros((H, W), np.float32)
share = {}
# (edges of natural ground wander a little, as no wood ends along squares)
wy, wx = yy + n2 * 0.55 + n3 * 0.2, xx + noise(60) * 0.55 + n3 * 0.2
for name, i in M["mats"].items():
    mask = (m0 == i).astype(np.float32)
    if not mask.any() or name not in COL:
        continue
    built = name in ("road", "pad", "field", "crop", "ballast")
    k = nd.map_coordinates(nd.gaussian_filter(mask, 0.35 if built else 0.9), [yy, xx] if built else [wy, wx], order=1, mode="nearest")
    k = step(0.25, 0.75, k) + 1e-4
    share[name] = k
    ground += k[..., None] * rgb(COL[name])
    total += k
ground /= total[..., None]
S = {k: v / total for k, v in share.items()}
wild = np.clip(S.get("grass", 0) + 0.55 * S.get("forest", 0) + S.get("mud", 0) * 0.8, 0, 1)
# heights by colour: lush below, straw above, bare on top
hs = nd.gaussian_filter(h, 3)
tint = np.zeros_like(ground)
rows = [(0, "#5f7a3d"), (18, "#667f42"), (45, "#7f8a52"), (80, "#b9ae78"), (115, "#b3a58a"), (155, "#d9d3c6")]
for c in range(3):
    tint[..., c] = np.interp(hs + n1 * 3 + n2 * 1.5, [r[0] for r in rows], [rgb(r[1])[c] for r in rows])
ground = mix(ground, tint, wild * 0.72)
# meadows are not one green: thickets, dry places
ground = mix(ground, rgb("#40562c"), step(0.35, 1.5, n2 + 0.4 * n1 + 0.35 * n3) * wild * 0.62)
ground = mix(ground, rgb("#96905a"), step(0.7, 1.9, noise(110) + 0.3 * n3) * wild * 0.42)
gy, gx = np.gradient(nd.gaussian_filter(h, 1.0), 1 / K)
slope = np.hypot(gx, gy)
ground = mix(ground, rgb("#8f8675") + n3[..., None] * 7, step(0.34, 0.75, slope + 0.05 * n3 + 0.04 * n2) * np.clip(1 - S.get("basalt", 0) - S.get("pad", 0) - S.get("road", 0), 0, 1) * 0.85)
ground *= (1 + 0.035 * n1 * wild + 0.03 * n2 * wild + 0.028 * n3)[..., None]
# ploughed rows
for name, turn in (("field", 0), ("crop", 1)):
    if name in S:
        ground *= (1 + 0.07 * S[name] * np.sin((xx if turn else yy) * CELL * 2 * np.pi / 7))[..., None]
# the wood as crowns
if "forest" in S:
    crowns = nd.gaussian_filter(rng.random((H, W), np.float32), 1.6)
    crowns = (crowns - crowns.mean()) / crowns.std()
    ground *= (1 + 0.1 * S["forest"] * crowns)[..., None]

img = ground
if "lava" in S:
    glow = nd.gaussian_filter(S["lava"], 14)
    img = mix(img, rgb("#ff7a2a") * (1 + 0.12 * n3[..., None]), np.clip(S["lava"] * 0.75, 0, 1))
    img += glow[..., None] * np.array([110, 34, 6], np.float32)

# ---------------------------------------------------------------- water
off = nd.distance_transform_edt(deep <= 0).astype(np.float32) / K  # to the next shore on land
out = nd.distance_transform_edt(deep > 0).astype(np.float32) / K  # and from it into the water (m)
d = np.maximum(deep, 0)
sea = np.zeros_like(img)
rows = [(0, "#9fded0"), (1.5, "#5fc4c4"), (4, "#2b96ab"), (8, "#1a6680"), (13, "#124a62"), (17, "#0e3b50")]
for c in range(3):
    sea[..., c] = np.interp(d + n2 * 0.25, [r[0] for r in rows], [rgb(r[1])[c] for r in rows])
far = step(20, 520, out)
sea = mix(sea, rgb("#0a2f42"), far * 0.75 * step(6, 14, d))
sea *= (1 + 0.03 * n1 + 0.02 * n2 + 0.014 * n3)[..., None]
river = mix(np.broadcast_to(rgb("#6fb3c6"), img.shape), rgb("#2f7898"), step(0, 3.5, d))
sea = np.where((fresh)[..., None], river * (1 + 0.02 * n2[..., None]), sea)
salt = ~fresh
for z, k in ((3, 0.2), (8, 0.16), (13, 0.12)):
    q = nd.gaussian_filter(d, 2)
    g = np.hypot(*np.gradient(q))
    sea = mix(sea, rgb("#d9f2f0"), np.clip(1 - np.abs(q - z) / np.maximum(g, 1e-3), 0, 1) * k * (g > 0.01) * salt)
# surf, and the rings charts draw round a coast
surf = (np.exp(-((out - 4 - 3 * n3) / 4.5) ** 2) * 0.8 + np.exp(-((out - 17 - 5 * n3 - 3 * n2) / 3.4) ** 2) * 0.42 * np.clip(0.6 + n2, 0, 1)) * salt
sea = mix(sea, rgb("#f3fbf8"), surf)
img = mix(sea, img, land)
# the shore line
edge = np.clip(1.15 - np.abs(np.where(deep > 0, out, off)) * K / 1.1, 0, 1)
img = mix(img, np.where(fresh[..., None], rgb("#2b6079"), rgb("#6d6040")), edge * np.where(fresh, 0.55, 0.45))

# ---------------------------------------------------------------- what stands there, drawn twice as large
Q = 2
X, Z = (lambda x: (x - X0) * K * Q), (lambda z: (z - Z0) * K * Q)


def layer():
    p = Image.new("RGBA", (W * Q, H * Q), (0, 0, 0, 0))
    return p, ImageDraw.Draw(p)


def lay(p, soft=0.0, k=1.0):
    global img
    a = np.asarray(p.resize((W, H), Image.BOX), np.float32)
    al = a[..., 3] / 255
    if soft:
        al = nd.gaussian_filter(al, soft)
        img = mix(img, a[..., :3].max(axis=(0, 1)) * 0 + np.array([24, 30, 40], np.float32), al * k)
    else:
        img = mix(img, a[..., :3], al * k)


# ways
STYLE = {"dirt": ("#d3b98e", "#7d6641", 5), "street": ("#efebe1", "#8b857a", 7), "road": ("#f6f2e6", "#7f786a", 8), "highway": ("#f3c65a", "#7a5a1f", 13)}
p, g = layer()
under, ug = layer()
for part in ("casing", "fill"):
    for kind in ("dirt", "street", "road", "highway"):
        fill, casing, least = STYLE[kind]
        for l in M["lines"]:
            if l["kind"] != kind:
                continue
            pts = [(X(a), Z(b)) for a, b in l["pts"]]
            wd = l["width"] if isinstance(l["width"], (int, float)) else 8
            px = max(least * K * Q, wd * K * Q)
            r = px / 2 + (1.7 if part == "casing" else 0)
            g.line(pts, fill=casing if part == "casing" else fill, width=round(2 * r), joint="curve")
            for a, b in pts:
                g.ellipse((a - r, b - r, a + r, b + r), fill=casing if part == "casing" else fill)
            if part == "fill" and kind == "highway":
                g.line(pts, fill="#b98a2c", width=2)
for l in M["lines"]:
    if l["kind"] != "rail":
        continue
    pts = np.array([(X(a), Z(b)) for a, b in l["pts"]])
    g.line([tuple(q) for q in pts], fill="#b9b2a2", width=15, joint="curve")
    g.line([tuple(q) for q in pts], fill="#26282b", width=5, joint="curve")
    for a, b in zip(pts[:-1], pts[1:]):
        n = np.hypot(*(b - a))
        t = (b - a) / max(n, 1e-6)
        for s in np.arange(6, n, 15):
            c = a + t * s
            g.line([(c[0] - t[1] * 7, c[1] + t[0] * 7), (c[0] + t[1] * 7, c[1] - t[0] * 7)], fill="#26282b", width=4)
lay(p)

# ---------------------------------------------------------------- for chart.py
up = lambda a: a[::-1]  # the first row of a picture is the north
Image.fromarray(up(np.clip(img, 0, 255).astype(np.uint8))).save(f"{DIR}/colour.png", compress_level=1)
Image.fromarray(up((np.clip(1 - land, 0, 1) * 255).astype(np.uint8))).save(f"{DIR}/water.png", compress_level=1)
Image.fromarray(up((np.clip(nd.gaussian_filter(S.get("lava", land * 0), 1.5), 0, 1) * 255).astype(np.uint8))).save(f"{DIR}/lava.png", compress_level=1)
# the ground itself, twice as fine as the game has it, with crags where it is steep and wild
F = 2
fy, fx = np.meshgrid(np.arange((NZ - 1) * F + 1) / F, np.arange((NX - 1) * F + 1) / F, indexing="ij")
g = lambda a, o=1: nd.map_coordinates(a.astype(np.float32), [fy, fx], order=o, mode="nearest")
z = np.maximum(g(h0, 3), g(nd.gaussian_filter(w0[tuple(near)], 1.0)) * (g(wet) > 0.3) + -99 * (g(wet) <= 0.3))
s = np.hypot(*np.gradient(nd.gaussian_filter(z, 2), CELL / F))
apart = nd.distance_transform_edt(~np.isin(m0, [M['mats'][k] for k in ('road', 'pad', 'dirt', 'ballast')]))
free = step(0, 3, nd.gaussian_filter(apart, 0.6)) * nd.gaussian_filter(np.isin(m0, [M["mats"][k] for k in ("grass", "rock", "forest", "basalt", "mud")]).astype(np.float32), 1.2)
def small(a):
    return nd.map_coordinates(a, [fy * CELL * K, fx * CELL * K], order=1, mode="nearest")
ridge = 1 - np.abs(small(noise(70, 5)))
z += step(0.14, 0.5, s) * step(0.7, 1, g(free)) * (g(wet) < 0.01) * (ridge * 9 + small(noise(22, 4)) * 2.6)
z.astype(np.float32).tofile(f"{DIR}/fine.f32")
