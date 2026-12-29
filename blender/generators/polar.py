"""
Station Halvard (packages/game-core/src/maps/coldStorage.ts): what no library has.

    /home/user/.venv-blender/bin/python blender/generators/polar.py [out.glb]

  polar_boiler            the old boiler, 4.8 x 3.4 m and 3.6 m high, its doors to -x
  polar_board             the valve board, 3.6 m wide, a wheel per loop at x -1.1, 0, 1.1 on its -z side
  polar_generator         diesel, 4 m along x, its panel to -z
  polar_gate, _small      insulated sliding doors 2.6 and 1.8 m wide, both sides alike; origin on the floor, in the middle
  polar_lever             the handle beside a door, sticks out along -z ... +z is the wall
  polar_door_locked       a steel door with a bar across it, its face to +z
  polar_rack0..2          1.2 m of shelf (along z), 1.1 m deep, 2.7 m high, with boxes, tubes of ice cores, jars
  polar_vent, _unit       on the roofs: a round ventilator 1.6 m, a cooler of 2.6 x 1.5 m
  polar_radome            a ball of panels over a dish, two of its sides open; origin on the roof
  polar_tank              fuel, 4.6 m along x on a sledge of steel
  polar_tent, _rig, _drill, _sledge   the drill camp; polar_hut, _mast: the weather station
  polar_drums             four drums on a pallet, one of them blue
  polar_post, _rope       a post with a rag; 6 m of rope along +z which sags
  polar_oil_lamp          a lamp of the first station, hangs from its origin; polar_lamp: head of a lamp post, light at its origin

Coordinates below are the game's: x, height, z. Materials named like the game's own surfaces (steel, dark, yellow, orange, red, blue,
green, white, tank, rust, wood; materialTable.ts, prop_*) are laid on there in metres.
"""
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "lib")]
import fl  # noqa: E402
import bmesh  # noqa: E402  (there once bpy is)
from mathutils import Vector  # noqa: E402

bpy = fl.bpy
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "apps/game-client/public/assets/props/polar.glb")
fl.reset()
fl._auto_smooth = lambda o, angle=40: o.data.set_sharp_from_angle(angle=math.radians(angle))
M = {k: fl.mat(k, c, rough=0.5) for k, c in dict(steel="#5a6064", dark="#41464a", yellow="#c08f27", orange="#b9501f", red="#8c2a22", blue="#2a4d74", green="#3a573f", white="#cfcfc8", tank="#4a4e51", rust="#6b3a26", wood="#8a7250").items()}
M |= {
    "chrome": fl.mat("plchrome", "#b9bec1", rough=0.28, metal=1), "brass": fl.mat("plbrass", "#a98544", rough=0.35, metal=1), "black": fl.mat("plblack", "#17191b", rough=0.6),
    "face": fl.mat("plface", "#eceae0", rough=0.5), "ink": fl.mat("plink", "#22262a", rough=0.6), "card": fl.mat("plcard", "#a08158", rough=0.9), "foam": fl.mat("plfoam", "#dfe5e8", rough=0.85),
    "lid": fl.mat("pllid", "#2f6f8f", rough=0.5), "core": fl.mat("plcore", "#bcd6e0", rough=0.2), "jar": fl.mat("pljar", "#9db8b4", rough=0.1), "canvas": fl.mat("plcanvas", "#b3672b", rough=0.95),
    "skin": fl.mat("plskin", "#e6e9e8", rough=0.45), "snow": fl.mat("plsnow", "#eef3f7", rough=0.95), "rag": fl.mat("plrag", "#c8451f", rough=0.95), "rope": fl.mat("plrope", "#8f7a55", rough=0.95),
    "fire": fl.mat("plfire", "#2a0d04", emission="#ff6a1f", emission_strength=2.4), "amber": fl.mat("plamber", "#ffe3b0", emission="#ffb45e", emission_strength=2.0), "lens": fl.mat("pllens", "#fff3df", emission="#ffd39a", emission_strength=2.2),
    "screen": fl.mat("plscreen", "#0b2a20", emission="#3fd693", emission_strength=0.7), "rubber": fl.mat("plrubber", "#26282a", rough=0.9), "frost": fl.mat("plfrost", "#dbe5ea", rough=0.8),
}
DONE = []


def close():
    """Makes one mesh per material of the model begun last."""
    if DONE:
        n = fl.tri_count([q for q in fl.descendants(DONE[-1]) if q.type == "MESH"])
        fl.box_uv and [fl.box_uv(q, 1.0) for q in fl.descendants(DONE[-1]) if q.type == "MESH" and not q.data.uv_layers]
        bpy.context.view_layer.update()
        fl.consolidate(DONE[-1], ())
        print(DONE[-1].name, n, len(fl.descendants(DONE[-1])))


def root(name):
    close()
    DONE.append(fl.empty("p_" + name))
    return DONE[-1]


def b(p):
    """Game to Blender: height is z there, and the game's +z is -y."""
    return (p[0], -p[2], p[1])


def mesh(n, verts, faces, mat, parent, uvs=None, smooth=False, sharp=None, normals=None):
    """`verts` in the game's coordinates, faces counter-clockwise seen from outside there."""
    me = bpy.data.meshes.new(n)
    me.from_pydata([b(v) for v in verts], [], [tuple(f) for f in faces])
    if uvs:
        l = me.uv_layers.new(name="UVMap")
        for p in me.polygons:
            for i in p.loop_indices:
                l.data[i].uv = uvs[me.loops[i].vertex_index]
    o = bpy.data.objects.new(n, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    me.materials.append(M[mat])
    if smooth or sharp or normals:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    if sharp:
        fl._auto_smooth(o, sharp)
    if normals:
        me.normals_split_custom_set_from_vertices([Vector(b(v)).normalized() for v in normals])
    return o


def outward(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    return o


def tube(n, pts, r, mat, parent, verts=6, r2=None, cap=True):
    """A bent pole through points, getting thinner towards its end."""
    P = [Vector(p) for p in pts]
    k, vs, fs = len(P), [], []
    side = None
    for i, p in enumerate(P):
        d = (P[min(i + 1, k - 1)] - P[max(i - 1, 0)]).normalized()
        a = (side or (Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))))
        a = (a - d * a.dot(d)).normalized()
        side, c = a, d.cross(a)
        q = r + ((r2 if r2 is not None else r) - r) * i / max(1, k - 1)
        for j in range(verts):
            t = 2 * math.pi * j / verts
            vs.append(tuple(p + (a * math.cos(t) + c * math.sin(t)) * q))
    for i in range(k - 1):
        for j in range(verts):
            fs.append((i * verts + j, i * verts + (j + 1) % verts, (i + 1) * verts + (j + 1) % verts, (i + 1) * verts + j))
    if cap:
        fs += [tuple(range(verts)), tuple((k - 1) * verts + j for j in reversed(range(verts)))]
    return outward(mesh(n, vs, fs, mat, parent, sharp=50))


def box(n, c, s, mat, parent, bevel=0.0):
    return fl.box(n, (s[0], s[2], s[1]), b(c), M[mat], parent=parent, bevel=bevel)


def upright(n, r, h, at, mat, parent, verts=20, r2=None, bevel=0.0):
    return fl.cyl(n, r, h, b((at[0], at[1] + h / 2, at[2])), M[mat], axis="Z", verts=verts, parent=parent, r2=r2, bevel=bevel)


def disc(n, r, d, at, mat, parent, axis="z", verts=20, r2=None, bevel=0.0):
    """A drum along one of the game's axes, its middle at `at`."""
    return fl.cyl(n, r, d, b(at), M[mat], axis={"x": "X", "z": "Y", "y": "Z"}[axis], verts=verts, parent=parent, r2=r2, bevel=bevel)


def wheel(n, at, r, mat, parent, normal="z", spokes=4, thick=0.02):
    """A hand wheel, seen along `normal`."""
    p = lambda t, q: (at[0] + q * math.cos(t), at[1] + q * math.sin(t), at[2]) if normal == "z" else (at[0], at[1] + q * math.sin(t), at[2] + q * math.cos(t))  # noqa: E731
    tube(n, [p(2 * math.pi * j / 20, r) for j in range(21)], thick, mat, parent, 6, cap=False)
    for j in range(spokes):
        t = math.pi * 2 / spokes * j + 0.4
        tube(f"{n}s{j}", [p(t, 0.01), p(t, r)], thick * 0.7, mat, parent, 5)
    disc(n + "h", r * 0.2, thick * 3, at, mat, parent, normal, 10)


def gauge(n, at, r, parent, to=-1, needle=0.6):
    """A round instrument whose face looks along z (`to`)."""
    x, y, z = at
    disc(n + "b", r, 0.05, (x, y, z), "brass", parent, "z", 18)
    disc(n + "f", r * 0.86, 0.006, (x, y, z + to * 0.027), "face", parent, "z", 18)
    for i in range(9):
        t = math.radians(225 - 270 * i / 8)
        box(f"{n}t{i}", (x + math.cos(t) * r * 0.7, y + math.sin(t) * r * 0.7, z + to * 0.031), (0.012, 0.012, 0.004), "ink", parent)
    t = math.radians(225 - 270 * needle)
    tube(n + "n", [(x, y, z + to * 0.034), (x + math.cos(t) * r * 0.68, y + math.sin(t) * r * 0.68, z + to * 0.034)], 0.005, "red", parent, 4)


# ---------------------------------------------------------------- the boiler house
r = root("polar_boiler")
for x in (-1.5, 0, 1.5): box(f"cradle{x}", (x, 0.22, 0), (0.3, 0.44, 2.5), "dark", r, 0.02)
disc("shell", 1.42, 4.1, (0.05, 1.78, 0), "green", r, "x", 40, bevel=0.03)
for x in (-1.75, -0.6, 0.6, 1.85): disc(f"band{x}", 1.45, 0.09, (x, 1.78, 0), "steel", r, "x", 40, bevel=0.01)
disc("front", 1.46, 0.12, (-2.06, 1.78, 0), "dark", r, "x", 40, bevel=0.03)
disc("back", 1.3, 0.2, (2.18, 1.78, 0), "dark", r, "x", 32, bevel=0.05)
for i in range(18):
    t = 2 * math.pi * i / 18
    disc(f"bolt{i}", 0.035, 0.05, (-2.14, 1.78 + 1.36 * math.sin(t), 1.36 * math.cos(t)), "steel", r, "x", 6)
for s in (-1, 1):  # two fire doors, a glow behind their grates
    disc(f"door{s}", 0.46, 0.12, (-2.16, 1.22, s * 0.6), "tank", r, "x", 24, bevel=0.02)
    disc(f"glow{s}", 0.25, 0.02, (-2.225, 1.22, s * 0.6), "fire", r, "x", 20)
    for k in range(5): box(f"grate{s}{k}", (-2.24, 1.22, s * 0.6 - 0.2 + 0.1 * k), (0.02, 0.5, 0.035), "black", r)
    box(f"hinge{s}", (-2.2, 1.22, s * 1.08), (0.1, 0.3, 0.1), "steel", r, 0.01)
    tube(f"latch{s}", [(-2.24, 1.42, s * 0.2), (-2.36, 1.2, s * 0.2), (-2.24, 1.0, s * 0.2)], 0.02, "chrome", r, 6)
disc("hatch", 0.36, 0.1, (-2.14, 2.35, 0), "steel", r, "x", 22, bevel=0.02)
wheel("hw", (-2.28, 2.35, 0), 0.22, "red", r, "x")
for k, z in enumerate((-0.75, 0.75)):
    disc(f"g{k}", 0.19, 0.08, (-2.15, 2.3, z), "brass", r, "x", 18)
    disc(f"gf{k}", 0.16, 0.01, (-2.195, 2.3, z), "face", r, "x", 18)
    tube(f"gn{k}", [(-2.205, 2.3, z), (-2.205, 2.4, z + 0.08)], 0.007, "red", r, 4)
# steam dome, chimney, the three loops that leave it
upright("dome", 0.42, 0.45, (0.5, 3.1, 0), "green", r, 26, bevel=0.06)
upright("stack", 0.3, 0.6, (1.75, 3.1, 0), "rust", r, 22)
tube("flue", [(1.75, 3.5, 0), (1.75, 4.9, 0)], 0.27, "rust", r, 18)
for i, (c, z) in enumerate((("orange", -0.9), ("blue", 0.0), ("yellow", 0.9))):
    tube(f"main{i}", [(-0.9 + i * 0.35, 2.9, z * 0.9), (-0.9 + i * 0.35, 3.42, z), (-0.9 + i * 0.35, 3.5, z * 1.5 + (0.3 if z >= 0 else -0.3)), (-0.9 + i * 0.35, 3.42, (1.6 if z >= 0 else -1.6))], 0.085, "steel", r, 10)
    disc(f"ring{i}", 0.12, 0.1, (-0.9 + i * 0.35, 3.2, z * 0.95), c, r, "y", 14)
wheel("safety", (0.5, 3.35, -0.5), 0.16, "red", r, "z", 3)
for s in (-1, 1):
    tube(f"feed{s}", [(-1.6, 0.1, s * 1.55), (1.9, 0.1, s * 1.55), (1.9, 0.9, s * 1.55), (1.9, 1.0, s * 1.25)], 0.07, "steel", r, 9)
    box(f"walk{s}", (0, 0.03, s * 1.55), (3.6, 0.06, 0.24), "dark", r)
box("plate", (-0.1, 1.9, -1.44), (0.7, 0.3, 0.03), "brass", r)

r = root("polar_board")
box("back", (0, 0.98, 0.0), (3.6, 1.9, 0.22), "steel", r, 0.03)
box("top", (0, 1.92, -0.02), (3.7, 0.06, 0.34), "dark", r, 0.015)
box("foot", (0, 0.05, -0.02), (3.66, 0.1, 0.32), "dark", r, 0.01)
for i, (c, x) in enumerate((("orange", -1.1), ("blue", 0.0), ("yellow", 1.1))):
    box(f"panel{i}", (x, 1.08, -0.125), (1.02, 1.5, 0.03), "white", r, 0.01)
    box(f"stripe{i}", (x, 1.74, -0.145), (1.02, 0.12, 0.012), c, r)
    tube(f"pipe{i}", [(x, 0.0, -0.2), (x, 1.5, -0.2), (x, 1.58, -0.12)], 0.05, "steel", r, 10)
    disc(f"valve{i}", 0.1, 0.16, (x, 1.18, -0.2), "dark", r, "z", 14)
    tube(f"stem{i}", [(x, 1.18, -0.2), (x, 1.18, -0.36)], 0.02, "chrome", r, 7)
    wheel(f"w{i}", (x, 1.18, -0.36), 0.2, "red", r, "z", 5, 0.018)
    for k, dx in enumerate((-0.33, 0.33)): gauge(f"g{i}{k}", (x + dx, 1.46, -0.15), 0.11, r, -1, 0.35 + 0.2 * i)
    for k, dx in enumerate((-0.33, 0.33)):
        disc(f"lampb{i}{k}", 0.05, 0.05, (x + dx, 1.18, -0.15), "dark", r, "z", 12)
        disc(f"lampf{i}{k}", 0.037, 0.02, (x + dx, 1.18, -0.18), "amber" if (i + k) % 2 == 0 else "core", r, "z", 12)
    box(f"tag{i}", (x, 0.62, -0.15), (0.5, 0.2, 0.01), "face", r)
    for q in range(3): box(f"line{i}{q}", (x, 0.68 - q * 0.05, -0.157), (0.4 - 0.08 * q, 0.012, 0.004), "ink", r)

r = root("polar_generator")
box("skid", (0, 0.09, 0), (3.95, 0.18, 0.54), "dark", r, 0.02)
box("block", (-0.55, 0.66, 0), (1.7, 0.86, 0.46), "yellow", r, 0.04)
for i in range(6): box(f"head{i}", (-1.25 + i * 0.28, 1.16, 0), (0.23, 0.18, 0.36), "tank", r, 0.03)
tube("exh", [(-1.35, 1.02, 0.22), (0.2, 1.02, 0.22), (0.35, 1.25, 0.2), (0.35, 1.62, 0.15)], 0.07, "rust", r, 10)
box("radiator", (-1.66, 0.76, 0), (0.24, 1.2, 0.52), "dark", r, 0.02)
for i in range(9): box(f"fin{i}", (-1.79, 0.26 + i * 0.125, 0), (0.02, 0.05, 0.46), "steel", r)
disc("alternator", 0.25, 1.0, (0.85, 0.62, 0), "steel", r, "x", 24, bevel=0.03)
disc("bell", 0.255, 0.16, (0.32, 0.62, 0), "yellow", r, "x", 24, bevel=0.02)
box("cabinet", (1.68, 0.85, 0), (0.52, 1.55, 0.5), "steel", r, 0.02)
box("panel", (0.0, 1.36, -0.24), (0.95, 0.46, 0.08), "dark", r, 0.015)
for k in range(4): gauge(f"g{k}", (-0.33 + 0.22 * k, 1.45, -0.285), 0.075, r, -1, 0.3 + 0.12 * k)
for k, c in enumerate(("red", "green", "yellow")): disc(f"key{k}", 0.028, 0.04, (-0.2 + 0.2 * k, 1.23, -0.29), c, r, "z", 10)
box("post1", (-0.4, 1.1, -0.2), (0.05, 0.4, 0.05), "dark", r)
box("post2", (0.4, 1.0, -0.2), (0.05, 0.6, 0.05), "dark", r)
box("screen", (1.68, 1.28, -0.255), (0.3, 0.2, 0.01), "screen", r)
for k in range(4): box(f"vent{k}", (1.68, 0.4 + k * 0.08, -0.255), (0.36, 0.03, 0.01), "black", r)

# ---------------------------------------------------------------- doors of the store
for name, w, h in (("polar_gate", 2.76, 2.48), ("polar_gate_small", 1.96, 2.3)):
    r = root(name)
    box("leaf", (0, h / 2 + 0.01, 0), (w, h - 0.02, 0.15), "skin", r, 0.02)
    for s in (-1, 1):
        z = s * 0.082
        for x in (-w / 2 + 0.06, w / 2 - 0.06): box(f"edge{s}{x:.2f}", (x, h / 2, z), (0.12, h - 0.02, 0.03), "steel", r, 0.005)
        for y in (0.09, h - 0.07): box(f"rail{s}{y:.2f}", (0, y, z), (w, 0.14, 0.03), "steel", r, 0.005)
        n = int(w / 0.3)
        for i in range(n):  # warning stripes at the height of a hand
            x = -w / 2 + 0.2 + (w - 0.4) * (i + 0.5) / n
            mesh(f"warn{s}{i}", [(x - 0.1, 0.92, z + s * 0.004), (x, 0.92, z + s * 0.004), (x + 0.1, 1.08, z + s * 0.004), (x, 1.08, z + s * 0.004)], [(0, 1, 2, 3)] if s > 0 else [(3, 2, 1, 0)], "yellow", r)
        box(f"pane{s}", (0, 1.62, s * 0.079), (0.42, 0.42, 0.012), "frost", r)
        for q in (-1, 1):
            box(f"pf{s}{q}", (q * 0.24, 1.62, s * 0.086), (0.06, 0.54, 0.03), "dark", r)
            box(f"pg{s}{q}", (0, 1.62 + q * 0.24, s * 0.086), (0.54, 0.06, 0.03), "dark", r)
        tube(f"grip{s}", [(-w / 2 + 0.3, 0.75, z), (-w / 2 + 0.3, 0.75, z + s * 0.1), (-w / 2 + 0.3, 1.3, z + s * 0.1), (-w / 2 + 0.3, 1.3, z)], 0.02, "chrome", r, 7)
        for k in (-1, 1):  # what it hangs from
            box(f"arm{s}{k}", (k * w * 0.3, h - 0.02, z), (0.1, 0.24, 0.05), "dark", r, 0.01)

r = root("polar_lever")  # stands off a wall at -z, handle to +z
box("plate", (0, 0, -0.1), (0.22, 0.42, 0.05), "yellow", r, 0.01)
box("body", (0, -0.03, -0.04), (0.13, 0.26, 0.09), "dark", r, 0.015)
tube("arm", [(0, -0.05, 0.0), (0, 0.06, 0.05), (0, 0.24, 0.1)], 0.018, "chrome", r, 7)
tube("knob", [(-0.07, 0.24, 0.1), (0.07, 0.24, 0.1)], 0.03, "red", r, 9)
disc("lamp", 0.025, 0.03, (0, 0.17, -0.065), "amber", r, "z", 10)

r = root("polar_door_locked")
box("leaf", (0, 1.05, 0), (1.06, 2.06, 0.06), "steel", r, 0.01)
for x in (-0.57, 0.57): box(f"jamb{x}", (x, 1.07, 0), (0.1, 2.14, 0.12), "dark", r, 0.01)
box("head", (0, 2.13, 0), (1.24, 0.1, 0.12), "dark", r, 0.01)
box("bar", (0, 1.12, 0.07), (1.34, 0.12, 0.05), "red", r, 0.01)
for x in (-0.56, 0.56): box(f"hold{x}", (x, 1.1, 0.075), (0.08, 0.2, 0.09), "dark", r, 0.01)
box("lock", (0.12, 1.0, 0.11), (0.1, 0.12, 0.045), "brass", r, 0.01)
tube("shackle", [(0.085, 1.05, 0.11), (0.085, 1.13, 0.115), (0.155, 1.13, 0.115), (0.155, 1.05, 0.11)], 0.009, "chrome", r, 6)
box("note", (0, 1.6, 0.034), (0.3, 0.4, 0.006), "face", r)
for q in range(4): box(f"nl{q}", (0, 1.7 - q * 0.06, 0.039), (0.22 - 0.04 * (q % 2), 0.014, 0.003), "ink" if q else "red", r)

# ---------------------------------------------------------------- sixty years of samples
rnd = random.Random(58)
for v in range(3):
    r = root(f"polar_rack{v}")
    for x in (-0.52, 0.52):
        for z in (-0.57, 0.57): box(f"post{x}{z}", (x, 1.35, z), (0.05, 2.7, 0.05), "steel", r)
    for z in (-0.57, 0.57): tube(f"brace{z}", [(-0.5, 0.2, z), (0.5, 1.2, z)], 0.012, "steel", r, 4)
    for k in range(5):
        y = 0.12 + k * 0.56
        for x in (-0.52, 0.52): box(f"beam{k}{x}", (x, y, 0), (0.04, 0.07, 1.14), "orange", r)
        box(f"shelf{k}", (0, y + 0.04, 0), (1.04, 0.02, 1.16), "steel", r)
        if k == 4: break
        z, kind = -0.52, (v + k * 2) % 3
        while z < 0.45:
            if kind == 0:  # insulated boxes with coloured lids
                w = rnd.choice((0.3, 0.34, 0.42)); w = min(w, 0.55 - z)
                if w < 0.2: break
                for x in (-0.26, 0.26):
                    h = rnd.uniform(0.26, 0.42)
                    if rnd.random() < 0.12: continue
                    box(f"foam{k}{z:.2f}{x}", (x + rnd.uniform(-0.02, 0.02), y + 0.05 + h / 2, z + w / 2), (0.46, h, w - 0.03), "foam", r, 0.015)
                    box(f"lid{k}{z:.2f}{x}", (x, y + 0.05 + h + 0.02, z + w / 2), (0.47, 0.04, w - 0.02), rnd.choice(("lid", "lid", "foam", "red")), r, 0.01)
                    s = -1 if x < 0 else 1
                    box(f"tag{k}{z:.2f}{x}", (x + s * 0.232, y + 0.05 + h * 0.55, z + w / 2), (0.012, 0.09, w * 0.5), "face", r)
                z += w
            elif kind == 1:  # cores of ice in their tubes, across the shelf
                for j in range(3):
                    if rnd.random() < 0.15: continue
                    yy = y + 0.115 + j * 0.13
                    disc(f"tube{k}{z:.2f}{j}", 0.062, 1.0, (rnd.uniform(-0.03, 0.03), yy, z + 0.07), "chrome" if rnd.random() < 0.5 else "foam", r, "x", 10)
                    for s in (-1, 1): disc(f"cap{k}{z:.2f}{j}{s}", 0.055, 0.02, (s * 0.52, yy, z + 0.07), rnd.choice(("core", "lid", "core")), r, "x", 10)
                z += 0.14
            else:  # cartons and jars
                w = rnd.uniform(0.2, 0.36); w = min(w, 0.56 - z)
                if w < 0.12: break
                if rnd.random() < 0.6:
                    h = rnd.uniform(0.2, 0.4)
                    for x in (-0.26, 0.26): box(f"cart{k}{z:.2f}{x}", (x, y + 0.05 + h / 2, z + w / 2), (0.44, h, w - 0.02), "card", r)
                else:
                    for x in (-0.38, -0.14, 0.14, 0.38):
                        disc(f"jar{k}{z:.2f}{x}", 0.075, 0.2, (x, y + 0.15, z + w / 2), "jar", r, "y", 10)
                        disc(f"jl{k}{z:.2f}{x}", 0.078, 0.03, (x, y + 0.265, z + w / 2), "dark", r, "y", 10)
                z += w

# ---------------------------------------------------------------- on the roofs
r = root("polar_vent")
upright("curb", 0.74, 0.3, (0, 0, 0), "steel", r, 26)
upright("throat", 0.55, 0.45, (0, 0.28, 0), "dark", r, 24)
upright("hood", 0.8, 0.2, (0, 0.7, 0), "steel", r, 28, r2=0.34, bevel=0.01)
upright("cap", 0.34, 0.06, (0, 0.9, 0), "steel", r, 20)
for i in range(6):
    t = math.pi * i / 3
    box(f"strut{i}", (0.6 * math.cos(t), 0.55, 0.6 * math.sin(t)), (0.05, 0.42, 0.05), "dark", r)
upright("snow", 0.62, 0.07, (0.02, 0.81, 0.02), "snow", r, 18, r2=0.3)

r = root("polar_unit")
box("feet", (0, 0.06, 0), (2.4, 0.12, 1.2), "dark", r)
box("case", (0, 0.72, 0), (2.56, 1.2, 1.46), "white", r, 0.03)
for s in (-1, 1):
    for i in range(12): box(f"slat{s}{i}", (0, 0.24 + i * 0.085, s * 0.735), (2.2, 0.045, 0.02), "dark", r)
for x in (-0.62, 0.62):
    upright(f"fan{x}", 0.5, 0.06, (x, 1.3, 0), "dark", r, 26)
    for q in (0.16, 0.3, 0.44): tube(f"ring{x}{q}", [(x + q * math.cos(2 * math.pi * j / 20), 1.37, q * math.sin(2 * math.pi * j / 20)) for j in range(21)], 0.008, "chrome", r, 4, cap=False)
    for j in range(4):
        t = math.pi / 4 * j
        tube(f"wire{x}{j}", [(x - 0.47 * math.cos(t), 1.375, -0.47 * math.sin(t)), (x + 0.47 * math.cos(t), 1.375, 0.47 * math.sin(t))], 0.007, "chrome", r, 4)
box("plate", (1.29, 0.9, 0.3), (0.012, 0.3, 0.4), "face", r)
tube("line", [(1.28, 0.3, -0.4), (1.45, 0.3, -0.4), (1.45, 0.05, -0.4)], 0.04, "steel", r, 8)

r = root("polar_radome")
R, C, seg, bands = 3.36, 1.9, 24, 9
lo = math.asin(-C / R) + 0.02
pt = lambda a, e, q=R: (q * math.cos(e) * math.cos(a), C + q * math.sin(e), q * math.cos(e) * math.sin(a))  # noqa: E731
E = [lo + (math.pi / 2 - lo) * i / bands for i in range(bands + 1)]
walk = lambda a, y: y < 2.5 and min(abs((a - k + math.pi) % (2 * math.pi) - math.pi) for k in (OPEN, OPEN + math.pi)) < math.radians(30)  # noqa: E731
OPEN = 0.0  # where the two doorways are: the boxes left out in the map (a from -30 to 30 degrees)
vs, fo = [], []
for i in range(bands):
    for j in range(seg):
        a0, a1 = 2 * math.pi * j / seg, 2 * math.pi * (j + 1) / seg
        if walk((a0 + a1) / 2, C + R * math.sin((E[i] + E[i + 1]) / 2)): continue
        k = len(vs)
        vs += [pt(a0, E[i]), pt(a1, E[i]), pt(a1, E[i + 1]), pt(a0, E[i + 1])]
        fo.append((k + 3, k + 2, k + 1, k))
mesh("out", vs, fo, "skin", r)
mesh("in", [tuple(Vector(v) * 1) for v in [(x * 0.985, C + (y - C) * 0.985, z * 0.985) for x, y, z in vs]], [tuple(reversed(f)) for f in fo], "foam", r)
for j in range(0, seg, 2):  # the seams of its panels
    a = 2 * math.pi * j / seg
    P = [pt(a, e, R + 0.01) for e in E if not (walk(a + 0.01, C + R * math.sin(e)) and walk(a - 0.01, C + R * math.sin(e)))]
    if len(P) > 1: tube(f"seam{j}", P, 0.022, "steel", r, 4)
for i in (3, 5, 7):
    tube(f"hoop{i}", [pt(2 * math.pi * j / 48, E[i], R + 0.01) for j in range(49)], 0.02, "steel", r, 4, cap=False)
for k in (0.0, math.pi):  # frames of the doorways
    c = lambda a, y: (math.cos(k + a) * math.sqrt(R * R - (y - C) ** 2), y, math.sin(k + a) * math.sqrt(R * R - (y - C) ** 2))  # noqa: E731
    A = math.radians(30)
    tube(f"frame{k:.1f}", [c(-A, 0.05), c(-A, 1.2), c(-A, 2.42), c(-A / 2, 2.5), c(0, 2.52), c(A / 2, 2.5), c(A, 2.42), c(A, 1.2), c(A, 0.05)], 0.06, "orange", r, 6)
upright("plinth", 0.48, 1.05, (0, 0, 0), "steel", r, 20, bevel=0.03)
box("yoke", (0, 1.25, 0), (0.7, 0.36, 0.5), "dark", r, 0.03)
ds, n = [], 24
for i, (q, d) in enumerate(((0.05, 0.0), (0.45, 0.06), (0.9, 0.22), (1.3, 0.46))):
    for j in range(n):
        t = 2 * math.pi * j / n
        u, w = q * math.cos(t), q * math.sin(t)
        ds.append((u, 1.95 + w * 0.82 + d * 0.57, 0.25 + d * 0.82 - w * 0.57))
f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(3) for j in range(n)]
mesh("dish", ds, f, "skin", r, smooth=True)
mesh("dishb", [(x, y - 0.012, z - 0.02) for x, y, z in ds], [tuple(reversed(q)) for q in f], "steel", r, smooth=True)
for j in (2, 10, 18): tube(f"arm{j}", [ds[2 * n + j], (0, 2.7, 1.25)], 0.018, "steel", r, 5)
disc("horn", 0.09, 0.24, (0, 2.7, 1.25), "dark", r, "z", 12)

# ---------------------------------------------------------------- outside
r = root("polar_tank")
for z in (-0.8, 0.8):
    tube(f"run{z}", [(-2.35, 0.32, z), (-2.1, 0.1, z), (2.1, 0.1, z), (2.35, 0.32, z)], 0.07, "dark", r, 8)
for x in (-1.4, 0, 1.4): box(f"saddle{x}", (x, 0.38, 0), (0.22, 0.6, 1.8), "dark", r, 0.02)
disc("shell", 1.05, 3.9, (0, 1.42, 0), "orange", r, "x", 34, bevel=0.03)
for s in (-1, 1): disc(f"end{s}", 1.02, 0.3, (s * 2.08, 1.42, 0), "orange", r, "x", 34, r2=0.55 if s > 0 else 0.55)
for x in (-1.2, 0, 1.2): disc(f"band{x}", 1.07, 0.08, (x, 1.42, 0), "white", r, "x", 34)
upright("man", 0.3, 0.16, (0.4, 2.42, 0), "steel", r, 18)
wheel("mw", (0.4, 2.62, 0), 0.001, "steel", r, "z", 1, 0.001) if False else None
tube("tap", [(1.7, 0.7, -0.9), (1.7, 0.5, -1.05), (1.7, 0.2, -1.08)], 0.05, "steel", r, 8)
for k in range(6): box(f"rung{k}", (-1.7, 0.5 + k * 0.33, -1.02 - (0.06 if k < 3 else -0.12 * (k - 2))), (0.36, 0.03, 0.03), "steel", r)
box("snow", (0, 2.46, 0), (3.6, 0.05, 0.75), "snow", r, 0.02)

r = root("polar_tent")  # a half barrel of cloth over hoops, open at both ends (along x)
arch = lambda x, q=1.66, k=12: [(x, max(0.0, 0.62 + (q + 0.18) * math.sin(math.pi * i / k)) if 0 < i < k else -0.25, -q * math.cos(math.pi * i / k)) for i in range(k + 1)]  # noqa: E731
hoops = [-2.75 + 5.5 * i / 5 for i in range(6)]
vs = [p for i, x in enumerate(hoops) for p in arch(x, 1.66 if True else 0)]
f = [(i * 13 + j, i * 13 + j + 1, (i + 1) * 13 + j + 1, (i + 1) * 13 + j) for i in range(5) for j in range(12)]
mesh("cloth", vs, f, "canvas", r, smooth=True, sharp=70)
mesh("lining", [(x, y - 0.03, z * 0.985) for x, y, z in vs], [tuple(reversed(q)) for q in f], "canvas", r, smooth=True, sharp=70)
for x in hoops: tube(f"hoop{x}", arch(x, 1.68), 0.028, "steel", r, 6)
for s in (-1, 1):
    for q in (-1, 1): tube(f"guy{s}{q}", [(s * 2.75, 1.9, q * 1.3), (s * 4.0, 0.0, q * 2.1)], 0.008, "rope", r, 4)
    # the doors of cloth, tied back
    for q in (-1, 1): tube(f"flap{s}{q}", [(s * 2.78, 2.0, q * 1.05), (s * 2.86, 1.2, q * 1.35), (s * 2.8, 0.2, q * 1.5)], 0.09, "canvas", r, 7, r2=0.12)
tube("ridge", [(-2.75, 2.42, 0), (2.75, 2.42, 0)], 0.025, "steel", r, 6)

r = root("polar_rig")
for k in range(4):
    t = math.pi / 4 + math.pi / 2 * k
    tube(f"leg{k}", [(0.92 * math.cos(t) * 1.2, 0, 0.92 * math.sin(t) * 1.2), (0.12 * math.cos(t), 4.6, 0.12 * math.sin(t))], 0.05, "yellow", r, 7)
for y, q in ((0.9, 0.9), (2.2, 0.62), (3.4, 0.36)):
    P = [(q * math.cos(math.pi / 4 + math.pi / 2 * k), y, q * math.sin(math.pi / 4 + math.pi / 2 * k)) for k in range(5)]
    tube(f"belt{y}", P, 0.022, "steel", r, 5, cap=False)
upright("crown", 0.2, 0.18, (0, 4.55, 0), "dark", r, 14)
disc("sheave", 0.2, 0.06, (0, 4.42, 0), "steel", r, "x", 18)
tube("string", [(0, 4.4, 0.0), (0, 0.0, 0.0)], 0.035, "chrome", r, 8)
box("motor", (0, 1.75, 0), (0.42, 0.6, 0.42), "red", r, 0.03)
disc("chuck", 0.11, 0.3, (0, 1.32, 0), "steel", r, "y", 14)
box("winch", (0.55, 0.42, -0.35), (0.5, 0.42, 0.44), "dark", r, 0.03)
disc("drum", 0.19, 0.4, (0.55, 0.78, -0.35), "rust", r, "x", 18)
upright("collar", 0.3, 0.1, (0, 0, 0), "steel", r, 18)
upright("chips", 0.62, 0.13, (0.1, -0.02, 0.5), "core", r, 14, r2=0.1)

r = root("polar_sledge")
for z in (-0.42, 0.42):
    tube(f"run{z}", [(-1.6, 0.42, z), (-1.4, 0.12, z), (-1.1, 0.05, z), (1.45, 0.05, z), (1.62, 0.16, z)], 0.035, "wood", r, 6)
    for x in (-0.9, 0, 0.9): box(f"stand{z}{x}", (x, 0.2, z), (0.06, 0.28, 0.05), "wood", r)
for i in range(6): box(f"slat{i}", (-1.05 + i * 0.44, 0.35, 0), (0.2, 0.03, 1.02), "wood", r)
box("crate1", (-0.6, 0.63, 0.05), (0.85, 0.52, 0.78), "wood", r, 0.01)
for s in (-1, 1): box(f"batt{s}", (-0.6 + s * 0.3, 0.63, 0.05), (0.07, 0.55, 0.81), "dark", r)
box("case", (0.42, 0.55, -0.12), (0.8, 0.36, 0.56), "orange", r, 0.03)
box("case2", (0.46, 0.8, -0.1), (0.6, 0.14, 0.42), "steel", r, 0.03)
tube("roll", [(0.95, 0.52, -0.42), (0.95, 0.52, 0.44)], 0.15, "canvas", r, 12)
for x in (-0.86, -0.3, 0.3, 0.62): tube(f"strap{x}", [(x, 0.36, -0.47), (x, 0.92 if x < 0 else 0.88, -0.36), (x, 0.92 if x < 0 else 0.88, 0.42), (x, 0.36, 0.47)], 0.012, "rope", r, 4)
tube("pull", [(-1.6, 0.4, -0.42), (-1.95, 0.2, 0), (-1.6, 0.4, 0.42)], 0.014, "rope", r, 5)

r = root("polar_hut")
box("base", (0, 0.08, 0), (3.1, 0.3, 2.5), "dark", r, 0.02)
box("walls", (0, 1.25, 0), (2.9, 2.1, 2.3), "red", r, 0.02)
for x in (-1.45, 1.45):
    for z in (-1.15, 1.15): box(f"corner{x}{z}", (x, 1.25, z), (0.14, 2.12, 0.14), "white", r, 0.01)
mesh("roof", [(-1.65, 2.25, -1.4), (1.65, 2.25, -1.4), (1.65, 2.62, 0), (-1.65, 2.62, 0), (-1.65, 2.25, 1.4), (1.65, 2.25, 1.4)], [(3, 2, 1, 0), (4, 5, 2, 3)], "snow", r)
mesh("gab", [(-1.6, 2.24, -1.36), (-1.6, 2.6, 0), (-1.6, 2.24, 1.36), (1.6, 2.24, -1.36), (1.6, 2.6, 0), (1.6, 2.24, 1.36)], [(2, 1, 0), (3, 4, 5)], "white", r)
box("under", (0, 2.24, 0), (3.3, 0.03, 2.8), "dark", r)
box("door", (0.7, 1.15, -1.17), (0.8, 1.86, 0.06), "white", r, 0.01)
box("knob", (0.4, 1.15, -1.22), (0.12, 0.04, 0.06), "chrome", r)
box("win", (-0.6, 1.5, -1.16), (0.7, 0.55, 0.03), "amber", r)
for q in (-1, 0, 1): box(f"bar{q}", (-0.6 + q * 0.36, 1.5, -1.18), (0.05, 0.62, 0.04), "white", r)
for q in (-1, 1): box(f"sill{q}", (-0.6, 1.5 + q * 0.3, -1.18), (0.77, 0.05, 0.05), "white", r)
tube("pipe", [(-1.0, 2.35, 0.5), (-1.0, 3.1, 0.5)], 0.07, "rust", r, 10)
upright("hat", 0.13, 0.1, (-1.0, 3.08, 0.5), "rust", r, 10, r2=0.02)

r = root("polar_mast")
for k in range(3):
    t = 2 * math.pi * k / 3 + 0.3
    tube(f"leg{k}", [(0.3 * math.cos(t), 0, 0.3 * math.sin(t)), (0.16 * math.cos(t), 9, 0.16 * math.sin(t))], 0.028, "red", r, 6)
for i in range(16):
    y0, y1 = i * 9 / 16, (i + 1) * 9 / 16
    for k in range(3):
        a, c = 2 * math.pi * (k + i % 2) / 3 + 0.3, 2 * math.pi * (k + 1 - i % 2) / 3 + 0.3
        q0, q1 = 0.3 - 0.14 * y0 / 9, 0.3 - 0.14 * y1 / 9
        tube(f"x{i}{k}", [(q0 * math.cos(a), y0, q0 * math.sin(a)), (q1 * math.cos(c), y1, q1 * math.sin(c))], 0.012, "white" if i % 4 < 2 else "red", r, 4)
tube("boom", [(-0.9, 8.6, 0), (0.9, 8.6, 0)], 0.025, "steel", r, 6)
for s in (-1, 1): tube(f"cup{s}", [(s * 0.9, 8.6, 0), (s * 0.9, 9.0, 0)], 0.016, "steel", r, 5)
for k in range(3):
    t = 2 * math.pi * k / 3
    tube(f"an{k}", [(0.9, 9.0, 0), (0.9 + 0.2 * math.cos(t), 9.0, 0.2 * math.sin(t))], 0.008, "steel", r, 4)
    fl.sphere(f"ball{k}", 0.05, b((0.9 + 0.2 * math.cos(t), 9.0, 0.2 * math.sin(t))), M["black"], parent=r, segs=8, rings=6)
box("vane", (-0.72, 9.02, 0), (0.42, 0.16, 0.01), "red", r)
fl.sphere("beacon", 0.09, b((0, 9.12, 0)), M["lens"], parent=r, segs=10, rings=8)
for k in range(3):
    t = 2 * math.pi * k / 3 + 0.3
    tube(f"guy{k}", [(0.18 * math.cos(t), 7.4, 0.18 * math.sin(t)), (3.4 * math.cos(t), 0, 3.4 * math.sin(t))], 0.01, "chrome", r, 4)
box("logger", (0.0, 1.4, -0.3), (0.4, 0.55, 0.24), "white", r, 0.02)

r = root("polar_drums")
for x in (-0.38, 0, 0.38): box(f"pal{x}", (x, 0.05, 0), (0.1, 0.1, 1.2), "wood", r)
for i in range(6): box(f"slat{i}", (0, 0.115, -0.52 + i * 0.208), (1.2, 0.025, 0.14), "wood", r)
for i, (x, z, c) in enumerate(((-0.3, -0.3, "blue"), (0.31, -0.29, "rust"), (-0.29, 0.31, "blue"), (0.3, 0.3, "green"))):
    upright(f"drum{i}", 0.285, 0.78, (x, 0.13, z), c, r, 22, bevel=0.012)
    for y in (0.38, 0.65): upright(f"rib{i}{y}", 0.294, 0.025, (x, y, z), c, r, 22)
    upright(f"bung{i}", 0.035, 0.02, (x + 0.15, 0.91, z), "steel", r, 8)
    if i != 1: upright(f"sn{i}", 0.25, 0.035, (x, 0.905, z), "snow", r, 14, r2=0.16)

r = root("polar_post")
tube("post", [(0, -0.3, 0), (0, 1.5, 0)], 0.03, "wood", r, 7)
tube("band", [(0, 1.18, 0), (0, 1.4, 0)], 0.034, "orange", r, 7)
for i in range(2): mesh(f"rag{i}", [(0.02, 1.44, 0.01), (0.3, 1.4 - 0.05 * i, 0.06), (0.52, 1.3, 0.02 + 0.03 * i), (0.28, 1.24, 0.07), (0.02, 1.3, 0.01)], [(0, 1, 2, 3, 4)] if i else [(4, 3, 2, 1, 0)], "rag", r)

r = root("polar_rope")
tube("rope", [(0, -0.42 * (1 - (i / 6 - 1) ** 2), i / 2) for i in range(13)], 0.014, "rope", r, 5)

r = root("polar_oil_lamp")
tube("hook", [(0, 0.3, 0), (0, 0.16, 0)], 0.006, "black", r, 4)
tube("bail", [(-0.09, 0.0, 0), (-0.09, 0.1, 0), (0, 0.17, 0), (0.09, 0.1, 0), (0.09, 0.0, 0)], 0.006, "chrome", r, 4)
upright("cap", 0.07, 0.06, (0, 0.06, 0), "rust", r, 12, r2=0.03)
upright("globe", 0.05, 0.13, (0, -0.07, 0), "lens", r, 12, r2=0.045, bevel=0.01)
upright("tank", 0.085, 0.09, (0, -0.17, 0), "rust", r, 14, bevel=0.015)
for k in range(4):
    t = math.pi / 2 * k + 0.4
    tube(f"cage{k}", [(0.07 * math.cos(t), -0.09, 0.07 * math.sin(t)), (0.075 * math.cos(t), 0.0, 0.075 * math.sin(t)), (0.06 * math.cos(t), 0.08, 0.06 * math.sin(t))], 0.004, "chrome", r, 4)

r = root("polar_lamp")
box("head", (0, 0.1, 0), (0.42, 0.14, 0.42), "dark", r, 0.03)
box("lens", (0, 0.015, 0), (0.32, 0.03, 0.32), "lens", r)
box("snow", (0, 0.185, 0), (0.38, 0.04, 0.38), "snow", r, 0.015)

r = root("polar_drill")  # stands on the ice, its bit to +x
for k in range(3):
    t = 2 * math.pi * k / 3
    tube(f"leg{k}", [(0.42 * math.cos(t) - 0.1, 0, 0.42 * math.sin(t)), (-0.1, 1.0, 0)], 0.022, "steel", r, 6)
box("body", (-0.1, 1.1, 0), (0.55, 0.24, 0.24), "yellow", r, 0.03)
disc("gear", 0.11, 0.18, (0.26, 1.1, 0), "dark", r, "x", 14)
tube("bit", [(0.34, 1.1, 0), (0.98, 1.1, 0)], 0.045, "chrome", r, 9, r2=0.03)
for i in range(7):
    t = i * 0.9
    tube(f"fl{i}", [(0.4 + i * 0.08, 1.1 + 0.07 * math.sin(t), 0.07 * math.cos(t)), (0.44 + i * 0.08, 1.1 + 0.07 * math.sin(t + 0.9), 0.07 * math.cos(t + 0.9))], 0.012, "chrome", r, 4)
for s in (-1, 1): tube(f"grip{s}", [(-0.3, 1.12, s * 0.1), (-0.4, 1.16, s * 0.28)], 0.022, "rubber", r, 7)
tube("cable", [(-0.38, 1.05, 0), (-0.6, 0.6, 0.1), (-0.55, 0.05, 0.3), (-0.2, 0.02, 0.45)], 0.018, "black", r, 6)

close()
print("total", fl.tri_count(), fl.export_glb(OUT, {"source": "blender/generators/polar.py"}))
