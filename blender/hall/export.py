"""
Turns the baked hall into what the game loads.

  python blender/hall/export.py <work dir> <out dir> [light|pictures|shape|pano] ...

light     light pictures of the structure (light0/1.webp), light in the air (air.webp)
pictures  surfaces, signs and one shared picture for all models, each in two sizes
shape     corners and triangles, raw for pack.mjs
pano      the round pictures as .hdr for tools/sky/prefilter.mjs
"""
import json
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: F401  (brings mathutils along)
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter1d

import bake
import fonts
import geo
import journeys
import pieces
import prints
import props
import scene
import structure

GAIN = 5.5            # light is stored this much stronger: the hall then needs the same exposure as the maps
RANGE = 7.            # brightest light that is kept, after GAIN: 1.0 in the picture
ATLAS = 4096
LUM = np.array([.2126, .7152, .0722])
UNLIT = ('glow', 'window', 'skylight', 'mist', 'glass', 'lit', 'screen', 'display')
#           which surfaces share a picture and are drawn together; everything else lies in the print sheet or has none
DRAWN = {'floor': 'floor', 'wall': 'wall', 'steel': 'steel', 'shutter': 'steel', 'rubber': 'plain', 'cloth': 'plain', 'deck': 'deck', 'wood': 'wood', 'asphalt': 'asphalt', 'mark': 'mark',
         'print': 'print', 'lit': 'screen', 'screen': 'screen', 'plan': 'plan', 'display': 'display', 'glow': 'glow', 'window': 'sky', 'skylight': 'sky', 'mist': 'mist', 'glass': 'glass'}


def coded(v):
    return np.round(np.clip(v * GAIN / RANGE, 0, 1) ** (1 / 3) * 255).astype(np.uint8)


def srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055)


# ---------------------------------------------------------------- light
def quiet(a):
    """Intel Open Image Denoise, the network for light pictures."""
    import pyoidn as o
    h, w = a.shape[:2]
    if not hasattr(quiet, 'dev'):
        quiet.dev = o.Device()
        quiet.dev.commit()
    f = o.Filter(quiet.dev, o.OIDN_FILTER_TYPE_RT_LIGHTMAP)
    src = np.ascontiguousarray(a, np.float32)
    dst = np.zeros_like(src)
    f.set_image(o.OIDN_IMAGE_COLOR, src, o.OIDN_FORMAT_FLOAT3, w, h)
    f.set_image(o.OIDN_IMAGE_OUTPUT, dst, o.OIDN_FORMAT_FLOAT3, w, h)
    f.commit()
    f.execute()
    return np.maximum(dst, 0)


SHOULDER = 1.15         # light on lettering and signs never gets above this


def light(work, out, S):
    high = 4 * -(-S['high'] // 4)
    size = np.where(S['turn'][:, None], S['size'][:, ::-1], S['size'])
    both = [np.load(os.path.join(work, f'light{k}.npz'))['light'].astype(np.float32)[:high] for k in (0, 1)]
    # lettering and signs stand right under their spotlights: as with a camera, what is far too bright is held back
    for i in np.flatnonzero(S['own'] & np.isin(S['g'], ('plate', 'load'))):
        (x, y), (w, h) = S['at'][i], size[i]
        much = sum(L[y:y + h, x:x + w] for L in both) @ LUM * GAIN
        for L in both:
            L[y:y + h, x:x + w] /= (1 + much / SHOULDER)[..., None]
    for layer, L in enumerate(both):
        n = [0, 0, 0]
        for i in np.flatnonzero(S['own'] & ~np.isin(S['m'], UNLIT)):
            (x, y), (w, h) = S['at'][i], size[i]
            q = L[y:y + h, x:x + w]
            if min(w, h) >= 16:
                q = quiet(q)
                n[0] += 1
            elif w * h > 1:
                for ax in (0, 1):
                    if q.shape[ax] > 2:
                        q = gaussian_filter1d(q, .7, axis=ax, mode='nearest')
                n[1] += 1
            else:
                n[2] += 1
            L[y:y + h, x:x + w] = q
        # pack.mjs makes the file for the game of it
        Image.fromarray(coded(L)[::-1]).save(os.path.join(work, f'light{layer}.png'))
        print('light', layer, 'cleaned, smoothed, single:', n, flush=True)
    return high


def inside(points, S, M):
    """Which points lie in something solid: most rays from them meet the back of a surface first."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    keep = ~np.isin(S['m'], ('ghost', 'glow', 'glass'))
    P = S['p'][keep]
    O = S['o'][keep]
    q = np.arange(len(P) * 4).reshape(-1, 4)
    co = [P.reshape(-1, 3)]
    fa = [q[:, :3], q[:, [0, 2, 3]]]
    no = [O, O]
    base = len(P) * 4
    for m in M:
        co.append(m['p'])
        fa.append(m['i'] + base)
        a = m['n'][m['i']].sum(1)
        no.append(a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9))
        base += len(m['p'])
    no = np.concatenate(no)
    T = BVHTree.FromPolygons(np.concatenate(co).tolist(), np.concatenate(fa).tolist(), all_triangles=True)
    rays = [Vector(v).normalized() for v in ((1, .1, .05), (-1, .07, -.1), (.1, 1, .06), (.05, -1, .1), (.08, .05, 1), (-.06, .1, -1))]
    bad = np.zeros(len(points), bool)
    for i, p in enumerate(points):
        n = 0
        for r in rays:
            h = T.ray_cast(Vector(p), r, 40.)
            n += h[2] is not None and float(no[h[2]] @ np.array(r)) > .05
        bad[i] = n >= 4
    return bad


def air(work, out, S, M):
    G = bake.GRID
    nx, ny, nz = G['nx'], G['ny'], G['nz']
    z, y, x = np.meshgrid(np.arange(nz), np.arange(ny), np.arange(nx), indexing='ij')
    at = np.stack([G['x0'] + x * G['cell'], G['y0'] + y * G['cell'], G['z0'] + z * G['cell']], -1).reshape(-1, 3)
    V = sum(np.load(os.path.join(work, f'light{k}.npz'))['probes'].astype(np.float32) for k in (0, 1))
    bad = inside(at, S, M) | (V.sum((1, 2)) < 2e-4)
    ok = ~bad.reshape(nz, ny, nx)
    V = V.reshape(nz, ny, nx, 6, 3)
    i = distance_transform_edt(~ok, return_distances=False, return_indices=True)
    V = V[tuple(i)]
    # rows of nx, side by side as tools/light/pack.py writes them; the seventh block (sun) stays empty
    e = np.concatenate([np.clip(V * GAIN / RANGE, 0, 1) ** (1 / 3), np.zeros_like(V[..., :1, :])], 3)
    rows = np.round(e * 255).astype(np.uint8).transpose(3, 0, 1, 2, 4).reshape(7 * nz * ny, nx, 3)
    per = 1024 // nx
    pic = np.zeros((-(-len(rows) // per), per * nx, 3), np.uint8)
    for r, line in enumerate(rows):
        pic[r // per, (r % per) * nx:(r % per + 1) * nx] = line
    f = os.path.join(out, 'air.webp')
    Image.fromarray(pic).save(f, lossless=True, quality=90, method=6)
    print('air:', int(bad.sum()), 'of', len(bad), 'probes stood in something,', os.path.getsize(f) // 1024, 'KB', flush=True)
    return dict(x0=G['x0'], y0=G['y0'], z0=G['z0'], cell=G['cell'], cellY=G['cell'], nx=nx, ny=ny, nz=nz)


def corners(work, M):
    """Light at the models' corners, smoothed along their surface."""
    C = [np.load(os.path.join(work, f'light{k}.npz'))['corners'].astype(np.float32) for k in (0, 1)]
    at = 0
    for m in M:
        n = len(m['p'])
        a = np.stack([c[at:at + n] for c in C], 1).reshape(n, 6)
        at += n
        # corners in the same place that look the same way share their light, whatever their picture says
        k = np.round(np.hstack([m['p'] * 2000, m['n'] * 6])).astype(np.int64)
        _, one = np.unique(k, axis=0, return_inverse=True)
        one = one.ravel()
        u = one.max() + 1
        w = np.bincount(one, minlength=u).astype(np.float32)
        v = np.stack([np.bincount(one, a[:, j], u) for j in range(6)], 1) / w[:, None]
        nor = np.stack([np.bincount(one, m['n'][:, j], u) for j in range(3)], 1) / w[:, None]
        i = one[m['i']]
        e = np.concatenate([i[:, [0, 1]], i[:, [1, 2]], i[:, [2, 0]]])
        e = np.concatenate([e, e[:, ::-1]])
        f = np.maximum((nor[e[:, 0]] * nor[e[:, 1]]).sum(1), 0) ** 4
        for _ in range(2):
            s = np.stack([np.bincount(e[:, 0], f * v[e[:, 1], j], u) for j in range(6)], 1)
            t = np.bincount(e[:, 0], f, u)[:, None]
            v = (v + s * .8) / (1 + t * .8)
        m['l'] = v[one].reshape(n, 2, 3)
    assert at == len(C[0]), (at, len(C[0]))


# ---------------------------------------------------------------- pictures
def linear(path, size=None):
    im = Image.open(path).convert('RGB')
    if size:
        im = im.resize(size, Image.LANCZOS if im.width <= size[0] * 2 else Image.BOX)
    return bake.lin(np.asarray(im, np.float32) / 255)


def plain(path, size=None):
    im = Image.open(path).convert('RGB')
    if size:
        im = im.resize(size, Image.LANCZOS if im.width <= size[0] * 2 else Image.BOX)
    return np.asarray(im, np.float32) / 255


def upright(n):
    v = n * 2 - 1
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6) * .5 + .5


def save(a, out, name, quality=86):
    """Full and half size."""
    p = np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
    im = Image.fromarray(p)
    for folder, q in (('', im), ('half', im.resize((im.width // 2, im.height // 2), Image.BOX))):
        os.makedirs(os.path.join(out, folder), exist_ok=True)
        f = os.path.join(out, folder, name + '.webp')
        q.save(f, quality=quality, method=6)
        print('  ', os.path.join(folder, name), q.size, os.path.getsize(f) // 1024, 'KB', flush=True)


def toned(a, sat, gain):
    """Saturation and brightness as Blender's node does it: the strongest of the three colours stays."""
    m = a.max(-1, keepdims=True)
    return (m - (m - a) * sat) * gain


def surfaces(out):
    for k, q in scene.SURF.items():
        if 'polyhaven__' not in q['col']:
            continue
        a = linear(q['col'])
        save(srgb(toned(a, q.get('sat', 1.), q.get('gain', 1.))), out, k + '_col')
        save(plain(q['nor']), out, k + '_nor', 88)
        o = plain(q['orm'])
        s, d = q.get('rough', (1., 0.))
        r = np.clip((o[..., 0] if q['grey'] else o[..., 1]) * s + d, 0, 1)
        ao = np.ones_like(r) if q['grey'] else o[..., 0]
        save(np.stack([ao, r, np.zeros_like(r) if q['grey'] else o[..., 2]], -1), out, k + '_orm', 80)


def wanted(M):
    """How many pixels wide each model's picture has to be so that it is sharp from every place of the camera (1920 across)."""
    need = {}
    for name in journeys.VIEWS:
        for tall in (False, True):
            v = journeys.place(name, tall)
            a, b = np.radians(v['yaw']), np.radians(v['pitch'])
            f = np.array((np.sin(a) * np.cos(b), -np.sin(b), np.cos(a) * np.cos(b)))
            r = np.array((np.cos(a), 0, -np.sin(a)))
            u = np.cross(f, r)
            tx = np.tan(np.radians(v['fov'] / 2))
            ty = tx * (2.05 if tall else 1 / 1.6)
            per = (1100 if tall else 1920) / 2 / tx
            for m in M:
                t = m['p'][m['i']]
                c = t.mean(1) - v['at']
                z = c @ f
                see = (z > .2) & (np.abs(c @ r) < z * tx * 1.15 + .2) & (np.abs(c @ u) < z * ty * 1.15 + .2)
                if not see.any():
                    continue
                w = m['uv'][m['i']]
                A = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1) / 2
                e1, e2 = w[:, 1] - w[:, 0], w[:, 2] - w[:, 0]
                B = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2
                for k in np.unique(m['mat'][see]):
                    q = see & (m['mat'] == k)
                    dens = np.sqrt(B[m['mat'] == k].sum() / max(A[m['mat'] == k].sum(), 1e-9))
                    near = np.percentile(z[q], 10)
                    need[m['name'], int(k)] = max(need.get((m['name'], int(k)), 0), per / near / max(dens, 1e-6))
    return need


def atlas(out, M):
    """One picture for all models. Says where each one's own picture lies in it: x, y, size as shares."""
    names = sorted({m['name'] for m in M})
    need = wanted(M)
    tiles = []
    for n in names:
        J = props.data(n)[0]
        for k, m in enumerate(J['mats']):
            if m['alpha'] != 'OPAQUE':
                a = m['factor'][3] if len(m['factor']) > 3 else 1
                if m['col']:
                    im = Image.open(os.path.join(props.CACHE, m['col']))
                    if im.mode == 'RGBA':
                        a *= np.asarray(im)[..., 3].mean() / 255
                if a < .6:
                    print('   left out:', n, k, 'see-through', round(a, 2))
                    continue
            tiles.append([n, k, need.get((n, k), 0) if m['col'] else 8])
    # powers of two, all a little smaller until they fit
    full = ATLAS * ATLAS
    lo, hi = .05, 4.
    side = lambda t, s: int(np.clip(2 ** np.round(np.log2(max(t * s, 8))), 64, 1024)) if t != 8 else 16
    for _ in range(30):
        s = (lo + hi) / 2
        if sum(side(t[2], s) ** 2 for t in tiles) <= full:
            lo = s
        else:
            hi = s
    for t in tiles:
        t.append(side(t[2], lo))
    tiles.sort(key=lambda t: (-t[3], t[0], t[1]))
    print('   texels per pixel', round(lo, 2), {s: sum(t[3] == s for t in tiles) for s in (1024, 512, 256, 128, 64, 16)})
    col, nor, orm = (np.zeros((ATLAS >> h, ATLAS >> h, 3), np.float32) for h in (0, 1, 1))
    nor[:] = (.5, .5, 1)
    orm[:] = (1, .8, 0)
    at, where = 0, {}
    for n, k, _, s in tiles:
        # along a Z curve blocks of falling size always fit without a gap
        i = at // (s * s)
        at += s * s
        x = sum(((i >> (2 * b)) & 1) << b for b in range(12)) * s
        y = sum(((i >> (2 * b + 1)) & 1) << b for b in range(12)) * s
        m = props.data(n)[0]['mats'][k]
        sat, gain = props.tone(n)
        P = lambda f: os.path.join(props.CACHE, f)
        a = linear(P(m['col']), (s, s)) if m['col'] else np.ones((s, s, 3)) * m['factor'][:3]
        a = toned(a, sat, gain)
        cap = props.TABLE[n].get('cap')
        if cap:
            # nothing on it may be brighter than this: openings that a scan filled with white
            a = a * np.minimum(1, cap / np.maximum(a.max(2, keepdims=True), 1e-4))
        col[y:y + s, x:x + s] = srgb(a)
        h = s // 2
        if m['nor']:
            nor[y // 2:y // 2 + h, x // 2:x // 2 + h] = upright(plain(P(m['nor']), (h, h)))
        o = plain(P(m['orm']), (h, h)) if m['orm'] else np.ones((h, h, 3))
        orm[y // 2:y // 2 + h, x // 2:x // 2 + h] = o * (1, m['rough'], m['metal'])
        glow = max(m['emissive'] or [0])
        where[f'{n}/{k}'] = [x / ATLAS, y / ATLAS, s / ATLAS, 1 if glow > .1 else 0]
    save(col, out, 'things_col', 84)
    save(nor, out, 'things_nor', 86)
    save(orm, out, 'things_orm', 80)
    return where


# ---------------------------------------------------------------- shape
def bytes3(v, w=None):
    a = np.zeros((len(v), 4), np.int8)
    a[:, :3] = np.round(np.clip(v, -1, 1) * 127)
    if w is not None:
        a[:, 3] = w
    return a


def shape(work, S, M, where, high):
    """Raw arrays and a list of them for pack.mjs."""
    f = open(os.path.join(work, 'shape.bin'), 'wb')
    J = dict(structure=[], models=[], at=0)

    def put(a):
        b = np.ascontiguousarray(a).tobytes()
        r = [J['at'], len(b)]
        f.write(b)
        J['at'] += len(b)
        return r
    # ---- structure: one mesh per picture
    size = {'floor': 4., 'wall': 2., 'steel': 1.6, 'deck': 1.2, 'wood': 1.4, 'asphalt': 3.}
    kind = np.array([DRAWN.get(m, '') for m in S['m']])
    c = np.cross(S['p'][:, 1] - S['p'][:, 0], S['p'][:, 2] - S['p'][:, 0]) + np.cross(S['p'][:, 2] - S['p'][:, 0], S['p'][:, 3] - S['p'][:, 0])
    back = (c * S['o']).sum(-1) < 0
    order = np.where(back[:, None], [[0, 3, 2, 1]], [[0, 1, 2, 3]])
    T = lambda a: np.take_along_axis(a, order[..., None], 1)
    p, n, b, uv, l, col = (T(S[k].astype(np.float64)) for k in ('p', 'n', 'b', 'uv', 'l', 'c'))
    # ropes: their upper end stays at the crane when the signs are lifted
    follow = np.where((S['g'][:, None] == 'load') & (p[..., 1] < 9.05), 127, 0)
    for k in dict.fromkeys(DRAWN.values()):
        s = np.flatnonzero(kind == k)
        if not len(s):
            continue
        t = uv[s] / size[k] if k in size else uv[s].copy()
        if k in size or k in ('sky', 'plain', 'mark'):
            t -= np.floor(t.min(1, keepdims=True))
        q = l[s] / (pieces.LM[0], high)
        # the kind of surface where several share a picture: rubber, cloth; window, skylight
        same = np.array([{'cloth': 1, 'skylight': 1, 'lit': 1}.get(m, 0) for m in S['m'][s]])
        P4 = p[s].reshape(-1, 3)
        idx = np.arange(len(s) * 4).reshape(-1, 4)
        tri = np.concatenate([idx[:, :3], idx[:, [0, 2, 3]]])
        # three-cornered pieces repeat a corner
        a = np.linalg.norm(np.cross(P4[tri[:, 1]] - P4[tri[:, 0]], P4[tri[:, 2]] - P4[tri[:, 0]]), axis=1)
        tri = tri[a > 1e-9]
        colour = np.clip(col[s].reshape(-1, 4), 0, 1)
        colour = np.round(np.hstack([np.sqrt(colour[:, :3]), colour[:, 3:]]) * 255).astype(np.uint8)
        J['structure'].append(dict(
            name=k, corners=len(P4), tris=len(tri),
            p=put(np.round(P4 * 4096).astype(np.int32)), n=put(bytes3(n[s].reshape(-1, 3), np.repeat(same, 4) * 127)), b=put(bytes3(b[s].reshape(-1, 3), follow[s].reshape(-1))),
            uv=put(np.round(t.reshape(-1, 2) * 16384).astype(np.int32)), l=put(np.round(np.clip(q.reshape(-1, 2), 0, 1) * 65535).astype(np.uint16)), c=put(colour), i=put(tri.astype(np.uint32))))
    # ---- models: every form once, every copy only where it stands and how it is lit
    corners(work, M)
    forms, lots = {}, []
    for m in M:
        if m['name'] not in forms:
            forms[m['name']] = len(forms)
            D, V, I = props.data(m['name'])
            t, keep, lit = np.zeros((len(V), 2)), np.zeros(len(I), bool), np.zeros(len(V))
            for k in np.unique(m['mat']):
                w = where.get(f"{m['name']}/{k}")
                if not w:
                    continue
                s = m['mat'] == k
                keep |= s
                i = np.unique(m['i'][s])
                q = m['uv'][i].copy()
                if (q < -.02).any() or (q > 1.02).any():
                    # whole turns away: each triangle back into the picture
                    f3 = np.floor(m['uv'][m['i'][s]].mean(1))
                    sh = np.zeros((len(V), 2))
                    for j in range(3):
                        sh[m['i'][s][:, j]] = f3
                    q -= sh[i]
                half = .5 / (w[2] * ATLAS)
                t[i] = np.array(w[:2]) + np.clip(q, half, 1 - half) * w[2]
                lit[i] = 127 * w[3]
            p3, n3 = V[:, :3].astype(np.float64), V[:, 3:6].astype(np.float64)
            p3[:, 0] *= -1
            n3[:, 0] *= -1
            J['models'].append(dict(name=m['name'], corners=len(V), tris=int(keep.sum()), p=put(p3.astype(np.float32)), n=put(bytes3(n3, lit)), uv=put(np.round(t * 65535).astype(np.uint16)), i=put(m['i'][keep].astype(np.uint32))))
        lots.append(dict(form=forms[m['name']], zone=m['zone'], at=props.matrix(props.PUT[m['put']])[:3].ravel().round(6).tolist(), l=put(coded(m['l'].reshape(-1, 3)).reshape(-1, 6))))
    J['copies'] = lots
    f.close()
    for s in J['structure'] + J['models']:
        print('  ', s['name'], s['corners'], 'corners', s['tris'], 'triangles')
    return J


def pano(work):
    for name in bake.PANOS:
        a = sum(np.load(os.path.join(work, f'pano_{name}{k}.npy')).astype(np.float32) for k in (0, 1)) * GAIN
        a = np.clip(a, 0, 60)
        h, w = a.shape[:2]
        m = a.max(-1)
        e = np.where(m > 1e-9, np.ceil(np.log2(np.maximum(m, 1e-9))), 0)
        q = np.concatenate([np.clip(a / (2. ** e)[..., None] * 256, 0, 255), (e + 128)[..., None]], -1).astype(np.uint8)
        q[m <= 1e-9] = 0
        with open(os.path.join(work, f'hall_{name}_ibl.hdr'), 'wb') as f:
            f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n' + f'-Y {h} +X {w}\n'.encode() + q.tobytes())
        print('round picture', name, a.shape, 'mean', a.mean((0, 1)).round(3))


if __name__ == '__main__':
    work, out, *what = sys.argv[1:]
    what = what or ['light', 'pictures', 'shape', 'pano']
    os.makedirs(out, exist_ok=True)
    g, S, M = bake.build()
    keep = os.path.join(work, 'info.json')
    J = json.load(open(keep)) if os.path.exists(keep) else {}
    if 'light' in what:
        J['high'] = int(light(work, out, S))
        J['air'] = air(work, out, S, M)
    if 'pictures' in what:
        surfaces(out)
        prints.draw(os.path.join(work, 'prints.png'), fonts.folder(), os.path.join(scene.ROOT, 'apps/game-client/public/assets/maps/blackwater.webp'))
        save(np.asarray(Image.open(os.path.join(work, 'prints.png')).convert('RGB'), np.float32) / 255, out, 'prints', 90)
        J['where'] = atlas(out, M)
    if 'shape' in what:
        J['shape'] = shape(work, S, M, J['where'], J['high'])
        J['spots'] = json.loads(json.dumps(structure.SPOTS, default=float))
        J['lamps'] = [dict(kind=l['kind'], at=[float(v) for v in l['at']], to=[float(v) for v in l['to']], watt=l['watt'], colour=scene.kelvin(l['kelvin']).tolist(), layer=l['layer'], angle=l.get('angle', 0)) for l in structure.LAMPS]
        J['prints'] = {k: list(map(float, v)) for k, v in prints.AT.items()}
        J['range'], J['gain'], J['views'] = RANGE, GAIN, journeys.VIEWS
    if 'pano' in what:
        pano(work)
    text = json.dumps(J, default=lambda v: v.item() if hasattr(v, 'item') else list(v))
    open(keep, 'w').write(text)
