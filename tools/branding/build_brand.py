"""Builds every icon and logo size from the owner's two master images.

    python3 -I tools/branding/build_brand.py

Masters (owner-supplied artwork, 2026-12-19): branding/source/frontline-icon-source.png (square
F-symbol, 1254 px) and branding/source/frontline-banner-source.png (wide title banner, 2172x724).
Outputs go to apps/game-client/public/icons/ and apps/game-client/public/brand/; the list with
sizes and SHA-256 is written to branding/brand-manifest.json. Nothing is redrawn: icons are the
master scaled (with a transparent rounded mask or safe-zone padding), the transparent logos are
the banner with its black background keyed out by brightness (glow kept as partial alpha).
"""
import hashlib
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'branding', 'source')
PUB = os.path.join(ROOT, 'apps', 'game-client', 'public')
ICONS = os.path.join(PUB, 'icons')
BRAND = os.path.join(PUB, 'brand')
os.makedirs(ICONS, exist_ok=True)
os.makedirs(BRAND, exist_ok=True)
written = []


def save(img, path, **kw):
    fmt = 'WEBP' if path.endswith('.webp') else 'ICO' if path.endswith('.ico') else 'PNG'
    if fmt == 'PNG':
        kw.setdefault('optimize', True)
    if fmt == 'WEBP':
        kw.setdefault('quality', 90)
        kw.setdefault('method', 6)
    img.save(path, fmt, **kw)
    data = open(path, 'rb').read()
    written.append({'path': os.path.relpath(path, ROOT), 'size': list(img.size), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})


def rounded_mask(size, inset, radius, ss=4):
    """Anti-aliased rounded-rectangle mask (supersampled)."""
    big = Image.new('L', (size * ss, size * ss), 0)
    ImageDraw.Draw(big).rounded_rectangle([inset * ss, inset * ss, (size - inset) * ss - 1, (size - inset) * ss - 1], radius=radius * ss, fill=255)
    return big.resize((size, size), Image.LANCZOS)


def lum_key(rgb):
    """Black background -> transparent. Alpha from brightness, colour un-premultiplied, so the
    logo composites over any dark or light background with its glow intact."""
    a = np.asarray(rgb.convert('RGB')).astype(np.float32) / 255.0
    m = a.max(axis=2)
    alpha = np.clip((m - 0.045) / (1 - 0.045), 0, 1)
    # keep solid parts solid: lift alpha so white and bright orange are fully opaque
    alpha = np.clip(alpha * 1.35, 0, 1)
    col = np.where(alpha[..., None] > 1e-3, np.clip(a / np.maximum(alpha[..., None], 1e-3), 0, 1), 0)
    out = np.dstack([col, alpha])
    return Image.fromarray((out * 255 + 0.5).astype(np.uint8), 'RGBA')


def main():
    icon = Image.open(os.path.join(SRC, 'frontline-icon-source.png')).convert('RGB')
    banner = Image.open(os.path.join(SRC, 'frontline-banner-source.png')).convert('RGB')
    S = icon.size[0]
    assert icon.size[0] == icon.size[1], 'icon master must be square'

    # --- app icons -------------------------------------------------------------------------
    # master: the artwork as delivered (black square), 1024
    save(icon.resize((1024, 1024), Image.LANCZOS), os.path.join(ICONS, 'icon-1024.png'))
    # "any" purpose: transparent outside the glowing frame (frame at ~5 % inset, corner ~26 %)
    mask = rounded_mask(S, inset=int(S * 0.035), radius=int(S * 0.235))
    any_rgba = icon.copy().convert('RGBA')
    any_rgba.putalpha(mask)
    for n in (512, 384, 256, 192, 144, 96):
        save(any_rgba.resize((n, n), Image.LANCZOS), os.path.join(ICONS, f'icon-{n}.png'))
    # maskable: Android crops to a circle / squircle inside the central 80 %: the framed
    # artwork is scaled into that safe zone on the black of the artwork itself
    for n in (512, 192):
        canvas = Image.new('RGB', (n, n), (0, 0, 0))
        inner = int(n * 0.84)
        art = icon.resize((inner, inner), Image.LANCZOS)
        canvas.paste(art, ((n - inner) // 2, (n - inner) // 2))
        save(canvas, os.path.join(ICONS, f'icon-maskable-{n}.png'))
    # iOS home screen: opaque square (iOS rounds it; the frame sits well inside its mask)
    save(icon.resize((180, 180), Image.LANCZOS), os.path.join(ICONS, 'apple-touch-icon.png'))
    save(icon.resize((167, 167), Image.LANCZOS), os.path.join(ICONS, 'apple-touch-icon-167.png'))
    save(icon.resize((152, 152), Image.LANCZOS), os.path.join(ICONS, 'apple-touch-icon-152.png'))
    # favicons: tighter crop (frame to the edge) so the F reads at 16-48 px
    c = int(S * 0.03)
    tight = any_rgba.crop((c, c, S - c, S - c))
    fav = {n: tight.resize((n, n), Image.LANCZOS) for n in (16, 32, 48, 64)}
    for n in (16, 32, 48):
        save(fav[n], os.path.join(ICONS, f'favicon-{n}.png'))
    save(fav[64], os.path.join(PUB, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])

    # --- banner / logos --------------------------------------------------------------------
    bw, bh = banner.size
    # wide master on dark (as delivered) in web sizes
    for w in (2172, 1600, 1280, 960, 640):
        img = banner if w == bw else banner.resize((w, round(bh * w / bw)), Image.LANCZOS)
        save(img, os.path.join(BRAND, f'frontline-banner-{w}.webp'))
    save(banner, os.path.join(BRAND, 'frontline-banner-master.png'))
    # transparent banner (frame + lettering, no black)
    keyed = lum_key(banner)
    for w in (1600, 960):
        save(keyed.resize((w, round(bh * w / bw)), Image.LANCZOS), os.path.join(BRAND, f'frontline-banner-transparent-{w}.png'))
    save(keyed.resize((1280, round(bh * 1280 / bw)), Image.LANCZOS), os.path.join(BRAND, 'frontline-banner-transparent-1280.webp'), lossless=False, quality=92)
    # standalone lettering (the slash mark + FRONTLINE + underline), transparent, cropped tight
    a = np.asarray(banner).astype(np.int32)
    core = (a.min(axis=2) > 205)  # the white letters
    ys, xs = np.where(core[140:bh - 140, 120:bw - 120])
    x0, x1 = xs.min() + 120, xs.max() + 120
    y0, y1 = ys.min() + 140, ys.max() + 140
    pad_x, pad_y = int((x1 - x0) * 0.035), int((y1 - y0) * 0.22)
    box = tuple(int(v) for v in (max(0, x0 - pad_x - 70), max(0, y0 - pad_y), min(bw, x1 + 14), min(bh, y1 + pad_y)))
    # the frame's corner stripes reach into the bottom right of that box: not part of the mark
    cut = (int(x1 - (x1 - x0) * 0.13), int(y1 + (y1 - y0) * 0.02))
    keyed_mark = keyed.copy()
    ImageDraw.Draw(keyed_mark).rectangle([cut[0], cut[1], bw, bh], fill=(0, 0, 0, 0))
    dark_mark = banner.copy()
    ImageDraw.Draw(dark_mark).rectangle([cut[0], cut[1], bw, bh], fill=(0, 0, 0))
    lettering = keyed_mark.crop(box)
    lw, lh = lettering.size
    for w in (1200, 640, 320):
        save(lettering.resize((w, round(lh * w / lw)), Image.LANCZOS), os.path.join(BRAND, f'frontline-wordmark-{w}.png'))
    save(lettering.resize((640, round(lh * 640 / lw)), Image.LANCZOS), os.path.join(BRAND, 'frontline-wordmark-640.webp'), quality=92)
    # compact horizontal logo on dark: the same crop from the dark banner
    compact = dark_mark.crop(box)
    cw, ch = compact.size
    for w in (800, 400):
        save(compact.resize((w, round(ch * w / cw)), Image.LANCZOS), os.path.join(BRAND, f'frontline-logo-compact-{w}.webp'))
    # social / store preview (1200x630) and a splash (icon centred) for the boot screen
    og = Image.new('RGB', (1200, 630), (0, 0, 0))
    b = banner.resize((1120, round(bh * 1120 / bw)), Image.LANCZOS)
    og.paste(b, (40, (630 - b.size[1]) // 2))
    save(og, os.path.join(BRAND, 'frontline-og-1200x630.png'))
    print(json.dumps({'lettering_box': box}, indent=None))
    man = {'generator': 'tools/branding/build_brand.py', 'masters': ['branding/source/frontline-icon-source.png', 'branding/source/frontline-banner-source.png'], 'license': 'owner-supplied artwork (PROJECT: FRONTLINE identity)', 'files': written}
    with open(os.path.join(ROOT, 'branding', 'brand-manifest.json'), 'w') as f:
        json.dump(man, f, indent=2)
        f.write('\n')
    print(f'{len(written)} files written')


if __name__ == '__main__':
    sys.exit(main())
