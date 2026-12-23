/**
 * Cracks in what is about to give way and bullet holes in glass. They are cut to what is left of
 * the wall or pane they are in, so nothing hangs in the air when the part beside them has gone.
 */
import { PLANE, type Thing } from '@frontline/game-core';
import { Material, Mesh, PBRMaterial, Texture, Vector3, VertexData, type Scene } from '../babylon';
import { layOver } from '../layers';
import { limitLights } from '../lightLimit';
import { pictures } from '../pictures/pictures';
import type { Corners } from '../world/boxMesh';
import { rnd, type Soup } from './panel';
import { frameOf } from './shell';

export interface Mark {
  /** Middle on the part (m from its low corner), size across, turn. */
  u: number;
  v: number;
  size: number;
  a: number;
  /** Which of the pictures; on the high side of the part or the low one. */
  pic: 0 | 1 | 2 | 3;
  high: boolean;
}
export type MarkKind = 'glass' | 'stone';

const S = 1024;
/** Four pictures: two of glass (rays from the hole, joined by broken rings), two of stone (a branching net with chips along it). */
function crackAtlas(scene: Scene): Texture {
  const t = pictures.draw(scene, 'cracks', S, S, 'alpha', cracks);
  t.hasAlpha = true;
  t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  return t;
}
function cracks(g: CanvasRenderingContext2D): void {
  const H = S / 2;
  g.lineCap = g.lineJoin = 'round';
  for (let pic = 0; pic < 4; pic++) {
    const glass = pic < 2, mx = (pic & 1) * H + H / 2, my = (pic >> 1) * H + H / 2, m = H / 2;
    let k = pic * 977;
    const R = () => rnd(k++, pic * 3 + 1, 5);
    g.save();
    g.beginPath();
    g.rect(mx - m + 2, my - m + 2, H - 4, H - 4);
    g.clip();
    const line = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
      const step = glass ? 13 : 8, n = Math.ceil(len / step);
      for (let i = 0; i < n; i++) {
        const nx = x + Math.cos(a) * step, ny = y + Math.sin(a) * step, fade = Math.min(1, Math.max(0, (m - 8 - Math.hypot(nx - mx, ny - my)) / 70));
        if (fade <= 0) return;
        const wide = Math.max(0.6, w * (1 - (i / n) * 0.75) * (glass ? 1 : 0.6 + R() * 0.8));
        if (!glass) {
          // the edge of the crack catches the light
          g.globalAlpha = fade * 0.32;
          g.strokeStyle = 'rgb(214,208,196)';
          g.lineWidth = wide + 1.6;
          g.beginPath();
          g.moveTo(x + 1, y + 1.4);
          g.lineTo(nx + 1, ny + 1.4);
          g.stroke();
          g.strokeStyle = 'rgb(16,14,12)';
        }
        g.globalAlpha = fade * (glass ? 0.92 : 0.88);
        g.lineWidth = wide;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny);
        g.stroke();
        if (!glass && R() < 0.05 * depth) {
          // a chip has come off
          g.globalAlpha = fade * 0.75;
          g.fillStyle = R() < 0.5 ? 'rgb(172,165,152)' : 'rgb(74,68,60)';
          g.beginPath();
          for (let q = 0; q < 6; q++) {
            const b = (q / 6) * 6.283, r = 3 + R() * 7;
            g.lineTo(nx + Math.cos(b) * r, ny + Math.sin(b) * r * 0.8);
          }
          g.fill();
        }
        x = nx;
        y = ny;
        a += (R() - 0.5) * (glass ? 0.12 : 0.85);
        if (depth && R() < (glass ? 0.11 : 0.12)) line(x, y, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.7), len * (0.25 + R() * 0.4), w * 0.62, depth - 1);
      }
    };
    g.strokeStyle = glass ? 'rgb(236,246,248)' : 'rgb(16,14,12)';
    const n = glass ? 15 : 5;
    for (let i = 0; i < n; i++) line(mx, my, ((i + R() * 0.7) / n) * 6.283, m * (glass ? 0.5 + R() * 0.55 : 0.6 + R() * 0.45), glass ? 2.3 : 4.2, glass ? 1 : 2);
    if (glass) {
      for (const r of [20, 40, 70, 112]) {
        for (let i = 0; i < 18; i++) {
          if (R() < 0.35) continue;
          const a = (i / 18) * 6.283, b = a + 6.283 / 18, q = r * (0.88 + R() * 0.24), s = r * (0.88 + R() * 0.24);
          g.globalAlpha = 0.8 - r / 220;
          g.lineWidth = 1.3;
          g.beginPath();
          g.moveTo(mx + Math.cos(a) * q, my + Math.sin(a) * q);
          g.lineTo(mx + Math.cos(b) * s, my + Math.sin(b) * s);
          g.stroke();
        }
      }
      // powdered glass round the hole, the hole itself dark
      const c = g.createRadialGradient(mx, my, 2, mx, my, 20);
      c.addColorStop(0, 'rgba(10,14,15,0.95)');
      c.addColorStop(0.3, 'rgba(240,248,250,0.9)');
      c.addColorStop(1, 'rgba(240,248,250,0)');
      g.globalAlpha = 1;
      g.fillStyle = c;
      g.fillRect(mx - 20, my - 20, 40, 40);
    }
    g.restore();
  }
}

interface Shown {
  th: Thing;
  list: Mark[];
  mesh: Mesh | null;
}
/** Corner on its way through the cutting: place in the picture, then on the part. */
type P5 = [x: number, y: number, u: number, v: number, w: number];

export class Marks {
  private readonly all = new Map<number, Shown>();
  private mat: PBRMaterial | null = null;
  private atlas: Texture | null = null;

  /** `cap`: parts with marks; `light` gives the vertices their light (terrain maps). */
  constructor(private readonly scene: Scene, private readonly cap: number, private readonly root: Mesh['parent'], private readonly light: ((m: Mesh, c: Corners) => void) | null) {}

  /** Built while the map loads, not at the first shot. */
  prime(): Mesh {
    const m = this.mesh([0, -500, 0, 0.01, -500, 0, 0, -499.99, 0], [0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 0, 0.01, 0, 0, 0.01], [0, 1, 2]);
    m.name = 'primeCracks';
    return m;
  }

  private material(): PBRMaterial {
    if (!this.mat) {
      const m = (this.mat = new PBRMaterial('crackMat', this.scene));
      this.atlas = crackAtlas(this.scene);
      m.albedoTexture = this.atlas;
      m.useAlphaFromAlbedoTexture = true;
      m.transparencyMode = Material.MATERIAL_ALPHABLEND;
      m.metallic = 0;
      m.roughness = 0.65;
      m.useRadianceOverAlpha = m.useSpecularOverAlpha = false;
      m.backFaceCulling = false;
      m.disableDepthWrite = true;
      layOver(m, 8);
      limitLights(m, 2);
    }
    return this.mat;
  }

  /** Notes a mark; `draw` shows it. False when there is one at that place already. */
  add(th: Thing, m: Mark): boolean {
    let s = this.all.get(th.id);
    if (s) {
      for (const o of s.list) if (o.high === m.high && o.pic >> 1 === m.pic >> 1 && Math.hypot(o.u - m.u, o.v - m.v) < Math.min(o.size, m.size) * 0.3) return false;
      // the newest part goes to the end of the line
      this.all.delete(th.id);
    } else s = { th, list: [], mesh: null };
    this.all.set(th.id, s);
    s.list.push(m);
    if (s.list.length > 18) s.list.shift();
    if (this.all.size > this.cap) this.remove(this.all.keys().next().value!);
    return true;
  }

  has(id: number): boolean {
    return this.all.has(id);
  }

  /**
   * Shows the marks of a part on what is left of it: `sides` are its two faces as drawn, null if it
   * is still whole.
   */
  draw(id: number, sides: { low: Soup; high: Soup } | null, gone?: ArrayLike<number> | null): void {
    const s = this.all.get(id);
    if (!s) return;
    const th = s.th, [pu, pv] = PLANE[th.thin], U = th.max[pu] - th.min[pu], V = th.max[pv] - th.min[pv], w = (['x', 'y', 'z'] as const)[th.thin], T = th.max[w] - th.min[w];
    if (gone) s.list = s.list.filter((m) => !gone[Math.min(th.nv - 1, Math.floor((m.v / V) * th.nv)) * th.nu + Math.min(th.nu - 1, Math.floor((m.u / U) * th.nu))]);
    s.mesh?.dispose(false, false);
    s.mesh = null;
    if (!s.list.length) {
      this.all.delete(id);
      return;
    }
    const f = frameOf(th), pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], p = [0, 0, 0], n = [0, 0, 0];
    for (const m of s.list) {
      const c = Math.cos(m.a) / m.size, d = Math.sin(m.a) / m.size, r = m.size * 0.71, soup = sides ? (m.high ? sides.high : sides.low) : null;
      const at = (u: number, v: number, z: number): P5 => [(u - m.u) * c + (v - m.v) * d, (v - m.v) * c - (u - m.u) * d, u, v, z];
      const put = (poly: P5[]) => {
        const q = cut(poly);
        if (q.length < 3) return;
        const base = pos.length / 3;
        for (const [x, y, u, v, z] of q) {
          p[f.i[0]] = f.o[f.i[0]]! + u;
          p[f.i[1]] = f.o[f.i[1]]! + v;
          p[f.i[2]] = f.o[f.i[2]]! + z + (m.high ? 0.004 : -0.004);
          n[f.i[0]] = n[f.i[1]] = 0;
          n[f.i[2]] = m.high ? 1 : -1;
          pos.push(p[0]!, p[1]!, p[2]!);
          nor.push(n[0]!, n[1]!, n[2]!);
          uv.push(((m.pic & 1) + 0.5 + x * 0.996) * 0.5, 1 - ((m.pic >> 1) + 0.5 + y * 0.996) * 0.5);
        }
        for (let i = 2; i < q.length; i++) idx.push(base, base + i - 1, base + i);
      };
      if (!soup) {
        const z = m.high ? T : 0, u0 = Math.max(0, m.u - r), u1 = Math.min(U, m.u + r), v0 = Math.max(0, m.v - r), v1 = Math.min(V, m.v + r);
        put([at(u0, v0, z), at(u1, v0, z), at(u1, v1, z), at(u0, v1, z)]);
        continue;
      }
      const P = soup.pos, I = soup.idx;
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, e] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
        if (Math.max(P[a]!, P[b]!, P[e]!) < m.u - r || Math.min(P[a]!, P[b]!, P[e]!) > m.u + r || Math.max(P[a + 1]!, P[b + 1]!, P[e + 1]!) < m.v - r || Math.min(P[a + 1]!, P[b + 1]!, P[e + 1]!) > m.v + r) continue;
        put([at(P[a]!, P[a + 1]!, P[a + 2]!), at(P[b]!, P[b + 1]!, P[b + 2]!), at(P[e]!, P[e + 1]!, P[e + 2]!)]);
      }
    }
    if (idx.length) s.mesh = this.mesh(pos, nor, uv, idx);
  }

  private mesh(pos: number[], nor: number[], uv: number[], idx: number[]): Mesh {
    const v = new VertexData(), m = new Mesh('cracks', this.scene);
    v.positions = pos;
    v.normals = nor;
    v.uvs = uv;
    v.indices = idx;
    v.applyToMesh(m);
    this.light?.(m, { n: pos.length / 3, pos: (i, k) => pos[i * 3 + k]!, nrm: (i, k) => nor[i * 3 + k]! });
    m.material = this.material();
    m.parent = this.root;
    m.isPickable = false;
    m.alphaIndex = 12;
    m.freezeWorldMatrix();
    return m;
  }

  remove(id: number): void {
    this.all.get(id)?.mesh?.dispose(false, false);
    this.all.delete(id);
  }

  clear(): void {
    for (const id of [...this.all.keys()]) this.remove(id);
  }

  dispose(): void {
    this.clear();
    this.mat?.dispose();
    this.atlas?.dispose();
  }
}

/** Cuts a polygon to the picture's square (x, y within half of one). */
function cut(poly: P5[]): P5[] {
  for (const [k, s] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const out: P5[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!, b = poly[(i + 1) % poly.length]!, da = 0.5 - a[k] * s, db = 0.5 - b[k] * s;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push(a.map((v, j) => v + (b[j]! - v) * t) as unknown as P5);
      }
    }
    if ((poly = out).length < 3) return poly;
  }
  return poly;
}

/** A point of the world on a part: metres from its low corner along the part's own axes. */
export function onPart(th: Thing, p: Vector3 | { x: number; y: number; z: number }): [number, number] {
  const [u, v] = PLANE[th.thin];
  return [Math.min(th.max[u] - th.min[u], Math.max(0, p[u] - th.min[u])), Math.min(th.max[v] - th.min[v], Math.max(0, p[v] - th.min[v]))];
}
