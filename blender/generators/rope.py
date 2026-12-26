"""
What runs on the ropes of the maps: the trolley one hangs on. Its origin is the rope, +z the way it runs, the crossbar lies across below it.

    [DRAFT=1] OUT=<dir> [PREVIEW=<dir>] [SIZE=1024 SAMPLES=16] /home/user/.venv-blender/bin/python blender/generators/rope.py
    node tools/pack-glb.mjs --weapon <dir>/rope.glb (copied to public/assets/weapons first)
"""
import math
import os
import sys

sys.path.insert(0, os.environ.get("FL_LIB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib")))
import bpy  # noqa: F401
from gun import carve, rrect, slab, turn  # noqa: E402
from thing import Things  # noqa: E402

BAR = -0.150        # the crossbar below the rope
ROPE = 0.0220       # the rope's radius
WHEEL = 0.0300      # to the floor of a wheel's groove
AXLES = (-0.052, 0.052)


def out(name, prof, mat, s, x, y, z, seg):
    """A turned part that points to the right (s = 1) or to the left (-1)."""
    return turn(name, prof if s > 0 else [(-a, r) for a, r in reversed(prof)], mat, s * x, y, z, "x", seg)


def trolley(t, F):
    steel, paint, rubber, zinc = F["steel"], F["paint"], F["rubber"], F["zinc"]
    up = ROPE + WHEEL
    # two cheeks, joined above the wheels and at the hanger
    for x in (-0.0215, 0.0215):
        cheek = slab("cheek", [(-0.086, up - 0.012), (-0.080, up + 0.020), (-0.062, up + 0.030), (0.062, up + 0.030), (0.080, up + 0.020), (0.086, up - 0.012), (0.074, up - 0.034),
                               (0.030, -0.052), (0.026, -0.098), (-0.026, -0.098), (-0.030, -0.052), (-0.074, up - 0.034)], 0.0045, paint, x, bevel=0.0012, seg=2, plane="side")
        t.put("body", carve(cheek, slab("hole", rrect(0.030, 0.022, 0.008, 0.0, -0.028), 0.02, paint, x, plane="side"), slab("hole", rrect(0.026, 0.016, 0.007, 0.0, up + 0.004), 0.02, paint, x, plane="side")))
        s = 1 if x > 0 else -1
        for z in AXLES:
            t.put("body", out("nut", [(0, 0.0092), (0.0052, 0.0092), (0.0060, 0.0084), (0.0060, 0.0052), (0.0095, 0.0050), (0.0100, 0.0044), (0.0100, 0)], zinc, s, 0.0237, up, z, 6))
        for z, y in ((-0.018, -0.088), (0.018, -0.088), (0.0, up + 0.022)):
            t.put("body", out("bolt", [(0, 0.0058), (0.0032, 0.0056), (0.0040, 0.0044), (0.0040, 0)], zinc, s, 0.0237, y, z, 6))
    t.put("body", slab("spacer", rrect(0.018, 0.014, 0.003, 0.0, up + 0.022), 0.0385, steel, 0, bevel=0.001, seg=1, plane="side"))
    # the block the bar goes through
    t.put("body", slab("block", rrect(0.044, 0.050, 0.009, 0.0, BAR + 0.018), 0.0480, steel, 0, bevel=0.0018, seg=2, plane="side"), slab("neck", rrect(0.034, 0.044, 0.004, 0.0, BAR + 0.052), 0.0382, steel, 0, bevel=0.0012, seg=1, plane="side"))
    for s in (1, -1):
        t.put("body", out("bar", [(0.020, 0.0125), (0.066, 0.0125)], steel, s, 0, BAR, 0, 18))
        # the grip: ribs for the fingers, a collar inside and an end knob
        ribs = [(0.064, 0), (0.064, 0.0205), (0.0665, 0.0225), (0.071, 0.0225), (0.0735, 0.0205), (0.0745, 0.0162)]
        for i in range(9):
            a = 0.080 + i * 0.0150
            ribs += [(a, 0.0156), (a + 0.0014, 0.0168), (a + 0.0100, 0.0168), (a + 0.0114, 0.0156)]
        ribs += [(0.2150, 0.0162), (0.2160, 0.0205), (0.2185, 0.0225), (0.2230, 0.0225), (0.2255, 0.0205), (0.2262, 0)]
        t.put("body", out("grip", ribs, rubber, s, 0, BAR, 0, 20))
    for key, z in (("wheel_a", AXLES[0]), ("wheel_b", AXLES[1])):
        w = [(-0.0145, 0.0080), (-0.0145, 0.0300), (-0.0150, 0.0325), (-0.0150, 0.0385), (-0.0138, 0.0400), (-0.0118, 0.0400), (-0.0104, 0.0385), (-0.0080, 0.0325), (-0.0040, WHEEL + 0.0002)]
        w = w + [(-a, r) for a, r in reversed(w)]
        o = turn("wheel", w, steel, 0, up, z, "x", 30)
        holes = [turn("hole", [(-0.03, 0), (-0.03, 0.0052), (0.03, 0.0052), (0.03, 0)], steel, 0, up + math.sin(a) * 0.0190, z + math.cos(a) * 0.0190, "x", 16) for a in (i * math.tau / 5 for i in range(5))]
        t.put(key, carve(o, *holes), turn("hub", [(-0.0165, 0), (-0.0165, 0.0092), (0.0165, 0.0092), (0.0165, 0)], zinc, 0, up, z, "x", 24))
        t.pivot(key, 0, up, z)
    t.point("bar", 0, BAR, 0)


def main():
    folder, draft = os.environ["OUT"], bool(os.environ.get("DRAFT"))
    os.makedirs(folder, exist_ok=True)
    t = Things("rope", int(os.environ.get("SIZE", "1024")), int(os.environ.get("SAMPLES", "16")))
    F = dict(
        paint=t.finish("paint", "#c4561b", 0.46, 0.0, bare="#8d8f8f", bare_rough=0.38, wear=0.62, scratch=0.6, dirt=0.75, dust=0.10, edge=0.0012, ao=0.014, fine=2.0, bump=0.25),
        steel=t.finish("steel", "#6f7274", 0.40, 0.9, wear=0.4, scratch=0.6, dirt=0.7, dust=0.06, edge=0.0010, ao=0.012, fine=2.0, bump=0.18),
        zinc=t.finish("zinc", "#9b9d9c", 0.36, 0.9, wear=0.3, scratch=0.4, dirt=0.6, dust=0.05, edge=0.0008, ao=0.008, fine=2.2, bump=0.12),
        rubber=t.finish("rubber", "#1b1c1d", 0.74, 0.0, wear=0.3, scratch=0.15, dirt=0.6, dust=0.22, edge=0.0010, ao=0.008, fine=2.2, grain=0.04, bump=0.2),
    )
    with t.thing("trolley", 1.0):
        trolley(t, F)
    t.build(os.path.join(folder, "rope.glb"), draft, None)
    if os.environ.get("PREVIEW"):
        os.makedirs(os.environ["PREVIEW"], exist_ok=True)
        t.look(os.environ["PREVIEW"], samples=int(os.environ.get("PSAMPLES", "16")))


if __name__ == "__main__":
    main()
