"""
Smart finishes: every part of a model gets a finish (blackened steel, painted tube, polymer, rubber ...),
and one bake turns them into a single small texture set for the whole model. What the bake adds is what
makes a plain mesh look made and used: rounded edges in the normal map, bare metal on worn edges, dirt in
corners, scratches, dust, stencilled markings.

    s = smart.Set("w_gl6", 1024)
    steel = s.finish("steel", "#1d1f21", 0.42, 0.9, bare="#8d9093", wear=0.6)
    ... build parts with fl.box(..., material=steel) ...
    s.bake(objects)            # every mesh gets the one baked material
    fl.export_glb(path)        # then node tools/pack-glb.mjs --textures <file>

Coordinates and conventions are those of fl.py.
"""
import math
import os
import tempfile

import bpy
import numpy as np
from scipy.ndimage import distance_transform_edt

import fl

DIRT = (0.030, 0.026, 0.021)
DUST = (0.30, 0.265, 0.215)
EMPTY = (1.0, 0.0, 1.0, 1.0)  # what no part covers while baking; no finish has this colour


class Graph:
    """Short names for the shader nodes a finish needs."""

    def __init__(self, m):
        self.t = m.node_tree
        self.n = self.t.nodes
        self.n.clear()
        self.out = self.n.new("ShaderNodeOutputMaterial")

    def node(self, kind, **props):
        x = self.n.new(kind)
        for k, v in props.items():
            setattr(x, k, v)
        return x

    def link(self, a, b):
        self.t.links.new(a, b)

    def put(self, sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        elif isinstance(v, tuple):
            sock.default_value = v if len(v) == len(sock.default_value) else (*v, 1.0)
        else:
            self.link(v, sock)

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        x = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.put(x.inputs[0], a)
        self.put(x.inputs[1], b)
        if len(x.inputs) > 2:
            self.put(x.inputs[2], c)
        return x.outputs[0]

    def mul(self, *v):
        r = v[0]
        for x in v[1:]:
            r = self.math("MULTIPLY", r, x)
        return r

    def add(self, a, b):
        return self.math("ADD", a, b)

    def ramp(self, v, lo, hi):
        """Smooth step from lo to hi."""
        x = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        self.put(x.inputs["Value"], v)
        x.inputs["From Min"].default_value = lo
        x.inputs["From Max"].default_value = hi
        return x.outputs["Result"]

    def lerp(self, v, a, b):
        x = self.node("ShaderNodeMapRange", clamp=True)
        self.put(x.inputs["Value"], v)
        self.put(x.inputs["To Min"], a)
        self.put(x.inputs["To Max"], b)
        return x.outputs["Result"]

    def mix(self, k, a, b):
        x = self.node("ShaderNodeMix", data_type="RGBA", clamp_factor=True)
        self.put(x.inputs[0], k)
        self.put(x.inputs[6], a)
        self.put(x.inputs[7], b)
        return x.outputs[2]

    def noise(self, at, scale, detail=4.0, rough=0.55, stretch=None):
        if stretch:
            mp = self.node("ShaderNodeMapping")
            self.link(at, mp.inputs["Vector"])
            mp.inputs["Scale"].default_value = stretch
            at = mp.outputs[0]
        x = self.node("ShaderNodeTexNoise")
        self.link(at, x.inputs["Vector"])
        x.inputs["Scale"].default_value = scale
        x.inputs["Detail"].default_value = detail
        x.inputs["Roughness"].default_value = rough
        return x.outputs[0]


class Set:
    def __init__(self, name, size=1024, solid=False):
        """
        solid: the model has real rounded edges; worn places are then found by how thin it is there, not by how its normals turn.
        Parts that touch have to be objects of their own for that (see `apart` in bake).
        """
        self.name, self.size, self.solid = name, size, solid
        self.fins = {}

    # ------------------------------------------------------------------ finishes
    def finish(self, key, colour, rough, metal=0.0, bare=None, bare_rough=0.3, wear=0.5, dirt=0.6, dust=0.12,
               grain=0.05, bump=0.25, edge=0.0016, scratch=0.5, along=None, marks=(), ao=0.03, fine=1.0, stipple=None, figure=None, weave=None):
        """
        colour/bare: hex; `bare` is what shows where the coating is gone (None: the same stuff, only lighter).
        along: how scratches run (small number = long in that direction); without it lengthwise. marks: see _mark(); `engrave` (m) cuts one into the
        surface, `strength` is how much of its colour shows.
        edge, ao: radius of rounded edges and depth of dirty corners (m); fine: how much finer all grain is (small parts: 2-3).
        stipple: a surface made to be held: (cells per metre, height in m[, dict(check=True, box=((x, y, z), (x, y, z)))]); check:
        crossing grooves instead of dots; box: only in there.
        figure: (hex, stretch, scale, amount), a second colour that runs through it, as in wood.
        weave: threads out of a photographed cloth: dict(tone=…, height=…, size=m, much=0..1, deep=m); both are grey pictures of the same piece
        (see `threads`), laid on from the nearest of the three sides.
        """
        m = bpy.data.materials.new(f"fin_{key}")
        m.use_nodes = True
        g = Graph(m)
        geo = g.node("ShaderNodeNewGeometry")
        at, nrm = geo.outputs["Position"], geo.outputs["Normal"]
        bev = g.node("ShaderNodeBevel", samples=8)
        bev.inputs["Radius"].default_value = edge
        dot = g.node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
        g.link(bev.outputs[0], dot.inputs[0])
        g.link(nrm, dot.inputs[1])
        turned = g.math("SUBTRACT", 1.0, dot.outputs["Value"])
        if self.solid:
            thin = g.node("ShaderNodeAmbientOcclusion", samples=16, only_local=True, inside=True)
            thin.inputs["Distance"].default_value = edge
            turned = g.mul(g.math("SUBTRACT", 1.0, thin.outputs["AO"]), 0.36)
        occ = g.node("ShaderNodeAmbientOcclusion", samples=16, only_local=not self.solid)
        occ.inputs["Distance"].default_value = ao
        open_ = occ.outputs["AO"]
        n1, n2, n3 = g.noise(at, 34 * fine, 6, 0.62), g.noise(at, 420 * fine, 2, 0.5), g.noise(at, 9 * fine, 3, 0.5)
        # coating gone on outer edges, more in some places than in others
        rim = g.mul(g.ramp(turned, 0.02, 0.16), g.ramp(open_, 0.45, 0.8))
        gone = g.mul(g.ramp(g.mul(rim, g.lerp(n1, 0.1, 1.7)), 0.42, 0.62), min(1.0, wear * 1.4))
        # scratches: thin lines out of a stretched noise, in patches
        line = g.math("ABSOLUTE", g.math("SUBTRACT", g.noise(at, (38 if self.solid else 26) * fine, 2, 0.4, stretch=along or ((22, 1, 16) if self.solid else (8, 1, 8))), 0.5))
        scr = g.mul(g.math("SUBTRACT", 1.0, g.ramp(line, *((0.0006, 0.0030) if self.solid else (0.0015, 0.006)))), g.ramp(n3, 0.53, 0.62), scratch)
        # dirt in corners, dust on what faces up
        grime = g.mul(g.math("SUBTRACT", 1.0, g.ramp(open_, 0.35, 0.95)), g.lerp(n1, 0.3, 1.3), dirt)
        sep = g.node("ShaderNodeSeparateXYZ")
        g.link(nrm, sep.inputs[0])
        lay = g.mul(g.ramp(sep.outputs[2], 0.2, 0.95), g.ramp(n1, 0.35, 0.75), dust)

        base = fl.hex_rgb(colour)
        vary = g.lerp(n3, 0.86, 1.14)
        fine = g.lerp(n2, 1 - grain, 1 + grain)
        tint = g.node("ShaderNodeVectorMath", operation="SCALE")
        tint.inputs[0].default_value = base
        g.put(tint.inputs["Scale"], g.mul(vary, fine))
        col = tint.outputs[0]
        if figure:
            hue, stretch, scale, amount = figure
            wave = g.noise(at, scale, 5, 0.6, stretch=stretch)
            pores = g.noise(at, scale * 9, 2, 0.5, stretch=stretch)
            col = g.mix(g.mul(g.ramp(wave, 0.36, 0.66), amount), col, fl.hex_rgb(hue))
            col = g.mix(g.mul(g.ramp(pores, 0.60, 0.70), amount * 0.7), col, tuple(c * 0.35 for c in base))
        if weave:
            tone = self._cloth(g, at, nrm, weave["tone"], weave["size"])
            k = g.node("ShaderNodeVectorMath", operation="SCALE")
            g.link(col, k.inputs[0])
            g.put(k.inputs["Scale"], g.lerp(tone, 1 - weave.get("much", 0.5), 1 + weave.get("much", 0.5)))
            col = k.outputs[0]
        rgh, met = g.lerp(n1, rough - 0.07, rough + 0.09), metal
        cuts = []
        for mk in marks:
            whole, art = self._mark(g, at, mk)
            if mk.get("engrave"):
                cuts.append((whole, mk["engrave"]))
            k = g.mul(whole, g.ramp(g.lerp(n1, 0.35, 1.0), 0.42, 0.55) if not art else 1.0, mk.get("strength", 1.0))
            col = g.mix(k, col, art or fl.hex_rgb(mk["colour"]))
            rgh = g.lerp(k, rgh, mk["rough"]) if "rough" in mk else g.math("MULTIPLY_ADD", k, 0.08, rgh)
            if art:
                met = g.lerp(k, met, mk.get("metal", 0.0))
        under = fl.hex_rgb(bare) if bare else tuple(min(1, c * 1.9 + 0.012) for c in base)
        worn = g.math("MAXIMUM", gone, scr)
        col = g.mix(worn, col, under)
        if bare:
            rgh = g.lerp(worn, rgh, bare_rough)
            met = g.lerp(worn, met, 1.0)
        col = g.mix(grime, col, DIRT)
        col = g.mix(lay, col, DUST)
        soil = g.math("ADD", grime, lay, clamp=True)
        rgh = g.lerp(soil, rgh, 0.85)
        met = g.mul(met, g.math("SUBTRACT", 1.0, soil))

        ea = g.node("ShaderNodeEmission")
        g.link(col, ea.inputs["Color"])
        orm = g.node("ShaderNodeCombineColor")
        g.put(orm.inputs[0], g.lerp(open_, 0.35, 1.0))
        g.put(orm.inputs[1], rgh)
        g.put(orm.inputs[2], met)
        eo = g.node("ShaderNodeEmission")
        g.link(orm.outputs[0], eo.inputs["Color"])
        bs = g.node("ShaderNodeBsdfDiffuse")
        bp = g.node("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump
        bp.inputs["Distance"].default_value = 0.0004
        g.put(bp.inputs["Height"], g.math("SUBTRACT", g.add(n2, g.mul(n1, 0.6)), g.mul(worn, 0.8)))
        last = bev.outputs[0]
        if weave:
            b2 = g.node("ShaderNodeBump")
            b2.inputs["Strength"].default_value, b2.inputs["Distance"].default_value = 1.0, weave.get("deep", 0.0003)
            g.link(self._cloth(g, at, nrm, weave["height"], weave["size"]), b2.inputs["Height"])
            g.link(last, b2.inputs["Normal"])
            last = b2.outputs[0]
        for k, deep in cuts:
            b2 = g.node("ShaderNodeBump", invert=True)
            b2.inputs["Strength"].default_value, b2.inputs["Distance"].default_value = 1.0, deep
            g.link(k, b2.inputs["Height"])
            g.link(last, b2.inputs["Normal"])
            last = b2.outputs[0]
        if stipple:
            how = stipple[2] if len(stipple) > 2 else {}
            sp = g.node("ShaderNodeSeparateXYZ")
            g.link(at, sp.inputs[0])
            if how.get("check"):
                # two sets of grooves that cross on the sides
                k = 2 * math.pi * stipple[0]
                waves = [g.math("ABSOLUTE", g.math("SINE", g.mul(g.math("MULTIPLY_ADD", sp.outputs[1], 0.5, g.mul(sp.outputs[2], s * 0.9)), k))) for s in (1, -1)]
                height = g.math("SUBTRACT", 1.0, g.math("MINIMUM", g.ramp(waves[0], 0.0, 0.55), g.ramp(waves[1], 0.0, 0.55)))
            else:
                v = g.node("ShaderNodeTexVoronoi", feature="F1")
                g.link(at, v.inputs["Vector"])
                v.inputs["Scale"].default_value = stipple[0]
                height = g.ramp(v.outputs["Distance"], 0.15, 0.75)
            for axis, (lo, hi) in enumerate(zip(*how["box"])) if "box" in how else ():
                height = g.mul(height, g.ramp(sp.outputs[axis], lo, lo + 0.0008), g.math("SUBTRACT", 1.0, g.ramp(sp.outputs[axis], hi - 0.0008, hi)))
            b2 = g.node("ShaderNodeBump", invert=True)
            b2.inputs["Strength"].default_value, b2.inputs["Distance"].default_value = 1.0, stipple[1]
            g.link(height, b2.inputs["Height"])
            g.link(last, b2.inputs["Normal"])
            last = b2.outputs[0]
        g.link(last, bp.inputs["Normal"])
        g.link(bp.outputs[0], bs.inputs["Normal"])
        img = g.node("ShaderNodeTexImage")
        g.n.active = img
        self.fins[m.name] = dict(g=g, albedo=ea.outputs[0], orm=eo.outputs[0], normal=bs.outputs[0], img=img)
        return m

    def picture(self, key, colour, orm, normal, uv="src", ao=0.03, dirt=0.4):
        """
        The pictures a model came with, as a finish: so somebody else's model goes onto the same sheet as our own. `uv` is the name of the
        layer they were painted for; it has to be there still when it is baked. orm: green rough, blue metal.
        """
        m = bpy.data.materials.new(f"fin_{key}")
        m.use_nodes = True
        g = Graph(m)
        at = g.node("ShaderNodeUVMap", uv_map=uv).outputs[0]

        def look(path, space):
            x = g.node("ShaderNodeTexImage")
            x.image = bpy.data.images.load(path, check_existing=True)
            x.image.colorspace_settings.name = space
            g.link(at, x.inputs["Vector"])
            return x.outputs[0]
        occ = g.node("ShaderNodeAmbientOcclusion", samples=16, only_local=False)
        occ.inputs["Distance"].default_value = ao
        open_ = occ.outputs["AO"]
        ea, eo = g.node("ShaderNodeEmission"), g.node("ShaderNodeEmission")
        g.link(g.mix(g.mul(g.math("SUBTRACT", 1.0, g.ramp(open_, 0.35, 0.95)), dirt), look(colour, "sRGB"), DIRT), ea.inputs["Color"])
        sep, orm_ = g.node("ShaderNodeSeparateColor"), g.node("ShaderNodeCombineColor")
        g.link(look(orm, "Non-Color"), sep.inputs[0])
        g.put(orm_.inputs[0], g.lerp(open_, 0.35, 1.0))
        g.link(sep.outputs[1], orm_.inputs[1])
        g.link(sep.outputs[2], orm_.inputs[2])
        g.link(orm_.outputs[0], eo.inputs["Color"])
        nm, bs = g.node("ShaderNodeNormalMap", uv_map=uv), g.node("ShaderNodeBsdfDiffuse")
        g.link(look(normal, "Non-Color"), nm.inputs["Color"])
        g.link(nm.outputs[0], bs.inputs["Normal"])
        img = g.node("ShaderNodeTexImage")
        g.n.active = img
        self.fins[m.name] = dict(g=g, albedo=ea.outputs[0], orm=eo.outputs[0], normal=bs.outputs[0], img=img)
        return m

    @staticmethod
    def _cloth(g, at, nrm, path, size):
        x = g.node("ShaderNodeTexImage", projection="BOX", projection_blend=0.15)
        x.image = bpy.data.images.load(path, check_existing=True)
        x.image.colorspace_settings.name = "Non-Color"
        mp = g.node("ShaderNodeMapping")
        g.link(at, mp.inputs["Vector"])
        mp.inputs["Scale"].default_value = (1 / size,) * 3
        g.link(mp.outputs[0], x.inputs["Vector"])
        return x.outputs[0]

    @staticmethod
    def _mark(g, at, mk):
        """
        A stencil on a tube around the y axis (round = its radius) or on a flat side (side = '+x' / '-x' / '+z').
        `image`: grey picture, white = paint; `at`: centre (y, angle in degrees from +z towards +x, or z); `size`: (length, height) in metres.
        `origin`: where the model stands while it is baked with others (the marking stays within 25 cm of it).
        Read from outside, y runs to the right on the +x side: flip = 1 there, -1 on the other.
        `face`: for things made upright in the game's own coordinates (x right, y up, z away from whoever holds them): 'near', 'far' and 'top' are flat
        sides, their centre `at` = (x, y), for the top (x, z); 'round' goes about the upright axis, `at` = (degrees from the near side to the right, y).
        `art`: a picture in its own colours, its alpha says where it covers.
        Returns where it is (0..1) and, for art, its colours.
        """
        near = 1.0
        if "origin" in mk:
            sub = g.node("ShaderNodeVectorMath", operation="SUBTRACT")
            g.link(at, sub.inputs[0])
            sub.inputs[1].default_value = mk["origin"]
            at = sub.outputs[0]
        sep = g.node("ShaderNodeSeparateXYZ")
        g.link(at, sep.inputs[0])
        x, y, z = sep.outputs
        if "origin" in mk:
            near = g.math("LESS_THAN", g.math("ABSOLUTE", x), 0.25)
        w, h = mk["size"]
        cy, ca = mk["at"]
        flip = mk.get("flip", 1)
        face = mk.get("face")
        if face:
            # Blender's x is the game's left, its y points at whoever looks
            gx, away, up = g.math("MULTIPLY", x, -1.0), g.math("MULTIPLY", y, -1.0), z
            ok = 1.0
            if face == "round":
                a = g.math("SUBTRACT", g.math("ARCTAN2", gx, y), math.radians(cy))
                u, v = g.math("ADD", g.mul(g.math("WRAP", a, math.pi, -math.pi), mk["round"] / w), 0.5), g.math("ADD", g.mul(g.math("SUBTRACT", up, ca), 1 / h), 0.5)
            else:
                v = g.math("ADD", g.mul(g.math("SUBTRACT", away if face == "top" else up, ca), 1 / h), 0.5)
                u = g.math("ADD", g.mul(g.math("SUBTRACT", gx, cy), (-1 if face == "far" else 1) / w), 0.5)
                ok = g.math("GREATER_THAN", {"near": y, "far": away, "top": up}[face], mk.get("beyond", 0.0))
        else:
            u = g.math("ADD", g.mul(g.math("SUBTRACT", y, cy), flip / w), 0.5)
        if face:
            pass
        elif "round" in mk:
            ox, oz = mk.get("axis", (0, 0))
            a = g.math("ARCTAN2", g.math("SUBTRACT", x, ox), g.math("SUBTRACT", z, oz))
            v = g.math("ADD", g.mul(g.math("SUBTRACT", a, math.radians(ca)), -flip * mk["round"] / h), 0.5)
            ok = 1.0
        else:
            v = g.math("ADD", g.mul(g.math("SUBTRACT", z, ca), 1 / h), 0.5)
            ok = g.math("GREATER_THAN" if mk["side"] == "+x" else "LESS_THAN", x, mk.get("beyond", 0.0))
        cb = g.node("ShaderNodeCombineXYZ")
        g.link(u, cb.inputs[0])
        g.link(v, cb.inputs[1])
        im = g.node("ShaderNodeTexImage", extension="CLIP", interpolation="Linear")
        im.image = bpy.data.images.load(mk["image"], check_existing=True)
        im.image.colorspace_settings.name = "sRGB" if mk.get("art") else "Non-Color"
        g.link(cb.outputs[0], im.inputs["Vector"])
        inside = g.mul(g.math("GREATER_THAN", u, 0.0), g.math("LESS_THAN", u, 1.0), g.math("GREATER_THAN", v, 0.0), g.math("LESS_THAN", v, 1.0))
        return g.mul(im.outputs[1 if mk.get("art") else 0], inside, ok, near), im.outputs[0] if mk.get("art") else None

    # ------------------------------------------------------------------ bake
    @staticmethod
    def scale_islands(o, worth):
        """Makes each piece of the unwrapped surface as much larger or smaller as its faces are worth on average."""
        import bmesh
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        bm = bmesh.new()
        bm.from_mesh(o.data)
        uv = bm.loops.layers.uv.active
        a, b = [], []
        for e in bm.edges:
            if len(e.link_loops) != 2:
                continue
            p, q = e.link_loops
            r = q if q.vert == p.vert else q.link_loop_next
            s = q.link_loop_next if q.vert == p.vert else q
            if (p[uv].uv - r[uv].uv).length < 1e-6 and (p.link_loop_next[uv].uv - s[uv].uv).length < 1e-6:
                a.append(p.face.index)
                b.append(q.face.index)
        n = len(bm.faces)
        size = np.array([f.calc_area() for f in bm.faces])
        bm.free()
        _, part = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(n, n)), directed=False)
        w = np.bincount(part, np.asarray(worth) * size) / np.maximum(np.bincount(part, size), 1e-12)
        me = o.data
        face = np.repeat(np.arange(n), [p.loop_total for p in me.polygons])
        t = np.empty(len(face) * 2, np.float32)
        me.uv_layers.active.data.foreach_get("uv", t)
        me.uv_layers.active.data.foreach_set("uv", (t.reshape(-1, 2) * w[part[face]][:, None]).ravel().astype(np.float32))

    def unwrap(self, objs, margin=0.0035, weights=None, faces=None):
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.average_islands_scale()
        if weights or faces:
            # more of the picture for what stands right in front of the eye
            bpy.ops.object.mode_set(mode="OBJECT")
            for o in objs:
                if faces:
                    self.scale_islands(o, faces[o.name])
                    continue
                k = weights.get(o.name, 1.0)
                uv = o.data.uv_layers.active.data
                a = np.empty(len(uv) * 2, np.float32)
                uv.foreach_get("uv", a)
                uv.foreach_set("uv", a * k)
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=margin, shape_method="CONCAVE")
        bpy.ops.object.mode_set(mode="OBJECT")

    @staticmethod
    def spread(im):
        """
        Every pixel no part uses takes the colour of the nearest one in use. Blender's own margin is drawn per
        object and runs over the neighbours: brass bled into the grips. Returns the share in use.
        """
        w, h = im.size
        a = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(a)
        a = a.reshape(h, w, 4)
        free = (np.abs(a[:, :, :3] - np.float32(EMPTY[:3])) < 0.02).all(2)
        near = distance_transform_edt(free, return_distances=False, return_indices=True)
        a = a[near[0], near[1]]
        a[:, :, 3] = 1
        im.pixels.foreach_set(a.ravel())
        im.update()
        return 1 - free.mean()

    @staticmethod
    def soften(o):
        """
        Normals that follow the large faces: what is flat stays flat, rounded edges look rounded. Hard stays an edge without a
        rounding: a steep one, or one between two faces of about the same size.
        """
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(o.data)
        for f in bm.faces:
            f.smooth = True
        for e in bm.edges:
            if len(e.link_faces) != 2:
                e.smooth = len(e.link_faces) != 1
                continue
            a, b = sorted(f.calc_area() for f in e.link_faces)
            turn = e.calc_face_angle(0.0)
            e.smooth = not (turn > math.radians(52) or (turn > math.radians(25) and a > 1.2e-5 and a > 0.3 * b))
        bm.to_mesh(o.data)
        bm.free()
        md = o.modifiers.new("wn", "WEIGHTED_NORMAL")
        md.mode, md.weight, md.keep_sharp = "FACE_AREA", 50, True
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=md.name)

    @staticmethod
    def triangles(o):
        """
        Cuts all faces into triangles, once and for all: a face with many corners that is not quite flat was cut in one way for
        the bake and in another for the file, and lettering across such a cut fell apart. Returns the old face of each new one.
        """
        me = o.data
        me.attributes.new("was", "INT", "FACE").data.foreach_set("value", list(range(len(me.polygons))))
        md = o.modifiers.new("cut", "TRIANGULATE")
        md.quad_method, md.ngon_method, md.keep_custom_normals = "BEAUTY", "BEAUTY", True
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=md.name)
        was = [d.value for d in o.data.attributes["was"].data]
        o.data.attributes.remove(o.data.attributes["was"])
        return was

    def bake(self, objs, samples=24, weights=None, margin=0.0035, names=None, soft=False, faces=None, apart=None):
        """
        Bakes the finishes of `objs` into one texture set and gives all of them its material. weights: share of the picture by
        object name, or `faces`: for each face of each object; names: which material a finish becomes, when they shall not all be
        the same one; soft: see soften(); apart: lists of objects that stand together, none of which darkens those of another list.
        """
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        sc.cycles.samples = samples
        sc.cycles.use_denoising = False
        sc.render.bake.margin = 0
        sc.render.bake.use_clear = False
        for o in objs:
            # (what a picture of its own is read by stays until it is baked)
            for name in [l.name for l in o.data.uv_layers if l.name != "src"]:
                o.data.uv_layers.remove(o.data.uv_layers[name])
            l = o.data.uv_layers.new(name="UVMap")
            o.data.uv_layers.active, l.active_render = l, True
            if soft:
                self.soften(o)
                was = self.triangles(o)
                if faces:
                    faces[o.name] = [faces[o.name][i] for i in was]
        self.unwrap(objs, margin, weights, faces)
        out = {}
        tmp = tempfile.mkdtemp(prefix="smart_")
        for kind in ("albedo", "orm", "normal"):
            im = bpy.data.images.new(f"{self.name}_{kind}", self.size, self.size, alpha=False, float_buffer=False)
            im.colorspace_settings.name = "sRGB" if kind == "albedo" else "Non-Color"
            im.generated_color = EMPTY
            for f in self.fins.values():
                f["img"].image = im
                f["g"].link(f[kind], f["g"].out.inputs["Surface"])
            for some in apart or [objs]:
                bpy.ops.object.select_all(action="DESELECT")
                for o in objs:
                    o.hide_render = o not in some
                    o.select_set(o in some)
                bpy.context.view_layer.objects.active = some[0]
                bpy.ops.object.bake(type="NORMAL" if kind == "normal" else "EMIT", margin=0, use_clear=False)
            for o in objs:
                o.hide_render = False
            used = self.spread(im)
            im.filepath_raw = os.path.join(tmp, f"{kind}.png")
            im.file_format = "PNG"
            im.save()
            out[kind] = im
        for o in objs:
            if "src" in o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers["src"])
        made = {}

        def final(name):
            if name in made:
                return made[name]
            m = made[name] = bpy.data.materials.new(f"mat_{name}")
            m.use_nodes = True
            nt = m.node_tree
            b = nt.nodes["Principled BSDF"]

            def tex(kind):
                x = nt.nodes.new("ShaderNodeTexImage")
                x.image = out[kind]
                return x

            nt.links.new(tex("albedo").outputs[0], b.inputs["Base Color"])
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(tex("orm").outputs[0], sep.inputs[0])
            nt.links.new(sep.outputs[1], b.inputs["Roughness"])
            nt.links.new(sep.outputs[2], b.inputs["Metallic"])
            nm = nt.nodes.new("ShaderNodeNormalMap")
            nt.links.new(tex("normal").outputs[0], nm.inputs["Color"])
            nt.links.new(nm.outputs[0], b.inputs["Normal"])
            return m

        for o in objs:
            becomes = [final((names or {}).get(x.name, self.name)) for x in o.data.materials]
            slots = list(dict.fromkeys(becomes))
            index = np.empty(len(o.data.polygons), np.int32)
            o.data.polygons.foreach_get("material_index", index)
            index = np.array([slots.index(x) for x in becomes], np.int32)[index]
            o.data.materials.clear()
            for x in slots:
                o.data.materials.append(x)
            o.data.polygons.foreach_set("material_index", index)
        print(f"  {self.name}: {self.size} px, {used * 100:.0f} % of the picture used, {tmp}")
        return next(iter(made.values()))


def threads(colour, normal, out, crop=None):
    """
    Two grey pictures of a photographed cloth for `weave`: how light each thread is, and how high it lies, reckoned from its normal picture.
    crop: (x0, y0, x1, y1) in shares of the picture. Returns their paths.
    """
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    a = np.asarray(Image.open(colour).convert("L"), np.float32) / 255
    a = a - gaussian_filter(a, 40, mode="wrap")
    n = np.asarray(Image.open(normal).convert("RGB"), np.float32) / 127.5 - 1
    # a slope to the right and down gives a height, by way of its waves
    p, q = -n[..., 0] / np.maximum(n[..., 2], 0.2), n[..., 1] / np.maximum(n[..., 2], 0.2)
    fy, fx = np.meshgrid(np.fft.fftfreq(p.shape[0]) * 2 * np.pi, np.fft.fftfreq(p.shape[1]) * 2 * np.pi, indexing="ij")
    f2 = fx**2 + fy**2
    f2[0, 0] = 1
    h = np.real(np.fft.ifft2((-1j * fx * np.fft.fft2(p) - 1j * fy * np.fft.fft2(q)) / f2)).astype(np.float32)
    h -= gaussian_filter(h, 12, mode="wrap")
    done = []
    for name, v in (("tone", a), ("height", h)):
        lo, hi = np.percentile(v, (1, 99))
        im = Image.fromarray((np.clip((v - lo) / (hi - lo), 0, 1) * 255).astype(np.uint8))
        done.append(os.path.join(out, f"{name}.png"))
        im.save(done[-1])
    return done


# ---------------------------------------------------------------------- shapes
def rev(name, prof, loc=(0, 0, 0), material=None, seg=32, parent=None, axis="Y", caps=(True, True), shape=None, smooth=38):
    """Turned part: profile [(along, radius), ...] around an axis. shape(angle) scales the radius (flutes)."""
    import bmesh
    bm = bmesh.new()
    loops = []
    for t, r in prof:
        lp = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            k = shape(a) if shape else 1.0
            c, s = math.cos(a) * r * k, math.sin(a) * r * k
            lp.append(bm.verts.new((c, t, s) if axis == "Y" else (c, s, t) if axis == "Z" else (t, c, s)))
        loops.append(lp)
    for a, b in zip(loops, loops[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps[0]:
        bm.faces.new(loops[0])
    if caps[1]:
        bm.faces.new(list(reversed(loops[-1])))
    if caps[0] and caps[1]:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    else:
        # an open tube: normals away from the middle of the profile's own ring
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    if material is not None:
        me.materials.append(material)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    fl._auto_smooth(o, smooth)
    return o


def pipe(name, pts, r, material=None, seg=10, parent=None):
    """A bent bar or cable along points."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = max(1, seg // 4 - 1)
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts):
        p.co = (*q, 1)
    tmp = bpy.data.objects.new(name + "_c", cu)
    bpy.context.scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True)
    me.name = name
    me.materials.clear()
    if material is not None:
        me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    return o


def plate(name, outline, depth, loc=(0, 0, 0), material=None, parent=None, bevel=0.0012, plane="YZ"):
    """A flat part cut from sheet: outline in the given plane, `depth` thick across it."""
    import bmesh
    bm = bmesh.new()
    vs = []
    for s in (-0.5, 0.5):
        vs.append([bm.verts.new((s * depth, a, b) if plane == "YZ" else (a, s * depth, b) if plane == "XZ" else (a, b, s * depth)) for a, b in outline])
    n = len(outline)
    bm.faces.new(vs[0])
    bm.faces.new(list(reversed(vs[1])))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((vs[0][i], vs[1][i], vs[1][j], vs[0][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        ed = [e for e in bm.edges if e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(bm, geom=ed, offset=bevel, segments=1, affect="EDGES", profile=0.5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    if material is not None:
        me.materials.append(material)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    return o


def cut(o, tools):
    """Boolean difference; the tools are removed."""
    for t in tools:
        md = o.modifiers.new("cut", "BOOLEAN")
        md.operation = "DIFFERENCE"
        md.solver = "EXACT"
        md.object = t
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=md.name)
        bpy.data.objects.remove(t, do_unlink=True)
    fl._auto_smooth(o, 38)
    return o


def stencil(path, text, size=(512, 128), bold=True, pad=0.12, bars=0, box=False):
    """A marking as a picture: capitals with stencil bridges."""
    from PIL import Image, ImageDraw, ImageFont
    w, h = size
    im = Image.new("L", size, 0)
    d = ImageDraw.Draw(im)
    lines = text.split("\n")
    names = ["DejaVuSans-Bold.ttf", "DejaVuSansCondensed-Bold.ttf", "LiberationSans-Bold.ttf"]
    fh = int(h * (1 - 2 * pad) / len(lines))
    font = None
    for nm in names:
        for root in ("", "/usr/share/fonts/truetype/dejavu/", "/usr/share/fonts/truetype/liberation/"):
            try:
                font = ImageFont.truetype(root + nm, fh)
                break
            except OSError:
                continue
        if font:
            break
    font = font or ImageFont.load_default(fh)
    while font and max(d.textlength(t, font=font) for t in lines) > w * (1 - 2 * pad * h / w) and fh > 8:
        fh -= 2
        font = font.font_variant(size=fh)
    for i, t in enumerate(lines):
        d.text((w / 2, h * pad + (i + 0.5) * h * (1 - 2 * pad) / len(lines)), t, fill=255, font=font, anchor="mm")
    if box:
        d.rectangle((3, 3, w - 4, h - 4), outline=255, width=max(3, h // 26))
    im.save(path)
    return path
