"""
What fits into a hand: grenades with pin and lever, a drink, tablets, an auto-injector, a roll of bandage, a compress, spare magazines.
One file with one texture set: public/assets/weapons/items.glb. The bigger things are in bags.py.

    [DRAFT=1] [ONLY=g_frag,m_drink] OUT=<dir> [PREVIEW=<dir>] [SIZE=2048 SAMPLES=20] /home/user/.venv-blender/bin/python blender/generators/items.py
    node tools/pack-glb.mjs --weapon <dir>/items.glb        # and node tools/manifest-sync.mjs

Every maker, name and marking is made up. Grenades: the lever is on the near side, the ring hangs on the left, where the other hand is.
"""
import math
import os
import random
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "..", "lib"), os.path.join(HERE, "..", "hall")]
import bpy  # noqa: E402  (before mathutils)
from mathutils import Matrix as M  # noqa: E402
from PIL import Image, ImageDraw, ImageFilter, ImageFont  # noqa: E402

import gun  # noqa: E402
import smart  # noqa: E402
from fonts import folder  # noqa: E402
from gun import carve, chamfer, copy, hexa, lettering, move, rrect, slab, tube, turn, wire  # noqa: E402
from thing import Things, ring, round_mark, sheet  # noqa: E402

ROOT = os.path.join(HERE, "..", "..")
CACHE = os.path.join(ROOT, ".asset-cache")
TMP = gun.TMP
RAD = math.radians


# ---------------------------------------------------------------------- printed matter
def font(px, weight=700):
    return ImageFont.truetype(os.path.join(folder(), f"b{weight}.ttf"), px)


def write(d, xy, text, px, fill, weight=700, track=0.0, anchor="ls"):
    """Text with space between its letters; returns how wide it came out."""
    f, x = font(px, weight), xy[0]
    w = sum(f.getlength(c) + track * px for c in text) - track * px
    if anchor[0] == "m":
        x -= w / 2
    elif anchor[0] == "r":
        x -= w
    for c in text:
        d.text((x, xy[1]), c, fill=fill, font=f, anchor="l" + anchor[1])
        x += f.getlength(c) + track * px
    return w


def saved(im, name):
    p = os.path.join(TMP, name + ".png")
    im.save(p)
    return p


# ---------------------------------------------------------------------- grenades
def fuze(t, F, y, path, lever, wide=0.0118):
    """
    Head of a grenade: collar, nut, cast block with the hinge of the striker; lever and pin are parts of their own.
    path: the lever's line behind the head, down along the body, (z, height above y).
    """
    cast, steel = F["cast"], F["steel"]
    t.put("body",
          turn("collar", [(-0.001, 0.0128), (0.0002, 0.0136), (0.0036, 0.0136), (0.0044, 0.0128), (0.0044, 0)], steel, 0, y, 0, "y", 36),
          turn("nut", [(0.0040, 0.0124), (0.0046, 0.0131), (0.0088, 0.0131), (0.0094, 0.0124), (0.0094, 0)], cast, 0, y, 0, "y", 36, shape=lambda a, h: hexa(a)),
          turn("stem", [(0.0090, 0.0088), (0.0142, 0.0088), (0.0142, 0)], cast, 0, y, 0, "y", 28),
          turn("groove", [(0.0108, 0.0092), (0.0112, 0.0096), (0.0120, 0.0096), (0.0124, 0.0092), (0.0124, 0)], steel, 0, y, 0, "y", 28))
    block = slab("block", [(-0.0104, y + 0.0132, 0.0010), (-0.0104, y + 0.0196, 0.0030), (-0.0066, y + 0.0226, 0.0030), (0.0060, y + 0.0226, 0.0018), (0.0108, y + 0.0200, 0.0030), (0.0108, y + 0.0132, 0.0010)],
                 0.0142, cast, bevel=0.0012)
    # the slot the striker swings in
    carve(block, slab("slot", [(-0.0070, y + 0.0190), (-0.0070, y + 0.0300), (0.0072, y + 0.0300), (0.0072, y + 0.0190)], 0.0054, bevel=0))
    t.put("body", block)
    # the striker lies folded down under the lever
    t.put("body", gun.pin(y + 0.0186, 0.0076, F["bright"], 0.0158, 0.0013),
          slab("striker", [(-0.0064, y + 0.0196, 0.0008), (-0.0064, y + 0.0218, 0.0008), (0.0066, y + 0.0218, 0.0008), (0.0066, y + 0.0196, 0.0008)], 0.0040, steel, bevel=0.0005, seg=1))
    # the lever: hooked over the edge in front, over the top, down behind
    line = [(0.0136, y + 0.0170), (0.0130, y + 0.0246), (-0.0118, y + 0.0246), *[(z, y + h) for z, h in path]]
    t.put("lever", sheet("lever", line, wide, 0.0010, lever, rim=0.0024, taper=lambda s: 1.0 - 0.22 * max(0.0, (s - 0.35) / 0.65), bend=0.0060))
    t.pivot("lever", 0, y + 0.0246, 0.0130)
    # the pin runs across the block; its two ends are bent apart, the ring hangs in its eye
    h = y + 0.0172
    b = F["bright"]
    for s in (-1, 1):
        t.put("pin", wire("wire", [(-0.0118, h, s * 0.0002), (-0.0100, h, s * 0.0007), (0.0088, h, s * 0.0007), (0.0128, h + s * 0.0012, s * 0.0024)], 0.00068, b, 8, 0.0008))
    t.put("pin", wire("eye", [(-0.0112 - 0.0024 + math.cos(a) * 0.0024, h + math.sin(a) * 0.0024, 0) for a in (2 * math.pi * i / 14 for i in range(15))], 0.00068, b, 8),
          ring("ring", 0.0142, 0.0010, b, -0.0112 - 0.0040 - 0.0142, h - 0.0008, 0, 1.6, 0.0021, start=0.4))
    t.pivot("pin", 0, h, 0)
    t.point("ring", -0.0112 - 0.0040 - 0.0142, h - 0.0008, 0)


def frag(t, F):
    """Hand grenade HG-9: a steel ball with a ribbed girdle to hold it by."""
    text = dict(colour="#c9a227", strength=0.95)
    body = t.finish("frag", "#454d33", 0.50, 0.0, bare="#8b8e8c", bare_rough=0.38, wear=0.42, dirt=0.85, dust=0.10, scratch=0.42, edge=0.0011, ao=0.012, fine=2.6, bump=0.45, marks=[
        round_mark(lettering("HG-9  FRAG"), 38, 0.0182, 0.0058, 0.0275, **text),
        round_mark(lettering("GRENADE, HAND, FRAGMENTATION\nDELAY 3.6 S   LOT SV-26-114"), -22, -0.0185, 0.0068, 0.0272, **text),
        round_mark(lettering("STROUD & VALE\nPORT MERIDIAN", False), 150, 0.0178, 0.0062, 0.0278, **text),
    ])
    R, H = 0.0322, 0.0325
    e = R * math.cos(math.asin(0.0088 / H)) ** 0.94

    def ball(y):
        return R * math.sqrt(max(0.0, 1 - (y / H) ** 2)) ** 0.94
    low = [(-H * math.cos(a), R * math.sin(a) ** 0.94) for a in (math.acos(0.0088 / H) * i / 9 for i in range(10))]
    t.put("body", turn("under", [*low, (-0.0084, e - 0.0007), (-0.0084, 0)], body, 0, 0, 0, "y", 48),
          turn("over", [(0.0084, 0), (0.0084, e - 0.0007), *[(y, ball(y)) for y in (0.0088, 0.0122, 0.0155, 0.0186, 0.0214, 0.0240, 0.0262)], (0.0278, 0.0156), (0.0286, 0.0144), (0.0286, 0)], body, 0, 0, 0, "y", 48))
    # the girdle: let in, with ribs all round
    n = 40

    def ribs(a, y):
        k = (a / (2 * math.pi) * n) % 1
        return 1.0 if abs(y) > 0.0072 or 0.18 < k < 0.82 else 0.955
    t.put("body", turn("girdle", [(-0.0086, e - 0.0008), (-0.0076, e - 0.0007), (-0.0070, e + 0.0011), (-0.0030, e + 0.0016), (0.0030, e + 0.0016), (0.0070, e + 0.0011), (0.0076, e - 0.0007), (0.0086, e - 0.0008)], body, 0, 0, 0, "y", n * 4, shape=ribs))
    # weld between the halves of the shell, a plug below
    t.put("body", turn("plug", [(-H - 0.0012, 0), (-H - 0.0012, 0.0062), (-H - 0.0006, 0.0070), (-H + 0.0016, 0.0074), (-H + 0.0030, 0)], F["steel"], 0, 0, 0, "y", 24))
    fuze(t, F, 0.0286, [(-0.0232, 0.0150), (-0.0350, -0.0070), (-0.0372, -0.0270), (-0.0338, -0.0430), (-0.0278, -0.0530)], F["lever"])
    t.point("top", 0, 0.0286, 0)


def smoke(t, F):
    """Smoke grenade SM-4: a pressed can, an orange band, holes under foil in the lid."""
    white, orange = dict(colour="#d8d5c8", strength=0.95), dict(colour="#d0601c", strength=0.95)
    Image.new("L", (32, 8), 255).save(os.path.join(TMP, "full.png"))
    band = dict(image=os.path.join(TMP, "full.png"), face="round", round=0.0288, strength=0.96)
    body = t.finish("smoke", "#59605a", 0.52, 0.0, bare="#90938f", bare_rough=0.36, wear=0.42, dirt=0.8, dust=0.10, scratch=0.45, edge=0.0010, ao=0.012, fine=2.4, bump=0.40, marks=[
        dict(band, at=(0, 0.0395), size=(0.1809, 0.0110), colour="#c4561b"), dict(band, at=(0, 0.0302), size=(0.1809, 0.0022), colour="#d8d5c8"),
        round_mark(lettering("SMOKE"), 24, 0.0148, 0.0140, 0.0288, **white), round_mark(lettering("SM-4  GREY\nDELAY 1.4 S"), 24, -0.0030, 0.0100, 0.0288, **white),
        round_mark(lettering("GRENADE, HAND, SMOKE, SCREENING\nBURNS HOT  -  DO NOT USE INDOORS\nSTROUD & VALE   LOT SV-26-071", False), 0, -0.0330, 0.0120, 0.0288, **white),
        round_mark(lettering("SM-4"), 176, 0.0100, 0.0170, 0.0288, **white),
    ])
    b, u = -0.0600, 0.0560
    t.put("body", turn("can", [(b + 0.0030, 0), (b + 0.0030, 0.0250), (b + 0.0010, 0.0262), (b, 0.0272), (b, 0.0282), (b + 0.0008, 0.0292), (b + 0.0030, 0.0294), (b + 0.0042, 0.0288),
                               (b + 0.0300, 0.0286), (b + 0.0308, 0.0290), (b + 0.0320, 0.0290), (b + 0.0328, 0.0286), (u - 0.0330, 0.0286), (u - 0.0042, 0.0288), (u - 0.0030, 0.0294), (u - 0.0008, 0.0292),
                               (u, 0.0282), (u, 0.0272), (u - 0.0010, 0.0262), (u - 0.0026, 0.0252), (u - 0.0026, 0.0145), (u + 0.0006, 0.0136), (u + 0.0006, 0)], body, 0, 0, 0, "y", 56))
    for i in range(4):
        a = RAD(45 + 90 * i)
        t.put("body", turn("foil", [(0, 0.0036), (0.0003, 0.0034), (0.0003, 0)], F["foil"], math.cos(a) * 0.0198, u - 0.0026, math.sin(a) * 0.0198, "y", 16))
    t.put("body", turn("foil", [(0, 0.0048), (-0.0004, 0.0046), (-0.0004, 0)], F["foil"], 0, b + 0.0030, 0, "y", 20))
    fuze(t, F, u + 0.0006, [(-0.0230, 0.0150), (-0.0330, 0.0010), (-0.0338, -0.0200), (-0.0334, -0.0560), (-0.0318, -0.0650)], F["lever"])


def flash(t, F):
    """Stun grenade FB-2: six-sided ends, between them a sleeve full of holes."""
    sleeve = t.finish("flash", "#2b2e30", 0.44, 0.75, bare="#9a9d9f", bare_rough=0.30, wear=0.55, dirt=0.7, dust=0.08, scratch=0.45, edge=0.0008, ao=0.010, fine=2.6, bump=0.35)
    Image.new("L", (32, 8), 255).save(os.path.join(TMP, "full.png"))
    caps = t.finish("flashcap", "#202325", 0.50, 0.55, bare="#8d9092", bare_rough=0.32, wear=0.6, dirt=0.7, dust=0.08, scratch=0.4, edge=0.0010, ao=0.012, fine=2.4, bump=0.35, marks=[
        dict(image=os.path.join(TMP, "full.png"), face="round", round=0.0225, at=(0, 0.0508), size=(0.1420, 0.0030), colour="#3f9cb4", strength=0.95),
        round_mark(lettering("FB-2 STUN"), 30, 0.0452, 0.0048, 0.0215, colour="#cfd6d8"), round_mark(lettering("1.5 S"), 90, -0.0540, 0.0052, 0.0215, colour="#cfd6d8"),
        round_mark(lettering("STROUD & VALE"), 30, -0.0540, 0.0046, 0.0215, colour="#cfd6d8"),
    ])
    inner = t.finish("charge", "#15171a", 0.62, 0.0, bare=None, wear=0.1, dirt=0.3, dust=0.0, scratch=0.1, fine=2.0)
    y0, y1 = -0.0480, 0.0400
    s = turn("sleeve", [(y0, 0.0202), (y1, 0.0202)], sleeve, 0, 0, 0, "y", 64)
    holes = []
    for r in range(4):
        for i in range(8):
            a = 2 * math.pi * (i + 0.5 * (r % 2)) / 8
            c = turn("hole", [(0.0150, 0.0056), (0.0230, 0.0056)], None, 0, 0, 0, "x", 18)
            c.data.transform(M.Translation(gun.B(0, -0.0335 + r * 0.0198, 0)) @ M.Rotation(a, 4, "Z"))
            holes.append(c)
    carve(s, turn("bore", [(y0 - 0.001, 0.0188), (y1 + 0.001, 0.0188)], None, 0, 0, 0, "y", 64), holes)
    t.put("body", s, turn("inner", [(y0, 0.0142), (y1, 0.0142)], inner, 0, 0, 0, "y", 36))
    for i in range(5):
        t.put("body", turn("seam", [(-0.0008, 0.0142), (-0.0004, 0.0146), (0.0004, 0.0146), (0.0008, 0.0142)], inner, 0, -0.0390 + i * 0.0178, 0, "y", 36))

    def six(a, y):
        k = hexa(a)
        return k / 0.93 if k > 0.93 else 1.0
    for lo, hi in ((-0.0610, -0.0470), (0.0390, 0.0540)):
        t.put("body", turn("cap", [(lo, 0), (lo, 0.0208), (lo + 0.0012, 0.0226), (lo + 0.0030, 0.0232), (hi - 0.0030, 0.0232), (hi - 0.0012, 0.0226), (hi, 0.0208), (hi, 0)], caps, 0, 0, 0, "y", 72, shape=six))
        for h in (lo + 0.0036, hi - 0.0036)[1 if lo < 0 else 0:][:1]:
            t.put("body", turn("line", [(h - 0.0005, 0.0225), (h, 0.0229), (h + 0.0005, 0.0225)], F["steel"], 0, 0, 0, "y", 72, shape=six))
    fuze(t, F, 0.0542, [(-0.0220, 0.0130), (-0.0268, -0.0040), (-0.0268, -0.0400), (-0.0262, -0.0760), (-0.0246, -0.0840)], F["zinc"])


# ---------------------------------------------------------------------- drink
def can_art(name):
    """OVERTIDE, brewed for people who unload ships at night: a flood of orange on graphite."""
    W, H = 1810, 1180
    im = Image.new("RGB", (W, H), "#1b1d20")
    d = ImageDraw.Draw(im)
    rnd = random.Random(4)
    # fine lines like a chart of depths, then the wave with its crests
    for i in range(46):
        y = 60 + i * 26
        pts = [(x, y + 16 * math.sin(x / W * 4 * math.pi + i * 0.35) + 9 * math.sin(x / W * 10 * math.pi - i * 0.7)) for x in range(0, W + 12, 12)]
        d.line(pts, fill="#26292d", width=3)

    def wave(top, amp, colour, phase, k=2):
        pts = [(x, top + amp * math.sin(x / W * 2 * math.pi * k + phase) + amp * 0.35 * math.sin(x / W * 2 * math.pi * k * 3 + phase * 2.1)) for x in range(0, W + 8, 8)]
        d.polygon([*pts, (W, H), (0, H)], fill=colour)
        return pts
    wave(640, 96, "#6d2f0e", 0.5)
    wave(716, 88, "#a5450f", 1.3)
    crest = wave(806, 82, "#ff7a21", 2.1)
    d.line(crest, fill="#ffb27a", width=9)
    low = wave(960, 52, "#f2f1ec", 2.9)
    d.line(low, fill="#ffffff", width=6)
    wave(1010, 46, "#1b1d20", 3.3)
    for _ in range(170):
        x, k = rnd.uniform(0, W), rnd.uniform(2, 7)
        y = 806 + 82 * math.sin(x / W * 4 * math.pi + 2.1) - rnd.expovariate(1 / 46) - 10
        d.ellipse((x - k, y - k, x + k, y + k), fill=rnd.choice(("#ff7a21", "#ffb27a", "#f2f1ec")))
    for x0 in (90, 90 + W // 2):
        # the name runs up the can, so it can be read whichever way it is held
        a = Image.new("RGBA", (900, 250), (0, 0, 0, 0))
        q = ImageDraw.Draw(a)
        w = write(q, (0, 186), "OVERTIDE", 208, "#f4f3ee", 700, 0.02)
        a = a.crop((0, 20, int(w) + 8, 210)).transform((int(w) + 8 + 60, 190), Image.AFFINE, (1, 0.25, -47, 0, 1, 0), Image.BICUBIC)
        a = a.resize((840, int(840 / a.width * a.height)), Image.LANCZOS).rotate(90, expand=True)
        im.paste(a, (x0 + 40, 90), a)
        write(d, (x0 + 330, 160), "ENERGY DRINK", 58, "#ff7a21", 700, 0.06)
        write(d, (x0 + 330, 222), "HARBOUR STRENGTH", 44, "#f4f3ee", 600, 0.05)
        d.rectangle((x0 + 330, 250, x0 + 330 + 392, 256), fill="#ff7a21")
        write(d, (x0 + 330, 306), "WITH CAFFEINE AND SEA SALT", 30, "#b9bcbf", 600, 0.03)
        write(d, (x0 + 330, 352), "330 ML", 38, "#b9bcbf", 700, 0.04)
    for i, l in enumerate(("PORT MERIDIAN BOTTLING CO., PIER 9.  SERVE COLD.  NOT FOR CHILDREN.", "CARBONATED WATER, SUGAR, CITRIC ACID, CAFFEINE, SEA SALT, B VITAMINS.  BEST BEFORE: SEE BASE.")):
        write(d, (120, 1092 + i * 36), l, 25, "#9da1a5", 600, 0.02)
    x = 1420
    for i in range(46):
        w = rnd.choice((3, 3, 5, 8))
        if i % 2 == 0:
            d.rectangle((x, 1060, x + w - 1, 1130), fill="#f2f1ec")
        x += w
    return saved(im.convert("RGBA"), name)


def drink(t, F):
    """A slim can of a third of a litre."""
    r = 0.0288
    alu = t.finish("alu", "#b6babd", 0.26, 0.95, bare="#d5d8da", bare_rough=0.2, wear=0.25, dirt=0.25, dust=0.0, scratch=0.3, edge=0.0008, ao=0.010, fine=2.4, grain=0.03, bump=0.12)
    print_ = t.finish("can", "#b6babd", 0.27, 0.95, bare="#d5d8da", bare_rough=0.22, wear=0.30, dirt=0.20, dust=0.0, scratch=0.22, edge=0.0008, ao=0.010, fine=2.4, grain=0.02, bump=0.10,
                      marks=[dict(image=can_art("can"), art=True, face="round", round=r, at=(0, -0.0035), size=(0.18096, 0.1180), rough=0.24, metal=0.45)])
    m = -0.0722  # the foot; the origin is the middle of the can
    t.put("body", turn("side", [(m + 0.0030, 0.0240), (m + 0.0058, 0.0262), (m + 0.0088, 0.0279), (m + 0.0112, 0.0286), (m + 0.0130, r), (m + 0.0600, r), (m + 0.1240, r), (m + 0.1262, 0.0286), (m + 0.1290, 0.0279), (m + 0.1318, 0.0269),
                                 (m + 0.1345, 0.0260), (m + 0.1362, 0.0256)], print_, 0, 0, 0, "y", 72))
    t.put("body", turn("foot", [(m + 0.0104, 0), (m + 0.0100, 0.0070), (m + 0.0086, 0.0130), (m + 0.0060, 0.0178), (m + 0.0020, 0.0206), (m, 0.0214), (m, 0.0224), (m + 0.0012, 0.0233), (m + 0.0032, 0.0242)], alu, 0, 0, 0, "y", 56))
    top = m + 0.1404
    t.put("body", turn("rim", [(m + 0.1358, 0.0256), (m + 0.1370, 0.0255), (m + 0.1378, 0.0262), (m + 0.1384, 0.0266), (m + 0.1412, 0.0268), (m + 0.1424, 0.0264), (m + 0.1428, 0.0258), (m + 0.1424, 0.0252), (m + 0.1408, 0.0249), (m + 0.1366, 0.0242),
                                (m + 0.1356, 0.0234), (m + 0.1360, 0.0228), (top - 0.0008, 0.0222), (top, 0.0214), (top, 0)], alu, 0, 0, 0, "y", 72))
    # where it opens: near the drinker; the lid of the mouth is a part of its own and swings in
    dark = t.finish("inside", "#0b0c0d", 0.35, 0.0, wear=0.0, scratch=0.0, dust=0.0, dirt=0.0)
    mouth = [(0.0105 * math.cos(a), -0.0118 + 0.0076 * math.sin(a) * (1.0 if math.sin(a) < 0 else 0.86)) for a in (2 * math.pi * i / 30 for i in range(30))]
    t.put("body", slab("hole", [(z, x) for x, z in mouth], 0.0002, dark, top + 0.00012, bevel=0, plane="top"))
    t.put("seal", slab("seal", [(z, x) for x, z in move(mouth, 0, -0.0118 * 0.03, 0.97)], 0.0004, alu, top + 0.0004, bevel=0.00015, seg=1, plane="top"),
          slab("bead", [(z, x) for x, z in move(mouth, 0, -0.0118 * 0.34, 0.66)], 0.0005, alu, top + 0.0007, bevel=0.0002, seg=1, plane="top"))
    t.pivot("seal", 0, top + 0.0003, -0.0050)
    # the tab: a loop with a hole for the finger, held by a rivet
    out = [(-0.0066, -0.0040, 0.003), (-0.0058, -0.0088, 0.003), (0.0, -0.0102, 0.008), (0.0058, -0.0088, 0.003), (0.0066, -0.0040, 0.003), (0.0082, 0.0060, 0.004), (0.0078, 0.0138, 0.005), (0.0, 0.0158, 0.010), (-0.0078, 0.0138, 0.005), (-0.0082, 0.0060, 0.004)]
    hole = [(-0.0050, 0.0052, 0.002), (0.0050, 0.0052, 0.002), (0.0050, 0.0112, 0.0035), (0.0, 0.0128, 0.005), (-0.0050, 0.0112, 0.0035)]
    tab = slab("tab", [(z, x, q) for x, z, q in out], 0.0011, alu, top + 0.0016, holes=[[(z, x, q) for x, z, q in hole]], bevel=0.0005, seg=2, plane="top")
    t.put("tab", tab, turn("tongue", [(0.0006, 0.0044), (0.0012, 0.0040), (0.0012, 0)], alu, 0, top, -0.0008, "y", 20))
    t.put("body", turn("rivet", [(0, 0.0030), (0.0018, 0.0028), (0.0024, 0.0020), (0.0024, 0)], alu, 0, top, 0, "y", 18))
    t.pivot("tab", 0, top + 0.0012, 0)
    t.point("mouth", 0, top, -0.0125)


# ---------------------------------------------------------------------- tablets
def jar_art(name):
    """An amber jar cannot be seen through here, so what shows through it is painted on: tablets lying in the lower two thirds."""
    W, H = 1290, 540
    rnd = random.Random(9)
    im = Image.new("RGB", (W, H), "#8a4310")
    d = ImageDraw.Draw(im)
    for i in range(330):
        x, y = rnd.uniform(0, W), H - 12 - abs(rnd.gauss(0, 1)) * 0 - rnd.uniform(0, H * 0.62)
        a, r = rnd.uniform(0, math.pi), 46
        q = Image.new("RGBA", (2 * r + 8, 2 * r + 8), (0, 0, 0, 0))
        k = rnd.uniform(0.35, 1.0)
        c = rnd.choice(("#d9a066", "#cf9358", "#e2ad74", "#c48648"))
        dq = ImageDraw.Draw(q)
        dq.ellipse((4, 4 + r * (1 - k), 2 * r + 4, 2 * r + 4 - r * (1 - k)), fill=c, outline="#7c3b0d", width=5)
        q = q.rotate(math.degrees(a), Image.BICUBIC)
        for dx in (0, W, -W):
            im.paste(q, (int(x - r + dx), int(y - r)), q)
    im = im.filter(ImageFilter.GaussianBlur(5))
    # brighter where light comes through at the rim of the filling, darker at the base
    g = Image.linear_gradient("L").resize((W, H))
    im = Image.composite(Image.new("RGB", (W, H), "#4d2206"), im, g.point(lambda v: max(0, v - 150)))
    return saved(im.convert("RGBA"), name)


def jar_label(name):
    W, H = 1000, 330
    im = Image.new("RGBA", (W, H), "#eceae2")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 66), fill="#1f6f78")
    write(d, (36, 50), "MERIDIAN MEDICAL SUPPLY", 38, "#f4f3ee", 700, 0.05)
    write(d, (36, 142), "PAIN RELIEF", 82, "#17282b", 700, 0.0)
    write(d, (36, 192), "TABLETS  500 MG", 42, "#1f6f78", 700, 0.04)
    write(d, (36, 246), "FIELD ISSUE   24 TABLETS", 30, "#3a4649", 600, 0.03)
    write(d, (36, 290), "TWO WITH WATER, NOT MORE THAN EIGHT A DAY", 25, "#3a4649", 600, 0.02)
    d.rectangle((0, H - 16, W, H), fill="#1f6f78")
    # a cross on a green field: the red one on white is protected
    d.rounded_rectangle((566, 96, 706, 236), 18, fill="#1f7a4c")
    d.rectangle((622, 116, 650, 216), fill="#f4f3ee")
    d.rectangle((586, 152, 686, 180), fill="#f4f3ee")
    for i, l in enumerate(("KEEP DRY AND BELOW 30 C", "LOT 26-0417  EXP 11/29", "NOT FOR RESALE")):
        write(d, (730, 128 + i * 40), l, 25, "#3a4649", 600, 0.02)
    return saved(im, name)


def pills(t, F):
    """Tablets in an amber jar; its lid flips up under the thumb."""
    r, b, u = 0.0205, -0.0330, 0.0170
    amber = t.finish("amber", "#8a4310", 0.20, 0.0, wear=0.0, scratch=0.10, dirt=0.15, dust=0.0, edge=0.0008, ao=0.010, fine=2.4, grain=0.0, bump=0.05, marks=[
        dict(image=jar_art("jar"), art=True, face="round", round=r, at=(0, (b + u) / 2), size=(0.1288, u - b), rough=0.17),
        dict(image=jar_label("label"), art=True, face="round", round=r, at=(8, -0.0085), size=(0.1000, 0.0330), rough=0.52)])
    white = t.finish("cap", "#e6e5e0", 0.38, 0.0, wear=0.0, scratch=0.15, dirt=0.35, dust=0.0, edge=0.0008, ao=0.008, fine=2.4, grain=0.01, bump=0.06)
    tab = t.finish("tablet", "#eceae4", 0.62, 0.0, wear=0.0, scratch=0.0, dirt=0.5, dust=0.0, edge=0.0006, ao=0.003, fine=5, grain=0.02, bump=0.10)
    t.put("body", turn("jar", [(b + 0.0012, 0), (b + 0.0010, 0.0140), (b, 0.0168), (b, 0.0186), (b + 0.0012, 0.0200), (b + 0.0030, r), (u - 0.0050, r), (u - 0.0024, 0.0199), (u - 0.0008, 0.0186), (u, 0.0172), (u, 0)], amber, 0, 0, 0, "y", 56))
    # the collar the lid is hinged on, and the neck with what lies below it
    t.put("body", turn("collar", [(u - 0.0004, 0.0174), (u, 0.0192), (u + 0.0006, 0.0196), (u + 0.0050, 0.0196), (u + 0.0056, 0.0192), (u + 0.0056, 0.0166), (u + 0.0088, 0.0162), (u + 0.0092, 0.0158), (u + 0.0092, 0.0148), (u + 0.0088, 0.0144), (u - 0.0010, 0.0142),
                                    (u - 0.0010, 0)], white, 0, 0, 0, "y", 56))
    rnd = random.Random(2)

    def one(name="tablet"):
        return turn(name, [(-0.0019, 0), (-0.0019, 0.0036), (-0.0013, 0.0045), (-0.0009, 0.0048), (0.0009, 0.0048), (0.0013, 0.0045), (0.0019, 0.0036), (0.0019, 0)], tab, 0, 0, 0, "y", 26)
    for x, z in ((-0.0072, -0.0048), (0.0036, -0.0082), (0.0082, 0.0030), (-0.0014, 0.0084), (-0.0088, 0.0052), (0.0006, 0.0002)):
        o = one()
        o.data.transform(M.Translation(gun.B(x, u + 0.0018 + rnd.uniform(-0.0008, 0.0012), z)) @ M.Rotation(rnd.uniform(-0.5, 0.5), 4, "X") @ M.Rotation(rnd.uniform(-0.5, 0.5), 4, "Y"))
        t.put("body", o)
    # the lid: grip all round, a lip for the thumb on the near side, its hinge on the far one
    y = u + 0.0058
    lid = turn("lid", [(y, 0.0180), (y, 0.0192), (y + 0.0006, 0.0197), (y + 0.0078, 0.0197), (y + 0.0098, 0.0189), (y + 0.0106, 0.0172), (y + 0.0102, 0.0090), (y + 0.0100, 0)], white, 0, 0, 0, "y", 144,
               shape=lambda a, h: 1.0 if h > y + 0.0088 or h < y + 0.0008 or (a / (2 * math.pi) * 48) % 1 > 0.34 else 0.978)
    under = turn("under", [(y + 0.0003, 0.0180), (y + 0.0072, 0.0172), (y + 0.0074, 0)], white, 0, 0, 0, "y", 40)
    t.put("lid", lid, under, slab("lip", [(-0.0190, -0.0058, 0.002), (-0.0236, -0.0046, 0.003), (-0.0236, 0.0046, 0.003), (-0.0190, 0.0058, 0.002)], 0.0022, white, y + 0.0014, bevel=0.0008, plane="top"))
    t.put("body", slab("hinge", [(0.0186, -0.0070, 0.001), (0.0212, -0.0066, 0.001), (0.0212, 0.0066, 0.001), (0.0186, 0.0070, 0.001)], 0.0050, white, u + 0.0032, bevel=0.0008, plane="top"))
    t.pivot("lid", 0, y - 0.0002, 0.0204)
    t.point("top", 0, u + 0.0092, 0)


def tablet(t, F):
    """One of them, as it lies in the palm."""
    m = bpy.data.materials["fin_tablet"]
    o = turn("tablet", [(-0.0021, 0), (-0.0021, 0.0040), (-0.0014, 0.0050), (-0.0010, 0.0053), (0.0010, 0.0053), (0.0014, 0.0050), (0.0021, 0.0040), (0.0021, 0)], m, 0, 0, 0, "y", 32)
    carve(o, slab("score", [(-0.0060, 0.0016), (-0.0060, 0.0030), (0.0060, 0.0030), (0.0060, 0.0016)], 0.0007, bevel=0))
    t.put("body", o)


# ---------------------------------------------------------------------- injector
def pen_label(name):
    W, H = 680, 640
    im = Image.new("RGBA", (W, H), "#e9e6da")
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W, 96), fill="#1f7a4c")
    write(d, (22, 70), "AUTO-INJECTOR", 74, "#f4f3ee", 700, 0.02)
    write(d, (22, 164), "FIELD DOSE", 60, "#16211b", 700, 0.03)
    write(d, (22, 212), "STOPS PAIN AND BLEEDING", 34, "#1f7a4c", 700, 0.02)
    for i, l in enumerate(("PULL GREY CAP", "PRESS ORANGE END TO LIMB", "HOLD UNTIL IT CLICKS")):
        d.ellipse((22, 240 + i * 74, 78, 296 + i * 74), fill="#1f7a4c")
        write(d, (50, 284 + i * 74), str(i + 1), 46, "#f4f3ee", 700, 0, "ms")
        write(d, (96, 284 + i * 74), l, 38, "#16211b", 600, 0.01)
    for i, l in enumerate(("MERIDIAN MEDICAL SUPPLY", "LOT 26-1108   EXP 04/28   SINGLE USE", "STORE BELOW 25 C")):
        write(d, (22, 500 + i * 40), l, 28, "#4a5550", 600, 0.02)
    d.rectangle((0, H - 18, W, H), fill="#d8641c")
    return saved(im, name)


def injector(t, F):
    """Auto-injector: a fat pen with an orange end for the limb and a grey cap that has to come off first."""
    shell = t.finish("pen", "#767c70", 0.45, 0.0, wear=0.2, scratch=0.2, dirt=0.4, dust=0.0, edge=0.0008, ao=0.008, fine=2.6, grain=0.02, bump=0.12, marks=[
        dict(image=pen_label("pen"), art=True, face="round", round=0.0112, at=(12, 0.0060), size=(0.0660, 0.0621), rough=0.48)])
    orange = t.finish("tip", "#d8641c", 0.42, 0.0, wear=0.15, scratch=0.2, dirt=0.3, dust=0.0, edge=0.0008, ao=0.008, fine=2.6, grain=0.01, bump=0.08)
    grey = t.finish("safety", "#3d4347", 0.48, 0.0, wear=0.3, scratch=0.2, dirt=0.3, dust=0.0, edge=0.0008, ao=0.008, fine=2.6, grain=0.02, bump=0.10)
    t.put("body", turn("barrel", [(-0.0480, 0.0092), (-0.0476, 0.0104), (-0.0460, 0.0112), (0.0480, 0.0112), (0.0500, 0.0106), (0.0506, 0.0094), (0.0506, 0)], shell, 0, 0, 0, "y", 48))
    t.put("body", turn("nose", [(-0.0690, 0.0022), (-0.0694, 0.0030), (-0.0694, 0.0056), (-0.0684, 0.0066), (-0.0640, 0.0078), (-0.0520, 0.0094), (-0.0496, 0.0104), (-0.0476, 0.0108), (-0.0470, 0.0100)], orange, 0, 0, 0, "y", 40))
    t.put("body", turn("bore", [(-0.0692, 0.0024), (-0.0660, 0.0022), (-0.0660, 0)], bpy.data.materials.get("fin_inside") or grey, 0, 0, 0, "y", 16))
    for i in range(3):
        t.put("body", turn("ring", [(-0.0440 + i * 0.0040, 0.0112), (-0.0434 + i * 0.0040, 0.0117), (-0.0424 + i * 0.0040, 0.0117), (-0.0418 + i * 0.0040, 0.0112)], shell, 0, 0, 0, "y", 48))
    t.put("cap", turn("cap", [(0.0490, 0.0098), (0.0490, 0.0118), (0.0498, 0.0124), (0.0600, 0.0124), (0.0618, 0.0118), (0.0628, 0.0100), (0.0628, 0)], grey, 0, 0, 0, "y", 96, shape=lambda a, h: 1.0 if h > 0.0608 or h < 0.0496 or (a / (2 * math.pi) * 24) % 1 > 0.4 else 0.95))
    t.put("cap", turn("rim", [(0.0480, 0.0120), (0.0484, 0.0130), (0.0494, 0.0130), (0.0500, 0.0122)], grey, 0, 0, 0, "y", 48))
    t.point("needle", 0, -0.0694, 0)


# ---------------------------------------------------------------------- bandage
def cloth():
    """Threads of a photographed linen (Poly Haven, CC0), as two grey pictures."""
    p = os.path.join(CACHE, "polyhaven__rough_linen", "textures", "rough_linen_")
    if not os.path.exists(p + "diff_1k.jpg"):
        raise SystemExit("first: node tools/asset-manager/am.mjs fetch polyhaven:rough_linen --res 1k")
    return smart.threads(p + "diff_1k.jpg", p + "nor_gl_1k.jpg", TMP)


ROLL = 0.0225, 0.0062, 0.0640  # radius when new, of its core, width


def bandage(t, F):
    """A roll of elastic gauze, upright: the game makes it thinner as it is wound off."""
    tone, height = F["threads"]
    R, c, w = ROLL
    g = t.finish("gauze", "#d9d4c4", 0.88, 0.0, wear=0.0, scratch=0.0, dirt=0.45, dust=0.0, edge=0.0012, ao=0.006, fine=2.6, grain=0.02, bump=0.12, weave=dict(tone=tone, height=height, size=0.105, much=0.30, deep=0.0005))
    rnd = random.Random(7)
    ends = []
    # the edge of each turn, none quite level with the next
    for i in range(9):
        r = c + (R - 0.0010 - c) * i / 8.4
        q = 0.0006 * rnd.uniform(-1, 1)
        ends += [(r + 0.0002, 0.0006 + q), (r + 0.0010, q)]
    lo = [(-w / 2 + h, r) for r, h in ends]
    t.put("body", turn("roll", [(-w / 2 + 0.0060, c - 0.0004), *lo, (-w / 2 + 0.0008, R - 0.0003), (-w / 2 + 0.0016, R), (w / 2 - 0.0016, R), (w / 2 - 0.0008, R - 0.0003), *[(-a, r) for a, r in reversed(lo)], (w / 2 - 0.0060, c - 0.0004)], g, 0, 0, 0, "y", 48))
    k = t.finish("core", "#8f7f66", 0.8, 0.0, wear=0.0, scratch=0.0, dirt=0.4, dust=0.0, ao=0.006, fine=2.6)
    t.put("body", turn("core", [(-w / 2 + 0.0012, c - 0.0014), (-w / 2 + 0.0008, c - 0.0010), (-w / 2 + 0.0012, c - 0.0002), (w / 2 - 0.0012, c - 0.0002), (w / 2 - 0.0008, c - 0.0010), (w / 2 - 0.0012, c - 0.0014)], k, 0, 0, 0, "y", 28),
          turn("hole", [(-w / 2 + 0.0030, c - 0.0012), (-w / 2 + 0.0030, 0)], k, 0, 0, 0, "y", 28), turn("hole", [(w / 2 - 0.0030, c - 0.0012), (w / 2 - 0.0030, 0)], k, 0, 0, 0, "y", 28))
    # two threads of colour along both edges, as elastic bandages have them
    for s in (-1, 1):
        t.put("body", turn("thread", [(s * (w / 2 - 0.0060) - 0.0004, R - 0.0002), (s * (w / 2 - 0.0060), R + 0.0002), (s * (w / 2 - 0.0060) + 0.0004, R - 0.0002)], F["thread"], 0, 0, 0, "y", 48))


def compress(t, F):
    """A thick pad of gauze, folded and stitched."""
    tone, height = F["threads"]
    g = t.finish("pad", "#e4e0d3", 0.90, 0.0, wear=0.0, scratch=0.0, dirt=0.55, dust=0.0, edge=0.0016, ao=0.010, fine=2.2, grain=0.02, bump=0.12, weave=dict(tone=tone, height=height, size=0.120, much=0.26, deep=0.0006))
    s = 0.092

    parts = []
    for i in range(3):
        # three folds side by side make the relief that light can catch
        a, b = -s / 2 + s * i / 3, -s / 2 + s * (i + 1) / 3
        parts.append(tube("fold", [(-s / 2, rrect(b - a, 0.0040, 0.0018, (a + b) / 2)), (-s / 2 + 0.006, rrect(b - a + 0.0030, 0.0086, 0.0038, (a + b) / 2)), (0, rrect(b - a + 0.0036, 0.0096, 0.0042, (a + b) / 2)),
                                   (s / 2 - 0.006, rrect(b - a + 0.0030, 0.0086, 0.0038, (a + b) / 2)), (s / 2, rrect(b - a, 0.0040, 0.0018, (a + b) / 2))], g, ends=(0.0010, 0.0010), axis="y"))
    t.put("body", parts)
    for y in (-s * 0.30, s * 0.30):
        t.put("body", *[slab("stitch", [(x - 0.0018, y - 0.0003), (x + 0.0018, y - 0.0003), (x + 0.0018, y + 0.0003), (x - 0.0018, y + 0.0003)], 0.0101, F["thread"], bevel=0, plane="front") for x in (-0.030, 0.0, 0.030)])


# ---------------------------------------------------------------------- magazines
def ammo(t, F):
    """Two magazines of the KV-7 held together by a band: what one picks up. The model is the rifle's own."""
    assets = os.path.join(ROOT, "apps", "game-client", "public", "assets", "weapons")
    plain = os.path.join(TMP, "kv7.glb")
    subprocess.run(["node", os.path.join(ROOT, "tools", "pack-glb.mjs"), "--unpack", os.path.join(assets, "w_kv7.glb"), plain], check=True, stdout=subprocess.DEVNULL)
    had = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=plain)
    new = [o for o in bpy.data.objects if o not in had]
    bpy.context.view_layer.update()
    mags = [o for o in new if o.type == "MESH" and any(n and n.name.split(".")[0] in ("mag", "round") for n in (o, o.parent))]
    fine = os.path.join(assets, "fine", "2048", "kv7_")
    m = t.picture("mag", fine + "colour.webp", fine + "orm.webp", fine + "normal.webp", dirt=0.3)
    got = []
    for o in mags:
        c = bpy.data.objects.new("mag", o.data.copy())
        bpy.context.scene.collection.objects.link(c)
        c.data.transform(o.matrix_world)
        c.data.materials.clear()
        c.data.materials.append(m)
        for l in list(c.data.uv_layers)[1:]:
            c.data.uv_layers.remove(l)
        c.data.uv_layers[0].name = "src"
        got.append(c)
    for o in new:
        bpy.data.objects.remove(o)
    v = [p.co for o in got for p in o.data.vertices]
    mid = [(min(p[i] for p in v) + max(p[i] for p in v)) / 2 for i in range(3)]
    for s in (-1, 1):
        for o in got:
            c = copy(o)
            turn_ = M.Rotation(math.pi, 4, "Z") if s > 0 else M.Identity(4)
            c.data.transform(M.Translation((s * 0.0158, 0, 0)) @ turn_ @ M.Translation([-x for x in mid]))
            t.put("body", c)
    for o in got:
        bpy.data.objects.remove(o)
    band = t.finish("band", "#5f5a44", 0.85, 0.0, wear=0.2, scratch=0.0, dirt=0.6, dust=0.15, edge=0.0014, ao=0.010, fine=2.2, weave=dict(tone=F["threads"][0], height=F["threads"][1], size=0.09, much=0.35, deep=0.0006))
    for y in (-0.030, 0.034):
        t.put("body", tube("band", [(y - 0.0110, rrect(0.0652, 0.0900, 0.0080)), (y + 0.0110, rrect(0.0652, 0.0900, 0.0080))], band, ends=(0.0008, 0.0008), axis="y"))


BUILD = [("g_frag", frag, 1.25), ("g_smoke", smoke, 1.0), ("g_flash", flash, 1.05), ("m_drink", drink, 1.0), ("m_pills", pills, 1.25), ("tablet", tablet, 0.9), ("injector", injector, 1.25),
         ("m_bandage", bandage, 0.95), ("compress", compress, 0.75), ("ammo", ammo, 0.5)]


def main():
    out, draft = os.environ.get("OUT", TMP), bool(os.environ.get("DRAFT"))
    only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
    os.makedirs(out, exist_ok=True)
    t = Things("items", int(os.environ.get("SIZE", "2048")), int(os.environ.get("SAMPLES", "20")))
    F = dict(
        cast=t.finish("cast", "#6e7273", 0.52, 0.80, bare="#a9adae", bare_rough=0.32, wear=0.55, dirt=0.8, dust=0.06, scratch=0.30, edge=0.0009, ao=0.008, fine=3.0, bump=0.45),
        zinc=t.finish("zinc", "#7f8485", 0.42, 0.90, bare="#b9bdbe", bare_rough=0.28, wear=0.50, dirt=0.6, dust=0.05, scratch=0.45, edge=0.0008, ao=0.008, fine=2.8, bump=0.25),
        steel=t.finish("steel", "#4b4f51", 0.40, 0.90, bare="#a2a6a8", bare_rough=0.28, wear=0.45, dirt=0.7, dust=0.05, scratch=0.30, edge=0.0007, ao=0.006, fine=3.0, bump=0.25),
        bright=t.finish("bright", "#a7abad", 0.28, 0.98, bare="#c9cdcf", bare_rough=0.2, wear=0.3, dirt=0.6, dust=0.0, scratch=0.2, edge=0.0006, ao=0.004, fine=3.0, bump=0.10),
        lever=t.finish("lever", "#4b5338", 0.46, 0.0, bare="#9b9f9f", bare_rough=0.30, wear=0.75, dirt=0.6, dust=0.06, scratch=0.55, edge=0.0008, ao=0.006, fine=2.8, bump=0.25),
        foil=t.finish("foil", "#a9adae", 0.34, 0.85, wear=0.0, dirt=0.5, dust=0.0, scratch=0.4, edge=0.0004, ao=0.004, fine=3.0, bump=0.5),
        thread=t.finish("thread", "#2c6f8a", 0.80, 0.0, wear=0.0, scratch=0.0, dirt=0.2, dust=0.0, ao=0.003, fine=3.0),
        threads=cloth(),
    )
    for n, f, w in BUILD:
        if not only or n in only or (n == "m_pills" and "tablet" in only):
            with t.thing(n, w):
                f(t, F)
    t.build(os.path.join(out, "items.glb"), draft, only)
    if os.environ.get("PREVIEW"):
        os.makedirs(os.environ["PREVIEW"], exist_ok=True)
        t.look(os.environ["PREVIEW"], samples=int(os.environ.get("PSAMPLES", "16")))


if __name__ == "__main__":
    main()
