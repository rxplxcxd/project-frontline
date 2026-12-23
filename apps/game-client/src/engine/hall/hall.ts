import { Constants, CubeTexture, Mesh, MeshoptCompression, RawTexture3D, ShaderMaterial, SubMesh, Texture, Vector3, Vector4, type Scene } from '../babylon';
import { FileLost, getFile, getUnpacked } from '../../core/files';
import { breath } from '../../core/pace';
import { mapMesh } from '../mapMesh';
import { pictures } from '../pictures/pictures';
import type { QualityProfile } from '../quality';
import { geometryOn, Layout, send } from '../world/pages';
import type { ProbeGrid } from '../world/layout';
import { ProbeVolume } from '../world/worldLight';
import './shaders';

type V3 = [number, number, number];
export interface View {
  at: V3;
  yaw: number;
  pitch: number;
  /** Horizontal angle in degrees. */
  fov: number;
}
export type StationId = 'home' | 'play' | 'operators' | 'weapons' | 'shop' | 'profile' | 'settings';
type Block = [at: number, bytes: number];
/** A part of the building that shares one surface. */
interface Piece {
  name: string;
  n: number;
  stride: number;
  lo: V3;
  hi: V3;
  v: Block;
  i: [Block, corners: number];
}
/** One model, however often it stands in the hall. */
interface Form {
  name: string;
  /** Corners; the first ones are all its coarse triangles need. */
  n: [all: number, coarse: number];
  /** Corners are measured in a box from here, this large. */
  lo: V3;
  span: number;
  v: Block;
  /** Coarse triangles, then close ones unless it is never seen from close by. */
  i: [Block, corners: number][];
}
/** What blender/hall/pack.mjs wrote about the hall. */
export interface HallList {
  gain: number;
  range: number;
  air: ProbeGrid;
  spots: {
    signs: Record<string, [x0: number, y0: number, x1: number, y1: number, z: number]>;
    plan: number[];
    screens: Record<string, number[]>;
    weapon: V3;
    ready: V3;
    [k: string]: unknown;
  };
  prints: Record<string, number[]>;
  views: Record<StationId, View & { way: V3; bend?: Record<string, V3>; tall: View }>;
  structure: Piece[];
  forms: Form[];
  /** Form, zone, then where it stands: three rows of four numbers. */
  copies: number[][];
  zones: { name: string; lo: V3; hi: V3 }[];
  /** Light at the corners of all copies, one after the other. */
  light: [Block, corners: number];
}

const BUILT = new Layout(['position', 'f32', 3], ['normal', 'byte', 4], ['base', 'byte', 4], ['uv', 'f32', 2], ['uv2', 'ushort', 2], ['color', 'ubyte', 4]);
const THINGS = new Layout(['position', 'ushort', 4], ['normal', 'byte', 4], ['uv', 'ushort', 2], ['day', 'ubyte', 4], ['lit', 'ubyte', 4]);

const UNIFORMS = ['viewProjection', 'eye', 'range', 'look', 'air0', 'air1', 'air2', 'lamps', 'haze', 'envAt', 'envIs', 'boxLo', 'boxHi', 'lift', 'place', 'signs', 'hot0', 'hot1', 'time'];
/** Where the round picture was taken, and the box its light comes from. */
const ENV_AT: V3 = [0, 4.6, -5], BOX_LO = new Vector3(-15, 0, -30), BOX_HI = new Vector3(15, 11.2, 42);

/** How every kind of surface is drawn. `look`: strength of the relief, brightness of its colour. */
const KINDS: Record<string, { define: string[]; pics?: string; from?: 'hall' | 'textures'; look?: [number, number]; glow?: boolean }> = {
  floor: { define: ['COLOUR', 'RELIEF', 'NOISE', 'FLOOR'], pics: 'floor', look: [0.9, 1] },
  wall: { define: ['COLOUR', 'RELIEF', 'NOISE'], pics: 'wall', look: [1, 1] },
  wood: { define: ['COLOUR', 'RELIEF', 'TURNED'], pics: 'wood', look: [0.8, 1] },
  steel: { define: ['COLOUR', 'RELIEF', 'PAINT', 'NOISE', 'TURNED'], pics: 'paint_smooth', from: 'textures', look: [0.6, 1] },
  deck: { define: ['COLOUR', 'RELIEF', 'TURNED'], pics: 'hatch', from: 'textures', look: [1, 0.34] },
  asphalt: { define: ['COLOUR', 'RELIEF'], pics: 'asphalt', from: 'textures', look: [1, 0.7] },
  plain: { define: ['PLAIN', 'TURNED'] },
  mark: { define: ['MARK', 'NOISE'], pics: 'paint_smooth', from: 'textures' },
  print: { define: ['COLOUR', 'PRINT', 'SIGNS'], pics: 'prints', look: [0, 1] },
  plan: { define: ['COLOUR', 'PRINT'], look: [0, 0.55] },
  display: { define: ['COLOUR', 'SCREEN'], glow: true, look: [0.24, 1] },
  screen: { define: ['COLOUR', 'SCREEN'], pics: 'prints', glow: true, look: [0.5, 1] },
  glow: { define: ['LAMP'], glow: true, look: [3, 1] },
  sky: { define: ['COLOUR', 'SKY'], pics: 'plaster', from: 'textures', glow: true, look: [1, 1] },
  mist: { define: ['MIST'], glow: true, look: [1, 1] },
  glass: { define: ['PANE'], glow: true },
};

/**
 * The hall the main menu takes place in. It knows nothing of menus: it loads, it is drawn, its lamps can be
 * switched, its signs lifted. Moving the camera and putting people and weapons in is game/hall's business.
 */
export class Hall {
  readonly meshes: Mesh[] = [];
  readonly air: ProbeVolume;
  readonly airTexture: RawTexture3D;
  /** Reflections in the hall as a whole, and close to the bench and the platform for what stands there. */
  env!: CubeTexture;
  readonly state = {
    /** The lamps are on from the gate to here (z), how strong, and how much the newest ones flicker. */
    front: -60,
    lamps: 1,
    hum: 0,
    day: 1,
    /** How far the signs are lifted, in metres. */
    lift: 0,
    /** Lamps over each sign turned up, 0 to 1. */
    hot: [0, 0, 0, 0, 0, 0],
    haze: 0.0022,
  };
  private readonly mats: ShaderMaterial[] = [];
  private readonly things: { mesh: Mesh; near: [number, number]; far: [number, number]; lo: Vector3; hi: Vector3; close: boolean }[] = [];
  private readonly own: { dispose(): void }[] = [];
  private time = 0;
  /** Which part of the picture is shown by itself (hall-lab.html). */
  part = 0;

  private constructor(private readonly scene: Scene, readonly list: HallList, air: Uint8ClampedArray, width: number) {
    this.air = new ProbeVolume(list.air, air, 4, width, list.range);
    this.airTexture = this.air.texture(scene);
    this.own.push(this.airTexture);
  }

  /** `done` hears how much of it has arrived. */
  static async load(scene: Scene, base: string, q: QualityProfile, done: (n: number, of: number) => void = () => {}): Promise<Hall> {
    const dir = `${base}assets/hall/`, less = q.family === 'mobile', pics = less ? `${dir}half/` : dir;
    let n = 0, of = 3;
    const step = <T>(p: Promise<T>): Promise<T> => p.then((x) => (done(++n, of), x));
    MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } };
    const file = step(getUnpacked(`${pics}hall.bin`)), air = step(pixels(`${dir}air.webp`)), decoder = MeshoptCompression.Default;
    const bytes = await file, head = new DataView(bytes.buffer);
    if (head.getUint32(0, true) !== 0x32484c46) throw new Error('hall.bin: not a hall');
    const size = head.getUint32(4, true), list = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + size))) as HallList, data = 8 + size;
    const unpack = async ([at, len]: [number, number], count: number, stride: number, mode: 'ATTRIBUTES' | 'TRIANGLES'): Promise<Uint8Array> => new Uint8Array(await decoder.decodeGltfBufferAsync(bytes.slice(data + at, data + at + len), count, stride, mode));
    const a = await air, hall = new Hall(scene, list, a.data, a.width);
    try {
      // ---- pictures
      const loads: Promise<unknown>[] = [], cache = new Map<string, Texture>();
      const picture = (url: string, kind: 'colour' | 'normal' | null, wrap = true): Texture => {
        let t = cache.get(url);
        if (!t) {
          const { texture, ready } = pictures.load(scene, url, kind, { exact: !kind, flip: !url.includes('things_') });
          texture.gammaSpace = false;
          texture.wrapU = texture.wrapV = wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
          texture.anisotropicFilteringLevel = kind ? q.aniso : 1;
          cache.set(url, (t = texture));
          hall.own.push(texture);
          of++;
          loads.push(step(ready));
        }
        return t;
      };
      const surface = (name: string, part: 'col' | 'nor' | 'orm', from: 'hall' | 'textures' = 'hall') =>
        from === 'hall'
          ? picture(`${pics}${name}_${part}.webp`, part === 'nor' ? 'normal' : 'colour')
          : picture(`${base}assets/textures/${name}/${less || q.texSize < 1024 ? '512/' : ''}${{ col: 'albedo.webp', nor: 'normal.jpg', orm: 'orm.jpg' }[part]}`, part === 'nor' ? 'normal' : 'colour');
      const day = picture(`${dir}light0.webp`, null, false), lit = picture(`${dir}light1.webp`, null, false), noise = picture(`${base}assets/textures/surface_noise.webp`, 'colour');
      of++;
      const env = (hall.env = await step(round(scene, `${dir}hall.env`)));
      hall.own.push(env);
      const mist = hall.mistOf();
      hall.own.push(mist);

      // ---- how things are drawn
      const g = list.air, air0 = new Vector4(g.x - g.cell / 2, g.y - g.cellY / 2, g.z - g.cell / 2, list.range), air1 = new Vector4(1 / g.cell, 1 / g.cellY, g.nz, 0), air2 = new Vector4(1 / g.nx, 1 / g.ny, 1 / (g.nz * 6), 0);
      const signs = Object.values(list.spots.signs), x0 = signs[0]![0], step1 = signs[1]![0] - x0, w = signs[0]![2] - x0;
      const material = (name: string, define: string[], glow = false, blend = false): ShaderMaterial => {
        const defines = [...define.map((d) => `#define ${d}`), ...(less ? [] : [`#define STEPS ${q.texSize >= 1024 ? 6 : 4}`])];
        if (import.meta.env.DEV) defines.push('#define LAB');
        if (less) defines.splice(0, defines.length, ...defines.filter((d) => !d.endsWith('TURNED')));
        const samplers = ['air', 'mist', 'env', ...(define.includes('MODEL') || glow ? [] : ['light0', 'light1']), ...(define.includes('COLOUR') ? ['col'] : []), ...(define.includes('RELIEF') ? ['nor', 'orm'] : define.includes('MARK') ? ['orm'] : []), ...(define.includes('NOISE') ? ['noise'] : [])];
        const m = new ShaderMaterial(`hall.${name}`, scene, { vertex: glow ? 'hallglow' : 'hall', fragment: glow ? 'hallglow' : 'hall' }, {
          attributes: define.includes('MODEL') ? ['position', 'normal', 'uv', 'day', 'lit'] : ['position', 'normal', 'base', 'uv', 'uv2', 'color'],
          uniforms: UNIFORMS, samplers, defines, needAlphaBlending: blend,
        });
        m.setTexture('air', hall.airTexture).setTexture('mist', mist).setTexture('env', env);
        m.setVector4('air0', air0).setVector4('air1', air1).setVector4('air2', air2).setFloat('range', list.range);
        m.setVector4('envAt', new Vector4(...ENV_AT, 0)).setVector3('boxLo', BOX_LO).setVector3('boxHi', BOX_HI);
        m.setVector4('signs', new Vector4(x0 - (step1 - w) / 2, step1, signs[0]![1] - 0.02, signs[0]![3] + 0.02));
        if (samplers.includes('light0')) m.setTexture('light0', day).setTexture('light1', lit);
        if (samplers.includes('noise')) m.setTexture('noise', noise);
        hall.mats.push(m);
        hall.own.push(m);
        return m;
      };

      // ---- the building
      for (const p of list.structure) {
        const k = KINDS[p.name];
        if (!k) throw new Error(`hall: no way to draw ${p.name}`);
        const [v, i] = await Promise.all([unpack(p.v, p.n, p.stride, 'ATTRIBUTES'), unpack(p.i[0], p.i[1], 4, 'TRIANGLES')]);
        // places and picture coordinates travel as whole numbers and become real ones where they lie
        const whole = new Int32Array(v.buffer), real = new Float32Array(v.buffer), step2 = p.stride / 4;
        for (let c = 0, o = 0; c < p.n; c++, o += step2) {
          for (let j = 0; j < 3; j++) real[o + j] = whole[o + j]! / 4096;
          for (let j = 5; j < 7; j++) real[o + j] = whole[o + j]! / 16384;
        }
        const m = material(p.name, k.define, k.glow, p.name === 'glass');
        if (k.pics) {
          if (k.define.includes('COLOUR')) m.setTexture('col', k.pics === 'prints' ? picture(`${pics}prints.webp`, 'colour') : surface(k.pics, 'col', k.from));
          if (k.define.includes('RELIEF')) m.setTexture('nor', surface(k.pics, 'nor', k.from)).setTexture('orm', surface(k.pics, 'orm', k.from));
          else if (k.define.includes('MARK')) m.setTexture('orm', surface(k.pics, 'orm', k.from));
        } else if (k.define.includes('COLOUR')) m.setTexture('col', noise);
        const mesh = hall.mesh(p.name, BUILT, v, new Uint32Array(i.buffer), p.n, [p.i[1]], new Vector3(...p.lo), new Vector3(...p.hi));
        mesh.material = m;
        m.metadata = { look: k.look ?? [1, 1] };
        // paint on the floor lies on it, not in it
        if (p.name === 'mark' || p.name === 'print' || p.name === 'plan') m.zOffset = -1;
      }

      // ---- what stands in it: copies of a zone become one mesh
      const lit6 = await unpack(list.light[0], list.light[1], 8, 'ATTRIBUTES');
      const forms = await Promise.all(list.forms.map(async (f) => ({ ...f, v: await unpack(f.v, f.n[0], 16, 'ATTRIBUTES'), i: await Promise.all(f.i.map(async ([b, n]) => new Uint32Array((await unpack(b, n, 4, 'TRIANGLES')).buffer))) })));
      const zones = list.zones.map((z) => ({ ...z, copies: [] as { form: (typeof forms)[number]; m: number[]; n: number; light: number }[] }));
      let light = 0;
      for (const [f, z, ...m] of list.copies) {
        const form = forms[f!]!, zone = zones[z!]!, n = form.n[zone.name === 'far' ? 1 : 0];
        zone.copies.push({ form, m, n, light });
        light += n;
      }
      for (const z of zones) {
        await breath();
        const lo = new Vector3(...z.lo), hi = new Vector3(...z.hi), span = Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z);
        const near = z.name === 'far' ? 0 : 1, n = z.copies.reduce((a, c) => a + c.n, 0), nClose = near ? z.copies.reduce((a, c) => a + c.form.i[1]!.length, 0) : 0, nFar = z.copies.reduce((a, c) => a + c.form.i[0]!.length, 0);
        const v = new Uint8Array(n * THINGS.stride), idx = new Uint32Array(nClose + nFar);
        for (let first = 0, a = 0, b = nClose, k = 0; k < z.copies.length; k++) {
          const c = z.copies[k]!;
          stand(v, first, c, z.lo, span, lit6);
          if (near) for (const i of c.form.i[1]!) idx[a++] = i + first;
          for (const i of c.form.i[0]!) idx[b++] = i + first;
          first += c.n;
        }
        const m = material(`things.${z.name}`, ['MODEL', 'COLOUR', 'RELIEF']);
        m.setTexture('col', surface('things', 'col')).setTexture('nor', surface('things', 'nor')).setTexture('orm', surface('things', 'orm'));
        m.setVector4('place', new Vector4(...z.lo, span));
        m.metadata = { look: [0.9, 1] };
        const mesh = hall.mesh(`things.${z.name}`, THINGS, v, idx, n, near ? [nClose, nFar] : [nFar], lo, hi);
        mesh.material = m;
        if (near) hall.things.push({ mesh, near: [0, nClose], far: [nClose, nFar], lo, hi, close: true });
      }
      await Promise.all(loads);
      const s = env.getSize().width;
      for (const m of hall.mats) m.setVector4('envIs', new Vector4(s, env.lodGenerationScale, Math.log2(s), 1));
      hall.update(0, new Vector3(0, 7.9, -26));
      return hall;
    } catch (e) {
      hall.dispose();
      throw e;
    }
  }

  private mesh(name: string, layout: Layout, v: Uint8Array, idx: Uint32Array, n: number, lists: number[], lo: Vector3, hi: Vector3): Mesh {
    const e = this.scene.getEngine(), m = mapMesh(`hall.${name}`, this.scene), b = send(e, v), g = geometryOn(this.scene, b, layout, n, lo, hi, true);
    // half the memory where the numbers are small enough
    const wide = n > 65535;
    g.setIndexBuffer(e.createIndexBuffer(wide ? idx : new Uint16Array(idx)), n, idx.length, wide);
    g.applyToMesh(m);
    m.subMeshes = [];
    new SubMesh(0, 0, n, 0, lists[0]!, m, undefined, false);
    m.metadata = { hall: true };
    m.isPickable = false;
    m.freezeWorldMatrix();
    this.meshes.push(m);
    return m;
  }

  /** Mean light at every probe: what dust in the air shows. */
  private mistOf(): RawTexture3D {
    const { nx, ny, nz } = this.list.air, n = nx * ny * nz, src = this.air.data, out = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let k = 0; k < 6; k++) s += Math.pow(src[(k * n + i) * 4 + c]! / 255, 3);
        out[i * 4 + c] = Math.round(Math.cbrt(s / 6) * 255);
      }
    const t = new RawTexture3D(out, nx, ny, nz, Constants.TEXTUREFORMAT_RGBA, this.scene, false, false, Texture.BILINEAR_SAMPLINGMODE);
    t.wrapU = t.wrapV = t.wrapR = Texture.CLAMP_ADDRESSMODE;
    return t;
  }

  /** The picture of the chosen map on the planning table and the big screen. */
  showPlan(t: Texture): void {
    for (const m of this.mats) if (m.name === 'hall.plan' || m.name === 'hall.display') m.setTexture('col', t);
  }

  update(dt: number, eye: Vector3): void {
    this.time += dt;
    const s = this.state, lamps = new Vector4(s.front, s.lamps, s.hum * (0.5 + 0.5 * Math.sin(this.time * 90)) * -1, 0), haze = new Vector4(s.haze, 0.9, 0, s.front > -55 || s.lamps < 1 ? 1 : 0);
    const h0 = new Vector4(...(s.hot.slice(0, 4) as [number, number, number, number])), h1 = new Vector4(s.hot[4], s.hot[5], 0, 0);
    for (const m of this.mats) {
      const [relief, tone] = (m.metadata as { look: [number, number] } | null)?.look ?? [1, 1];
      m.setVector3('eye', eye).setVector4('lamps', lamps).setVector4('haze', haze).setVector4('look', new Vector4(relief * (m.name === 'hall.glow' || m.name === 'hall.sky' || m.name === 'hall.mist' || m.name === 'hall.screen' || m.name === 'hall.display' ? this.list.gain : 1), tone, s.day, this.part));
      m.setFloat('lift', s.lift).setFloat('time', this.time).setVector4('hot0', h0).setVector4('hot1', h1);
    }
    // models further away make do with a third of their triangles
    for (const t of this.things) {
      const dx = Math.max(t.lo.x - eye.x, 0, eye.x - t.hi.x), dy = Math.max(t.lo.y - eye.y, 0, eye.y - t.hi.y), dz = Math.max(t.lo.z - eye.z, 0, eye.z - t.hi.z), close = Math.hypot(dx, dy, dz) < (t.close ? 7 : 6);
      if (close === t.close) continue;
      t.close = close;
      const sm = t.mesh.subMeshes[0]!, [at, n] = close ? t.near : t.far;
      sm.indexStart = at;
      sm.indexCount = n;
    }
  }

  setVisible(on: boolean): void {
    for (const m of this.meshes) m.setEnabled(on);
  }

  get ready(): boolean {
    return this.meshes.every((m) => m.isReady(true));
  }

  dispose(): void {
    for (const m of this.meshes) m.dispose(false, false);
    for (const x of this.own) x.dispose();
    this.meshes.length = this.mats.length = this.things.length = this.own.length = 0;
  }
}

/** Writes the corners of one copy, with its own light, where it stands. */
function stand(out: Uint8Array, first: number, c: { form: { v: Uint8Array; lo: V3; span: number }; m: number[]; n: number; light: number }, lo: V3, span: number, light: Uint8Array): void {
  const { v, lo: from, span: size } = c.form, m = c.m as [number, number, number, number, number, number, number, number, number, number, number, number], S = THINGS.stride;
  const src = new Uint16Array(v.buffer), nor = new Int8Array(v.buffer), P = new Uint16Array(out.buffer), N = new Int8Array(out.buffer);
  const k = size / 65535, scale = Math.hypot(m[0], m[4], m[8]), to = 65535 / span;
  const byte = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);
  for (let i = 0; i < c.n; i++) {
    const a = i * 8, o = (first + i) * S, x = src[a]! * k + from[0], y = src[a + 1]! * k + from[1], z = src[a + 2]! * k + from[2], q = o >> 1;
    P[q] = Math.max(0, (m[0] * x + m[1] * y + m[2] * z + m[3] - lo[0]) * to + 0.5);
    P[q + 1] = Math.max(0, (m[4] * x + m[5] * y + m[6] * z + m[7] - lo[1]) * to + 0.5);
    P[q + 2] = Math.max(0, (m[8] * x + m[9] * y + m[10] * z + m[11] - lo[2]) * to + 0.5);
    const b = i * 16 + 8, u = nor[b]! / scale, w = nor[b + 1]! / scale, t = nor[b + 2]! / scale;
    N[o + 8] = m[0] * u + m[1] * w + m[2] * t;
    N[o + 9] = m[4] * u + m[5] * w + m[6] * t;
    N[o + 10] = m[8] * u + m[9] * w + m[10] * t;
    N[o + 11] = nor[b + 3]!;
    P[q + 6] = src[a + 6]!;
    P[q + 7] = src[a + 7]!;
    // brightness and coarser tint back to colours (blender/hall/pack.mjs)
    for (let l = 0; l < 2; l++) {
      const e = (c.light + i) * 8, bright = light[e + l]!, co = (light[e + 2 + l * 2]! - 64) * 5, cg = (light[e + 3 + l * 2]! - 64) * 5, half = bright - cg / 2, g = bright + cg / 2, d = o + 16 + l * 4;
      out[d] = byte(half + co / 2);
      out[d + 1] = byte(g);
      out[d + 2] = byte(half - co / 2);
    }
  }
}

/** A round picture with its blurred sizes. */
export const round = (scene: Scene, url: string): Promise<CubeTexture> =>
  new Promise((ok, no) => {
    const t: CubeTexture = new CubeTexture(url, scene, { prefiltered: true, forcedExtension: '.env', createPolynomials: true, onLoad: () => ok(t), onError: (m) => (t.dispose(), no(new FileLost(url, m ?? 'load failed', false))) });
  });

async function pixels(url: string): Promise<ImageData> {
  const bmp = await createImageBitmap(await getFile(url), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), cv = document.createElement('canvas');
  cv.width = bmp.width;
  cv.height = bmp.height;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const px = g.getImageData(0, 0, cv.width, cv.height);
  cv.width = cv.height = 0;
  return px;
}
