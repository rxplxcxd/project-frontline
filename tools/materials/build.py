"""
Scanned CC0 surfaces (Poly Haven, fetched with tools/asset-manager) as the game wants them.

  python -I tools/materials/build.py <cache dir> <public/assets/textures> [names]

  albedo.webp  colour; for painted metal the paint is stored as neutral brightness (mean 0.4 linear)
               and gets its colour in the game, while rust and dirt keep their own colour
  normal.jpg   OpenGL normals
  orm.jpg      R = paint mask (painted metal) or ambient occlusion, G = roughness, B = metal
Each also at half size in 512/. `mean` is the linear brightness the surface should have, `keep` how
much of its own colour stays, `tone` a slight tint.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image, ImageFilter

LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
srgb = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)


def pick(d, *keys):
    for k in keys:
        h = sorted(p for p in glob.glob(os.path.join(d, '**', '*'), recursive=True) if k in os.path.basename(p).lower() and p.lower().endswith(('.jpg', '.png')))
        if h: return h[0]


def img(p, s, mode='RGB'):
    im = Image.open(p).convert(mode)
    return im if im.size == (s, s) else im.resize((s, s), Image.LANCZOS)


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def main():
    cache, out = sys.argv[1:3]
    only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
    table = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'materials.json')))
    means = {}
    mf = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'means.json')
    if os.path.exists(mf): means = json.load(open(mf))
    for name, m in table.items():
        if only and name not in only: continue
        d = os.path.join(cache, 'polyhaven__' + m['src'])
        S = 1024
        a = lin(np.asarray(img(pick(d, 'albedo', '_diff_', '_col_'), S), np.float32) / 255)
        nrm = img(pick(d, 'normal', '_nor_gl_'), S)
        arm = pick(d, 'arm', '_arm_')
        if arm: o = np.asarray(img(arm, S), np.float32) / 255
        else: o = np.stack([np.ones((S, S)), np.asarray(img(pick(d, 'rough'), S, 'L'), np.float32) / 255, np.zeros((S, S))], -1)
        o = o.copy()
        L = a @ LUM
        if m.get('paint'):
            k = {'blue': 2, 'green': 1, 'red': 0}[m['paint']]
            rest = np.max(np.delete(a, k, -1), -1) if m['paint'] != 'blue' else a[..., 0]
            q = (a[..., k] - rest) / np.maximum(a[..., k] + rest, 1e-4)
            hi = np.percentile(q, 60)
            mask = smooth(q, hi * m.get('lo', 0.3), hi * m.get('hi', 0.75))
            mask = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255
            med = np.median(L[mask > 0.9])
            grey = np.clip(L / med * 0.4, 0, 1)
            # what shows through where the paint is gone: rust in the pits, dull steel on the scrapes,
            # whatever colour the scanned thing had underneath
            r = smooth(L, 0.03, 0.2)[..., None]
            a = L[..., None] * (np.array([1.75, 0.83, 0.45], np.float32) * (1 - r) + np.array([1.08, 0.99, 0.87], np.float32) * r)
            a = grey[..., None] * mask[..., None] + a * (1 - mask[..., None])
            o[..., 0] = mask
            means[name] = {'paint': True, 'mask': round(float(mask.mean()), 3), 'rest': [round(float(v), 4) for v in ((a * (1 - mask[..., None])).sum((0, 1)) / max(1e-3, (1 - mask).sum()))]}
        else:
            c = m.get('contrast', 1)
            if c != 1:
                f = np.power(np.maximum(L, 1e-4) / L.mean(), c - 1); a = a * f[..., None]; L = a @ LUM
            a = L[..., None] + (a - L[..., None]) * m['keep']
            a = np.maximum(a, 0.002) * (m['mean'] / float((a @ LUM).mean())) * np.array(m.get('tone', [1, 1, 1]), np.float32)
            means[name] = {'albedo': [round(float(v), 4) for v in a.mean((0, 1))]}
        alb = Image.fromarray(np.round(np.clip(srgb(a), 0, 1) * 255).astype(np.uint8))
        orm = Image.fromarray(np.round(np.clip(o, 0, 1) * 255).astype(np.uint8))
        for s, sub in ((S, ''), (S // 2, '512')):
            t = os.path.join(out, name, sub); os.makedirs(t, exist_ok=True)
            for old in ('albedo.jpg',):
                if os.path.exists(os.path.join(t, old)): os.remove(os.path.join(t, old))
            f = (lambda i: i) if s == S else (lambda i: i.resize((s, s), Image.LANCZOS))
            f(alb).save(os.path.join(t, 'albedo.webp'), quality=82, method=6)
            f(nrm).save(os.path.join(t, 'normal.jpg'), quality=88, optimize=True)
            f(orm).save(os.path.join(t, 'orm.jpg'), quality=84, optimize=True)
        print(name, means[name], sum(os.path.getsize(os.path.join(out, name, x)) for x in ('albedo.webp', 'normal.jpg', 'orm.jpg')) // 1024, 'KB', flush=True)
    json.dump(means, open(mf, 'w'), indent=1)


main()
