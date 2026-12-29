"""
Ground of a snow map (engine/terrainSplat.ts, set `snow`): colour layers for the splat and the relief of the snow as a
Babylon detail map (R = colour, G = normal Y, B = roughness, A = normal X). Made from what fine.py and build.py wrote.

  python -I tools/materials/snowground.py <public/assets/textures>

Prints the layers' linear means for terrainSplat.ts.
"""
import os, sys
import numpy as np
from PIL import Image

T = sys.argv[1]
lin = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
for name, src in (('powder', 'snow'), ('packed', 'snow_packed'), ('ice', 'ice')):
    im = Image.open(os.path.join(T, src, 'albedo.webp')).convert('RGB')
    print(name, [round(float(v), 3) for v in lin(np.asarray(im, np.float32) / 255).mean((0, 1))])
    im.save(os.path.join(T, 'terrain', name + '.jpg'), quality=84, optimize=True)
    im.resize((512, 512), Image.LANCZOS).save(os.path.join(T, 'terrain/512', name + '.jpg'), quality=84, optimize=True)
s = 384
n = np.asarray(Image.open(os.path.join(T, 'snow/normal.jpg')).convert('RGB').resize((s, s), Image.LANCZOS))
a = np.asarray(Image.open(os.path.join(T, 'snow/albedo.webp')).convert('L').resize((s, s), Image.LANCZOS), np.float32)
r = np.clip(127 + (a - a.mean()) * 1.5, 0, 255).astype(np.uint8)
Image.fromarray(np.stack([r, n[..., 1], np.full((s, s), 127, np.uint8), n[..., 0]], -1), 'RGBA').save(os.path.join(T, 'detail_snow.png'), optimize=True)
