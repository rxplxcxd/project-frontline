"""
Hangs a figure onto the game's own skeleton (skeleton.json: 65 joints, those of the free Universal Animation Library) without bending it: the mesh stays in the
pose it was made in, and every joint gets the turn that brings that pose onto the skeleton's own one. So all clips, the aiming
and the hands on the weapon work for every figure, and each keeps the proportions it was modelled with.
"""
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FINGERS = ("thumb", "index", "middle", "ring", "pinky")


def unit(v):
    v = np.asarray(v, float)
    return v / max(1e-12, np.linalg.norm(v))


def frame(d, s):
    """Columns: along, aside (square to it), and what is square to both."""
    d = unit(d)
    s = unit(s - d * np.dot(s, d))
    return np.stack([d, s, np.cross(d, s)], 1)


def yaw(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def skeleton():
    """name -> (parent, 4x4 of the resting pose), parents first."""
    j = json.load(open(os.path.join(HERE, "skeleton.json")))
    return {k: (v["parent"], np.array(v["rest"], float).reshape(4, 4).T) for k, v in j.items()}


def bind(fig):
    """
    For each joint of the skeleton: where it sits in the figure (3), and its turn in the pose the figure was made in (3x3).
    Adds the joints of the face at the end.
    """
    sk = skeleton()
    U = {k: m[:3, 3] for k, (_, m) in sk.items()}
    F = dict(fig.joints)
    F.setdefault("root", np.zeros(3))
    # how the finger tips stand out beyond the last joint
    tip = {}
    for s in ("l", "r"):
        for f in FINGERS:
            a, b = F[f"{f}_02_{s}"], F[f"{f}_03_{s}"]
            d = unit(b - a)
            reach = [np.dot(fig.co[i] - b, d) for i, w in enumerate(fig.w) if w.get(f"{f}_03_{s}", 0) > 0.6]
            tip[f"{f}_{s}"] = b + d * (max(reach) if reach else 0.02)
    Q = {}
    for s, x in (("l", 1), ("r", -1)):
        up, lo, ha = f"upperarm_{s}", f"lowerarm_{s}", f"hand_{s}"
        # the axis the elbow bends about, in both
        hu = np.cross(U[lo] - U[up], U[ha] - U[lo])
        hf = np.cross(F[lo] - F[up], F[ha] - F[lo])
        Q[up] = frame(F[lo] - F[up], hf) @ frame(U[lo] - U[up], hu).T
        Q[lo] = frame(F[ha] - F[lo], hf) @ frame(U[ha] - U[lo], hu).T
        au, af = U[f"pinky_01_{s}"] - U[f"index_01_{s}"], F[f"pinky_01_{s}"] - F[f"index_01_{s}"]
        fu, ff = frame(U[f"middle_01_{s}"] - U[ha], au), frame(F[f"middle_01_{s}"] - F[ha], af)
        Q[ha] = ff @ fu.T
        for f in FINGERS:
            for k in (1, 2, 3):
                n = f"{f}_0{k}_{s}"
                nu = U.get(f"{f}_0{k + 1}_{s}", U.get(f"{f}_0{k + 1}_leaf_{s}", U.get(f"{f}_04_leaf_{s}")))
                du = nu - U[n]
                df = (F[f"{f}_0{k + 1}_{s}"] if k < 3 else tip[f"{f}_{s}"]) - F[n]
                # fingers bend about the line across the knuckles, the thumb about one that lies in the palm's own plane
                su, sf = (au, af) if f != "thumb" else (np.cross(du, fu[:, 2]), np.cross(df, ff[:, 2]))
                Q[n] = frame(df, sf) @ frame(du, su).T
        # feet stand flat in both; the figure's point outwards a little
        an, ba = F[f"foot_{s}"], F[f"ball_{s}"]
        out = np.arctan2((ba - an)[0], (ba - an)[2])
        th, ca = f"thigh_{s}", f"calf_{s}"
        side = np.array([1.0, 0, 0])
        for n, a, b, k in ((th, F[th], F[ca], 0.35), (ca, F[ca], an, 0.7)):
            c = ca if n == th else f"foot_{s}"
            Q[n] = frame(b - a, yaw(out * k) @ side) @ frame(U[c] - U[n], side).T
        Q[f"foot_{s}"] = Q[f"ball_{s}"] = yaw(out)
    out = {}
    for n, (p, m) in sk.items():
        if n in F:
            pos = F[n]
        else:  # ends of fingers and toes
            base = n.split("_")[0]
            s = n[-1]
            pos = tip[f"{base}_{s}"] if base in FINGERS else F[p] + Q.get(p, np.eye(3)) @ (U[n] - U[p])
            Q[n] = Q.get(p, np.eye(3))
        out[n] = (p, np.asarray(pos, float), Q.get(n, np.eye(3)) @ m[:3, :3], m[:3, :3])
    head = out["Head"]
    for n in ("eye_l", "eye_r", "lid_l", "lid_r"):
        # a lid slides over the ball of its eye
        out[n] = ("Head", F["eye" + n[3:]], np.eye(3), head[3] @ head[2].T)
    return out


def rest(b):
    """Resting pose for the file: per joint its parent, place and turn (quaternion) in the parent's frame."""
    out = {}
    for n, (p, pos, B, R) in b.items():
        if p is None or p not in b:
            out[n] = (None, pos, quat(R))
            continue
        _, pp, PB, PR = b[p]
        out[n] = (p, PB.T @ (pos - pp), quat(PR.T @ R))
    return out


def bones(b):
    """[(name, number of the parent, place, turn, inverse of the binding matrix)] of a figure from bind(), as they go into its file."""
    pose, names = rest(b), list(b)
    out = []
    for n in names:
        p, t, q = pose[n]
        m = np.eye(4)
        m[:3, :3], m[:3, 3] = b[n][2], b[n][1]
        out.append((n, names.index(p) if p else -1, np.asarray(t, float), np.asarray(q, float), np.linalg.inv(m)))
    return out


def stances(bones):
    """The stances of the game (poses.json, written by tools/look/poses.ts) for a figure of these proportions: [(name, share, matrices)]."""
    thigh = np.linalg.norm(next(t for n, _, t, _, _ in bones if n == "calf_l"))
    kind = min(json.load(open(os.path.join(HERE, "poses.json")))["kinds"], key=lambda k: abs(k["thigh"] - thigh))
    out, whole = [], sum(p["share"] for p in kind["poses"])
    for p in kind["poses"]:
        W, S = [], []
        for n, up, t, q, inv in bones:
            m = np.eye(4)
            m[:3, :3], m[:3, 3] = turned(p["turns"].get(n, q)), p["pelvis"] if n == "pelvis" else t
            W.append(W[up] @ m if up >= 0 else m)
            S.append(W[-1] @ inv)
        out.append((p["name"], p["share"] / whole, np.array(S)))
    return out


def bend(mesh, S):
    """Where the corners of a mesh are and where they face when its joints have these matrices."""
    M = np.einsum("vk,vkij->vij", mesh["weights"].astype(float), S[mesh["joints"].astype(int)])
    no = np.einsum("vij,vj->vi", M[:, :3, :3], mesh["nor"])
    return np.einsum("vij,vj->vi", M[:, :3, :3], mesh["pos"]) + M[:, :3, 3], no / np.maximum(1e-9, np.linalg.norm(no, axis=1, keepdims=True))


def turned(q):
    """(x, y, z, w) to a rotation matrix."""
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def quat(m):
    """Rotation matrix to (x, y, z, w)."""
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2
        q = [0, 0, 0, (m[k, j] - m[j, k]) / s]
        q[i], q[j], q[k] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s
    return np.array(q) / np.linalg.norm(q)
