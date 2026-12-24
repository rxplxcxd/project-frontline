"""The menu camera's places and the ways between them (the same rules as in src/game/hall/journey.ts)."""
import json
import math
import os

import numpy as np

VIEWS = {k: v for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'views.json'))).items() if k != 'note'}


def place(name, tall=False):
    v = VIEWS[name]
    q = dict(v, **v['tall']) if tall else v
    return dict(at=np.array(q['at'], float), yaw=q['yaw'], pitch=q['pitch'], fov=q['fov'], way=np.array(v['way'], float), bend={k: np.array(w, float) for k, w in v.get('bend', {}).items()})


def ease(t):
    return t * t * t * (t * (6 * t - 15) + 10)


def turn(a, b):
    """The shorter way round, in degrees."""
    return (b - a + 180) % 360 - 180 or 0


def journey(a, b, t, tall=False):
    """Camera on its way from a to b at 0..1 of the way."""
    A, B = place(a, tall), place(b, tall)
    s = 1 - t
    p = s ** 3 * A['at'] + 3 * s * s * t * A['bend'].get(b, A['way']) + 3 * s * t * t * B['bend'].get(a, B['way']) + t ** 3 * B['at']
    e = ease(t)
    d = turn(A['yaw'], B['yaw'])
    if abs(d) > 175:
        d = 180 if B['at'][0] > A['at'][0] else -180
    return p, A['yaw'] + d * e, A['pitch'] + (B['pitch'] - A['pitch']) * e, A['fov'] + (B['fov'] - A['fov']) * e


def everything(steps=9):
    """All camera positions the menu can show: places with their gentle hovering, and all ways."""
    out = []
    names = list(VIEWS)
    for tall in (False, True):
        for n in names:
            v = place(n, tall)
            for dx, dy, dz in ((0, 0, 0), (.25, .12, .25), (-.25, -.12, -.25), (.25, -.12, -.25), (-.25, .12, .25)):
                out.append((v['at'] + (dx, dy, dz), v['yaw'], v['pitch'], v['fov'], tall))
            if n in ('operators', 'weapons'):
                # closer looks
                f = np.array((math.sin(math.radians(v['yaw'])), 0, math.cos(math.radians(v['yaw']))))
                out.append((v['at'] + f * .9, v['yaw'], v['pitch'], v['fov'], tall))
        for i, a in enumerate(names):
            for b in names[i + 1:]:
                for k in range(1, steps):
                    p, y, q, f = journey(a, b, k / steps, tall)
                    out.append((p, y, q, f, tall))
    return out


def clearance():
    """
    How close every journey comes to anything solid: python blender/hall/journeys.py
    Ways of another kind (the ones that were broken off, from tools/look/flights.ts): ... journeys.py ways.json
    """
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import bpy  # noqa: F401  (brings mathutils along)
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    import geo
    import pieces
    import props
    import structure
    g = structure.build(geo.Geo())
    props.dress()
    P = np.array([p['p'] for p in g.patches if p['m'] != 'ghost'])
    n = len(P)
    q = np.arange(n * 4).reshape(-1, 4)
    co, fa, tag = [P.reshape(-1, 3)], [q[:, :3], q[:, [0, 2, 3]]], [(p['m'], p['g']) for p in g.patches if p['m'] != 'ghost']
    base = n * 4
    names = []
    for m in pieces.models(props.PUT):
        co.append(m['p'])
        fa.append(m['i'] + base)
        names.append((base, m['name'], m['zone']))
        base += len(m['p'])
    fa = np.concatenate(fa)
    tree = BVHTree.FromPolygons(np.concatenate(co).tolist(), fa.tolist(), all_triangles=True)
    starts = [b for b, _, _ in names]
    import bisect
    bad = 0

    def near(p):
        r = tree.find_nearest(Vector(p), 3.)
        if r[3] is None:
            return 9., None
        v = int(fa[r[2]][0])
        return r[3], tag[v // 4] if v < n * 4 else names[bisect.bisect_right(starts, v) - 1][1:]

    if len(sys.argv) > 1:
        found = []
        for name, points in json.load(open(sys.argv[1])):
            d, what, p = min(((*near(p), p) for p in points), key=lambda x: x[0])
            found.append((d, name, np.round(p, 1).tolist(), what))
        found.sort(key=lambda x: x[0])
        for f in found[:25]:
            print(f'{f[0]:.2f} m  {f[1]}  {f[2]}  {f[3]}')
        print(len(found), 'ways, too close:', sum(f[0] < .2 for f in found))
        return
    for tall in (False, True):
        N = list(VIEWS)
        for i, a in enumerate(N):
            for b in N[i + 1:]:
                worst = (9., 0, None, None)
                for k in range(0, 61):
                    p = journey(a, b, k / 60, tall)[0]
                    d, what = near(p)
                    if d < worst[0]:
                        worst = (d, k / 60, np.round(p, 1).tolist(), what)
                close = worst[0] < .3
                bad += close
                print(f'{a:>10} -> {b:<10}{"tall" if tall else "wide"}  {worst[0]:.2f} m at {worst[1]:.2f} {worst[2]} {worst[3]}{"   <<<" if close else ""}', flush=True)
    print('too close:', bad)


if __name__ == '__main__':
    clearance()
