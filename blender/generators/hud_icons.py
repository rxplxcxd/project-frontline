"""
HUD icon set: draws the game's own models as flat three-tone icons (documentation/DESIGN_SYSTEM.md, "Icons").

Every weapon, grenade, medical item, plate and stance icon is the real model the player sees in the
world, looked at straight from the side. Three data renders (normal, depth, part) are turned into a
tone map with engraved gaps between parts, traced to paths and written as an SVG that takes its colour
from CSS (`currentColor`). One look for the whole set, sharp at every size, 1-6 KB each.

Run: /home/user/.venv-blender/bin/python blender/generators/hud_icons.py [--only a,b] [--out dir]
Needs `pip install potracer` (tracing, build time only). Models from the library come from
.asset-cache/stage (see documentation/ASSET_PIPELINE.md); licences in apps/game-client/src/ui/icons/SOURCE.md.
"""
import argparse
import math
import os
import subprocess
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
ASSETS = os.path.join(ROOT, "apps/game-client/public/assets")
STAGE = os.path.join(ROOT, ".asset-cache/stage")
TMP = tempfile.mkdtemp(prefix="icons-")
RES = 960  # long side of the data renders


# ------------------------------------------------------------------ scene helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


# which sights a weapon wears without an optic: the same table as IRONS in apps/game-client/src/engine/sightLine.ts
IRONS = {
    "kv7": ("flip_rear", "flip_front"), "vx9": ("flip_rear", "flip_front"), "sr3": ("flip_rear", "flip_front"),
    "m12": ("ghost_rear", "bead_front"), "p9": ("notch_rear", "post_front"), "lr50": ("longscope", None),
}


def weapon(id_):
    """A weapon with its own sights, the way the game puts it together."""
    objs = load(f"{ASSETS}/weapons/w_{id_}.glb")
    plain = os.path.join(TMP, "kit.glb")
    if not os.path.exists(plain):
        subprocess.run(["node", os.path.join(ROOT, "tools/pack-glb.mjs"), "--unpack", f"{ASSETS}/weapons/kit.glb", plain], check=True)
    kit = load(plain)
    keep = []
    for part, mount in zip(IRONS[id_], ("iron_rear", "iron_front")):
        root = next((o for o in kit if part and o.name.split(".")[0] == f"a_{part}"), None)
        at = next((o for o in objs if o.type == "EMPTY" and o.name.split(".")[0] == mount), None)
        if root and at:
            bpy.context.view_layer.update()
            root.matrix_world = Matrix.Translation(at.matrix_world.translation - root.matrix_world.translation) @ root.matrix_world
            keep += [root, *root.children_recursive]
    for o in kit:
        if o not in keep:
            bpy.data.objects.remove(o)
    return objs + [o for o in keep if o.type == "MESH"]


def lib(id_):
    return load(f"{STAGE}/{id_}.glb")


def prop(name, file="props"):
    """One model of a props file, without the others."""
    plain = os.path.join(TMP, file + ".glb")
    if not os.path.exists(plain):
        subprocess.run(["node", os.path.join(ROOT, "tools/pack-glb.mjs"), "--unpack", f"{ASSETS}/props/{file}.glb", plain], check=True)
    objs = load(plain)

    def of(o):
        while o:
            if o.name.split(".")[0] in (name, f"p_{name}"):
                return True
            o = o.parent

    keep = [o for o in objs if of(o)]
    for o in objs:
        if o not in keep:
            bpy.data.objects.remove(o)
    return keep


def meshes(objs=None):
    return [o for o in (objs or bpy.context.scene.objects) if o.type == "MESH" and not o.hide_render]


def bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs:
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32)
        me.vertices.foreach_get("co", co)
        m = np.array(ev.matrix_world)
        pts.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
        ev.to_mesh_clear()
    return np.concatenate(pts)


def turn(objs, rot, loc=(0, 0, 0), scale=1.0):
    """Rotates (degrees, XYZ), scales and moves everything that has no parent in the list."""
    bpy.context.view_layer.update()
    m = Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Scale(scale, 4)
    s = set(objs)
    for o in objs:
        if o.parent not in s:
            o.matrix_world = m @ o.matrix_world
    bpy.context.view_layer.update()


def prim(kind, name, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), bevel=0.0, **kw):
    getattr(bpy.ops.mesh, f"primitive_{kind}_add")(location=loc, rotation=[math.radians(a) for a in rot], **kw)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    if bevel:
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        b = o.modifiers.new("b", "BEVEL")
        b.width = bevel
        b.segments = 4
    if kind in ("cylinder", "uv_sphere", "torus", "cone"):
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    m = bpy.data.materials.new(name)
    o.data.materials.append(m)
    return o


# ------------------------------------------------------------------ data renders
def emission_material(kind):
    m = bpy.data.materials.new("ic_" + kind)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new("ShaderNodeOutputMaterial")
    em = t.nodes.new("ShaderNodeEmission")
    t.links.new(em.outputs[0], out.inputs[0])
    if kind == "normal":
        g = t.nodes.new("ShaderNodeNewGeometry")
        v = t.nodes.new("ShaderNodeVectorTransform")
        v.vector_type = "NORMAL"
        v.convert_from, v.convert_to = "WORLD", "CAMERA"
        mad = t.nodes.new("ShaderNodeVectorMath")
        mad.operation = "MULTIPLY_ADD"
        mad.inputs[1].default_value = (0.5, 0.5, 0.5)
        mad.inputs[2].default_value = (0.5, 0.5, 0.5)
        t.links.new(g.outputs["Normal"], v.inputs[0])
        t.links.new(v.outputs[0], mad.inputs[0])
        t.links.new(mad.outputs[0], em.inputs[0])
    elif kind == "depth":
        c = t.nodes.new("ShaderNodeCameraData")
        t.links.new(c.outputs["View Z Depth"], em.inputs[0])
    elif kind == "ao":
        a = t.nodes.new("ShaderNodeAmbientOcclusion")
        a.samples = 8
        a.name = "ao"
        t.links.new(a.outputs["Color"], em.inputs[0])
    return m


def data_render(objs, span, pad=0.02):
    """Looks along +Y (from the front, -Y side) at the objects. Returns normal, depth, part id, ao, mask."""
    sc = bpy.context.scene
    p = bounds(objs)
    lo, hi = p.min(0), p.max(0)
    w, h = (hi[0] - lo[0]), (hi[2] - lo[2])
    s = max(w, h) * (1 + pad * 2)
    ww, hh = (max(w, h * 0.02) + s * pad * 2), (h + s * pad * 2)
    k = RES / max(ww, hh)
    sc.render.resolution_x, sc.render.resolution_y = max(8, round(ww * k)), max(8, round(hh * k))
    sc.render.resolution_percentage = 100
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = max(ww, hh)
    depth = (hi[1] - lo[1]) + 1
    cam.location = ((lo[0] + hi[0]) / 2, lo[1] - 1, (lo[2] + hi[2]) / 2)
    cam.rotation_euler = (math.radians(90), 0, 0)
    cam.data.clip_start, cam.data.clip_end = 0.01, depth + 5
    sc.camera = cam
    sc.world = bpy.data.worlds.new("w")
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.cycles.pixel_filter_type = "BOX"
    sc.cycles.filter_width = 0.01
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Raw"
    st = sc.render.image_settings
    st.file_format, st.color_mode, st.color_depth, st.exr_codec = "OPEN_EXR", "RGBA", "32", "ZIP"

    def run(name, samples):
        sc.cycles.samples = samples
        f = os.path.join(TMP, name + ".exr")
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f)
        im.colorspace_settings.name = "Non-Color"
        a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(im.size[1], im.size[0], 4)[::-1].copy()
        bpy.data.images.remove(im)
        return a

    keep = {o: [sl.material for sl in o.material_slots] for o in objs}

    def assign(fn):
        for i, o in enumerate(objs):
            if not o.material_slots:
                o.data.materials.append(None)
            for j, sl in enumerate(o.material_slots):
                sl.link = "OBJECT"
                sl.material = fn(o, keep[o][j] if j < len(keep[o]) else None)

    nm, dm, am = emission_material("normal"), emission_material("depth"), emission_material("ao")
    am.node_tree.nodes["ao"].inputs["Distance"].default_value = span * 0.06
    assign(lambda o, m: nm)
    n = run("n", 1)
    assign(lambda o, m: dm)
    d = run("d", 1)
    assign(lambda o, m: am)
    a = run("a", 12)
    ids = {}

    def idmat(o, m):
        key = (o.get("part", ""), m.name if m and o.get("bymat", True) else o.name)
        if key not in ids:
            q = bpy.data.materials.new("id")
            q.use_nodes = True
            t = q.node_tree
            t.nodes.clear()
            out, em = t.nodes.new("ShaderNodeOutputMaterial"), t.nodes.new("ShaderNodeEmission")
            em.inputs[0].default_value = (len(ids) + 1, 0, 0, 1)
            t.links.new(em.outputs[0], out.inputs[0])
            ids[key] = q
        return ids[key]

    assign(idmat)
    i = run("i", 1)
    mask = n[..., 3] > 0.5
    nn = (n[..., :3] * 2 - 1) * np.array([1, 1, -1], np.float32)  # camera space points into the picture
    return dict(n=nn, d=d[..., 0], i=np.round(i[..., 0]).astype(int), ao=a[..., 0], mask=mask, px=1 / k, k=k, origin=(cam.location.x - ww / 2, cam.location.z + hh / 2))


# ------------------------------------------------------------------ tone map and tracing
def blur(a, r):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    return np.asarray(im, np.float32) / 255


def widen(b, r):
    """Dilates a boolean image by r pixels."""
    return blur(b.astype(np.float32), r) > 0.12


def drop_specks(b, area):
    """Removes islands and holes smaller than `area` pixels (4-neighbour flood by label propagation on runs)."""
    from collections import deque

    h, w = b.shape
    lab = np.zeros((h, w), np.int32)
    out = b.copy()
    k = 0
    # work on a third of the resolution: enough for specks, nine times faster
    s = b[::3, ::3]
    hs, ws = s.shape
    seen = np.zeros_like(s, bool)
    for y in range(hs):
        for x in range(ws):
            if seen[y, x]:
                continue
            v = s[y, x]
            q = deque([(y, x)])
            seen[y, x] = True
            comp = []
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < hs and 0 <= nx < ws and not seen[ny, nx] and s[ny, nx] == v:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) * 9 < area:
                for cy, cx in comp:
                    out[cy * 3 : cy * 3 + 3, cx * 3 : cx * 3 + 3] = ~v
    return out


def tones(r, line=9, crease=0.55, step=0.012, light=(-0.45, 0.72, 0.52), lo=0.42, hi=0.8, soft=5, gaps=True):
    """Three tone masks (all, mid, high) with gaps engraved where parts, depths or faces change."""
    m = r["mask"]
    L = np.array(light) / np.linalg.norm(light)
    lum = np.clip((r["n"] @ L) * 0.62 + 0.38, 0, 1) * (0.35 + 0.65 * r["ao"])
    lum[~m] = 0
    lum = blur(lum, soft) / np.maximum(blur(m.astype(np.float32), soft), 0.05)
    edge = np.zeros_like(m)
    if gaps:
        span = max(m.shape) * r["px"]
        for ax in (0, 1):
            for off in (1, 2):
                a = [slice(None)] * 2
                b = [slice(None)] * 2
                a[ax], b[ax] = slice(off, None), slice(None, -off)
                a, b = tuple(a), tuple(b)
                both = m[a] & m[b]
                e = both & ((r["i"][a] != r["i"][b]) | (np.abs(r["d"][a] - r["d"][b]) > span * step) | ((r["n"][a] * r["n"][b]).sum(-1) < crease))
                edge[a] |= e
    gap = widen(edge, line * 0.5) if gaps else edge
    # thin parts (barrels, links, straps) keep their full width: gaps only where the shape is wide
    core = blur(m.astype(np.float32), line * 1.5) > 0.86
    gap &= widen(core, line * 0.5)
    solid = m & ~gap
    return m, solid, solid & (lum > lo), solid & (lum > hi)


def trace(b, k):
    """Boolean image -> compact SVG path data in relative whole units (potrace); k: units per pixel."""
    import potrace

    b = blur(b.astype(np.float32), 1.6)[::2, ::2] > 0.5
    if not b.any():
        return ""
    k *= 2
    pl = potrace.Bitmap(~b).trace(turdsize=24, alphamax=1.05, opticurve=True, opttolerance=0.8)  # the class inverts arrays
    out = []
    for c in pl:
        q = lambda p: (round(p.x * k), round(p.y * k))

        def rel(*pts):
            """Numbers relative to the current point, with separators only where they are needed."""
            t = ""
            for x, y in pts:
                for v in (x - cur[0], y - cur[1]):
                    t += f" {v}" if t and v >= 0 else str(v)
            return t

        cur = q(c.start_point)
        out.append(f"M{cur[0]} {cur[1]}")
        last = ""
        for s in c.segments:
            pts = [q(s.c), q(s.end_point)] if s.is_corner else [q(s.c1), q(s.c2), q(s.end_point)]
            if s.is_corner:
                for p in pts:
                    if p != cur:
                        t = rel(p)
                        out.append(t if last == "l" and t[0] == "-" else (" " if last == "l" else "l") + t)
                        last, cur = "l", p
            elif not all(p == cur for p in pts):
                t = rel(*pts)
                out.append(t if last == "c" and t[0] == "-" else (" " if last == "c" else "c") + t)
                last, cur = "c", pts[-1]
        out.append("z")
    return "".join(out)


CACHE = ""  # --cache: keep the data renders, so that tones can be tuned without rendering again


def cached(name):
    return CACHE and os.path.exists(os.path.join(CACHE, name + ".npz"))


def glyph(size, fn):
    """2D mask drawn at 2x: fn(draw, w, h)."""
    im = Image.new("L", (size[0] * 2, size[1] * 2), 0)
    fn(ImageDraw.Draw(im), size[0] * 2, size[1] * 2)
    return np.asarray(im.resize(size, Image.LANCZOS)) > 127


def write_svg(name, layers, size, out, unit=512):
    """layers: [(mask, opacity)] bottom to top. The long side becomes `unit`."""
    h, w = size
    k = unit / max(h, w)
    body = "".join(f'<path{"" if o >= 1 else f" opacity=\"{o:g}\""} d="{trace(b, k)}"/>' for b, o in layers if b.any())
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {round(w * k)} {round(h * k)}" fill="currentColor">{body}</svg>\n'
    with open(os.path.join(out, name + ".svg"), "w") as f:
        f.write(svg)
    print(f"{name}: {len(svg) / 1024:.1f} KB, {w * k:.0f} x {h * k:.0f}", flush=True)


def icon(name, out, objs=None, cut=None, add=None, square=False, specks=420, inset=1.0, **kw):
    """Renders the objects and writes the icon. cut/add: glyph functions drawn on top (cut = hole)."""
    f = CACHE and os.path.join(CACHE, name + ".npz")
    if objs is None:
        r = dict(np.load(f))
        r["px"], r["k"] = float(r["px"]), float(r["k"])
    else:
        objs = meshes(objs)
        p = bounds(objs)
        r = data_render(objs, float((p.max(0) - p.min(0)).max()))
        if f:
            np.savez_compressed(f, **r)
    full, solid, mid, high = tones(r, **kw)
    h, w = full.shape
    if square and (h != w or inset < 1):
        s = round(max(h, w) / inset)
        t, l = (s - h) // 2, (s - w) // 2
        pad = lambda b: np.pad(b, ((t, s - h - t), (l, s - w - l)))
        full, solid, mid, high = map(pad, (full, solid, mid, high))
        h = w = s
    if cut:
        c = glyph((w, h), cut)
        ring = widen(c, 7)
        solid, mid, high = solid & ~c, mid & ~c, high & ~c
        del ring
    if add:
        c = glyph((w, h), add)
        ring = widen(c, 16)
        solid, mid, high = (solid & ~ring) | c, (mid & ~ring) | c, (high & ~ring) | c
    solid, mid, high = (drop_specks(b, specks) for b in (solid, mid, high))
    # stacked opacities: dark .46, middle .74, light 1
    write_svg(name, [(solid, 0.46), (mid, 0.52), (high, 1)], (h, w), out)


# ------------------------------------------------------------------ recipes
def face_right(objs):
    """Weapons: muzzle to the right, seen from the side."""
    e = {o.name.split(".")[0]: o.matrix_world.translation for o in objs if o.type == "EMPTY"}
    d = e["muzzle"] - e["grip_R"]
    turn(objs, (0, 0, -math.degrees(math.atan2(d.y, d.x))))


def recipe(build, **kw):
    """build() returns the objects of the scene; kw goes to icon()."""

    def go(name, out):
        if cached(name):
            icon(name, out, None, **kw)
        else:
            icon(name, out, build(), **kw)

    return go


def gun(id_, **kw):
    def build():
        objs = weapon(id_)
        face_right(objs)
        return objs

    return recipe(build, **{**dict(line=6, crease=0.35, step=0.012, specks=1500), **kw})


def model(id_, rot=(0, 0, 0), lean=0, **kw):
    def build():
        objs = lib(id_)
        turn(objs, rot)
        turn(objs, (0, lean, 0))
        return objs

    return recipe(build, **{**dict(square=True, line=13, crease=0.3, step=0.03), **kw})


def lathe(name, profile, loc=(0, 0, 0), rot=(0, 0, 0), steps=64):
    """Solid of revolution around Z. profile: [(radius, z)] bottom to top."""
    me = bpy.data.meshes.new(name)
    v, f = [], []
    for r, z in profile:
        v += [(r * math.cos(2 * math.pi * i / steps), r * math.sin(2 * math.pi * i / steps), z) for i in range(steps)]
    for j in range(len(profile) - 1):
        for i in range(steps):
            a, b = j * steps + i, j * steps + (i + 1) % steps
            f.append((a, b, b + steps, a + steps))
    f.append(tuple(reversed(range(steps))))
    f.append(tuple(range((len(profile) - 1) * steps, len(profile) * steps)))
    me.from_pydata(v, [], f)
    me.materials.append(bpy.data.materials.new(name))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    for q in me.polygons:
        q.use_smooth = True
    o.modifiers.new("e", "EDGE_SPLIT").split_angle = math.radians(35)
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    return o


def slab(name, outline, depth, bevel=0.02, loc=(0, 0, 0), curve=0.0):
    """Outline [(x, z)] pushed back by `depth`, bevelled; `curve` bends the sides away from the viewer."""
    me = bpy.data.meshes.new(name)
    n = len(outline)
    me.from_pydata([(x, 0, z) for x, z in outline] + [(x, depth, z) for x, z in outline], [], [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)])
    me.materials.append(bpy.data.materials.new(name))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    b = o.modifiers.new("b", "BEVEL")
    b.width, b.segments, b.limit_method = bevel, 4, "ANGLE"
    o.location = loc
    return o


def rounded(w, h, r, cut=0.0, steps=8):
    """Rounded rectangle outline around the origin; `cut` slants the two upper corners."""
    p = []
    top = [(w / 2, h / 2 - cut), (w / 2 - cut, h / 2), (-w / 2 + cut, h / 2), (-w / 2, h / 2 - cut)] if cut else None
    for cx, cz, a0 in ((w / 2 - r, -h / 2 + r, -90), (w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180)):
        if top and cz > 0:
            if cx > 0:
                p += top[:2]
            else:
                p += top[2:]
            continue
        p += [(cx + r * math.cos(math.radians(a0 + 90 * i / steps)), cz + r * math.sin(math.radians(a0 + 90 * i / steps))) for i in range(steps + 1)]
    return p


# glyphs cut into or laid over a render; coordinates 0..1 of the icon
def poly(*pts):
    return lambda d, w, h: d.polygon([(x * w, y * h) for x, y in pts], fill=255)


def cross(x, y, s, t=0.34):
    """Medical cross centred at x, y with size s."""

    def f(d, w, h):
        k = max(w, h)
        d.rectangle((x * w - s * k / 2, y * h - s * k * t / 2, x * w + s * k / 2, y * h + s * k * t / 2), fill=255)
        d.rectangle((x * w - s * k * t / 2, y * h - s * k / 2, x * w + s * k * t / 2, y * h + s * k / 2), fill=255)

    return f


def bolt(x, y, s):
    pts = [(0.12, -0.5), (-0.3, 0.08), (-0.03, 0.08), (-0.12, 0.5), (0.3, -0.1), (0.03, -0.1)]
    return poly(*[(x + a * s, y + b * s) for a, b in pts])


def flame(x, y, s):
    """A flame with a tongue to the right."""
    pts = [(0.02, -0.56), (0.12, -0.30), (0.22, -0.18), (0.26, -0.32), (0.40, -0.02), (0.40, 0.24), (0.24, 0.48), (0, 0.56), (-0.24, 0.48), (-0.40, 0.24), (-0.38, 0.0), (-0.20, -0.22), (-0.08, -0.36)]
    return poly(*[(x + a * s, y + b * s) for a, b in pts])


def turn_arrow(x, y, r, t, a0, a1):
    """Circular arrow (reload): ring segment from a0 to a1 degrees, clockwise, arrow head at the end."""

    def f(d, w, h):
        k = max(w, h)
        n = 60
        rim = lambda q, a: (x * w + q * k * math.cos(math.radians(a)), y * h + q * k * math.sin(math.radians(a)))
        out = [rim(r + t / 2, a0 + (a1 - a0) * i / n) for i in range(n + 1)]
        inn = [rim(r - t / 2, a0 + (a1 - a0) * i / n) for i in range(n + 1)]
        d.polygon(out + inn[::-1], fill=255)
        d.polygon([rim(r + t * 1.45, a1 - 2), rim(r - t * 1.45, a1 - 2), rim(r, a1 + math.degrees(t * 2.3 / r))], fill=255)

    return f


def flat(fn, size=960):
    """An icon that is only a drawing: fn(draw, w, h) paints white on black."""

    def go(name, out):
        write_svg(name, [(glyph((size, size), fn), 1)], (size, size), out)

    return go


def both(*fns):
    def f(d, w, h):
        for q in fns:
            q(d, w, h)

    return f


def shield(x, y, s):
    return poly(*[(x + a * s, y + b * s) for a, b in ((0, -0.56), (0.42, -0.4), (0.42, 0.05), (0.27, 0.36), (0, 0.58), (-0.27, 0.36), (-0.42, 0.05), (-0.42, -0.4))])


def reticle(d, w, h):
    """Scope picture: ring, four posts, centre dot."""
    c = w / 2
    ring = lambda r, v: d.ellipse((c - r * w, c - r * w, c + r * w, c + r * w), fill=v)
    ring(0.40, 255)
    ring(0.325, 0)
    for a in range(4):
        q = lambda x, y: (c + (x if a % 2 == 0 else y) * w * (1 if a < 2 else -1), c + (y if a % 2 == 0 else x) * w * (1 if a < 2 else -1))
        d.polygon([q(0.155, -0.034), q(0.47, -0.034), q(0.47, 0.034), q(0.155, 0.034)], fill=255)
    ring(0.05, 255)


def cloud(x, y, s):
    def f(d, w, h):
        for dx, dy, r in ((-0.27, 0.06, 0.2), (0.02, -0.1, 0.27), (0.29, 0.05, 0.21)):
            d.ellipse(((x + (dx - r) * s) * w, (y + (dy - r) * s) * h, (x + (dx + r) * s) * w, (y + (dy + r) * s) * h), fill=255)
        d.rounded_rectangle(((x - 0.46 * s) * w, (y + 0.02 * s) * h, (x + 0.49 * s) * w, (y + 0.27 * s) * h), radius=0.12 * s * w, fill=255)

    return f


# ---- things the library has no model for
def fuse_head(z, r=0.2):
    """Grenade fuse: neck, safety lever bent down the right side, pull ring on the left."""
    o = [lathe("neck", [(r * 1.15, z), (r * 1.15, z + 0.1), (r * 0.8, z + 0.14), (r * 0.8, z + 0.42)]), prim("cube", "head", loc=(0.06, 0, z + 0.5), scale=(0.34, 0.22, 0.1), bevel=0.04)]
    pts = [(0.34, z + 0.6), (0.56, z + 0.5), (0.74, z + 0.2), (0.8, z - 0.2), (0.8, z - 0.95)]
    me = bpy.data.meshes.new("lever")
    v = []
    for i, (x, q) in enumerate(pts):
        a = pts[max(0, i - 1)]
        b = pts[min(len(pts) - 1, i + 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        n = math.hypot(dx, dz)
        nx, nz = dz / n * 0.055, -dx / n * 0.055
        v += [(x + nx, -0.12, q + nz), (x - nx, -0.12, q - nz), (x - nx, 0.12, q - nz), (x + nx, 0.12, q + nz)]
    me.from_pydata(v, [], [(0, 3, 2, 1), tuple(range(len(v) - 4, len(v)))] + [(4 * i + j, 4 * i + (j + 1) % 4, 4 * i + 4 + (j + 1) % 4, 4 * i + 4 + j) for i in range(len(pts) - 1) for j in range(4)])
    me.materials.append(bpy.data.materials.new("lever"))
    q = bpy.data.objects.new("lever", me)
    bpy.context.scene.collection.objects.link(q)
    o.append(q)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.27, minor_radius=0.055, location=(-0.48, -0.15, z + 0.36), rotation=(math.radians(90), 0, 0))
    t = bpy.context.object
    t.data.materials.append(bpy.data.materials.new("ring"))
    for f in t.data.polygons:
        f.use_smooth = True
    return o + [t]


def b_frag():
    """Classic fragmentation grenade: oval body in raised segments."""
    o = []
    rows, cols = 4, 8
    prof = lambda t: 0.80 * math.sin(math.radians(28 + 124 * t)) ** 0.8  # radius over the height 0..1
    o.append(lathe("core", [(prof(i / 14) * 0.93, i / 14 * 1.7) for i in range(15)]))
    for r_ in range(rows):
        z0, z1 = (r_ + 0.09) / rows, (r_ + 0.91) / rows
        for c in range(cols):
            a0, a1 = 360 / cols * (c + 0.07) + 11, 360 / cols * (c + 0.93) + 11
            v, f = [], []
            n = 6
            for i in range(n + 1):
                z = z0 + (z1 - z0) * i / n
                for j in range(n + 1):
                    a = math.radians(a0 + (a1 - a0) * j / n)
                    v.append((prof(z) * 1.04 * math.cos(a), prof(z) * 1.04 * math.sin(a), z * 1.7))
            f = [(i * (n + 1) + j, i * (n + 1) + j + 1, (i + 1) * (n + 1) + j + 1, (i + 1) * (n + 1) + j) for i in range(n) for j in range(n)]
            me = bpy.data.meshes.new("seg")
            me.from_pydata(v, [], f)
            me.materials.append(bpy.data.materials.new(f"seg{r_}_{c}"))
            q = bpy.data.objects.new("seg", me)
            bpy.context.scene.collection.objects.link(q)
            for p in me.polygons:
                p.use_smooth = True
            o.append(q)
    o += fuse_head(1.62)
    turn(o, (0, 12, 0))
    return o


def b_smoke():
    o = [lathe("can", [(0.52, 0.0), (0.58, 0.05), (0.58, 1.75), (0.52, 1.84), (0.3, 1.9)]), lathe("foot", [(0.6, 0.1), (0.61, 0.1), (0.61, 0.26), (0.6, 0.26)]), lathe("band", [(0.6, 1.44), (0.61, 1.44), (0.61, 1.62), (0.6, 1.62)])]
    o += fuse_head(1.84)
    turn(o, (0, 12, 0))
    return o


def b_cartridge():
    def one(x, z, name):
        case = lathe(name + "c", [(0.30, 0), (0.33, 0.04), (0.33, 0.13), (0.27, 0.17), (0.27, 0.22), (0.33, 0.27), (0.31, 1.62), (0.19, 1.86), (0.185, 2.12)], loc=(x, 0, z))
        tip = lathe(name + "t", [(0.17, 2.12), (0.172, 2.3), (0.155, 2.52), (0.115, 2.74), (0.05, 2.93), (0.012, 3.0)], loc=(x, 0, z))
        return [case, tip]

    o = one(-0.42, 0.0, "a") + one(0.42, -0.32, "b")
    turn(o, (0, 38, 0))
    return o


def b_bandage():
    o = []
    for i, (r0, r1) in enumerate(((0.98, 0.8), (0.78, 0.6), (0.58, 0.36))):
        prof = [(r1, -0.62), (r0, -0.62), (r0, 0.62), (r1, 0.62)]
        q = lathe(f"r{i}", prof, rot=(0, 0, 0))
        # a tube: no caps
        import bmesh

        bm = bmesh.new()
        bm.from_mesh(q.data)
        for f in [f for f in bm.faces if len(f.verts) > 4]:
            bm.faces.remove(f)
        bm.verts.ensure_lookup_table()
        n = 64
        for k in range(n):
            bm.faces.new((bm.verts[k], bm.verts[(k + 1) % n], bm.verts[3 * n + (k + 1) % n], bm.verts[3 * n + k]))
        bm.to_mesh(q.data)
        bm.free()
        o.append(q)
    turn(o, (90 - 24, 0, 0))
    turn(o, (0, 0, -26))
    # the loose end, running out to the right underneath
    n = 24
    me = bpy.data.meshes.new("tail")
    v = []
    for i in range(n + 1):
        t = i / n
        v += [(0.1 + 1.75 * t, -0.55 + 0.06 * math.sin(t * 6), -0.98 + 0.1 * math.sin(t * 5.2)), (0.1 + 1.75 * t, 0.55, -0.70 + 0.1 * math.sin(t * 5.2) + 0.12)]
    me.from_pydata(v, [], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)])
    me.materials.append(bpy.data.materials.new("tail"))
    q = bpy.data.objects.new("tail", me)
    bpy.context.scene.collection.objects.link(q)
    for f in me.polygons:
        f.use_smooth = True
    q.modifiers.new("s", "SOLIDIFY").thickness = 0.08
    o.append(q)
    return o


def b_can():
    body = lathe("body", [(0.50, 0.0), (0.56, 0.05), (0.62, 0.16), (0.62, 2.0), (0.55, 2.16)])
    rim = lathe("rim", [(0.55, 2.16), (0.57, 2.19), (0.57, 2.25), (0.53, 2.27)])
    tab = prim("cube", "tab", loc=(0.1, 0, 2.33), scale=(0.2, 0.1, 0.03), rot=(0, -12, 0), bevel=0.02)
    o = [body, rim, tab]
    turn(o, (0, 10, 0))
    return o


def b_pills():
    jar = lathe("jar", [(0.60, 0.0), (0.66, 0.05), (0.66, 1.25), (0.62, 1.36), (0.5, 1.42)])
    lid = lathe("lid", [(0.62, 1.46), (0.64, 1.49), (0.64, 1.86), (0.60, 1.9)])
    label = lathe("label", [(0.67, 0.2), (0.675, 0.2), (0.675, 1.08), (0.67, 1.08)])
    o = [jar, lid, label]
    for i in range(-4, 5):
        a = i * 18
        o.append(prim("cube", "rib", loc=(0.645 * math.sin(math.radians(a)), -0.645 * math.cos(math.radians(a)), 1.675), scale=(0.02, 0.015, 0.16), rot=(0, 0, a)))
    c1 = lathe("cap1", [(0.02, -0.52), (0.12, -0.5), (0.19, -0.42), (0.22, -0.3), (0.22, -0.02)])
    c2 = lathe("cap2", [(0.22, 0.02), (0.22, 0.3), (0.19, 0.42), (0.12, 0.5), (0.02, 0.52)])
    for c in (c1, c2):
        c.location = (0.86, -1.2, 0.3)
        c.rotation_euler = (0, math.radians(58), 0)
    return o + [c1, c2]


def b_plate():
    o = [slab("plate", rounded(1.5, 1.9, 0.16, cut=0.44), 0.16, bevel=0.07)]
    o.append(slab("face", [(x * 0.74, z * 0.76 - 0.02) for x, z in rounded(1.5, 1.9, 0.12, cut=0.44)], 0.08, bevel=0.03, loc=(0, -0.06, 0)))
    turn(o, (0, 0, 24))
    turn(o, (0, 7, 0))
    return o


def b_medkit():
    """Soft medical bag: body, front pocket, handle, straps."""
    o = [slab("bag", rounded(2.3, 1.55, 0.3), 0.6, bevel=0.14), slab("pocket", rounded(1.75, 0.98, 0.16), 0.14, bevel=0.07, loc=(0, -0.13, -0.14))]
    for x in (-0.99, 0.99):
        o.append(slab("strap", rounded(0.16, 1.52, 0.04), 0.06, bevel=0.02, loc=(x, -0.05, 0)))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.42, minor_radius=0.085, location=(0, 0.3, 0.78), rotation=(math.radians(90), 0, 0))
    h = bpy.context.object
    h.scale = (1, 0.72, 1)
    h.data.materials.append(bpy.data.materials.new("handle"))
    for p in h.data.polygons:
        p.use_smooth = True
    o.append(h)
    return o


def b_magazine():
    objs = weapon("kv7")
    face_right(objs)
    mag = [o for o in objs if o.type == "MESH" and o.name.startswith("mag")]
    for o in objs:
        if o not in mag:
            o.hide_render = True
    turn([o for o in mag], (0, -8, 0))
    return mag


# ---- what goes onto a weapon
def fitting(part, file="kit", rot=(0, 0, 90), without=()):
    """An attachment on its own; the muzzle end points to the right."""

    def build():
        plain = os.path.join(TMP, file + ".glb")
        if not os.path.exists(plain):
            subprocess.run(["node", os.path.join(ROOT, "tools/pack-glb.mjs"), "--unpack", f"{ASSETS}/weapons/{file}.glb", plain], check=True)
        objs = load(plain)
        root = next(o for o in objs if o.name.split(".")[0] == f"a_{part}")
        keep = [root, *root.children_recursive]
        for o in objs:
            if o not in keep:
                bpy.data.objects.remove(o)
            elif o.type == "MESH" and any(w in o.name for w in without):
                o.hide_render = True
        turn(keep, rot)
        return [o for o in keep if o.type == "MESH"]

    return build


def b_mag(kind):
    """A curved steel magazine with pressed ribs, base plate and the top rounds: `ext` with room for more,
    `fast` with a loop to pull at."""

    def build():
        long = kind == "ext"
        size, w, rad = (3.5 if long else 2.3), 0.98, 5.2  # length along the curve, width, radius of the curve

        def at(u, t):
            """Spot on the magazine: u across (-0.5..0.5), t down along the curve."""
            a = t / rad
            r = rad - u * w
            return (rad - r * math.cos(a), -r * math.sin(a))

        def strip(name, u0, u1, t0, t1, depth, y, bevel, steps=22):
            side = [at(u0, t0 + (t1 - t0) * i / steps) for i in range(steps + 1)]
            other = [at(u1, t0 + (t1 - t0) * i / steps) for i in range(steps + 1)]
            return slab(name, side + other[::-1], depth, bevel=bevel, loc=(0, y, 0))

        o = [strip("body", -0.5, 0.5, 0, size, 0.44, 0, 0.05), strip("spine", -0.5, -0.34, 0.35, size - 0.05, 0.1, -0.06, 0.03)]
        n = 6 if long else 4
        for i in range(n):
            t = 0.62 + (size - 1.0) * i / (n - 1)
            o.append(strip(f"rib{i}", -0.2, 0.4, t - 0.065, t + 0.065, 0.12, -0.06, 0.03, 3))
        o.append(strip("foot", -0.6, 0.6, size + 0.04, size + 0.3, 0.6, -0.08, 0.05, 4))
        for i, (x, z) in enumerate(((0.0, 0.16), (0.07, 0.42))):
            o.append(lathe(f"case{i}", [(0.13, 0), (0.15, 0.03), (0.14, 0.5), (0.09, 0.6), (0.09, 0.68)], loc=(x - 0.44, 0.22, z), rot=(0, 82, 0)))
            o.append(lathe(f"tip{i}", [(0.082, 0.68), (0.08, 0.78), (0.05, 0.92), (0.01, 1.0)], loc=(x - 0.44, 0.22, z), rot=(0, 82, 0)))
        if not long:
            x, z = at(0, size + 0.3)
            r = 0.42
            bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.1, location=(x + 0.05, 0.2, z - r * 0.82), rotation=(math.radians(90), 0, 0))
            t = bpy.context.object
            t.data.materials.append(bpy.data.materials.new("loop"))
            for f in t.data.polygons:
                f.use_smooth = True
            o.append(t)
        turn(o, (0, 12, 0))
        return o

    return build


def b_barrel(length):
    """A barrel with its gas block and thread, lying down, muzzle to the right."""

    def build():
        k = length
        o = [lathe("tube", [(0.17, 0), (0.17, 0.5), (0.13, 0.56), (0.13, k * 0.58), (0.105, k * 0.62), (0.105, k - 0.32)], rot=(0, 90, 0)),
             lathe("nut", [(0.22, 0.0), (0.24, 0.03), (0.24, 0.3), (0.22, 0.33)], rot=(0, 90, 0)),
             lathe("thread", [(0.085, k - 0.31), (0.09, k - 0.29), (0.09, k - 0.03), (0.075, k)], rot=(0, 90, 0)),
             prim("cube", "gas", loc=(k * 0.6, 0, 0.07), scale=(0.2, 0.14, 0.17), bevel=0.03),
             prim("cylinder", "pipe", loc=(k * 0.3, 0, 0.21), rot=(0, 90, 0), radius=0.035, depth=k * 0.56)]
        turn(o, (0, -24, 0))
        return o

    return build


# ---- the operator in the poses of the stance buttons
def b_operator(action, frame, tweak=None, gun_at=None, body=(0, 0, 0), elbows=((-0.1, -0.5, -0.8), (0.0, 0.5, -0.9)), kit=("v_vest_plate", "v_helmet_ballistic", "v_backpack", "v_sleeve_long", "v_kneepad_L", "v_kneepad_R")):
    def build():
        objs = load(f"{ASSETS}/characters/operator_ubc.glb")
        arm = next(o for o in objs if o.type == "ARMATURE")
        for o in objs:
            if o.type == "MESH":
                n = o.name.split(".")[0]
                o.hide_render = n.startswith("v_") and n not in kit or o.name.startswith("Icosphere")
                o["part"] = "body"
        act = next(a for a in bpy.data.actions if a.name.split(".")[0].startswith(action))
        arm.animation_data.action = act
        if act.slots:
            arm.animation_data.action_slot = act.slots[0]
        for t in arm.animation_data.nla_tracks:
            t.mute = True
        lo, hi = act.frame_range
        bpy.context.scene.frame_set(int(lo + (hi - lo) * frame))
        pose = {b.name: b.matrix_basis.copy() for b in arm.pose.bones}
        arm.animation_data_clear()
        for b in arm.pose.bones:
            b.matrix_basis = pose[b.name]
        bpy.context.view_layer.update()
        turn([arm], (0, 0, 90))

        def bend(bone, deg, axis=(0, 1, 0)):
            """Turns a bone about a world axis (default: the viewing axis, + = clockwise as seen)."""
            b = arm.pose.bones[bone]
            w = arm.matrix_world @ b.matrix
            p = w.translation.copy()
            q = Quaternion(Vector(axis), math.radians(deg)).to_matrix().to_4x4()
            b.matrix = arm.matrix_world.inverted() @ (Matrix.Translation(p) @ q @ Matrix.Translation(-p) @ w)
            bpy.context.view_layer.update()

        if tweak:
            tweak(bend, arm)
        extra = []
        if gun_at:
            (x, y, z), ang = gun_at
            g = weapon("kv7")
            face_right(g)
            e = {o.name.split(".")[0]: o for o in g if o.type == "EMPTY"}
            off = e["grip_R"].matrix_world.translation.copy()
            turn(g, (0, 0, 0), loc=-off)
            turn(g, (0, ang, 0))
            head = arm.matrix_world @ arm.pose.bones["Head"].head
            turn(g, (0, 0, 0), loc=(head.x + x, head.y + y, head.z + z))
            for side, target, pole in (("r", "grip_R", elbows[0]), ("l", "grip_L", elbows[1])) if elbows else ():
                t = bpy.data.objects.new("ik", None)
                bpy.context.scene.collection.objects.link(t)
                t.location = e[target].matrix_world.translation + Vector((-0.05, 0, -0.03))
                c = arm.pose.bones[f"lowerarm_{side}"].constraints.new("IK")
                c.target, c.chain_count = t, 2
                pl = bpy.data.objects.new("pole", None)
                bpy.context.scene.collection.objects.link(pl)
                pl.location = arm.matrix_world @ arm.pose.bones[f"upperarm_{side}"].head + Vector(pole)
                c.pole_target, c.pole_angle = pl, math.radians(-90)
            for o in g:
                if o.type == "MESH":
                    o["part"] = "gun"
            extra = g
        bpy.context.view_layer.update()
        if any(body):
            turn([o for o in objs + extra if o.parent is None], body)
        return [o for o in objs + extra if o.type == "MESH"]

    return build


def t_prone(bend, arm):
    for b, a in (("spine_01", -10), ("spine_02", -14), ("spine_03", -14), ("neck_01", -20), ("Head", -22)):
        bend(b, a)
    # propped on the elbows, hands up at the rifle
    bend("upperarm_l", -112)
    bend("lowerarm_l", -62)
    bend("upperarm_r", -62)
    bend("lowerarm_r", -112)
    bend("foot_l", 40)
    bend("foot_r", 46)


def t_slide(bend, arm):
    bend("pelvis", -38)
    bend("thigh_l", -58)
    bend("calf_l", 8)
    bend("thigh_r", -78)
    bend("calf_r", 92)
    bend("spine_02", 14)
    bend("Head", 24)


def t_jump(bend, arm):
    bend("spine_01", 10)
    bend("thigh_l", -72)
    bend("calf_l", 74)
    bend("thigh_r", 14)
    bend("calf_r", 42)
    bend("upperarm_l", -70)
    bend("lowerarm_l", -34)
    bend("upperarm_r", 26)
    bend("lowerarm_r", -46)


def b_cylinder():
    """Gas cylinder: shoulder, valve under its guard."""
    body = lathe("body", [(0.40, 0.0), (0.46, 0.05), (0.46, 2.05), (0.43, 2.22), (0.33, 2.38), (0.2, 2.47), (0.15, 2.5)])
    ring = lathe("ring", [(0.2, 2.52), (0.22, 2.54), (0.22, 2.64), (0.2, 2.66)])
    guard = lathe("guard", [(0.27, 2.7), (0.29, 2.72), (0.29, 3.04), (0.25, 3.1)])
    band = lathe("band", [(0.465, 1.62), (0.475, 1.63), (0.475, 1.82), (0.465, 1.83)])
    return [body, ring, guard, band]


def b_tank():
    """Fuel tank on two saddles, seen from the side."""
    body = lathe("body", [(0.12, -1.36), (0.42, -1.3), (0.62, -1.12), (0.7, -0.9), (0.7, 0.9), (0.62, 1.12), (0.42, 1.3), (0.12, 1.36)], rot=(0, 90, 0), loc=(0, 0, 1.16))
    o = [body, prim("cylinder", "hatch", loc=(0.35, 0, 1.94), radius=0.2, depth=0.16), prim("cylinder", "vent", loc=(-0.6, 0, 2.0), radius=0.06, depth=0.34)]
    for x in (-0.8, 0.8):
        o.append(prim("cube", "saddle", loc=(x, -0.05, 0.36), scale=(0.17, 0.62, 0.36), bevel=0.03))
        o.append(lathe("strap", [(0.715, -0.06), (0.725, -0.05), (0.725, 0.05), (0.715, 0.06)], rot=(0, 90, 0), loc=(x, 0, 1.16)))
    o.append(prim("cube", "base", loc=(0, 0, 0.0), scale=(1.2, 0.62, 0.07), bevel=0.03))
    return o


def b_debris():
    """Bricks and a slab coming down."""
    o = [prim("cube", f"brick{i}", loc=(x, 0, z), rot=(4, a, 0), scale=(0.44 * k, 0.24 * k, 0.2 * k), bevel=0.035) for i, (x, z, a, k) in enumerate(((-0.72, 2.3, 24, 1), (0.52, 2.62, -38, 0.9), (0.02, 1.62, -14, 1.05), (0.98, 1.62, 58, 0.8), (-0.98, 1.36, -52, 0.8)))]
    o.append(prim("cube", "slab", loc=(0.1, 0.1, 0.52), rot=(0, 9, 0), scale=(1.22, 0.5, 0.17), bevel=0.04))
    o.append(prim("cube", "ground", loc=(0, 0, 0.0), scale=(1.42, 0.5, 0.06), bevel=0.02))
    return o


def b_vehicle():
    return prop("car_sedan", "props_ext")


figure = dict(square=True, line=9, crease=-0.4, step=0.05, soft=8)

RECIPES = {
    **{"w-" + k: gun(k) for k in ("kv7", "vx9", "m12", "lr50", "sr3", "p9")},
    "g-frag": recipe(b_frag, square=True, line=15, crease=-0.3, step=0.09),
    "g-smoke": recipe(b_smoke, square=True, line=15, crease=-0.3, step=0.09, cut=cloud(0.5, 0.62, 0.36)),
    "g-flash": model("sf_flashbang_grenade", lean=12, crease=-0.3, step=0.06, line=13),
    "m-bandage": recipe(b_bandage, square=True, line=13, step=0.05),
    "m-firstaid": model("td_first_aid_case", rot=(0, 0, 180), line=13, crease=-0.2, step=0.05, cut=cross(0.5, 0.63, 0.3)),
    "m-medkit": recipe(b_medkit, square=True, line=13, step=0.05, crease=-0.2, cut=cross(0.5, 0.60, 0.27)),
    "m-drink": recipe(b_can, square=True, line=13, step=0.05, crease=-0.2, cut=bolt(0.5, 0.55, 0.42)),
    "m-pills": recipe(b_pills, square=True, line=12, step=0.05, crease=-0.2, cut=cross(0.38, 0.66, 0.2)),
    "plate": recipe(b_plate, square=True, line=15, step=0.012, crease=0.93, cut=shield(0.49, 0.53, 0.34)),
    "vest": model("sf_tactical_plate_carrier_vest_game_r", rot=(0, 0, 180), crease=-0.3, step=0.06),
    # what else kills on a map (apps/game-client/src/ui/causes.ts)
    "c-barrel": recipe(lambda: prop("barrel"), square=True, line=13, step=0.03, crease=-0.2, cut=flame(0.5, 0.54, 0.36)),
    "c-cylinder": recipe(b_cylinder, square=True, line=13, step=0.05, crease=-0.2, cut=flame(0.5, 0.62, 0.24)),
    "c-tank": recipe(b_tank, square=True, line=12, step=0.05, crease=-0.2, cut=flame(0.5, 0.46, 0.3)),
    "c-vehicle": recipe(b_vehicle, square=True, inset=0.98, line=9, step=0.03, crease=0.2, add=both(flame(0.36, 0.27, 0.2), flame(0.57, 0.21, 0.32))),
    "c-debris": recipe(b_debris, square=True, line=12, step=0.05, crease=-0.2),
    # attachments (results, gunsmith)
    "x-reddot": recipe(fitting("reddot", rot=(0, 0, 128)), square=True, line=12, crease=0.1, step=0.05),
    "x-holo": recipe(fitting("holo", rot=(0, 0, 128)), square=True, line=12, crease=0.1, step=0.05),
    "x-ranger3x": recipe(fitting("ranger"), square=True, line=11, crease=0.0, step=0.04),
    "x-comp": recipe(fitting("comp", rot=(0, 0, 66)), square=True, line=12, crease=0.0, step=0.05),
    "x-flashhider": recipe(fitting("flash", rot=(0, 0, 66)), square=True, line=12, crease=0.0, step=0.05),
    "x-suppressor": recipe(fitting("suppressor", rot=(0, 0, 74)), square=True, line=11, crease=0.0, step=0.05),
    "x-vgrip": recipe(fitting("vgrip", "a_vgrip", rot=(0, 0, 112)), square=True, line=12, crease=0.0, step=0.05),
    "x-agrip": recipe(fitting("agrip", "a_agrip", rot=(0, 0, 112)), square=True, line=12, crease=0.0, step=0.05),
    "x-laser": recipe(fitting("laser", "a_laser", rot=(8, 0, 38), without=("beam",)), square=True, line=12, crease=0.3, step=0.02),
    "x-longbarrel": recipe(b_barrel(4.4), square=True, line=10, crease=-0.2, step=0.05),
    "x-shortbarrel": recipe(b_barrel(2.3), square=True, inset=0.8, line=12, crease=-0.2, step=0.05),
    "x-extmag": recipe(b_mag("ext"), square=True, line=9, crease=0.0, step=0.02, specks=200),
    "x-fastmag": recipe(b_mag("fast"), square=True, line=9, crease=0.0, step=0.02, specks=200),
    "a-fire": recipe(b_cartridge, square=True, line=13, step=0.06, crease=-0.2),
    "a-aim": flat(reticle),
    "a-melee": model("td_combat_knife", rot=(0, 0, 90), lean=-45, line=12, crease=-0.2),
    "a-reload": recipe(b_magazine, square=True, inset=0.62, line=15, crease=0.0, step=0.03, add=both(turn_arrow(0.5, 0.5, 0.42, 0.075, -60, 62), turn_arrow(0.5, 0.5, 0.42, 0.075, 120, 242))),
    "s-stand": recipe(b_operator("Idle_Loop", 0.2, gun_at=((0.22, -0.08, -0.14), 0)), **figure),
    "s-crouch": recipe(b_operator("Crouch_Idle", 0.2, gun_at=((0.22, -0.08, -0.12), 0)), **figure),
    "s-prone": recipe(b_operator("Idle_Loop", 0.2, tweak=t_prone, gun_at=((0.14, -0.08, 0.2), -90), elbows=None, body=(0, 90, 0)), **figure),
    "s-jump": recipe(b_operator("Jump_Loop", 0.5, tweak=t_jump), **figure),
    "s-sprint": recipe(b_operator("Sprint_Loop", 0.3), **figure),
    "s-slide": recipe(b_operator("Idle_Loop", 0.2, tweak=t_slide), **figure),
}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--cache", default="")
    ap.add_argument("--out", default=os.path.join(ROOT, "apps/game-client/src/ui/icons"))
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:])
    only = set(filter(None, a.only.split(",")))
    CACHE = a.cache
    os.makedirs(a.out, exist_ok=True)
    if CACHE:
        os.makedirs(CACHE, exist_ok=True)
    for k, fn in RECIPES.items():
        if only and k not in only:
            continue
        reset()
        fn(k, a.out)
