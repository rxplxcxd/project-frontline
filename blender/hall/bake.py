"""
Gathers the light of the hall with Cycles, every bounce included.

  python blender/hall/bake.py <work dir> <light0|light1|pano> [samples]

Two layers: 0 is the evening sky through windows, skylights and the gate, 1 are all lamps. The game adds them
and can fade the lamps. Written per layer: the light picture of the structure, light at the corners of the
models, light in the air (a grid of probes with six sides each). `pano` takes the round pictures for
reflections, both layers on their own.
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from PIL import Image

import geo
import pieces
import props
import scene
import structure
from geo import P

GRID = dict(x0=-14.4, y0=.5, z0=-29.4, cell=1.2, nx=25, ny=10, nz=60)
#            where, for what
PANOS = {'hall': (0, 4.6, -5), 'weapons': (10.3, 1.45, -2.2), 'operators': (9.1, 1.7, 9.0), 'booth': (9.6, 4.6, 25.0)}


def lin(v):
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)


def mean(path, sat=1., gain=1.):
    a = lin(np.asarray(Image.open(path).convert('RGB').resize((64, 64), Image.BOX), np.float32) / 255).reshape(-1, 3).mean(0)
    l = a @ [.2126, .7152, .0722]
    return (l + (a - l) * sat) * gain


def surface_means(printed, plan):
    out = {}
    for k, q in scene.SURF.items():
        out[k] = np.ones(3) if q.get('paint') else mean(q['col'], q.get('sat', 1.), q.get('gain', 1.))
    out.update(print=mean(printed), plan=mean(plan), screen=np.full(3, .01), display=np.full(3, .01), lit=np.full(3, .3), glass=np.zeros(3), rubber=np.ones(3), cloth=np.ones(3), mark=np.full(3, .72))
    return out


def mesh(name, co, faces, uv=None, col=None, normals=None):
    me = bpy.data.meshes.new(name)
    k = faces.shape[1]
    me.vertices.add(len(co))
    me.vertices.foreach_set('co', co.astype(np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    if uv is not None:
        me.uv_layers.new(name='uv').data.foreach_set('uv', uv.astype(np.float32).ravel())
    if col is not None:
        me.attributes.new('alb', 'FLOAT_COLOR', 'FACE').data.foreach_set('color', np.hstack([col, np.ones((len(col), 1))]).astype(np.float32).ravel())
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def matt(name, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    o, d = t.nodes.new('ShaderNodeOutputMaterial'), t.nodes.new('ShaderNodeBsdfDiffuse')
    t.links.new(d.outputs[0], o.inputs[0])
    if image is None:
        a = t.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'alb'
        t.links.new(a.outputs['Color'], d.inputs[0])
    else:
        d.inputs[0].default_value = (.8, .8, .8, 1)
        q = t.nodes.new('ShaderNodeTexImage')
        q.image = image
        q.select = True
        t.nodes.active = q
    return m


def picture(name, w, h):
    i = bpy.data.images.new(name, w, h, alpha=False, float_buffer=True)
    i.colorspace_settings.name = 'Non-Color'
    return i


def hidden(ob):
    ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = ob.visible_shadow = ob.visible_volume_scatter = False
    return ob


def dots(points, normals, name):
    """Tiny squares, two by two texels each, that gather the light at a point."""
    n = len(points)
    W = 2048
    per = W // 2
    H = int(np.ceil(n / per)) * 2
    a = np.where(np.abs(normals[:, :1]) < .8, [[1., 0, 0]], [[0, 1., 0]])
    u = np.cross(normals, a)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    v = np.cross(normals, u)
    r = .004
    co = np.stack([points + r * (s * u + t * v) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 1)
    i = np.arange(n)
    x, y = i % per * 2, i // per * 2
    uv = np.stack([np.stack([x + s, y + t], -1) for s, t in ((0, 0), (2, 0), (2, 2), (0, 2))], 1) / [W, H]
    img = picture(name, W, H)
    ob = hidden(mesh(name, co.reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), uv.reshape(-1, 2)))
    ob.data.materials.append(matt(name, img))

    def read():
        q = np.empty(W * H * 4, np.float32)
        img.pixels.foreach_get(q)
        q = q.reshape(H, W, 4)[..., :3]
        return q.reshape(H // 2, 2, per, 2, 3).mean((1, 3)).reshape(-1, 3)[:n]
    return ob, read


def bake(ob, spp):
    bpy.context.scene.cycles.samples = spp
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=True)


def build():
    g = structure.build(geo.Geo())
    props.dress()
    return g, pieces.structure(g.patches), pieces.models(props.PUT)


def light(work, layer, spp):
    printed, plan = os.path.join(work, 'prints.png'), os.path.join(scene.ROOT, 'apps/game-client/public/assets/maps/blackwater.webp')
    g, S, M = build()
    sc = scene.setup(64, 64, spp)
    c = sc.cycles
    c.use_adaptive_sampling = c.use_denoising = False
    c.max_bounces = c.diffuse_bounces = 7
    c.sample_clamp_indirect = 4
    c.use_light_tree = True
    # what stands in the way and throws light back
    T = surface_means(printed, plan)
    see = ~np.isin(S['m'], ('ghost', 'glow', 'window', 'skylight', 'mist', 'glass'))
    q = P(S['p'][see])
    alb = pieces.flat_colours([p for p, s in zip(g.patches, see) if s], T)
    ob = mesh('structure', q.reshape(-1, 3), np.arange(len(q) * 4).reshape(-1, 4), col=alb)
    ob.data.materials.append(matt('structure'))
    co, fa, al, n0 = [], [], [], 0
    seen = {}
    for m in M:
        if m['name'] not in seen:
            J = props.data(m['name'])[0]
            sat, gain = props.tone(m['name'])
            seen[m['name']] = np.array([mean(os.path.join(props.CACHE, k['col']), sat, gain) if k['col'] else np.array(k['factor'][:3]) * gain for k in J['mats']])
        co.append(P(m['p']))
        fa.append(m['i'] + n0)
        al.append(seen[m['name']][m['mat']])
        n0 += len(m['p'])
    ob = mesh('models', np.concatenate(co), np.concatenate(fa), col=np.clip(np.concatenate(al), .01, .9))
    ob.data.materials.append(matt('models'))
    scene.lights(structure.LAMPS, (layer,))
    out = {}
    t = time.time()

    # ---- the structure's picture
    W, H = pieces.LM
    assert S['high'] <= H, S['high']
    need = S['own'] & ~np.isin(S['m'], ('glow', 'window', 'skylight', 'mist', 'glass', 'lit', 'screen', 'display'))
    q = P(S['p'][need] + S['o'][need][:, None] * .003)
    uv = S['bake'][need] / [W, H]
    o = P(S['o'][need])
    n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) + np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 0])
    back = (n * o).sum(-1) < 0
    order = np.where(back[:, None], [[0, 3, 2, 1]], [[0, 1, 2, 3]])
    q, uv = np.take_along_axis(q, order[..., None], 1), np.take_along_axis(uv, order[..., None], 1)
    img = picture('light', W, H)
    ob = hidden(mesh('gather', q.reshape(-1, 3), np.arange(len(q) * 4).reshape(-1, 4), uv.reshape(-1, 2)))
    ob.data.materials.append(matt('gather', img))
    bake(ob, spp)
    a = np.empty(W * H * 4, np.float32)
    img.pixels.foreach_get(a)
    out['light'] = a.reshape(H, W, 4)[..., :3].astype(np.float16)
    print('structure', round(time.time() - t), 's', flush=True)
    t = time.time()

    # ---- the corners of the models; the same corner in the same place only once
    p = np.concatenate([pieces.middle(m) + m['n'] * .006 for m in M])
    n = np.concatenate([m['n'] for m in M])
    key = np.round(np.hstack([p * 400, n * 12])).astype(np.int64)
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    ob, read = dots(P(p[first]), P(n[first]), 'corners')
    bake(ob, max(16, spp // 3))
    out['corners'] = read()[back.ravel()].astype(np.float16)
    print('models', len(first), 'corners', round(time.time() - t), 's', flush=True)
    t = time.time()

    # ---- light in the air
    G = GRID
    z, y, x = np.meshgrid(np.arange(G['nz']), np.arange(G['ny']), np.arange(G['nx']), indexing='ij')
    at = np.stack([G['x0'] + x * G['cell'], G['y0'] + y * G['cell'], G['z0'] + z * G['cell']], -1).reshape(-1, 3)
    dirs = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], float)
    ob, read = dots(P((at[:, None] + dirs[None] * .01).reshape(-1, 3)), P(np.tile(dirs, (len(at), 1))), 'probes')
    bake(ob, max(16, spp // 2))
    out['probes'] = read().reshape(-1, 6, 3).astype(np.float16)
    print('probes', round(time.time() - t), 's', flush=True)
    np.savez(os.path.join(work, f'light{layer}.npz'), **out)


def pano(work, spp):
    printed, plan = os.path.join(work, 'prints.png'), os.path.join(scene.ROOT, 'apps/game-client/public/assets/maps/blackwater.webp')
    g = structure.build(geo.Geo())
    props.dress()
    sc = scene.setup(1024, 512, spp)
    scene.meshes(g.patches, {'print': printed, 'plan': plan, 'display': plan})
    props.load()
    cam = bpy.data.cameras.new('round')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    ob = bpy.data.objects.new('round', cam)
    sc.collection.objects.link(ob)
    sc.camera = ob
    # upright, the middle of the picture looks into the hall (+z)
    from mathutils import Euler
    import math
    ob.rotation_euler = Euler((math.radians(90), 0, math.radians(180)))
    day, lamps = ('window', 'skylight', 'mist'), ('glow', 'screen', 'display', 'lit')
    strength = {}
    for m in bpy.data.materials:
        for n in m.node_tree.nodes if m.node_tree else ():
            s = n.inputs.get('Emission Strength') or (n.inputs.get('Strength') if n.type == 'EMISSION' else None)
            if s is not None:
                strength[m.name] = (s, s.default_value)
    for layer in (0, 1):
        L = scene.lights(structure.LAMPS, (layer,))
        for k in day + lamps:
            if 'hall_' + k in strength:
                s, v = strength['hall_' + k]
                s.default_value = v if (k in day) == (layer == 0) else 0
        for name, where in PANOS.items():
            t = time.time()
            ob.location = P(where)
            a = scene.shoot(os.path.join(work, f'pano_{name}{layer}.exr'))
            np.save(os.path.join(work, f'pano_{name}{layer}.npy'), a)
            print('round picture', name, layer, round(time.time() - t), 's', flush=True)
        for o in L:
            bpy.data.objects.remove(o)


if __name__ == '__main__':
    work, what = sys.argv[1:3]
    spp = int(sys.argv[3]) if len(sys.argv) > 3 else 64
    os.makedirs(work, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if what == 'pano':
        pano(work, spp)
    else:
        light(work, int(what[-1]), spp)
