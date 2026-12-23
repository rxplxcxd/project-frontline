import { Color3, Mesh, MeshBuilder, PBRMaterial, Vector3, type Scene } from '../babylon';
import type { Aabb, CollisionWorld, MapDef } from '@frontline/game-core';
import { LIGHT, Layout, PLACES, Pool, crowd, wear, weave, type Slot } from './pages';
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

/** Colour of a lamp's housing, and of its glowing part, which is brighter than white. */
const PAINT = new Layout(['instanceColor', 'ubyte', 4]), GLOW = new Layout(['instanceColor', 'f32', 4]);

/** The lamps of one style in one cell. */
interface Hung {
  /** Four numbers per lamp: where it hangs and whether it runs along z. */
  at: Float32Array;
  room: Uint16Array;
  places: Slot;
  body: Mesh;
  light: Slot | null;
  min: Vector3;
  max: Vector3;
}

/** The ceiling lamps of every room of a terrain map, drawn cell by cell. */
export class RoomLampRenderer {
  readonly cells: { mesh: Mesh; min: Vector3; max: Vector3 }[] = [];
  private hung: Hung[] = [];
  /** Lamps that came down: cell x 65,536 + number. */
  private down = new Set<number>();
  private owned: { dispose(): void }[] = [];
  private pool: Pool;

  constructor(scene: Scene, map: MapDef) {
    const all = new Map<string, RoomLamp[]>();
    for (const l of roomLamps(map)) {
      const style: LampStyle = l.style !== 'panel' && map.rooms![l.room]!.h > 4.5 ? 'bay' : l.style;
      const k = `${style}|${Math.floor(l.pos.x / CELL)}|${Math.floor(l.pos.z / CELL)}`, a = all.get(k);
      if (a) a.push(l);
      else all.set(k, [l]);
    }
    const mats = lampMaterials(scene), models = new Map<LampStyle, { body: Mesh; glow: Mesh }>(), pool = (this.pool = new Pool(scene));
    this.owned.push(mats.body, mats.glow);
    for (const [key, lamps] of all) {
      const style = key.split('|')[0] as LampStyle;
      let model = models.get(style);
      if (!model) {
        models.set(style, (model = lampModel(scene, style)));
        for (const m of [model.body, model.glow]) {
          m.setEnabled(false);
          this.owned.push(m);
        }
      }
      const n = lamps.length, at = new Float32Array(n * 4), mats4 = new Float32Array(n * 16), glow: number[] = [];
      const min = new Vector3(1e9, 1e9, 1e9), max = new Vector3(-1e9, -1e9, -1e9);
      lamps.forEach((l, i) => {
        at.set([l.pos.x, l.pos.y, l.pos.z, l.along === 'z' ? 1 : 0], i * 4);
        hang(at, i, mats4, i * 16);
        const c = hexLin(l.color), k = l.on ? (style === 'panel' ? 2.2 : 4) : 0.16;
        glow.push(c[0] * k, c[1] * k, c[2] * k, 1);
        min.minimizeInPlaceFromFloats(l.pos.x - 0.7, l.pos.y - 0.3, l.pos.z - 0.7);
        max.maximizeInPlaceFromFloats(l.pos.x + 0.7, l.pos.y + 0.9, l.pos.z + 0.7);
      });
      const places = pool.add(mats4), paint = weave(PAINT, n, { instanceColor: lamps.flatMap(() => [...BODY[style], 1]) });
      const body = crowd('roomlamp_body', model.body, n, [[places, PLACES], [pool.add(paint), PAINT]], min, max);
      const light = crowd('roomlamp_glow', model.glow, n, [[places, PLACES], [pool.add(weave(GLOW, n, { instanceColor: glow })), GLOW]], min, max);
      for (const [mesh, material] of [[body, mats.body], [light, mats.glow]] as const) {
        mesh.material = material;
        mesh.receiveShadows = false;
        mesh.freezeWorldMatrix();
        this.owned.push(mesh);
        this.cells.push({ mesh, min, max });
      }
      this.hung.push({ at, room: Uint16Array.from(lamps, (l) => l.room), places, body, light: null, min, max });
    }
    this.relight();
    pool.close();
  }

  /** Lamps in an area whose ceiling has gone come down. Returns where they hung. */
  drop(a: Aabb, w: CollisionWorld): Vector3[] {
    const out: Vector3[] = [], E = 0.8;
    this.hung.forEach((h, n) => {
      if (h.min.x > a.max.x + E || h.max.x < a.min.x - E || h.min.y > a.max.y + E || h.max.y < a.min.y - 1.4 || h.min.z > a.max.z + E || h.max.z < a.min.z - E) return;
      for (let i = 0; i < h.room.length; i++) {
        const x = h.at[i * 4]!, y = h.at[i * 4 + 1]!, z = h.at[i * 4 + 2]!, k = n * 65536 + i;
        if (x > a.max.x + E || x < a.min.x - E || y > a.max.y + E || y < a.min.y - 1.4 || z > a.max.z + E || z < a.min.z - E || this.down.has(k)) continue;
        if (w.raycast({ x, y, z }, { x: 0, y: 1, z: 0 }, 1.5, 2)) continue;
        this.down.add(k);
        this.pool.write(h.places, i * 64, new Float32Array(16));
        out.push(new Vector3(x, y, z));
      }
    });
    return out;
  }

  /** All of them back (between matches). */
  hang(): void {
    const m = new Float32Array(16);
    for (const k of this.down) {
      const h = this.hung[k >> 16]!, i = k & 65535;
      hang(h.at, i, m, 0);
      this.pool.write(h.places, i * 64, m);
    }
    this.down.clear();
  }

  /** After a change of weather. */
  relight(): void {
    const place = worldLight.place;
    if (!place) return;
    const l = new Float32Array(8);
    for (const h of this.hung) {
      const n = h.room.length, out = new Uint8Array(n * LIGHT.stride);
      for (let i = 0; i < n; i++) {
        place.inRoom(h.room[i]!, h.at[i * 4]!, h.at[i * 4 + 1]!, h.at[i * 4 + 2]!, l);
        for (let k = 0; k < 8; k++) out[i * 8 + k] = Math.min(255, l[k]! * 255);
      }
      if (h.light) this.pool.write(h.light, 0, out);
      else wear(h.body, [[(h.light = this.pool.add(out)), LIGHT]]);
    }
    this.pool.flush();
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.pool.dispose();
    this.owned.length = this.cells.length = this.hung.length = 0;
    this.down.clear();
  }
}

/** Writes how lamp `i` hangs into a list of matrices. */
function hang(at: Float32Array, i: number, to: Float32Array, o: number): void {
  const z = at[i * 4 + 3]!, x = 1 - z;
  to.set([x, 0, -z, 0, 0, 1, 0, 0, z, 0, x, 0, at[i * 4]!, at[i * 4 + 1]!, at[i * 4 + 2]!, 1], o);
}
