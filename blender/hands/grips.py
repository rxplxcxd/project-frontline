"""
Puts the grips of all hands together for the game, with the joints they are counted from.

    python blender/hands/grips.py <skin.npz> <out.json> <hand>=<size>:<grips.json> ...

Angles are written in one row in the order of grip.ORDER: four for every finger, five for the thumb, one each for the palm's two joints.
"""
import json
import os
import sys

import numpy as np
from scipy.spatial.transform import Rotation

sys.path.insert(0, os.path.dirname(__file__))
from grip import ORDER, forearm, pack  # noqa: E402
from pose import Arm  # noqa: E402
from rig import RIG  # noqa: E402


def run(skin, out, jobs):
    A, first = Arm(skin), RIG.index("hand")
    short = lambda v, n=4: [round(float(x), n) for x in np.ravel(v)]
    doc = {
        "joints": RIG, "up": A.up, "order": [n for n, _ in ORDER],
        # the arm's own three are placed by where shoulder and wrist are, the rest hangs on the hand
        "at": [short(a) for a in A.at], "own": [short(Rotation.from_matrix(R).as_quat(), 5) for R in A.own],
        "arm": short([np.linalg.norm(A.J[RIG.index("lowerarm")] - A.J[RIG.index("upperarm")]), np.linalg.norm(A.J[first] - A.J[RIG.index("lowerarm")])]),
        "hands": {},
    }
    for job in jobs:
        name, rest = job.split("=")
        size, path = rest.split(":")
        grips = {}
        for w, all_ in json.load(open(path)).items():
            for k, g in all_.items():
                grips.setdefault(w, {})[k] = {"p": g["p"], "q": g["q"], "a": short(pack(g["deg"]), 1), "f": short(g.get("fore", forearm(w, k)), 3), **{x: g[x] for x in ("rest", "ready", "fire") if x in g}}
        doc["hands"][name] = {"size": float(size), "grips": grips}
    json.dump(doc, open(out, "w"), separators=(",", ":"))
    print(out, os.path.getsize(out), "bytes,", {n: sum(map(len, h["grips"].values())) for n, h in doc["hands"].items()}, "grips")


if __name__ == "__main__":
    run(sys.argv[1], sys.argv[2], sys.argv[3:])
