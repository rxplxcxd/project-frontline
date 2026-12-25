"""
The arm that everything else is fitted to: from the middle of the right upper arm to the finger tips, with joints and weights, out
of the base body of MakeHuman (CC0). Clean loops round every joint, so a fist closes without tearing the skin.

    python blender/hands/base.py <mpfb2/src/mpfb/data> <out.npz>

Frame: metres; the wrist is the origin, +z points along the outstretched fingers, +y out of the back of the hand, -x where the thumb
is (a right hand laid flat on a table, seen from above by whoever it belongs to, in the game's own axes).
"""
import json
import os
import sys

import numpy as np

FINGERS = ("thumb", "index", "middle", "ring", "pinky")
JOINTS = ["upperarm", "lowerarm", "twist", "hand"] + [f"{f}_0{k}" for f in FINGERS for k in (1, 2, 3)]
PARENT = [-1, 0, 1, 2] + [p for f in range(5) for p in (3, 4 + f * 3, 5 + f * 3)]


def read(data):
    v, groups, name = [], {}, None
    for line in open(os.path.join(data, "3dobjs", "base.obj")):
        p = line.split()
        if not p:
            continue
        if p[0] == "v":
            v.append([float(x) for x in p[1:4]])
        elif p[0] in ("g", "o"):
            name = p[-1]
        elif p[0] == "f":
            groups.setdefault(name, []).append([int(q.split("/")[0]) - 1 for q in p[1:]])
    return np.array(v) / 10, groups


def arm(data):
    v, groups = read(data)
    raw = json.load(open(os.path.join(data, "rigs", "standard", "weights.default.json")))["weights"]
    mine = {"upperarm02.R": "upperarm", "upperarm01.R": "upperarm", "lowerarm01.R": "lowerarm", "lowerarm02.R": "twist", "wrist.R": "hand"}
    mine |= {f"metacarpal{k}.R": "hand" for k in (1, 2, 3, 4)} | {f"finger{i + 1}-{k}.R": f"{f}_0{k}" for i, f in enumerate(FINGERS) for k in (1, 2, 3)}
    w = np.zeros((len(v), len(JOINTS)))
    for bone, joint in mine.items():
        for i, x in raw.get(bone, []):
            w[i, JOINTS.index(joint)] += x
    # the cut goes through the middle of the upper arm, along a loop
    upper = np.zeros(len(v))
    for i, x in raw["upperarm01.R"]:
        upper[i] = x
    keep = (w.sum(1) > 0.98) & (upper < 0.5)
    faces = [f for f in groups["body"] if all(keep[i] for i in f)]
    used = sorted({i for f in faces for i in f})
    at = {i: k for k, i in enumerate(used)}
    faces = [[at[i] for i in f] for f in faces]
    joint = lambda n: v[sorted({i for f in groups[f"joint-r-{n}"] for i in f})].mean(0)
    elbow, wrist = joint("elbow"), joint("hand")
    J = [joint("shoulder"), elbow, elbow + (wrist - elbow) * 0.5, wrist] + [joint(f"finger-{f}-{k}") for f in (1, 2, 3, 4, 5) for k in (1, 2, 3)]
    tips = np.array([joint(f"finger-{f}-4") for f in (1, 2, 3, 4, 5)])
    return v[used], faces, w[used] / w[used].sum(1, keepdims=True), np.array(J), tips


def frame(J):
    """Axes of the flat hand: along the middle finger, out of its back, away from the thumb."""
    k = {n: J[i] for i, n in enumerate(JOINTS)}
    z = k["middle_01"] - k["hand"]
    z /= np.linalg.norm(z)
    x = k["pinky_01"] - k["index_01"]
    x -= z * (x @ z)
    x /= np.linalg.norm(x)
    # right hand, thumb at -x, fingers at +z: the game's axes are left-handed, so the back of the hand is x × z there and z × x here
    y = np.cross(x, z)
    return np.array([x, y, z])


if __name__ == "__main__":
    v, faces, w, J, tips = arm(sys.argv[1])
    R, o = frame(J), J[3].copy()
    v, J, tips = (v - o) @ R.T, (J - o) @ R.T, (tips - o) @ R.T
    print(len(v), "corners", len(faces), "faces", {len(f) for f in faces}, "size", np.ptp(v, axis=0).round(3))
    for n, p in zip(JOINTS, J):
        print(f"  {n:10s}", p.round(4))
    print("hand", np.linalg.norm(tips[2] - J[3]).round(4), "back of the hand up:", v[w[:, 3] > 0.9][:, 1].mean().round(4))
    np.savez(sys.argv[2], v=v, f=np.array([f + [-1] * (4 - len(f)) for f in faces]), w=w, J=J, tips=tips, joints=JOINTS, parent=PARENT)
