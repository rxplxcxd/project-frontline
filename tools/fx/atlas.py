"""
Particle atlas: 4 x 4 cells of 256 px from two CC0 packs by Kenney (sources and licence:
apps/game-client/public/assets/fx/SOURCE.md) and flames from a small fluid simulation of our own.
Red = shading detail (for fire: how hot), green = coverage (what dissolving eats away), blue = soft
body for the light. Colour comes from the shader, so one picture serves smoke, dust, fire and dirt.

  python -I tools/fx/atlas.py <particle pack PNG dir> <smoke pack PNG dir> <out.webp>
"""
import sys

import numpy as np
from PIL import Image, ImageFilter

P, S, OUT = sys.argv[1:4]
N, G = 256, 4
CELLS = [
    ("p", "smoke_04"), ("p", "smoke_07"), ("p", "smoke_08"), ("p", "smoke_05"),
    ("s", "White puff/whitePuff00"), ("s", "White puff/whitePuff05"), ("flame", "0"), ("flame", "1"),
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


def flames(picks, seed=3):
    """Pictures of a burning flame: hot gas rising out of a line at the bottom (stable fluids, periodic box)."""
    from scipy.ndimage import gaussian_filter, map_coordinates

    rng = np.random.default_rng(seed)
    H, W = 384, N
    y, x = np.mgrid[0:H, 0:W].astype(float)
    ky, kx = np.meshgrid(np.fft.fftfreq(H) * 2 * np.pi, np.fft.fftfreq(W) * 2 * np.pi, indexing="ij")
    k2 = kx**2 + ky**2
    k2[0, 0] = 1
    damp = np.exp(-k2 * 0.35)
    u, v, t = np.zeros((H, W)), np.zeros((H, W)), np.zeros((H, W))  # rows count downwards: v < 0 rises
    # the burning line: strongest in the middle, uneven, changing all the time
    line = np.exp(-(((x[0] - W / 2) / (W * 0.19)) ** 4))
    noise = [gaussian_filter(rng.standard_normal((900, W)), (4, 8)) for _ in range(2)]
    for n in noise:
        n /= n.std()
    calm = np.clip((y - 8) / 60, 0, 1) * np.clip((H - 2 - y) / 6, 0, 1)
    start, gap, shots = 260, 37, {}
    for step in range(start + gap * max(picks) + 1):
        for k in range(10):
            t[H - 24 + k] = np.maximum(t[H - 24 + k], line * np.clip(0.95 + 0.35 * noise[0][step], 0, 1.5))
        u[H - 40 : H - 10] += line * noise[1][step] * 0.1
        v -= np.clip(t, 0, 1) * 0.05
        # small eddies are kept alive
        w = np.gradient(v, axis=1) - np.gradient(u, axis=0)
        gy, gx = np.gradient(np.abs(w))
        m = np.hypot(gx, gy) + 1e-5
        u += 0.14 * (gy / m) * w
        v -= 0.14 * (gx / m) * w
        U, V = np.fft.fft2(u * calm), np.fft.fft2(v * calm)
        d = (kx * U + ky * V) / k2
        u, v = np.fft.ifft2((U - kx * d) * damp).real * 0.992, np.fft.ifft2((V - ky * d) * damp).real * 0.992
        at = [y + 1.9 - v, x - u]
        u, v, t = (map_coordinates(f, at, order=1, mode="grid-wrap") for f in (u, v, t))
        # it burns out: slowly at first, all at once where it is thin
        t = gaussian_filter(t, 0.45)
        t = np.clip(t - 0.0098 * (0.3 + 1.5 * (1 - np.clip(t, 0, 1)) ** 2), 0, 1.3) * calm
        if step >= start and (step - start) % gap == 0 and (step - start) // gap in picks:
            shots[(step - start) // gap] = t.copy()
    cells = []
    for i in picks:
        t = shots[i]
        # the flame fills the height of its cell, its foot at the bottom
        top, foot = max(0, np.where(t.max(1) > 0.1)[0].min() - 6), H - 16
        side = foot - top
        wide = np.zeros((side, side))
        x0 = (side - W) // 2
        wide[:, max(0, x0) : max(0, x0) + min(W, side)] = t[top:foot, max(0, -x0) : max(0, -x0) + min(W, side)]
        a = np.clip(np.asarray(Image.fromarray(wide.astype("float32"), mode="F").resize((N - 16, N - 16), Image.BICUBIC)), 0, 1)
        up = np.linspace(1, 0, N - 16)[:, None]
        c = np.zeros((N, N, 3))
        k = slice(8, N - 8)
        # yellow at the foot, orange and red towards the tips
        c[k, k, 0] = np.clip(a * (1.02 - 0.62 * up**1.3), 0, 1)
        c[k, k, 1] = np.clip((a - 0.04) / 0.34, 0, 1) ** 0.85
        c[..., 1] *= np.clip((N - 9 - np.arange(N)[:, None]) / 34, 0, 1)
        c[..., 2] = np.clip(gaussian_filter(c[..., 1], 8) * 1.2, 0, 1) * np.concatenate([np.ones(8), 1 - 0.35 * up[:, 0], np.ones(8)])[:, None]
        cells.append(c)
    return cells


out = np.zeros((N * G, N * G, 3))
PICKS = [int(v) for v in sys.argv[4].split(",")] if len(sys.argv) > 4 else [0, 4]
burning = flames(PICKS)
yy, xx = np.mgrid[0:N, 0:N]
rr = np.hypot(xx - N / 2 + 0.5, yy - N / 2 + 0.5) / (N / 2)
edge = np.clip((1 - rr) / 0.12, 0, 1)
for i, (src, name) in enumerate(CELLS):
    cell = np.zeros((N, N, 3))
    if src == "glow":
        g = np.clip(1 - rr, 0, 1)
        cell[..., 0] = cell[..., 1] = cell[..., 2] = g**2 * (3 - 2 * g)
    elif src == "flame":
        cell = burning[int(name)]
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
    if src != "flame":
        cell[..., 1] *= edge
    y, x = divmod(i, G)
    out[y * N : (y + 1) * N, x * N : (x + 1) * N] = cell
Image.fromarray((out * 255).astype("uint8")).save(OUT, quality=88, method=6)
