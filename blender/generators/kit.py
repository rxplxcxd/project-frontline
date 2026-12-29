"""
The weapon kit: every sight, muzzle device, grip and laser that can be fitted to our weapons, and the iron sights
they wear without an optic. Own designs, one shared texture set (blender/lib/smart.py), one file.

What they are built for is the picture they give when aiming: thin frames, wide windows, nothing in front
of the glass, a front post that ends exactly on the line of sight. apps/game-client/src/engine/sightLine.ts
puts the eye behind them; tests/unit/sights.test.ts looks through every one of them on every weapon.

Run: SIZE=2048 /home/user/.venv-blender/bin/python blender/generators/kit.py, then
node tools/pack-glb.mjs --weapon apps/game-client/public/assets/weapons/kit.glb
With SET=optics the same for the second file, optics.glb: the magnifying sights and the closed reflex; with SET=optics2 for the third:
sights with two ways to look, thermal and night vision. SET=lamp: the light on the weapon.
(OUT=<dir> writes elsewhere, PREVIEW=<dir> also renders pictures, SIZE=512 SAMPLES=4 bakes a quick draft)

Every part is a node `a_<name>` with its foot at the origin (the top of a rail, or the rear end of a muzzle
device on the axis of the bore), forward -Y, up +Z. Below it: one body mesh, `lens` (the pane one
looks through), lit marks, and the empty `sight` in the middle of the opening. What hangs below a rail or on
its side has its foot there as well and is turned that way.
"""
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "lib"))
import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Matrix  # noqa: E402
import fl  # noqa: E402
import gun  # noqa: E402
import smart  # noqa: E402
from smart import cut, plate, rev  # noqa: E402

OUT = os.environ.get("OUT") or os.path.join(os.path.dirname(__file__), "..", "..", "apps", "game-client", "public", "assets", "weapons")
TMP = tempfile.mkdtemp(prefix="kit_")
SIZE = int(os.environ.get("SIZE", "1024"))
# the parts come in two files with a picture each: `kit`, and with SET=optics the magnifying sights and the closed reflex
SET = os.environ.get("SET", "kit")
RAD = math.radians
STEP = 0.6  # the parts stand this far apart while they are baked

# height of the line of sight above the foot of each iron sight (m); the client reads it from the `sight` empties
FLIP = 0.029
GHOST = 0.0205
BEAD = 0.017
NOTCH = 0.0095

PARTS = []
F = {}


def finishes(where):
    """Finishes of the family: hard-coated aluminium, blackened steel, moulded plastic, rubber, bare screws."""
    S = smart.Set(SET, SIZE)

    def label(name, text, part, at, size, side="+x", beyond=0.0, colour="#b9bcbd"):
        return dict(image=smart.stencil(os.path.join(TMP, name + ".png"), text, size=(512, max(48, int(512 * size[1] / size[0])))), at=at, size=size, side=side, beyond=beyond,
                    flip=1 if side == "+x" else -1, colour=colour, origin=(where[part] * STEP, 0, 0))

    marks = [] if SET != "kit" else [
        label("holo", "HALO", "holo", (0.0165, 0.0165), (0.020, 0.0058), beyond=0.0165),
        label("ranger", "RANGER  3x", "ranger", (-0.003, 0.0445), (0.030, 0.0058), beyond=0.0178),
        label("reflex", "PINPOINT", "reddot", (-0.0058, 0.0165), (0.0200, 0.0046), beyond=0.0146),
        label("lance", "LANCE-5", "laser", (0.0010, 0.0030), (0.0240, 0.0062), "-x", beyond=-0.0225),
        label("lance2", "VISIBLE LASER  DO NOT STARE INTO BEAM", "laser", (0.0010, -0.0050), (0.0330, 0.0030), "-x", beyond=-0.0225, colour="#d8a63a"),
        label("lance3", "LANCE-5", "laser_low", (0.0010, -0.0125), (0.0200, 0.0048), beyond=0.0120),
        dict(image=smart.stencil(os.path.join(TMP, "hush.png"), "HUSH-9", size=(512, 128)), at=(-0.054, -90), size=(0.0320, 0.0080), round=0.019, flip=-1, colour="#b9bcbd", origin=(where["suppressor"] * STEP, 0, 0)),
        dict(image=smart.stencil(os.path.join(TMP, "hush2.png"), "HUSH-9", size=(512, 128)), at=(-0.054, 90), size=(0.0320, 0.0080), round=0.019, flip=1, colour="#b9bcbd", origin=(where["suppressor"] * STEP, 0, 0)),
    ]
    small = dict(ao=0.010, fine=2.6)
    if SET == "optics2":
        marks = [
            label("latch", "LATCH  1-3x", "latch", (-0.0440, 0.0135), (0.0240, 0.0050), beyond=0.0168),
            label("ridge", "RIDGE  4x", "ridge", (-0.0100, 0.0300), (0.0240, 0.0050), beyond=0.0175),
            label("ember", "EMBER  THERMAL", "ember", (-0.0230, 0.0548), (0.0420, 0.0056), beyond=0.0225),
            label("owl", "OWL  NIGHT", "owl", (-0.0050, 0.0445), (0.0300, 0.0056), beyond=0.0235),
        ]
    if SET == "lamp":
        marks = [
            label("wick", "WICK-3", "lamp", (0.0010, -0.0030), (0.0200, 0.0052), "-x", beyond=-0.0205),
            label("wick_low", "WICK-3", "lamp_low", (0.0010, -0.0170), (0.0180, 0.0046), beyond=0.0090),
        ]
    if SET == "optics":
        marks = [
            label("porthole", "PORTHOLE", "closed", (0.0040, 0.0150), (0.0260, 0.0056), beyond=0.0158),
            label("skiff", "SKIFF  2x", "skiff", (-0.0030, 0.0445), (0.0240, 0.0052), beyond=0.0168),
            label("bastion", "BASTION  4x", "bastion", (-0.0040, 0.0400), (0.0400, 0.0066), beyond=0.0170),
            label("tideline", "TIDELINE  1-4x", "tideline", (0.0585, 0.0455), (0.0250, 0.0040), beyond=0.0190),
            label("meridian", "MERIDIAN  1-6x", "meridian", (0.0585, 0.0455), (0.0260, 0.0040), beyond=0.0190),
            label("pilot", "PILOT  1-8x", "pilot", (0.0585, 0.0455), (0.0240, 0.0040), beyond=0.0190),
            label("longwatch", "LONGWATCH  4-12x", "longwatch", (-0.0980, 0.0455), (0.0420, 0.0056), beyond=0.0215),
            label("horizon", "HORIZON  6-18x", "horizon", (-0.2200, 0.0500), (0.0560, 0.0072), beyond=0.0270),
        ]
    F.update(
        coat=S.finish("coat", "#1c1d1f", 0.50, 0.35, bare="#8e9195", bare_rough=0.33, wear=0.55, dirt=0.4, dust=0.05, bump=0.22, edge=0.0006, scratch=0.32, marks=marks, **small),
        steel=S.finish("steel", "#232427", 0.38, 0.85, bare="#9b9ea2", bare_rough=0.28, wear=0.5, dirt=0.45, dust=0.04, bump=0.2, edge=0.0005, scratch=0.4, marks=marks, **small),
        poly=S.finish("poly", "#161718", 0.72, 0.0, wear=0.3, dirt=0.5, dust=0.14, grain=0.09, bump=0.55, edge=0.0007, scratch=0.25, **small),
        rubber=S.finish("rubber", "#0f0f10", 0.92, 0.0, wear=0.12, dirt=0.3, dust=0.16, grain=0.08, bump=0.4, edge=0.0008, scratch=0.0, **small),
        hold=S.finish("hold", "#141515", 0.80, 0.0, wear=0.15, dirt=0.4, dust=0.14, grain=0.06, bump=0.3, edge=0.0007, scratch=0.1, stipple=(700, 0.0005), **small),
        screw=S.finish("screw", "#54575b", 0.33, 1.0, wear=0.4, dirt=0.75, dust=0.05, bump=0.15, edge=0.0004, scratch=0.5, **small),
        dark=S.finish("dark", "#060606", 0.95, 0.0, wear=0.0, dirt=0.0, dust=0.0, bump=0.1, edge=0.0003, scratch=0.0, **small),
    )
    return S


# ---------------------------------------------------------------------- shapes
def rrect(w, h, r, n=6):
    """Outline of a rounded rectangle around the origin."""
    r = max(1e-5, min(r, w / 2 - 1e-5, h / 2 - 1e-5))
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = RAD(a0 + 90 * i / n)
            out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out


def circle(r, n=48):
    return [(math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r) for i in range(n)]


def hollow(name, rings, z, material, parent, smooth=40):
    """A closed band through rings [(outline in x/z, y), ...]; the last joins the first: frames, rings, tubes."""
    bm = bmesh.new()
    lp = [[bm.verts.new((p[0], y, z + p[1])) for p in o] for o, y in rings]
    for a, b in zip(lp, lp[1:] + lp[:1]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    me.materials.append(material)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    fl._auto_smooth(o, smooth)
    return o


def frame(name, w, h, r, wall, y0, y1, z, material, parent, c=0.0005, ro=None):
    """The frame of a window w x h, `wall` thick, from y0 (front) to y1 (rear), edges broken by c."""
    ro = r + wall if ro is None else ro

    def o(d):
        return rrect(w + 2 * wall - 2 * d, h + 2 * wall - 2 * d, ro - d)

    def i(d):
        return rrect(w + 2 * d, h + 2 * d, r + d)
    return hollow(name, [(o(0), y0 + c), (o(0), y1 - c), (o(c), y1), (i(c), y1), (i(0), y1 - c), (i(0), y0 + c), (i(c), y0), (o(c), y0)], z, material, parent)


def ring(name, r, wall, y0, y1, z, material, parent, c=0.00035, n=56):
    return hollow(name, [(circle(r + wall, n), y0 + c), (circle(r + wall, n), y1 - c), (circle(r + wall - c, n), y1), (circle(r + c, n), y1), (circle(r, n), y1 - c), (circle(r, n), y0 + c), (circle(r + c, n), y0), (circle(r + wall - c, n), y0)], z, material, parent)


def turned(name, prof, z, material, parent, seg=48):
    """A tube turned on a lathe: closed profile [(y, r), ...]."""
    return hollow(name, [(circle(r, seg), y) for y, r in prof], z, material, parent, 35)


def slab(name, outline, y0, y1, material, parent, bevel=0.0006, z=0.0):
    """Outline in x/z, drawn out along y."""
    return plate(name, outline, y1 - y0, (0, (y0 + y1) / 2, z), material, parent, bevel, "XZ")


def side(name, outline, width, material, parent, bevel=0.0008, x=0.0):
    """Outline seen from the side (y/z), `width` across."""
    return plate(name, outline, width, (x, 0, 0), material, parent, bevel, "YZ")


def lens(name, outline, y, z, parent, material):
    """What one looks through: a flat pane; texture coordinates 0..1 from edge to edge, right and up for the eye behind it."""
    hw, hh = max(p[0] for p in outline), max(p[1] for p in outline)
    me = bpy.data.meshes.new(name)
    n = len(outline)
    me.from_pydata([(0, 0, 0)] + [(p[0], 0, p[1]) for p in outline], [], [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)])
    uv = me.uv_layers.new(name="UVMap")
    for lo in me.loops:
        v = me.vertices[lo.vertex_index].co
        uv.data[lo.index].uv = (0.5 - 0.5 * v.x / hw, 0.5 + 0.5 * v.z / hh)
    o = bpy.data.objects.new(name, me)
    me.materials.append(material)
    bpy.context.scene.collection.objects.link(o)
    o.location = (0, y, z)
    o.parent = parent
    return o


def dot(name, r, at, material, parent, n=14):
    """A lit dot facing the eye."""
    o = fl.cyl(name, r, 0.0003, at, material, parent=parent, verts=n)
    return o


def knob(name, r, depth, at, axis, material, parent, ribs=18, cap=0.0006):
    """A small wheel with a milled rim."""
    seg = ribs * 4
    return rev(name, [(-depth / 2, r - cap), (-depth / 2 + cap, r), (depth / 2 - cap, r), (depth / 2, r - cap)], at, material, seg, parent, axis, shape=lambda a: 1 - 0.045 * (math.cos(a * ribs) > 0.1))


def screw(name, r, at, axis, parent, sgn=1, depth=0.0016):
    """Cap screw with a hexagon socket."""
    h = rev(name, [(-depth / 2, r - 0.0003), (-depth / 2 + 0.0003, r), (depth / 2 - 0.0004, r), (depth / 2, r - 0.0004)], at, F["screw"], 20, parent, axis)
    off = {"X": (sgn * depth * 0.5, 0, 0), "Y": (0, sgn * depth * 0.5, 0), "Z": (0, 0, sgn * depth * 0.5)}[axis]
    s = fl.cyl(name + "_s", r * 0.52, 0.0003, tuple(a + b for a, b in zip(at, off)), F["dark"], axis=axis, verts=6, parent=parent, smooth=False)
    return [h, s]


def clamp(parent, y0, y1, h, material=None, screws=1, thumb=False):
    """Foot that grips a rail: jaws on both sides, screws on the right."""
    o = [(-0.0118, -0.0030), (-0.0136, -0.0006), (-0.0136, 0.0014), (-0.0116, 0.0042), (-0.0106, h), (0.0106, h), (0.0116, 0.0042), (0.0136, 0.0014), (0.0136, -0.0006), (0.0118, -0.0030)]
    out = [slab("foot", o, y0, y1, material or F["coat"], parent, 0.0005)]
    for i in range(screws):
        y = (y0 + y1) / 2 + (i - (screws - 1) / 2) * (y1 - y0) * 0.56
        if thumb:
            out.append(knob(f"nut{i}", 0.0062, 0.0058, (-0.0162, y, 0.0006), "X", F["steel"], parent, 14))
        else:
            out += screw(f"bolt{i}", 0.0029, (-0.0142, y, 0.0004), "X", parent, -1, 0.0022)
    return out


# ---------------------------------------------------------------------- parts
def part(name):
    r = fl.empty("a_" + name)
    PARTS.append(r)
    return r


def reflex(name, z, low=False):
    """Open reflex sight: one thin window over a flat housing. `low`: on a pistol slide, without the riser."""
    r = part(name)
    w, h, y0, y1 = (0.0300, 0.0232, -0.0190, -0.0105) if low else (0.0312, 0.0252, -0.0190, -0.0098)
    lo = z - h / 2 - 0.0022
    frame("window", w, h, 0.0052, 0.0021, y0, y1, z, F["coat"], r)
    # the housing starts below the glass and falls away towards the eye
    base = 0.0 if low else 0.0118
    side("housing", [(y0 + 0.0002, base), (0.0225, base), (0.0225, lo - (0.0030 if low else 0.0062)), (0.0170, lo - (0.0012 if low else 0.0024)), (-0.0065, lo + 0.0014), (y0 + 0.0002, lo + 0.0014)], w + 0.0010, F["coat"], r, 0.0011)
    # cheeks brace the frame
    for sx in (-1, 1):
        side(f"cheek{sx}", [(y1 - 0.0010, lo), (0.0035, lo), (y1 - 0.0010, lo + 0.0125)], 0.0020, F["coat"], r, 0.0004, sx * (w / 2 + 0.0002))
    if not low:
        side("riser", [(-0.0170, 0.0062), (0.0190, 0.0062), (0.0165, 0.0124), (-0.0150, 0.0124)], 0.0205, F["coat"], r, 0.0010)
        clamp(r, -0.0185, 0.0205, 0.0072, screws=2)
    # emitter under a small hood, battery cap on the right, buttons on the left, screws
    ye, ze = 0.0085, lo - 0.0004
    fl.box("emitter", (0.0085, 0.0072, 0.0026), (0, ye, ze + 0.0004), F["coat"], 0.0005, r)
    fl.box("emitter_eye", (0.0046, 0.0008, 0.0012), (0, ye - 0.0036, ze + 0.0009), F["dark"], 0, r)
    zs = (base + lo) / 2 + (0.0004 if low else 0.0010)
    rb = 0.0034 if low else 0.0050
    rev("battery", [(-0.0008, rb), (0.0004, rb), (0.0009, rb - 0.0005)], (-(w / 2 + 0.0010), 0.0040, zs), F["steel"], 28, r, "X")
    fl.box("coin", (0.0004, rb * 1.3, 0.0009), (-(w / 2 + 0.0019), 0.0040, zs), F["dark"], 0, r)
    for i, y in enumerate((0.0090, 0.0162)):
        fl.box(f"button{i}", (0.0016, 0.0056, 0.0034), (w / 2 + 0.0008, y, zs), F["rubber"], 0.0007, r, segments=2)
    for sx in (-1, 1):
        screw(f"cap{sx}", 0.0015, (sx * (w / 2 - 0.0032), 0.0185, lo - (0.0022 if low else 0.0042)), "Z", r, 1, 0.0014)
    lens("lens", rrect(w + 0.0008, h + 0.0008, 0.0056), (y0 + y1) / 2 - 0.0008, z, r, F["lens"])
    fl.empty("sight", (0, (y0 + y1) / 2 - 0.0008, z), r)


def holo():
    """Wide window under a strong hood."""
    r = part("holo")
    z, w, h, y0, y1 = 0.0425, 0.0364, 0.0272, -0.0350, 0.0020
    frame("hood", w, h, 0.0036, 0.0024, y0, y1, z, F["coat"], r, 0.0006, ro=0.0076)
    # ribs over the roof
    for i in range(3):
        fl.box(f"rib{i}", (0.0200, 0.0024, 0.0010), (0, -0.0270 + i * 0.0080, z + h / 2 + 0.0026), F["coat"], 0.0003, r)
    lo = z - h / 2 - 0.0024
    side("body", [(y0 - 0.0012, 0.0066), (0.0390, 0.0066), (0.0405, 0.0085), (0.0405, 0.0205), (0.0362, lo + 0.0004), (0.0060, lo + 0.0012), (y0 - 0.0012, lo + 0.0012)], 0.0338, F["coat"], r, 0.0013)
    clamp(r, -0.0290, 0.0270, 0.0072, screws=0)
    # lever of the quick mount, battery tube across the front
    side("lever", [(-0.0150, -0.0010), (0.0160, -0.0010), (0.0205, 0.0035), (0.0160, 0.0062), (-0.0150, 0.0062)], 0.0030, F["steel"], r, 0.0006, -0.0150)
    screw("pivot", 0.0030, (-0.0168, -0.0100, 0.0026), "X", r, -1, 0.0018)
    fl.cyl("battery", 0.0084, 0.0330, (0, y0 - 0.0030, 0.0152), F["coat"], axis="X", verts=28, parent=r, bevel=0.0008)
    knob("battery_cap", 0.0082, 0.0052, (-0.0188, y0 - 0.0030, 0.0152), "X", F["steel"], r, 16)
    fl.box("battery_coin", (0.0004, 0.0100, 0.0011), (-0.0216, y0 - 0.0030, 0.0152), F["dark"], 0, r)
    # two buttons where the thumb finds them
    for sx in (-1, 1):
        fl.box(f"button{sx}", (0.0096, 0.0018, 0.0058), (sx * 0.0078, 0.0411, 0.0150), F["rubber"], 0.0008, r, segments=2)
        side(f"wing{sx}", [(-0.0320, lo + 0.0006), (0.0120, lo + 0.0006), (0.0010, lo + 0.0105), (-0.0320, lo + 0.0105)], 0.0016, F["coat"], r, 0.0004, sx * (w / 2 + 0.0030))
        for y in (-0.0260, 0.0300):
            screw(f"fix{sx}{y}", 0.0017, (sx * 0.0172, y, 0.0115), "X", r, sx, 0.0012)
    yl = y1 - 0.0068
    lens("lens", rrect(w + 0.0008, h + 0.0008, 0.0040), yl, z, r, F["lens"])
    fl.empty("sight", (0, yl, z), r)


def ranger():
    """Compact 3x prism scope with a wide, soft eyepiece."""
    r = part("ranger")
    z = 0.0425
    turned("tube", [(-0.0622, 0.0200), (-0.0606, 0.0215), (-0.0470, 0.0215), (-0.0438, 0.0192), (-0.0290, 0.0188), (-0.0270, 0.0178), (0.0215, 0.0174), (0.0300, 0.0174), (0.0306, 0.0184), (0.0440, 0.0184), (0.0440, 0.0161), (-0.0560, 0.0176), (-0.0622, 0.0180)], z, F["coat"], r)
    # prism housing: a block with broken corners, a cover plate held by four screws
    b, q = 0.0186, 0.0118
    slab("prism", [(-b, -q), (-b, q), (-q, b), (q, b), (b, q), (b, -q), (q, -b), (-q, -b)], -0.0290, 0.0225, F["coat"], r, 0.0010, z)
    fl.box("cover", (0.0012, 0.0400, 0.0165), (0.0184, -0.0032, z), F["coat"], 0.0005, r)
    for y in (-0.0205, 0.0140):
        for dz in (-0.0060, 0.0060):
            screw(f"cov{y}{dz}", 0.0012, (0.0192, y, z + dz), "X", r, 1, 0.0010)
    # focus ring and eyecup
    rev("focus", [(0.0310, 0.0186), (0.0318, 0.0196), (0.0424, 0.0196), (0.0432, 0.0186)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.03 * (math.cos(a * 24) > 0.1))
    turned("eyecup", [(0.0428, 0.0180), (0.0450, 0.0196), (0.0575, 0.0200), (0.0596, 0.0192), (0.0600, 0.0180), (0.0588, 0.0166), (0.0545, 0.0159), (0.0428, 0.0159)], z, F["rubber"], r)
    # elevation on top, windage on the right, both capped
    for nm, at, ax in (("up", (0, -0.0032, z + b + 0.0008), "Z"), ("wind", (-(b + 0.0008), -0.0032, z), "X")):
        d = 1 if ax == "Z" else -1
        rev(nm + "_foot", [(-0.0010, 0.0090), (0.0012, 0.0090), (0.0018, 0.0084)], at, F["coat"], 32, r, ax) if d > 0 else rev(nm + "_foot", [(-0.0018, 0.0084), (-0.0012, 0.0090), (0.0010, 0.0090)], at, F["coat"], 32, r, ax)
        cap = tuple(a + (d * 0.0055 if "XYZ"[i] == ax else 0) for i, a in enumerate(at))
        knob(nm + "_cap", 0.0078, 0.0078, cap, ax, F["steel"], r, 16)
        screw(nm + "_slot", 0.0036, tuple(a + (d * 0.0044 if "XYZ"[i] == ax else 0) for i, a in enumerate(cap)), ax, r, d, 0.0010)
    side("mount", [(-0.0290, 0.0062), (0.0270, 0.0062), (0.0270, 0.0105), (0.0205, z - 0.0165), (-0.0230, z - 0.0165), (-0.0290, 0.0105)], 0.0200, F["coat"], r, 0.0010)
    clamp(r, -0.0310, 0.0290, 0.0072, screws=2, thumb=True)
    ye = 0.0540
    lens("lens", circle(0.0162, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(0.0182, 40), -0.0572, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def long_scope():
    """The LR-50's own scope: long tube, large bell, two rings on a rail. It stands 45 mm over the action."""
    r = part("longscope")
    z, t = 0.0450, 0.0152
    turned("tube", [(-0.2520, 0.0262), (-0.2500, 0.0278), (-0.1760, 0.0278), (-0.1700, 0.0270), (-0.1330, t), (0.0860, t), (0.1020, 0.0196), (0.1700, 0.0212), (0.1712, 0.0206), (0.1712, 0.0196), (0.1600, 0.0190), (-0.2440, 0.0252), (-0.2520, 0.0254)], z, F["coat"], r, 56)
    turned("eyecup", [(0.1560, 0.0214), (0.1580, 0.0224), (0.1770, 0.0226), (0.1785, 0.0212), (0.1770, 0.0194), (0.1560, 0.0194)], z, F["rubber"], r, 56)
    rev("zoom", [(0.0980, 0.0196), (0.0990, 0.0216), (0.1150, 0.0220), (0.1160, 0.0206)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.03 * (math.cos(a * 24) > 0.1))
    side("saddle", [(-0.0420, z - 0.0185), (0.0060, z - 0.0185), (0.0060, z + 0.0185), (-0.0420, z + 0.0185)], 0.0370, F["coat"], r, 0.0050)
    for nm, at, ax, d in (("up", (0, -0.0180, z + 0.0190), "Z", 1), ("wind", (-0.0190, -0.0180, z), "X", -1), ("focus", (0.0190, -0.0180, z), "X", 1)):
        def off(k):
            return tuple(a + (d * k if "XYZ"[i] == ax else 0) for i, a in enumerate(at))
        knob(nm + "_low", 0.0128, 0.0050, off(0.0020), ax, F["coat"], r, 1)
        knob(nm + "_drum", 0.0118, 0.0120, off(0.0105), ax, F["steel"], r, 16)
        screw(nm + "_cap", 0.0046, off(0.0170), ax, r, d, 0.0012)
    # rail on the action, two split rings
    fl.box("rail", (0.0210, 0.1900, 0.0060), (0, -0.0150, 0.0010), F["coat"], 0.0006, r)
    for i in range(18):
        fl.box(f"tooth{i}", (0.0220, 0.0054, 0.0030), (0, -0.1050 + i * 0.0106, 0.0050), F["coat"], 0.0004, r)
    for i, y in enumerate((-0.0900, 0.0520)):
        ring(f"ring{i}", t - 0.0002, 0.0034, y - 0.0090, y + 0.0090, z, F["coat"], r, 0.0007, 40)
        slab(f"post{i}", [(-0.0120, 0.0030), (-0.0136, 0.0060), (-0.0095, 0.0120), (-0.0075, z - t), (0.0075, z - t), (0.0095, 0.0120), (0.0136, 0.0060), (0.0120, 0.0030)], y - 0.0090, y + 0.0090, F["coat"], r, 0.0007)
        for sx in (-1, 1):
            fl.box(f"ear{i}{sx}", (0.0060, 0.0180, 0.0070), (sx * (t + 0.0046), y, z), F["coat"], 0.0008, r)
            for dy in (-0.0050, 0.0050):
                screw(f"rs{i}{sx}{dy}", 0.0019, (sx * (t + 0.0050), y + dy, z + 0.0042), "Z", r, 1, 0.0016)
    ye = 0.1700
    lens("lens", circle(0.0197, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(0.0256, 44), -0.2460, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def closed():
    """Enclosed reflex: the same dot, but glass at both ends and the light in between, sealed against rain and dirt."""
    r = part("closed")
    z, w, h, y0, y1 = 0.0400, 0.0282, 0.0232, -0.0270, 0.0230
    frame("tunnel", w, h, 0.0056, 0.0026, y0, y1, z, F["coat"], r, 0.0007, 0.0078)
    for nm, a, b in (("lip_front", y0 - 0.0016, y0 + 0.0040), ("lip_rear", y1 - 0.0040, y1 + 0.0012)):
        frame(nm, w + 0.0008, h + 0.0008, 0.0058, 0.0032, a, b, z, F["rubber"], r, 0.0005, 0.0084)
    lo = z - h / 2 - 0.0026
    side("body", [(y0 + 0.0030, 0.0062), (y1 - 0.0020, 0.0062), (y1 - 0.0020, lo + 0.0010), (y0 + 0.0030, lo + 0.0010)], 0.0300, F["coat"], r, 0.0012)
    clamp(r, -0.0215, 0.0195, 0.0072, screws=2)
    # battery under a cap on the right, two buttons on the left, a rib over the roof
    knob("battery", 0.0080, 0.0034, (-0.0162, -0.0080, 0.0165), "X", F["steel"], r, 16)
    fl.box("coin", (0.0004, 0.0100, 0.0011), (-0.0181, -0.0080, 0.0165), F["dark"], 0, r)
    for i, y in enumerate((-0.0140, -0.0050)):
        fl.box(f"button{i}", (0.0018, 0.0066, 0.0046), (0.0156, y, 0.0160), F["rubber"], 0.0008, r, segments=2)
    for sx in (-1, 1):
        for y in (-0.0190, 0.0140):
            screw(f"cap{sx}{y}", 0.0014, (sx * 0.0100, y, z + h / 2 + 0.0026), "Z", r, 1, 0.0010)
    fl.box("rib", (0.0100, 0.0320, 0.0012), (0, -0.0020, z + h / 2 + 0.0028), F["coat"], 0.0005, r)
    fl.box("eye", (0.0040, 0.0010, 0.0012), (0, 0.0060, z - h / 2 + 0.0006), F["dark"], 0, r)
    ye = y1 - 0.0030
    lens("lens", rrect(w + 0.0008, h + 0.0008, 0.0058), ye, z, r, F["lens"])
    fl.empty("sight", (0, ye, z), r)


def turret(parent, nm, at, ax, d, rad=0.0092, high=0.0095, open_=False):
    """A turret: foot, drum (milled all around where it is turned by hand), cap with a slot."""
    def off(k):
        return tuple(a + (d * k if "XYZ"[i] == ax else 0) for i, a in enumerate(at))
    knob(nm + "_foot", rad + 0.0010, 0.0034, off(0.0010), ax, F["coat"], parent, 1)
    knob(nm + "_drum", rad, high, off(0.0027 + high / 2), ax, F["steel"], parent, 18 if open_ else 12)
    screw(nm + "_slot", rad * 0.42, off(0.0029 + high), ax, parent, d, 0.0010)


def skiff():
    """Light 2x prism: hardly longer than a reflex sight."""
    r = part("skiff")
    z = 0.0425
    turned("tube", [(-0.0440, 0.0184), (-0.0426, 0.0198), (-0.0330, 0.0198), (-0.0300, 0.0182), (0.0260, 0.0180), (0.0270, 0.0186), (0.0360, 0.0186), (0.0360, 0.0162), (-0.0400, 0.0166), (-0.0440, 0.0170)], z, F["coat"], r)
    b, q = 0.0178, 0.0112
    slab("prism", [(-b, -q), (-b, q), (-q, b), (q, b), (b, q), (b, -q), (q, -b), (-q, -b)], -0.0210, 0.0180, F["coat"], r, 0.0010, z)
    rev("focus", [(0.0230, 0.0180), (0.0236, 0.0192), (0.0316, 0.0192), (0.0322, 0.0180)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.03 * (math.cos(a * 24) > 0.1))
    turned("eyecup", [(0.0348, 0.0180), (0.0366, 0.0194), (0.0450, 0.0198), (0.0466, 0.0190), (0.0470, 0.0178), (0.0458, 0.0166), (0.0420, 0.0160), (0.0348, 0.0160)], z, F["rubber"], r)
    turret(r, "up", (0, -0.0020, z + b), "Z", 1, 0.0070, 0.0050)
    turret(r, "wind", (-b, -0.0020, z), "X", -1, 0.0070, 0.0050)
    side("mount", [(-0.0210, 0.0062), (0.0210, 0.0062), (0.0210, 0.0105), (0.0165, z - 0.0158), (-0.0170, z - 0.0158), (-0.0210, 0.0105)], 0.0190, F["coat"], r, 0.0010)
    clamp(r, -0.0225, 0.0225, 0.0072, screws=2)
    ye = 0.0415
    lens("lens", circle(0.0162, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(0.0172, 40), -0.0400, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def bastion():
    """Fixed 4x: one forged housing from the wide front lens down to the eye, a light rod along the spine."""
    r = part("bastion")
    z = 0.0410
    turned("tube", [(-0.0860, 0.0218), (-0.0842, 0.0234), (-0.0660, 0.0234), (-0.0560, 0.0214), (-0.0250, 0.0182), (0.0220, 0.0172), (0.0310, 0.0178), (0.0480, 0.0190), (0.0480, 0.0164), (0.0200, 0.0160), (-0.0800, 0.0206), (-0.0860, 0.0208)], z, F["coat"], r, 56)
    b, q = 0.0186, 0.0120
    slab("prism", [(-b, -q), (-b, q), (-q, b), (q, b), (b, q), (b, -q), (q, -b), (-q, -b)], -0.0330, 0.0230, F["coat"], r, 0.0016, z)
    # the rod that lights the mark by day
    fl.box("spine", (0.0086, 0.0480, 0.0050), (0, -0.0560, z + 0.0225), F["coat"], 0.0012, r)
    fl.box("rod", (0.0032, 0.0380, 0.0014), (0, -0.0560, z + 0.0252), F["dark"], 0.0004, r)
    turned("eyecup", [(0.0440, 0.0186), (0.0460, 0.0204), (0.0610, 0.0210), (0.0634, 0.0200), (0.0640, 0.0186), (0.0626, 0.0170), (0.0580, 0.0163), (0.0440, 0.0163)], z, F["rubber"], r)
    turret(r, "up", (0, -0.0040, z + b), "Z", 1, 0.0078, 0.0066)
    turret(r, "wind", (-b, -0.0040, z), "X", -1, 0.0078, 0.0066)
    side("mount", [(-0.0420, 0.0062), (0.0300, 0.0062), (0.0300, 0.0110), (0.0215, z - 0.0165), (-0.0320, z - 0.0165), (-0.0420, 0.0110)], 0.0200, F["coat"], r, 0.0014)
    clamp(r, -0.0420, 0.0310, 0.0072, screws=2, thumb=True)
    ye = 0.0575
    lens("lens", circle(0.0166, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(0.0212, 44), -0.0815, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def variable(name, front, bell, t=0.0152, height=0.0445, rear=0.0900, drums=False):
    """A sight whose magnification is turned: straight tube, thick eyepiece with the ring in front of it, on a one-piece mount that
    reaches forward. `front`: where it ends, `bell`: how wide it is there."""
    r = part(name)
    z = height
    flare = 0.0200 + (bell - t) * 1.2
    turned("tube", [(front, bell - 0.0014), (front + 0.0016, bell), (front + 0.0330, bell), (front + 0.0330 + flare * 0.6, t), (0.0330, t), (0.0440, 0.0192), (rear - 0.0040, 0.0204), (rear - 0.0030, 0.0198), (rear - 0.0030, 0.0190),
                    (rear - 0.0140, 0.0184), (front + 0.0060, bell - 0.0028), (front, bell - 0.0026)], z, F["coat"], r, 56)
    rev("zoom", [(0.0350, 0.0186), (0.0360, 0.0206), (0.0470, 0.0210), (0.0480, 0.0196)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.035 * (math.cos(a * 24) > 0.1))
    # the lever one turns it with
    fl.box("lever", (0.0050, 0.0076, 0.0110), (0.0128, 0.0416, z + 0.0212), F["steel"], 0.0012, r)
    turned("eyecup", [(rear - 0.0140, 0.0202), (rear - 0.0120, 0.0216), (rear + 0.0010, 0.0218), (rear + 0.0024, 0.0206), (rear + 0.0010, 0.0190), (rear - 0.0140, 0.0190)], z, F["rubber"], r, 56)
    side("saddle", [(-0.0200, z - 0.0174), (0.0130, z - 0.0174), (0.0130, z + 0.0174), (-0.0200, z + 0.0174)], 0.0348, F["coat"], r, 0.0046)
    for nm, at, ax, d in (("up", (0, -0.0035, z + 0.0172), "Z", 1), ("wind", (-0.0172, -0.0035, z), "X", -1)) + ((("focus", (0.0172, -0.0035, z), "X", 1),) if drums else ()):
        turret(r, nm, at, ax, d, 0.0108 if drums else 0.0088, 0.0118 if drums else 0.0070, drums)
    # one-piece mount: foot on the rail, two split rings
    back, fwd = 0.0250, -0.0560
    side("mount", [(-0.0560, 0.0062), (0.0230, 0.0062), (0.0330, z - t - 0.0050), (0.0330, z - t + 0.0010), (-0.0660, z - t + 0.0010), (-0.0660, z - t - 0.0050)], 0.0170, F["coat"], r, 0.0012)
    clamp(r, -0.0540, 0.0220, 0.0072, screws=2)
    for i, y in enumerate((fwd, back)):
        ring(f"ring{i}", t - 0.0002, 0.0032, y - 0.0080, y + 0.0080, z, F["coat"], r, 0.0007, 40)
        for sx in (-1, 1):
            fl.box(f"ear{i}{sx}", (0.0056, 0.0160, 0.0064), (sx * (t + 0.0044), y, z), F["coat"], 0.0008, r)
            for dy in (-0.0045, 0.0045):
                screw(f"rs{i}{sx}{dy}", 0.0017, (sx * (t + 0.0048), y + dy, z + 0.0038), "Z", r, 1, 0.0014)
    ye = rear - 0.0040
    lens("lens", circle(0.0192, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(bell - 0.0024, 44), front + 0.0050, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def horizon():
    """6-18x for the LR-50, on the rail its own scope stands on: longer, a wider bell under a sunshade, high open drums."""
    r = part("horizon")
    z, t, b = 0.0500, 0.0170, 0.0312
    turned("tube", [(-0.3100, b - 0.0012), (-0.3080, b), (-0.1900, b), (-0.1820, b - 0.0012), (-0.1330, t), (0.0800, t), (0.0960, 0.0204), (0.1700, 0.0216), (0.1712, 0.0210), (0.1712, 0.0198), (0.1600, 0.0192), (-0.2900, b - 0.0028), (-0.3100, b - 0.0024)], z, F["coat"], r, 64)
    for y in (-0.2560, -0.1990):
        turned(f"band{y}", [(y, b - 0.0004), (y + 0.0008, b + 0.0008), (y + 0.0042, b + 0.0008), (y + 0.0050, b - 0.0004)], z, F["steel"], r, 64)
    turned("eyecup", [(0.1560, 0.0218), (0.1580, 0.0228), (0.1770, 0.0230), (0.1785, 0.0216), (0.1770, 0.0196), (0.1560, 0.0196)], z, F["rubber"], r, 56)
    rev("zoom", [(0.0900, 0.0202), (0.0910, 0.0224), (0.1080, 0.0228), (0.1090, 0.0214)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.035 * (math.cos(a * 24) > 0.1))
    fl.box("lever", (0.0050, 0.0080, 0.0120), (0.0136, 0.0990, z + 0.0230), F["steel"], 0.0012, r)
    side("saddle", [(-0.0440, z - 0.0200), (0.0080, z - 0.0200), (0.0080, z + 0.0200), (-0.0440, z + 0.0200)], 0.0400, F["coat"], r, 0.0054)
    for nm, at, ax, d in (("up", (0, -0.0180, z + 0.0200), "Z", 1), ("wind", (-0.0200, -0.0180, z), "X", -1), ("focus", (0.0200, -0.0180, z), "X", 1)):
        turret(r, nm, at, ax, d, 0.0136, 0.0160 if nm == "up" else 0.0120, True)
    fl.box("rail", (0.0210, 0.1900, 0.0060), (0, -0.0150, 0.0010), F["coat"], 0.0006, r)
    for i in range(18):
        fl.box(f"tooth{i}", (0.0220, 0.0054, 0.0030), (0, -0.1050 + i * 0.0106, 0.0050), F["coat"], 0.0004, r)
    for i, y in enumerate((-0.0900, 0.0520)):
        ring(f"ring{i}", t - 0.0002, 0.0036, y - 0.0100, y + 0.0100, z, F["coat"], r, 0.0007, 40)
        slab(f"post{i}", [(-0.0120, 0.0030), (-0.0136, 0.0060), (-0.0100, 0.0130), (-0.0080, z - t), (0.0080, z - t), (0.0100, 0.0130), (0.0136, 0.0060), (0.0120, 0.0030)], y - 0.0100, y + 0.0100, F["coat"], r, 0.0007)
        for sx in (-1, 1):
            fl.box(f"ear{i}{sx}", (0.0062, 0.0200, 0.0074), (sx * (t + 0.0048), y, z), F["coat"], 0.0008, r)
            for dy in (-0.0055, 0.0055):
                screw(f"rs{i}{sx}{dy}", 0.0020, (sx * (t + 0.0052), y + dy, z + 0.0044), "Z", r, 1, 0.0016)
    ye = 0.1700
    lens("lens", circle(0.0199, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(b - 0.0022, 44), -0.2920, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def flip_rear(name, folded):
    """Rear sight on a rail: a thin ring on a slim arm. Folded it lies flat along the rail."""
    r = part(name)
    clamp(r, -0.0125, 0.0125, 0.0080)
    for sx in (-1, 1):
        side(f"lug{sx}", [(-0.0055, 0.0072), (0.0055, 0.0072), (0.0048, 0.0128), (0.0020, 0.0148), (-0.0020, 0.0148), (-0.0048, 0.0128)], 0.0026, F["coat"], r, 0.0004, sx * 0.0083)
    fl.cyl("pin", 0.0016, 0.0205, (0, 0, 0.0115), F["screw"], axis="X", verts=14, parent=r)
    a = fl.empty("arm", (0, 0, 0.0115), r)
    H = FLIP - 0.0115
    slab("leaf", [(-0.0066, -0.0032), (-0.0066, 0.0024), (-0.0046, 0.0068), (-0.0052, H - 0.0082), (0.0052, H - 0.0082), (0.0046, 0.0068), (0.0066, 0.0024), (0.0066, -0.0032)], -0.0018, 0.0018, F["steel"], a, 0.0004)
    ring("eye", 0.0090, 0.0017, -0.0017, 0.0017, H, F["steel"], a)
    knob("windage", 0.0040, 0.0050, (-0.0124, 0, 0.0115), "X", F["steel"], r, 12)
    if folded:
        a.rotation_euler = (RAD(90), 0, 0)
    fl.empty("sight", (0, 0, FLIP), r)


def flip_front(name, folded):
    """Front sight on a rail: a slim post with a lit tip between two ears. They are open above it: what is over the post stays free."""
    r = part(name)
    clamp(r, -0.0115, 0.0115, 0.0080)
    for sx in (-1, 1):
        side(f"lug{sx}", [(-0.0055, 0.0072), (0.0055, 0.0072), (0.0048, 0.0128), (0.0020, 0.0148), (-0.0020, 0.0148), (-0.0048, 0.0128)], 0.0026, F["coat"], r, 0.0004, sx * 0.0083)
    fl.cyl("pin", 0.0016, 0.0205, (0, 0, 0.0115), F["screw"], axis="X", verts=14, parent=r)
    a = fl.empty("arm", (0, 0, 0.0115), r)
    H = FLIP - 0.0115
    slab("leaf", [(-0.0066, -0.0032), (-0.0066, 0.0026), (-0.0050, 0.0050), (-0.0044, H - 0.0100), (0.0044, H - 0.0100), (0.0050, 0.0050), (0.0066, 0.0026), (0.0066, -0.0032)], -0.0028, 0.0028, F["steel"], a, 0.0005)
    ears = [(math.cos(RAD(d)) * 0.0118, math.sin(RAD(d)) * 0.0118) for d in range(-208, 29, 6)]
    slab("guard", ears + [(x * 0.0105 / 0.0118, z * 0.0105 / 0.0118) for x, z in reversed(ears)], -0.0042, 0.0042, F["steel"], a, 0.0003, H)
    fl.cyl("post_foot", 0.0021, 0.0048, (0, 0, H - 0.0085), F["steel"], axis="Z", verts=14, parent=a)
    slab("post", [(-0.0014, -0.0068), (-0.0011, -0.0010), (-0.0011, 0.0), (0.0011, 0.0), (0.0011, -0.0010), (0.0014, -0.0068)], -0.0011, 0.0011, F["steel"], a, 0.00015, H)
    dot("tip", 0.00075, (0, 0.0012, H - 0.0014), F["front"], a)
    if folded:
        a.rotation_euler = (RAD(-90), 0, 0)
    fl.empty("sight", (0, 0, FLIP), r)


def ghost_rear(name, folded):
    """Ghost ring for the shotgun; with an optic on the receiver only its foot stays."""
    r = part(name)
    slab("foot", [(-0.0105, -0.0010), (-0.0105, 0.0036), (-0.0090, 0.0052), (0.0090, 0.0052), (0.0105, 0.0036), (0.0105, -0.0010)], -0.0160, 0.0160, F["coat"], r, 0.0006)
    for y in (-0.0105, 0.0105):
        screw(f"fix{y}", 0.0019, (0, y, 0.0056), "Z", r, 1, 0.0014)
    if not folded:
        slab("leaf", [(-0.0070, 0.0045), (-0.0048, 0.0085), (-0.0046, GHOST - 0.0098), (0.0046, GHOST - 0.0098), (0.0048, 0.0085), (0.0070, 0.0045)], -0.0019, 0.0019, F["steel"], r, 0.0004)
        ring("eye", 0.0088, 0.0018, -0.0018, 0.0018, GHOST, F["steel"], r)
        knob("windage", 0.0034, 0.0044, (-0.0092, 0, 0.0072), "X", F["steel"], r, 12)
    fl.empty("sight", (0, 0, GHOST), r)


def bead_front():
    """Ramp with a blade and a bright bead, for a barrel rib."""
    r = part("bead_front")
    side("ramp", [(-0.0200, -0.0006), (0.0180, -0.0006), (0.0180, 0.0020), (0.0044, 0.0092), (0.0044, BEAD), (-0.0012, BEAD), (-0.0200, 0.0020)], 0.0030, F["steel"], r, 0.0003)
    side("shoe", [(-0.0215, -0.0010), (0.0195, -0.0010), (0.0195, 0.0014), (-0.0215, 0.0014)], 0.0074, F["steel"], r, 0.0005)
    dot("bead", 0.00125, (0, 0.0045, BEAD - 0.0017), F["front"], r, 18)
    fl.empty("sight", (0, 0, BEAD), r)


def notch_rear():
    """Pistol rear sight: a wide notch, a dot on each side."""
    r = part("notch_rear")
    H, g = NOTCH, 0.0031
    slab("blade", [(-0.0112, -0.0006), (-0.0112, 0.0072), (-0.0092, H), (-g, H), (-g, H - 0.0052), (g, H - 0.0052), (g, H), (0.0092, H), (0.0112, 0.0072), (0.0112, -0.0006)], -0.0042, 0.0034, F["steel"], r, 0.0003)
    side("ramp", [(-0.0110, -0.0006), (-0.0030, -0.0006), (-0.0030, 0.0040), (-0.0110, 0.0010)], 0.0190, F["steel"], r, 0.0004)
    for sx in (-1, 1):
        dot(f"dot{sx}", 0.00095, (sx * 0.0061, 0.0035, H - 0.0024), F["rear"], r, 18)
    fl.empty("sight", (0, 0, H), r)


def post_front():
    """Pistol front sight."""
    r = part("post_front")
    H = NOTCH
    side("post", [(-0.0085, -0.0006), (0.0045, -0.0006), (0.0045, H), (0.0004, H), (-0.0085, 0.0024)], 0.0034, F["steel"], r, 0.0002)
    side("shoe", [(-0.0095, -0.0006), (0.0055, -0.0006), (0.0055, 0.0012), (-0.0095, 0.0012)], 0.0070, F["steel"], r, 0.0004)
    dot("dot", 0.00115, (0, 0.0046, H - 0.0024), F["front"], r, 18)
    fl.empty("sight", (0, 0, H), r)


def suppressor():
    """Straight can, slim enough to stay under every line of sight."""
    r = part("suppressor")
    R = 0.0188

    def flats(a):
        return 1 - 0.035 * (math.cos(a * 12) > 0.2)
    rev("collar", [(0.0030, 0.0112), (0.0018, 0.0128), (-0.0130, 0.0128), (-0.0140, 0.0136)], (0, 0, 0), F["steel"], 72, r, "Y", (True, False), flats)
    p = [(-0.0138, 0.0120), (-0.0140, 0.0142), (-0.0190, 0.0182), (-0.0204, R)]
    for y in (-0.0290, -0.1430):
        p += [(y, R), (y - 0.0005, R - 0.0008), (y - 0.0022, R - 0.0008), (y - 0.0027, R)]
    p += [(-0.1600, R), (-0.1625, R - 0.0014), (-0.1680, R - 0.0024), (-0.1690, R - 0.0036), (-0.1690, 0.0072), (-0.1674, 0.0062), (-0.1580, 0.0058)]
    rev("can", p, (0, 0, 0), F["steel"], 56, r)
    fl.cyl("bore", 0.0058, 0.0006, (0, -0.1584, 0), F["dark"], parent=r, verts=20)
    for i in range(6):
        a = RAD(60 * i + 30)
        fl.cyl(f"pin{i}", 0.0014, 0.0006, (math.cos(a) * 0.0112, -0.1690, math.sin(a) * 0.0112), F["dark"], parent=r, verts=10)
    fl.empty("muzzle", (0, -0.1720, 0), r)


def compensator():
    """Square block with ports to both sides and up."""
    r = part("comp")
    q = 0.0124
    b = slab("body", [(-q, -q + 0.004), (-q, q - 0.004), (-q + 0.004, q), (q - 0.004, q), (q, q - 0.004), (q, -q + 0.004), (q - 0.004, -q), (-q + 0.004, -q)], -0.0600, -0.0040, F["steel"], r, 0.0007)
    tools = [fl.cyl("t_bore", 0.0068, 0.0560, (0, -0.0400, 0), F["dark"], verts=24)]
    for i in range(3):
        tools.append(fl.box(f"t_port{i}", (0.0400, 0.0072, 0.0118), (0, -0.0185 - i * 0.0132, 0.0010), F["dark"], 0.0012, rot=(0, 0, 0)))
        tools.append(fl.cyl(f"t_top{i}", 0.0019, 0.0200, (0, -0.0185 - i * 0.0132, 0.0110), F["dark"], axis="Z", verts=14))
    cut(b, tools)
    rev("nut", [(0.0020, 0.0106), (0.0008, 0.0120), (-0.0036, 0.0120), (-0.0048, 0.0112)], (0, 0, 0), F["steel"], 60, r, shape=lambda a: 1 - 0.04 * (math.cos(a * 10) > 0.1))
    fl.empty("muzzle", (0, -0.0620, 0), r)


def flash_hider():
    """Four open prongs."""
    r = part("flash")
    b = turned("body", [(0.0010, 0.0104), (-0.0002, 0.0114), (-0.0110, 0.0114), (-0.0118, 0.0106), (-0.0148, 0.0106), (-0.0156, 0.0114), (-0.0500, 0.0108), (-0.0510, 0.0100), (-0.0510, 0.0082), (-0.0180, 0.0064), (0.0010, 0.0064)], 0, F["steel"], r, 48)
    tools = []
    for i in range(2):
        tools.append(fl.box(f"t{i}", (0.0052, 0.0440, 0.0400), (0, -0.0420, 0), F["dark"], 0.0, rot=(0, RAD(45 + 90 * i), 0)))
    cut(b, tools)
    fl.cyl("bore", 0.0066, 0.0006, (0, -0.0180, 0), F["dark"], parent=r, verts=20)
    fl.empty("muzzle", (0, -0.0530, 0), r)


def pull_loop():
    """Rubber loop under a magazine: a finger through it and the magazine is out. Its foot is the underside of the magazine."""
    r = part("pull")
    slab("shoe", rrect(0.0250, 0.0066, 0.0020), -0.0110, 0.0110, F["rubber"], r, 0.0008, z=-0.0020)
    hollow("loop", [(rrect(0.0200 - 2 * d, 0.0250 - 2 * d, 0.0085 - d), y) for y, d in ((-0.0056, 0), (0.0056, 0), (0.0064, 0.0008))] + [(rrect(0.0132 + 2 * d, 0.0182 + 2 * d, 0.0055 + d), y) for y, d in ((0.0064, 0.0008), (0.0056, 0), (-0.0056, 0), (-0.0064, 0.0008))] + [(rrect(0.0184, 0.0234, 0.0077), -0.0064)], -0.0160, F["rubber"], r)


def turned_over(r, roll):
    """What hangs from a rail is built standing on it, then turned about the barrel: 180 = below, -90 = on the game's right."""
    e = fl.empty("arm", (0, 0, 0), r)
    e.rotation_euler = (0, RAD(roll), 0)
    return e


def under(r, *objs):
    for o in objs:
        o.parent = r


def vertical_grip():
    """A short handle: a hand's breadth, a swell for each finger, a cap that screws off."""
    r = part("vgrip")
    clamp(turned_over(r, 180), -0.0215, 0.0190, 0.0088, screws=2)
    g = gun.grip
    under(r, g("shoulder", (0.0012, -0.0060), (0.0010, -0.0215), [(0.0, 0.0244, 0.0196, 0.0186), (0.35, 0.0262, 0.0190, 0.0182), (0.72, 0.0276, 0.0172, 0.0172), (1.0, 0.0280, 0.0160, 0.0166)], F["poly"], 28, (0.0010, 0.0008), 3.0),
          g("handle", (0.0010, -0.0205), (-0.0032, -0.0890), [
              (0.00, 0.0268, 0.0150, 0.0156), (0.10, 0.0276, 0.0152, 0.0160), (0.20, 0.0284, 0.0166, 0.0164), (0.32, 0.0279, 0.0151, 0.0166), (0.45, 0.0286, 0.0168, 0.0168), (0.57, 0.0281, 0.0153, 0.0168), (0.70, 0.0288, 0.0170, 0.0168),
              (0.84, 0.0283, 0.0156, 0.0166), (0.94, 0.0291, 0.0168, 0.0170), (1.00, 0.0294, 0.0172, 0.0172)], F["hold"], 28, (0, 0.0008), 2.5),
          g("cap", (-0.0031, -0.0882), (-0.0036, -0.0968), [(0.0, 0.0302, 0.0178, 0.0178), (1.0, 0.0302, 0.0178, 0.0178)], F["coat"], 32, (0.0008, 0.0016), 2.3))
    fl.box("coin", (0.0150, 0.0016, 0.0006), (0, 0.0036, -0.0968), F["dark"], 0, r)


def angled_grip():
    """A wedge for the palm: the hand lies along it, the thumb over the barrel."""
    r = part("agrip")
    clamp(turned_over(r, 180), -0.0400, 0.0360, 0.0072, screws=2)
    body = [(0.0420, -0.0062, 0.002), (0.0470, -0.0140, 0.004), (0.0385, -0.0395, 0.008), (0.0235, -0.0425, 0.010), (0.0000, -0.0262, 0.018), (-0.0360, -0.0170, 0.012), (-0.0420, -0.0062, 0.003)]
    hole = [(0.0325, -0.0172, 0.003), (0.0315, -0.0290, 0.005), (0.0225, -0.0310, 0.005), (0.0085, -0.0172, 0.004)]
    under(r, gun.chamfer(gun.slab("wedge", body, 0.0276, F["hold"], holes=[hole], bevel=0.0042, seg=3), 0.0005, 62),
          gun.slab("sole", [(0.0425, -0.0050, 0.002), (0.0425, -0.0092, 0.001), (-0.0400, -0.0092, 0.001), (-0.0400, -0.0050, 0.002)], 0.0250, F["poly"], bevel=0.0010, seg=1),
          gun.pin(-0.0112, 0.0360, F["screw"], 0.0282, 0.0019), gun.pin(-0.0112, -0.0290, F["screw"], 0.0270, 0.0019))


def laser(name, roll, low=False):
    """Aiming laser in a milled housing: two windows in front, wheels to set it, battery cap and socket behind."""
    r = part(name)
    e = turned_over(r, roll)
    w, h, y0, y1 = (0.0268, 0.0200, -0.0250, 0.0200) if low else (0.0300, 0.0244, -0.0330, 0.0270)
    clamp(e, y0 + 0.0090, y1 - 0.0050, 0.0072, screws=1, thumb=True)
    c, z = 0.0048, (0.0064 + h) / 2
    slab("housing", [(-w / 2, 0.0064), (-w / 2, h - c), (-w / 2 + c, h), (w / 2 - c, h), (w / 2, h - c), (w / 2, 0.0064)], y0, y1, F["coat"], e, 0.0011)
    # the lid, let in; ribs to hold it by
    fl.box("lid", (w - 2 * c - 0.0008, (y1 - y0) * 0.62, 0.0010), (0, y0 + (y1 - y0) * 0.40, h), F["coat"], 0.0004, e)
    for s in (-1, 1):
        for i in range(4):
            fl.box(f"rib{s}{i}", (0.0010, 0.0016, h * 0.36), (s * w / 2, y1 - 0.0050 - i * 0.0034, z - 0.0008), F["coat"], 0.0003, e)
    x1, x2 = -w * 0.22, w * 0.25
    for nm, x, q in (("beamer", x1, 0.0060), ("second", x2, 0.0046)):
        rev(nm, [(0.0010, q), (-0.0034, q), (-0.0040, q - 0.0006), (-0.0040, q - 0.0016), (-0.0012, q - 0.0020)], (x, y0, z), F["steel"], 28, e)
        d = fl.cyl(nm + "_glass", q - 0.0021, 0.0004, (x, y0 - 0.0016, z), F["glow"] if nm == "beamer" else F["glass"], parent=e, verts=20)
        d.name = nm + "_glass"
    knob("up", 0.0040, 0.0026, (x1, y0 + 0.0080, h + 0.0010), "Z", F["steel"], e, 12)
    screw("up_slot", 0.0020, (x1, y0 + 0.0080, h + 0.0022), "Z", e, 1, 0.0008)
    knob("side", 0.0040, 0.0026, (w / 2 + 0.0010, y0 + 0.0080, z), "X", F["steel"], e, 12)
    screw("side_slot", 0.0020, (w / 2 + 0.0022, y0 + 0.0080, z), "X", e, 1, 0.0008)
    fl.box("button", (0.0120, 0.0090, 0.0022), (0, y1 - 0.0088, h + 0.0004), F["rubber"], 0.0009, e, segments=2)
    knob("battery", min(0.0070, h - z - 0.0004), 0.0056, (x2 * 0.7, y1 + 0.0024, z), "Y", F["steel"], e, 16)
    rev("socket", [(-0.0010, 0.0044), (0.0040, 0.0044), (0.0048, 0.0036), (0.0095, 0.0032), (0.0100, 0.0026)], (x1, y1, z), F["rubber"], 18, e)
    a = RAD(roll)
    p = (x1, y0 - 0.0040, z)
    fl.empty("beam", (p[0] * math.cos(a) + p[2] * math.sin(a), p[1], -p[0] * math.sin(a) + p[2] * math.cos(a)), r)


BUILD = [
    ("reddot", lambda: reflex("reddot", 0.0400)), ("reddot_low", lambda: reflex("reddot_low", 0.0188, True)), ("holo", holo), ("ranger", ranger), ("longscope", long_scope),
    ("flip_rear", lambda: flip_rear("flip_rear", False)), ("flip_rear_dn", lambda: flip_rear("flip_rear_dn", True)),
    ("flip_front", lambda: flip_front("flip_front", False)), ("flip_front_dn", lambda: flip_front("flip_front_dn", True)),
    ("ghost_rear", lambda: ghost_rear("ghost_rear", False)), ("ghost_rear_dn", lambda: ghost_rear("ghost_rear_dn", True)), ("bead_front", bead_front),
    ("notch_rear", notch_rear), ("post_front", post_front), ("suppressor", suppressor), ("comp", compensator), ("flash", flash_hider), ("pull", pull_loop),
    ("vgrip", vertical_grip), ("agrip", angled_grip), ("laser", lambda: laser("laser", -90)), ("laser_low", lambda: laser("laser_low", 180, True)),
]
# share of the picture per part: what is looked at from a hand's breadth away gets the most
WEIGHT = {"reddot": 1.5, "reddot_low": 1.4, "holo": 1.35, "ranger": 1.25, "longscope": 0.62, "flip_rear": 1.7, "flip_front": 1.3, "flip_rear_dn": 0.8, "flip_front_dn": 0.8, "ghost_rear": 1.7, "ghost_rear_dn": 0.8,
          "bead_front": 1.1, "notch_rear": 1.7, "post_front": 1.4, "suppressor": 0.8, "comp": 1.0, "flash": 1.0, "pull": 0.7,
          "vgrip": 0.7, "agrip": 0.75, "laser": 0.95, "laser_low": 0.9}


def latch():
    """A holographic sight with a 3x glass behind it that swings out of the way. This is its foot; the glass is a part of its own, built where
    it stands when it is up, and turns about the pin `hinge`."""
    r = part("latch")
    z, w, h, y0, y1 = 0.0425, 0.0364, 0.0272, -0.0660, -0.0290
    frame("hood", w, h, 0.0036, 0.0024, y0, y1, z, F["coat"], r, 0.0006, ro=0.0076)
    for i in range(3):
        fl.box(f"rib{i}", (0.0200, 0.0024, 0.0010), (0, y0 + 0.0080 + i * 0.0080, z + h / 2 + 0.0026), F["coat"], 0.0003, r)
    lo = z - h / 2 - 0.0024
    side("body", [(y0 - 0.0012, 0.0066), (0.0060, 0.0066), (0.0075, 0.0085), (0.0075, 0.0200), (0.0040, lo + 0.0002), (-0.0250, lo + 0.0012), (y0 - 0.0012, lo + 0.0012)], 0.0338, F["coat"], r, 0.0013)
    clamp(r, -0.0600, 0.0040, 0.0072, screws=2)
    fl.cyl("battery", 0.0084, 0.0330, (0, y0 - 0.0030, 0.0152), F["coat"], axis="X", verts=28, parent=r, bevel=0.0008)
    knob("battery_cap", 0.0082, 0.0052, (0.0188, y0 - 0.0030, 0.0152), "X", F["steel"], r, 16)
    for sx in (-1, 1):
        fl.box(f"button{sx}", (0.0096, 0.0018, 0.0058), (sx * 0.0078, 0.0081, 0.0146), F["rubber"], 0.0008, r, segments=2)
        for y in (-0.0560, -0.0040):
            screw(f"fix{sx}{y}", 0.0017, (sx * 0.0172, y, 0.0115), "X", r, sx, 0.0012)
    # the foot of the glass: a plate on the rail with two ears on the right, a spring under a cap between them
    side("plate", [(0.0110, 0.0062), (0.0440, 0.0062), (0.0440, 0.0098), (0.0400, 0.0118), (0.0150, 0.0118), (0.0110, 0.0098)], 0.0300, F["coat"], r, 0.0008)
    clamp(r, 0.0110, 0.0440, 0.0072, screws=1)
    for y in (0.0150, 0.0400):
        slab(f"ear{y}", [(-0.0125, 0.0070), (-0.0215, 0.0092), (-0.0258, 0.0130), (-0.0252, 0.0180), (-0.0212, 0.0200), (-0.0172, 0.0180), (-0.0125, 0.0116)], y - 0.0024, y + 0.0024, F["coat"], r, 0.0006)
    fl.cyl("pin", 0.0024, 0.0340, (-0.0212, 0.0275, 0.0150), F["steel"], axis="Y", verts=20, parent=r)
    yl = y1 - 0.0068
    lens("lens", rrect(w + 0.0008, h + 0.0008, 0.0040), yl, z, r, F["lens"])
    fl.empty("sight", (0, yl, z), r)
    fl.empty("hinge", (-0.0212, 0.0275, 0.0150), r)


def latch_glass():
    r = part("latch_glass")
    z = 0.0425
    turned("tube", [(-0.0130, 0.0176), (-0.0114, 0.0192), (0.0040, 0.0192), (0.0070, 0.0182), (0.0440, 0.0182), (0.0450, 0.0190), (0.0560, 0.0190), (0.0560, 0.0164), (-0.0090, 0.0164), (-0.0130, 0.0166)], z, F["coat"], r)
    rev("focus", [(0.0440, 0.0188), (0.0448, 0.0200), (0.0530, 0.0200), (0.0538, 0.0188)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.03 * (math.cos(a * 24) > 0.1))
    turned("eyecup", [(0.0545, 0.0184), (0.0562, 0.0198), (0.0660, 0.0202), (0.0678, 0.0192), (0.0682, 0.0180), (0.0670, 0.0167), (0.0630, 0.0161), (0.0545, 0.0161)], z, F["rubber"], r)
    for y in (0.0165, 0.0385):
        ring(f"band{y}", 0.0180, 0.0026, y - 0.0046, y + 0.0046, z, F["coat"], r, 0.0006, 44)
    # the arm it hangs on, down to the pin, and the stop it comes to rest on
    slab("arm", [(-0.0172, 0.0165), (-0.0250, 0.0165), (-0.0252, 0.0220), (-0.0206, 0.0330), (-0.0160, 0.0330), (-0.0130, 0.0270)], 0.0182, 0.0368, F["coat"], r, 0.0010)
    fl.cyl("knuckle", 0.0046, 0.0190, (-0.0212, 0.0275, 0.0150), F["coat"], axis="Y", verts=24, parent=r, bevel=0.0005)
    slab("stop", [(-0.0040, 0.0119), (0.0040, 0.0119), (0.0066, 0.0262), (-0.0066, 0.0262)], 0.0225, 0.0325, F["coat"], r, 0.0008)
    knob("thumb", 0.0050, 0.0040, (0.0202, 0.0275, z), "X", F["steel"], r, 12)
    ye = 0.0630
    lens("lens", circle(0.0163, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(0.0168, 40), -0.0100, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def ridge():
    """Fixed 4x with a small open dot on its roof: the head comes up for whatever is near."""
    r = part("ridge")
    z = 0.0410
    turned("tube", [(-0.0820, 0.0206), (-0.0804, 0.0222), (-0.0640, 0.0222), (-0.0540, 0.0204), (-0.0250, 0.0180), (0.0220, 0.0172), (0.0310, 0.0178), (0.0480, 0.0190), (0.0480, 0.0164), (0.0200, 0.0160), (-0.0770, 0.0194), (-0.0820, 0.0196)], z, F["coat"], r)
    b, q = 0.0188, 0.0124
    slab("prism", [(-b, -q), (-b, q), (-q, b), (q, b), (b, q), (b, -q), (q, -b), (-q, -b)], -0.0330, 0.0230, F["coat"], r, 0.0016, z)
    turned("eyecup", [(0.0440, 0.0186), (0.0460, 0.0204), (0.0610, 0.0210), (0.0634, 0.0200), (0.0640, 0.0186), (0.0626, 0.0170), (0.0580, 0.0163), (0.0440, 0.0163)], z, F["rubber"], r)
    turret(r, "wind", (-b, -0.0040, z), "X", -1, 0.0078, 0.0066)
    turret(r, "up", (b, -0.0040, z), "X", 1, 0.0078, 0.0066)
    side("mount", [(-0.0420, 0.0062), (0.0300, 0.0062), (0.0300, 0.0110), (0.0215, z - 0.0165), (-0.0320, z - 0.0165), (-0.0420, 0.0110)], 0.0200, F["coat"], r, 0.0014)
    clamp(r, -0.0420, 0.0310, 0.0072, screws=2, thumb=True)
    ye = 0.0575
    lens("lens", circle(0.0166, 56), ye, z, r, F["lens"])
    f = lens("glass_front", circle(0.0200, 44), -0.0775, z, r, F["glass"])
    f.data.flip_normals()
    fl.empty("sight", (0, ye, z), r)


def ridge_top():
    """The small one on the roof of `ridge`: a part of its own, for it has its own glass."""
    r = part("ridge_top")
    top = 0.0410 + 0.0188
    zr = top + 0.0170
    side("deck", [(-0.0260, top - 0.0010), (0.0190, top - 0.0010), (0.0190, top + 0.0030), (0.0150, top + 0.0042), (-0.0260, top + 0.0042)], 0.0244, F["coat"], r, 0.0008)
    frame("window", 0.0232, 0.0180, 0.0044, 0.0019, -0.0220, -0.0150, zr, F["coat"], r, 0.0005, 0.0062)
    fl.box("emitter", (0.0050, 0.0060, 0.0024), (0, 0.0060, top + 0.0050), F["dark"], 0.0006, r)
    for sx in (-1, 1):
        fl.box(f"button{sx}", (0.0016, 0.0070, 0.0030), (sx * 0.0126, 0.0080, top + 0.0014), F["rubber"], 0.0006, r, segments=2)
        screw(f"fix{sx}", 0.0015, (sx * 0.0086, 0.0130, top + 0.0042), "Z", r, 1, 0.0010)
    lens("lens", rrect(0.0240, 0.0188, 0.0048), -0.0168, zr, r, F["lens"])
    fl.empty("sight", (0, -0.0168, zr), r)


def screen(r, z, ye, rad=0.0162):
    """The eyepiece of a sight with a screen in it."""
    turned("eyepiece", [(ye - 0.0330, 0.0186), (ye - 0.0310, 0.0200), (ye - 0.0060, 0.0200), (ye - 0.0060, rad + 0.0004), (ye - 0.0330, rad + 0.0004)], z, F["coat"], r)
    rev("focus", [(ye - 0.0260, 0.0198), (ye - 0.0252, 0.0210), (ye - 0.0160, 0.0210), (ye - 0.0152, 0.0198)], (0, 0, z), F["steel"], 96, r, "Y", (False, False), lambda a: 1 - 0.03 * (math.cos(a * 24) > 0.1))
    turned("eyecup", [(ye - 0.0112, 0.0186), (ye - 0.0090, 0.0198), (ye + 0.0030, 0.0200), (ye + 0.0052, 0.0192), (ye + 0.0056, 0.0181), (ye + 0.0044, 0.0168), (ye + 0.0004, rad + 0.0002), (ye - 0.0112, rad + 0.0002)], z, F["rubber"], r)
    lens("lens", circle(rad + 0.0003, 56), ye, z, r, F["lens"])
    fl.empty("sight", (0, ye, z), r)


def ember():
    """Thermal: a milled box with ribs that lead its own warmth away, a dark lens of germanium in front, a screen for the eye."""
    r = part("ember")
    z, y0, y1 = 0.0425, -0.0720, 0.0260
    b, q = 0.0236, 0.0170
    slab("box", [(-b, -q), (-b, q), (-q, b), (q, b), (b, q), (b, -q), (q, -b), (-q, -b)], y0, y1, F["coat"], r, 0.0018, z)
    for i in range(7):
        y = y0 + 0.0180 + i * 0.0076
        for sx in (-1, 1):
            fl.box(f"rib{i}{sx}", (0.0022, 0.0030, 0.0260), (sx * (b + 0.0006), y, z), F["coat"], 0.0006, r)
    turned("nose", [(y0 - 0.0210, 0.0212), (y0 - 0.0194, 0.0232), (y0 - 0.0040, 0.0232), (y0 + 0.0010, 0.0222), (y0 + 0.0010, 0.0190), (y0 - 0.0210, 0.0198)], z, F["steel"], r)
    turned("germanium", [(y0 - 0.0150, 0.0010), (y0 - 0.0156, 0.0100), (y0 - 0.0140, 0.0194), (y0 - 0.0100, 0.0194), (y0 - 0.0100, 0.0010)], z, F["dark"], r)
    # controls on top: three keys and a wheel; the battery on the left
    for i in range(3):
        fl.box(f"key{i}", (0.0080, 0.0070, 0.0022), (0, -0.0440 + i * 0.0110, z + b + 0.0006), F["rubber"], 0.0008, r, segments=2)
    knob("wheel", 0.0078, 0.0050, (0, 0.0060, z + b + 0.0024), "Z", F["steel"], r, 18)
    fl.cyl("cell", 0.0096, 0.0460, (0.0268, -0.0250, z - 0.0080), F["coat"], axis="Y", verts=30, parent=r, bevel=0.0010)
    knob("cell_cap", 0.0098, 0.0060, (0.0268, 0.0010, z - 0.0080), "Y", F["steel"], r, 18)
    side("mount", [(-0.0560, 0.0062), (0.0260, 0.0062), (0.0260, 0.0110), (0.0215, z - b + 0.0010), (-0.0500, z - b + 0.0010), (-0.0560, 0.0110)], 0.0220, F["coat"], r, 0.0012)
    clamp(r, -0.0550, 0.0250, 0.0072, screws=2, thumb=True)
    screen(r, z, 0.0590)


def owl():
    """Night vision: a fat objective that drinks light, the tube that multiplies it, a screen for the eye."""
    r = part("owl")
    z = 0.0445
    turned("objective", [(-0.0930, 0.0246), (-0.0912, 0.0264), (-0.0560, 0.0264), (-0.0520, 0.0250), (-0.0430, 0.0230), (-0.0430, 0.0200), (-0.0900, 0.0232), (-0.0930, 0.0234)], z, F["coat"], r, 60)
    rev("range", [(-0.0850, 0.0262), (-0.0842, 0.0276), (-0.0700, 0.0276), (-0.0692, 0.0262)], (0, 0, z), F["steel"], 120, r, "Y", (False, False), lambda a: 1 - 0.03 * (math.cos(a * 30) > 0.1))
    turned("tube", [(-0.0440, 0.0214), (-0.0430, 0.0224), (0.0240, 0.0224), (0.0270, 0.0206), (0.0280, 0.0190), (-0.0440, 0.0190)], z, F["coat"], r, 60)
    side("saddle", [(-0.0260, z - 0.0190), (0.0160, z - 0.0190), (0.0160, z + 0.0190), (-0.0260, z + 0.0190)], 0.0480, F["coat"], r, 0.0056)
    knob("switch", 0.0092, 0.0080, (-0.0280, -0.0050, z), "X", F["steel"], r, 14)
    fl.box("pointer", (0.0006, 0.0020, 0.0080), (-0.0322, -0.0050, z + 0.0030), F["rubber"], 0, r)
    fl.cyl("cell", 0.0088, 0.0340, (0.0238, -0.0050, z + 0.0160), F["coat"], axis="Y", verts=28, parent=r, bevel=0.0010)
    knob("cell_cap", 0.0090, 0.0056, (0.0238, 0.0145, z + 0.0160), "Y", F["steel"], r, 16)
    turret(r, "up", (0, -0.0050, z + 0.0190), "Z", 1, 0.0084, 0.0066)
    side("mount", [(-0.0460, 0.0062), (0.0260, 0.0062), (0.0260, 0.0110), (0.0215, z - 0.0195), (-0.0380, z - 0.0195), (-0.0460, 0.0110)], 0.0210, F["coat"], r, 0.0012)
    clamp(r, -0.0450, 0.0250, 0.0072, screws=2, thumb=True)
    f = lens("glass_front", circle(0.0238, 48), -0.0860, z, r, F["glass"])
    f.data.flip_normals()
    screen(r, z, 0.0600)


def lamp(name, roll, low=False):
    """The light on the weapon: a short tube with a deep bowl behind glass, teeth round its mouth, a switch at the back."""
    r = part(name)
    e = turned_over(r, roll)
    k = 0.80 if low else 1.0
    z, y0, y1 = (0.0170, -0.0300, 0.0230) if low else (0.0215, -0.0420, 0.0330)
    clamp(e, y0 + 0.0150, y1 - 0.0080, 0.0066, screws=1, thumb=True)
    side("saddle", [(y0 + 0.0150, 0.0060), (y1 - 0.0080, 0.0060), (y1 - 0.0120, z - 0.0060 * k), (y0 + 0.0190, z - 0.0060 * k)], 0.0130 * k, F["coat"], e, 0.0009)
    # head, waist and tube in one turning; the bowl inside is a surface of its own
    ro, rt, y = 0.0134 * k, 0.0100 * k, y0
    turned("tube", [(y, ro - 0.0016), (y, ro - 0.0003), (y + 0.0008, ro), (y + 0.0125, ro), (y + 0.0165, ro - 0.0014), (y + 0.0215, rt), (y1 - 0.0070, rt), (y1 - 0.0070, rt - 0.0030), (y + 0.0150, rt - 0.0030), (y + 0.0040, ro - 0.0016)], z, F["coat"], e)
    for i in range(3):
        ring(f"fin{i}", ro, 0.0012, y + 0.0040 + i * 0.0030, y + 0.0054 + i * 0.0030, z, F["coat"], e, 0.0003, 44)
    for i in range(8):
        a = 2 * math.pi * i / 8
        fl.box(f"tooth{i}", (0.0040 * k, 0.0018, 0.0016), (math.sin(a) * (ro - 0.0009), y - 0.0006, z + math.cos(a) * (ro - 0.0009)), F["steel"], 0.0004, e).rotation_euler = (0, a, 0)
    rev("bowl", [(0.0044, ro - 0.0018), (0.0070, ro - 0.0030), (0.0100, ro - 0.0058), (0.0118, 0.0022)], (0, y, z), F["screw"], 40, e)
    d = fl.cyl("led", ro - 0.0024, 0.0004, (0, y + 0.0036, z), F["beam"], axis="Y", verts=36, parent=e)
    d.name = "led"
    # knurls to turn the cap by, the cap and its rubber button
    rev("cap", [(-0.0075, rt), (-0.0068, rt + 0.0010), (0.0010, rt + 0.0010), (0.0018, rt), (0.0018, 0.0062 * k)], (0, y1, z), F["steel"], 72, e, "Y", (False, False), lambda a: 1 - 0.035 * (math.cos(a * 24) > 0.1))
    rev("button", [(0.0012, 0.0062 * k), (0.0040, 0.0060 * k), (0.0050, 0.0046 * k), (0.0053, 0.0010)], (0, y1, z), F["rubber"], 28, e)
    # the lever a finger finds without looking
    fl.box("lever", (0.0046, 0.0150, 0.0024), (rt * 0.72, y1 - 0.0190, z + rt * 0.72), F["rubber"], 0.0009, e, segments=2)
    a = RAD(roll)
    p = (0, y0 - 0.0020, z)
    fl.empty("beam", (p[2] * math.sin(a), p[1], p[2] * math.cos(a)), r)


if SET == "lamp":
    BUILD = [("lamp", lambda: lamp("lamp", -90)), ("lamp_left", lambda: lamp("lamp_left", 90)), ("lamp_low", lambda: lamp("lamp_low", 180, True))]
    WEIGHT = {"lamp": 1, "lamp_left": 1, "lamp_low": 0.8}
if SET == "optics2":
    BUILD = [("latch", latch), ("latch_glass", latch_glass), ("ridge", ridge), ("ridge_top", ridge_top), ("ember", ember), ("owl", owl)]
    WEIGHT = {"latch": 1.2, "latch_glass": 1.2, "ridge": 1.0, "ridge_top": 1.4, "ember": 0.95, "owl": 0.95}


if SET == "optics":
    BUILD = [
        ("closed", closed), ("skiff", skiff), ("bastion", bastion), ("tideline", lambda: variable("tideline", -0.0850, 0.0168)), ("meridian", lambda: variable("meridian", -0.1050, 0.0172)),
        ("pilot", lambda: variable("pilot", -0.1180, 0.0190, 0.0166, 0.0455)), ("longwatch", lambda: variable("longwatch", -0.1600, 0.0245, 0.0152, 0.0460, drums=True)), ("horizon", horizon),
    ]
    WEIGHT = {"closed": 1.5, "skiff": 1.25, "bastion": 1.1, "tideline": 1.0, "meridian": 1.0, "pilot": 0.95, "longwatch": 0.85, "horizon": 0.6}


def settle(root):
    """Applies all transforms below a part and joins what gets baked into one mesh; glass and lit marks stay their own."""
    ms = [o for o in fl.descendants(root) if o.type == "MESH"]
    bpy.context.view_layer.update()
    for o in ms:
        w = o.matrix_world.copy()
        for md in list(o.modifiers):
            pass
        fl.apply_mods(o)
        if o.data.users > 1:
            o.data = o.data.copy()
        o.parent = None
        o.data.transform(w)
        o.matrix_world = Matrix.Identity(4)
    for e in [o for o in fl.descendants(root) if o.type == "EMPTY" and o.name.split(".")[0] == "arm"]:
        bpy.data.objects.remove(e)
    baked = [o for o in ms if o.data.materials[0].name.startswith("fin_")]
    rest = {}
    for o in ms:
        if o not in baked:
            rest.setdefault(o.data.materials[0].name if o.name.split(".")[0] != "lens" else "lens", []).append(o)
    body = fl.join(baked, root.name[2:] + "_body")
    out = [body]
    for k, l in rest.items():
        out.append(fl.join(l, "lens" if k == "lens" else root.name[2:] + "_" + k.replace("mat_", "")))
    for o in out:
        o.parent = root
    return body


def main():
    fl.reset()
    where = {n: i for i, (n, _) in enumerate(BUILD)}
    S = finishes(where)
    F.update(
        glass=fl.mat("wpn_glass", "#141c2b", rough=0.04, metal=0.3, alpha=0.8),
        lens=fl.mat("lens", "#20303a", rough=0.05, alpha=0.2),
        front=fl.mat("wpn_sightdot", "#ffb347", rough=0.4, emission="#ff9a2e", emission_strength=2.5),
        beam=fl.mat("wpn_lamp", "#dfe6ee", rough=0.08, metal=0.0, emission="#ffffff", emission_strength=1.0),
        glow=fl.mat("wpn_glow", "#ff2b2b", rough=0.5, emission="#ff2b2b", emission_strength=3.0),
        rear=fl.mat("wpn_sightdot2", "#d6ffe2", rough=0.4, emission="#9dffc0", emission_strength=0.9),
    )
    bodies = []
    for n, f in BUILD:
        f()
        bodies.append(settle(PARTS[-1]))
    for i, r in enumerate(PARTS):
        r.location.x = i * STEP
    bpy.context.view_layer.update()
    # the bake works on applied transforms: the parts are moved for it, and back
    for i, b in enumerate(bodies):
        b.data.transform(Matrix.Translation((i * STEP, 0, 0)))
        b.parent = None
        b.matrix_world = Matrix.Identity(4)
    S.bake(bodies, samples=int(os.environ.get("SAMPLES", "20")), weights={b.name: WEIGHT[n] for b, (n, _) in zip(bodies, BUILD)}, margin=0.0022)
    for i, (b, r) in enumerate(zip(bodies, PARTS)):
        b.data.transform(Matrix.Translation((-i * STEP, 0, 0)))
        b.parent = r
        r.location.x = 0
    bpy.context.view_layer.update()
    rep = [{"asset": r.name, "tris": fl.tri_count([o for o in fl.descendants(r)])} for r in PARTS]
    size = fl.export_glb(os.path.join(OUT, SET + ".glb"), {"parts": [r.name for r in PARTS]})
    print(f"  {SET}.glb: {sum(r['tris'] for r in rep)} tris, {size // 1024} KB", " ".join(f"{r['asset'][2:]}:{r['tris']}" for r in rep))
    if os.environ.get("PREVIEW"):
        preview(os.environ["PREVIEW"])


def preview(folder):
    """Every part from three sides: from behind, from the front, and through its own opening."""
    sc = bpy.context.scene
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (.42, .46, .52, 1)
    li = bpy.data.lights.new("l", "AREA")
    li.energy, li.size = 1.6, 0.25
    lo = bpy.data.objects.new("l", li)
    sc.collection.objects.link(lo)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.clip_start = 0.002
    sc.cycles.samples, sc.cycles.use_denoising = 20, True
    sc.render.resolution_x, sc.render.resolution_y = 460, 340
    sc.view_settings.view_transform = "Standard"
    only = os.environ.get("ONLY", "").split(",") if os.environ.get("ONLY") else None
    from mathutils import Vector
    for r in PARTS:
        n = r.name[2:]
        for q in PARTS:
            for o in fl.descendants(q):
                o.hide_render = q is not r
        if only and n not in only:
            continue
        vs = [o.matrix_world @ v.co for o in fl.descendants(r) if o.type == "MESH" for v in o.data.vertices]
        lo_, hi = Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)])
        mid, rad = (lo_ + hi) / 2, (hi - lo_).length / 2
        for k, d in (("rear", Vector((-0.75, 1.0, 0.55))), ("front", Vector((0.8, -1.0, 0.45)))):
            p = mid + d.normalized() * rad * 3.3
            cam.location = p
            cam.rotation_euler = (mid - p).to_track_quat("-Z", "Y").to_euler()
            cam.data.lens = 50
            lo.location = p + Vector((0.12, 0.05, 0.3))
            lo.rotation_euler = (mid - lo.location).to_track_quat("-Z", "Y").to_euler()
            sc.render.filepath = os.path.join(folder, f"{n}_{k}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
