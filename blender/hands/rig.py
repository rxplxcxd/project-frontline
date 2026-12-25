"""
Gives the fitted arm its joints where a real hand has them, a frame for every joint, and weights.

    python blender/hands/rig.py <fit.npz> <out.npz> [like this one]

The first arm bends its fingers, so their planes can be read off it. All others get their weights and the roll of their fingers from an
arm that has them, corner by corner, since all of them are the same mesh; and they get its bones: every finger is drawn to the length of
that arm's (a few millimetres), so that one skeleton and one set of poses fits them all. The pose stays that of their own scan.

The clean base puts the first finger joints at the webs, as if one wore mittens; a hand bends at the knuckles, a finger's breadth
further back. The marks on the scan say where these are; how deep a joint lies under the skin is known from anatomy. Ring and little
finger get a joint of their own at the wrist, since a palm folds round what it holds.

Frame: metres, the game's axes; the wrist is the origin, +z along the middle finger, +y out of the back of the hand, -x the thumb.
Every joint: z along its bone, x the axis it bends about (a positive turn closes the hand), y out of its back.
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from fit import FINGERS, FLIP, basis, edges, normals  # noqa: E402

RIG = ["upperarm", "lowerarm", "twist", "hand", "ring_00", "pinky_00"] + [f"{f}_0{k}" for f in FINGERS for k in (1, 2, 3)]
UP = {"upperarm": None, "lowerarm": "upperarm", "twist": "lowerarm", "hand": "lowerarm", "ring_00": "hand", "pinky_00": "hand"}
UP |= {f"{f}_01": f"{f}_00" if f in ("ring", "pinky") else "hand" for f in FINGERS}
UP |= {f"{f}_0{k}": f"{f}_0{k - 1}" for f in FINGERS for k in (2, 3)}
# bones of a grown man's hand in millimetres (first, middle, last with the soft tip), Buryanov & Kotiuk 2010 rounded
REAL = {"index": (39.8, 22.4, 20.2), "middle": (44.6, 26.3, 21.6), "ring": (41.4, 25.7, 21.5), "pinky": (32.7, 18.1, 19.7)}
# how deep a joint lies: share of the way from the back to the palm
DEEP = {1: 0.38, 2: 0.45, 3: 0.45}


unit_ = lambda q: q / np.linalg.norm(q)


def rolled(z, p, q):
    """The frame along z in which the corners p (from the joint) lie round the bone as q do in the frame they come from."""
    x = unit_(np.cross([0.0, 1.0, 0.0], z))
    R = np.stack([x, np.cross(z, x), z], 1)
    a = p @ R
    s, c = (a[:, 1] * q[:, 0] - a[:, 0] * q[:, 1]).sum(), (a[:, 0] * q[:, 0] + a[:, 1] * q[:, 1]).sum()
    t = np.arctan2(s, c)
    return R @ np.array([[np.cos(t), -np.sin(t), 0], [np.sin(t), np.cos(t), 0], [0, 0, 1]])


def frames(J, tips, v=None, like=None):
    """The turn of every joint as it stands on the scan: columns x, y, z."""
    z = unit_(J["middle_01"] - J["hand"])
    side = J["pinky_01"] - J["index_01"]
    x = unit_(side - z * (side @ z))
    # x to the little finger, z to the tips: in the game's left-handed axes z × x (worked out as if they were right-handed) is the back
    R = {"hand": np.stack([x, np.cross(z, x), z], 1)}
    for f in FINGERS:
        p = [J[f"{f}_01"], J[f"{f}_02"], J[f"{f}_03"], tips[f]]
        n = unit_(np.cross(p[1] - p[0], p[3] - p[1]) + np.cross(p[2] - p[1], p[3] - p[2]))  # across the plane the finger bends in
        if f != "thumb" and n @ R["hand"][:, 0] < 0:
            n = -n
        for k in range(3):
            z = unit_(p[k + 1] - p[k])
            if like is not None:
                i = RIG.index(f"{f}_0{k + 1}")
                m = np.where(like["w"][:, i] > 0.6)[0]
                R[f"{f}_0{k + 1}"] = rolled(z, v[m] - p[k], (like["v"][m] - like["J"][i]) @ like["R"][i])
                continue
            x = unit_(n - z * (n @ z))
            R[f"{f}_0{k + 1}"] = np.stack([x, np.cross(z, x), z], 1)
    for f in ("ring", "pinky"):
        z = unit_(J[f"{f}_01"] - J[f"{f}_00"])
        x = unit_(R["hand"][:, 0] - z * (R["hand"][:, 0] @ z))
        R[f"{f}_00"] = np.stack([x, np.cross(z, x), z], 1)
    z = unit_(J["hand"] - J["lowerarm"])
    x = unit_(R["hand"][:, 0] - z * (R["hand"][:, 0] @ z))
    R["lowerarm"] = R["twist"] = np.stack([x, np.cross(z, x), z], 1)
    z = unit_(J["lowerarm"] - J["upperarm"])
    x = unit_(R["hand"][:, 0] - z * (R["hand"][:, 0] @ z))
    R["upperarm"] = np.stack([x, np.cross(z, x), z], 1)
    return R


def weigh(v, f, J, tips):
    """How much every corner goes with every joint: warmth spreading from the bones over the skin."""
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new("arm")
    big = 100.0  # Blender's solver does not like hands of twenty centimetres
    me.from_pydata((v[:, FLIP] * big).tolist(), [], f.tolist())
    o = bpy.data.objects.new("arm", me)
    ar = bpy.data.objects.new("rig", bpy.data.armatures.new("rig"))
    for x in (o, ar):
        bpy.context.scene.collection.objects.link(x)
    bpy.context.view_layer.objects.active = ar
    ar.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    wrist, root = J["hand"], lambda n: J["hand"] + (J[n] - J["hand"]) * 0.22
    bones = {"upperarm": (J["upperarm"], J["lowerarm"]), "lowerarm": (J["lowerarm"], J["twist"]), "twist": (J["twist"], wrist)}
    bones |= {f"hand.{k}": (root(f"{k}_01"), J[f"{k}_01"]) for k in ("index", "middle")}
    bones |= {"hand.w": (wrist, root("middle_01")), "ring_00": (root("ring_01"), J["ring_01"]), "pinky_00": (root("pinky_01"), J["pinky_01"])}
    for q in FINGERS:
        p = [J[f"{q}_01"], J[f"{q}_02"], J[f"{q}_03"], tips[q]]
        bones |= {f"{q}_0{k + 1}": (p[k], p[k + 1]) for k in range(3)}
    for n, (a, b) in bones.items():
        e = ar.data.edit_bones.new(n)
        e.head, e.tail = (a[FLIP] * big).tolist(), (b[FLIP] * big).tolist()
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    ar.select_set(True)
    bpy.context.view_layer.objects.active = ar
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    w = np.zeros((len(v), len(RIG)))
    names = {g.index: g.name.split(".")[0] for g in o.vertex_groups}
    for i, c in enumerate(me.vertices):
        for g in c.groups:
            w[i, RIG.index(names[g.group])] += g.weight
    bad = w.sum(1) < 1e-6
    print("corners without weight:", bad.sum())
    return w, bad


def even(w, f, rounds, share=0.5, keep=None):
    """Runs the weights together with those of the neighbours."""
    E = edges(f)
    n = np.bincount(E.ravel(), minlength=len(w)).astype(float)[:, None]
    for _ in range(rounds):
        s = np.zeros_like(w)
        np.add.at(s, E[:, 0], w[E[:, 1]])
        np.add.at(s, E[:, 1], w[E[:, 0]])
        new = w * (1 - share) + s / n * share
        w = new if keep is None else np.where(keep[:, None], w, new)
    return w


def four(w):
    """The four strongest, adding up to one."""
    k = np.argsort(-w, axis=1)[:, :4]
    out = np.zeros_like(w)
    np.put_along_axis(out, k, np.take_along_axis(w, k, 1), 1)
    out[out < 0.004] = 0
    return out / out.sum(1, keepdims=True)


def settle(v, w, J, R, tips, like):
    """Moves the joints apart or together till all bones are as long as those of `like`, and takes the skin along."""
    at = {n: like["R"][RIG.index(UP[n])].T @ (like["J"][i] - like["J"][RIG.index(UP[n])]) for i, n in enumerate(RIG) if UP[n]}
    P = {"hand": J["hand"]}
    P["lowerarm"] = P["hand"] - R["lowerarm"] @ at["hand"]
    P["upperarm"] = P["lowerarm"] - R["upperarm"] @ at["lowerarm"]
    for n in RIG:
        if n not in P:
            P[n] = P[UP[n]] + R[UP[n]] @ at[n]
    end = {q: P[f"{q}_03"] + R[f"{q}_03"] @ (like["R"][RIG.index(f"{q}_03")].T @ (like["tips"][k] - like["J"][RIG.index(f"{q}_03")])) for k, q in enumerate(FINGERS)}
    out = np.zeros_like(v)
    for i, n in enumerate(RIG):
        far = np.ones(3)
        if n[:-3] in FINGERS and not n.endswith("00"):
            a, b = (J, P) if not n.endswith("03") else ({**J, "x": tips[n[:-3]]}, {**P, "x": end[n[:-3]]})
            m = f"{n[:-1]}{int(n[-1]) + 1}" if not n.endswith("03") else "x"
            far[2] = np.linalg.norm(b[m] - b[n]) / np.linalg.norm(a[m] - a[n])
        k = w[:, i] > 0
        out[k] += w[k, i : i + 1] * ((((v[k] - J[n]) @ R[n]) * far) @ R[n].T + P[n])
    moved = np.linalg.norm(out - v, axis=1)
    print(f"drawn to the common bones: {moved.mean() * 1000:.1f} mm on average, {moved.max() * 1000:.1f} mm at most")
    return out, P, end


def run(path, out, like=None):
    import bpy  # noqa: F401  (it brings mathutils along)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    d = np.load(path)
    K, T = dict(zip(d["names"].tolist(), d["K"])), dict(zip(FINGERS, d["tips"]))
    # the scan's measure from the fingers' bones
    far = lambda a, b: np.linalg.norm(a - b)
    chain = {q: [far(K[f"{q}_02"], K[f"{q}_01"]), far(K[f"{q}_03"], K[f"{q}_02"]), far(T[q], K[f"{q}_03"])] for q in REAL}
    unit = 1000 * np.mean([np.sum(chain[q]) / np.sum(REAL[q]) for q in REAL])
    for q in REAL:
        print(f"{q:7s}", (np.array(chain[q]) / unit * 1000).round(1), "of", REAL[q], " knuckle", round(far(K[f"{q}_01"], K["hand"]) / unit * 1000, 1), "from the wrist")
    print("thumb  ", [round(far(a, b) / unit * 1000, 1) for a, b in ((K["thumb_01"], K["thumb_02"]), (K["thumb_02"], K["thumb_03"]), (K["thumb_03"], T["thumb"]))], "of (46.2, 31.6, 26.7); one metre is", round(unit, 3))
    # into the hand's own frame; a scan of a right hand is right-handed, the game's axes are not
    z = unit_(K["middle_01"] - K["hand"])
    x = K["pinky_01"] - K["index_01"]
    x = unit_(x - z * (x @ z))
    M = np.stack([x, np.cross(x, z), z]) / unit
    go = lambda p: (np.asarray(p) - K["hand"]) @ M.T
    v, f = go(d["v"]), d["f"]
    J, tips = {n: go(p) for n, p in K.items()}, {n: go(p) for n, p in T.items()}
    for q in ("ring", "pinky"):
        J[f"{q}_00"] = J["hand"] + (J[f"{q}_01"] - J["hand"]) * 0.33
    tree = BVHTree.FromPolygons(v.tolist(), f.tolist())

    def deep(p, y, share):
        a, b = tree.ray_cast(Vector(p), Vector(y), 0.03), tree.ray_cast(Vector(p), Vector(-y), 0.03)
        return p if a[0] is None or b[0] is None else np.array(a[0]) * (1 - share) + np.array(b[0]) * share

    like = np.load(like) if like else None
    for _ in range(3):
        R = frames(J, tips, v, like)
        for q in FINGERS:
            for k in (1, 2, 3):
                n = f"{q}_0{k}"
                J[n] = deep(J[n], R[n][:, 1], DEEP[k] if q != "thumb" else 0.45)
    R = frames(J, tips, v, like)
    print("nails and backs up:", {q: round(float(R[f"{q}_03"][1, 1]), 2) for q in FINGERS})
    if "w" in d and len(d["w"]) == len(v) and d["w"].shape[1] == len(RIG):
        w = d["w"]
    elif like is not None:
        w = like["w"]
    else:
        w, bad = weigh(v, f, J, tips)
        if bad.any():
            w[bad] = 0
            for _ in range(20):
                w = even(w, f, 1, 1.0, ~bad)
        w = four(even(w / np.maximum(w.sum(1, keepdims=True), 1e-9), f, 2, 0.5))
    if like is not None:
        v, J, tips = settle(v, w, J, R, tips, like)
    more = {k: d[k] for k in ("uv", "kind") if k in d}
    np.savez(out, **more, v=v, f=f, w=w, J=np.array([J[n] for n in RIG]), R=np.array([R[n] for n in RIG]), tips=np.array([tips[q] for q in FINGERS]), unit=unit, M=M, o=K["hand"], ok=d["ok"])


if __name__ == "__main__":
    run(*sys.argv[1:4])
