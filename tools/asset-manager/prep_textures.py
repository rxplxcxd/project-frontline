"""Turns downloaded CC0 texture sets into the game's runtime layout.

  python3 -I tools/asset-manager/prep_textures.py set <cache_dir> <out_dir> [size]
      albedo.jpg, normal.jpg (OpenGL convention, as downloaded), orm.jpg (R=AO, G=roughness, B=metal)
  python3 -I tools/asset-manager/prep_textures.py neutral <out_dir> <mean 0-255> [colour kept in %] [contrast in %]
      takes the colour out of a finished albedo.jpg and sets its mean, for surfaces the game paints
      with vertex colours (plaster, linoleum, carpet)
  python3 -I tools/asset-manager/prep_textures.py detail <cache_dir> <out.png> [size] [tiles]
      Babylon detail map (R=albedo detail, G=normal Y, B=roughness detail, A=normal X), built from
      the high frequencies of a scanned set so it can sit on top of any procedural material.
"""
import glob
import os
import sys

import numpy as np
from PIL import Image, ImageFilter


def find(d, *keys):
    for k in keys:
        hits = [p for p in glob.glob(os.path.join(d, "**", "*"), recursive=True) if k in os.path.basename(p).lower() and p.lower().endswith((".jpg", ".png"))]
        if hits:
            return sorted(hits)[0]
    return None


def load(p, size, mode="RGB"):
    im = Image.open(p).convert(mode)
    if im.size != (size, size):
        im = im.resize((size, size), Image.LANCZOS)
    return im


def cmd_set(src, out, size=1024):
    os.makedirs(out, exist_ok=True)
    albedo = find(src, "_diff_", "_col_", "albedo", "color")
    normal = find(src, "_nor_gl_", "normalgl", "normal")
    rough = find(src, "_rough_", "roughness")
    arm = find(src, "_arm_")
    ao = find(src, "_ao_", "ambientocclusion")
    metal = find(src, "_metal_", "metalness")
    if not albedo or not normal:
        raise SystemExit(f"missing albedo/normal in {src}")
    load(albedo, size).save(os.path.join(out, "albedo.jpg"), quality=86, optimize=True)
    load(normal, size).save(os.path.join(out, "normal.jpg"), quality=92, optimize=True)
    if arm:
        a = np.asarray(load(arm, size))
        orm = a.copy()
    else:
        g = np.asarray(load(rough, size, "L")) if rough else np.full((size, size), 200, np.uint8)
        r = np.asarray(load(ao, size, "L")) if ao else np.full((size, size), 255, np.uint8)
        b = np.asarray(load(metal, size, "L")) if metal else np.zeros((size, size), np.uint8)
        orm = np.stack([r, g, b], -1)
    Image.fromarray(orm.astype(np.uint8)).save(os.path.join(out, "orm.jpg"), quality=88, optimize=True)
    print({k: os.path.getsize(os.path.join(out, k)) for k in ("albedo.jpg", "normal.jpg", "orm.jpg")})


def cmd_neutral(out, mean, keep=0, contrast=100):
    p = os.path.join(out, "albedo.jpg")
    a = np.asarray(Image.open(p).convert("RGB"), np.float32)
    lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
    g = lum[..., None] + (a - lum[..., None]) * keep / 100
    g = int(mean) + (g * (int(mean) / lum.mean()) - int(mean)) * contrast / 100
    g = np.clip(g, 0, 255)
    Image.fromarray(g.astype(np.uint8)).save(p, quality=86, optimize=True)


def highpass(a, radius):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    blur = np.asarray(im.filter(ImageFilter.GaussianBlur(radius)), np.float32) / 255
    return a - blur


def cmd_detail(src, out, size=512, tiles=1):
    albedo = find(src, "_diff_", "_col_", "albedo", "color")
    normal = find(src, "_nor_gl_", "normal")
    rough = find(src, "_rough_", "roughness")
    arm = find(src, "_arm_")
    lum = np.asarray(load(albedo, size, "L"), np.float32) / 255
    n = np.asarray(load(normal, size), np.float32) / 255
    if rough:
        r = np.asarray(load(rough, size, "L"), np.float32) / 255
    else:
        r = np.asarray(load(arm, size), np.float32)[..., 1] / 255
    rad = size / 24
    alb = np.clip(0.5 + highpass(lum, rad) * 1.6, 0, 1)
    rgh = np.clip(0.5 + highpass(r, rad) * 1.6, 0, 1)
    # keep only the fine part of the normal: re-centre the low frequencies on "flat"
    nx = np.clip(0.5 + highpass(n[..., 0], rad), 0, 1)
    ny = np.clip(0.5 + highpass(n[..., 1], rad), 0, 1)
    rgba = np.stack([alb, ny, rgh, nx], -1)
    if tiles > 1:
        rgba = np.tile(rgba, (tiles, tiles, 1))
    Image.fromarray((rgba * 255).astype(np.uint8), "RGBA").save(out, optimize=True)
    print({os.path.basename(out): os.path.getsize(out)})


if __name__ == "__main__":
    cmd, a, b = sys.argv[1], sys.argv[2], sys.argv[3]
    extra = [int(x) for x in sys.argv[4:]]
    {"set": cmd_set, "neutral": cmd_neutral, "detail": cmd_detail}[cmd](a, b, *extra)
