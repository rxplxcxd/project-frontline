"""
The infected of Night Watch, out of figures others have given away (CC BY 4.0, content/ASSET_LICENSES.md): six bodies on one plain
skeleton of nineteen joints, and one set of movements for all of them, taken from the three that came with some.

    node tools/asset-manager/am.mjs fetch sketchfab:<id>      (every id in BODIES, once)
    /home/user/.venv-blender/bin/python -I blender/people/infected.py [out dir]

What comes out is drawn by apps/game-client/src/engine/crowd.ts: for each body its triangles near and far, two pictures, and for each
frame of each movement where every joint has gone from its rest (three rows of four). No skeleton is worked out while the game runs.
In the file: x to its right, y up, z forward, metres, feet on 0.
"""
import glob
import gzip
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "..")
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apps/game-client/public/assets/infected")
os.makedirs(OUT, exist_ok=True)
FPS = 12

J = ["pelvis", "spine", "chest", "neck", "head", "clav_l", "arm_l", "fore_l", "hand_l", "clav_r", "arm_r", "fore_r", "hand_r", "thigh_l", "calf_l", "foot_l", "thigh_r", "calf_r", "foot_r"]
UP = [-1, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 0, 16, 17]
I = {n: i for i, n in enumerate(J)}
AIM = {"pelvis": "spine", "spine": "chest", "chest": "neck", "neck": "head", "clav_l": "arm_l", "arm_l": "fore_l", "fore_l": "hand_l", "clav_r": "arm_r", "arm_r": "fore_r", "fore_r": "hand_r", "thigh_l": "calf_l", "calf_l": "foot_l", "thigh_r": "calf_r", "calf_r": "foot_r"}

BIPED = {"pelvis": "Base HumanPelvis", "spine": "Base HumanSpine1", "chest": "Base HumanSpine2", "neck": "Base HumanNeck", "head": "Base HumanHead_",
         "clav": "Base Human{}ArmCollarbone", "arm": "Base Human{}ArmUpperarm", "fore": "Base Human{}ArmForearm", "hand": "Base Human{}ArmPalm", "thigh": ("Base HumanLLegThigh", "Base HumanRThigh"), "calf": ("Base HumanLLegCalf", "Base HumanRCalf"), "foot": ("Base HumanLLegFoot", "Base HumanRFoot"), "sides": "LR"}
MIXAMO = {"pelvis": "Hips", "spine": "Spine_", "chest": "Spine2", "neck": "Neck", "head": "Head_", "clav": "{}Shoulder", "arm": "{}Arm_", "fore": "{}ForeArm", "hand": "{}Hand_", "thigh": "{}UpLeg", "calf": "{}Leg_", "foot": "{}Foot_", "sides": ("Left", "Right")}
BODIES = {
    "pale": dict(id="73ef58af341e46afba1da53366ed79cf", names=BIPED, tall=1.8, clips={"idle": "Idle", "walk": "Walk_InPlace", "limp": "Walk1_InPlace", "run": "Run_InPlace", "claw": "Attack", "back": "FallingBack", "front": "FallingForward"}),
    "guard": dict(id="176e930e63d144cc8f615b8dd3a8c74f", names=MIXAMO, tall=1.84, first="zombie_02_Idle", clips={"sway": "zombie_02_Idle", "stagger": "zombie_02_Walk", "dash": "zombie_02_Run", "slam": "zombie_02_Attack", "sink": "zombie_02_Death"}),
    "hazmat": dict(id="49b3b4307f6a4d2386fdb02354158d04", names=MIXAMO, tall=1.86, clips={"drag": "Zombie_Walk_Root", "scream": "Zombie_EnemySpotted"}),
    "man": dict(id="f40dda49b8b94f2faedf58679f676763", tall=1.8),
    "woman": dict(id="ce037bf3c08e40eea92df46e4ec32b16", tall=1.7),
    "docker": dict(id="5bc03acef0a84451be0b0e6f4f5c087f", tall=1.84, near=4600),
}
LOOPS = {"idle", "walk", "limp", "run", "sway", "stagger", "dash", "drag", "crawl"}
NEAR, FAR, SIDE = 7200, 1500, 1024


def load(id):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 24
    bpy.ops.import_scene.gltf(filepath=glob.glob(os.path.join(ROOT, ".asset-cache", f"sketchfab__{id}", "*.glb"))[0])
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    obs = [o for o in bpy.data.objects if o.type == "MESH" and o.name != "Icosphere"]
    return arm, obs


def bones(arm, names):
    """Our joints -> the bone of the file."""
    out = {}
    for j in J:
        k, side = (j[:-2], 0 if j.endswith("_l") else 1) if j[-2:] in ("_l", "_r") else (j, None)
        n = names[k]
        if side is not None:
            n = n[side] if isinstance(n, tuple) else n.format(names["sides"][side])
        out[j] = next(b.name for b in arm.data.bones if b.name.replace("mixamorig:", "").startswith(n))
    return out


def mats(arm, of):
    w = arm.matrix_world
    return {j: w @ arm.pose.bones[b].matrix for j, b in of.items()}


def turn(m):
    return m.to_3x3().normalized().to_quaternion()


# ------------------------------------------------------------------ the movements, told as turns away from how a figure stood at first
MOVES = {}  # name -> (list of {joint: (turn from rest, None)}, pelvis relative to its height), way each bone points at rest


def act(arm, clip, at=None):
    a = next(a for a in bpy.data.actions if a.name == clip)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = a
    if hasattr(a, "slots") and a.slots:
        arm.animation_data.action_slot = a.slots[0]
    if at is not None:
        bpy.context.scene.frame_set(at)
    return a


def still(arm, s):
    """The figure as it is taken over: as it was bound, or, where that lies in a heap, as it stands at the start of a movement."""
    if s.get("first"):
        act(arm, s["first"], 0)
    else:
        arm.data.pose_position = "REST"
    bpy.context.view_layer.update()


def learn(key):
    s = BODIES[key]
    arm, obs = load(s["id"])
    of = bones(arm, s["names"])
    still(arm, s)
    rest = mats(arm, of)
    arm.data.pose_position = "POSE"
    aim = {j: (rest[k].translation - rest[j].translation).normalized() for j, k in AIM.items()}
    legs = (rest["thigh_l"].translation - rest["calf_l"].translation).length + (rest["calf_l"].translation - rest["foot_l"].translation).length
    for name, clip in s.get("clips", {}).items():
        a = act(arm, clip)
        lo, hi = a.frame_range
        n = max(2, round((hi - lo) / 24 * FPS))
        frames = []
        for f in range(n if name in LOOPS else n + 1):
            t = lo + (hi - lo) * f / n
            bpy.context.scene.frame_set(int(t), subframe=t - int(t))
            m = mats(arm, of)
            frames.append(({j: turn(m[j]) @ turn(rest[j]).inverted() for j in J}, m["pelvis"].translation.copy(), m["foot_l"].translation.copy(), m["foot_r"].translation.copy()))
        MOVES[name] = dict(frames=frames, aim=aim, legs=legs, of=key)
    return arm, obs, of, rest


def pictures(obs):
    """All materials of a figure in one picture for colour and one for relief."""
    mm = []
    for o in obs:
        for m in o.data.materials:
            if m and m not in mm:
                mm.append(m)
    got = []
    for m in mm:
        q = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)

        def image(sock):
            todo, seen = [l.from_node for l in sock.links], set()
            while todo:
                n = todo.pop()
                if n.type == "TEX_IMAGE" and n.image:
                    return n.image
                if n not in seen:
                    seen.add(n)
                    todo += [l.from_node for i in n.inputs for l in i.links]
            return None
        got.append((m, image(q.inputs["Base Color"]), image(q.inputs["Normal"]), tuple(q.inputs["Base Color"].default_value)))
    n = 1 if len(got) == 1 else 2
    cell = SIDE // n
    col, nor = np.zeros((SIDE, SIDE, 3), np.float32), np.zeros((SIDE, SIDE, 3), np.float32) + (0.5, 0.5, 1)
    where = {}
    for i, (m, c, r, base) in enumerate(got[:4]):
        x, y = i % n, i // n
        where[m.name] = (x / n, y / n, 1 / n)
        for im, to in ((c, col), (r, nor)):
            if im is None:
                if to is col:
                    to[y * cell:(y + 1) * cell, x * cell:(x + 1) * cell] = [v ** (1 / 2.2) for v in base[:3]]
                continue
            im = im.copy()
            im.scale(cell, cell)
            a = np.empty(cell * cell * im.channels, np.float32)
            im.pixels.foreach_get(a)
            to[y * cell:(y + 1) * cell, x * cell:(x + 1) * cell] = a.reshape(cell, cell, im.channels)[..., :3]
    return where, col, nor


def save(path, a, q):
    im = bpy.data.images.new("o", SIDE, SIDE)
    im.pixels.foreach_set(np.concatenate([a, np.ones((SIDE, SIDE, 1), np.float32)], 2).ravel().astype(np.float32))
    im.file_format = "WEBP"
    im.save(filepath=path, quality=q)


def one(obs, where):
    """One mesh with one map, in world coordinates; which material a face had is in its map now."""
    for o in obs:
        me = o.data
        uv = me.uv_layers[0]
        for p in me.polygons:
            m = me.materials[p.material_index] if me.materials else None
            u0, v0, k = where.get(m.name if m else "", (0, 0, 1))
            for i in p.loop_indices:
                q = uv.data[i].uv
                e = 0.004
                fold = lambda t: min(1 - e, max(e, t if 0 <= t <= 1 else t - math.floor(t)))  # noqa: E731
                uv.data[i].uv = (u0 + fold(q[0]) * k, v0 + fold(q[1]) * k)
        uv.name = "UVMap"
        for l in list(me.uv_layers)[1:]:
            me.uv_layers.remove(l)
        for c in list(me.color_attributes):
            me.color_attributes.remove(c)
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    return obs[0]


def stand(o):
    """Where the joints of a figure are that stands with its arms out: read off its shape."""
    v = np.array([tuple(q.co) for q in o.data.vertices])
    h, half = v[:, 2].max(), np.abs(v[:, 0]).max()
    out = {}
    for s, k in ((1, "l"), (-1, "r")):
        at = lambda f: v[(v[:, 0] * s > half * (f - 0.04)) & (v[:, 0] * s < half * (f + 0.04))]  # noqa: E731
        mid = lambda f: ((at(f).max(0) + at(f).min(0)) / 2)  # noqa: E731
        w, e = mid(0.8), mid(0.54)
        q = at(0.33)
        q = q[q[:, 2] > 0.68 * h]
        sh = (q.max(0) + q.min(0)) / 2
        out[f"hand_{k}"], out[f"fore_{k}"], out[f"arm_{k}"] = w, e, np.array([s * half * 0.215, sh[1], sh[2] + 0.004 * h])
        out[f"clav_{k}"] = np.array([s * half * 0.04, sh[1], sh[2] + 0.01 * h])
        leg = lambda z: (lambda q: (q.max(0) + q.min(0)) / 2)(v[(v[:, 0] * s > 0.004 * h) & (np.abs(v[:, 2] - z * h) < 0.02 * h) & (np.abs(v[:, 0]) < half * 0.3)])  # noqa: E731
        c, f, t = leg(0.28), leg(0.06), leg(0.43)
        out[f"calf_{k}"] = np.array([c[0], c[1], 0.28 * h])
        out[f"foot_{k}"] = np.array([f[0], f[1], 0.05 * h])
        out[f"thigh_{k}"] = np.array([t[0] * 0.95, t[1], 0.52 * h])
    torso = lambda z: (lambda q: (q.max(0) + q.min(0)) / 2)(v[(np.abs(v[:, 2] - z * h) < 0.02 * h) & (np.abs(v[:, 0]) < half * 0.2)])  # noqa: E731
    for n, z, back in (("pelvis", 0.55, 0.01), ("spine", 0.6, 0.015), ("chest", 0.7, 0.015), ("neck", 0.845, 0.01), ("head", 0.885, 0.0)):
        c = torso(z)
        out[n] = np.array([0, c[1] + back * h, z * h])
    return {j: Vector(out[j]) for j in J}


def weigh(o, at):
    """How much each joint has a say over each corner, by how near its bone is; kept to its own side and limb."""
    v = np.array([tuple(q.co) for q in o.data.vertices])
    seg = {}
    for j in J:
        a = np.array(at[j])
        b = np.array(at[AIM[j]]) if j in AIM else a + (np.array([0, 0, 0.13]) if j == "head" else np.array([0.12 if j[-1] == "l" else -0.12, 0, 0]) if j.startswith("hand") else np.array([0, -0.12, -0.03]))
        seg[j] = (a, b)
    d = np.empty((len(v), len(J)))
    fat = {"pelvis": 0.62, "spine": 0.6, "chest": 0.58, "neck": 0.95, "head": 0.6, "clav": 1.1, "arm": 1, "fore": 1, "hand": 1, "thigh": 0.8, "calf": 1, "foot": 0.9}
    for i, j in enumerate(J):
        a, b = seg[j]
        t = np.clip(((v - a) @ (b - a)) / max(1e-9, (b - a) @ (b - a)), 0, 1)
        d[:, i] = np.linalg.norm(v - (a + t[:, None] * (b - a)), axis=1) * fat[j.split("_")[0]]
        if j[-2:] in ("_l", "_r"):
            wrong = v[:, 0] * (1 if j[-1] == "l" else -1) < -0.01
            d[wrong, i] += 0.5
        if j.startswith(("thigh", "calf", "foot")):
            d[v[:, 2] > at["thigh_l"][2] + 0.06, i] += 0.3
    w = np.exp(-((d - d.min(1, keepdims=True)) / 0.035) ** 1.0 * 1.6)
    w[w < 0.04] = 0
    return w


def top4(w):
    ix = np.argsort(-w, 1)[:, :4]
    q = np.take_along_axis(w, ix, 1)
    q = q / np.maximum(q.sum(1, keepdims=True), 1e-9)
    b = np.round(q * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    return ix.astype(np.uint8), b.astype(np.uint8)


def smooth(o, w, times=6):
    """Lets the says flow into each other along the skin."""
    e = np.array([tuple(q.vertices) for q in o.data.edges])
    n = np.zeros(len(w))
    np.add.at(n, e[:, 0], 1), np.add.at(n, e[:, 1], 1)
    for _ in range(times):
        s = np.zeros_like(w)
        np.add.at(s, e[:, 0], w[e[:, 1]]), np.add.at(s, e[:, 1], w[e[:, 0]])
        w = 0.5 * w + 0.5 * s / np.maximum(n[:, None], 1)
    return w


GAME = Matrix(((-1, 0, 0), (0, 0, 1), (0, -1, 0)))  # of Blender's x right, -y front, z up into the game's


def shape(o, tris, w):
    """Triangles thinned out, one corner per different normal or map place: positions, normals, map, joints, says, faces."""
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    for i in range(len(J)):
        g = c.vertex_groups.new(name=J[i])
        for k in np.nonzero(w[:, i] > 0.01)[0]:
            g.add([int(k)], float(w[k, i]), "REPLACE")
    c.data.calc_loop_triangles()
    n = len(c.data.loop_triangles)
    bpy.context.view_layer.objects.active = c
    weld = c.modifiers.new("w", "WELD")
    weld.merge_threshold = 1e-4
    if n > tris:
        d = c.modifiers.new("d", "DECIMATE")
        d.ratio = tris / n
        d.use_collapse_triangulate = True
    for m in [m.name for m in c.modifiers if m.type != "ARMATURE"]:
        bpy.ops.object.modifier_apply(modifier=m)
    me = c.data
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(70))
    me.calc_loop_triangles()
    W = np.zeros((len(me.vertices), len(J)))
    names = [g.name for g in c.vertex_groups]
    for q in me.vertices:
        for g in q.groups:
            if names[g.group] in I:
                W[q.index, I[names[g.group]]] = g.weight
    W[W.sum(1) == 0, 0] = 1
    ix, says = top4(W)
    uv, seen, P, N, U, JX, SA, F = me.uv_layers[0].data, {}, [], [], [], [], [], []
    for t in me.loop_triangles:
        f = []
        for l in t.loops:
            vi, no, q = me.loops[l].vertex_index, me.corner_normals[l].vector, uv[l].uv
            key = (vi, round(no[0], 1), round(no[1], 1), round(no[2], 1), round(q[0], 4), round(q[1], 4))
            if key not in seen:
                seen[key] = len(P)
                P.append(GAME @ me.vertices[vi].co), N.append(GAME @ no), U.append(tuple(q)), JX.append(ix[vi]), SA.append(says[vi])
            f.append(seen[key])
        F.append((f[0], f[2], f[1]))
    bpy.data.objects.remove(c)
    return np.array(P, np.float32), np.array(N, np.float32), np.array(U, np.float32), np.array(JX, np.uint8), np.array(SA, np.uint8), np.array(F, np.uint16)


def swing(a, b):
    return a.rotation_difference(b)


def play(at, tall):
    """Every movement on a figure whose joints are at `at`: per frame and joint where it has gone from its rest."""
    aim = {j: (at[k] - at[j]).normalized() for j, k in AIM.items()}
    legs = (at["thigh_l"] - at["calf_l"]).length + (at["calf_l"] - at["foot_l"]).length
    clips, rows = {}, []

    def put(name, poses):
        clips[name] = (len(rows), len(poses))
        for R, root in poses:
            P = {}
            for j in J:
                p = UP[I[j]]
                P[j] = root if p < 0 else P[J[p]] + R[J[p]] @ (at[j] - at[J[p]])
            rows.append([(R[j], P[j]) for j in J])

    for name, m in MOVES.items():
        k = legs / m["legs"]
        fit = {j: swing(aim[j], m["aim"][j]) if j in AIM else Quaternion() for j in J}
        for s in "lr":
            fit[f"hand_{s}"] = fit[f"fore_{s}"]
            fit[f"foot_{s}"] = Quaternion()
        fit["head"] = Quaternion()
        fit["pelvis"] = Quaternion()
        poses = []
        x0, y0 = m["frames"][0][1][0], m["frames"][0][1][1]
        x1, y1 = m["frames"][-1][1][0], m["frames"][-1][1][1]
        for f, (D, pel, fl, fr) in enumerate(m["frames"]):
            t = f / max(1, len(m["frames"]) - (0 if name in LOOPS else 1))
            R = {j: D[j] @ fit[j] for j in J}
            # (loops tread on the spot, whatever way the file went with them)
            dx, dy = (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) if name in LOOPS else (x0, y0)
            poses.append((R, Vector(((pel[0] - dx) * k, (pel[1] - dy) * k + at["pelvis"][1], pel[2] * k))))
        put(name, ground(poses, at))
    put("crawl", crawl(at, aim))
    return clips, rows


def ground(poses, at):
    """Feet of another length do not hang in the air or go through the floor: over the whole movement the lowest foot is on the ground."""
    low = []
    for R, root in poses:
        P = {}
        for j in J:
            p = UP[I[j]]
            P[j] = root if p < 0 else P[J[p]] + R[J[p]] @ (at[j] - at[J[p]])
        low.append(min(min(P[f"foot_{s}"][2] - at[f"foot_{s}"][2] * 0.95 for s in "lr"), min(P[j][2] - 0.1 for j in ("pelvis", "chest", "head", "hand_l", "hand_r"))))
    base = float(np.percentile(low, 20))
    return [(R, root - Vector((0, 0, max(base, 0) if low[i] > base else low[i]))) for i, (R, root) in enumerate(poses)]


def crawl(at, aim):
    """One that has lost its legs: on its belly, one arm after the other pulls it on. Nobody gives such a movement away, so it is made here."""
    out, n = [], 16
    fwd, up = Vector((0, -1, 0)), Vector((0, 0, 1))
    for f in range(n):
        a = 2 * math.pi * f / n
        R = {}
        lie = Quaternion((1, 0, 0), math.radians(82))  # face down, head to the front
        sway = Quaternion((0, 0, 1), math.radians(9) * math.sin(a))
        R["pelvis"] = sway @ Quaternion((1, 0, 0), math.radians(84)) @ Quaternion((0, 0, 1), math.radians(7) * math.sin(a))
        R["spine"] = sway @ Quaternion((1, 0, 0), math.radians(76)) @ Quaternion((0, 0, 1), math.radians(-6) * math.sin(a))
        R["chest"] = sway.inverted() @ Quaternion((1, 0, 0), math.radians(62)) @ Quaternion((0, 0, 1), math.radians(-12) * math.sin(a))
        R["neck"] = Quaternion((0, 0, 1), math.radians(5) * math.sin(a + 1)) @ Quaternion((1, 0, 0), math.radians(34))
        R["head"] = Quaternion((0, 0, 1), math.radians(11) * math.sin(a + 0.6)) @ Quaternion((1, 0, 0), math.radians(8))
        for s, sg, ph in (("l", 1, 0.0), ("r", -1, math.pi)):
            r = 0.5 + 0.5 * math.sin(a + ph)  # 1 reached out, 0 pulled in
            lift = max(0.0, math.cos(a + ph)) * 0.35
            ua = (fwd * (0.25 + 0.75 * r) + Vector((sg * (0.75 - 0.35 * r), 0, 0)) + up * (-0.35 + lift)).normalized()
            fa = (fwd * (0.75 + 0.2 * r) + Vector((-sg * (0.45 - 0.4 * r), 0, 0)) + up * (-0.42 + lift * 0.8)).normalized()
            R[f"clav_{s}"] = R["chest"]
            R[f"arm_{s}"] = swing(aim[f"arm_{s}"], ua)
            R[f"fore_{s}"] = swing(aim[f"fore_{s}"], fa)
            R[f"hand_{s}"] = swing(aim[f"fore_{s}"], (fa + Vector((0, 0, 0.35))).normalized())
            th = (-fwd + Vector((sg * 0.16 + 0.05 * math.sin(a), 0, 0)) + up * 0.02).normalized()
            ca = (-fwd + Vector((sg * 0.05 - 0.09 * math.sin(a), 0, 0)) + up * 0.03).normalized()
            R[f"thigh_{s}"] = swing(aim[f"thigh_{s}"], th)
            R[f"calf_{s}"] = swing(aim[f"calf_{s}"], ca)
            R[f"foot_{s}"] = R[f"calf_{s}"] @ Quaternion((1, 0, 0), math.radians(38))
        out.append((R, Vector((0.02 * math.sin(a), at["pelvis"][1] - 0.02 * math.cos(2 * a), 0.13))))
    return out


for k in [k for k, s in BODIES.items() if s.get("clips")]:
    learn(k)
index = {"fps": FPS, "joints": len(J), "loops": sorted(LOOPS), "bodies": {}}
for key, s in BODIES.items():
    if s.get("names"):
        arm, obs, of = (lambda a: (a[0], a[1], bones(a[0], s["names"])))(load(s["id"]))
        still(arm, s)
        at = {j: m.translation.copy() for j, m in mats(arm, of).items()}
        back = {}
        for b in arm.data.bones:  # fingers belong to the hand, the jaw to the head ...
            q = b
            while q and q.name not in of.values():
                q = q.parent
            back[b.name] = I[next(j for j, n in of.items() if n == q.name)] if q else 0
    else:
        arm, obs = load(s["id"])
    where, col, nor = pictures(obs)
    for o in obs:
        ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
        if arm:
            w = np.zeros((len(o.data.vertices), len(J)))
            names = [g.name for g in o.vertex_groups]
            for q in o.data.vertices:
                for g in q.groups:
                    w[q.index, back.get(names[g.group], 0)] += g.weight
            pts = np.array([tuple(ev.matrix_world @ q.co) for q in ev.data.vertices])
            o["w"] = w.tolist()
            for q, p in zip(o.data.vertices, pts):
                q.co = p
        else:
            o.data.transform(o.matrix_world)
        o.modifiers.clear()
        o.parent = None
        o.matrix_world = Matrix()
        o.vertex_groups.clear()
        if arm:
            for i, j in enumerate(J):
                g = o.vertex_groups.new(name=j)
                for k_ in np.nonzero(w[:, i])[0]:
                    g.add([int(k_)], float(w[k_, i]), "REPLACE")
        if o.data.materials and "w" in o:
            del o["w"]
    o = one(obs, where)
    v = np.array([tuple(q.co) for q in o.data.vertices])
    lo, hi = v.min(0), v.max(0)
    k = s["tall"] / (hi[2] - lo[2])
    mid = (at["thigh_l"] + at["thigh_r"]) / 2 if arm else Vector(((lo[0] + hi[0]) / 2, float(np.median(v[:, 1])), 0))
    fix = Matrix.Scale(k, 4) @ Matrix.Translation((-mid[0], -mid[1], -lo[2]))
    o.data.transform(fix)
    if arm:
        at = {j: fix @ p for j, p in at.items()}
        W = np.zeros((len(o.data.vertices), len(J)))
        names = [g.name for g in o.vertex_groups]
        for q in o.data.vertices:
            for g in q.groups:
                W[q.index, I[names[g.group]]] = g.weight
        o.vertex_groups.clear()
    else:
        bpy.context.view_layer.objects.active = o
        weld = o.modifiers.new("w", "WELD")
        weld.merge_threshold = 1e-4
        bpy.ops.object.modifier_apply(modifier="w")
        at = stand(o)
        W = smooth(o, weigh(o, at))
    clips, rows = play(at, s["tall"])
    M = np.empty((len(rows), len(J), 3, 4), np.float32)
    G = np.array(GAME)
    for f, row in enumerate(rows):
        for i, (R, P) in enumerate(row):
            r = np.array(R.to_matrix())
            M[f, i, :, :3] = G @ r @ G.T
            M[f, i, :, 3] = G @ (np.array(P) - r @ np.array(at[J[i]]))
    parts = [shape(o, s.get("near", NEAR), W), shape(o, FAR, W)]
    save(os.path.join(OUT, f"{key}.webp"), col, 84)
    save(os.path.join(OUT, f"{key}_n.webp"), nor, 80)
    blob, lay = b"", []
    for p in parts:
        lay.append([len(p[0]), len(p[5])])
        for a in p:
            blob += a.tobytes()
            blob += b"\0" * (-len(blob) % 4)
    lay.append(len(blob))
    blob += M.astype(np.float16).tobytes()
    head = [float(x) for x in GAME @ at["head"]]
    index["bodies"][key] = {"parts": lay[:2], "frames": len(rows), "at": lay[2], "tall": s["tall"], "head": [round(x, 3) for x in head]}
    index["clips"] = {n: list(c) for n, c in clips.items()}
    with open(os.path.join(OUT, f"{key}.gz"), "wb") as fh:
        fh.write(gzip.compress(blob, 9, mtime=0))
    print(f"{key:8} {lay[0]} {lay[1]} frames {len(rows)} file {os.path.getsize(os.path.join(OUT, key + '.gz')) // 1024} kB; joints " + " ".join(f"{j}:{at[j][0]:.2f},{at[j][2]:.2f}" for j in ("pelvis", "head", "arm_l", "hand_l", "thigh_l", "calf_l")))
with open(os.path.join(OUT, "index.json"), "w") as fh:
    json.dump(index, fh)
print("clips", index["clips"])
