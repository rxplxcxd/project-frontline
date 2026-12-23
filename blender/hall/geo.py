"""
Building with flat pieces: everything of the hall that is not a scanned model is made of patches.

A patch is a four-cornered piece of one surface. It knows its colour, how the surface's picture lies on it
(in metres) and how finely light has to be stored on it. Its light has a block of its own in the hall's
light picture, whole 4 x 4 texels, so that compressing the picture never mixes neighbours.

Coordinates are the game's own: metres, x right, y up, z into the hall. `P` turns them into Blender's.
"""
import math
import random

import numpy as np


def P(v):
    """Game to Blender; an array of points or a single one."""
    v = np.asarray(v, float)
    return np.stack([-v[..., 0], -v[..., 2], v[..., 1]], -1)


def lin(h):
    """'#rrggbb' as linear light."""
    h = h.lstrip('#')
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))


def unit(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v)
    return v / n if n else v


class Geo:
    def __init__(self, seed=7):
        self.patches = []
        self.stack = [np.eye(4)]
        self.rnd = random.Random(seed)
        self.group = 'hall'
        self.off = (0., 0.)

    # ------------------------------------------------------------ where things stand
    def at(self, x=0., y=0., z=0., yaw=0., pitch=0., roll=0., scale=1.):
        """`with g.at(...)`: what is built inside stands there. Degrees; yaw turns +z towards +x as in the game."""
        g = self
        a, b, c = math.radians(yaw), math.radians(pitch), math.radians(roll)
        Y = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
        X = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
        Z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
        M = np.eye(4)
        M[:3, :3] = Y @ X @ Z * scale
        M[:3, 3] = (x, y, z)

        class In:
            def __enter__(s):
                g.stack.append(g.stack[-1] @ M)

            def __exit__(s, *e):
                g.stack.pop()
        return In()

    def within(self, group):
        """`with g.within('crane')`: pieces that move on their own or are left out elsewhere."""
        g = self

        class In:
            def __enter__(s):
                s.was, g.group = g.group, group

            def __exit__(s, *e):
                g.group = s.was
        return In()

    def shuffle(self):
        """The next pieces show another part of their surface's picture."""
        self.off = (self.rnd.random() * 8, self.rnd.random() * 8)

    # ------------------------------------------------------------ pieces
    def patch(self, mat, pts, out, col=None, uv=None, nrm=None, dens=None, share=None):
        """
        pts: a, b, c, d around the piece. out: which way it faces. uv: metres (or picture coordinates for
        prints), by default measured from a along a-b and a-d. nrm: normals at the corners for round things.
        share: (patch number, corners in its block 0..1) takes the light of another patch.
        """
        M = self.stack[-1]
        R = M[:3, :3]
        p = np.asarray(pts, float)
        if uv is None:
            u, v = np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[3] - p[0])
            uv = [(0, 0), (u, 0), (u, v), (0, v)]
            uv = [(q[0] + self.off[0], q[1] + self.off[1]) for q in uv]
        w = p @ R.T + M[:3, 3]
        o = unit(R @ np.asarray(out, float))
        n = np.tile(o, (4, 1)) if nrm is None else np.array([unit(R @ np.asarray(q, float)) for q in nrm])
        self.patches.append(dict(m=mat, p=w, n=n, out=o, uv=np.asarray(uv, float), c=(1., 1., 1., .5) if col is None else (*col[:3], col[3] if len(col) > 3 else .5), d=dens, s=share, g=self.group))
        return len(self.patches) - 1

    def rect(self, mat, o, u, v, out=None, **k):
        """A rectangle from corner o along u and v."""
        o, u, v = (np.asarray(q, float) for q in (o, u, v))
        return self.patch(mat, [o, o + u, o + u + v, o + v], np.cross(v, u) if out is None else out, **k)

    def box(self, mat, lo, hi, ch=0., skip='', col=None, dens=None, uvturn=False):
        """A box with broken edges (ch). skip: sides that nobody sees, of 'xXyYzZ' (small: low side)."""
        self.shuffle()
        lo, hi = np.minimum(lo, hi).astype(float), np.maximum(lo, hi).astype(float)
        c = min(ch, *(0.45 * (hi - lo)))
        ids = {}
        ax = np.eye(3)
        for i in range(3):
            j, k = [(2, 1), (0, 2), (0, 1)][i]
            for s in (0, 1):
                if 'xyz'[i].upper() in skip if s else 'xyz'[i] in skip:
                    continue
                o = lo.copy()
                o[i] = (hi if s else lo)[i]
                o[j] += c
                o[k] += c
                u, v = ax[j] * (hi[j] - lo[j] - 2 * c), ax[k] * (hi[k] - lo[k] - 2 * c)
                if uvturn:
                    u, v, = v, u
                ids[i, s] = self.rect(mat, o, u, v, ax[i] * (1 if s else -1), col=col, dens=dens)
        if c <= 0:
            return ids
        # the broken edges take the light of the face they belong to
        for i in range(3):
            j, k = (i + 1) % 3, (i + 2) % 3
            for a in (0, 1):
                for b in (0, 1):
                    if (j, a) not in ids or (k, b) not in ids:
                        continue
                    A = np.zeros(3)
                    A[i], A[j], A[k] = lo[i] + c, (hi if a else lo)[j], (hi[k] - c if b else lo[k] + c)
                    B = A.copy()
                    B[j], B[k] = (hi[j] - c if a else lo[j] + c), (hi if b else lo)[k]
                    L = ax[i] * (hi[i] - lo[i] - 2 * c)
                    na, nb = ax[j] * (1 if a else -1), ax[k] * (1 if b else -1)
                    f = self.patches[ids[j, a]]
                    M = self.stack[-1]
                    host = [self._on(f, M[:3, :3] @ q + M[:3, 3]) for q in (A, A + L)]
                    self.patch(mat, [A, A + L, B + L, B], na + nb, col=col, nrm=[na, na, nb, nb], share=(ids[j, a], [host[0], host[1], host[1], host[0]]))
        return ids

    @staticmethod
    def _on(f, q):
        """Where a point lies on a patch, 0..1 along its two sides."""
        a, u, v = f['p'][0], f['p'][1] - f['p'][0], f['p'][3] - f['p'][0]
        d = q - a
        return (float(np.clip(d @ u / max(u @ u, 1e-9), 0, 1)), float(np.clip(d @ v / max(v @ v, 1e-9), 0, 1)))

    def beam(self, mat, sec, a, b, side, col=None, smooth=False, caps=False, dens=None, turn=0.):
        """Draws a closed outline `sec` [(s, t), ...] from a to b; s lies along `side`."""
        self.shuffle()
        a, b = np.asarray(a, float), np.asarray(b, float)
        w = unit(b - a)
        s = np.asarray(side, float)
        s = unit(s - w * (s @ w))
        t = np.cross(w, s)
        if turn:
            c, d = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            s, t = s * c + t * d, t * c - s * d
        q = np.array([s * x + t * y for x, y in sec])
        area = sum(sec[i][0] * sec[(i + 1) % len(sec)][1] - sec[(i + 1) % len(sec)][0] * sec[i][1] for i in range(len(sec)))
        n = len(sec)
        way = 1 if area > 0 else -1
        out = []
        for i in range(n):
            e = np.asarray(sec[(i + 1) % n], float) - sec[i]
            out.append(unit(s * e[1] * way - t * e[0] * way))
        run = 0.
        for i in range(n):
            j = (i + 1) % n
            L = float(np.hypot(*(np.asarray(sec[j], float) - sec[i])))
            nr = None
            if smooth:
                A, B = unit(out[i - 1] + out[i]), unit(out[i] + out[j])
                nr = [A, B, B, A]
            V = float(np.linalg.norm(b - a))
            uv = [(run + self.off[0], self.off[1]), (run + L + self.off[0], self.off[1]), (run + L + self.off[0], V + self.off[1]), (run + self.off[0], V + self.off[1])]
            self.patch(mat, [a + q[i], a + q[j], b + q[j], b + q[i]], out[i], col=col, nrm=nr, uv=uv, dens=dens)
            run += L
        if caps:
            self.cap(mat, [a + x for x in q], -w, col)
            self.cap(mat, [b + x for x in q], w, col)

    def cap(self, mat, pts, out, col=None, uv=None):
        """A flat piece with any outline, cut into four-cornered ones (works for outlines that bulge outwards)."""
        n = len(pts)
        if n == 4:
            return self.patch(mat, pts, out, col=col, uv=uv)
        c = np.mean(pts, 0)
        for i in range(0, n, 2):
            q = [pts[i], pts[(i + 1) % n], pts[(i + 2) % n], c] if i + 1 < n else [pts[i], pts[0], c, c]
            self.patch(mat, q, out, col=col)

    def sheet(self, mat, o, u, v, out, pitch=.3, depth=.04, col=None, dens=None, gaps=()):
        """Trapezoid sheet: ribs run along v, one every `pitch` along u. gaps: ranges along u (metres) left out."""
        self.shuffle()
        o, u, v = (np.asarray(q, float) for q in (o, u, v))
        U, e, w = np.linalg.norm(u), unit(u), unit(out)
        n = int(round(U / pitch))
        p = U / n
        # its light is gathered on a flat sheet in front of the ribs, which nobody sees
        f = o + w * (depth + .004)
        V = np.linalg.norm(v)
        host = self.patch('ghost', [f, f + u, f + u + v, f + v], w, dens=dens or 2.)
        c0 = (1., 1., 1.) if col is None else col
        prof = [(0, 0), (.42 * p, 0), (.55 * p, depth), (.87 * p, depth), (p, 0)]
        for k in range(n):
            if any(a - 1e-3 <= (k + .5) * p <= b + 1e-3 for a, b in gaps):
                continue
            for (a, ha), (b, hb) in zip(prof, prof[1:]):
                A, B = o + e * (k * p + a) + w * ha, o + e * (k * p + b) + w * hb
                q = unit(w * (b - a) - e * (hb - ha))
                x0, x1 = k * p + a, k * p + b
                # valleys lie a little in the shade of the ribs
                sh = (.86, .9, 1., .9)[prof.index((a, ha))]
                self.patch(mat, [A, B, B + v, A + v], q, col=(*(x * sh for x in c0[:3]), c0[3] if len(c0) > 3 else .5), share=(host, [(x0 / U, 0), (x1 / U, 0), (x1 / U, 1), (x0 / U, 1)]), uv=[(x0 + self.off[0], self.off[1]), (x1 + self.off[0], self.off[1]), (x1 + self.off[0], V + self.off[1]), (x0 + self.off[0], V + self.off[1])])

    def tube(self, mat, pts, r, seg=10, col=None, dens=None, caps=False):
        """A round pipe or cable through points."""
        sec = [(math.cos(2 * math.pi * i / seg) * r, math.sin(2 * math.pi * i / seg) * r) for i in range(seg)]
        for a, b in zip(pts, pts[1:]):
            d = unit(np.subtract(b, a))
            self.beam(mat, sec, a, b, (1, 0, 0) if abs(d[0]) < .8 else (0, 1, 0), col=col, smooth=True, dens=dens, caps=caps)

    def lathe(self, mat, prof, seg=16, col=None, at=(0, 0, 0), dens=None):
        """Turns a profile [(radius, height), ...] around the upright through `at`; it faces to the left of its way."""
        self.shuffle()
        at = np.asarray(at, float)
        nr = []
        for (r0, h0), (r1, h1) in zip(prof, prof[1:]):
            nr.append(unit((h1 - h0, -(r1 - r0))))
        ring = [(math.cos(2 * math.pi * i / seg), math.sin(2 * math.pi * i / seg)) for i in range(seg)]
        run = 0.
        for k, ((r0, h0), (r1, h1)) in enumerate(zip(prof, prof[1:])):
            L = math.hypot(r1 - r0, h1 - h0)
            m = nr[k]
            # soft where the profile bends little
            lo = unit(m + nr[k - 1]) if k and m @ nr[k - 1] > .6 else m
            hi = unit(m + nr[k + 1]) if k + 1 < len(nr) and m @ nr[k + 1] > .6 else m
            for i in range(seg):
                (c0, s0), (c1, s1) = ring[i], ring[(i + 1) % seg]
                V = lambda q, c, s_: (q[0] * c, q[1], q[0] * s_)
                w = 2 * math.pi * max(r0, r1) / seg
                self.patch(mat, [at + (r0 * c0, h0, r0 * s0), at + (r0 * c1, h0, r0 * s1), at + (r1 * c1, h1, r1 * s1), at + (r1 * c0, h1, r1 * s0)],
                           V(m, (c0 + c1) / 2, (s0 + s1) / 2), col=col, nrm=[V(lo, c0, s0), V(lo, c1, s1), V(hi, c1, s1), V(hi, c0, s0)], dens=dens,
                           uv=[(i * w + self.off[0], run + self.off[1]), ((i + 1) * w + self.off[0], run + self.off[1]), ((i + 1) * w + self.off[0], run + L + self.off[1]), (i * w + self.off[0], run + L + self.off[1])])
            run += L

    def drum(self, mat, a, b, r, seg=20, col=None, capcol=None):
        """A cylinder with ends."""
        self.tube(mat, [a, b], r, seg, col)
        w = unit(np.subtract(b, a))
        s = unit(np.cross(w, (0, 1, 0) if abs(w[1]) < .8 else (1, 0, 0)))
        t = np.cross(w, s)
        ring = [s * math.cos(2 * math.pi * i / seg) * r + t * math.sin(2 * math.pi * i / seg) * r for i in range(seg)]
        self.cap(mat, [np.asarray(a) + q for q in ring], -w, capcol or col)
        self.cap(mat, [np.asarray(b) + q for q in ring], w, capcol or col)

    def solid(self, mat, outline, z0, z1, col=None, edge=None, back=True, ch=0., holes=(), dens=None):
        """An outline in x/y (any shape, may have holes) drawn out along z; its front is z0. Triangulated by Blender."""
        from mathutils import Vector
        from mathutils.geometry import tessellate_polygon
        loops = [list(map(tuple, outline))] + [list(map(tuple, q)) for q in holes]
        pts = [q for lp in loops for q in lp]
        tri = tessellate_polygon([[Vector((x, y, 0)) for x, y in lp] for lp in loops])
        for z, o in ((z0, -1), (z1, 1)):
            if o > 0 and not back:
                continue
            for a, b, c in tri:
                q = [(*pts[i], z) for i in (a, b, c)]
                self.patch(mat, [q[0], q[1], q[2], q[2]], (0, 0, o), col=col, dens=dens, uv=[(x + self.off[0], y + self.off[1]) for x, y in (pts[a], pts[b], pts[c], pts[c])])
        for k, lp in enumerate(loops):
            area = sum(lp[i][0] * lp[(i + 1) % len(lp)][1] - lp[(i + 1) % len(lp)][0] * lp[i][1] for i in range(len(lp)))
            way = (1 if area > 0 else -1) * (1 if k == 0 else -1)
            for i in range(len(lp)):
                a, b = lp[i], lp[(i + 1) % len(lp)]
                self.patch(mat, [(*a, z0), (*b, z0), (*b, z1), (*a, z1)], ((b[1] - a[1]) * way, -(b[0] - a[0]) * way, 0), col=edge or col, dens=dens)


# ---------------------------------------------------------------- rolled steel
def isec(h, b, tw=.012, tf=.02):
    """I section: h deep along s, b wide along t."""
    x, y, w = h / 2, b / 2, tw / 2
    return [(-x, -y), (-x + tf, -y), (-x + tf, -w), (x - tf, -w), (x - tf, -y), (x, -y), (x, y), (x - tf, y), (x - tf, w), (-x + tf, w), (-x + tf, y), (-x, y)]


def csec(h, b, t=.006, lip=.02):
    """C section: h deep along s, open towards +t."""
    x = h / 2
    return [(-x, 0), (x, 0), (x, b), (x - lip, b), (x - lip, b - t), (x - t, b - t), (x - t, t), (-x + t, t), (-x + t, b - t), (-x + lip, b - t), (-x + lip, b), (-x, b)]


def lsec(a, b, t=.008):
    """Angle: legs a along s and b along t, corner in the origin."""
    return [(0, 0), (a, 0), (a, t), (t, t), (t, b), (0, b)]


def bsec(h, b, c=.006):
    """Hollow section with broken corners."""
    x, y = h / 2, b / 2
    return [(-x + c, -y), (x - c, -y), (x, -y + c), (x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c)]
