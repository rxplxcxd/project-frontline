"""
Structure and models of the hall as plain arrays, and where their light is stored.

Structure: every patch gets a block in one light picture. Wide pieces have as many texels as their light
needs, slim ones a single row, tiny ones a single texel; the game only ever reads between the middles of a
block's outer texels, so blocks lie side by side without a border.
Models: light is stored at their corners.
"""
import json
import math
import os

import numpy as np

import props

LM = (2048, 1024)            # size of the light picture
SLIM = .35                   # metres: narrower pieces get one row


def blocks(patches):
    """Texels along both sides of every patch: (n, 2), 0 where another one's block is used."""
    out = np.zeros((len(patches), 2), int)
    for i, p in enumerate(patches):
        if p['s'] is not None:
            continue
        q = p['p']
        U = max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3]))
        V = max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1]))
        d = p['d']
        if p['m'] in ('glow', 'mist', 'window', 'skylight', 'glass', 'lit', 'screen', 'display'):
            out[i] = 1, 1
            continue
        n = []
        for L, o in ((U, V), (V, U)):
            if L < SLIM and not (d and d >= 20 and L * d > 2):
                n.append(1)
            else:
                k = d or 3.
                if min(U, V) < SLIM and not (d and d >= 20):
                    k = min(k, 1.)
                n.append(max(2, int(math.ceil(L * k)) + 1))
        out[i] = n
    return out


def pack(size, w=LM[0]):
    """Shelves of blocks, highest first: beside the largest one, then below it."""
    order = [i for i in np.lexsort((-size[:, 0], -size[:, 1])) if size[i, 0]]
    at = np.zeros((len(size), 2), int)
    big = max(order, key=lambda i: size[i, 0] * size[i, 1])
    a, b = size[big]
    rooms = [(a, 0, w - a, b), (0, b, w, 1 << 20)]
    x0, y0, rw, rh = rooms.pop(0)
    x = y = h = 0
    for i in order:
        if i == big:
            continue
        a, b = size[i]
        while True:
            if x + a > rw:
                x, y, h = 0, y + h, 0
            if a <= rw and y + b <= rh:
                break
            x0, y0, rw, rh = rooms.pop(0)
            x = y = h = 0
        at[i] = x0 + x, y0 + y
        x += a
        h = max(h, b)
    return at, y0 + y + h


def structure(patches):
    """
    Corners of all patches: p, n (own normal), b (normal its light was gathered for), uv, l (texels), c.
    Bake pieces: which patches need light and where it goes.
    """
    n = len(patches)
    size = blocks(patches)
    # the floor stands on its side if it is longer that way: the picture is wide
    turn = size[:, 1] > LM[1]
    at, high = pack(np.where(turn[:, None], size[:, ::-1], size))
    P = np.array([p['p'] for p in patches])
    N = np.array([p['n'] for p in patches])
    O = np.array([p['out'] for p in patches])
    UV = np.array([p['uv'] for p in patches])
    C = np.repeat(np.array([p['c'] for p in patches])[:, None], 4, 1)
    corner = np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float)
    L = np.zeros((n, 4, 2))
    B = np.repeat(O[:, None], 4, 1)

    def place(i, q):
        """Middle of the texel for q (0..1 along the two sides) of patch i."""
        a = size[i]
        t = .5 + np.asarray(q) * (a - 1)
        return at[i] + (t[..., ::-1] if turn[i] else t)
    for i, p in enumerate(patches):
        if p['s'] is None:
            L[i] = place(i, corner)
        else:
            j, q = p['s']
            L[i] = place(j, np.asarray(q))
            B[i] = O[j]
    own = np.array([p['s'] is None for p in patches])
    # where the light of a whole block is gathered: its polygon covers all texels
    S = np.where(turn[:, None], size[:, ::-1], size)
    bake = np.zeros((n, 4, 2))
    for k, (a, b) in enumerate(corner):
        c = np.where(turn[:, None], [[b, a]], [[a, b]])
        bake[:, k] = at + c * S
    return dict(p=P, n=N, b=B, o=O, uv=UV, c=C, l=L, own=own, bake=bake, size=size, at=at, turn=turn, high=high,
                m=np.array([p['m'] for p in patches]), g=np.array([p['g'] for p in patches]))


def flat_colours(patches, surf_mean):
    """What light a patch sends on: colour of its surface, as linear values."""
    out = np.zeros((len(patches), 3))
    for i, p in enumerate(patches):
        c = np.array(p['c'][:3])
        k = p['m']
        out[i] = c * .55 if k in ('steel', 'shutter') and p['c'][3] < .2 else np.minimum(c * surf_mean.get(k, (1., 1., 1.)), .9)
    return out


def models(put):
    """All models as one list of corners and triangles, in the hall's own coordinates."""
    cache = {}
    out = []
    for i, q in enumerate(put):
        name = q[0]
        if name not in cache:
            J, V, I = props.data(name)
            V = V.astype(np.float64)
            V[:, 0] *= -1
            V[:, 3] *= -1
            # turning x over turns the corners' order over as well
            cache[name] = (J, V, I[:, ::-1])
        J, V, I = cache[name]
        M = props.matrix(q)
        s = np.linalg.norm(M[:3, 0])
        p = V[:, :3] @ M[:3, :3].T + M[:3, 3]
        n = V[:, 3:6] @ (M[:3, :3] / s).T
        mat = np.zeros(len(I), int)
        for r in J['prims']:
            mat[r['from'] // 3:(r['from'] + r['count']) // 3] = r['mat']
        out.append(dict(name=name, zone=q[8], p=p, n=n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), uv=V[:, 6:8], i=I, mat=mat, put=i))
    return out


def middle(m):
    """A point a little inside the faces around every corner: light gathered right on an edge is often dark by accident."""
    p, i = m['p'], m['i']
    c = p[i].mean(1)
    a = np.linalg.norm(np.cross(p[i[:, 1]] - p[i[:, 0]], p[i[:, 2]] - p[i[:, 0]]), axis=1) + 1e-12
    s, w = np.zeros_like(p), np.zeros(len(p))
    for k in range(3):
        np.add.at(s, i[:, k], c * a[:, None])
        np.add.at(w, i[:, k], a)
    ok = w > 0
    s[ok] /= w[ok, None]
    d = s - p
    L = np.linalg.norm(d, axis=1, keepdims=True)
    step = np.minimum(L * .4, .06)
    return np.where(ok[:, None], p + d / np.maximum(L, 1e-9) * step, p)
