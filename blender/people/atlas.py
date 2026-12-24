"""
One picture for all a figure wears: the pieces of the library's pages are laid out anew (faces and hands larger, soles and
the insides of helmets smaller, what nobody can see not at all), and what is on the pages is carried over.
"""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def pieces(fig):
    """Number of the piece of the page each triangle belongs to, pages apart, largest first per page. -> (page, k) names too."""
    key = np.c_[fig.tri.reshape(-1), np.round(fig.uv.reshape(-1, 2) * 8192)].astype(np.int64)
    pg = {p: i for i, p in enumerate(sorted(set(fig.page)))}
    key = np.c_[key, np.repeat([pg[p] for p in fig.page], 3)]
    _, c = np.unique(key, axis=0, return_inverse=True)
    c = c.reshape(-1, 3)
    n = c.max() + 1
    e = np.r_[c[:, [0, 1]], c[:, [1, 2]]]
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)), directed=False)
    lab = lab[c[:, 0]]
    u = fig.uv
    a = np.abs((u[:, 1, 0] - u[:, 0, 0]) * (u[:, 2, 1] - u[:, 0, 1]) - (u[:, 1, 1] - u[:, 0, 1]) * (u[:, 2, 0] - u[:, 0, 0])) / 2
    size = np.bincount(lab, a)
    names, number = [], np.empty(len(lab), np.int32)
    for p in sorted(pg):
        for k, i in enumerate(sorted(np.unique(lab[fig.page == p]), key=lambda i: -size[i])):
            number[lab == i] = len(names)
            names.append((p, k))
    return number, names


def openness(fig, rays=40, seed=5, through=()):
    """How much of the outside each triangle sees, 0..1. `through`: pages one can look through."""
    bvh = BVHTree.FromPolygons([tuple(p) for p in fig.co], [tuple(int(i) for i in t) for t in fig.tri[~np.isin(fig.page, list(through))]])
    rng = np.random.default_rng(seed)
    z = (np.arange(rays) + 0.5) / rays
    a = np.arange(rays) * math.pi * (3 - math.sqrt(5))
    r = np.sqrt(1 - z * z)
    dirs = np.stack([r * np.cos(a), r * np.sin(a), z], 1)
    p = fig.co[fig.tri]
    nf = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    nf /= np.maximum(np.linalg.norm(nf, axis=1, keepdims=True), 1e-20)
    # the side the picture is on is the one the normals show to
    s = np.sign((nf * fig.nor.mean(1)).sum(1))
    nf *= np.where(s == 0, 1, s)[:, None]
    out = np.empty(len(p))
    for i in range(len(p)):
        n = nf[i]
        t = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0])
        t /= np.linalg.norm(t)
        b = np.cross(n, t)
        w = rng.dirichlet((1, 1, 1))
        o = Vector(w @ p[i] + n * 4e-4)
        free = 0
        for d in dirs:
            if bvh.ray_cast(o, Vector(d[0] * t + d[1] * b + d[2] * n), 1.2)[0] is None:
                free += 1
        out[i] = free / rays
    return out


def lay_out(fig, piece, worth, size, gap):
    """
    New places for all pieces in a square picture. worth: per piece, how fine it is to be drawn against the rest. Pieces that
    share their place on the page keep sharing one. Returns uv (T, 3, 2) and pixels per metre of a piece worth 1.
    """
    n = piece.max() + 1
    u = fig.uv.copy()
    area = np.bincount(piece, fig.area, n)
    ua = np.abs((u[:, 1, 0] - u[:, 0, 0]) * (u[:, 2, 1] - u[:, 0, 1]) - (u[:, 1, 1] - u[:, 0, 1]) * (u[:, 2, 0] - u[:, 0, 0])) / 2
    uvar = np.bincount(piece, ua, n)
    # who lies on whom
    G = 512
    mask = np.zeros((n, G * G // 8 + 1), np.uint8)
    pageof = {}
    for i in range(n):
        t = np.where(piece == i)[0]
        pageof[i] = fig.page[t[0]]
        tid, _ = raster(u[t] % 1.00001, G)
        mask[i, : G * G // 8] = np.packbits(tid.ravel() >= 0)
    count = np.array([np.unpackbits(m).sum() for m in mask])
    stack = np.arange(n)
    for i in range(n):
        for j in range(i):
            if pageof[i] == pageof[j] and min(count[i], count[j]) > 0:
                both = np.unpackbits(mask[i] & mask[j]).sum()
                if both > 0.55 * min(count[i], count[j]):
                    stack[stack == stack[i]] = stack[j]
    stacks = [np.where(stack == s)[0] for s in np.unique(stack)]
    side = math.ceil(math.sqrt(len(stacks)))
    for k, s in enumerate(stacks):
        t = np.isin(piece, s)
        # metres per unit of the page, times what it is worth
        f = math.sqrt(area[s].sum() / max(uvar[s].sum(), 1e-12)) * max(worth[s])
        c = u[t].reshape(-1, 2)
        mid = (c.min(0) + c.max(0)) / 2
        u[t] = (u[t] - mid) * f + [k % side * 4.0, k // side * 4.0]
    me = bpy.data.meshes.new("lay")
    me.from_pydata([(0.0, 0.0, 0.0)] * 0 + [tuple(p) for p in fig.co[fig.tri].reshape(-1, 3)], [], [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(u))])
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", u.reshape(-1).astype(np.float32))
    ob = bpy.data.objects.new("lay", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", margin_method="FRACTION", margin=gap / size, shape_method="CONCAVE", merge_overlap=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    out = np.empty(len(u) * 6, np.float32)
    ob.data.uv_layers[0].data.foreach_get("uv", out)
    bpy.data.objects.remove(ob)
    out = out.reshape(-1, 3, 2).astype(float)
    i = int(np.argmax(fig.area))
    before, after = np.linalg.norm(u[i, 1] - u[i, 0]), np.linalg.norm(out[i, 1] - out[i, 0])
    return out, after / before * size


def raster(uv, size, high=None):
    """Which triangle lies on the middle of each pixel (first row at the top), and where in it."""
    high = high or size
    tid = np.full((high, size), -1, np.int32)
    bar = np.zeros((high, size, 2), np.float32)
    p = np.stack([uv[..., 0] * size - 0.5, (1 - uv[..., 1]) * high - 0.5], -1)
    lo = np.clip(np.ceil(p.min(1) - 1e-6), 0, [size - 1, high - 1]).astype(int)
    hi = np.clip(np.floor(p.max(1) + 1e-6), 0, [size - 1, high - 1]).astype(int)
    for t in range(len(p)):
        x0, y0 = lo[t]
        x1, y1 = hi[t]
        if x1 < x0 or y1 < y0:
            continue
        (ax, ay), (bx, by), (cx, cy) = p[t]
        d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(d) < 1e-12:
            continue
        xs = np.arange(x0, x1 + 1)[None] - ax
        ys = np.arange(y0, y1 + 1)[:, None] - ay
        b = (xs * (cy - ay) - (cx - ax) * ys) / d
        c = ((bx - ax) * ys - xs * (by - ay)) / d
        m = (b >= -1e-6) & (c >= -1e-6) & (b + c <= 1 + 1e-6)
        if m.any():
            tid[y0:y1 + 1, x0:x1 + 1][m] = t
            s = bar[y0:y1 + 1, x0:x1 + 1]
            s[m] = np.stack([b[m], c[m]], -1)
    return tid, bar


def sample(im, u, v):
    """Picture at places of its page, v upwards; between pixels a mix of the four around."""
    h, w = im.shape[:2]
    x = np.clip(u * w - 0.5, 0, w - 1.001)
    y = np.clip((1 - v) * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(np.int32), y.astype(np.int32)
    fx, fy = (x - x0).astype(np.float32)[:, None], (y - y0).astype(np.float32)[:, None]
    a = im[y0, x0] * (1 - fx) + im[y0, x0 + 1] * fx
    b = im[y0 + 1, x0] * (1 - fx) + im[y0 + 1, x0 + 1] * fx
    return a * (1 - fy) + b * fy


class Carry:
    """Carries pages over into the new picture: `over` samples per pixel and direction."""

    def __init__(self, fig, uv, size, over=2):
        self.fig, self.uv, self.size, self.over = fig, uv, size, over
        tid, bar = raster(uv, size * over)
        self.at = np.where(tid.ravel() >= 0)[0]
        self.t = tid.ravel()[self.at]
        b = bar.reshape(-1, 2)[self.at]
        self.b = np.c_[1 - b[:, 0] - b[:, 1], b].astype(np.float32)
        px = self.at // (size * over) // over * size + self.at % (size * over) // over
        self.px = px
        self.cover = np.bincount(px, minlength=size * size)
        self.pages = {p: np.where(fig.page[self.t] == p)[0] for p in sorted(set(fig.page))}
        src = np.einsum("nk,nkd->nd", self.b, fig.uv[self.t].astype(np.float32))
        self.src = src

    def mean(self, val):
        """Per pixel the mean of the samples on it; pixels no piece covers take the value of the nearest that one does."""
        ch = val.shape[1]
        out = np.stack([np.bincount(self.px, val[:, k], self.size * self.size) for k in range(ch)], 1)
        used = self.cover > 0
        out[used] /= self.cover[used][:, None]
        out = out.reshape(self.size, self.size, ch).astype(np.float32)
        free = ~used.reshape(self.size, self.size)
        near = distance_transform_edt(free, return_distances=False, return_indices=True)
        return out[near[0], near[1]]

    def colour(self, page_of, ch=3):
        """page_of(name) -> picture. The mean is taken of light, not of numbers: ask for linear values."""
        val = np.zeros((len(self.at), ch), np.float32)
        for p, i in self.pages.items():
            im = page_of(p)
            if im is None:
                continue
            val[i] = sample(im[..., :ch] if im.ndim == 3 else im[..., None], self.src[i, 0], self.src[i, 1])
        return self.mean(val)

    def frames(self, uv):
        """Per triangle the directions in space in which u and v of a layout grow, as lengths per unit."""
        p = self.fig.co[self.fig.tri]
        e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
        d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
        n = np.cross(e1, e2)
        q = np.maximum((n * n).sum(1, keepdims=True), 1e-30)
        a, b = np.cross(e2, n) / q, np.cross(n, e1) / q  # a·e1 = 1, a·e2 = 0
        return a * d1[:, :1] + b * d2[:, :1], a * d1[:, 1:] + b * d2[:, 1:]

    def normal(self, page_of, ends=None):
        """
        Normal maps are directions against the run of the picture, so they are turned with the pieces: from the page into space,
        and from there into the frame the engine builds in its shader from the run of the new picture.
        """
        f = self.fig
        N = np.einsum("nk,nkd->nd", self.b, f.nor[self.t])
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
        flat = lambda g: g - N * (g * N).sum(1, keepdims=True)
        g1 = [flat(g[self.t]) for g in self.frames(f.uv)]
        val = np.zeros((len(self.at), 3), np.float32)
        val[:, 2] = 1
        for p, i in self.pages.items():
            im = page_of(p)
            if im is not None:
                val[i] = sample(im, self.src[i, 0], self.src[i, 1]) * 2 - 1
        T, B = (g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12) for g in g1)
        o = val[:, :1] * T + val[:, 1:2] * B + val[:, 2:3] * N
        o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-12)
        T, B = (flat(g[self.t]) for g in self.frames(self.uv))
        s = 1 / np.sqrt(np.maximum(np.maximum((T * T).sum(1), (B * B).sum(1)), 1e-20))[:, None]
        T, B = T * s, B * s
        c = (o * N).sum(1)
        q = o - N * c[:, None]
        tt, tb, bb = (T * T).sum(1), (T * B).sum(1), (B * B).sum(1)
        d = tt * bb - tb * tb
        d = np.where(np.abs(d) < 1e-6, 1e-6, d)
        qt, qb = (q * T).sum(1), (q * B).sum(1)
        r = np.stack([(qt * bb - qb * tb) / d, (qb * tt - qt * tb) / d, np.maximum(c, 0.05)], 1)
        r /= np.linalg.norm(r, axis=1, keepdims=True)
        m = self.mean(r)
        m /= np.maximum(np.linalg.norm(m, axis=2, keepdims=True), 1e-6)
        return m * 0.5 + 0.5


def linear(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(np.asarray(c, np.float32), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
