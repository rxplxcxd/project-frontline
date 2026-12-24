"""
How the people move. Two sources, one file for the game:

* standing, walking, running and kneeling are motion-captured, for women and for men, on the very skeletons of the figures
  (Microsoft Rocketbox, MIT licence): every joint takes the turn it has in the recording;
* what that library lacks (jumping, falling, the hand round a grip) comes from the Universal Animation Library by Quaternius
  (CC0, blender/vendor/quaternius-ual), made for a mannequin with longer legs: the turns are kept, the legs are bent anew so
  that every foot stands where it stood;
* what neither of them has (the stance behind a weapon, sliding on one hip, lying on the front) is bent out of the standing one here.

Then they are fitted to the game: whoever holds a weapon does not swing the shoulders, and a head is where the game counts hits
on it (packages/game-core/src/combat.ts), also running and crouched.

    ROCKETBOX=<checkout> python blender/people/clips.py [apps/game-client/public/assets/people/moves.gz]

Joints are listed as in the figures. A track is a turn (or, for the pelvis, a place) in the frame of the joint's parent. Loops
of the gait begin with the left foot furthest ahead and hold one step of each foot, so that they can be blended.
"""
import gzip
import json
import os
import struct
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rig  # noqa: E402
import source  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
UAL = os.path.join(HERE, "..", "vendor", "quaternius-ual", "UAL1_Standard.glb")
OUT = os.path.join(HERE, "..", "..", "apps", "game-client", "public", "assets", "people", "moves.gz")
EYES = 1.632  # as in build.py
FPS = 30
KINDS = {"m": "Professions/Police_Male_02", "f": "Adults/Female_Adult_04"}
#: name in the game: who was recorded (None: the figure's own kind), folder and file, pictures per second that are kept. The
#: women's fast run is the more upright one: the men's has the head a hand lower and further ahead.
MOTION = {
    "idle": (None, "static", "idle_neutral_01", 10), "walk": (None, "xy", "walk_fast_02", 30), "jog": (None, "xy", "run_neutral", 30), "run": ("f", "xy", "run_fast_01", 30),
    "cidle": ("m", "static", "crouch_idle", 10), "cwalk": (None, "xy", "walk_fast_02", 30),
}
#: name in the game: clip of the animation library, pictures per second that are kept
LIBRARY = {"air": ("Jump_Loop", 15), "death": ("Death01", 30)}
GAIT = ("walk", "jog", "run", "cwalk")
#: how much of the swinging of a joint a weapon in both hands takes away
CALM = {"spine_01": 0.3, "spine_02": 0.5, "spine_03": 0.65, "clavicle_l": 0.65, "clavicle_r": 0.65, "neck_01": 0.7, "Head": 0.75}
#: the eyes: how high, and how far ahead of where the game has the player (head: a ball of 0.155 m, 0.17 m below the height of the stance)
AHEAD, CROUCHED, SLIDING = 0.1, 1.09, 0.86
#: bent forward, a back does so little by little, and the face stays up
BEND = {"pelvis": 0.42, "spine_01": 0.66, "spine_02": 0.86, "spine_03": 1, "clavicle_l": 1, "clavicle_r": 1, "neck_01": 0.55, "Head": 0.08}
#: the stance behind a weapon: how far each foot is to the left and ahead of the middle (m), which way it points (degrees to the left); how much lower the hips are (m)
STANCE = {"l": (0.165, 0.045, 14), "r": (-0.165, -0.135, -12)}
DIP = 0.03
TO_GL = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)


def turned(m):
    return m / np.linalg.norm(m, axis=0)


def ry(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def finger(n):
    return n.split("_")[0] in rig.FINGERS


class Body:
    """A skeleton of the library as the figures wear it: metres of the game, turns of our joints."""

    def __init__(self, who):
        fig = source.Figure(who)
        arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
        aw = np.array(arm.matrix_world)
        #: how the recorded joints are turned in the pose the figure was made in
        self.zero = {b.name: TO_GL @ turned((aw @ np.array(b.matrix_local))[:3, :3]) for b in arm.data.bones}
        self.scale = EYES / ((fig.joints["eye_l"][1] + fig.joints["eye_r"][1]) / 2)
        fig.co = fig.co * self.scale
        fig.joints = {k: v * self.scale for k, v in fig.joints.items()}
        self.bind = rig.bind(fig)
        self.names = list(self.bind)
        self.parent = {n: v[0] for n, v in self.bind.items()}
        self.place = {n: v[1] for n, v in self.bind.items()}
        self.made = {n: v[2] for n, v in self.bind.items()}
        self.rest = {n: v[3] for n, v in self.bind.items()}
        self.arm_of = {n: (self.made[p].T @ (self.place[n] - self.place[p]) if p else self.place[n]) for n, p in self.parent.items()}
        #: from the foot joint to the ball, with the foot straight ahead; and how high the hip is when the leg is stretched
        self.flat = {s: ry(-np.arctan2(*(self.place[f"ball_{s}"] - self.place[f"foot_{s}"])[[0, 2]])) @ (self.place[f"ball_{s}"] - self.place[f"foot_{s}"]) for s in "lr"}
        self.leg = float(np.linalg.norm(self.arm_of["calf_l"]) + np.linalg.norm(self.arm_of["foot_l"]) + self.place["foot_l"][1])

    def fk(self, W, pelvis):
        P = {}
        for n in self.names:
            p = self.parent[n]
            P[n] = pelvis if n == "pelvis" else self.place[n] if p is None else P[p] + W[p] @ self.arm_of[n]
        return P

    def local(self, W):
        return {n: rig.quat((W[p].T if p else np.eye(3)) @ W[n]) for n, p in self.parent.items()}

    def whole(self, W):
        """Joints without a turn of their own lie in their parent as in the resting pose."""
        for n in self.names:
            if n not in W:
                p = self.parent[n]
                W[n] = W[p] @ self.rest[p].T @ self.rest[n] if p else self.rest[n]
        return W


def recording(body, kind, folder, name):
    """Turns of all joints (world) and the place of the pelvis per picture; how fast the figure goes (m/s)."""
    path = os.path.join(source.ROOT, "Assets", "Animations", f"all_animations_max_motextr_{folder}", f"{kind}_{name}.max.fbx")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=path)
    sc = bpy.context.scene
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    lo, hi = map(int, arm.animation_data.action.frame_range)
    bones = {}
    for b in arm.data.bones:
        j = None if b.name.endswith("Nub") else source.joint(b.name)
        if j in body.names and (j != "Head" or b.name.endswith(" Head")) and not j.startswith("lid"):
            bones.setdefault(j, b.name)
    out = []
    for f in range(lo, hi + 1):
        sc.frame_set(f)
        aw = np.array(arm.matrix_world)
        W, pelvis = {}, None
        for j, b in bones.items():
            m = aw @ np.array(arm.pose.bones[b].matrix)
            W[j] = TO_GL @ turned(m[:3, :3]) @ body.zero[b].T @ body.made[j]
            if j == "pelvis":
                pelvis = source.gl(m[:3, 3]) * body.scale
        out.append((body.whole(W), pelvis))
    n = len(out) - 1
    way = out[-1][1] - out[0][1]
    for i, (W, p) in enumerate(out):
        p -= way * i / n
    return out, sc.render.fps, float(np.linalg.norm(way[[0, 2]]) * sc.render.fps / n)


class Library:
    def __init__(self):
        b = open(UAL, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        self.j, self.bin = json.loads(b[20:20 + n]), b[28 + n:]
        self.nodes = {x["name"]: x for x in self.j["nodes"]}
        self.parent = {self.j["nodes"][c]["name"]: x["name"] for x in self.j["nodes"] for c in x.get("children", [])}
        self.rest = self.pose({}, 0)

    def array(self, i):
        a = self.j["accessors"][i]
        v = self.j["bufferViews"][a["bufferView"]]
        k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(self.bin, np.float32, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k).astype(float)

    def clip(self, name):
        a = next(x for x in self.j["animations"] if x["name"] == name)
        return {(self.j["nodes"][c["target"]["node"]]["name"], c["target"]["path"]): (self.array(s["input"])[:, 0], self.array(s["output"])) for c in a["channels"] for s in [a["samplers"][c["sampler"]]]}

    def pose(self, clip, t):
        """World turn and place of every joint at a time."""
        out = {}

        def at(n, path, default):
            if (n, path) not in clip:
                return np.array(self.nodes[n].get(path, default), float)
            ts, v = clip[(n, path)]
            i = int(np.clip(np.searchsorted(ts, t, "right") - 1, 0, max(0, len(ts) - 2)))
            if len(ts) < 2:
                return v[0]
            a = np.clip((t - ts[i]) / (ts[i + 1] - ts[i]), 0, 1)
            q = v[i + 1] if len(v[i]) == 3 or v[i] @ v[i + 1] >= 0 else -v[i + 1]
            return v[i] * (1 - a) + q * a

        def world(n):
            if n not in out:
                q = at(n, "rotation", [0, 0, 0, 1])
                R, p = matrix(q), at(n, "translation", [0, 0, 0])
                if n in self.parent:
                    A, o = world(self.parent[n])
                    R, p = A @ R, o + A @ p
                out[n] = (R, p)
            return out[n]

        for n in self.nodes:
            world(n)
        return out


def matrix(q):
    x, y, z, w = np.asarray(q) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def turn(a, b):
    """The shortest turn that brings direction a onto b."""
    a, b = rig.unit(a), rig.unit(b)
    v, c = np.cross(a, b), a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / max(1e-9, 1 + c)


def rx(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def soles(joint, ball):
    """The points a foot can stand on (heel, ball, toes), seen from its joint, for a foot that points straight ahead."""
    return [np.array([0, -joint[1], -0.05]), np.array([ball[0], -joint[1], ball[2]]), np.array([ball[0], -joint[1], ball[2] + 0.07])]


def bend_legs(body, W, pelvis, goals):
    """Hips and knees so that each foot joint is at its goal; the knees keep pointing where they pointed."""
    P = body.fk(W, pelvis)
    for s, goal in goals.items():
        H, K, A = P[f"thigh_{s}"], P[f"calf_{s}"], P[f"foot_{s}"]
        la, lb = np.linalg.norm(K - H), np.linalg.norm(A - K)
        d = min(np.linalg.norm(goal - H), (la + lb) * 0.9995)
        u = rig.unit(goal - H)
        out = (K - H) - rig.unit(A - H) * ((K - H) @ rig.unit(A - H))
        out = turn(A - H, u) @ (out if np.linalg.norm(out) > 0.004 else W["pelvis"] @ body.rest["pelvis"].T @ np.array([0, 0, 1.0]))
        out -= u * (out @ u)
        c = np.clip((la * la + d * d - lb * lb) / (2 * la * d), -1, 1)
        K2 = H + u * la * c + rig.unit(out) * la * np.sqrt(1 - c * c)
        W[f"thigh_{s}"] = turn(K - H, K2 - H) @ W[f"thigh_{s}"]
        W[f"calf_{s}"] = turn(A - K, H + u * d - K2) @ W[f"calf_{s}"]


def refit(body, turns, pelvis, feet, k):
    """
    A pose of somebody else: `turns` are ours already; `feet`: per side the turn away from flat, the place of the joint, the points
    it can stand on, and how far the hip is from the middle. Everything k times as large, every foot as high above the ground as it was.
    """
    W, goals = turns, {}
    for s, (F, a, sole, hip) in feet.items():
        ours = soles(body.place[f"foot_{s}"], body.flat[s])
        low = min(range(3), key=lambda q: (a + F @ sole[q])[1])
        goals[s] = (a + F @ sole[low]) * k - F @ ours[low]
        goals[s][0] += (body.place[f"thigh_{s}"][0] - hip * k) * 0.8  # the width of the hips is their own
    bend_legs(body, W, pelvis * k, goals)
    return W, pelvis * k


def borrowed(body, lib, name):
    """A clip of the library on our skeleton: the turns of its mannequin away from the T-pose, and legs that reach the ground."""
    clip = lib.clip(name)
    end = max(ts[-1] for ts, _ in clip.values())
    n = round(end * FPS)
    rest = lib.rest
    k = body.leg / (np.linalg.norm(rest["calf_l"][1] - rest["thigh_l"][1]) + np.linalg.norm(rest["foot_l"][1] - rest["calf_l"][1]) + rest["foot_l"][1][1])
    pictures = []
    for i in range(n + 1):
        p = lib.pose(clip, end * i / n)
        W = body.whole({j: p[j][0] @ rest[j][0].T @ body.rest[j] for j in body.names if j in p})
        feet = {s: (p[f"foot_{s}"][0] @ rest[f"foot_{s}"][0].T, p[f"foot_{s}"][1], soles(rest[f"foot_{s}"][1], rest[f"ball_{s}"][1] - rest[f"foot_{s}"][1]), rest[f"thigh_{s}"][1][0]) for s in "lr"}
        pictures.append(refit(body, W, p["pelvis"][1], feet, k))
    return pictures, FPS


def lent(body, other, pictures):
    """What was recorded of a woman, for a man, or the other way round: their joints turn alike, only the lengths differ."""
    out = []
    for W, pelvis in pictures:
        P = other.fk(W, pelvis)
        feet = {s: (W[f"foot_{s}"] @ body.rest[f"foot_{s}"].T, P[f"foot_{s}"], soles(other.place[f"foot_{s}"], other.flat[s]), other.place[f"thigh_{s}"][0]) for s in "lr"}
        out.append(refit(body, dict(W), pelvis, feet, body.leg / other.leg))
    return out


def average(turns):
    q = np.array([rig.quat(m) for m in turns])
    q[(q @ q[0]) < 0] *= -1
    return matrix(q.mean(0))


def calm(body, pictures):
    """The upper body swings less than it did with free arms."""
    for j, much in CALM.items():
        mean = average([W[j] for W, _ in pictures[:-1]])
        for W, _ in pictures:
            q, r = rig.quat(W[j]), rig.quat(mean)
            W[j] = matrix(q * (1 - much) + r * much * np.sign(q @ r))
    for W, _ in pictures:
        for n in body.names:  # arms and face go along
            p = body.parent[n]
            if p in ("clavicle_l", "clavicle_r", "Head") or p and (p.startswith(("upperarm", "lowerarm", "hand")) or finger(p)):
                W[n] = W[p] @ body.rest[p].T @ body.rest[n]


def eyes(body, pictures):
    return np.mean([(P["eye_l"] + P["eye_r"]) / 2 for P in (body.fk(W, p) for W, p in pictures)], 0)


def bent(body, pictures, lean):
    """Everybody a little further forward from the hips up (radians), the feet where they are."""
    out = []
    for W, p in pictures:
        P, V = body.fk(W, p), {}
        for n in body.names:
            q = n
            while q is not None and q not in BEND:
                q = body.parent[q]
            V[n] = rx(lean * BEND[q]) @ W[n] if q and not n.startswith(("thigh", "calf", "foot", "ball")) else W[n]
        bend_legs(body, V, p, {s: P[f"foot_{s}"] for s in "lr"})
        out.append((V, p))
    return out


def upright(body, pictures, idle):
    """The back of somebody who stands, turned the way the hips are: whoever was recorded kneeling hung the head."""
    from_ = {j: average([W[j] for W, _ in idle[:-1]]) for j in body.names if j in BEND and j != "pelvis"}
    front = lambda W: np.arctan2(*(W["pelvis"] @ body.rest["pelvis"].T @ np.array([0, 0, 1.0]))[[0, 2]])
    yaw = np.mean([front(W) for W, _ in pictures]) * 0.75
    breath = [W for W, _ in idle]
    for i, (W, _) in enumerate(pictures):
        for j in from_:
            # breathing and the small shifts of weight stay
            W[j] = ry(yaw) @ breath[min(i, len(breath) - 1)][j] if i < len(pictures) * 0.9 else ry(yaw) @ from_[j]
        for n in body.names:
            p = body.parent[n]
            if p in ("clavicle_l", "clavicle_r", "Head") or p and (p.startswith(("upperarm", "lowerarm", "hand")) or finger(p)):
                W[n] = W[p] @ body.rest[p].T @ body.rest[n]


def rz(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def braced(body, idle):
    """Feet apart, one ahead of the other, the knees a little bent: how somebody stands who may have to shoot at any moment."""
    out = []
    for W, p in idle:
        P, V, goals = body.fk(W, p), dict(W), {}
        middle = (P["foot_l"] + P["foot_r"]) / 2
        for s, (left, ahead, out_) in STANCE.items():
            front = W[f"foot_{s}"] @ body.rest[f"foot_{s}"].T @ np.array([0, 0, 1.0])
            a = np.radians(out_) - np.arctan2(front[0], front[2])
            for n in ("thigh", "calf", "foot", "ball"):  # the knee goes where the foot points
                V[f"{n}_{s}"] = ry(a) @ W[f"{n}_{s}"]
            goals[s] = np.array([middle[0] + left, P[f"foot_{s}"][1], middle[2] + ahead])
        q = np.array([middle[0], p[1] - DIP, p[2]])
        bend_legs(body, V, q, goals)
        out.append((V, q))
    return out


def lying(body, idle):
    """On the front, as the game tilts it: still upright here. The legs are apart, the toes point back and out."""
    W, p = idle[0]
    W, d = dict(W), np.radians
    for s, sg in (("l", 1), ("r", -1)):
        out = rz(d(11 if s == "l" else 15) * sg)
        flat = {n: ry(d(6) * sg) @ body.rest[n] for n in (f"thigh_{s}", f"calf_{s}")}
        W[f"thigh_{s}"], W[f"calf_{s}"] = out @ flat[f"thigh_{s}"], out @ flat[f"calf_{s}"]
        for n in (f"foot_{s}", f"ball_{s}"):
            W[n] = out @ ry(d(58) * sg) @ rx(d(66)) @ body.rest[n]
    return body.whole({n: m for n, m in W.items() if not n.endswith(("leaf_l", "leaf_r"))}), p


def sliding(body, idle):
    """Down on the right hip, the left leg stretched ahead, the other folded under it, the back leaning away from the feet."""
    W, p = idle[0]
    W, p = dict(W), np.array([0.0, 0.215, 0.0])
    for n in body.names:
        if not n.startswith(("thigh", "calf", "foot", "ball")) and n not in ("root", "Head", "neck_01") and not n.startswith(("eye", "lid")):
            W[n] = ry(-0.35) @ W[n]
    for n, to in (("thigh_l", (0.10, 0.03, 0.99)), ("calf_l", (0.05, -0.30, 0.95)), ("thigh_r", (-0.60, -0.10, 0.78)), ("calf_r", (0.78, -0.20, -0.45))):
        child = {"thigh": "calf", "calf": "foot"}[n[:-2]] + n[-2:]
        W[n] = turn(body.rest[n] @ body.rest[n].T @ body.place[child] - body.place[n], to) @ body.rest[n]
    for n in ("foot_l", "ball_l"):
        W[n] = ry(0.12) @ rx(-0.62) @ body.rest[n]
    for n in ("foot_r", "ball_r"):  # on its outer edge, the toes towards the other leg
        W[n] = np.array([[0, -0.507, 0.862], [1, 0, 0], [0, 0.862, 0.507]]) @ body.rest[n]
    a, b = -1.2, 0.2
    for _ in range(18):
        lean = (a + b) / 2
        V = {n: W[n] for n in body.names if n in W}
        for n in body.names:
            q = n
            while q is not None and q not in BEND:
                q = body.parent[q]
            if q and not n.startswith(("thigh", "calf", "foot", "ball")):
                V[n] = rx(lean * (0.7 if q == "pelvis" else BEND[q])) @ W[n]
        a, b = (lean, b) if eyes(body, [(V, p)])[1] < SLIDING else (a, lean)
    return V, p, lean


def crouched(body, pictures, pelvis, bob):
    """Down to where the game has the head of somebody who crouches: the pelvis so high (and what is left of its bobbing), the back as straight as that allows."""
    middle, low = np.mean([p[1] for _, p in pictures[:-1]]), []
    for W, p in pictures:
        P, W, q = body.fk(W, p), dict(W), np.array([p[0], pelvis + (p[1] - middle) * bob, p[2]])
        bend_legs(body, W, q, {s: P[f"foot_{s}"] for s in "lr"})
        low.append((W, q))
    pictures = low
    a, b = -0.9, 1.4
    for _ in range(18):
        lean = (a + b) / 2
        a, b = (lean, b) if eyes(body, bent(body, pictures, lean))[1] > CROUCHED else (a, lean)
    return bent(body, pictures, lean), lean


def gait_phase(body, pictures):
    """Where in the loop the left foot is furthest ahead of the pelvis (0..1), and how many times it gets there."""
    z = np.array([body.fk(W, p)["foot_l"][2] - p[2] for W, p in pictures[:-1]])
    f = np.fft.rfft(z - z.mean())
    h = int(np.argmax(np.abs(f[:5])))
    return (-np.angle(f[h]) / (2 * np.pi)) % 1 / h, h


def keep(body, pictures, fps, want, start=0.0, part=1.0, loop=True):
    """Turns per joint and the pelvis' places at `want` pictures per second, from `start` (0..1) on, over `part` of the loop."""
    n = len(pictures) - 1
    m = max(1, round(n * part * want / fps))
    L = [body.local(W) for W, _ in pictures]
    Q = {j: np.array([l[j] for l in L]) for j in body.names}
    root = body.made["root"]
    P = np.array([root.T @ (p - body.place["root"]) for _, p in pictures])
    for q in Q.values():
        for i in range(1, len(q)):
            if q[i] @ q[i - 1] < 0:
                q[i] *= -1

    def at(a, f):
        f = f % n if loop and f > n else min(f, n)
        i = min(n - 1, int(f))
        x, y = a[i], a[i + 1]
        if len(x) == 4 and x @ y < 0:
            y = -y
        return x + (y - x) * (f - i)

    t = [(start + part * i / m) * n for i in range(m + 1)]
    rot = {}
    for j, q in Q.items():
        r = np.array([at(q, f) for f in t])
        r /= np.linalg.norm(r, axis=1, keepdims=True)
        for i in range(1, len(r)):
            if r[i] @ r[i - 1] < 0:
                r[i] *= -1
        rot[j] = r
    return rot, np.array([at(P, f) for f in t]), m


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else OUT
    lib = Library()
    head = {"fps": FPS, "notice": "Motion capture from Microsoft Rocketbox, Copyright (c) 2020 Microsoft, MIT licence (LICENSE.txt beside this file); clips of the Universal Animation Library by Quaternius, CC0", "kinds": {}}
    blob, size = [], 0

    def put(a, unit):
        """Whole numbers of 16 bits, each as what it adds to the one before: small numbers pack well."""
        nonlocal size
        v = np.round(np.asarray(a) / unit).astype(np.int64)
        assert np.abs(v).max() < 32768
        d = np.diff(v, axis=0, prepend=0 * v[:1]).astype(np.int16).T.ravel()
        blob.append(d)
        size += len(d)
        return size - len(d)

    bodies = {kind: Body(who) for kind, who in KINDS.items()}
    for kind, body in bodies.items():
        head.setdefault("joints", body.names)
        #: the length of the thigh tells whose movements a figure gets
        k = head["kinds"][kind] = {"thigh": round(float(np.linalg.norm(body.arm_of["calf_l"])), 4), "clips": {}}
        clips = {}
        for n, (of, folder, f, want) in MOTION.items():
            other = bodies[of or kind]
            pics, fps, speed = recording(other, of or kind, folder, f)
            if other is not body:
                pics, speed = lent(body, other, pics), speed * body.leg / other.leg
            if n in GAIT:
                calm(body, pics)
            if n == "cidle":
                upright(body, pics, clips["idle"][0])
            if n in ("cidle", "cwalk"):
                pics, lean = crouched(body, pics, *((0.5, 0.5) if n == "cwalk" else (0.44, 1)))
                print(f"  {kind} {n}: bent by {np.degrees(lean):.0f} degrees")
            clips[n] = (pics, fps, want, speed)
        for n, (f, want) in LIBRARY.items():
            pics, fps = borrowed(body, lib, f)
            if n == "air":
                upright(body, pics, clips["idle"][0])  # the mannequin looks at its feet
            clips[n] = (pics, fps, want, 0)
        clips["ready"] = (braced(body, clips["idle"][0]), *clips["idle"][1:])
        clips["prone"] = ([lying(body, clips["idle"][0])] * 2, 1, 1, 0)
        W, p, lean = sliding(body, clips["idle"][0])
        clips["slide"] = ([(W, p)] * 2, 1, 1, 0)
        print(f"  {kind} slide: bent by {np.degrees(lean):.0f} degrees")
        for n, (pics, fps, want, speed) in clips.items():
            start, times = gait_phase(body, pics) if n in GAIT else (0, 1)
            if n != "death":
                # the head over the place where the game has the player
                off = np.array([0, 0.03 - min(body.fk(W, p)[f"ball_{s}"][1] for W, p in pics for s in "lr") if n == "air" else 0, AHEAD - eyes(body, pics)[2]])
                pics = [(W, p + off) for W, p in pics]
            rot, pos, m = keep(body, pics, fps, want, start, 1 / times, n != "death")
            low = min(min(body.fk(W, p)[f"ball_{s}"][1] for s in "lr") for W, p in pics)
            tracks = {}
            for j, q in rot.items():
                if finger(j) and n not in ("idle", "ready") or j.startswith("lid") or j == "root":
                    continue
                still = finger(j) or np.degrees(2 * np.arccos(np.clip(np.abs(q @ q[0]), 0, 1))).max() < 0.25
                if still and n not in ("idle",) and np.degrees(2 * np.arccos(min(1, abs(q[0] @ rig.quat(body.rest[body.parent[j]].T @ body.rest[j]))))) < 0.05:
                    continue
                tracks[j] = [put(q[:1] if still else q, 1 / 32767), 1 if still else m + 1]
            k["clips"][n] = {"seconds": round((len(pics) - 1) / fps / times, 4), "n": m + 1, "speed": round(speed, 3), "pelvis": put(pos, 1e-4), "tracks": tracks}
            eye = [np.mean([body.fk(W, p)[f"eye_{s}"] for s in "lr"], 0) for W, p in pics]
            print(f"  {kind} {n}: {len(pics)} pictures, kept {m + 1}, {k['clips'][n]['seconds']} s, {speed:.2f} m/s, {times} x, begins at {start:.2f}, lowest toe joint {low:.3f}, "
                  f"eyes {np.mean([e[1] for e in eye]):.3f} high and {np.mean([e[2] for e in eye]):.3f} ahead, {sum(1 for t in tracks.values() if t[1] > 1)} joints move")
        # the hand round a grip, as the pistol clip begins
        W = borrowed(body, lib, "Pistol_Idle_Loop")[0][0][0]
        k["grip"] = {j: [round(float(x), 5) for x in q] for j, q in body.local(W).items() if j in ("upperarm_r", "lowerarm_r", "hand_r", "clavicle_r", "spine_01", "spine_02", "spine_03", "pelvis") or finger(j) and j.endswith("_r")}
    js = json.dumps(head, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    raw = struct.pack("<I", len(js)) + js + np.concatenate(blob).astype("<i2").tobytes()
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "wb") as f:
        f.write(gzip.compress(raw, 9, mtime=0))
    print(f"{out}: {len(js) // 1024} KB of names, {len(raw) // 1024} KB in all, {os.path.getsize(out) // 1024} KB packed")


if __name__ == "__main__":
    main()
