"""
What wearing does to clothes. The library's people stand with their arms out, the game's never do: they hold a weapon, crouch,
run and slide. So the shade in their folds is the mean of what those stances give (poses.json), and cloth that lies folded away
in a corner at rest but is drawn out over a hand's breadth in a stance gets the pattern of the cloth beside it, as large as it is
there: what is painted on a piece as small as a finger nail would become streaks as long as a hand. And what the library painted
black because nobody sees it while standing, but comes out from under a jacket when its wearer kneels, becomes cloth as well.
"""
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import atlas
import cloth
import rig

#: how much longer a piece of cloth is than at rest when its picture begins to look drawn, and when nothing of it is left
DRAWN = (1.9, 3.2)
#: only of small pieces (square metres at rest): what is painted on larger ones is a pattern, a band or a word, and may stretch
SMALL = (0.0014, 0.0028)
#: from how far away the cloth is taken that goes there (m)
AWAY = (0.08, 0.11, 0.15, 0.2)
#: from which brightness on cloth is drawn in, and how much brighter it may get at most
WHITE = (0.34, 0.24)
#: loose hair: how much light gets into its deepest shade, and how rough it is
HAIR = (0.55, 0.8)


def lashes(mesh, tri, eyes):
    """Which of the see-through pieces are lashes."""
    p = mesh["pos"]
    c = p[tri].mean(1)
    return (np.abs(c[:, 1] - eyes) < 0.03) & (c[:, 2] > p[p[:, 1] > eyes - 0.03, 2].max() - 0.06)


def occlusion(mesh, stances, size, samples, eyes, reach=0.16):
    """
    How much of what is round it each spot of the picture sees within a hand's breadth, baked with Cycles. 0..1, the mean over the
    stances; and which spots nobody sees at rest that come to light in one of them.
    """
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    # the cards the lashes are drawn on are mostly air: as solid sheets they put black rings round the eyes
    p, hair = mesh["pos"], mesh["index"][1].reshape(-1, 3)
    idx = np.concatenate([mesh["index"][0].reshape(-1, 3), hair[~lashes(mesh, hair, eyes)]])
    blender = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1).astype(np.float32)
    me = bpy.data.meshes.new("figure")
    me.from_pydata([tuple(v) for v in blender(p)], [], [tuple(int(i) for i in t) for t in idx])
    lay = me.uv_layers.new(name="UVMap")
    lay.data.foreach_set("uv", mesh["uv"][idx.reshape(-1)].astype(np.float32).ravel())
    me.shade_smooth()
    ob = bpy.data.objects.new("figure", me)
    sc.collection.objects.link(ob)
    m = bpy.data.materials.new("ao")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em, ao, tex = (nt.nodes.new(k) for k in ("ShaderNodeOutputMaterial", "ShaderNodeEmission", "ShaderNodeAmbientOcclusion", "ShaderNodeTexImage"))
    ao.inputs["Distance"].default_value = reach
    ao.samples = 8
    nt.links.new(ao.outputs["AO"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    im = bpy.data.images.new("ao", size, size, float_buffer=True)
    im.colorspace_settings.name = "Non-Color"
    tex.image = im
    nt.nodes.active = tex
    me.materials.append(m)
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = max(1, samples // 8)
    sc.cycles.use_denoising = False
    sc.render.bake.margin = 6
    sc.render.bake.use_clear = False
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    one = np.empty(size * size * 4, np.float32)

    def bake(pos):
        me.vertices.foreach_set("co", blender(pos).ravel())
        me.update()
        im.pixels.foreach_set(np.ones(size * size * 4, np.float32))
        bpy.ops.object.bake(type="EMIT")
        im.pixels.foreach_get(one)
        return np.clip(one.reshape(size, size, 4)[::-1, :, 0], 0, 1)

    rest, a, most = bake(p), np.zeros((size, size), np.float32), np.zeros((size, size), np.float32)
    for _, share, S in stances:
        b = bake(rig.bend(mesh, S)[0])
        a += share * b
        most = np.maximum(most, gaussian_filter(b, 1))
    return a, (gaussian_filter(rest, 1) < 0.12) & (most > 0.2)


def shade(a, colour):
    """The red channel of the shipped picture, as large as the page. colour: the page, in linear light: what is light throws light back into its own folds."""
    size = a.shape[0]
    # what lies behind the eyes and inside the collar is black and never seen: it must not run into its surroundings
    near = distance_transform_edt((gaussian_filter(a, 2) < 0.25) | (a < 0.2), return_distances=False, return_indices=True)
    a = gaussian_filter(a[near[0], near[1]], 0.8)
    a = np.asarray(Image.fromarray(a).resize((size * 2, size * 2), Image.BICUBIC)).clip(0, 1)
    # light that comes back from the other side of a fold (Jimenez and others 2016, "Practical realtime strategies for accurate indirect occlusion")
    k = gaussian_filter(np.clip(colour @ cloth.LUM, 0, 0.9), size / 340)
    return np.maximum(a, ((a * (2.0404 * k - 0.3324) - 4.7951 * k + 0.6417) * a + 2.7552 * k + 0.6903) * a).clip(0, 1)


def drawn(mesh, tri, stances):
    """How many times longer each triangle gets in the direction it gives most, in the stance that asks most of it."""
    p = mesh["pos"][tri].astype(float)
    e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    n = np.cross(e1, e2)
    ok = np.linalg.norm(n, axis=1) > 2e-7
    x = e1 / np.maximum(np.linalg.norm(e1, axis=1, keepdims=True), 1e-12)
    y = np.cross(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20), x)
    R = np.stack([np.stack([(e1 * x).sum(1), (e2 * x).sum(1)], 1), np.stack([(e1 * y).sum(1), (e2 * y).sum(1)], 1)], 1)
    back = np.zeros_like(R)
    back[ok] = np.linalg.inv(R[ok])
    most = np.ones(len(tri))
    for _, _, S in stances:
        q = rig.bend(mesh, S)[0][tri]
        most = np.maximum(most, np.linalg.svd(np.stack([q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]], 2) @ back, compute_uv=False)[:, 0])
    return np.where(ok, most, 1)


def on(v, corners, b):
    """What a value of the corners is at places on triangles."""
    return np.einsum("nk,nkd->nd", b, v[corners])


def about(tree, tone, p, wide, most):
    """The tone round places: mean of the spots within a distance."""
    d, i = tree.query(p, k=min(most, len(tone)))
    w = np.exp(-0.5 * ((d - d[:, :1]) / wide) ** 2)
    return (tone[i] * w[..., None]).sum(1) / w.sum(1, keepdims=True)


def spread(mesh, tri, which, colour, a, rng):
    """Spots spread over triangles, leaving out what is dark because nobody sees it. -> triangle, where on it, tone"""
    pos = mesh["pos"].astype(float)
    area = np.linalg.norm(np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]]), axis=1) / 2
    t = np.repeat(np.arange(len(tri)), np.where(which, np.clip(area / 2e-5, 1, 60).astype(int), 0))
    b = rng.dirichlet((1, 1, 1), len(t))
    uv = on(mesh["uv"].astype(float), tri[t], b) % 1.00001
    seen = atlas.sample(a[..., None], uv[:, 0], uv[:, 1])[:, 0] > 0.3
    return t[seen], b[seen], atlas.sample(colour, uv[seen, 0], uv[seen, 1])


def lining(mesh, colour, a, out, seed=4):
    """What comes to light in a stance (out, from occlusion()) and is black on the page gets the tone of the cloth next to it. -> colour, share of the picture"""
    tri, size = mesh["index"][0].reshape(-1, 3), colour.shape[0]
    todo = np.repeat(np.repeat(out, size // len(out), 0), size // len(out), 1) & (colour @ cloth.LUM < 0.006)
    # eyes, mouths and the insides of helmets stay as they are
    hidden = np.where(np.isin(mesh["joints"], [mesh["names"].index(n) for n in ("Head", "neck_01")]), mesh["weights"], 0).sum(1)
    tid, bar = atlas.raster(mesh["uv"][tri].astype(float), size)
    px = np.flatnonzero(todo.ravel() & (tid.ravel() >= 0))
    px = px[hidden[tri[tid.ravel()[px]]].mean(1) < 0.3]
    if len(px) < 50:
        return colour, 0.0
    pos = mesh["pos"].astype(float)
    ti, bi, tone = spread(mesh, tri, np.ones(len(tri), bool), colour, a, np.random.default_rng(seed))
    cloths = tone @ cloth.LUM > 0.006
    t, b = tid.ravel()[px], bar.reshape(-1, 2)[px]
    k = np.zeros((size, size), np.float32)
    k.ravel()[px] = 1
    c = colour.copy()
    c.reshape(-1, 3)[px] = about(cKDTree(on(pos, tri[ti], bi)[cloths]), tone[cloths], on(pos, tri[t], np.c_[1 - b.sum(1), b]), 0.03, 200)
    # and on into the gap beside it
    dist, near = distance_transform_edt(k == 0, return_indices=True)
    gap = (tid < 0) & (dist < 8)
    c[gap] = c[near[0], near[1]][gap]
    return c, float(k.mean())


class Beside:
    """The cloth of one piece of clothing that stays as it is, in one stance: from where a place next to it gets its colour."""

    def __init__(self, q, tri, uv, which, spots):
        self.q, self.tri, self.uv = q, tri[which], uv
        self.tree = BVHTree.FromPolygons(q.tolist(), self.tri.tolist())
        t, b, self.tone = spots
        self.spots = cKDTree(on(q, tri[t], b))

    def nearest(self, p):
        """-> place in the picture, how far away, which way it faces"""
        hit = [self.tree.find_nearest(v) for v in p.tolist()]
        at, n, i, d = (np.array([h[k] for h in hit], int if k == 2 else float) for k in range(4))
        c = self.q[self.tri[i]]
        e1, e2, v = c[:, 1] - c[:, 0], c[:, 2] - c[:, 0], at - c[:, 0]
        a, b, g, x, y = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1), (v * e1).sum(1), (v * e2).sum(1)
        m = np.maximum(a * g - b * b, 1e-18)
        s, r = (g * x - b * y) / m, (a * y - b * x) / m
        return on(self.uv, self.tri[i], np.clip(np.stack([1 - s - r, s, r], 1), 0, 1)), d, n

    def stamp(self, p, facing, own, edge, edge_tone, page, wide, rng):
        """
        The colours for places on a piece that was drawn out: the pattern of the cloth beside it, moved there in one go as with a clone
        stamp, from where it lies on the same kind of surface, has the same colours, is all of one kind (not half a waistcoat and half
        a sleeve, and of the kind the piece is of: its own tone is `own`) and goes on best at the edges. None: there is none.
        """
        few = rng.permutation(len(p))[:120]
        i = np.arange(48) + 0.5
        z, turn = 1 - i / 24, np.pi * (1 + 5**0.5) * i
        ways = np.stack([np.sqrt(1 - z * z) * np.cos(turn), np.sqrt(1 - z * z) * np.sin(turn), z], 1)
        look = lambda c: np.sqrt(np.maximum(c, 0))
        palette = look(self.tone[np.unique(self.spots.query(p[few], k=min(60, len(self.tone)))[1])])
        palette = palette[rng.permutation(len(palette))[:300]]
        best = (np.inf, None)
        for step in AWAY:
            for w in ways:
                uv, d, n = self.nearest(p[few] + w * step)
                cost = np.minimum(d / 0.012, 4).mean() + 1.5 * (1 - (n * facing[few]).sum(1)).mean()
                if cost < best[0]:
                    c = look(atlas.sample(page, uv[:, 0], uv[:, 1]))
                    cost += np.linalg.norm(c[:, None] - palette[None], axis=2).min(1).mean() / 0.05
                    cost += np.linalg.norm(look(atlas.sample(wide, uv[:, 0], uv[:, 1])).std(0)) / 0.06 + np.linalg.norm(c.mean(0) - look(own)) / 0.08
                if cost < best[0] and len(edge):
                    uv, d, _ = self.nearest(edge + w * step)
                    cost += np.linalg.norm(look(atlas.sample(page, uv[:, 0], uv[:, 1])) - look(edge_tone), axis=1).mean() / 0.15
                if cost < best[0]:
                    best = (cost, w * step)
        if best[1] is None or best[0] > 11:
            return None, best[0]
        uv, _, _ = self.nearest(p + best[1])
        # as light as the cloth is there
        there, here = (about(self.spots, self.tone, q, 0.035, 240) @ cloth.LUM for q in (p + best[1], p))
        return atlas.sample(page, uv[:, 0], uv[:, 1]) * np.clip(here / np.maximum(there, 1e-4), 0.7, 1.4)[:, None], best[0]


def washed(colour):
    """White the way cloth is white: what throws back more than a third of the light is drawn in, so that nobody shines in the sun."""
    knee, room = WHITE
    light = colour @ cloth.LUM
    to = np.where(light > knee, knee + room * (1 - np.exp(-np.maximum(light - knee, 0) / room)), light)
    return colour * (to / np.maximum(light, 1e-6))[..., None]


def rooted(mesh, eyes):
    """
    Hair is lit as one mass: every strand the way the head bulges under it, or away from the middle of a tail, not the way its own
    sheet happens to stand. (The game lights both sides of a sheet alike; turned round for its back, half of the strands were black.)
    """
    tri = mesh["index"][1].reshape(-1, 3)
    tri = tri[~lashes(mesh, tri, eyes)] if len(tri) else tri
    if not len(tri):
        return
    p, nor, own, head = mesh["pos"], mesh["nor"], np.unique(tri), np.unique(mesh["index"][0])
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    spots = np.unique(np.round(np.concatenate([p[own], p[head]]), 4), axis=0)
    tree = cKDTree(spots)
    out = unit(np.stack([q - spots[tree.query_ball_point(q, 0.07)].mean(0) for q in p[own]]))
    far, at = cKDTree(p[head]).query(p[own])
    near = 0.7 * np.clip(1 - far / 0.04, 0, 1)[:, None]
    out = unit(out * (1 - near) + nor[head[at]] * near)
    beside = cKDTree(p[own])
    nor[own] = unit(np.stack([out[beside.query_ball_point(q, 0.02)].mean(0) for q in p[own]]))


def combed(mesh, colour, ao, eyes, light=None):
    """
    Loose hair goes with the hair painted on the head: photographed for itself some of it came out nearly black, in its own shade it
    lay on the head like a cap of tar, and where its sheets turn inwards they are painted black: strands go there. light: how much of
    the light it is to throw back (None: as it is), or that and how much of its own colour stays (the rest is grey); what is painted
    black on the head under it gets lighter with it, or it would show as lines between the strands. Returns colour, shade and where
    in the picture the loose hair lies.
    """
    size, tri = colour.shape[0], mesh["index"][1].reshape(-1, 3)
    tri = tri[~lashes(mesh, tri, eyes)] if len(tri) else tri
    if not len(tri):
        return colour, ao, np.zeros((size, size), bool)

    def place(which, wide):
        im = Image.new("L", (size, size), 0)
        draw = ImageDraw.Draw(im)
        for t in mesh["uv"][which] * [size, -size] + [0, size]:
            draw.polygon([tuple(q) for q in t], fill=255)
        on = np.asarray(im) > 0
        return on, np.clip(gaussian_filter(on.astype(np.float32), wide * size / 2048) * 2, 0, 1)[..., None]

    loose, soft = place(tri, 1.5)
    tone = gaussian_filter(colour @ cloth.LUM, 1)
    black = loose & (tone < 0.35 * np.median(tone[loose]))
    r, c = distance_transform_edt(~(loose & ~black), return_distances=False, return_indices=True)
    colour = np.where((black & (soft[..., 0] > 0))[..., None], colour[r, c], colour)
    if light:
        light, own = light if isinstance(light, tuple) else (light, 1)
        got = colour @ cloth.LUM
        hair = colour * (light / np.median(got[loose]))
        colour = colour + ((hair @ cloth.LUM)[..., None] * (1 - own) + hair * own - colour) * soft
        head = mesh["index"][0].reshape(-1, 3)
        under = place(head[(cKDTree(mesh["pos"][np.unique(tri)]).query(mesh["pos"][head].reshape(-1, 3))[0].reshape(-1, 3) < 0.025).all(1)], 7)[1]
        up = np.maximum(got, 0.7 * light) / np.maximum(got, 1e-4)
        colour = colour * (1 + (np.minimum(up, 8)[..., None] - 1) * under * (1 - soft))
        ao = ao + (1 - ao) * HAIR[0] * (under * (1 - soft))[..., 0] * (got < light)
    return colour, ao + (1 - ao) * HAIR[0] * soft[..., 0], loose


def ease(mesh, stances, colour, normal, a, seed=3, tell=None):
    """Puts fresh cloth where it gets drawn out (see above); a: from occlusion(). -> colour, normal, share of the picture touched"""
    tri, size = mesh["index"][0].reshape(-1, 3), colour.shape[0]
    weight = lambda names: sum(np.where(mesh["joints"] == mesh["names"].index(n), mesh["weights"], 0).sum(1) for n in names)
    # faces, necks and fingers have their own drawing, and nothing of theirs is folded away
    own = weight(["Head", "neck_01"]) + weight([n for n in mesh["names"] if n[:5] in ("thumb", "index", "middl", "ring_", "pinky")])
    pos, uvs = mesh["pos"].astype(float), mesh["uv"].astype(float)
    cross = lambda q: np.cross(q[tri[:, 1]] - q[tri[:, 0]], q[tri[:, 2]] - q[tri[:, 0]])
    area = np.linalg.norm(cross(pos), axis=1) / 2
    how = cloth.step(drawn(mesh, tri, stances), *DRAWN) * (1 - cloth.step(own[tri].mean(1), 0.15, 0.4)) * (1 - cloth.step(area, *SMALL))
    todo = np.flatnonzero(how > 0.01)
    if not len(todo):
        return colour, normal, 0.0
    # what hangs together in space is one piece of clothing, and what of it is drawn out side by side one place
    _, spot = np.unique(np.round(pos * 2e4).astype(np.int64), axis=0, return_inverse=True)
    t = spot.reshape(-1)[tri]
    together = lambda t: connected_components(coo_matrix((np.ones(2 * len(t)), (np.r_[t[:, 0], t[:, 1]], np.r_[t[:, 1], t[:, 2]])), shape=(spot.max() + 1,) * 2), directed=False)[1][t[:, 0]]
    shell, place = together(t), together(t[todo])
    rng = np.random.default_rng(seed)
    calm = how < 0.05
    st, sb, tone = spread(mesh, tri, calm, colour, a, rng)
    # (only what can be seen: the inside of a collar is black)
    seen = np.bincount(st, minlength=len(tri)) > 0
    tid, bar = atlas.raster(uvs[tri[todo]], size)
    px = np.flatnonzero(tid.ravel() >= 0)
    tt, bb = tid.ravel()[px], bar.reshape(-1, 2)[px]
    bb = np.c_[1 - bb.sum(1), bb]
    new, k = np.zeros((len(px), 3), np.float32), how[todo][tt].astype(np.float32)
    bent = [rig.bend(mesh, S)[0].astype(float) for _, _, S in stances]
    faces = [cross(q) for q in bent]
    (page, wide), near = (np.stack([gaussian_filter(colour[..., i], k * size / 2048) for i in range(3)], 2) for k in (1.1, 9)), {}
    for g in np.unique(place):
        its, mine = todo[place == g], place[tt] == g
        s, there = shell[its[0]], None
        if not mine.any():
            continue
        # as it is where it is largest
        S = int(np.argmax([(np.linalg.norm(f[its], axis=1) * how[its]).sum() for f in faces]))
        if (s, S) not in near:
            of = shell[st] == s
            near[s, S] = Beside(bent[S], tri, uvs, (shell == s) & calm & seen, (st[of], sb[of], tone[of])) if of.sum() >= 40 else None
        if near[s, S] is None:
            k[mine] = 0
            continue
        p = on(bent[S], tri[todo][tt[mine]], bb[mine])
        f = faces[S][todo][tt[mine]]
        # the edges: corners it shares with what stays, and the colour there
        shared = np.isin(t, np.intersect1d(t[its], t[calm & seen & (shell == s)])) & (calm & seen & (shell == s))[:, None]
        e, c = np.nonzero(shared)
        pick = rng.permutation(len(e))[:80]
        e, c = e[pick], c[pick]
        inside = np.full((len(e), 3), 0.1)
        inside[np.arange(len(e)), c] = 0.8
        uv = on(uvs, tri[e], inside) if len(e) else np.zeros((0, 2))
        # its own tone, without what is black because nobody sees it
        its_own = colour.reshape(-1, 3)[px[mine]]
        lit = its_own @ cloth.LUM > 0.006
        its_own = its_own[lit].mean(0) if lit.sum() > 20 else about(near[s, S].spots, near[s, S].tone, p, 0.02, 160).mean(0)
        got, cost = near[s, S].stamp(p, f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12), its_own, bent[S][tri[e, c]], atlas.sample(page, uv[:, 0], uv[:, 1]) if len(e) else None, page, wide, rng)
        new[mine] = about(near[s, S].spots, near[s, S].tone, p, 0.02, 160) if got is None else got
        if tell:
            tell(g, len(its), int(mine.sum()), stances[S][0], got is not None, cost)
    # the seams of the picture run on into the gaps between the pieces
    K, C = np.zeros(size * size, np.float32), np.zeros((size * size, 3), np.float32)
    K[px], C[px] = k, new
    K, C = K.reshape(size, size), C.reshape(size, size, 3)
    dist, close = distance_transform_edt(tid < 0, return_indices=True)
    every, _ = atlas.raster(uvs[np.concatenate([i.reshape(-1, 3) for i in mesh["index"]])], size)
    gap = (every < 0) & (dist < 8)
    K[gap], C[gap] = K[close[0], close[1]][gap], C[close[0], close[1]][gap]
    n = normal * 2 - 1
    n = n * (1 - K[..., None]) + np.array([0, 0, 1], np.float32) * K[..., None]
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)
    return colour * (1 - K[..., None]) + C * K[..., None], np.where(K[..., None] > 0, n * 0.5 + 0.5, normal), float((K > 0.02).mean())
