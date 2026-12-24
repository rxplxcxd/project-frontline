"""
Pictures of the hall before anything is baked:
  python blender/hall/preview.py <out dir> <WxH> <samples> <view | all | name=x,y,z,yaw,pitch,fov> ...
  (LAYERS=0|1|01, EXPOSE=n, SEASON=xmas)
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from PIL import Image

import fonts
import geo
import prints
import scene
import structure

from journeys import place

#        place, yaw, pitch, horizontal angle
VIEWS = {n: (q['at'], q['yaw'], q['pitch'], q['fov']) for n in ('home', 'play', 'operators', 'weapons', 'shop', 'profile', 'settings') for q in (place(n),)}
VIEWS |= {n + '_tall': (q['at'], q['yaw'], q['pitch'], q['fov']) for n in ('home', 'play', 'operators', 'weapons', 'shop', 'profile', 'settings') for q in (place(n, True),)}
VIEWS |= {
    'back': ((0, 6.5, 38), 180, 10, 75),
    'aisle': ((0, 1.7, -14), 0, -3, 75),
    'roof': ((-4, 3, -3), 20, -40, 80),
}

if __name__ == '__main__':
    out, size, spp, *names = sys.argv[1:]
    W, H = map(int, size.split('x'))
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t = time.time()
    pic = prints.draw(os.path.join(out, 'prints.png'), fonts.folder(), os.path.join(scene.ROOT, 'apps/game-client/public/assets/maps/blackwater.webp'))
    plan = os.path.join(scene.ROOT, 'apps/game-client/public/assets/maps/blackwater.webp')
    g = structure.build(geo.Geo())
    if os.environ.get('PROPS', '1') != '0' and os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'props.py')):
        import props
        props.dress(g)
        if os.environ.get('SEASON'):
            import festive
            festive.dress()
    scene.setup(W, H, int(spp))
    if os.environ.get('HAZE'):
        scene.haze(float(os.environ['HAZE']))
    scene.meshes(g.patches, {'print': pic, 'plan': plan, 'display': plan})
    if 'props' in sys.modules:
        props.load()
        if 'festive' in sys.modules:
            scene.bulbs(festive.lamps())
    scene.lights(structure.LAMPS, tuple(int(q) for q in os.environ.get('LAYERS', '01')))
    print('built', round(time.time() - t, 1), 's', len(g.patches), 'pieces', flush=True)
    for n in (VIEWS if names == ['all'] else names):
        t = time.time()
        name, _, at = n.rpartition('=')
        if ',' in at:
            q = [float(v) for v in at.split(',')]
            VIEWS[name] = (q[:3], *q[3:])
            n = name
        pos, yaw, pitch, fov = VIEWS[n]
        w, h = (int(H * .56), H) if n.endswith('_tall') else (W, H)
        bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = w, h
        scene.camera(pos, yaw, pitch, fov)
        a = scene.shoot(os.path.join(out, n + '.exr'))
        e = float(os.environ.get('EXPOSE', 0)) or .16 / max(1e-4, float(np.exp(np.log(a.mean(-1) + 1e-3).mean())))
        Image.fromarray((scene.tone(a, e) * 255 + .5).astype(np.uint8)).save(os.path.join(out, n + '.jpg'), quality=92)
        print(n, round(time.time() - t, 1), 's exposure', round(e, 2), flush=True)
