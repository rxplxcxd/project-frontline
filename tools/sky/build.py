"""
Photographed skies for every map and weather, from CC0 Poly Haven panoramas (skies.json).

  python -I tools/sky/build.py <cache dir> <out dir> <work dir> [ids]

Per sky:
  <out>/<id>.webp       4096 px panorama, 7 degrees below the horizon up to the zenith, sun turned to
                        where the map wants it; value = (radiance / range) ^ (1 / 2.2)
  <work>/<id>_ibl.hdr   1024 px panorama without the sun disc and with the map's ground below the
                        horizon, source for the prefiltered light (tools/sky/prefilter.mjs) and for
                        the light bake
  apps/game-client/src/content/skies.json   sun direction, colours of the haze, range and light levels
Every sky is scaled so that open, level, white ground under it has the radiance `level`; the sun adds
`sun` times that on a surface facing it. `night` says how bright open ground is beside the lamps, whose light is the same
at every hour: by day it is left out (1), at night it is a few hundredths (used by the game and by tools/light/pack.py).
"""
import json, math, os, sys
import bpy
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
LOW = -7.0  # lowest elevation in the panorama


def load(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()  # row 0 = zenith


def resize(a, w, h):
    """area-averaging for whole-number reductions, bilinear otherwise"""
    H, W = a.shape[:2]
    if W % w == 0 and H % h == 0:
        return a.reshape(h, H // h, w, W // w, 3).mean((1, 3))
    y = (np.arange(h) + 0.5) * H / h - 0.5
    x = (np.arange(w) + 0.5) * W / w - 0.5
    y0 = np.clip(np.floor(y).astype(int), 0, H - 1); y1 = np.clip(y0 + 1, 0, H - 1)
    x0 = np.floor(x).astype(int) % W; x1 = (x0 + 1) % W
    fy = np.clip(y - np.floor(y), 0, 1)[:, None, None].astype(np.float32); fx = (x - np.floor(x))[None, :, None].astype(np.float32)
    return (a[y0][:, x0] * (1 - fx) + a[y0][:, x1] * fx) * (1 - fy) + (a[y1][:, x0] * (1 - fx) + a[y1][:, x1] * fx) * fy


def save_hdr(a, path):
    """Radiance picture, written by hand: Blender's own export put a display curve on the numbers,
    which made every sky light the ground too strongly and too evenly."""
    a = np.maximum(a, 0); h, w = a.shape[:2]; m = a.max(2)
    e = np.where(m > 1e-32, np.ceil(np.log2(np.maximum(m, 1e-32)) + 1e-6), -128).astype(int)
    px = np.zeros((h, w, 4), np.uint8)
    px[..., :3] = np.clip(np.floor(a / np.exp2(e)[..., None] * 256), 0, 255); px[..., 3] = np.where(m > 1e-32, e + 128, 0)
    out = [b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (h, w)]
    for row in px:
        out.append(bytes([2, 2, w >> 8, w & 255]))
        for c in range(4):
            v = row[:, c].tobytes()
            for i in range(0, w, 128): part = v[i:i + 128]; out.append(bytes([len(part)]) + part)
    with open(path, 'wb') as f: f.write(b''.join(out))


def main():
    cache, out, work = sys.argv[1:4]
    only = sys.argv[4].split(',') if len(sys.argv) > 4 else None
    table = json.load(open(os.path.join(HERE, 'skies.json')))
    os.makedirs(out, exist_ok=True); os.makedirs(work, exist_ok=True)
    dst = os.path.join(HERE, '..', '..', 'apps', 'game-client', 'src', 'content', 'skies.json')
    res = json.load(open(dst)) if os.path.exists(dst) else {}
    for sid, s in table.items():
        if only and sid not in only: continue
        a = load(os.path.join(cache, f"polyhaven__{s['src']}", f"{s['src']}_4k.hdr"))
        H, W = a.shape[:2]
        el = 90 - (np.arange(H) + 0.5) * 180 / H
        if s.get('calm'):
            # towns below a night sky: nothing near the horizon stays much brighter than the rest of it
            l = a @ LUM; low = el < 30; med = np.median(l[(el > 0) & low])
            tame, up = np.minimum(1, (1.3 * med) / np.maximum(l, 1e-6)), np.clip((el - 15) / 45, 0, 1)[:, None]
            a *= (tame + (1 - tame) * up * up * (3 - 2 * up))[..., None]
        # the sun: centre of the brightest spot of a small version
        small = resize(a, 512, 256); L = small @ LUM; L[128:] = 0
        big = a @ LUM; big[H // 2:] = 0
        my, mx = np.unravel_index(np.argmax(big), big.shape)
        yy, xx = np.mgrid[0:256, 0:512]
        k = (np.abs(yy - my * 256 / H) < 3) & (np.abs((xx - mx * 512 / W + 256) % 512 - 256) < 3)
        ys, xs = np.nonzero(k); wgt = L[ys, xs]
        ang = np.angle(np.sum(wgt * np.exp(2j * np.pi * (xs + 0.5) / 512)))
        sun_u = (ang / (2 * np.pi)) % 1; sun_el = 90 - (np.sum(wgt * (ys + 0.5)) / wgt.sum()) * 180 / 256
        fx, fy, fz = s['sunFrom']
        yaw = math.atan2(fx, fz)                       # 0 = +z, clockwise
        a = np.roll(a, int(round((yaw / (2 * math.pi) + 0.5 - sun_u) * W)), axis=1)  # u = yaw / 2pi + 0.5
        lum = a @ LUM
        if s.get('sat') is not None: a = lum[..., None] + (a - lum[..., None]) * s['sat']
        if s.get('contrast'):
            m = np.exp(np.mean(np.log(np.maximum((a @ LUM)[: H // 2], 1e-4))))
            a = m * np.power(np.maximum(a, 1e-5) / m, s['contrast'])
        a = a * np.array(s.get('tint', [1, 1, 1]), np.float32)
        # irradiance of the sky without the sun disc
        lum = a @ LUM
        cap = np.percentile(lum[: H // 2], 99.0) * 1.6
        sky = a * np.minimum(1, cap / np.maximum(lum, 1e-6))[..., None]
        sinel = np.sin(np.radians(el)); cosel = np.cos(np.radians(el))
        up = el > 0
        w = (sinel * cosel)[:, None, None] * up[:, None, None]
        E = (sky * w).sum((0, 1)) * (np.pi / H) * (2 * np.pi / W) / np.pi   # radiance of white ground
        g = s['level'] / float(E @ LUM)
        a *= g; sky *= g
        # below the horizon the photo is a mirror image: carry the horizon on instead
        i0 = int(np.searchsorted(-el, -0.35)); row = a[i0 - 3:i0].mean(0)
        k = np.ones(97, np.float32) / 97; row = np.stack([np.convolve(np.concatenate([row[-48:, c], row[:, c], row[:48, c]]), k, 'valid') for c in range(3)], 1)
        a[i0:] = row[None]
        # panorama for the background
        h2 = int(round((90 - LOW) / 180 * 2048))
        pan = resize(a, 4096, 2048)[:h2] if W != 4096 else a[:h2].copy()
        pan_l = pan @ LUM
        rng = float(max(np.percentile(pan_l, 99.6) * 1.15, s['level'] * 2))
        # soft shoulder instead of a hard clip around the sun
        t = pan / rng; tl = np.max(t, axis=2, keepdims=True); knee = 0.8
        t = np.where(tl > knee, t * (knee + (1 - knee) * (1 - np.exp(-(tl - knee) / (1 - knee)))) / np.maximum(tl, 1e-6), t)
        v = np.clip(t, 0, 1) ** (1 / 2.2) * 255
        v = np.clip(v + np.random.default_rng(1).random(v.shape[:2])[..., None] - 0.5, 0, 255)
        img = Image.fromarray(np.round(v).astype(np.uint8))
        img.save(os.path.join(out, f'{sid}.webp'), quality=88, method=6)
        img.resize((2048, h2 // 2), Image.LANCZOS).save(os.path.join(out, f'{sid}_s.webp'), quality=86, method=6)
        # light source: ground below the horizon, lit by sky and sun
        elev = max(sun_el, s.get('minElev', 0))
        sc = np.array(s['sunColor'], np.float32)
        ground = np.array(s['ground'], np.float32) * (s['level'] * (E / float(E @ LUM)) + s['sun'] * s['level'] * sc * math.sin(math.radians(elev)))
        ibl = resize(sky, 1024, 512).astype(np.float32)
        e2 = 90 - (np.arange(512) + 0.5) * 180 / 512
        f = np.clip((e2 + 4) / 4, 0, 1)[:, None, None].astype(np.float32)
        ibl = ibl * f + ground.astype(np.float32) * (1 - f)
        save_hdr(ibl.astype(np.float32), os.path.join(work, f'{sid}_ibl.hdr'))
        # haze: colour just above the horizon, all round and towards the sun
        band = sky[(el > 0.5) & (el < 5)].mean(0)
        hz = np.median(band, 0)
        c = int((yaw / (2 * math.pi) + 0.5) * W) % W
        idx = (np.arange(c - W // 16, c + W // 16)) % W
        hs = band[idx].mean(0)
        # the same all round as a smooth curve over the compass: mean, sin, cos, sin 2x, cos 2x
        bl = band @ LUM; soft = band * np.minimum(1, 2.2 * np.median(bl) / np.maximum(bl, 1e-6))[:, None]
        ph = ((np.arange(W) + 0.5) / W - 0.5) * 2 * np.pi
        ring = [soft.mean(0)] + [2 * (soft * f(ph)[:, None]).mean(0) for f in (np.sin, np.cos, lambda x: np.sin(2 * x), lambda x: np.cos(2 * x))]
        zen = sky[el > 60].mean((0, 1))
        d = [math.sin(yaw) * math.cos(math.radians(elev)), math.sin(math.radians(elev)), math.cos(yaw) * math.cos(math.radians(elev))]
        r = lambda v: [round(float(x), 4) for x in v]
        res[sid] = {'map': s['map'], 'variant': s['variant'], 'source': f"polyhaven:{s['src']}", 'range': round(rng, 4), 'low': LOW, **({'night': s['night']} if 'night' in s else {}), 'level': s['level'], 'sun': r(sc * s['sun'] * s['level']), 'sunFrom': r(d), 'haze': r(hz), 'hazeSun': r(hs), 'ring': [r(v) for v in ring], 'zenith': r(zen), 'ambient': r(E * g), 'ground': r(ground)}
        print(sid, 'sun elevation %.1f -> %.1f' % (sun_el, elev), 'range %.2f' % rng, 'haze', r(hz), os.path.getsize(os.path.join(out, f'{sid}.webp')) // 1024, 'KB', flush=True)
        json.dump(res, open(dst, 'w'), indent=1)


main()
