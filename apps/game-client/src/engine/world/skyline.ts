/**
 * What stands beyond the fence of an arena: props named `far_*` (blender/generators/backdrop.py).
 * Nobody gets near them, so they become one mesh per side of the horizon and surface instead of a draw
 * call for every model and material. Their colours lie in the vertices.
 */
import { Color3, PBRMaterial, VertexBuffer, type AbstractMesh, type Mesh, type Scene, type TransformNode } from '../babylon';
import type { MapDef, PropPlacement } from '@frontline/game-core';
import type { Templates } from '../assets';
import { limitLights } from '../lightLimit';
import { mapMesh } from '../mapMesh';
import type { MaterialLibrary } from '../materials';
import { Chunk, uploadChunk } from './boxMesh';
import { SURFACES } from './materialTable';
import { setSway, swayFor, type Sway } from './wind';

/** Surface by material name of the models; what is not listed is painted steel. */
const SURFACE: Record<string, string> = {
  clad: 'far_ribbed', cladb: 'far_ribbed', sheet: 'far_ribbed', leaf: 'far_ribbed',
  wallc: 'far_stone', render: 'far_stone', stone: 'far_stone', slate: 'far_stone',
  stripa: 'far_stone', stripb: 'far_stone', stripc: 'far_stone', palmtrunk: 'far_stone', palmleaf: 'far_smooth',
  // dark panes that mirror the sky; lamps and lit windows
  pane: 'glass', glass: 'glass', lamp: 'light', lampcool: 'light', lit: 'light', redlamp: 'light', beacon: 'light',
  litcool: 'light', neonpink: 'light', neonblue: 'light', neongold: 'light', neongreen: 'light', neonwhite: 'light',
};
/** Brightest lamp a vertex colour can hold. */
const GLOW = 8;

export const isFar = (type: string): boolean => type.startsWith('far_');
export const FAR_SURFACES = ['far_smooth', 'far_ribbed', 'far_stone'];

const linear = (hex: string): Color3 => Color3.FromHexString(hex).toLinearSpace();

/** Colour of a part: what its surface is painted, what the lamp gives, or white for the panes. */
function colourOf(mat: string, m: PBRMaterial | null, vis: string): Color3 {
  if (vis === 'glass') return Color3.White();
  if (vis === 'light') return m ? m.emissiveColor.scale((m.emissiveIntensity || 1) / GLOW) : Color3.White();
  const paint = SURFACES[`prop_${mat}`]?.paint;
  return paint ? linear(paint) : (m?.albedoColor ?? new Color3(0.5, 0.5, 0.5));
}

/** Panes and lamps of the whole horizon: one material each. */
function farMaterials(scene: Scene): Record<string, PBRMaterial> {
  const glass = new PBRMaterial('far_glass', scene);
  glass.albedoColor = linear('#141b20');
  glass.metallic = 0;
  glass.roughness = 0.12;
  glass.usePhysicalLightFalloff = false;
  limitLights(glass, 1);
  const light = new PBRMaterial('far_light', scene);
  light.unlit = true;
  light.albedoColor = new Color3(GLOW, GLOW, GLOW);
  return { glass, light };
}

export function buildSkyline(scene: Scene, map: MapDef, tpl: Templates, mats: MaterialLibrary, root: TransformNode): AbstractMesh[] {
  const cells = new Map<string, Chunk>(), b = map.bounds, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, long = (b.max.x - b.min.x) / (b.max.z - b.min.z);
  // what the wind moves needs its foot: drawn as copies of one piece instead of being part of a side of the horizon
  const moving = new Map<string, { sway: Sway; at: PropPlacement[] }>();
  map.props.forEach((q, n) => {
    if (!isFar(q.type)) return;
    const sways = (tpl.props.get(q.type) ?? []).some((x) => swayFor(q.type, x.mat)), first = !moving.has(q.type);
    if (sways) (moving.get(q.type) ?? moving.set(q.type, { sway: swayFor(q.type, '')!, at: [] }).get(q.type)!).at.push(q);
    if (sways && !first) return;
    const p = sways ? { ...q, pos: { x: 0, y: 0, z: 0 }, rotY: 0, scale: 1 } : q;
    const cos = Math.cos(p.rotY), sin = Math.sin(p.rotY), k = p.scale ?? 1;
    // the side of the yard it stands on
    const dx = p.pos.x - cx, dz = (p.pos.z - cz) * long, side = sways ? `+${p.type}` : Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'e' : 'w') : dz > 0 ? 'n' : 's';
    for (const part of tpl.props.get(p.type) ?? []) {
      const vis = SURFACE[part.mat] ?? 'far_smooth', key = `${vis}|${side}`, flat = colourOf(part.mat, part.mesh.material as PBRMaterial | null, vis);
      let c = cells.get(key);
      if (!c) cells.set(key, (c = new Chunk(key, vis)));
      const base = c.n, metres = vis.startsWith('far_') ? mats.metres(vis) : 1, shift = (n * 0.37) % 1;
      const pos = part.mesh.getVerticesData(VertexBuffer.PositionKind)!, nrm = part.mesh.getVerticesData(VertexBuffer.NormalKind)!;
      for (let i = 0; i < pos.length; i += 3) {
        const x = p.pos.x + (pos[i]! * cos + pos[i + 2]! * sin) * k, y = p.pos.y + pos[i + 1]! * k, z = p.pos.z + (pos[i + 2]! * cos - pos[i]! * sin) * k;
        const nx = nrm[i]! * cos + nrm[i + 2]! * sin, ny = nrm[i + 1]!, nz = nrm[i + 2]! * cos - nrm[i]! * sin;
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), up = ay > ax && ay > az;
        c.corner(x, y, z, nx, ny, nz, shift + (up || az >= ax ? x : z) / metres, (up ? z : y) / metres, flat.r, flat.g, flat.b);
      }
      for (const i of part.mesh.getIndices()!) c.idx!.push(base + i);
    }
  });
  if (!cells.size) return [];
  const own = farMaterials(scene);
  const out = [...cells.values()].flatMap((c) => {
    const m = mapMesh('far_' + c.key, scene);
    uploadChunk(m, c, false, false);
    m.material = own[c.vis] ?? mats.get(c.vis);
    m.parent = root;
    m.isPickable = false;
    m.metadata = { openSky: true };
    const w = moving.get(c.key.split('+')[1] ?? '');
    if (!w) return m.freezeWorldMatrix(), [m];
    setSway(m, w.sway);
    // the piece itself stands at the first place, its copies at the others
    return w.at.map((p, i) => {
      const x = i ? m.createInstance(m.name) : m;
      x.parent = root;
      x.position.set(p.pos.x, p.pos.y, p.pos.z);
      x.rotation.y = p.rotY;
      x.scaling.setAll(p.scale ?? 1);
      x.isPickable = false;
      x.freezeWorldMatrix();
      return x;
    });
  });
  root.onDisposeObservable.addOnce(() => Object.values(own).forEach((m) => m.dispose()));
  return out;
}
