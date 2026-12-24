"""
The game's own weapons (all fictional): KV-7, SR-3 (Halden Arms), VX-9, P9 (Corvane Defense), M-12 (Stroud & Vale),
LR-50 (Aurland Precision).

    /home/user/.venv-blender/bin/python blender/generators/guns.py [vx9 p9 …]
      DRAFT=1            plain materials, no bake: seconds instead of minutes
      SIZE=1024          pixels of the texture set      SAMPLES=20    of the bake
      OUT=<dir>          default: apps/game-client/public/assets/weapons
      PREVIEW=<dir>      pictures of the finished model; VIEWS=left,fp picks some of them
    then node tools/pack-glb.mjs --textures <files>, node tools/manifest-sync.mjs

Coordinates are the game's (see blender/lib/gun.py): x to the right, y up, z towards the muzzle. Mount points
(rail heights, muzzle, grips) are part of the game: sights, hands and attachments stand on them.
"""
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))
import gun  # noqa: E402
from gun import Gun, carve, chamfer, copy, grip, hexa, mark, mirror, move, pin, place, rail, raked, rounded, rrect, screw, slab, tube, turn, turned, wire  # noqa: E402,F401

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
OUT = os.environ.get("OUT") or os.path.join(ROOT, "apps/game-client/public/assets/weapons")
SIZE, SAMPLES, DRAFT = int(os.environ.get("SIZE", 1024)), int(os.environ.get("SAMPLES", 20)), bool(os.environ.get("DRAFT"))


def knob(z, y, r, h, mat, side=1, x=0.0, teeth=0, seg=24):
    """Round control on a side of the weapon, optionally with a knurled rim."""
    shape = (lambda a, t: 1 - 0.05 * (0.5 - 0.5 * math.cos(a * teeth))) if teeth else None
    return turn("knob", [(0, r), (side * h * 0.8, r), (side * h, r * 0.86), (side * h, 0)], mat, x, y, z, "x", max(seg, teeth * 4), shape)


def trigger(g, z, y, mat, deep=0.020, w=0.0066, curve=0.0045):
    """A trigger blade with its shoe; turns about its pin at (y, z)."""
    n = 8
    front = [(z - 0.001 + curve * (1 - (2 * k / n - 0.75) ** 2) * -1 + 0.006, y - deep * k / n) for k in range(n + 1)]
    back = [(a - 0.0052 + 0.0018 * (k / n), b) for k, (a, b) in enumerate(front)]
    pts = [(z + 0.007, y + 0.007, 0.002)] + front + [(front[-1][0] - 0.002, front[-1][1] - 0.0012)] + list(reversed(back)) + [(z - 0.005, y + 0.007, 0.002)]
    g.put("trigger", slab("trigger", pts, w, mat, bevel=0.0014, seg=2))
    g.pivot("trigger", 0, y + 0.004, z)


def vx9():
    """Submachine gun: aluminium upper with a full rail, polymer lower, folding stock. Everything Corvane makes leans forward by 14 degrees."""
    g = Gun("vx9", SIZE, SAMPLES)
    alu = g.finish("alu", "#26282c", 0.46, 0.85, paint=True, bare="#8f9398", wear=0.55, dirt=0.5, dust=0.10, grain=0.05, bump=0.18, marks=[
        mark("CORVANE DEFENSE", -0.0590, 0.0212, 0.0046, colour="#b4b8bc", engrave=0.0002, strength=0.75),
        mark("VX-9   9 MM   PORT MERIDIAN", -0.0590, 0.0140, 0.0032, colour="#a4a8ac", engrave=0.0002, strength=0.6, bold=False),
        mark("CORVANE DEFENSE", -0.0590, 0.0176, 0.0046, "right", colour="#b4b8bc", engrave=0.0002, strength=0.75),
    ])
    poly = g.finish("poly", "#303234", 0.60, 0.0, paint=True, wear=0.35, dirt=0.55, dust=0.14, grain=0.07, bump=0.34, scratch=0.35, marks=[
        mark("VX-9", 0.0800, -0.0300, 0.0072, colour="#c4c6c4", engrave=0.0003, strength=0.7),
        mark("VX-9", 0.0800, -0.0300, 0.0072, "right", colour="#c4c6c4", engrave=0.0003, strength=0.7),
        mark("PM 04417", -0.0640, -0.0165, 0.0030, "right", colour="#aeb2b6", engrave=0.0002, strength=0.6, bold=False),
    ])
    hold = g.finish("hold", "#1d1e1f", 0.74, 0.0, wear=0.25, dirt=0.6, dust=0.12, grain=0.05, bump=0.2, scratch=0.1, stipple=(620, 0.0006))
    steel = g.finish("steel", "#1b1c1e", 0.36, 0.95, bare="#a5a8ab", wear=0.75, dirt=0.4, dust=0.05, grain=0.04, bump=0.14, fine=1.6, marks=[
        mark("10\n\n20\n\n30", 0.0850, -0.1230, 0.0880, colour="#c2c4c2", strength=0.55, bold=False) | dict(size=(0.0042, 0.0880))])
    raw = g.finish("raw", "#8b8e91", 0.32, 1.0, wear=0.4, dirt=0.5, dust=0.0, grain=0.05, bump=0.1, scratch=0.7, fine=1.6)
    brass = g.finish("brass", "#a5762f", 0.30, 1.0, wear=0.3, dirt=0.4, dust=0.0, grain=0.05, bump=0.05, fine=2)
    rubber = g.finish("rubber", "#171717", 0.86, 0.0, wear=0.2, dirt=0.7, dust=0.22, grain=0.08, bump=0.4, scratch=0.05)
    red = g.finish("red", "#b3261c", 0.5, 0.0, wear=0.3, dirt=0.3)
    lean = lambda z, k: lambda x, y, t: (x, y, t + (y - 0.022) * k * min(1.0, max(0.0, 1 - abs(t - z) / 0.012)))  # noqa: E731  an end that leans

    # ---- upper receiver
    up = mirror([(0.0125, -0.0125, 0.0015), (0.0170, -0.0085, 0.002), (0.0188, 0.0010, 0.003), (0.0188, 0.0290, 0.0045), (0.0128, 0.0425, 0.002), (0.0112, 0.0510, 0.0008)])
    upper = tube("upper", [(-0.1200, up), (-0.1080, up), (0.1440, up), (0.1560, up)], alu, ends=(0.0012, 0.0012), shape=lean(0.1560, 0.25))
    port = [(0.0030, -0.0030, 0.002), (0.0590, -0.0030, 0.002), (0.0590, 0.0190, 0.002), (0.0085, 0.0190, 0.004)]
    cuts = [slab("port", port, 0.02, at=0.0205, bevel=0, arc=2), slab("channel", rrect(0.0860, 0.0062, 0.0031, 0.1150, 0.0315, 3), 0.012, at=-0.0190, bevel=0)]
    for s in (1, -1):
        # a long panel let into each side, leaning at both ends
        z0, z1 = (-0.1040, -0.0120) if s > 0 else (-0.1040, 0.0560)
        cuts.append(slab("panel", raked(z0, z1, 0.0070, 0.0262, 0.003), 0.0030, at=s * 0.0192, bevel=0, arc=2))
        cuts += [slab("serration", raked(0.0790 + i * 0.0074, 0.0826 + i * 0.0074, 0.0020, 0.0262, 0.001), 0.0024, at=s * 0.0190, bevel=0, arc=1) for i in range(5)] if s > 0 else []
    upper = chamfer(carve(upper, cuts), 0.0004, 65)
    g.put("body", upper, rail(-0.1150, 0.1560, 0.06, alu))
    g.put("body", slab("frame", [(p[0] + (0.0016 if i in (1, 2) else -0.0016), p[1] + (0.0014 if i > 1 else -0.0014), 0.003) for i, p in enumerate(port)], 0.0012, alu, at=0.0190, holes=[port], bevel=0.0005, seg=1, arc=2))
    g.put("body", slab("liner", rrect(0.1100, 0.0300, 0.002, 0.0450, 0.0100), 0.0060, steel, at=0.0030, bevel=0))
    # deflector behind the port
    g.put("body", slab("deflector", [(-0.0060, 0.0040, 0.001), (0.0010, 0.0040, 0.001), (0.0040, 0.0200, 0.002), (-0.0020, 0.0200, 0.002)], 0.0050, alu, at=0.0196, bevel=0.0016, seg=2, shape=lambda z, y, x: (z, y, x if x < 0.0205 else x - 0.0016 * max(0.0, -z / 0.006))))

    # ---- handguard: hollow, slotted, its front leaning
    fore = mirror([(0.0125, -0.0092, 0.002), (0.0168, -0.0050, 0.002), (0.0178, 0.0020, 0.003), (0.0178, 0.0285, 0.0045), (0.0124, 0.0415, 0.002), (0.0108, 0.0510, 0.0008)])
    hand = tube("hand", [(0.1575, fore), (0.1695, fore), (0.2740, fore), (0.2860, fore)], alu, ends=(0.0012, 0.0014), shape=lambda x, y, z: (x, y, z + (y - 0.022) * 0.25 * max(0.0, 1 - min(z - 0.1575, 0.2860 - z) / 0.012)))
    vents = [slab("vent", raked(0.1780 + i * 0.0200, 0.1915 + i * 0.0200, 0.0130, 0.0268, 0.0020), 0.06, bevel=0, arc=2) for i in range(5)]
    slots = [slab("slot", raked(0.1770 + i * 0.0350, 0.2050 + i * 0.0350, -0.0010, 0.0060, 0.0034, 0.0), 0.06, bevel=0, arc=3) for i in range(3)]
    top = [slab("top", rounded([(0.1800 + i * 0.0290, -0.0040, 0.0035), (0.1990 + i * 0.0290, -0.0040, 0.0035), (0.1990 + i * 0.0290, 0.0040, 0.0035), (0.1800 + i * 0.0290, 0.0040, 0.0035)], 3), 0.03, at=-0.0100, plane="top", bevel=0) for i in range(3)]
    hollow = mirror([(0.0100, -0.0066, 0.002), (0.0142, -0.0030, 0.002), (0.0152, 0.0030, 0.003), (0.0152, 0.0275, 0.004), (0.0100, 0.0392, 0.002), (0.0084, 0.0480, 0.0008)])
    hand = carve(hand, tube("bore", [(0.1640, hollow), (0.3000, hollow)], ends=(0, 0)), vents + slots, top)
    g.put("body", chamfer(hand, 0.0004, 65), rail(0.1620, 0.2800, 0.06, alu))
    for s in (1, -1):
        g.put("body", screw(s * 0.0170, 0.0205, 0.1700, steel, way=s, r=0.0030))
    g.barrel(0.2500, 0.3180, -0.0340, 0.0850, 0.0080)
    g.put("barrel", turn("barrel", [(0.1560, 0.0125), (0.1800, 0.0125), (0.1815, 0.0112), (0.2350, 0.0105), (0.2360, 0.0088), (0.2500, 0.0080), (0.3180, 0.0078), (0.3190, 0.0064), (0.3215, 0.0064), (0.3222, 0.0086), (0.3232, 0.0095),
                                  (0.3435, 0.0095), (0.3450, 0.0086), (0.3450, 0.0052), (0.3300, 0.0046), (0.3300, 0.0)], steel, 0, 0.0080, 0, seg=24, shape=lambda a, t: 1 - (0.035 * (0.5 - 0.5 * math.cos(a * 16)) if 0.3235 < t < 0.343 else 0)))
    # what fills it above the barrel: the tube of the charging handle
    g.put("body", turn("guide", [(0.1560, 0.0062), (0.2700, 0.0062), (0.2712, 0.0050), (0.2712, 0.0)], steel, 0, 0.0315, 0, seg=14))
    g.put("body", side_rail(0.1720, 0.2320, 0.0260, 0.0, alu), under_rail(0.1660, 0.2480, -0.0180, alu))

    # ---- bolt in the port, charging handle on the left
    g.put("bolt", tube("bolt", [(-0.0200, rrect(0.0250, 0.0190, 0.004, 0.0030, 0.0080, 2)), (0.0570, rrect(0.0250, 0.0190, 0.004, 0.0030, 0.0080, 2))], raw, ends=(0.0008, 0.0012)),
          slab("claw", [(0.0300, 0.0120, 0.0008), (0.0555, 0.0120, 0.0008), (0.0555, 0.0080, 0.0008), (0.0300, 0.0080, 0.0008)], 0.0016, steel, at=0.0159, bevel=0.0005, seg=1))
    g.pivot("bolt", 0.0150, 0.0100, 0.0300)
    g.put("charge", slab("lever", [(0.1385, 0.0290, 0.0015), (0.1520, 0.0290, 0.0025), (0.1520, 0.0340, 0.0025), (0.1385, 0.0340, 0.0015)], 0.0200, steel, at=-0.0265, bevel=0.0012),
          turn("knob", [(-0.0420, 0.0), (-0.0420, 0.0042), (-0.0403, 0.0058), (-0.0290, 0.0058), (-0.0275, 0.0042), (-0.0275, 0.0)], steel, 0, 0.0315, 0.1452, "x", 24, lambda a, t: 1 - 0.07 * (0.5 - 0.5 * math.cos(a * 12))))
    g.pivot("charge", -0.0200, 0.0315, 0.1452)

    # ---- lower: receiver, magazine well, trigger guard, grip
    thin = lambda z, y, x: (z, y, x * (1 - 0.10 * max(0.0, min(1.0, (-0.012 - y) / 0.05))))  # noqa: E731
    low = slab("lower", [(-0.1180, -0.0080, 0.001), (0.1200, -0.0080, 0.001), (0.1245, -0.0185, 0.003), (0.1150, -0.0300, 0.004), (0.0420, -0.0300, 0.004), (0.0360, -0.0262, 0.004), (-0.0220, -0.0262, 0.004),
                         (-0.0600, -0.0262, 0.010), (-0.0980, -0.0232, 0.010), (-0.1230, -0.0205, 0.002)], 0.0345, poly, bevel=0.0028, seg=3, shape=thin)
    well = tube("well", [(-0.0640, rrect(0.0388, 0.0710, 0.005, 0, 0.0805)), (-0.0550, rrect(0.0370, 0.0680, 0.005, 0, 0.0800)), (-0.0200, rrect(0.0362, 0.0665, 0.004, 0, 0.0798)), (-0.0140, rrect(0.0330, 0.0640, 0.004, 0, 0.0798))],
                poly, ends=(0.0014, 0.001), axis="y", shape=lambda x, y, z: (x, y + (z - 0.08) * 0.10 * max(0.0, min(1.0, (-0.03 - y) / 0.03)), z + max(0.0, z - 0.08) * 0.0))
    well = carve(well, tube("mouth", [(-0.0720, rrect(0.0330, 0.0580, 0.003, 0, 0.0797)), (-0.0600, rrect(0.0312, 0.0530, 0.003, 0, 0.0797)), (-0.0300, rrect(0.0308, 0.0525, 0.003, 0, 0.0797))], ends=(0, 0), axis="y"),
                 [slab("relief", raked(0.0530 + i * 0.0072, 0.0562 + i * 0.0072, -0.0560, -0.0390, 0.0012), 0.0030, at=s * 0.0190, bevel=0, arc=1) for i in range(8) for s in (1, -1)])
    g.put("body", low, chamfer(well, 0.0004, 65))
    guard = slab("guard", [(0.0500, -0.0240, 0.002), (0.0500, -0.0490, 0.010), (0.0330, -0.0530, 0.008), (-0.0140, -0.0530, 0.010), (-0.0360, -0.0420, 0.006), (-0.0400, -0.0240, 0.002)], 0.0130, poly,
                 holes=[[(0.0445, -0.0265, 0.003), (0.0445, -0.0450, 0.006), (0.0310, -0.0492, 0.006), (-0.0120, -0.0492, 0.008), (-0.0272, -0.0395, 0.006), (-0.0300, -0.0265, 0.003)]], bevel=0.0018, seg=2)
    g.put("body", guard)
    trigger(g, 0.0040, -0.0265, steel)
    # the grip: a tail over the hand, a step for the fingers, rough all round
    g.put("body", grip("grip", (-0.0470, -0.0180), (-0.0770, -0.1230), [
        (0.00, 0.0330, 0.0230, 0.0400), (0.05, 0.0330, 0.0222, 0.0385), (0.11, 0.0326, 0.0208, 0.0335), (0.17, 0.0316, 0.0194, 0.0285), (0.24, 0.0302, 0.0184, 0.0250), (0.36, 0.0304, 0.0196, 0.0236), (0.50, 0.0312, 0.0210, 0.0250),
        (0.60, 0.0314, 0.0206, 0.0262), (0.74, 0.0308, 0.0194, 0.0262), (0.86, 0.0304, 0.0200, 0.0254), (0.94, 0.0308, 0.0220, 0.0254)], hold, seg=26, square=2.7))
    g.put("body", grip("cap", (-0.0755, -0.1165), (-0.0778, -0.1258), [(0.0, 0.0322, 0.0228, 0.0264), (1.0, 0.0322, 0.0232, 0.0264)], poly, seg=26, ends=(0.0008, 0.0014), square=2.9))
    # ---- controls
    for s in (1, -1):
        g.put("body", knob(-0.0330, -0.0165, 0.0056, 0.0035, steel, s, s * 0.0168))
        g.put("body", slab("select", turned([(-0.0330, -0.0142, 0.002), (-0.0330, -0.0188, 0.002), (-0.0090, -0.0182, 0.0016), (-0.0090, -0.0150, 0.0016)], -14, (-0.0330, -0.0165)), 0.0030, steel, at=s * 0.0198, bevel=0.0008))
        for a, m in ((-14, red), (18, raw)):
            g.put("body", turn("dot", [(s * 0.0170, 0.0011), (s * 0.01745, 0.0011)], m, 0, -0.0165 + 0.0275 * math.sin(math.radians(a)), -0.0330 + 0.0275 * math.cos(math.radians(a)), "x", 10))
        g.put("body", slab("release", [(0.0430, -0.0340, 0.002), (0.0480, -0.0340, 0.001), (0.0480, -0.0480, 0.001), (0.0415, -0.0480, 0.003)], 0.0050, steel, at=s * 0.0108, bevel=0.0010))
    g.put("body", slab("catch", [(0.0100, -0.0120, 0.002), (0.0330, -0.0120, 0.002), (0.0330, -0.0155, 0.0015), (0.0185, -0.0165, 0.001), (0.0100, -0.0205, 0.002)], 0.0030, steel, at=-0.0184, bevel=0.0008))
    for z, y, w, r in ((0.1060, -0.0165, 0.0364, 0.0034), (-0.1030, -0.0145, 0.0364, 0.0034), (0.0040, -0.0185, 0.0352, 0.0021), (-0.0170, -0.0150, 0.0352, 0.0021)):
        g.put("body", pin(y, z, steel, w, r))

    # ---- magazine: sheet steel, ribs, holes to count by, a polymer foot
    tilt = lambda y: 0.0797 + (y + 0.024) * -0.035  # noqa: E731
    sec = lambda y, k=0.0: rrect(0.0262 - k, 0.0480 - k, 0.0055, 0, tilt(y), 3)  # noqa: E731
    m = tube("mag", [(-0.0240, sec(-0.024, 0.004)), (-0.0300, sec(-0.03)), (-0.1925, sec(-0.1925))], steel, ends=(0.001, 0.0006), axis="y")
    holes = [turn("hole", [(-0.03, 0.0021), (0.03, 0.0021)], None, 0, y, tilt(y) - 0.0150, "x", 10) for y in (-0.0820, -0.1025, -0.1230, -0.1435, -0.1640)]
    m = carve(m, holes)
    ribs = [slab("rib", rounded([(tilt(-0.07) + d - 0.0016, -0.0700, 0.0014), (tilt(-0.07) + d + 0.0016, -0.0700, 0.0014), (tilt(-0.186) + d + 0.0016, -0.1860, 0.0014), (tilt(-0.186) + d - 0.0016, -0.1860, 0.0014)], 2), 0.0050, steel, at=s * 0.0113, bevel=0.0005, seg=1)
            for d in (-0.0070, 0.0010, 0.0150) for s in (1, -1)]
    g.put("mag", m, ribs, [turn("case", [(-0.0095, 0.0048), (0.0095, 0.0048)], brass, 0, y, tilt(y) - 0.0150, "x", 10) for y in (-0.0820, -0.1025, -0.1230, -0.1435, -0.1640)])
    g.put("mag", tube("foot", [(-0.1915, rrect(0.0290, 0.0530, 0.005, 0, tilt(-0.19), 3)), (-0.2000, rrect(0.0300, 0.0545, 0.005, 0, tilt(-0.2) + 0.001, 3)), (-0.2062, rrect(0.0290, 0.0530, 0.005, 0, tilt(-0.2) + 0.001, 3))], poly, ends=(0.001, 0.0016), axis="y"))
    g.put("mag", turn("round", [(0.0610, 0.0), (0.0610, 0.0046), (0.0790, 0.0046), (0.0800, 0.0044)], brass, 0.0015, -0.0222, 0, seg=12), turn("bullet", [(0.0798, 0.0044), (0.0840, 0.0041), (0.0885, 0.0028), (0.0905, 0.0)], raw, 0.0015, -0.0222, 0, seg=12))
    g.pivot("mag", 0, -0.0392, 0.0703)

    # ---- stock: hinge, skeleton, cheek piece, rubber pad
    g.put("body", slab("block", [(-0.1450, 0.0385, 0.003), (-0.1190, 0.0445, 0.001), (-0.1190, -0.0105, 0.001), (-0.1450, -0.0105, 0.003)], 0.0230, alu, bevel=0.0020, seg=2))
    g.put("body", turn("hinge", [(-0.0140, 0.0042), (-0.0128, 0.0054), (0.0408, 0.0054), (0.0420, 0.0042)], steel, -0.0085, 0, -0.1440, "y", 16))
    g.put("body", slab("button", rrect(0.0100, 0.0150, 0.002, -0.1330, 0.0140), 0.0034, steel, at=0.0120, bevel=0.0010))
    out = [(-0.1440, 0.0365, 0.004), (-0.2960, 0.0300, 0.004), (-0.3165, 0.0310, 0.003), (-0.3165, -0.0740, 0.003), (-0.2960, -0.0740, 0.010), (-0.1660, -0.0080, 0.016), (-0.1440, -0.0080, 0.004)]
    hole = [(-0.1650, 0.0200, 0.004), (-0.2905, 0.0150, 0.006), (-0.2985, -0.0170, 0.004), (-0.2985, -0.0530, 0.006), (-0.2890, -0.0560, 0.006), (-0.1730, 0.0050, 0.006)]
    g.put("body", slab("stock", out, 0.0150, poly, holes=[hole], bevel=0.0032, seg=3))
    # a groove along the lower bar and the plate behind
    g.put("body", slab("plate", [(-0.3150, 0.0290, 0.002), (-0.3030, 0.0285, 0.002), (-0.3030, -0.0600, 0.002), (-0.3150, -0.0720, 0.002)], 0.0200, poly, bevel=0.0024, seg=2))
    cheek = mirror([(0.0095, 0.0185, 0.003), (0.0135, 0.0235, 0.003), (0.0135, 0.0330, 0.005), (0.0070, 0.0415, 0.005)], 3)
    g.put("body", tube("cheek", [(-0.2880, move(cheek, 0, -0.0045)), (-0.1720, cheek)], hold, ends=(0.004, 0.004), seg=3))
    pad = rounded([(-0.0150, -0.0790, 0.010), (0.0150, -0.0790, 0.010), (0.0150, 0.0350, 0.010), (-0.0150, 0.0350, 0.010)], 4)
    pd = tube("pad", [(-0.3270, inset_all(pad, 0.0015)), (-0.3250, pad), (-0.3165, pad), (-0.3150, inset_all(pad, 0.0015))], rubber, ends=(0.0015, 0.0008))
    pd = carve(pd, [slab("cut", [(-0.0170, y - 0.0012), (0.0170, y + 0.0022), (0.0170, y + 0.0046), (-0.0170, y + 0.0012)], 0.0040, at=-0.3270, bevel=0, plane="front") for y in [-0.0690 + i * 0.0085 for i in range(12)]])
    g.put("body", pd)
    for z, y in ((-0.3090, 0.0210), (-0.3090, -0.0600)):
        g.put("body", screw(0.0097, y, z, steel, way=1), screw(-0.0097, y, z, steel, way=-1))
    # sling socket at the back
    for s in (1, -1):
        g.put("body", turn("socket", [(s * 0.0065, 0.0062), (s * 0.0082, 0.0062), (s * 0.0086, 0.0056), (s * 0.0086, 0.0042), (s * 0.0060, 0.0042), (s * 0.0060, 0.0)], steel, 0, 0.0250, -0.1570, "x", 18))

    for n, p in dict(muzzle=(0, 0.008, 0.345), muzzle_mount=(0, 0.008, 0.340), optic_mount=(0, 0.06, 0.010), under_mount=(0, -0.018, 0.200), laser_mount=(0.026, 0, 0.200), grip_R=(0, -0.060, -0.060), grip_L=(0, -0.030, 0.210),
                     iron_front=(0, 0.060, 0.137), iron_rear=(0, 0.060, -0.076), eject=(0.025, 0.010, 0.032)).items():
        g.point(n, *p)
    return g


def p9():
    """Service pistol: machined slide on a polymer frame. The slide with all that sits on it moves as one."""
    g = Gun("p9", SIZE, SAMPLES)
    slide = g.finish("slide", "#202225", 0.38, 0.92, paint=True, bare="#a3a7ab", wear=0.75, dirt=0.4, dust=0.06, grain=0.04, bump=0.14, fine=1.5, marks=[
        mark("CORVANE  P9", 0.0560, 0.0225, 0.0044, colour="#bfc2c5", engrave=0.0002, strength=0.75),
        mark("9 MM", 0.0560, 0.0165, 0.0030, colour="#aeb1b4", engrave=0.0002, strength=0.6, bold=False),
        mark("P9", 0.0650, 0.0205, 0.0056, "right", colour="#bfc2c5", engrave=0.0002, strength=0.75),
    ])
    frame = g.finish("frame", "#2c2e30", 0.62, 0.0, paint=True, wear=0.3, dirt=0.55, dust=0.12, grain=0.07, bump=0.3, scratch=0.3, fine=1.3, marks=[
        # above the edge that runs down the frame: what lies across it would be cut in two
        mark("PORT MERIDIAN", 0.0930, -0.0015, 0.0024, "right", colour="#a6a9ab", engrave=0.0002, strength=0.55, bold=False),
    ])
    hold = g.finish("hold", "#1d1e1f", 0.76, 0.0, wear=0.2, dirt=0.6, dust=0.1, grain=0.05, bump=0.2, scratch=0.1, stipple=(760, 0.0007), fine=1.3)
    steel = g.finish("steel", "#1b1c1e", 0.36, 0.95, bare="#a5a8ab", wear=0.7, dirt=0.4, dust=0.04, grain=0.04, bump=0.12, fine=2)
    raw = g.finish("raw", "#7f8386", 0.30, 1.0, wear=0.4, dirt=0.35, dust=0.0, grain=0.05, bump=0.08, scratch=0.7, fine=2)
    brass = g.finish("brass", "#a5762f", 0.30, 1.0, wear=0.3, dirt=0.4, dust=0.0, grain=0.05, bump=0.05, fine=2)
    plate = g.finish("plate", "#8d9093", 0.42, 1.0, wear=0.2, dirt=0.4, dust=0.0, grain=0.04, bump=0.1, fine=2, marks=[mark("PM 90322", 0.0980, -0.0026, 0.0026, colour="#1c1d1f", engrave=0.0002, bold=False)])
    red = g.finish("red", "#b3261c", 0.5, 0.0, wear=0.3, dirt=0.3)

    # ---- slide: a section with flats, raked grooves at both ends, a port on top and right, windows that show the barrel
    s0 = mirror([(0.0110, 0.0048, 0.0008), (0.0126, 0.0056, 0.0012), (0.0126, 0.0290, 0.0022), (0.0092, 0.0352, 0.0012), (0.0060, 0.0360, 0.001)])
    s1 = mirror([(0.0100, 0.0060, 0.0008), (0.0112, 0.0072, 0.0012), (0.0112, 0.0280, 0.0022), (0.0084, 0.0346, 0.0012), (0.0056, 0.0354, 0.001)])
    lean = lambda x, y, z: (x, y, z + (y - 0.020) * 0.25 * (1 if z > 0.1 else 0) * min(1.0, max(0.0, (z - 0.110) / 0.025)))  # noqa: E731
    sl = tube("slide", [(-0.0550, s0), (-0.0480, s0), (0.1060, s0), (0.1180, s1), (0.1340, s1)], slide, ends=(0.0012, 0.0016), shape=lean)
    cuts = [slab("groove", raked(-0.0470 + i * 0.0052, -0.0444 + i * 0.0052, 0.0100, 0.0300, 0.0006), 0.0022, at=s * 0.0128, bevel=0, arc=1) for i in range(7) for s in (1, -1)]
    cuts += [slab("groove", raked(0.0790 + i * 0.0052, 0.0816 + i * 0.0052, 0.0100, 0.0262, 0.0006), 0.0022, at=s * 0.0128, bevel=0, arc=1) for i in range(5) for s in (1, -1)]
    port = tube("port", [(0.0080, [(0.0030, 0.0300), (0.0200, 0.0150), (0.0200, 0.0500), (-0.0070, 0.0500), (-0.0070, 0.0300)]), (0.0500, [(0.0030, 0.0300), (0.0200, 0.0150), (0.0200, 0.0500), (-0.0070, 0.0500), (-0.0070, 0.0300)])], ends=(0, 0))
    under = slab("under", [(-0.0400, 0.0000), (0.1400, 0.0000), (0.1400, 0.0100), (-0.0400, 0.0100)], 0.0190, bevel=0)
    bore = turn("bore", [(0.0400, 0.0078), (0.1500, 0.0078)], None, 0, 0.0220, 0, seg=20)
    sl = carve(sl, cuts, port, under, bore)
    wins = [slab("window", raked(0.1080 + i * 0.0100, 0.1140 + i * 0.0100, 0.0180, 0.0290, 0.0016), 0.05, bevel=0, arc=2) for i in range(2)]
    g.put("bolt", chamfer(carve(sl, wins), 0.00035, 62))
    g.put("bolt", slab("extractor", [(0.0060, 0.0212, 0.0008), (0.0060, 0.0182, 0.0008), (-0.0112, 0.0182, 0.0008), (-0.0112, 0.0212, 0.0008)], 0.0016, steel, at=0.0126, bevel=0.0004, seg=1))
    g.put("bolt", slab("back", [(-0.0070, 0.0110, 0.002), (0.0070, 0.0110, 0.002), (0.0070, 0.0290, 0.002), (-0.0070, 0.0290, 0.002)], 0.0016, steel, at=-0.0553, plane="front", bevel=0.0005, seg=1))
    g.put("bolt", slab("face", [(-0.0080, 0.0140), (0.0080, 0.0140), (0.0080, 0.0310), (-0.0080, 0.0310)], 0.0030, raw, at=0.0070, plane="front", bevel=0.0003, seg=1))
    g.pivot("bolt", 0, 0.0200, 0.0400)

    # ---- barrel: hood in the port, crowned muzzle just in front of the slide
    g.put("body", tube("hood", [(0.0090, mirror([(0.0070, 0.0160, 0.001), (0.0086, 0.0180, 0.001), (0.0086, 0.0290, 0.002), (0.0060, 0.0342, 0.001)])), (0.0490, mirror([(0.0070, 0.0160, 0.001), (0.0086, 0.0180, 0.001), (0.0086, 0.0290, 0.002), (0.0060, 0.0342, 0.001)]))], raw, ends=(0.0008, 0.0008)))
    g.put("body", turn("barrel", [(0.0450, 0.0071), (0.1395, 0.0071), (0.1420, 0.0062), (0.1420, 0.0050), (0.1300, 0.0045), (0.1300, 0.0)], raw, 0, 0.0220, 0, seg=24))
    g.put("body", turn("spring", [(0.0600, 0.0036), (0.1300, 0.0036), (0.1312, 0.0030), (0.1312, 0.0)], steel, 0, 0.0088, 0, seg=14))

    # ---- frame: dust cover with a rail, trigger guard, tang
    body = slab("frame", [(-0.0560, 0.0080, 0.002), (0.1230, 0.0080, 0.001), (0.1262, -0.0050, 0.003), (0.1230, -0.0140, 0.002), (0.0560, -0.0140, 0.003), (0.0500, -0.0120, 0.002), (-0.0060, -0.0120, 0.004), (-0.0480, -0.0160, 0.008), (-0.0580, -0.0060, 0.008), (-0.0730, -0.0010, 0.003), (-0.0735, 0.0062, 0.003)],
                0.0256, frame, bevel=0.0030, seg=3, shape=lambda z, y, x: (z, y, x * (1 - 0.45 * max(0.0, min(1.0, (-0.0540 - z) / 0.019)) ** 1.5)))
    body = carve(body, [slab("notch", [(0.0660 + i * 0.0100, -0.0200), (0.0712 + i * 0.0100, -0.0200), (0.0712 + i * 0.0100, -0.0112), (0.0660 + i * 0.0100, -0.0112)], 0.05, bevel=0) for i in range(5)],
                 [slab("rabbet", [(0.0580, -0.0106, 0.0006), (0.1290, -0.0106, 0.0006), (0.1290, -0.0076, 0.0006), (0.0580, -0.0076, 0.0006)], 0.0040, at=s * 0.0136, bevel=0, arc=1) for s in (1, -1)])
    g.put("body", chamfer(body, 0.0004, 65))
    g.put("body", slab("guard", [(0.0600, -0.0100, 0.002), (0.0600, -0.0240, 0.003), (0.0560, -0.0385, 0.006), (0.0480, -0.0420, 0.005), (0.0060, -0.0420, 0.010), (-0.0140, -0.0320, 0.006), (-0.0160, -0.0100, 0.002)], 0.0120, frame,
                       holes=[[(0.0530, -0.0125, 0.003), (0.0530, -0.0240, 0.003), (0.0500, -0.0350, 0.006), (0.0440, -0.0382, 0.005), (0.0080, -0.0382, 0.009), (-0.0040, -0.0320, 0.006), (-0.0040, -0.0125, 0.003)]], bevel=0.0018, seg=2))
    trigger(g, 0.0180, -0.0125, steel, 0.0190, 0.0064, 0.0040)
    # grip with a stipple all round, a magazine well that flares
    g.put("body", grip("grip", (-0.0190, -0.0060), (-0.0426, -0.1030), [
        (0.00, 0.0220, 0.0160, 0.0290), (0.05, 0.0236, 0.0180, 0.0290), (0.10, 0.0268, 0.0200, 0.0275), (0.16, 0.0286, 0.0216, 0.0250), (0.23, 0.0294, 0.0226, 0.0244), (0.32, 0.0300, 0.0232, 0.0252), (0.46, 0.0306, 0.0238, 0.0268),
        (0.60, 0.0306, 0.0236, 0.0280), (0.76, 0.0302, 0.0232, 0.0282), (0.90, 0.0300, 0.0234, 0.0278), (0.96, 0.0306, 0.0246, 0.0282), (1.0, 0.0312, 0.0252, 0.0286)], hold, seg=28, square=2.9, ends=(0, 0.0014)))
    for s in (1, -1):  # a rest for the thumb, the marked plate on the left
        g.put("body", slab("rest", [(-0.0040, -0.0040, 0.002), (0.0440, -0.0040, 0.002), (0.0480, -0.0110, 0.002), (0.0000, -0.0110, 0.002)], 0.0016, frame, at=s * 0.0132, bevel=0.0005, seg=1))
        g.put("body", slab("release", [(-0.0140, -0.0225, 0.002), (-0.0060, -0.0225, 0.002), (-0.0078, -0.0315, 0.002), (-0.0158, -0.0315, 0.002)], 0.0060, steel, at=s * 0.0132, bevel=0.0010))
    g.put("body", slab("plate", rrect(0.0230, 0.0050, 0.0010, 0.0980, -0.0026, 2), 0.0010, plate, at=-0.0128, bevel=0.0003, seg=1))
    g.put("body", slab("stop", [(-0.0020, 0.0060, 0.001), (0.0260, 0.0060, 0.0015), (0.0275, 0.0022, 0.001), (0.0060, 0.0014, 0.001), (-0.0020, 0.0024, 0.001)], 0.0030, steel, at=-0.0138, bevel=0.0007))
    g.put("body", slab("takedown", rrect(0.0110, 0.0052, 0.0014, 0.0420, 0.0040, 2), 0.0274, steel, bevel=0.0008))
    for z, y in ((0.0140, -0.0060), (-0.0360, -0.0040)):
        g.put("body", pin(y, z, steel, 0.0262, 0.0018))

    # ---- magazine: a polymer foot below, brass and lips above when it is out
    ax = lambda y: -0.0190 + (-0.0060 - y) * -0.243  # noqa: E731  along the grip
    sec = lambda y, w=0.0220, d=0.0360: rrect(w, d, 0.005, 0, ax(y) - 0.0020, 3)  # noqa: E731
    m = tube("mag", [(-0.0080, sec(-0.008, 0.0170, 0.0330)), (-0.0150, sec(-0.015)), (-0.1030, sec(-0.103))], steel, ends=(0.001, 0), axis="y")
    m = carve(m, [turn("hole", [(-0.03, 0.0018), (0.03, 0.0018)], None, 0, y, ax(y) - 0.0130, "x", 10) for y in (-0.0400, -0.0540, -0.0680, -0.0820)])
    g.put("mag", m, [turn("case", [(-0.0085, 0.0046), (0.0085, 0.0046)], brass, 0, y, ax(y) - 0.0130, "x", 10) for y in (-0.0400, -0.0540, -0.0680, -0.0820)])
    g.put("mag", turn("round", [(-0.0330, 0.0), (-0.0330, 0.0046), (-0.0150, 0.0046), (-0.0140, 0.0043)], brass, 0, -0.0062, 0, seg=12), turn("bullet", [(-0.0142, 0.0043), (-0.0100, 0.0040), (-0.0060, 0.0027), (-0.0042, 0.0)], raw, 0, -0.0062, 0, seg=12))
    g.put("mag", tube("foot", [(-0.1038, sec(-0.1038, 0.0296, 0.0530)), (-0.1100, sec(-0.110, 0.0300, 0.0545)), (-0.1150, sec(-0.115, 0.0290, 0.0530))], frame, ends=(0.0008, 0.0018), axis="y"))
    g.pivot("mag", 0, -0.1110, -0.0370)

    for n, p in dict(muzzle=(0, 0.022, 0.142), muzzle_mount=(0, 0.022, 0.140), optic_mount=(0, 0.036, 0.004), laser_mount=(0, -0.024, 0.090), grip_R=(0, -0.060, -0.040), grip_L=(0, -0.080, -0.030),
                     iron_front=(0, 0.036, 0.122), iron_rear=(0, 0.036, -0.045), eject=(0.016, 0.030, 0.026)).items():
        g.point(n, *p)
    return g


def m12():
    """Pump shotgun of an old maker: milled receiver, walnut, a ribbed fore-end, shells at hand on its side."""
    g = Gun("m12", SIZE, SAMPLES)
    mill = g.finish("mill", "#2b2d2f", 0.50, 0.88, paint=True, bare="#9ea2a5", edge=0.0021, wear=0.65, dirt=0.5, dust=0.08, grain=0.05, bump=0.2, marks=[
        mark("STROUD & VALE", 0.0300, -0.0130, 0.0058, "right", colour="#c2c4c4", engrave=0.0003, strength=0.7),
        mark("M-12   12 GAUGE", 0.0300, -0.0205, 0.0034, "right", colour="#b0b2b2", engrave=0.0002, strength=0.6, bold=False),
        mark("STROUD & VALE", -0.0920, 0.0110, 0.0040, colour="#c2c4c4", engrave=0.0002, strength=0.6),
        mark("SV 11 208", -0.0920, 0.0050, 0.0030, colour="#b0b2b2", engrave=0.0002, strength=0.6, bold=False),
    ])
    steel = g.finish("steel", "#1c1d1f", 0.34, 0.95, bare="#a5a8ab", wear=0.7, dirt=0.4, dust=0.05, grain=0.04, bump=0.12, along=(26, 1, 20))
    wood = g.finish("wood", "#5a3620", 0.44, 0.0, paint=True, bare=None, wear=0.45, dirt=0.65, dust=0.10, grain=0.05, bump=0.22, scratch=0.45, along=(26, 1, 20), figure=("#2c180e", (6, 1, 6), 22, 0.85),
                    stipple=(420, 0.0005, dict(check=True, box=((-0.05, 0.126, -0.062), (0.05, 0.182, -0.006)))))
    raw = g.finish("raw", "#8b8e91", 0.30, 1.0, wear=0.4, dirt=0.45, dust=0.0, grain=0.05, bump=0.1, scratch=0.7, fine=1.6)
    brass = g.finish("brass", "#a8792f", 0.32, 1.0, wear=0.3, dirt=0.45, dust=0.05, grain=0.05, bump=0.06, fine=1.6)
    hull = g.finish("hull", "#7a1b13", 0.50, 0.0, wear=0.25, dirt=0.5, dust=0.10, grain=0.05, bump=0.25, scratch=0.3, fine=1.6)
    rubber = g.finish("rubber", "#171514", 0.88, 0.0, wear=0.2, dirt=0.7, dust=0.22, grain=0.08, bump=0.4, scratch=0.05)
    poly = g.finish("poly", "#1d1e1f", 0.62, 0.0, wear=0.3, dirt=0.55, dust=0.14, grain=0.06, bump=0.3, scratch=0.3)
    bore, mags = 0.018, -0.0080  # height of the two axes

    # ---- receiver: rounded shoulders, a port on the right, the loading port below, flats milled into both sides
    sec = mirror([(0.0140, -0.0345, 0.003), (0.0186, -0.0295, 0.003), (0.0186, 0.0120, 0.009), (0.0122, 0.0282, 0.006), (0.0090, 0.0290, 0.001)], 3)
    nose = mirror([(0.0132, -0.0260, 0.003), (0.0172, -0.0210, 0.003), (0.0172, 0.0120, 0.009), (0.0112, 0.0274, 0.006), (0.0084, 0.0282, 0.001)], 3)
    rec = tube("receiver", [(-0.1180, sec), (-0.0600, sec), (0.0420, sec), (0.0620, nose), (0.0700, nose)], mill, ends=(0.0014, 0.0022))
    port = [(-0.0440, -0.0020, 0.003), (0.0290, -0.0020, 0.003), (0.0290, 0.0215, 0.004), (-0.0440, 0.0215, 0.004)]
    cuts = [slab("port", port, 0.022, at=0.0220, bevel=0, arc=2), slab("load", rrect(0.0860, 0.0250, 0.006, -0.0040, 0, 3), 0.0200, at=-0.0340, plane="top", bevel=0)]
    rec = carve(rec, cuts, [slab("flat", [(-0.1080, -0.0250, 0.003), (0.0440, -0.0250, 0.003), (0.0440, -0.0085, 0.003), (-0.1080, -0.0085, 0.003)], 0.0024, at=s * 0.0190, bevel=0, arc=2) for s in (1,)])
    g.put("body", chamfer(rec, 0.0005, 62), rail(-0.0400, 0.0660, 0.0380, mill, feet=0.0100))
    g.put("body", slab("hump", [(-0.1000, 0.0270, 0.001), (-0.0940, 0.0325, 0.002), (-0.0500, 0.0325, 0.002), (-0.0450, 0.0270, 0.001)], 0.0200, mill, bevel=0.0012))
    # bolt in the port, the last shell waiting under it
    g.put("body", tube("breech", [(-0.0700, rrect(0.0220, 0.0220, 0.007, 0.0020, 0.0110, 3)), (0.0300, rrect(0.0220, 0.0220, 0.007, 0.0020, 0.0110, 3))], raw, ends=(0.001, 0.001)))
    g.put("body", slab("claw", [(-0.0080, 0.0160, 0.001), (0.0270, 0.0160, 0.001), (0.0270, 0.0105, 0.001), (-0.0080, 0.0105, 0.001)], 0.0020, steel, at=0.0132, bevel=0.0006, seg=1))
    g.put("body", slab("floor", rrect(0.0900, 0.0280, 0.002, -0.0040, -0.0170), 0.0300, steel, bevel=0))
    # lifter: a spoon in the loading port
    g.put("mag", slab("lifter", [(-0.0420, -0.0100, 0.003), (0.0300, -0.0090, 0.004), (0.0360, 0.0, 0.004), (0.0300, 0.0090, 0.004), (-0.0420, 0.0100, 0.003)], 0.0022, raw, at=-0.0300, plane="top", bevel=0.0007))
    g.pivot("mag", 0, -0.0400, 0.0)

    # ---- barrel, magazine tube, what holds the two together
    g.barrel(0.4850, 0.5450, -0.0450, 0.1000, bore)
    g.put("barrel", turn("barrel", [(0.0600, 0.0156), (0.0790, 0.0156), (0.0806, 0.0146), (0.0820, 0.0132), (0.1700, 0.0118), (0.4850, 0.0114), (0.5450, 0.0113), (0.5980, 0.0113), (0.6000, 0.0104), (0.6000, 0.0094), (0.5990, 0.0092), (0.5500, 0.0092), (0.5500, 0.0)], steel, 0, bore, 0, seg=28))
    g.put("body", turn("tube", [(0.0600, 0.0128), (0.5000, 0.0128), (0.5005, 0.0142), (0.5020, 0.0150), (0.5230, 0.0150), (0.5250, 0.0142), (0.5262, 0.0120), (0.5350, 0.0112), (0.5400, 0.0080), (0.5400, 0.0)], steel, 0, mags, 0, seg=26,
                       shape=lambda a, t: 1 - (0.045 * (0.5 - 0.5 * math.cos(a * 13)) if 0.5030 < t < 0.5225 else 0)))
    ring = lambda y, r, n=20, a0=0: [(r * math.cos(a0 + 2 * math.pi * k / n), y + r * math.sin(a0 + 2 * math.pi * k / n)) for k in range(n)]  # noqa: E731
    g.put("body", slab("clamp", [(-0.0110, -0.0250, 0.006), (0.0110, -0.0250, 0.006), (0.0168, -0.0140, 0.008), (0.0168, 0.0240, 0.010), (0.0090, 0.0345, 0.006), (-0.0090, 0.0345, 0.006), (-0.0168, 0.0240, 0.010), (-0.0168, -0.0140, 0.008)], 0.0180, mill, at=0.4720, plane="front", bevel=0.0014, seg=2))
    g.put("body", side_rail(0.4400, 0.4810, 0.0250, 0.0050, mill), slab("arm", [(0.4420, 0.0000, 0.001), (0.4800, 0.0000, 0.001), (0.4800, 0.0100, 0.001), (0.4420, 0.0100, 0.001)], 0.0080, mill, at=0.0130, bevel=0.0008))
    g.put("body", screw(-0.0166, 0.0050, 0.4720, steel, way=-1, r=0.0036))
    g.put("barrel", slab("ramp", [(0.5480, 0.0270, 0), (0.6000, 0.0270, 0), (0.6000, 0.0352, 0.001), (0.5720, 0.0352, 0.003)], 0.0098, steel, bevel=0.0010))
    # sling loop
    g.put("body", wire("loop", [(0, -0.0170, 0.5300), (0.0115, -0.0190, 0.5300), (0.0140, -0.0330, 0.5300), (-0.0140, -0.0330, 0.5300), (-0.0115, -0.0190, 0.5300), (0, -0.0170, 0.5300)], 0.0014, steel, 8, 0.004))

    # ---- fore-end on its bars: ribs all round, a channel for the barrel
    prof = [(0.1420, 0.0190), (0.1432, 0.0222), (0.1500, 0.0232)]
    for i in range(13):
        z = 0.1530 + i * 0.0108
        prof += [(z, 0.0238), (z + 0.0014, 0.0214), (z + 0.0040, 0.0214), (z + 0.0054, 0.0238), (z + 0.0080, 0.0244)]
    prof += [(0.2950, 0.0236), (0.2985, 0.0218), (0.3000, 0.0190)]
    pump = turn("pump", prof, wood, 0, mags - 0.0012, 0, seg=30, shape=lambda a, t: 1 + 0.045 * abs(math.cos(a)) ** 3 - 0.03 * max(0.0, -math.sin(a)) ** 6)
    ch = slab("channel", [(-0.0140, 0.0050, 0.002), (0.0140, 0.0050, 0.002), (0.0160, 0.0400), (-0.0160, 0.0400)], 0.3, at=0.2200, plane="front", bevel=0)
    pump = chamfer(carve(pump, ch), 0.0006, 62)
    g.put("bolt", pump, [slab("bar", [(0.0300, mags - 0.0040, 0.001), (0.1500, mags - 0.0040, 0.001), (0.1500, mags + 0.0040, 0.001), (0.0300, mags + 0.0040, 0.001)], 0.0022, steel, at=s * 0.0146, bevel=0.0006, seg=1) for s in (1, -1)])
    g.put("bolt", turn("sleeve", [(0.1390, 0.0136), (0.1390, 0.0166), (0.1420, 0.0166), (0.1420, 0.0190)], steel, 0, mags, 0, seg=24))
    g.pivot("bolt", 0, -0.0120, 0.2200)

    # ---- trigger plate, guard, trigger, controls
    g.put("body", slab("plate", [(-0.1160, -0.0300, 0.001), (-0.0480, -0.0300, 0.001), (-0.0500, -0.0385, 0.003), (-0.1140, -0.0385, 0.003)], 0.0230, poly, bevel=0.0016))
    g.put("body", slab("guard", [(-0.0480, -0.0340, 0.002), (-0.0465, -0.0500, 0.008), (-0.0560, -0.0650, 0.010), (-0.0900, -0.0650, 0.012), (-0.1080, -0.0500, 0.008), (-0.1120, -0.0340, 0.002)], 0.0120, poly,
                       holes=[[(-0.0520, -0.0375, 0.003), (-0.0508, -0.0490, 0.007), (-0.0585, -0.0612, 0.008), (-0.0890, -0.0612, 0.010), (-0.1035, -0.0480, 0.006), (-0.1065, -0.0375, 0.003)]], bevel=0.0018, seg=2))
    trigger(g, -0.0720, -0.0385, steel, 0.0200, 0.0072, 0.0045)
    g.put("body", turn("safety", [(-0.0134, 0.0), (-0.0134, 0.0036), (-0.0124, 0.0042), (0.0124, 0.0042), (0.0134, 0.0036), (0.0134, 0.0)], steel, 0, -0.0425, -0.1040, "x", 16))
    g.put("body", slab("release", [(-0.0440, -0.0300, 0.002), (-0.0400, -0.0300, 0.002), (-0.0400, -0.0400, 0.002), (-0.0440, -0.0420, 0.002)], 0.0060, steel, at=0.0080, bevel=0.0010))
    for z, y in ((-0.0560, -0.0265), (-0.1030, -0.0265)):
        g.put("body", pin(y, z, steel, 0.0384, 0.0030))

    # ---- shells on the left of the receiver
    x = -0.0310
    g.put("body", slab("carrier", [(-0.0830, -0.0160, 0.002), (0.0170, -0.0160, 0.002), (0.0170, 0.0060, 0.002), (-0.0830, 0.0060, 0.002)], 0.0034, poly, at=-0.0202, bevel=0.0010))
    for i in range(4):
        z = -0.0705 + i * 0.0250
        g.put("body", turn("holder", [(-0.0145, 0.0112), (-0.0145, 0.0128), (-0.0135, 0.0132), (0.0035, 0.0132), (0.0045, 0.0128), (0.0045, 0.0112)], poly, x, 0, z, "y", 18))
        # brass down, the folded ends below the line of sight: nothing shines into the eye that aims
        g.put("body", turn("head", [(-0.0432, 0.0), (-0.0432, 0.0030), (-0.0440, 0.0034), (-0.0440, 0.0112), (-0.0434, 0.0118), (-0.0418, 0.0118), (-0.0414, 0.0106), (-0.0284, 0.0104)], brass, x, 0, z, "y", 18))
        g.put("body", turn("hull", [(-0.0294, 0.0103), (0.0040, 0.0103), (0.0060, 0.0096), (0.0066, 0.0080), (0.0060, 0.0058), (0.0040, 0.0036), (0.0034, 0.0)], hull, x, 0, z, "y", 18, lambda a, t: 1 - 0.10 * (0.5 - 0.5 * math.cos(a * 6)) * max(0.0, min(1.0, (t - 0.72) / 0.12))))
    for z in (-0.0790, 0.0130):
        g.put("body", screw(-0.0216, 0.0025 if z < 0 else 0.0025, z, steel, way=-1, r=0.0028))

    # ---- stock: one piece of walnut, its grip under the wrist, a pad behind
    def ring_(yl, yh, w, n=26, sq=2.5):
        k, out = 2 / sq, []
        for i in range(n):
            a = 2 * math.pi * i / n
            c, s = math.cos(a), math.sin(a)
            out.append((math.copysign(abs(c) ** k, c) * w / 2, (yl + yh) / 2 + math.copysign(abs(s) ** k, s) * (yh - yl) / 2))
        return out
    st = [(-0.3960, -0.1360, -0.0180, 0.0420), (-0.3500, -0.1170, -0.0120, 0.0425), (-0.3000, -0.0980, -0.0070, 0.0420), (-0.2550, -0.0800, -0.0040, 0.0405), (-0.2250, -0.0690, -0.0040, 0.0385), (-0.2050, -0.0650, -0.0060, 0.0365),
          (-0.1930, -0.0680, -0.0080, 0.0350), (-0.1840, -0.0760, -0.0090, 0.0340), (-0.1760, -0.0820, -0.0090, 0.0335), (-0.1660, -0.0830, -0.0080, 0.0334), (-0.1550, -0.0770, -0.0050, 0.0336), (-0.1440, -0.0650, 0.0000, 0.0342),
          (-0.1340, -0.0520, 0.0070, 0.0350), (-0.1250, -0.0420, 0.0150, 0.0358), (-0.1170, -0.0350, 0.0230, 0.0364)]
    g.put("body", tube("stock", [(z, ring_(a, b, w, sq=2.3 + 0.9 * max(0.0, min(1.0, (z + 0.160) / 0.04)))) for z, a, b, w in st], wood, ends=(0.0010, 0.0006)))
    pad = ring_(-0.1385, -0.0170, 0.0425, sq=2.6)
    g.put("body", tube("spacer", [(-0.3990, inset_all(pad, 0.0006)), (-0.3955, inset_all(pad, 0.0006))], poly, ends=(0.0003, 0.0003)))
    pd = tube("pad", [(-0.4200, inset_all(pad, 0.0020)), (-0.4170, pad), (-0.3990, pad)], rubber, ends=(0.0026, 0.0006))
    pd = carve(pd, [slab("vent", rounded([(-0.4110, y, 0.0022), (-0.4040, y, 0.0022), (-0.4040, y + 0.0095, 0.0022), (-0.4110, y + 0.0095, 0.0022)], 2), 0.06, bevel=0) for y in [-0.1240 + i * 0.0136 for i in range(7)]])
    g.put("body", pd)
    g.put("body", wire("swivel", [(0, -0.1090, -0.3450), (0.0105, -0.1240, -0.3480), (0.0105, -0.1370, -0.3520), (-0.0105, -0.1370, -0.3520), (-0.0105, -0.1240, -0.3480), (0, -0.1090, -0.3450)], 0.0013, steel, 8, 0.004))

    for n, p in dict(muzzle=(0, 0.018, 0.600), muzzle_mount=(0, 0.018, 0.595), optic_mount=(0, 0.038, 0.022), laser_mount=(0.025, 0.005, 0.460), grip_R=(0, -0.045, -0.140), grip_L=(0, -0.020, 0.220),
                     iron_front=(0, 0.036, 0.578), iron_rear=(0, 0.0325, -0.070), eject=(0.025, 0.010, 0.0)).items():
        g.point(n, *p)
    return g


def kv7():
    """The carbine half the coast carries, the SR-3's little sister: graphite metal, earth-brown furniture, a raked handguard with wide windows."""
    from mathutils import Matrix
    g = Gun("kv7", SIZE, SAMPLES)
    coat = g.finish("coat", "#3c4043", 0.52, 0.35, paint=True, bare="#9a9ea2", edge=0.0020, wear=0.65, dirt=0.5, dust=0.10, grain=0.05, bump=0.22, marks=[
        mark("HALDEN ARMS", 0.0000, -0.0232, 0.0046, colour="#c6c8c6", engrave=0.0003, strength=0.75),
        mark("KV-7   5.56   AUTO", 0.0000, -0.0298, 0.0031, colour="#b4b7b5", engrave=0.0002, strength=0.65, bold=False),
        mark("KV-7", 0.0000, -0.0266, 0.0080, "right", colour="#c6c8c6", engrave=0.0003, strength=0.75),
        mark("HA 24 07731", -0.1330, -0.0180, 0.0028, "right", colour="#b4b7b5", engrave=0.0002, strength=0.6, bold=False),
    ])
    poly = g.finish("poly", "#665a48", 0.64, 0.0, paint=True, wear=0.3, dirt=0.6, dust=0.12, grain=0.07, bump=0.32, scratch=0.3)
    dark = g.finish("dark", "#26282a", 0.62, 0.0, paint=True, wear=0.3, dirt=0.55, dust=0.14, grain=0.07, bump=0.32, scratch=0.3, marks=[mark("30", 0.0110, -0.1660, 0.0062, colour="#b9bbba", strength=0.6)])
    hold = g.finish("hold", "#574c3c", 0.76, 0.0, wear=0.25, dirt=0.65, dust=0.1, grain=0.05, bump=0.2, scratch=0.1, stipple=(640, 0.0006))
    steel = g.finish("steel", "#1b1c1e", 0.36, 0.95, bare="#a5a8ab", wear=0.7, dirt=0.4, dust=0.05, grain=0.04, bump=0.12, along=(26, 1, 20), fine=1.4)
    raw = g.finish("raw", "#7d8184", 0.32, 1.0, wear=0.4, dirt=0.45, dust=0.0, grain=0.05, bump=0.1, scratch=0.7, fine=1.6)
    brass = g.finish("brass", "#a5762f", 0.30, 1.0, wear=0.3, dirt=0.4, dust=0.0, grain=0.05, bump=0.05, fine=2)
    rubber = g.finish("rubber", "#171717", 0.86, 0.0, wear=0.2, dirt=0.7, dust=0.22, grain=0.08, bump=0.4, scratch=0.05)
    red = g.finish("red", "#b3261c", 0.5, 0.0, wear=0.3, dirt=0.3)
    axis = 0.012

    # ---- upper receiver: flats and shoulders like its sister's, a port with its cover hanging open
    up = mirror([(0.0096, -0.0105, 0.003), (0.0158, -0.0050, 0.005), (0.0168, 0.0105, 0.006), (0.0158, 0.0240, 0.006), (0.0108, 0.0325, 0.003), (0.0104, 0.0410, 0.0008)])
    port = [(-0.0560, 0.0012, 0.003), (0.0100, 0.0012, 0.003), (0.0100, 0.0205, 0.003), (-0.0560, 0.0205, 0.005)]
    upper = tube("upper", [(-0.1650, up), (0.0260, up)], coat, ends=(0.0012, 0.0012))
    upper = carve(upper, slab("port", port, 0.022, at=0.0202, bevel=0, arc=2),
                  slab("mill", [(-0.1500, 0.0215, 0.003), (-0.0980, 0.0215, 0.003), (-0.1040, 0.0010, 0.003), (-0.1500, 0.0010, 0.003)], 0.0040, at=-0.0176, bevel=0, arc=2),
                  slab("mill", [(-0.0890, 0.0215, 0.003), (0.0150, 0.0215, 0.003), (0.0150, 0.0010, 0.003), (-0.0950, 0.0010, 0.003)], 0.0040, at=-0.0176, bevel=0, arc=2),
                  slab("mill", [(-0.1500, 0.0215, 0.003), (-0.0940, 0.0215, 0.003), (-0.0940, 0.0010, 0.003), (-0.1500, 0.0010, 0.003)], 0.0040, at=0.0176, bevel=0, arc=2))
    g.put("body", chamfer(upper, 0.0004, 62), rail(-0.1610, 0.0260, 0.0500, coat))
    g.put("body", slab("cover", [(-0.0540, -0.0132, 0.002), (0.0080, -0.0132, 0.002), (0.0080, -0.0006, 0.002), (-0.0540, -0.0006, 0.002)], 0.0016, steel, at=0.0190, bevel=0.0005, seg=1))
    g.put("body", turn("hinge", [(-0.0560, 0.0), (-0.0560, 0.0014), (0.0100, 0.0014), (0.0100, 0.0)], steel, 0.0180, 0.0004, 0, "z", 10))
    g.put("body", slab("bump", [(-0.0790, 0.0045, 0.002), (-0.0590, 0.0062, 0.002), (-0.0590, 0.0215, 0.003), (-0.0680, 0.0225, 0.003)], 0.0104, coat, at=0.0172, bevel=0.0022, seg=2,
                       shape=lambda z, y, x: (z, y, x - 0.0058 * max(0.0, min(1.0, (-0.0590 - z) / 0.02)))))
    # bolt carrier in the port, charging handle over the stock
    car = turn("carrier", [(-0.1600, 0.0), (-0.1600, 0.0104), (-0.1590, 0.0112), (-0.0070, 0.0112), (-0.0060, 0.0104), (-0.0058, 0.0083), (0.0072, 0.0083), (0.0078, 0.0077), (0.0078, 0.0)], raw, 0, axis - 0.0012, 0, seg=24)
    car = carve(car, slab("cam", [(-0.0420, 0.0112, 0.002), (-0.0190, 0.0112, 0.002), (-0.0190, 0.0158, 0.002), (-0.0420, 0.0158, 0.002)], 0.0060, at=0.0108, bevel=0))
    g.put("bolt", car, slab("claw", [(-0.0040, 0.0140, 0.0008), (0.0074, 0.0140, 0.0008), (0.0074, 0.0094, 0.0008), (-0.0040, 0.0094, 0.0008)], 0.0018, steel, at=0.0078, bevel=0.0005, seg=1))
    g.pivot("bolt", 0, axis, -0.0230)
    tee = [(-0.0165, -0.1920, 0.002), (-0.0165, -0.1800, 0.003), (-0.0070, -0.1740, 0.003), (-0.0060, -0.1630, 0), (0.0060, -0.1630, 0), (0.0070, -0.1740, 0.003), (0.0165, -0.1800, 0.003), (0.0165, -0.1920, 0.002), (0.0080, -0.1890, 0.002), (-0.0080, -0.1890, 0.002)]
    g.put("charge", slab("handle", [(z, x, r) for x, z, r in tee], 0.0060, steel, at=0.0352, plane="top", bevel=0.0012))
    g.put("charge", slab("latch", [(-0.1815, -0.0172, 0.001), (-0.1915, -0.0172, 0.001), (-0.1915, -0.0100, 0.001), (-0.1815, -0.0100, 0.001)], 0.0028, raw, at=0.0384, plane="top", bevel=0.0006, seg=1))
    g.pivot("charge", 0, 0.0352, -0.1840)

    # ---- handguard: hollow, eight-sided, its front leaning back; windows with pointed ends on the sides
    fore = mirror([(0.0086, -0.0090, 0.003), (0.0172, -0.0012, 0.004), (0.0192, 0.0120, 0.005), (0.0174, 0.0262, 0.004), (0.0112, 0.0345, 0.002), (0.0104, 0.0410, 0.0008)])
    hollow = mirror([(0.0074, -0.0062, 0.003), (0.0146, 0.0004, 0.004), (0.0165, 0.0120, 0.005), (0.0149, 0.0249, 0.004), (0.0092, 0.0323, 0.002), (0.0080, 0.0380, 0.0008)])
    rake = lambda x, y, z: (x, y, z + (y - 0.0410) * 0.42 * max(0.0, min(1.0, (z - 0.2620) / 0.026)))  # noqa: E731
    hand = tube("hand", [(0.0280, fore), (0.2620, fore), (0.2880, fore)], coat, ends=(0.0012, 0.0014), shape=rake)

    def window(z, long, h=0.0112, y=axis):
        a, b, q = z, z + long, h / 2
        return [(a, y, 0.0012), (a + q, y + q, 0.0014), (b - q, y + q, 0.0014), (b, y, 0.0012), (b - q, y - q, 0.0014), (a + q, y - q, 0.0014)]
    side = [slab("window", window(0.0590 + i * 0.0420, 0.0340), 0.03, at=s * 0.0200, bevel=0, arc=2) for i in range(5) for s in (1, -1) if s < 0 or i < 4]
    high = []
    for i in range(5):  # slanted holes under the rail, through both shoulders
        for s in (1, -1):
            c = slab("hole", rrect(0.0220, 0.0054, 0.0026, 0, 0, 3), 0.018, bevel=0)
            c.data.transform(Matrix.Translation(gun.B(s * 0.0147, 0.0306, 0.0760 + i * 0.0420)) @ Matrix.Rotation(math.radians(-46 * s), 4, "Y"))
            high.append(c)
    low = []
    for i in range(3):  # and through the lower slopes in front, where a hand does not reach
        for s in (1, -1):
            c = slab("slot", rrect(0.0270, 0.0062, 0.0030, 0, 0, 3), 0.018, bevel=0)
            c.data.transform(Matrix.Translation(gun.B(s * 0.0131, -0.0052, 0.1680 + i * 0.0360)) @ Matrix.Rotation(math.radians(48 * s), 4, "Y"))
            low.append(c)
    hand = carve(hand, tube("bore", [(0.0340, hollow), (0.3200, hollow)], ends=(0, 0)), side, high, low)
    g.put("body", chamfer(hand, 0.0004, 62), rail(0.0300, 0.2860, 0.0500, coat), under_rail(0.1480, 0.2260, -0.0170, coat), side_rail(0.2080, 0.2660, 0.0272, axis, coat))
    for s in (1, -1):
        for z in (0.0385, 0.0490):
            g.put("body", screw(s * 0.0188, axis, z, steel, way=s, r=0.0028))
    # a polymer shell around its lower half, with grooves for the fingers
    out = mirror([(0.0096, -0.0117, 0.003), (0.0191, -0.0030, 0.004), (0.0204, 0.0046, 0.0012)])
    shell = tube("shell", [(0.0420, out), (0.1410, out)], poly, ends=(0.0020, 0.0020), seg=2)
    grooves = [slab("groove", [(-0.03, -0.03), (0.03, -0.03), (0.03, 0.02), (-0.03, 0.02)], 0.0040, at=0.0560 + i * 0.0118, plane="front", holes=[[(x, y) for x, y in inset_all(out, 0.0012)]], bevel=0) for i in range(7)]
    core = inset_all(fore, 0.0008)
    g.put("body", chamfer(carve(shell, tube("core", [(0.0300, core), (0.1600, core)], ends=(0, 0)), grooves), 0.0004, 60))

    # ---- barrel, gas block and its tube behind the windows, a flash hider with five slots
    g.barrel(0.3050, 0.3600, -0.0380, 0.0900, axis)
    g.put("barrel", turn("barrel", [(0.0260, 0.0130), (0.0540, 0.0130), (0.0560, 0.0106), (0.1900, 0.0098), (0.2950, 0.0093), (0.2980, 0.0089), (0.3050, 0.0089), (0.3600, 0.0089), (0.3640, 0.0088), (0.3672, 0.0080), (0.3720, 0.0078)], steel, 0, axis, 0, seg=32))
    g.put("body", slab("gas", [(0.2190, 0.0080, 0.002), (0.2460, 0.0080, 0.002), (0.2460, 0.0280, 0.002), (0.2190, 0.0280, 0.002)], 0.0186, steel, bevel=0.0018), turn("line", [(0.0280, 0.0023), (0.2210, 0.0023)], raw, 0, 0.0250, 0, seg=8))
    cage = turn("cage", [(0.3640, 0.0088), (0.3650, 0.0104), (0.3722, 0.0110), (0.3738, 0.0098), (0.3790, 0.0098), (0.3806, 0.0110), (0.4356, 0.0110), (0.4370, 0.0101), (0.4370, 0.0074), (0.3860, 0.0066), (0.3860, 0.0)], steel, 0, axis, 0, seg=36)
    cuts = []
    for i in range(5):
        c = slab("slot", [(0.3885, axis - 0.0021, 0.002), (0.4275, axis - 0.0021, 0.002), (0.4275, axis + 0.0021, 0.002), (0.3885, axis + 0.0021, 0.002)], 0.0120, at=0.0110, bevel=0, arc=3)
        mid = gun.B(0, axis, 0)
        c.data.transform(Matrix.Translation(mid) @ Matrix.Rotation(math.radians(-60 * i + 30), 4, "Y") @ Matrix.Translation(-mid))
        cuts.append(c)
    g.put("tip", chamfer(carve(cage, cuts), 0.0004, 60))
    g.pivot("tip", 0, axis, 0.4000)

    # ---- lower receiver, magazine well, guard, grip
    lower = slab("lower", [(-0.1680, -0.0070, 0.002), (0.0320, -0.0070, 0.001), (0.0350, -0.0160, 0.003), (0.0330, -0.0370, 0.003), (-0.0380, -0.0370, 0.004), (-0.0450, -0.0330, 0.004), (-0.1080, -0.0330, 0.004), (-0.1460, -0.0285, 0.010), (-0.1680, -0.0200, 0.004)],
                 0.0330, coat, bevel=0.0026, seg=3, shape=lambda z, y, x: (z, y, x * (1 - 0.12 * max(0.0, min(1.0, (-0.0100 - y) / 0.03)) * (1 if z < -0.0400 else 0))))
    well = tube("well", [(-0.0690, rrect(0.0374, 0.0836, 0.006, 0, 0.0012)), (-0.0600, rrect(0.0350, 0.0790, 0.005, 0, 0.0006)), (-0.0250, rrect(0.0340, 0.0762, 0.005, 0, 0.0)), (-0.0190, rrect(0.0310, 0.0732, 0.005, 0, 0.0))], coat, ends=(0.0014, 0.001), axis="y")
    well = carve(well, tube("mouth", [(-0.0750, rrect(0.0302, 0.0716, 0.004, 0, 0.0008)), (-0.0640, rrect(0.0262, 0.0664, 0.003, 0, 0.0003)), (-0.0280, rrect(0.0258, 0.0658, 0.003, 0, 0.0002))], ends=(0, 0), axis="y"),
                 [slab("relief", [(-0.0290, -0.0560, 0.003), (0.0290, -0.0560, 0.003), (0.0290, -0.0385, 0.003), (-0.0290, -0.0385, 0.003)], 0.0022, at=s * 0.0180, bevel=0, arc=2) for s in (1, -1)],
                 [slab("notch", [(-0.0130, y - 0.0011), (0.0130, y - 0.0011), (0.0130, y + 0.0011), (-0.0130, y + 0.0011)], 0.0034, at=0.0396, bevel=0, plane="front") for y in [-0.0300 - i * 0.0062 for i in range(5)]])
    g.put("body", lower, chamfer(well, 0.0004, 65))
    g.put("body", slab("guard", [(-0.0360, -0.0315, 0.002), (-0.0360, -0.0545, 0.008), (-0.0480, -0.0622, 0.008), (-0.0960, -0.0622, 0.012), (-0.1160, -0.0480, 0.006), (-0.1180, -0.0315, 0.002)], 0.0136, coat,
                       holes=[[(-0.0412, -0.0345, 0.003), (-0.0412, -0.0525, 0.007), (-0.0500, -0.0585, 0.006), (-0.0950, -0.0585, 0.010), (-0.1080, -0.0462, 0.006), (-0.1090, -0.0345, 0.003)]], bevel=0.0018, seg=2))
    trigger(g, -0.0750, -0.0345, steel, 0.0190, 0.0066, 0.0045)
    g.put("body", grip("grip", (-0.1250, -0.0245), (-0.1630, -0.1290), [
        (0.00, 0.0288, 0.0205, 0.0350), (0.05, 0.0294, 0.0205, 0.0350), (0.11, 0.0296, 0.0195, 0.0312), (0.18, 0.0292, 0.0182, 0.0264), (0.26, 0.0290, 0.0184, 0.0242), (0.38, 0.0300, 0.0204, 0.0242), (0.50, 0.0308, 0.0216, 0.0256),
        (0.62, 0.0308, 0.0208, 0.0264), (0.76, 0.0302, 0.0194, 0.0260), (0.88, 0.0300, 0.0202, 0.0252), (0.95, 0.0304, 0.0220, 0.0252)], hold, seg=26, square=2.6))
    g.put("body", grip("cap", (-0.1607, -0.1227), (-0.1638, -0.1314), [(0.0, 0.0318, 0.0230, 0.0264), (1.0, 0.0318, 0.0234, 0.0264)], dark, seg=26, ends=(0.0008, 0.0014), square=2.8))
    # ---- controls: selector on both sides with its two marks, a broad paddle for the bolt, the magazine's button behind a fence
    for s in (1, -1):
        g.put("body", knob(-0.0985, -0.0185, 0.0056, 0.0034, steel, s, s * 0.0160))
        g.put("body", slab("select", [(-0.0985, -0.0162, 0.002), (-0.0985, -0.0208, 0.002), (-0.0760, -0.0202, 0.0016), (-0.0760, -0.0168, 0.0016)], 0.0030, steel, at=s * 0.0190, bevel=0.0008))
        for a, m in ((0, raw), (38, red)):
            g.put("body", turn("dot", [(s * 0.0158, 0.0011), (s * 0.01700, 0.0011)], m, 0, -0.0185 + 0.0268 * math.sin(math.radians(a)) * 0.5, -0.0985 + 0.0268 * math.cos(math.radians(a)), "x", 10))
    g.put("body", slab("catch", [(-0.0500, -0.0095, 0.002), (-0.0355, -0.0095, 0.002), (-0.0355, -0.0170, 0.002), (-0.0392, -0.0200, 0.001), (-0.0392, -0.0275, 0.002), (-0.0492, -0.0275, 0.002), (-0.0492, -0.0200, 0.001)], 0.0032, steel, at=-0.0178, bevel=0.0009))
    for i in range(3):
        g.put("body", slab("rib", rrect(0.0110, 0.0010, 0.0004, -0.0428, -0.0112 - i * 0.0022, 1), 0.0010, steel, at=-0.0196, bevel=0.0002, seg=1))
    g.put("body", knob(-0.0465, -0.0265, 0.0047, 0.0036, steel, 1, 0.0158, 10))
    g.put("body", slab("fence", [(-0.0540, -0.0205, 0.003), (-0.0390, -0.0205, 0.003), (-0.0390, -0.0325, 0.003), (-0.0540, -0.0325, 0.003)], 0.0026, coat, at=0.0164, holes=[[(-0.0520, -0.0213, 0.004), (-0.0406, -0.0213, 0.004), (-0.0406, -0.0317, 0.004), (-0.0520, -0.0317, 0.004)]], bevel=0.0008, seg=1))
    for z, y, w, r in ((0.0245, -0.0135, 0.0352, 0.0033), (-0.1520, -0.0130, 0.0342, 0.0033), (-0.0750, -0.0240, 0.0322, 0.0019), (-0.0860, -0.0120, 0.0336, 0.0019)):
        g.put("body", pin(y, z, steel, w, r))

    # ---- magazine: polymer, bent, ribs above and bars below, a round on top
    R, y0 = 0.38, -0.0600

    def bend(x, y, z):
        th = max(0.0, y0 - y) / R
        return (x, y, z) if th <= 0 else (x, y0 - R * math.sin(th) + z * math.sin(th), R * (1 - math.cos(th)) + z * math.cos(th))

    def bent(u, v, n):
        x, y, z = bend(n, v, u)
        return z, y, x

    def band(z0_, z1_, a, b, n=7):
        """An upright strip from height a down to b, with points enough to be bent."""
        t = [a + (b - a) * k / n for k in range(n + 1)]
        return [(z0_, y) for y in t] + [(z1_, y) for y in reversed(t)]
    sec = lambda k=0.0: rrect(0.0232 - k, 0.0624 - k, 0.004, 0, 0, 3)  # noqa: E731
    m = tube("mag", [(-0.0220, sec(0.003)), (-0.0280, sec()), *[(-0.0600 - i * 0.0120, sec()) for i in range(12)]], dark, ends=(0.001, 0.0006), axis="y", shape=bend)
    m = carve(m, [slab("rib", band(-0.0180 + i * 0.0150, -0.0120 + i * 0.0150, -0.0820, -0.1330), 0.0024, at=s * 0.0122, bevel=0, shape=bent) for i in range(3) for s in (1, -1)],
              [slab("bar", rrect(0.0500, 0.0024, 0.0010, 0.0, -0.1450 - i * 0.0068, 1), 0.0022, at=s * 0.0122, bevel=0, shape=bent) for i in (0, 1, 5, 6) for s in (1, -1)])
    g.put("mag", chamfer(m, 0.0004, 62), tube("foot", [(-0.1900, sec(-0.004)), (-0.1970, sec(-0.0056)), (-0.2030, sec(-0.004))], dark, ends=(0.001, 0.0020), axis="y", shape=bend))
    g.put("mag", turn("round", [(-0.0290, 0.0), (-0.0290, 0.0047), (-0.0276, 0.0047), (-0.0272, 0.0040), (-0.0262, 0.0040), (-0.0254, 0.0047), (0.0060, 0.0045), (0.0094, 0.0032), (0.0150, 0.0032)], brass, 0.0020, -0.0196, 0, seg=14),
          turn("bullet", [(0.0146, 0.0029), (0.0200, 0.0027), (0.0252, 0.0017), (0.0290, 0.0004), (0.0290, 0.0)], raw, 0.0020, -0.0196, 0, seg=12))
    g.pivot("mag", 0, -0.0645, 0.0)

    # ---- stock: tube with its nut, a body that slides on it, two round bays for the cheek, a rubber pad
    g.put("body", turn("tube", [(-0.3500, 0.0), (-0.3500, 0.0146), (-0.1880, 0.0146), (-0.1868, 0.0160), (-0.1860, 0.0172), (-0.1765, 0.0172), (-0.1750, 0.0160), (-0.1640, 0.0146)], coat, 0, 0.0095, 0, seg=28,
                       shape=lambda a, t: 1 - (0.07 if -0.1865 < t < -0.1760 and math.cos(a * 8) > 0.55 else 0)))
    g.put("body", slab("plate", [(-0.1755, 0.0285, 0.003), (-0.1650, 0.0285, 0.001), (-0.1650, -0.0150, 0.001), (-0.1755, -0.0150, 0.003)], 0.0326, steel, bevel=0.0012))
    g.put("body", wire("loop", [(-0.0150, 0.0040, -0.1700), (-0.0235, 0.0040, -0.1700), (-0.0235, -0.0120, -0.1700), (-0.0150, -0.0120, -0.1700)], 0.0017, steel, 8, 0.004))
    st = slab("stock", [(-0.2300, 0.0262, 0.006), (-0.3880, 0.0262, 0.004), (-0.3880, -0.0930, 0.004), (-0.3640, -0.0930, 0.007), (-0.3080, -0.0310, 0.018), (-0.2480, -0.0235, 0.010), (-0.2300, -0.0150, 0.006)], 0.0330, poly,
              holes=[[(-0.3180, -0.0140, 0.005), (-0.3730, -0.0140, 0.004), (-0.3730, -0.0700, 0.005), (-0.3260, -0.0190, 0.006)]], bevel=0.0055, seg=3)
    g.put("body", chamfer(st, 0.0005, 62))
    for s in (1, -1):
        g.put("body", turn("bay", [(-0.3800, 0.0), (-0.3800, 0.0066), (-0.3778, 0.0090), (-0.2430, 0.0090), (-0.2408, 0.0066), (-0.2408, 0.0)], poly, s * 0.0148, 0.0102, 0, "z", 24))
        g.put("body", turn("socket", [(s * 0.0160, 0.0062), (s * 0.0176, 0.0062), (s * 0.0180, 0.0056), (s * 0.0180, 0.0042), (s * 0.0154, 0.0042), (s * 0.0154, 0.0)], steel, 0, -0.0820, -0.3770, "x", 18))
    g.put("body", slab("lever", [(-0.2340, -0.0170, 0.002), (-0.2340, -0.0290, 0.003), (-0.2820, -0.0390, 0.003), (-0.2870, -0.0345, 0.002), (-0.2540, -0.0200, 0.003)], 0.0140, dark, bevel=0.0016))
    pad = rounded([(-0.0162, -0.0960, 0.011), (0.0162, -0.0960, 0.011), (0.0162, 0.0300, 0.011), (-0.0162, 0.0300, 0.011)], 4)
    pd = tube("pad", [(-0.4040, inset_all(pad, 0.0024)), (-0.4000, pad), (-0.3870, pad)], rubber, ends=(0.0024, 0.0008), seg=3)
    g.put("body", carve(pd, [slab("cut", [(-0.0180, y - 0.0016), (0.0180, y + 0.0016), (0.0180, y + 0.0040), (-0.0180, y + 0.0008)], 0.0046, at=-0.4040, bevel=0, plane="front") for y in [-0.0850 + i * 0.0090 for i in range(12)]]))

    for n, p in dict(muzzle=(0, 0.012, 0.437), muzzle_mount=(0, 0.012, 0.3672), optic_mount=(0, 0.050, 0.0), under_mount=(0, -0.017, 0.187), laser_mount=(0.0272, 0.012, 0.237), grip_R=(0, -0.078, -0.1440), grip_L=(0, -0.0120, 0.1300),
                     iron_front=(0, 0.050, 0.2720), iron_rear=(0, 0.050, -0.1380), eject=(0.025, 0.011, -0.023)).items():
        g.point(n, *p)
    return g


def sr3():
    """Marksman's rifle, the large sister of the KV-7: coated in earth brown, a long slotted handguard, a stock with wheels to set it."""
    g = Gun("sr3", SIZE, SAMPLES)
    coat = g.finish("coat", "#665a48", 0.56, 0.25, paint=True, bare="#8d9093", edge=0.0018, wear=0.6, dirt=0.55, dust=0.12, grain=0.06, bump=0.24, marks=[
        mark("HALDEN ARMS", 0.0500, -0.0240, 0.0052, colour="#2a2622", engrave=0.0003, strength=0.85),
        mark("SR-3   7.62   SEMI", 0.0500, -0.0315, 0.0034, colour="#2a2622", engrave=0.0002, strength=0.8, bold=False),
        mark("SR-3", 0.0500, -0.0280, 0.0090, "right", colour="#2a2622", engrave=0.0003, strength=0.85),
        mark("HA 30 1177", -0.0900, -0.0200, 0.0030, "right", colour="#2a2622", engrave=0.0002, strength=0.8, bold=False),
    ])
    poly = g.finish("poly", "#6f624e", 0.64, 0.0, paint=True, wear=0.3, dirt=0.6, dust=0.12, grain=0.07, bump=0.32, scratch=0.3)
    dark = g.finish("dark", "#26282a", 0.62, 0.0, paint=True, wear=0.3, dirt=0.55, dust=0.14, grain=0.07, bump=0.32, scratch=0.3, marks=[mark("15", 0.0600, -0.1560, 0.0070, colour="#b9bbba", strength=0.6)])
    hold = g.finish("hold", "#5f5443", 0.76, 0.0, wear=0.25, dirt=0.65, dust=0.1, grain=0.05, bump=0.2, scratch=0.1, stipple=(620, 0.0006))
    steel = g.finish("steel", "#1b1c1e", 0.36, 0.95, bare="#a5a8ab", wear=0.7, dirt=0.4, dust=0.05, grain=0.04, bump=0.12, along=(26, 1, 20), fine=1.4)
    raw = g.finish("raw", "#7d8184", 0.32, 1.0, wear=0.4, dirt=0.45, dust=0.0, grain=0.05, bump=0.1, scratch=0.7, fine=1.6)
    brass = g.finish("brass", "#a5762f", 0.30, 1.0, wear=0.3, dirt=0.4, dust=0.0, grain=0.05, bump=0.05, fine=2)
    rubber = g.finish("rubber", "#171717", 0.86, 0.0, wear=0.2, dirt=0.7, dust=0.22, grain=0.08, bump=0.4, scratch=0.05)
    axis = 0.015

    # ---- upper receiver
    up = mirror([(0.0100, -0.0120, 0.003), (0.0172, -0.0060, 0.005), (0.0182, 0.0130, 0.006), (0.0172, 0.0270, 0.006), (0.0112, 0.0345, 0.003), (0.0104, 0.0430, 0.0008)])
    port = [(-0.0480, 0.0020, 0.003), (0.0380, 0.0020, 0.003), (0.0380, 0.0235, 0.003), (-0.0480, 0.0235, 0.005)]
    upper = tube("upper", [(-0.1220, up), (0.0880, up)], coat, ends=(0.0012, 0.0012))
    upper = carve(upper, slab("port", port, 0.022, at=0.0215, bevel=0, arc=2), [slab("mill", [(-0.1050, 0.0245, 0.003), (-0.0620, 0.0245, 0.003), (-0.0620, 0.0010, 0.003), (-0.1050, 0.0010, 0.003)], 0.0044, at=-0.0190, bevel=0, arc=2),
                                                                                 slab("mill", [(-0.0520, 0.0245, 0.003), (0.0740, 0.0245, 0.003), (0.0740, 0.0010, 0.003), (-0.0520, 0.0010, 0.003)], 0.0044, at=-0.0190, bevel=0, arc=2)])
    g.put("body", chamfer(upper, 0.0004, 62), rail(-0.1180, 0.0880, 0.0520, coat))
    g.put("body", slab("inside", rrect(0.1100, 0.0320, 0.002, -0.0050, 0.0110), 0.0060, steel, at=0.0020, bevel=0))
    # cover hanging open below the port, the bump behind it, a plunger to help the bolt home
    g.put("body", slab("cover", [(-0.0460, -0.0150, 0.002), (0.0360, -0.0150, 0.002), (0.0360, -0.0005, 0.002), (-0.0460, -0.0005, 0.002)], 0.0016, steel, at=0.0206, bevel=0.0005, seg=1))
    g.put("body", turn("hinge", [(-0.0480, 0.0), (-0.0480, 0.0015), (0.0380, 0.0015), (0.0380, 0.0)], steel, 0.0196, 0.0006, 0, "z", 10))
    g.put("body", slab("bump", [(-0.0720, 0.0060, 0.002), (-0.0510, 0.0080, 0.002), (-0.0510, 0.0250, 0.003), (-0.0600, 0.0260, 0.003)], 0.0110, coat, at=0.0190, bevel=0.0022, seg=2, shape=lambda z, y, x: (z, y, x - 0.0060 * max(0.0, min(1.0, (-0.0510 - z) / 0.021)) * (1 if x > 0.019 else 0))))
    plug = turn("plunger", [(-0.0170, 0.0), (-0.0170, 0.0050), (-0.0160, 0.0060), (-0.0110, 0.0060), (-0.0100, 0.0046), (0.0060, 0.0046)], steel, 0, 0, 0, "z", 18, lambda a, t: 1 - (0.06 * (0.5 - 0.5 * math.cos(a * 9)) if t < -0.0105 else 0))
    from mathutils import Matrix
    plug.data.transform(Matrix.Translation(gun.B(0.0190, 0.0120, -0.0860)) @ Matrix.Rotation(math.radians(24), 4, "Z"))
    g.put("body", plug, turn("sleeve", [(-0.1000, 0.0), (-0.1000, 0.0074), (-0.0720, 0.0082), (-0.0700, 0.0060)], coat, 0.0140, 0.0120, 0, "z", 18))
    # bolt carrier in the port, charging handle over the stock
    car = turn("carrier", [(-0.1200, 0.0), (-0.1200, 0.0118), (-0.1190, 0.0126), (0.0210, 0.0126), (0.0220, 0.0118), (0.0222, 0.0092), (0.0350, 0.0092), (0.0356, 0.0086), (0.0356, 0.0)], raw, 0, axis - 0.0020, 0, seg=24)
    car = carve(car, slab("cam", [(-0.0140, 0.0140, 0.002), (0.0100, 0.0140, 0.002), (0.0100, 0.0190, 0.002), (-0.0140, 0.0190, 0.002)], 0.0060, at=0.0120, bevel=0))
    g.put("bolt", car, slab("claw", [(0.0230, 0.0160, 0.0008), (0.0350, 0.0160, 0.0008), (0.0350, 0.0110, 0.0008), (0.0230, 0.0110, 0.0008)], 0.0018, steel, at=0.0088, bevel=0.0005, seg=1))
    g.pivot("bolt", 0, axis, -0.0100)
    g.put("charge", slab("handle", [(-0.0170, -0.1480, 0.002), (-0.0170, -0.1360, 0.003), (-0.0070, -0.1300, 0.003), (-0.0062, -0.1200, 0), (0.0062, -0.1200, 0), (0.0070, -0.1300, 0.003), (0.0170, -0.1360, 0.003), (0.0170, -0.1480, 0.002), (0.0080, -0.1450, 0.002), (-0.0080, -0.1450, 0.002)][::-1] and
                         [(p[1], p[0], p[2]) for p in [(-0.0170, -0.1480, 0.002), (-0.0170, -0.1360, 0.003), (-0.0070, -0.1300, 0.003), (-0.0062, -0.1200, 0), (0.0062, -0.1200, 0), (0.0070, -0.1300, 0.003), (0.0170, -0.1360, 0.003), (0.0170, -0.1480, 0.002)]], 0.0074, steel, at=0.0370, plane="top", bevel=0.0012))
    g.pivot("charge", 0, 0.0370, -0.1400)

    # ---- handguard: hollow, eight-sided, long slots on five sides
    fore = mirror([(0.0095, -0.0074, 0.003), (0.0188, 0.0010, 0.004), (0.0206, 0.0150, 0.005), (0.0188, 0.0290, 0.004), (0.0112, 0.0365, 0.002), (0.0104, 0.0430, 0.0008)])
    hollow = mirror([(0.0082, -0.0046, 0.003), (0.0162, 0.0024, 0.004), (0.0179, 0.0150, 0.005), (0.0163, 0.0276, 0.004), (0.0092, 0.0343, 0.002), (0.0080, 0.0400, 0.0008)])
    hand = tube("hand", [(0.0900, fore), (0.4900, fore)], coat, ends=(0.0012, 0.0016))
    side = [slab("slot", rrect(0.0320, 0.0074, 0.0036, 0.1360 + i * 0.0405, 0.0150, 3), 0.06, bevel=0) for i in range(9)]
    low = [slab("slot", [(0.1200 + i * 0.0405, -0.0036, 0.0035), (0.1520 + i * 0.0405, -0.0036, 0.0035), (0.1520 + i * 0.0405, 0.0036, 0.0035), (0.1200 + i * 0.0405, 0.0036, 0.0035)], 0.02, at=-0.0100, plane="top", bevel=0, arc=3) for i in range(9) if not 3 <= i <= 5]
    high = []
    for i in range(9):  # slanted holes under the rail, through both shoulders
        for s in (1, -1):
            c = slab("hole", rrect(0.0230, 0.0056, 0.0027, 0, 0, 3), 0.02, bevel=0)
            c.data.transform(Matrix.Translation(gun.B(s * 0.0155, 0.0326, 0.1564 + i * 0.0405)) @ Matrix.Rotation(math.radians(-45 * s), 4, "Y"))
            high.append(c)
    hand = carve(hand, tube("bore", [(0.0960, hollow), (0.5000, hollow)], ends=(0, 0)), side, low, high)
    g.put("body", chamfer(hand, 0.0004, 62), rail(0.0920, 0.4860, 0.0520, coat), under_rail(0.2560, 0.3440, -0.0160, coat))
    for z in (0.1000, 0.1120):
        for s in (1, -1):
            g.put("body", screw(s * 0.0202, 0.0150, z, steel, way=s, r=0.0029))
    # barrel with its gas block, seen through the slots
    g.barrel(0.5040, 0.7450, -0.1300, 0.0800, axis)
    g.put("barrel", turn("barrel", [(0.0880, 0.0150), (0.1160, 0.0150), (0.1180, 0.0128), (0.3600, 0.0112), (0.4950, 0.0106), (0.5000, 0.0106), (0.5040, 0.0106), (0.7450, 0.0100), (0.7490, 0.0100), (0.7950, 0.0096), (0.7970, 0.0088), (0.8100, 0.0088)],
                         steel, 0, axis, 0, seg=36, shape=lambda a, t: 1 - (0.13 * max(0.0, math.cos(a * 6)) ** 3 if 0.5030 < t < 0.7460 else 0)))
    g.put("body", slab("gas", [(0.3700, 0.0100, 0.002), (0.4000, 0.0100, 0.002), (0.4000, 0.0320, 0.002), (0.3700, 0.0320, 0.002)], 0.0200, steel, bevel=0.0020), turn("line", [(0.0900, 0.0024), (0.3720, 0.0024)], raw, 0, 0.0285, 0, seg=8))
    # muzzle brake: three rooms open to the sides
    br = turn("brake", [(0.7950, 0.0092), (0.7960, 0.0106), (0.8050, 0.0112), (0.8680, 0.0112), (0.8700, 0.0104), (0.8700, 0.0058), (0.8000, 0.0052), (0.8000, 0.0)], steel, 0, axis, 0, seg=28)
    br = carve(br, [slab("room", [(z, axis - 0.0072, 0.001), (z + 0.0120, axis - 0.0072, 0.001), (z + 0.0145, axis + 0.0072, 0.001), (z + 0.0025, axis + 0.0072, 0.001)], 0.05, bevel=0, arc=1) for z in (0.8090, 0.8270, 0.8450)])
    g.put("tip", chamfer(br, 0.0004, 60))
    g.pivot("tip", 0, axis, 0.8300)

    # ---- lower receiver, magazine well, guard, grip
    low = slab("lower", [(-0.1250, -0.0080, 0.002), (0.0960, -0.0080, 0.001), (0.0990, -0.0180, 0.003), (0.0940, -0.0400, 0.003), (0.0030, -0.0400, 0.004), (-0.0040, -0.0360, 0.004), (-0.0660, -0.0360, 0.004), (-0.1040, -0.0310, 0.010), (-0.1250, -0.0220, 0.004)],
               0.0370, coat, bevel=0.0028, seg=3, shape=lambda z, y, x: (z, y, x * (1 - 0.12 * max(0.0, min(1.0, (-0.0100 - y) / 0.03)) * (1 if z < 0.0 else 0))))
    well = tube("well", [(-0.0700, rrect(0.0420, 0.1030, 0.006, 0, 0.0500)), (-0.0610, rrect(0.0394, 0.0985, 0.005, 0, 0.0496)), (-0.0260, rrect(0.0384, 0.0960, 0.005, 0, 0.0494)), (-0.0190, rrect(0.0350, 0.0930, 0.005, 0, 0.0494))],
                coat, ends=(0.0014, 0.001), axis="y")
    well = carve(well, tube("mouth", [(-0.0760, rrect(0.0346, 0.0910, 0.004, 0, 0.0500)), (-0.0650, rrect(0.0308, 0.0850, 0.003, 0, 0.0498)), (-0.0300, rrect(0.0304, 0.0845, 0.003, 0, 0.0498))], ends=(0, 0), axis="y"),
                 [slab("relief", [(0.0130, -0.0600, 0.003), (0.0870, -0.0600, 0.003), (0.0870, -0.0430, 0.003), (0.0130, -0.0430, 0.003)], 0.0024, at=s * 0.0202, bevel=0, arc=2) for s in (1, -1)])
    g.put("body", low, chamfer(well, 0.0004, 65))
    g.put("body", slab("guard", [(0.0060, -0.0340, 0.002), (0.0060, -0.0560, 0.008), (-0.0060, -0.0640, 0.008), (-0.0540, -0.0640, 0.012), (-0.0740, -0.0500, 0.006), (-0.0760, -0.0340, 0.002)], 0.0140, coat,
                       holes=[[(0.0010, -0.0365, 0.003), (0.0010, -0.0540, 0.007), (-0.0080, -0.0602, 0.006), (-0.0530, -0.0602, 0.010), (-0.0660, -0.0480, 0.006), (-0.0670, -0.0365, 0.003)]], bevel=0.0018, seg=2))
    trigger(g, -0.0330, -0.0365, steel, 0.0190, 0.0068, 0.0045)
    g.put("body", grip("grip", (-0.0830, -0.0270), (-0.1230, -0.1360), [
        (0.00, 0.0300, 0.0210, 0.0360), (0.05, 0.0306, 0.0210, 0.0360), (0.11, 0.0308, 0.0200, 0.0320), (0.18, 0.0302, 0.0186, 0.0270), (0.26, 0.0300, 0.0188, 0.0246), (0.38, 0.0310, 0.0208, 0.0246), (0.50, 0.0318, 0.0220, 0.0260),
        (0.62, 0.0318, 0.0212, 0.0268), (0.76, 0.0312, 0.0198, 0.0264), (0.88, 0.0310, 0.0206, 0.0256), (0.95, 0.0314, 0.0224, 0.0256)], hold, seg=26, square=2.6))
    g.put("body", grip("cap", (-0.1206, -0.1295), (-0.1238, -0.1385), [(0.0, 0.0328, 0.0234, 0.0268), (1.0, 0.0328, 0.0238, 0.0268)], dark, seg=26, ends=(0.0008, 0.0014), square=2.8))
    for s in (1, -1):
        g.put("body", knob(-0.0560, -0.0210, 0.0058, 0.0034, steel, s, s * 0.0166))
        g.put("body", slab("select", [(-0.0560, -0.0187, 0.002), (-0.0560, -0.0233, 0.002), (-0.0330, -0.0226, 0.0016), (-0.0330, -0.0194, 0.0016)], 0.0030, steel, at=s * 0.0196, bevel=0.0008))
        g.put("body", turn("dot", [(s * 0.0174, 0.0012), (s * 0.0180, 0.0012)], raw, 0, -0.0145, -0.0330, "x", 10))
    g.put("body", slab("catch", [(-0.0020, -0.0120, 0.002), (0.0060, -0.0120, 0.002), (0.0050, -0.0230, 0.001), (0.0080, -0.0330, 0.002), (-0.0040, -0.0330, 0.002), (-0.0030, -0.0230, 0.001)], 0.0032, steel, at=-0.0196, bevel=0.0009))
    g.put("body", knob(-0.0040, -0.0300, 0.0050, 0.0040, steel, 1, 0.0176, 10))
    for z, y, w, r in ((0.0850, -0.0150, 0.0392, 0.0036), (-0.1080, -0.0140, 0.0378, 0.0036), (-0.0330, -0.0280, 0.0362, 0.0020), (-0.0560, -0.0130, 0.0368, 0.0020)):
        g.put("body", pin(y, z, steel, w, r))

    # ---- magazine: polymer, ribbed below, a round on top
    sec = lambda k=0.0, z=0.0498: rrect(0.0290 - k, 0.0820 - k, 0.004, 0, z, 3)  # noqa: E731
    m = tube("mag", [(-0.0240, sec(0.003)), (-0.0300, sec()), (-0.1010, sec()), (-0.1030, sec(-0.0016)), (-0.1600, sec(-0.0016, 0.0490))], dark, ends=(0.001, 0.0006), axis="y")
    m = carve(m, [slab("rib", [(0.0140 + i * 0.0148, -0.1540, 0.002), (0.0212 + i * 0.0148, -0.1540, 0.002), (0.0212 + i * 0.0148, -0.1100, 0.002), (0.0140 + i * 0.0148, -0.1100, 0.002)], 0.0026, at=s * 0.0155, bevel=0, arc=1) for i in range(3) for s in (1, -1)])
    g.put("mag", chamfer(m, 0.0004, 62), tube("foot", [(-0.1590, sec(-0.004, 0.0490)), (-0.1660, sec(-0.005, 0.0490)), (-0.1715, sec(-0.004, 0.0490))], dark, ends=(0.001, 0.0020), axis="y"))
    g.put("mag", turn("round", [(0.0130, 0.0), (0.0130, 0.0060), (0.0150, 0.0060), (0.0154, 0.0052), (0.0164, 0.0052), (0.0174, 0.0060), (0.0530, 0.0057), (0.0580, 0.0043), (0.0640, 0.0043)], brass, 0.0020, -0.0215, 0, seg=14),
          turn("bullet", [(0.0635, 0.0039), (0.0720, 0.0036), (0.0800, 0.0022), (0.0850, 0.0005), (0.0850, 0.0)], raw, 0.0020, -0.0215, 0, seg=12))
    g.pivot("mag", 0, -0.0683, 0.0451)

    # ---- stock: tube, body with two openings, cheek piece and pad on wheels
    g.put("body", turn("tube", [(-0.3300, 0.0), (-0.3300, 0.0150), (-0.1400, 0.0150), (-0.1360, 0.0176), (-0.1300, 0.0176), (-0.1250, 0.0170), (-0.1210, 0.0150)], coat, 0, 0.0105, 0, seg=26))
    g.put("body", slab("plate", [(-0.1290, 0.0300, 0.003), (-0.1220, 0.0300, 0.001), (-0.1220, -0.0160, 0.001), (-0.1290, -0.0160, 0.003)], 0.0340, steel, bevel=0.0012))
    st = slab("stock", [(-0.1720, 0.0290, 0.006), (-0.3820, 0.0290, 0.004), (-0.3820, -0.0950, 0.004), (-0.3560, -0.0950, 0.008), (-0.3080, -0.0560, 0.020), (-0.2300, -0.0480, 0.012), (-0.2140, -0.0150, 0.014), (-0.1720, -0.0110, 0.006)], 0.0350, poly,
              holes=[[(-0.2420, -0.0140, 0.005), (-0.3500, -0.0140, 0.005), (-0.3500, -0.0390, 0.006), (-0.3120, -0.0390, 0.012), (-0.2490, -0.0350, 0.007)]], bevel=0.0060, seg=3)
    g.put("body", chamfer(carve(st, [slab("dish", [(-0.3660, 0.0180, 0.004), (-0.1860, 0.0180, 0.004), (-0.1860, 0.0010, 0.004), (-0.3660, 0.0010, 0.004)], 0.0030, at=s * 0.0180, bevel=0, arc=2) for s in (1, -1)]), 0.0005, 62))
    cheek = mirror([(0.0100, 0.0300, 0.002), (0.0150, 0.0330, 0.004), (0.0160, 0.0400, 0.006), (0.0080, 0.0520, 0.007)], 3)
    g.put("body", tube("cheek", [(-0.3500, cheek), (-0.1960, cheek)], hold, ends=(0.005, 0.005), seg=3))
    for z in (-0.3300, -0.2150):
        g.put("body", turn("post", [(0.0200, 0.0040), (0.0350, 0.0040)], steel, 0, 0, z, "y", 12))
    for z, y, r in ((-0.2730, 0.0100, 0.0115), (-0.3620, -0.0660, 0.0100)):
        g.put("body", knob(z, y, r, 0.0065, steel, 1, 0.0165, 18), knob(z, y, r * 0.62, 0.0030, steel, -1, -0.0172, 0, 16))
    pad = rounded([(-0.0170, -0.0980, 0.012), (0.0170, -0.0980, 0.012), (0.0170, 0.0400, 0.012), (-0.0170, 0.0400, 0.012)], 4)
    g.put("body", tube("mount", [(-0.3960, inset_all(pad, 0.0010)), (-0.3880, inset_all(pad, 0.0010))], coat, ends=(0.0010, 0.0010)))
    pd = tube("pad", [(-0.4200, inset_all(pad, 0.0030)), (-0.4150, pad), (-0.3960, pad)], rubber, ends=(0.0026, 0.0008), seg=3)
    g.put("body", carve(pd, [slab("cut", [(-0.0190, y), (0.0190, y), (0.0190, y + 0.0026), (-0.0190, y + 0.0026)], 0.0050, at=-0.4200, bevel=0, plane="front") for y in [-0.0860 + i * 0.0092 for i in range(13)]]))
    for y in (-0.0500, 0.0150):
        g.put("body", turn("rod", [(-0.3900, 0.0042), (-0.3700, 0.0042)], steel, 0, y, 0, seg=12))
    g.put("body", slab("foot", [(-0.3780, -0.0990, 0.002), (-0.3580, -0.0990, 0.002), (-0.3580, -0.0930, 0.001), (-0.3780, -0.0930, 0.001)], 0.0200, dark, bevel=0.0012))
    for s in (1, -1):
        g.put("body", turn("socket", [(s * 0.0165, 0.0064), (s * 0.0184, 0.0064), (s * 0.0188, 0.0058), (s * 0.0188, 0.0044), (s * 0.0160, 0.0044), (s * 0.0160, 0.0)], steel, 0, -0.0300, -0.2300 + 0.0040, "x", 18))

    for n, p in dict(muzzle=(0, 0.015, 0.870), muzzle_mount=(0, 0.015, 0.810), optic_mount=(0, 0.052, 0.0), under_mount=(0, -0.016, 0.300), grip_R=(0, -0.080, -0.100), grip_L=(0, -0.012, 0.280),
                     iron_front=(0, 0.052, 0.440), iron_rear=(0, 0.052, -0.110), eject=(0.025, 0.015, 0.0)).items():
        g.point(n, *p)
    return g


def lr50():
    """Long-range rifle from a precision workshop: turned action in an aluminium chassis, fluted barrel, folded legs under the front."""
    g = Gun("lr50", SIZE, SAMPLES)
    coat = g.finish("coat", "#464c45", 0.54, 0.25, paint=True, bare="#8d9093", wear=0.5, dirt=0.5, dust=0.12, grain=0.05, bump=0.22, marks=[
        mark("AURLAND PRECISION", 0.2000, -0.0050, 0.0052, colour="#c5c9c2", engrave=0.0002, strength=0.75),
        mark("LR-50", 0.0400, -0.0190, 0.0110, colour="#c5c9c2", engrave=0.0003, strength=0.75),
        mark("AURLAND PRECISION   LR-50", 0.2000, -0.0050, 0.0046, "right", colour="#c5c9c2", engrave=0.0002, strength=0.75),
        mark("AP 0563", 0.0400, -0.0200, 0.0038, "right", colour="#aeb2ab", engrave=0.0002, strength=0.65, bold=False),
    ])
    steel = g.finish("steel", "#1c1d1f", 0.36, 0.95, bare="#a5a8ab", wear=0.6, dirt=0.4, dust=0.05, grain=0.04, bump=0.12, along=(26, 1, 20))
    raw = g.finish("raw", "#8f9295", 0.26, 1.0, wear=0.4, dirt=0.35, dust=0.0, grain=0.04, bump=0.08, scratch=0.6, fine=1.4)
    poly = g.finish("poly", "#232527", 0.62, 0.0, paint=True, wear=0.3, dirt=0.55, dust=0.14, grain=0.07, bump=0.32, scratch=0.3)
    hold = g.finish("hold", "#1d1e1f", 0.76, 0.0, wear=0.25, dirt=0.6, dust=0.12, grain=0.05, bump=0.2, scratch=0.1, stipple=(620, 0.0006))
    brass = g.finish("brass", "#a5762f", 0.30, 1.0, wear=0.3, dirt=0.4, dust=0.0, grain=0.05, bump=0.05, fine=2)
    rubber = g.finish("rubber", "#171717", 0.86, 0.0, wear=0.2, dirt=0.7, dust=0.22, grain=0.08, bump=0.4, scratch=0.05)
    axis = 0.020

    # ---- action: a turned body, flat below, open on the right, a long rail on top
    act = turn("action", [(-0.1500, 0.0168), (-0.1490, 0.0178), (-0.1200, 0.0184), (0.1150, 0.0190), (0.1170, 0.0180)], steel, 0, axis, 0, seg=36, phase=0.5, shape=lambda a, t: min(1.0, 0.80 / max(0.2, -math.sin(a))) if math.sin(a) < 0 else 1.0)
    port = [(-0.0450, 0.0130, 0.004), (0.0660, 0.0130, 0.004), (0.0660, 0.0330, 0.004), (-0.0450, 0.0330, 0.004)]
    way = [(-0.1600, 0.0145, 0.002), (-0.0420, 0.0145, 0.002), (-0.0420, 0.0255, 0.002), (-0.1600, 0.0255, 0.002)]
    hollow = turn("raceway", [(-0.1600, 0.0122), (0.0700, 0.0122)], None, 0, axis, 0, seg=24)
    act = carve(act, hollow, slab("port", port, 0.0300, at=0.0220, bevel=0, arc=2), slab("way", way, 0.0300, at=0.0220, bevel=0, arc=2))
    g.put("body", chamfer(act, 0.0005, 60), rail(-0.1380, 0.1780, 0.0460, steel, feet=0.0130))
    # bolt: body, handle with its ball, shroud
    b = turn("bolt", [(-0.1740, 0.0), (-0.1740, 0.0070), (-0.1720, 0.0088), (-0.1500, 0.0118), (-0.1440, 0.0118), (-0.1430, 0.0108), (0.0560, 0.0108), (0.0572, 0.0098), (0.0572, 0.0)], raw, 0, axis, 0, seg=28,
             shape=lambda a, t: 1 - (0.10 * max(0.0, math.cos(a * 4)) ** 6 if -0.1000 < t < 0.0400 else 0))
    g.put("bolt", b)
    g.put("bolt", slab("root", [(-0.0790, 0.0140, 0.003), (-0.0600, 0.0140, 0.003), (-0.0600, 0.0260, 0.003), (-0.0790, 0.0260, 0.003)], 0.0140, raw, at=0.0150, bevel=0.0014))
    g.put("bolt", wire("arm", [(0.0190, 0.0200, -0.0695), (0.0330, 0.0150, -0.0720), (0.0560, -0.0040, -0.0800)], 0.0046, raw, 14, 0.010))
    ball = turn("ball", [(-0.0170, 0.0), (-0.0168, 0.0050), (-0.0140, 0.0090), (-0.0080, 0.0108), (0.0060, 0.0100), (0.0150, 0.0072), (0.0170, 0.0056)], poly, 0, 0, 0, "z", 22, lambda a, t: 1 - (0.05 * (0.5 - 0.5 * math.cos(a * 11)) if -0.0120 < t < 0.0080 else 0))
    from mathutils import Matrix, Vector
    d = (gun.B(0.0560, -0.0040, -0.0800) - gun.B(0.0330, 0.0150, -0.0720)).normalized()
    ball.data.transform(Matrix.Translation(gun.B(0.0610, -0.0082, -0.0818)) @ (-d).rotation_difference(Vector((0, -1, 0))).inverted().to_matrix().to_4x4())
    g.put("bolt", ball)
    g.pivot("bolt", 0, axis, -0.0700)

    # ---- barrel: heavy, fluted, a large brake
    g.barrel(0.4500, 0.8000, -0.1600, 0.0900, axis)
    g.put("barrel", turn("barrel", [(0.1100, 0.0172), (0.1700, 0.0172), (0.1900, 0.0152), (0.2300, 0.0148), (0.2360, 0.0148), (0.4500, 0.0142), (0.8000, 0.0130), (0.8050, 0.0130), (0.8110, 0.0129), (0.8780, 0.0126), (0.8800, 0.0112), (0.8900, 0.0112)], steel, 0, axis, 0, seg=48,
                       shape=lambda a, t: 1 - (0.15 * max(0.0, math.cos(a * 8)) ** 2 if 0.2340 < t < 0.8080 else 0)))
    half = mirror([(0.0120, -0.0165, 0.004), (0.0235, -0.0110, 0.005), (0.0235, 0.0110, 0.005), (0.0120, 0.0165, 0.004)], 3)
    sec = lambda k: move(half, 0, axis, k)  # noqa: E731
    br = tube("brake", [(0.8800, move(half, 0, axis, 0.62, 0.80)), (0.8980, sec(1.0)), (0.9580, sec(1.0)), (0.9650, sec(0.94))], steel, ends=(0.0012, 0.0014))
    br = carve(br, turn("bore", [(0.8950, 0.0076), (0.9800, 0.0076)], None, 0, axis, 0, seg=20),
               [slab("room", [(z, axis - 0.0098, 0.002), (z + 0.0130, axis - 0.0098, 0.002), (z + 0.0130, axis + 0.0098, 0.002), (z, axis + 0.0098, 0.002)], 0.08, bevel=0, arc=2, shape=lambda u, v, n: (u - abs(n) * 0.35, v, n)) for z in (0.9080, 0.9300)])
    g.put("tip", chamfer(br, 0.0005, 60), screw(0, axis - 0.0160, 0.8900, raw, "y", way=-1))
    g.pivot("tip", 0, axis, 0.9200)

    # ---- chassis: front with a bed for the barrel, middle with the well, the spine behind
    fore = mirror([(0.0130, -0.0310, 0.004), (0.0215, -0.0240, 0.005), (0.0232, 0.0020, 0.004), (0.0225, 0.0140, 0.003), (0.0150, 0.0230, 0.002)])
    nose = mirror([(0.0120, -0.0230, 0.004), (0.0200, -0.0170, 0.005), (0.0218, 0.0020, 0.004), (0.0212, 0.0130, 0.003), (0.0140, 0.0220, 0.002)])
    front = tube("front", [(0.0800, fore), (0.3900, fore), (0.4300, nose), (0.4400, nose)], coat, ends=(0.0012, 0.0020))
    bed = tube("bed", [(0.0700, mirror([(0.0100, 0.0040, 0.004), (0.0186, 0.0160, 0.006), (0.0186, 0.0500)])), (0.4600, mirror([(0.0100, 0.0040, 0.004), (0.0186, 0.0160, 0.006), (0.0186, 0.0500)]))], ends=(0, 0))
    slots = [slab("slot", rrect(0.0340, 0.0076, 0.0037, 0.1330 + i * 0.0440, -0.0150, 3), 0.06, bevel=0) for i in range(6)]
    under = [slab("slot", [(0.1160 + i * 0.0440, -0.0037, 0.0036), (0.1500 + i * 0.0440, -0.0037, 0.0036), (0.1500 + i * 0.0440, 0.0037, 0.0036), (0.1160 + i * 0.0440, 0.0037, 0.0036)], 0.02, at=-0.0320, plane="top", bevel=0, arc=3) for i in range(6)]
    front = carve(front, bed, tube("core", [(0.0900, rrect(0.0350, 0.0200, 0.004, 0, -0.0160, 2)), (0.4000, rrect(0.0350, 0.0200, 0.004, 0, -0.0160, 2))], ends=(0, 0)), slots, under)
    g.put("body", chamfer(front, 0.0005, 62))
    g.put("body", tube("lining", [(0.0950, rrect(0.0300, 0.0140, 0.002, 0, -0.0160, 1)), (0.3950, rrect(0.0300, 0.0140, 0.002, 0, -0.0160, 1))], poly, ends=(0, 0)))
    mid = slab("middle", [(-0.1500, 0.0110, 0.002), (0.0900, 0.0110, 0.002), (0.0960, -0.0310, 0.004), (0.0860, -0.0480, 0.005), (-0.0060, -0.0480, 0.005), (-0.0160, -0.0290, 0.006), (-0.1280, -0.0290, 0.005), (-0.1500, -0.0230, 0.005)], 0.0440, coat, bevel=0.0040, seg=3)
    mid = carve(mid, tube("mouth", [(-0.0550, rrect(0.0330, 0.0790, 0.004, 0, 0.0400)), (-0.0420, rrect(0.0300, 0.0730, 0.003, 0, 0.0400)), (-0.0100, rrect(0.0300, 0.0730, 0.003, 0, 0.0400))], ends=(0, 0), axis="y"),
                [slab("dish", [(-0.1380, 0.0030, 0.004), (-0.0240, 0.0030, 0.004), (-0.0240, -0.0200, 0.004), (-0.1380, -0.0200, 0.004)], 0.0030, at=s * 0.0226, bevel=0, arc=2) for s in (1, -1)])
    g.put("body", chamfer(mid, 0.0005, 62))
    for z in (-0.1100, 0.0820):
        for s in (1, -1):
            g.put("body", screw(s * 0.0218, 0.0040 if z > 0 else -0.0080, z, steel, way=s, r=0.0040))

    # ---- trigger, guard, grip
    g.put("body", slab("guard", [(-0.0120, -0.0270, 0.002), (-0.0130, -0.0520, 0.008), (-0.0260, -0.0610, 0.010), (-0.1060, -0.0610, 0.014), (-0.1320, -0.0450, 0.008), (-0.1360, -0.0270, 0.002)], 0.0130, coat,
                       holes=[[(-0.0180, -0.0300, 0.003), (-0.0188, -0.0500, 0.007), (-0.0285, -0.0570, 0.008), (-0.1050, -0.0570, 0.012), (-0.1230, -0.0430, 0.006), (-0.1260, -0.0300, 0.003)]], bevel=0.0018, seg=2))
    trigger(g, -0.0960, -0.0300, raw, 0.0200, 0.0070, 0.0040)
    g.put("body", slab("release", [(-0.0220, -0.0290, 0.001), (-0.0160, -0.0290, 0.001), (-0.0160, -0.0460, 0.003), (-0.0220, -0.0440, 0.003)], 0.0160, steel, bevel=0.0012))
    g.put("body", grip("grip", (-0.1520, -0.0180), (-0.1880, -0.1280), [
        (0.00, 0.0310, 0.0220, 0.0360), (0.06, 0.0316, 0.0220, 0.0360), (0.13, 0.0314, 0.0208, 0.0320), (0.21, 0.0306, 0.0192, 0.0272), (0.30, 0.0304, 0.0194, 0.0254), (0.42, 0.0314, 0.0214, 0.0256), (0.55, 0.0322, 0.0224, 0.0268),
        (0.68, 0.0322, 0.0212, 0.0274), (0.82, 0.0318, 0.0206, 0.0268), (0.92, 0.0320, 0.0220, 0.0264), (0.95, 0.0322, 0.0228, 0.0264)], hold, seg=26, square=2.7))
    g.put("body", grip("cap", (-0.1862, -0.1225), (-0.1890, -0.1310), [(0.0, 0.0336, 0.0238, 0.0276), (1.0, 0.0336, 0.0242, 0.0276)], poly, seg=26, ends=(0.0008, 0.0014), square=2.8))

    # ---- magazine
    ms = lambda k=0.0: rrect(0.0280 - k, 0.0700 - k, 0.004, 0, 0.0400, 3)  # noqa: E731
    m = tube("mag", [(-0.0100, ms(0.003)), (-0.0160, ms()), (-0.0870, ms())], steel, ends=(0.001, 0.0004), axis="y")
    m = carve(m, [slab("rib", [(0.0160 + i * 0.0180, -0.0820, 0.002), (0.0220 + i * 0.0180, -0.0820, 0.002), (0.0220 + i * 0.0180, -0.0300, 0.002), (0.0160 + i * 0.0180, -0.0300, 0.002)], 0.0022, at=s * 0.0145, bevel=0, arc=1) for i in range(3) for s in (1, -1)])
    g.put("mag", chamfer(m, 0.0004, 62), tube("foot", [(-0.0860, ms(-0.0030)), (-0.0900, ms(-0.0040)), (-0.0950, ms(-0.0030))], poly, ends=(0.0008, 0.0016), axis="y"))
    g.put("mag", turn("round", [(0.0070, 0.0), (0.0070, 0.0072), (0.0094, 0.0072), (0.0100, 0.0062), (0.0112, 0.0062), (0.0122, 0.0072), (0.0460, 0.0068), (0.0510, 0.0048), (0.0560, 0.0048)], brass, 0.0010, -0.0080, 0, seg=16),
          turn("bullet", [(0.0555, 0.0043), (0.0630, 0.0036), (0.0700, 0.0018), (0.0730, 0.0004), (0.0730, 0.0)], raw, 0.0010, -0.0080, 0, seg=12))
    g.pivot("mag", 0, -0.0650, 0.0400)

    # ---- stock: hinge, spine, body, cheek piece, pad, a hook for the free hand
    g.put("body", slab("hinge", [(-0.1880, 0.0230, 0.004), (-0.1480, 0.0190, 0.003), (-0.1480, -0.0200, 0.003), (-0.1880, -0.0160, 0.004)], 0.0360, coat, bevel=0.0030, seg=2))
    g.put("body", turn("pivot", [(-0.0190, 0.0050), (-0.0178, 0.0062), (0.0240, 0.0062), (0.0252, 0.0050)], steel, -0.0160, 0, -0.1880, "y", 18))
    st = slab("stock", [(-0.1860, 0.0230, 0.004), (-0.4600, 0.0230, 0.006), (-0.4600, -0.1000, 0.006), (-0.4220, -0.1000, 0.010), (-0.4120, -0.0700, 0.012), (-0.3300, -0.0560, 0.018), (-0.3040, -0.0160, 0.016), (-0.1860, -0.0130, 0.004)], 0.0300, coat,
              holes=[[(-0.3260, -0.0060, 0.006), (-0.4320, -0.0060, 0.006), (-0.4320, -0.0480, 0.008), (-0.3480, -0.0380, 0.010)]], bevel=0.0050, seg=3)
    st = carve(st, [slab("light", [(-0.2300 - i * 0.0300, -0.0020, 0.003), (-0.2100 - i * 0.0300, -0.0020, 0.003), (-0.2100 - i * 0.0300, 0.0120, 0.003), (-0.2300 - i * 0.0300, 0.0120, 0.003)], 0.06, bevel=0, arc=2) for i in range(3)])
    g.put("body", chamfer(st, 0.0005, 62))
    cheek = mirror([(0.0110, 0.0270, 0.002), (0.0170, 0.0310, 0.004), (0.0180, 0.0410, 0.007), (0.0090, 0.0560, 0.008)], 3)
    g.put("body", tube("cheek", [(-0.4180, cheek), (-0.2520, cheek)], hold, ends=(0.006, 0.006), seg=3))
    for z in (-0.3900, -0.2800):
        g.put("body", turn("post", [(0.0150, 0.0045), (0.0330, 0.0045)], raw, 0, 0, z, "y", 14))
    for z, y, r in ((-0.3350, 0.0110, 0.0120), (-0.4460, -0.0640, 0.0100)):
        g.put("body", knob(z, y, r, 0.0070, poly, 1, 0.0140, 18), knob(z, y, r * 0.62, 0.0030, steel, -1, -0.0148, 0, 16))
    pad = rounded([(-0.0180, -0.1060, 0.013), (0.0180, -0.1060, 0.013), (0.0180, 0.0420, 0.013), (-0.0180, 0.0420, 0.013)], 4)
    g.put("body", tube("mount", [(-0.4760, inset_all(pad, 0.0010)), (-0.4680, inset_all(pad, 0.0010))], coat, ends=(0.0010, 0.0010)))
    pd = tube("pad", [(-0.5010, inset_all(pad, 0.0030)), (-0.4960, pad), (-0.4760, pad)], rubber, ends=(0.0026, 0.0008), seg=3)
    g.put("body", carve(pd, [slab("cut", [(-0.0200, y), (0.0200, y), (0.0200, y + 0.0028), (-0.0200, y + 0.0028)], 0.0050, at=-0.5010, bevel=0, plane="front") for y in [-0.0930 + i * 0.0098 for i in range(13)]]))
    for y in (-0.0500, 0.0060):
        g.put("body", turn("rod", [(-0.4700, 0.0045), (-0.4500, 0.0045)], raw, 0, y, 0, seg=12))

    # ---- legs, folded forward under the barrel
    g.put("body", slab("block", [(0.3960, -0.0420, 0.003), (0.4360, -0.0420, 0.003), (0.4360, -0.0220, 0.002), (0.3960, -0.0280, 0.002)], 0.0400, steel, bevel=0.0020))
    for s in (1, -1):
        g.put("body", turn("leg", [(0.4180, 0.0), (0.4180, 0.0072), (0.4200, 0.0084), (0.4420, 0.0084), (0.4440, 0.0074), (0.5400, 0.0074), (0.5410, 0.0090), (0.5560, 0.0090), (0.5570, 0.0056), (0.6260, 0.0056)], steel, s * 0.0190, -0.0400, 0, seg=18,
                               shape=lambda a, t: 1 - (0.05 * (0.5 - 0.5 * math.cos(a * 9)) if 0.5405 < t < 0.5565 else 0)))
        g.put("body", turn("shoe", [(0.6240, 0.0066), (0.6250, 0.0080), (0.6400, 0.0092), (0.6480, 0.0084), (0.6500, 0.0060), (0.6500, 0.0)], rubber, s * 0.0190, -0.0400, 0, seg=16))
        g.put("body", pin(-0.0400, 0.4290, raw, 0.0130, 0.0032, s * 0.0200))

    for n, p in dict(muzzle=(0, 0.020, 0.965), muzzle_mount=(0, 0.020, 0.885), iron_rear=(0, 0.046, 0.0), grip_R=(0, -0.070, -0.170), grip_L=(0, -0.034, 0.250), eject=(0.030, 0.025, 0.0)).items():
        g.point(n, *p)
    return g


def inset_all(loop, d):
    return gun.inset(loop, d)


def side_rail(z0, z1, x, y, mat, side=1):
    """Accessory rail on a side of the weapon; x: how far out its teeth reach."""
    o = rail(z0, z1, 0.0, mat)
    from mathutils import Matrix
    o.data.transform(Matrix.Translation(gun.B(side * x, y, 0)) @ Matrix.Rotation(math.radians(-90 * side), 4, "Y"))
    return o


def under_rail(z0, z1, y, mat):
    """Accessory rail below; y: how far down its teeth reach."""
    from mathutils import Matrix
    o = rail(z0, z1, 0.0, mat)
    o.data.transform(Matrix.Translation(gun.B(0, y, 0)) @ Matrix.Rotation(math.pi, 4, "Y"))
    return o


VIEWS = {
    "kv7": {"left": (-1.30, 0.18, 0.13, 0, -0.045, 0.02, 50), "right": (1.30, 0.20, -0.03, 0, -0.045, 0.02, 50), "near": (-0.42, 0.20, -0.24, 0, -0.02, -0.05, 50), "port": (0.38, 0.15, 0.10, 0, -0.01, -0.05, 50),
            "back": (-0.40, 0.20, -0.78, 0, -0.03, -0.25, 50), "front": (-0.40, 0.18, 0.60, 0, 0, 0.24, 50)},
    "vx9": {"left": (-1.05, 0.16, 0.10, 0, -0.045, 0.01, 50), "right": (1.05, 0.20, -0.05, 0, -0.045, 0.01, 50), "fp": (-0.14, 0.20, -0.36, -0.14, 0.12, 0.6, 24), "near": (-0.42, 0.20, -0.16, 0, 0.0, 0.03, 50),
            "port": (0.34, 0.14, 0.20, 0, 0.0, 0.06, 50), "back": (-0.36, 0.20, -0.62, 0, -0.02, -0.12, 50)},
    "p9": {"left": (-0.42, 0.06, 0.07, 0, -0.040, 0.030, 50), "right": (0.42, 0.10, 0.00, 0, -0.040, 0.030, 50), "back": (-0.16, 0.12, -0.26, 0, -0.01, 0.02, 50), "port": (0.17, 0.14, 0.12, 0, 0.010, 0.04, 50)},
    "m12": {"left": (-1.55, 0.18, 0.14, 0, -0.035, 0.09, 50), "right": (1.55, 0.22, 0.02, 0, -0.035, 0.09, 50), "near": (-0.42, 0.20, -0.20, 0, -0.01, -0.02, 50), "port": (0.40, 0.16, 0.14, 0, -0.01, -0.02, 50),
            "back": (-0.40, 0.16, -0.72, 0, -0.04, -0.20, 50), "front": (-0.40, 0.18, 0.66, 0, 0, 0.36, 50)},
    "sr3": {"left": (-1.95, 0.22, 0.24, 0, -0.035, 0.22, 50), "right": (1.95, 0.24, 0.20, 0, -0.035, 0.22, 50), "near": (-0.46, 0.20, -0.20, 0, -0.03, -0.01, 50), "port": (0.44, 0.16, 0.16, 0, -0.02, -0.01, 50),
            "back": (-0.44, 0.20, -0.74, 0, -0.03, -0.24, 50), "front": (-0.46, 0.20, 0.94, 0, 0, 0.50, 50)},
    "lr50": {"left": (-2.2, 0.24, 0.26, 0, -0.030, 0.23, 50), "right": (2.2, 0.26, 0.20, 0, -0.030, 0.23, 50), "near": (-0.50, 0.22, -0.26, 0, -0.03, -0.04, 50), "port": (0.44, 0.20, 0.10, 0, 0, -0.03, 50),
             "back": (-0.46, 0.22, -0.82, 0, -0.03, -0.32, 50), "front": (-0.50, 0.16, 0.98, 0, -0.01, 0.56, 50)},
}
GUNS = dict(kv7=kv7, vx9=vx9, p9=p9, m12=m12, sr3=sr3, lr50=lr50)

if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, f in GUNS.items():
        if len(sys.argv) < 2 or name in sys.argv[1:]:
            print("building", name, flush=True)
            f().build(os.path.join(OUT, f"w_{name}.glb"), draft=DRAFT)
            if os.environ.get("PREVIEW"):
                want = os.environ.get("VIEWS")
                gun.preview(os.environ["PREVIEW"], {f"{name}_{k}": v for k, v in VIEWS[name].items() if not want or k in want.split(",")}, samples=int(os.environ.get("PSAMPLES", 24)))
