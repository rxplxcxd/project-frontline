"""
Moves the arm: from angles to joints, from joints to skin. The same sums as in the game (engine/hands), in numpy.

A pose is a dict of degrees. Fingers: "index": [spread, knuckle, middle joint, last joint], everything 0 = straight along the hand;
thumb: [out, across, twist, second joint, last joint] counted from how it stands on the first scan; "ring_00", "pinky_00": how far
the palm folds; "wrist": [up, side, roll].
"""
import numpy as np

from rig import RIG, UP

FINGERS = ("thumb", "index", "middle", "ring", "pinky")


def rx(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


class Arm:
    """Skin with joints, as rig.py writes it. `like`: the arm whose resting place the poses count from."""

    def __init__(self, path, like=None):
        d = np.load(path)
        self.v, self.f, self.w, self.J, self.R, self.tips = (d[k] for k in ("v", "f", "w", "J", "R", "tips"))
        self.up = [RIG.index(UP[n]) if UP[n] else -1 for n in RIG]
        # where a joint sits on its parent, and how it stands to it on the scan
        self.at = [self.J[i] if p < 0 else self.R[p].T @ (self.J[i] - self.J[p]) for i, p in enumerate(self.up)]
        R = np.load(like)["R"] if like else self.R
        self.own = [R[i] if p < 0 else R[p].T @ R[i] for i, p in enumerate(self.up)]

    def turns(self, pose):
        """The turn of every joint against its parent; what the pose does not name stays as on the scan."""
        out = list(self.own)
        g = {k: np.radians(a) for k, a in pose.items()}
        for f in FINGERS[1:]:
            if f in g:
                s, a, b, c = g[f]
                out[RIG.index(f"{f}_01")] = ry(s) @ rx(a)
                out[RIG.index(f"{f}_02")], out[RIG.index(f"{f}_03")] = rx(b), rx(c)
                if f in ("ring", "pinky"):
                    # the knuckle's zero is the hand's, not that of the bone in the palm
                    i = RIG.index(f"{f}_00")
                    out[RIG.index(f"{f}_01")] = self.own[i].T @ out[RIG.index(f"{f}_01")]
        if "thumb" in g:
            o, a, t, b, c = g["thumb"]
            i = RIG.index("thumb_01")
            out[i] = self.own[i] @ ry(o) @ rx(a) @ rz(t)
            out[i + 1], out[i + 2] = self.own[i + 1] @ rx(b), self.own[i + 2] @ rx(c)
        for n in ("ring_00", "pinky_00"):
            if n in g:
                i = RIG.index(n)
                out[i] = self.own[i] @ rx(g[n])
        if "wrist" in g:
            a, b, c = g["wrist"]
            out[RIG.index("hand")] = rz(c) @ ry(b) @ rx(a)
        return out

    def joints(self, pose, hold="hand"):
        """Places and turns of all joints; the joint `hold` stays where it is."""
        t = self.turns(pose)
        P, Q = [None] * len(RIG), [None] * len(RIG)
        for i, p in enumerate(self.up):
            if p < 0:
                P[i], Q[i] = self.J[i].copy(), self.R[i].copy()
            else:
                P[i], Q[i] = P[p] + Q[p] @ self.at[i], Q[p] @ t[i]
        h = RIG.index(hold)
        T = (np.eye(3) if hold == "hand" else self.R[h]) @ Q[h].T
        o = P[h].copy()
        return np.array([T @ (p - o) + self.J[h] for p in P]), np.array([T @ q for q in Q])

    def skin(self, P, Q, v=None):
        v = self.v if v is None else v
        out = np.zeros_like(v)
        for i in range(len(RIG)):
            k = self.w[:, i] > 0
            out[k] += self.w[k, i : i + 1] * ((v[k] - self.J[i]) @ (Q[i] @ self.R[i].T).T + P[i])
        return out


FLAT = {"index": [0, 0, 0, 0], "middle": [0, 0, 0, 0], "ring": [0, 0, 0, 0], "pinky": [0, 0, 0, 0]}
FIST = {"index": [2, 82, 100, 62], "middle": [0, 86, 102, 64], "ring": [-3, 88, 102, 64], "pinky": [-8, 88, 98, 62], "ring_00": 6, "pinky_00": 14, "thumb": [0, 30, 0, 35, 45]}
GRIP = {"index": [2, 18, 20, 10], "middle": [0, 55, 62, 40], "ring": [-3, 60, 62, 40], "pinky": [-6, 62, 60, 38], "ring_00": 4, "pinky_00": 10, "thumb": [0, 15, 0, 15, 20]}
