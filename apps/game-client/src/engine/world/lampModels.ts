import { Color3, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, VertexData, type Scene } from '../babylon';
import type { Aabb, CollisionWorld, MapDef } from '@frontline/game-core';
import { mapMesh } from '../mapMesh';
import { hexLin, worldLight } from './worldLight';
import { roomLamps, type RoomLamp } from './lamps';

export type LampStyle = RoomLamp['style'] | 'bay';

/** Housing and glowing part of a ceiling lamp; the origin is where its light comes from. */
export function lampModel(scene: Scene, style: LampStyle): { body: Mesh; glow: Mesh } {
  const at = (m: Mesh, y: number) => ((m.position.y = y), m.bakeCurrentTransformIntoVertices(), m);
  const join = (l: Mesh[]) => Mesh.MergeMeshes(l, true, true)!;
  if (style === 'tube') {
    const glow = MeshBuilder.CreateCylinder('lampGlow', { height: 1.2, diameter: 0.034, tessellation: 10 }, scene);
    glow.rotation.z = Math.PI / 2;
    const ends = [-0.615, 0.615].map((x) => {
      const e = MeshBuilder.CreateBox('e', { width: 0.03, height: 0.05, depth: 0.05 }, scene);
      e.position.x = x;
      return at(e, -0.03);
    });
    return { body: join([MeshBuilder.CreateBox('b', { width: 1.28, height: 0.055, depth: 0.13 }, scene), ...ends]), glow: at(glow, -0.052) };
  }
  if (style === 'panel') {
    const rim = [[0.62, 0.02, 0, 0.3], [0.62, 0.02, 0, -0.3], [0.02, 0.58, 0.3, 0], [0.02, 0.58, -0.3, 0]].map(([w, d, x, z]) => {
      const e = MeshBuilder.CreateBox('e', { width: w!, height: 0.05, depth: d! }, scene);
      e.position.set(x!, 0, z!);
      return at(e, 0.018);
    });
    return { body: join(rim), glow: at(MeshBuilder.CreateBox('lampGlow', { width: 0.58, height: 0.02, depth: 0.58 }, scene), 0.022) };
  }
  // a shade on a cord: enamel over the table, a big bell in a hall
  const k = style === 'bay' ? 1.5 : 1, cord = style === 'bay' ? 0.35 : 0.55;
  const p = (r: number, y: number) => new Vector3(r * k, y * k, 0);
  const shade = MeshBuilder.CreateLathe('s', { shape: [p(0.19, -0.05), p(0.185, -0.03), p(0.13, 0.06), p(0.06, 0.12), p(0.03, 0.17), p(0.001, 0.175)], tessellation: 22, sideOrientation: Mesh.DOUBLESIDE }, scene);
  const wire = MeshBuilder.CreateCylinder('w', { height: Math.max(0.02, cord - 0.17 * k), diameter: 0.012, tessellation: 6 }, scene);
  wire.position.y = 0.17 * k + Math.max(0.02, cord - 0.17 * k) / 2;
  const rose = MeshBuilder.CreateCylinder('r', { height: 0.025, diameter: 0.09, tessellation: 14 }, scene);
  rose.position.y = cord - 0.012;
  for (const m of [wire, rose]) m.bakeCurrentTransformIntoVertices();
  return { body: join([shade, wire, rose]), glow: at(MeshBuilder.CreateSphere('lampGlow', { diameter: 0.1 * k, segments: 8 }, scene), 0.005) };
}

export function lampMaterials(scene: Scene): { body: PBRMaterial; glow: PBRMaterial } {
  const body = new PBRMaterial('lampBody', scene);
  body.albedoColor = Color3.White();
  body.metallic = 0.05;
  body.roughness = 0.45;
  const glow = new PBRMaterial('lampGlow', scene);
  glow.unlit = true;
  glow.albedoColor = Color3.White();
  return { body, glow };
}

const CELL = 64;
const BODY: Record<LampStyle, [number, number, number]> = { pendant: [0.035, 0.04, 0.042], bay: [0.24, 0.25, 0.25], panel: [0.7, 0.7, 0.68], tube: [0.62, 0.63, 0.6] };

/** The ceiling lamps of every room of a terrain map, drawn cell by cell. */
export class RoomLampRenderer {
  readonly cells: { mesh: Mesh; min: Vector3; max: Vector3 }[] = [];
  private lit: { mesh: Mesh; lamps: RoomLamp[] }[] = [];
  /** Per cell and style: where each lamp hangs, and both meshes that draw it. */
  private hung: { lamps: RoomLamp[]; mat: Float32Array; meshes: Mesh[]; min: Vector3; max: Vector3 }[] = [];
  private down = new Map<string, { h: RoomLampRenderer['hung'][number]; i: number; was: Float32Array }>();
  private owned: { dispose(): void }[] = [];

  constructor(scene: Scene, map: MapDef) {
    const all = new Map<string, RoomLamp[]>();
    for (const l of roomLamps(map)) {
      const style: LampStyle = l.style !== 'panel' && map.rooms![l.room]!.h > 4.5 ? 'bay' : l.style;
      const k = `${style}|${Math.floor(l.pos.x / CELL)}|${Math.floor(l.pos.z / CELL)}`, a = all.get(k);
      if (a) a.push(l);
      else all.set(k, [l]);
    }
    const mats = lampMaterials(scene), models = new Map<LampStyle, { body: VertexData; glow: VertexData }>();
    this.owned.push(mats.body, mats.glow);
    const m = new Matrix(), one = new Vector3(1, 1, 1);
    for (const [key, lamps] of all) {
      const style = key.split('|')[0] as LampStyle;
      let v = models.get(style);
      if (!v) {
        const g = lampModel(scene, style);
        models.set(style, (v = { body: VertexData.ExtractFromMesh(g.body), glow: VertexData.ExtractFromMesh(g.glow) }));
        g.body.dispose();
        g.glow.dispose();
      }
      const n = lamps.length, mat = new Float32Array(n * 16), body = new Float32Array(n * 4), glow = new Float32Array(n * 4);
      const min = new Vector3(1e9, 1e9, 1e9), max = new Vector3(-1e9, -1e9, -1e9);
      lamps.forEach((l, i) => {
        const at = new Vector3(l.pos.x, l.pos.y, l.pos.z);
        Matrix.ComposeToRef(one, Quaternion.RotationYawPitchRoll(l.along === 'z' ? Math.PI / 2 : 0, 0, 0), at, m);
        m.copyToArray(mat, i * 16);
        body.set([...BODY[style], 1], i * 4);
        const c = hexLin(l.color), k = l.on ? (style === 'panel' ? 2.2 : 4) : 0.16;
        glow.set([c[0] * k, c[1] * k, c[2] * k, 1], i * 4);
        min.minimizeInPlace(at);
        max.maximizeInPlace(at);
      });
      const h: RoomLampRenderer['hung'][number] = { lamps, mat, meshes: [], min, max };
      this.hung.push(h);
      for (const [part, col] of [['body', body], ['glow', glow]] as const) {
        const mesh = mapMesh(`roomlamp_${part}`, scene);
        v[part].applyToMesh(mesh);
        mesh.material = mats[part];
        mesh.isPickable = false;
        mesh.receiveShadows = false;
        mesh.thinInstanceSetBuffer('matrix', mat, 16, false);
        h.meshes.push(mesh);
        mesh.thinInstanceSetBuffer('color', col, 4, true);
        mesh.thinInstanceRefreshBoundingInfo(false);
        mesh.freezeWorldMatrix();
        this.owned.push(mesh);
        this.cells.push({ mesh, min, max });
        if (part === 'body') this.lit.push({ mesh, lamps });
      }
    }
    this.relight();
  }

  /** Lamps in an area whose ceiling has gone come down. Returns where they hung. */
  drop(a: Aabb, w: CollisionWorld): Vector3[] {
    const out: Vector3[] = [], E = 0.8;
    this.hung.forEach((h, n) => {
      if (h.min.x > a.max.x + E || h.max.x < a.min.x - E || h.min.y > a.max.y + E || h.max.y < a.min.y - 1.4 || h.min.z > a.max.z + E || h.max.z < a.min.z - E) return;
      h.lamps.forEach((l, i) => {
        const p = l.pos, k = `${n}_${i}`;
        if (p.x > a.max.x + E || p.x < a.min.x - E || p.y > a.max.y + E || p.y < a.min.y - 1.4 || p.z > a.max.z + E || p.z < a.min.z - E || this.down.has(k)) return;
        if (w.raycast(p, { x: 0, y: 1, z: 0 }, 1.5, 2)) return;
        this.down.set(k, { h, i, was: h.mat.slice(i * 16, i * 16 + 16) });
        this.write(h, i, new Float32Array(16));
        out.push(new Vector3(p.x, p.y, p.z));
      });
    });
    return out;
  }

  /** All of them back (between matches). */
  hang(): void {
    for (const { h, i, was } of this.down.values()) this.write(h, i, was);
    this.down.clear();
  }

  private write(h: RoomLampRenderer['hung'][number], i: number, m: Float32Array): void {
    h.mat.set(m, i * 16);
    for (const mesh of h.meshes) mesh.thinInstancePartialBufferUpdate('matrix', m, i * 16);
  }

  /** After a change of weather. */
  relight(): void {
    const place = worldLight.place;
    if (!place) return;
    const l = new Float32Array(8);
    for (const { mesh, lamps } of this.lit) {
      const a = new Float32Array(lamps.length * 4), b = new Float32Array(lamps.length * 4);
      lamps.forEach((x, i) => {
        place.inRoom(x.room, x.pos.x, x.pos.y, x.pos.z, l);
        a.set(l.subarray(0, 4), i * 4);
        b.set(l.subarray(4), i * 4);
      });
      mesh.thinInstanceSetBuffer('wlI0', a, 4, true);
      mesh.thinInstanceSetBuffer('wlI1', b, 4, true);
    }
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.owned.length = this.cells.length = this.lit.length = this.hung.length = 0;
    this.down.clear();
  }
}
