"""
Particle atlas: 4 x 4 cells of 256 px from two CC0 packs by Kenney (sources and licence:
apps/game-client/public/assets/fx/SOURCE.md). Red = shading detail, green = coverage (what dissolving
eats away), blue = soft body for the light. Colour comes from the shader, so one picture serves
smoke, dust, fire and dirt.

  python -I tools/fx/atlas.py <particle pack PNG dir> <smoke pack PNG dir> <out.webp>
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

P, S, OUT = sys.argv[1:4]
N, G = 256, 4
CELLS = [
    ("p", "smoke_04"), ("p", "smoke_07"), ("p", "smoke_08"), ("p", "smoke_05"),
    ("s", "White puff/whitePuff00"), ("s", "White puff/whitePuff05"), ("s", "Black smoke/blackSmoke00"), ("s", "Black smoke/blackSmoke05"),
    ("p", "fire_01"), ("p", "fire_02"), ("s", "Explosion/explosion00"), ("s", "Explosion/explosion04"),
    ("p", "dirt_01"), ("p", "dirt_03"), ("p", "scorch_03"), ("glow", ""),
]
detail = Image.open(f"{P}/smoke_01.png").convert("RGBA")


def fit(im, pad):
    """Crop to what is visible, centre in a square, leave a margin."""
    a = np.asarray(im)
    cov = a[..., 3].astype(float) * (a[..., :3].max(-1) / 255 if a[..., 3].min() == 255 else 1)
    ys, xs = np.where(cov > 8)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    s = max(x1 - x0, y1 - y0)
    q = Image.new("RGBA", (s, s))
    q.paste(im.crop((x0, y0, x1, y1)), ((s - (x1 - x0)) // 2, (s - (y1 - y0)) // 2))
    m = N - 2 * pad
    return np.asarray(q.resize((m, m), Image.LANCZOS)).astype(float) / 255


out = np.zeros((N * G, N * G, 3))
yy, xx = np.mgrid[0:N, 0:N]
rr = np.hypot(xx - N / 2 + 0.5, yy - N / 2 + 0.5) / (N / 2)
edge = np.clip((1 - rr) / 0.12, 0, 1)
for i, (src, name) in enumerate(CELLS):
    cell = np.zeros((N, N, 3))
    if src == "glow":
        g = np.clip(1 - rr, 0, 1)
        cell[..., 0] = cell[..., 1] = cell[..., 2] = g**2 * (3 - 2 * g)
    else:
        im = Image.open(f"{P if src == 'p' else S}/{name}.png").convert("RGBA")
        pad = 10
        a = fit(im, pad)
        lum = a[..., :3].max(-1) if "xplosion" not in name else a[..., 1]
        al = a[..., 3]
        if src == "p":
            al = np.clip(lum * al * 1.9, 0, 1)
        if name.startswith(("White", "Black")):
            # the silhouettes are flat inside: give them the grain of a rendered puff
            d = np.asarray(detail.resize((al.shape[1], al.shape[0]), Image.LANCZOS)).astype(float)[..., 0] / 255
            lum = np.clip(0.55 + 0.75 * (d - d[al > 0.5].mean()), 0, 1)
            al = np.clip(al * 1.25, 0, 1)
        k = slice(pad, N - pad)
        cell[k, k, 0] = lum / max(0.01, np.percentile(lum[al > 0.3], 98)) * (al > 0)
        cell[k, k, 1] = al
        soft = Image.fromarray((cell[..., 1] * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(14))
        cell[..., 2] = np.asarray(soft) / 255
    cell = np.clip(cell, 0, 1)
    cell[..., 1] *= edge
    y, x = divmod(i, G)
    out[y * N : (y + 1) * N, x * N : (x + 1) * N] = cell
Image.fromarray((out * 255).astype("uint8")).save(OUT, quality=88, method=6)
