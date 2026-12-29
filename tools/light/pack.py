"""
Turns a raw light bake into the pictures the game loads.

  python -I tools/light/pack.py <dir from export.ts> <sky id> <out dir> [preview dir]

Adds the lamps' bake (lamps_raw.npz) in the strength look.json gives them in this weather, and at night dims the sky (`night` in sky/skies.json).

  <sky id>_l.webp   light: value = (light / range) ^ (1/3). `quality` in look.json: rooms in one pale stone show it when the format is stingy with colour
  <sky id>_s.webp   where the sun reaches, half size (devices without shadow maps)
  <sky id>_p.webp   light probes: 6 sides and the sun, rows of nx texels, several rows per line
  <sky id>_g.webp, <sky id>_gs.webp   terrain maps: the same two pictures for the ground
  <sky id>_r.webp   terrain maps: the rooms' probes, three blocks: mean light, direction, sun
  apps/game-client/src/content/light.json   range and sizes per sky
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
import pyoidn as o

LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def fill(a, ok):
    """Nearest valid neighbour for everything not ok."""
    if ok.all() or not ok.any(): return a
    i = distance_transform_edt(~ok, return_distances=False, return_indices=True)
    return a[tuple(i)]


def main():
    d, sky, out = sys.argv[1:4]
    prev = sys.argv[4] if len(sys.argv) > 4 else None
    pack(d, sky, out, prev)
    look = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'look.json')))[sky]
    # a map whose lamps can fail gets the same pictures once more without current, lit by the lamps that have a battery (a bake of its own): _lo and _po
    if look.get('out'): pack(d, sky, out, None, True)


def pack(d, sky, out, prev, dark=False):
    o_ = 'o' if dark else ''
    os.makedirs(out, exist_ok=True)
    J = json.load(open(os.path.join(d, 'scene.json'))); W, H = J['width'], J['height']; G = J['grid']; TR = J.get('terrain')
    R = dict(np.load(os.path.join(d, sky + '_raw.npz')))
    look = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'look.json')))[sky]; lamp = look['lamps']
    P = np.load(os.path.join(d, ('battery' if dark else look.get('bake', 'lamps')) + '_raw.npz')); k = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'sky', 'skies.json')))[sky].get('night', 1)
    R['light'] = k * R['light'].astype(np.float32) + lamp * P['light'].astype(np.float32); R['probe'] = k * R['probe'] + lamp * P['probe']
    if TR: R['ground'] = k * R['ground'].astype(np.float32) + lamp * P['ground'].astype(np.float32)
    # a bright day dazzles: next to white sand a camera sees black under every roof, an eye does not. `fill`: how many times brighter the darkest places are, and up to what light
    if look.get('fill') and not dark:
        g, x0 = look['fill']; near = lambda v: 1 + (g - 1) / (1 + (np.maximum(v, 0) / x0) ** 1.6)
        lum = lambda v: v @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        R['light'] = R['light'] * near(lum(R['light']))[..., None]; R['probe'] = R['probe'] * near(lum(R['probe']).mean(-1))[..., None, None]
    # floodlights on their masts light the ground only at real night: what they give on top of the lamps' bake
    if look.get('floods') and not dark:
        F = np.load(os.path.join(d, 'floods_raw.npz')); R['light'] += look['floods'] * F['light'].astype(np.float32); R['probe'] = R['probe'] + look['floods'] * F['probe']
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'apps', 'game-client', 'src', 'content', 'light.json'); info = json.load(open(f)) if os.path.exists(f) else {}
    me = info.setdefault(sky, {})
    if dark: me = me.setdefault('out', {})
    if 'light' in R:
        L = np.maximum(R['light'].astype(np.float32), 0); S = np.clip(R['sun'].astype(np.float32), 0, 4)
        mask = np.fromfile(os.path.join(d, 'mask.bin'), np.uint8).reshape(H, W)
        Q = np.fromfile(os.path.join(d, 'scene.bin'), np.float32).reshape(-1, 21)
        rect = Q[:, 12:16].astype(int)
        N = Q[:, 18:21]; sf = np.array(J['skies'][sky]['sunFrom']); nl = np.maximum(N @ sf, 0)
        # the sun's angle of arrival is worked out in the game: keep only whether it arrives
        for (x, y, w, h), k in zip(rect, nl): S[y:y + h, x:x + w] = S[y:y + h, x:x + w] / k if k > 0.02 else 0
        S = np.clip(S, 0, 1)
        def tidy(a):
            a = a.copy()
            for x, y, w, h in rect:
                m = mask[y:y + h, x:x + w] == 1
                a[y:y + h, x:x + w] = fill(a[y:y + h, x:x + w], m) if m.any() else 0
                x0, x1, y0, y1 = x - 2, x + w + 2, y - 2, y + h + 2
                a[y:y + h, x0:x] = a[y:y + h, x:x + 1]; a[y:y + h, x + w:x1] = a[y:y + h, x + w - 1:x + w]
                a[y0:y, x0:x1] = a[y:y + 1, x0:x1]; a[y + h:y1, x0:x1] = a[y + h - 1:y + h, x0:x1]
            return a
        L = tidy(L); D = dn(L)
        # the network needs a picture to go by: small pieces are only smoothed, inside their own edges
        for x, y, w, h in rect:
            if min(w, h) < 12: D[y:y + h, x:x + w] = gaussian_filter(L[y:y + h, x:x + w], (0.7, 0.7, 0), mode='nearest')
        L = tidy(D); S = tidy(S[..., None])[..., 0]
        rng = float(np.clip(np.percentile(L[mask == 1].max(-1), 99.95), 1, 12))
        e = np.round(np.clip(L / rng, 0, 1) ** (1 / 3) * 255).astype(np.uint8)[::-1]
        Image.fromarray(e).save(os.path.join(out, sky + f'_l{o_}.webp'), quality=look.get('quality', 86), method=6)
        s8 = Image.fromarray(np.round(S * 255).astype(np.uint8)[::-1]).resize((W // 2, H // 2), Image.BOX)
        if not dark: s8.convert('RGB').save(os.path.join(out, sky + '_s.webp'), quality=70, method=6)
        me.update(range=round(rng, 3), **({} if dark else dict(width=W, height=H, key=J.get('key', 0))))
        if prev:
            os.makedirs(prev, exist_ok=True)
            Image.fromarray(np.round(np.clip(L, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)[::-1]).save(os.path.join(prev, sky + '_light.png'))
    if TR: return terrain(d, sky, out, J, TR, R, me, info, f)
    # probes
    nx, ny, nz = G['nx'], G['ny'], G['nz']; n = nx * ny * nz
    V = np.zeros((n, 7, 3), np.float32); idx = R['probe_idx']; V[idx, :6] = R['probe']
    sun = R['probe_sun']; sf = np.array(J['skies'][sky]['sunFrom']); w = np.array([max(sf[0], 0), max(-sf[0], 0), max(sf[1], 0), max(-sf[1], 0), max(sf[2], 0), max(-sf[2], 0)])
    vis = sun.mean(-1); k = int(np.argmax(w)); V[idx, 6] = np.clip(vis[:, k] / w[k], 0, 1)[:, None]
    ok = np.zeros(n, bool); ok[idx] = True
    # a probe that sees nothing at all sits in a closed gap: treat it like a solid
    ok &= V[:, :6].sum((1, 2)) > 1e-3
    V = V.reshape(nz, ny, nx, 7, 3); ok = ok.reshape(nz, ny, nx)
    i = distance_transform_edt(~ok, sampling=(G['cell'], G['cellY'], G['cell']), return_distances=False, return_indices=True)
    V = V[tuple(i)]
    pr = float(np.clip(np.percentile(V[..., :6, :].max(-1), 99.9), 1, 12))
    e = np.clip(V / np.array([pr] * 6 + [1.0])[:, None], 0, 1); e[..., :6, :] = e[..., :6, :] ** (1 / 3)
    rows = np.round(e * 255).astype(np.uint8).transpose(3, 0, 1, 2, 4).reshape(7 * nz * ny, nx, 3)
    per = max(1, 1024 // nx); lines = -(-len(rows) // per)
    pic = np.zeros((lines, per * nx, 3), np.uint8)
    for r, line in enumerate(rows): pic[r // per, (r % per) * nx:(r % per + 1) * nx] = line
    Image.fromarray(pic).save(os.path.join(out, sky + f'_p{o_}.webp'), lossless=True, method=6)
    me.update(probeRange=round(pr, 3), **({} if dark else dict(grid=G)))
    info = dict(sorted(info.items())); json.dump(info, open(f, 'w'), indent=1)
    print(sky, {k: v for k, v in me.items() if k not in ('grid', 'out')}, {x: os.path.getsize(os.path.join(out, sky + x)) // 1024 for x in ('_l.webp', '_s.webp', '_p.webp') if os.path.exists(os.path.join(out, sky + x))}, 'KB', flush=True)


def terrain(d, sky, out, J, TR, R, me, info, f):
    """The ground's own picture and the probes of the rooms."""
    GW, GH = TR['size']; L = np.maximum(R['ground'], 0); S = R['ground_sun'].astype(np.float32)
    nx, nz = TR['nx'], TR['nz']; h = np.fromfile(os.path.join(d, 'terrain.bin'), np.float32, nx * nz).reshape(nz, nx)
    gx, gz = (np.arange(GW) + 0.5) / GW * (nx - 1), (np.arange(GH) + 0.5) / GH * (nz - 1)
    x0, z0 = np.minimum(gx.astype(int), nx - 2), np.minimum(gz.astype(int), nz - 2); fx, fz = (gx - x0)[None], (gz - z0)[:, None]
    a, b, c, e = (h[np.ix_(z0 + i, x0 + j)] for i in (0, 1) for j in (0, 1))
    y = (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + e * fx) * fz
    # how steeply the sun comes in: the game works that out itself
    sx = ((b - a) * (1 - fz) + (e - c) * fz) / TR['cell']; sz = ((c - a) * (1 - fx) + (e - b) * fx) / TR['cell']; sf = np.array(J['skies'][sky]['sunFrom'])
    nl = (-sx * sf[0] + sf[1] - sz * sf[2]) / np.sqrt(sx * sx + sz * sz + 1)
    S = np.clip(S / np.maximum(nl, 0.05), 0, 1) * (nl > 0.02)
    # under the houses nobody looks: carry on with the light beside them
    ok = (L.max(-1) > 0.02) | (y < TR['sea'] - 1); L = fill(L, ok); L = dn(L)
    rng = float(np.clip(np.percentile(L.max(-1), 99.9), 1, 12))
    enc = lambda v, r: np.round(np.clip(v / r, 0, 1) ** (1 / 3) * 255).astype(np.uint8)
    Image.fromarray(enc(L, rng)[::-1]).save(os.path.join(out, sky + '_g.webp'), quality=84, method=6)
    Image.fromarray(np.round(S * 255).astype(np.uint8)[::-1]).convert('RGB').save(os.path.join(out, sky + '_gs.webp'), quality=72, method=6)
    n = J['probes']; E = np.zeros((n, 6, 3), np.float32); idx = R['probe_idx']; E[idx] = R['probe']; sun = np.zeros(n, np.float32)
    w = np.array([max(sf[0], 0), max(-sf[0], 0), max(sf[1], 0), max(-sf[1], 0), max(sf[2], 0), max(-sf[2], 0)]); k = int(np.argmax(w))
    sun[idx] = np.clip(R['probe_sun'].mean(-1)[:, k] / w[k], 0, 1)
    # probes inside furniture or walls take their neighbour's light
    bad = np.ones(n, bool); bad[idx] = False; bad |= E.sum((1, 2)) < 1e-4
    good = np.flatnonzero(~bad); at = np.flatnonzero(bad); near = good[np.clip(np.searchsorted(good, at), 0, len(good) - 1)]; E[at] = E[near]; sun[at] = sun[near]
    mean = E.mean(1); lum = E @ LUM; m = np.maximum(mean @ LUM, 1e-4)
    dirs = np.stack([(lum[:, 0] - lum[:, 1]), (lum[:, 2] - lum[:, 3]), (lum[:, 4] - lum[:, 5])], -1) / (2 * m[:, None])
    pr = float(np.clip(np.percentile(mean.max(-1), 99.9), 0.5, 12)); W = 1024; lines = -(-n // W)
    pad = lambda v: np.concatenate([v, np.zeros((lines * W - n, 3), np.uint8)]).reshape(lines, W, 3)
    pic = np.concatenate([pad(enc(mean, pr)), pad(np.round(np.clip(dirs * 0.5 + 0.5, 0, 1) * 255).astype(np.uint8)), pad(np.repeat(np.round(sun * 255).astype(np.uint8)[:, None], 3, 1))])
    Image.fromarray(pic).save(os.path.join(out, sky + '_r.webp'), lossless=True, method=6)
    me.update(groundRange=round(rng, 3), probeRange=round(pr, 3), probes=n)
    info = dict(sorted(info.items())); json.dump(info, open(f, 'w'), indent=1)
    print(sky, me, {x: os.path.getsize(os.path.join(out, sky + x)) // 1024 for x in ('_l.webp', '_s.webp', '_g.webp', '_gs.webp', '_r.webp')}, 'KB', flush=True)


def dn(a):
    """Intel Open Image Denoise, the network for light pictures."""
    h, w = a.shape[:2]
    dev = o.Device(); dev.commit()
    f = o.Filter(dev, o.OIDN_FILTER_TYPE_RT_LIGHTMAP)
    src = np.ascontiguousarray(a, np.float32); dst = np.zeros_like(src)
    f.set_image(o.OIDN_IMAGE_COLOR, src, o.OIDN_FORMAT_FLOAT3, w, h); f.set_image(o.OIDN_IMAGE_OUTPUT, dst, o.OIDN_FORMAT_FLOAT3, w, h)
    f.commit(); f.execute()
    return np.maximum(dst, 0)


main()
