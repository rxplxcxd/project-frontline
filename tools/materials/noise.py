"""
Seamless noise the surface shader reads for wear, dirt, macro variation and puddles.

  python -I tools/materials/noise.py <public/assets/textures>

surface_noise.webp, 512 px: R broad clouds, G patches with detail, B fine grain, and as a second picture's
job in one: A streaks (stored in alpha-free form: the game reads .a, so the file keeps an alpha channel).
"""
import os, sys
import numpy as np
from PIL import Image

N = 512
rng = np.random.default_rng(7)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')


def band(lo, hi, slope, ax=1.0, ay=1.0):
    r = np.hypot(fx * ax, fy * ay); r[0, 0] = 1e9
    amp = np.where((r >= lo) & (r <= hi), r ** -slope, 0)
    v = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    # even spread of values: thresholds in the shader then mean "this share of the surface"
    o = v.ravel().argsort().argsort().reshape(N, N) / (N * N - 1)
    return o


r = band(1, 24, 1.7); g = band(3, 90, 1.35); b = band(20, 250, 0.5); a = band(6, 200, 1.0, 1.0, 14.0)
out = np.stack([r, g, b, 0.02 + 0.98 * a], -1)
p = os.path.join(sys.argv[1], 'surface_noise.webp')
Image.fromarray(np.round(out * 255).astype(np.uint8), 'RGBA').save(p, quality=88, method=6, exact=True)
print(os.path.getsize(p) // 1024, 'KB')
