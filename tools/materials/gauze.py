"""
The cloth of the bandage that is wound round the player's arm (engine/band.ts): one strip across, and so much of it along that it repeats.
From a photographed linen: Poly Haven, "Rough Linen" (CC0), the same that the rolls themselves are woven of (blender/generators/items.py).

Run: python -I tools/materials/gauze.py <folder with rough_linen's pictures> <apps/game-client/public/assets/hands>
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

SRC, OUT = sys.argv[1:3]
# the photograph shows this much (m); the strip is so wide; pixels across and along
SEEN, WIDE, W, H = 0.105, 0.058, 288, 512


def find(*names):
    for f in sorted(os.listdir(SRC)):
        if any(n in f.lower() for n in names):
            return os.path.join(SRC, f)
    raise SystemExit(f"no {names} in {SRC}")


def squeezed(a):
    """The piece of the photograph that lies under the strip, in its pixels."""
    n = a.shape[0]
    y = (np.arange(H) + 0.5) / H * n - 0.5
    x = (np.arange(W) + 0.5) / W * (WIDE / SEEN) * n - 0.5
    a = gaussian_filter(a, n / H / 2.4, mode="wrap")
    return map_coordinates(a, np.meshgrid(y, x, indexing="ij"), order=1, mode="grid-wrap")


def waves(rng, across, along):
    """Soft noise that repeats along the strip, stretched so far each way (pixels)."""
    a = gaussian_filter(rng.standard_normal((H, W)), (along, across), mode=("wrap", "nearest"))
    return a / a.std()


rng = np.random.default_rng(7)
grey = np.asarray(Image.open(find("diff")).convert("L"), np.float32) / 255
grey -= gaussian_filter(grey, 40, mode="wrap")
nor = np.asarray(Image.open(find("nor_gl", "nor")).convert("RGB"), np.float32) / 127.5 - 1
p, q = -nor[..., 0] / np.maximum(nor[..., 2], 0.2), nor[..., 1] / np.maximum(nor[..., 2], 0.2)
fy, fx = np.meshgrid(np.fft.fftfreq(p.shape[0]) * 2 * np.pi, np.fft.fftfreq(p.shape[1]) * 2 * np.pi, indexing="ij")
f2 = fx**2 + fy**2
f2[0, 0] = 1
high = np.real(np.fft.ifft2((-1j * fx * np.fft.fft2(p) - 1j * fy * np.fft.fft2(q)) / f2)).astype(np.float32)
high -= gaussian_filter(high, 12, mode="wrap")
tone, high = squeezed(grey), squeezed(high)
tone = np.clip(tone / np.percentile(np.abs(tone), 98), -1, 1)
lo, hi = np.percentile(high, (2, 98))
high = np.clip((high - lo) / (hi - lo), 0, 1)

# it gives across where it was pulled: shallow folds, and here and there a thread that stands out
folds = 0.55 * waves(rng, 26, 3.2) + 0.45 * waves(rng, 60, 9)
u = (np.arange(W) + 0.5) / W
edge = np.minimum(u, 1 - u)[None, :] * WIDE
folds *= 0.3 + 0.7 * np.clip(edge / 0.009, 0, 1)
hem = np.exp(-(((edge - 0.0016) / 0.0007) ** 2))
stripe = np.exp(-(((edge - 0.0052) / 0.00045) ** 2))
shade = (0.90 + 0.10 * tone) * (0.70 + 0.30 * np.clip(high * 1.5, 0, 1)) * (1 + 0.025 * np.clip(folds, -2, 2)) * (1 + 0.05 * hem)
colour = np.repeat(shade[..., None], 3, axis=2)
colour *= 1 - stripe[..., None] * (1 - np.array([0.36, 0.55, 0.62])) * (0.55 + 0.45 * high[..., None])
colour = np.clip(colour / np.percentile(colour, 99.5), 0, 1)
Image.fromarray((colour * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, "gauze_colour.webp"), quality=88, method=6)

# relief (m): threads, folds, and the hem that is woven tighter
relief = high * 0.00034 + folds * 0.00028 + hem * 0.0003
gx = np.gradient(np.pad(relief, ((0, 0), (1, 1)), mode="edge"), WIDE / W, axis=1)[:, 1:-1]
gy = np.gradient(np.pad(relief, ((1, 1), (0, 0)), mode="wrap"), SEEN / H, axis=0)[1:-1]
n = np.stack([-gx, gy, np.ones_like(gx)], axis=2)
n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, "gauze_normal.webp"), quality=90, method=6)
print({f: os.path.getsize(os.path.join(OUT, f)) for f in ("gauze_colour.webp", "gauze_normal.webp")})
