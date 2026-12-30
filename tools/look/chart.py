"""Takes the pictures of an island for its map: from straight above (minimap) and aslant from the south (map screen). The ground comes from
plan.py; houses, walls and trees stand where the map has them. Called by plan.ts. Needs Blender as a Python module, numpy, scipy, Pillow."""
import json
import math
import os
import sys

import bpy
import numpy as np
from PIL import Image
from scipy import ndimage as nd

DIR, OUT = sys.argv[1:3]
M = json.load(open(f"{DIR}/map.json"))
NX, NZ, CELL, X0, Z0 = M["nx"], M["nz"], M["cell"], M["x0"], M["z0"]
WX, WZ = (NX - 1) * CELL, (NZ - 1) * CELL
# ui/hud/chart.ts counts with the same numbers: how steep one looks down, how much higher than they are heights are drawn
TILT, HIGH = math.radians(48), 1.9
# (houses would be lost between the mountains)
TALL = 1.9
WIDE, SMALL = 4800, 1720
QUICK = float(os.environ.get("QUICK", 1))
rng = np.random.default_rng(5)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene


def material(name, colour=None, rough=0.9, **more):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Specular IOR Level"].default_value = more.get("spec", 0.25)
    if colour:
        b.inputs["Base Color"].default_value = (*[(c / 255) ** 2.2 for c in colour], 1)
    return m, m.node_tree, b


def mesh(name, v, f, mats=(), smooth=False):
    me = bpy.data.meshes.new(name)
    v, f = np.asarray(v, np.float32), np.asarray(f, np.int32)
    n = f.shape[1]
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, n, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.full(len(f), smooth))
    me.update(calc_edges=True)
    for m in mats:
        me.materials.append(m)
    o = bpy.data.objects.new(name, me)
    S.collection.objects.link(o)
    return o


# ---------------------------------------------------------------- the ground
nx, nz = (NX - 1) * 2 + 1, (NZ - 1) * 2 + 1
Z = np.fromfile(f"{DIR}/fine.f32", np.float32).reshape(nz, nx) * HIGH
xs, zs = np.meshgrid(X0 + np.arange(nx) * CELL / 2, Z0 + np.arange(nz) * CELL / 2)
i = np.arange(nx * nz, dtype=np.int32).reshape(nz, nx)
o = mesh("ground", np.stack([xs, zs, Z], -1).reshape(-1, 3), np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4), smooth=True)
m, T, b = material("ground")
L = T.links


def picture(name, colour=True):
    t = T.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(f"{DIR}/{name}.png")
    t.interpolation = "Cubic"
    if not colour:
        t.image.colorspace_settings.name = "Non-Color"
    L.new(at.outputs[0], t.inputs[0])
    return t


geo = T.nodes.new("ShaderNodeNewGeometry")
at = T.nodes.new("ShaderNodeMapping")
at.vector_type = "TEXTURE"
at.inputs["Location"].default_value = (X0, Z0, 0)
at.inputs["Scale"].default_value = (WX, WZ, 1)
L.new(geo.outputs["Position"], at.inputs[0])
L.new(picture("colour").outputs[0], b.inputs["Base Color"])
water, lava = picture("water", False), picture("lava", False)
r = T.nodes.new("ShaderNodeMapRange")
r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = 0.95, 0.24
L.new(water.outputs[0], r.inputs["Value"])
L.new(r.outputs[0], b.inputs["Roughness"])
wave = T.nodes.new("ShaderNodeTexNoise")
wave.inputs["Scale"].default_value, wave.inputs["Detail"].default_value = 0.045, 6
L.new(geo.outputs["Position"], wave.inputs["Vector"])
k = T.nodes.new("ShaderNodeMath")
k.operation = "MULTIPLY"
k.inputs[1].default_value = 0.5
L.new(water.outputs[0], k.inputs[0])
bump = T.nodes.new("ShaderNodeBump")
bump.inputs["Distance"].default_value = 7
L.new(k.outputs[0], bump.inputs["Strength"])
L.new(wave.outputs[0], bump.inputs["Height"])
L.new(bump.outputs[0], b.inputs["Normal"])
b.inputs["Emission Color"].default_value = (1, 0.17, 0.02, 1)
e = T.nodes.new("ShaderNodeMath")
e.operation = "MULTIPLY"
e.inputs[1].default_value = 2.2
L.new(lava.outputs[0], e.inputs[0])
L.new(e.outputs[0], b.inputs["Emission Strength"])
o.data.materials.append(m)


def ground(x, z):
    return nd.map_coordinates(Z, [(np.asarray(z) - Z0) / CELL * 2, (np.asarray(x) - X0) / CELL * 2], order=1, mode="nearest")


# ---------------------------------------------------------------- what is built: every box of the map, by what it is made of
PAINT = {
    "brick": (172, 96, 72), "plaster": (226, 214, 192), "concrete": (186, 184, 176), "corrugated": (140, 154, 164), "superstructure": (226, 228, 226), "steel_dark": (78, 84, 92),
    "steel_yellow": (222, 160, 44), "hull": (52, 74, 104), "hull_red": (158, 52, 38), "crate": (168, 130, 84), "glass": (86, 128, 150), "asphalt": (92, 92, 92), "gravel": (150, 142, 128),
}
CUBE = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], np.float32)
FACES = np.array([[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], np.int32)
kinds = {}
for q in M["boxes"]:
    kinds.setdefault(q[6] if q[6] in PAINT else "concrete", []).append(q)
for kind, rows in kinds.items():
    a = np.array([[q[0], q[1], q[2], q[3], q[4], q[5], q[7]] for q in rows], np.float32)
    foot = ground((a[:, 0] + a[:, 2]) / 2, (a[:, 1] + a[:, 3]) / 2)
    # houses keep their own height, and stand on ground that is drawn higher than it is
    low = np.stack([a[:, 0], a[:, 1], foot + (a[:, 4] - a[:, 6]) * TALL - 0.5], -1)
    top = np.stack([a[:, 2], a[:, 3], foot + (a[:, 5] - a[:, 6]) * TALL], -1)
    v = low[:, None] + CUBE[None] * (top - low)[:, None]
    f = FACES[None] + (np.arange(len(a)) * 8)[:, None, None].astype(np.int32)
    mt, t, bs = material("b_" + kind, PAINT[kind], 0.22 if kind == "glass" else 0.8, spec=0.6 if kind == "glass" else 0.25)
    if kind in ("plaster", "concrete", "brick"):
        # no two houses in quite the same colour
        info, ramp, mixer = t.nodes.new("ShaderNodeVertexColor"), None, None
        info.layer_name = "tint"
        t.links.new(info.outputs[0], bs.inputs["Base Color"])
    ob = mesh("b_" + kind, v.reshape(-1, 3), f.reshape(-1, 4), [mt])
    if kind in ("plaster", "concrete", "brick"):
        # one house, one colour: by the block of ground it stands on
        cell = (np.floor(a[:, 0] / 26) * 7919 + np.floor(a[:, 1] / 26) * 104729).astype(np.int64)
        pick = (np.abs(cell) * 2654435761 % 2**32) / 2**32
        warm = np.array([[1.02, 0.98, 0.9], [0.98, 0.86, 0.72], [0.86, 0.9, 0.96], [1, 0.93, 0.8], [0.8, 0.8, 0.8], [0.94, 0.78, 0.68]])[(pick * 5.999).astype(int)]
        c = (np.array(PAINT[kind]) / 255 * (warm if kind == "plaster" else 0.88 + 0.24 * pick[:, None])) ** 2.2
        layer = ob.data.color_attributes.new("tint", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.repeat(np.concatenate([c, np.ones((len(c), 1))], 1), 8, axis=0).astype(np.float32).ravel())

# ---------------------------------------------------------------- what grows
def crown(kind):
    v, f = [], []
    def cone(z0, z1, r0, r1, n=9):
        base = len(v)
        for j in range(n):
            a = 2 * math.pi * j / n
            w = 1 + 0.16 * rng.standard_normal()
            v.append((r0 * w * math.cos(a), r0 * w * math.sin(a), z0))
            v.append((r1 * math.cos(a), r1 * math.sin(a), z1))
        for j in range(n):
            a, b_ = base + 2 * j, base + 2 * ((j + 1) % n)
            f.append((a, b_, b_ + 1, a + 1))
    if kind == "pine":
        for z0, z1, r0, r1 in ((1.5, 6, 2.9, 1.0), (4.5, 9, 2.3, 0.6), (7.6, 13, 1.6, 0.02)):
            cone(z0, z1, r0, r1)
        return v, f
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1)
    ob = bpy.context.object
    p = np.array([q.co[:] for q in ob.data.vertices])
    n = 1 + 0.17 * rng.standard_normal(len(p))
    p = p * n[:, None] * ((3.8, 3.8, 3.1) if kind == "broad" else (1.6, 1.6, 1.1) if kind == "rock" else (1.7, 1.7, 1.3))
    p[:, 2] += 4.4 if kind == "broad" else 0.6
    fs = [tuple(q.vertices) + (q.vertices[2],) for q in ob.data.polygons]
    fs = [tuple(q.vertices) for q in ob.data.polygons]
    bpy.data.objects.remove(ob)
    return p, fs


def plant(kind, colour, rows, n=3):
    """`rows`: x, z, scale. As many copies as there are places, in `n` shapes, each turned and coloured a little differently."""
    if not len(rows):
        return
    rows = np.asarray(rows, np.float32)
    for part in range(n):
        q = rows[part::n]
        v, f = crown(kind)
        v, f = np.asarray(v, np.float32), np.asarray(f, np.int32)
        a = rng.random(len(q)) * 2 * np.pi
        c, s = np.cos(a), np.sin(a)
        p = np.empty((len(q), len(v), 3), np.float32)
        p[..., 0] = (v[None, :, 0] * c[:, None] - v[None, :, 1] * s[:, None]) * q[:, 2:3] + q[:, 0:1]
        p[..., 1] = (v[None, :, 0] * s[:, None] + v[None, :, 1] * c[:, None]) * q[:, 2:3] + q[:, 1:2]
        p[..., 2] = v[None, :, 2] * q[:, 2:3] + ground(q[:, 0], q[:, 1])[:, None]
        mt, t, bs = material(f"{kind}{part}", None, 0.95, spec=0.1)
        node = t.nodes.new("ShaderNodeVertexColor")
        node.layer_name = "tint"
        t.links.new(node.outputs[0], bs.inputs["Base Color"])
        ob = mesh(f"{kind}{part}", p.reshape(-1, 3), (f[None] + (np.arange(len(q)) * len(v))[:, None, None].astype(np.int32)).reshape(-1, f.shape[1]), [mt])
        col = (np.array(colour) / 255 * (0.8 + 0.45 * rng.random((len(q), 1))) * (1 + 0.12 * rng.standard_normal((len(q), 3)))).clip(0.01, 1) ** 2.2
        ob.data.color_attributes.new("tint", "FLOAT_COLOR", "POINT").data.foreach_set("color", np.repeat(np.concatenate([col, np.ones((len(q), 1))], 1), len(v), axis=0).astype(np.float32).ravel())


at_ = lambda *t: [(p[1], p[2], max(0.8, p[4]) * BIGGER.get(p[0], 1)) for p in M["props"] if p[0] in t]
BIGGER = {"tree_pine": 1.75, "tree_broad": 1.8, "tree_dead": 1, "bush": 1.4, "rock": 1.6, "rock_shore": 2.0}
# the wood is a wood: between the trees one can walk round there are those the map only knows as its floor
forest = np.fromfile(f"{DIR}/m.u8", np.uint8).reshape(NZ, NX) == M["mats"]["forest"]
inner = nd.binary_erosion(forest, iterations=2)
jz, jx = np.nonzero(inner)
line = np.concatenate([np.stack([np.interp(np.linspace(0, len(l["pts"]) - 1, 400), range(len(l["pts"])), [p[k_] for p in l["pts"]]) for k_ in (0, 1)], -1) for l in M["lines"]])
from scipy.spatial import cKDTree
ways = cKDTree(line)
pick = rng.random(len(jx)) < 0.36
wood = np.stack([X0 + (jx + rng.random(len(jx))) * CELL, Z0 + (jz + rng.random(len(jx))) * CELL], -1)[pick]
wood = wood[ways.query(wood)[0] > 11]
# and between the trees of the open country there is young growth, thicker where the map has trees
near = np.array([(p[1], p[2]) for p in M["props"] if p[0] in ("tree_pine", "tree_broad")])
young = np.repeat(near, 3, 0) + rng.standard_normal((len(near) * 3, 2)) * 17
mats = np.fromfile(f"{DIR}/m.u8", np.uint8).reshape(NZ, NX)
cell = lambda q: (np.clip(np.round((q[:, 1] - Z0) / CELL).astype(int), 0, NZ - 1), np.clip(np.round((q[:, 0] - X0) / CELL).astype(int), 0, NX - 1))
young = young[(mats[cell(young)] == M["mats"]["grass"]) & (ways.query(young)[0] > 12)]
plant("bush", (74, 100, 48), [(x, z, 1.1 + 1.1 * rng.random()) for x, z in young], 4)
plant("pine", (62, 104, 52), at_("tree_pine") + [(x, z, 1.2 + 0.75 * rng.random()) for x, z in wood], 5)
plant("broad", (104, 142, 56), at_("tree_broad"), 5)
plant("bush", (104, 130, 66), at_("bush"))
plant("rock", (150, 142, 128), at_("rock", "rock_shore", "rock_small"), 5)

# ---------------------------------------------------------------- light and cameras
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.angle, sun.data.color = 5.0, math.radians(0.8), (1, 0.87, 0.68)
# (from the west, a little behind the viewer's left shoulder: what one looks at is lit, and everything has a side in the shade)
sun.rotation_euler = (math.radians(57), 0, math.radians(-74))
S.collection.objects.link(sun)
w = bpy.data.worlds.new("sky")
S.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.6, 0.9, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.6
S.render.engine = "CYCLES"
S.cycles.samples = int(48 * QUICK)
S.cycles.use_denoising = True
S.cycles.max_bounces, S.cycles.diffuse_bounces = 3, 2
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Medium High Contrast"
S.view_settings.exposure = -0.12
S.render.image_settings.file_format = "PNG"
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type, cam.data.clip_end = "ORTHO", 20000
S.collection.objects.link(cam)
S.camera = cam


def shoot(name, steep, wide):
    high = round(wide * WZ * math.sin(steep) / WX)
    S.render.resolution_x, S.render.resolution_y = round(wide * QUICK), round(high * QUICK)
    cam.data.ortho_scale = max(WX, WZ * math.sin(steep))
    look = np.array([0, math.cos(steep), -math.sin(steep)])
    mid = np.array([X0 + WX / 2, Z0 + WZ / 2, 0])
    cam.location = mid - look * 6000
    cam.rotation_euler = (math.pi / 2 - steep, 0, 0)
    S.render.filepath = f"{DIR}/{name}.png"
    bpy.ops.render.render(write_still=True)
    return Image.open(f"{DIR}/{name}.png").convert("RGB")


def fog(h_, w_, scale, octaves=6):
    a, amp = np.zeros((h_, w_), np.float32), 1
    for o_ in range(octaves):
        s_ = max(scale / 2**o_, 1.5)
        g_ = rng.random((int(h_ / s_) + 4, int(w_ / s_) + 4)).astype(np.float32)
        yy, xx = np.meshgrid(np.arange(h_) / s_, np.arange(w_) / s_, indexing="ij")
        a += amp * nd.map_coordinates(g_, [yy, xx], order=2, mode="reflect")
        amp *= 0.56
    return (a - a.min()) / (a.max() - a.min())


def finish(pic):
    """What a photograph from the air has besides: smoke over the volcano, clouds over the open sea, a darker rim, stronger colours."""
    a = np.asarray(pic, np.float32) / 255
    h_, w_ = a.shape[:2]
    grey = a @ np.array([0.3, 0.59, 0.11], np.float32)
    a = grey[..., None] + (a - grey[..., None]) * 1.04
    a = np.clip(a, 0, 1)
    a = a * 0.75 + (a * a * (3 - 2 * a)) * 0.25
    soft = np.stack([nd.gaussian_filter(np.clip(a[..., c] - 0.72, 0, 1), w_ / 260) for c in range(3)], -1)
    a = a + soft * 0.3
    yy, xx = np.meshgrid(np.linspace(-1, 1, h_), np.linspace(-1, 1, w_), indexing="ij")
    k = w_ / WX
    # the island, for the clouds to stay away from: nobody is to look for a place under one
    zz = np.fromfile(f"{DIR}/fine.f32", np.float32).reshape(nz, nx)[::16, ::16] > 0.6
    far = nd.distance_transform_edt(~zz) * CELL * 8
    rows = (np.linspace(1, 0, h_) * (far.shape[0] - 1))
    away = nd.map_coordinates(far, np.meshgrid(rows, np.linspace(0, far.shape[1] - 1, w_), indexing="ij"), order=1)
    f_ = fog(h_, w_, w_ / 7)
    cloud = np.clip((f_ - 0.4) * 3.4, 0, 1) * np.clip((away - 150) / 260, 0, 1) * np.clip((np.maximum(np.abs(xx), np.abs(yy)) - 0.6) / 0.3, 0, 1)
    shade = np.clip(0.72 + 0.5 * (f_ - np.roll(f_, (w_ // 150, w_ // 150), (0, 1))) * 6, 0.5, 1)
    a = a * (1 - 0.8 * cloud[..., None]) + shade[..., None] * np.array([0.84, 0.89, 0.95]) * 0.8 * cloud[..., None]
    for q in M["features"]:
        if q["kind"] != "smoke":
            continue
        up_ = float(ground([q["pos"]["x"]], [q["pos"]["z"]])[0])
        x_, y_ = (q["pos"]["x"] - X0) * k, h_ - ((q["pos"]["z"] - Z0) * math.sin(TILT) + up_ * math.cos(TILT)) * k
        gx, gy = np.meshgrid(np.arange(w_) - x_, y_ - np.arange(h_))
        t_ = np.clip(gy / (330 * k), 0, 1.6)  # how far up the plume
        mid_ = gx - gy * 0.55 - (fog(h_, w_, 90 * k, 3) - 0.5) * 70 * k * t_
        body = np.exp(-(mid_ / ((26 + 95 * t_) * k)) ** 2) * (gy > -14 * k) * np.clip(1.5 - t_, 0, 1) * np.clip(gy / (30 * k) + 0.6, 0, 1)
        puff = np.clip(body * (0.35 + 1.5 * fog(h_, w_, 60 * k, 5)) - 0.22, 0, 0.82)
        lit_ = np.clip(0.42 + 0.4 * fog(h_, w_, 40 * k, 4) + 0.12 * t_, 0, 0.9)
        glow = np.exp(-(gx**2 + gy**2) / (70 * k) ** 2) * 0.35
        a = a * (1 - puff[..., None]) + (lit_[..., None] * np.array([0.8, 0.8, 0.82]) + glow[..., None] * np.array([1, 0.3, 0.05])) * puff[..., None]
        a += glow[..., None] * np.array([0.7, 0.2, 0.03])
    a *= (1 - 0.34 * np.clip((xx**2 + yy**2) / 1.7 - 0.25, 0, 1))[..., None]
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


pic = finish(shoot("chart", TILT, WIDE))
# the whole of it, small, and pieces of the large one for whoever looks closer (ui/hud/bigmap.ts: COLS, ROWS)
COLS, ROWS = 4, 3
pic.resize((2048, round(2048 * pic.height / pic.width)), Image.LANCZOS).save(f"{OUT}.chart.webp", quality=84, method=6)
sizes = [os.path.getsize(f"{OUT}.chart.webp")]
if QUICK == 1:
    for j in range(ROWS):
        for i in range(COLS):
            box = [round(q) for q in (i * pic.width / COLS, j * pic.height / ROWS, (i + 1) * pic.width / COLS, (j + 1) * pic.height / ROWS)]
            name = f"{OUT}.chart-{i}{j}.webp"
            pic.crop(box).save(name, quality=80, method=6)
            sizes.append(os.path.getsize(name))
print("chart", pic.size, [round(q / 1024) for q in sizes], "KB")
if QUICK == 1:
    pic = shoot("plan", math.pi / 2, SMALL).transpose(Image.FLIP_TOP_BOTTOM)  # (the minimap keeps the south on top)
    pic.save(f"{OUT}.plan.webp", quality=86, method=6)
    print("plan", pic.size, round(os.path.getsize(f"{OUT}.plan.webp") / 1024), "KB")
