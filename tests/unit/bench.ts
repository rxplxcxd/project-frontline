import { applyAttachments, beginReload, fumble, newWeapon, reloadLength, reloadPhase, WEAPONS, workReload, type Loadout, type ReloadWay, type WeaponDef, type WeaponState } from '../../packages/game-core/src/index.js';
import { loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets';
import { Camera, Color3, Matrix, Quaternion, Vector3, VertexBuffer, type Mesh, type Scene, type TransformNode } from '../../apps/game-client/src/engine/babylon';
import { Wardrobe } from '../../apps/game-client/src/engine/hands/wear';
import { halfHeight } from '../../apps/game-client/src/engine/sightLine';
import { Viewmodel, type ViewState } from '../../apps/game-client/src/engine/viewmodel';
import { headlessScene, PUBLIC } from './headless';

/**
 * The weapon in the player's own hands without a browser: the real models, the real first-person code and the rules of loading, for tests
 * that look at the picture in numbers.
 */
export const DEG = Math.PI / 180, GREY = new Color3(0.5, 0.5, 0.5);
export const STILL: ViewState = {
  ads: 0, sprinting: false, onGround: true, stance: 0, load: null, equipT: 0, turnYaw: 0, turnPitch: 0, pitch: 0, vel: [0, 0, 0], mag: 12, steady: 1, dt: 1 / 60, mantle: false, hold: null,
  tan: halfHeight(82 * DEG, 1, 1280, 720),
};
export type Side = 'R' | 'L';
export interface Pose { p: Vector3; q: Quaternion }
export const turned = (a: Quaternion, b: Quaternion): number => (2 * Math.acos(Math.min(1, Math.abs(Quaternion.Dot(a, b))))) / DEG;

export interface Loading {
  /** How it is loaded; how many rounds are in it as it begins follows from that. */
  way?: ReloadWay;
  fps?: number;
  loadout?: Loadout;
  /** Besides standing still. */
  state?: Partial<ViewState> | ((t: number) => Partial<ViewState>);
  /** The magazine misses its well. */
  slips?: boolean;
  /** Something stops it so long after its beginning (s). */
  cut?: number;
  /** How long it goes on after it (s), and for how many shells of a tube. */
  after?: number;
  shells?: number;
}

export class Bench {
  readonly wardrobe: Wardrobe;

  private constructor(readonly scene: Scene, private readonly camera: Camera, readonly resize: (w: number, h: number) => void, readonly vm: Viewmodel) {
    this.wardrobe = new Wardrobe(scene, PUBLIC, true);
  }

  static async open(more: string[] = []): Promise<Bench> {
    const h = await headlessScene(1280, 720);
    return new Bench(h.scene, h.camera, h.resize, new Viewmodel(h.scene, h.camera, await loadParts(h.scene, PUBLIC, [...WEAPON_FILES, ...more])));
  }

  async wear(who: string): Promise<void> {
    this.vm.wear(await this.wardrobe.want(who), this.wardrobe.skeleton!);
  }

  node(name: string): TransformNode {
    return this.scene.getTransformNodeByName(name)!;
  }
  /** Where a part is before the eye, and which way it is turned. */
  at(name: string): Pose {
    const q = new Quaternion(), p = new Vector3();
    this.node(name).computeWorldMatrix(true).decompose(undefined, q, p);
    return { p, q };
  }
  drawnUnder(n: TransformNode): Mesh[] {
    return (n.getChildMeshes() as Mesh[]).filter((m) => m.isEnabled() && m.getTotalVertices() > 0 && !/sight(Pane|Clear)|^flash|laser/i.test(m.name));
  }
  hand(side: Side): Mesh | undefined {
    return this.drawnUnder(this.node(`vm_arm${side}`)).find((m) => /hand/.test(m.name));
  }
  /** The wrist before the eye. */
  wrist(side: Side): Vector3 {
    const m = this.hand(side)!;
    m.skeleton!.prepare(true);
    return Vector3.TransformCoordinates(m.skeleton!.bones.find((b) => b.name === 'hand')!.getFinalMatrix().getTranslation(), m.computeWorldMatrix(true));
  }
  /** How far a wrist is bent (degrees) while the hand is in the picture; 0 when nobody sees it. */
  bent(side: Side, tan = STILL.tan): number {
    const hand = this.hand(side);
    if (!hand) return 0;
    hand.skeleton!.prepare(true);
    const joint = (n: string): Matrix => hand.skeleton!.bones.find((b) => b.name === n)!.getFinalMatrix(), h = joint('hand'), way = h.getTranslation().subtract(joint('lowerarm').getTranslation()).normalize();
    const eye = Vector3.TransformCoordinates(h.getTranslation(), hand.computeWorldMatrix(true)), t = tan * 1.15;
    if (eye.z < 0.04 || Math.abs(eye.y / eye.z) > t || Math.abs(eye.x / eye.z) > (t * 1280) / 720) return 0;
    return Math.acos(Math.min(1, Vector3.Dot(way, new Vector3(h.m[8]!, h.m[9]!, h.m[10]!).normalize()))) / DEG;
  }

  /** Takes a weapon up and holds it still for a second, on a screen of that size with that angle of view. */
  take(id: string, { loadout = {}, state = {}, size = [1280, 720], fov = 82 }: { loadout?: Loadout; state?: Partial<ViewState>; size?: [number, number]; fov?: number } = {}): { def: WeaponDef; tan: number } {
    this.resize(...size);
    this.camera.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    this.camera.fov = fov * DEG;
    this.camera.getProjectionMatrix(true);
    const def = applyAttachments(WEAPONS[id]!, loadout), tan = halfHeight(fov * DEG, 1, ...size);
    this.vm.setWeapon(id, loadout, def);
    this.vm.motion.rest();
    // breath and hands from their beginning, so that one run can be held against another
    Object.assign(this.vm.motion, { t: 0, drift: 0, lungs: 0 });
    for (let i = 0; i < 60; i++) this.vm.update({ ...STILL, mag: def.magSize, ...state, tan }, GREY);
    return { def, tan };
  }

  /**
   * Loads the weapon in the hands by the rules of the match, picture by picture; `see` looks at each: `t` seconds after it began.
   * Gives back what fell, when a case flew, and when it was done.
   */
  load(id: string, o: Loading, see: (t: number, w: WeaponState) => void = () => {}, screen: { size?: [number, number]; fov?: number } = {}): { falls: { t: number; at: Matrix; shell: boolean }[]; cases: number[]; end: number } {
    const { way = 'half', fps = 60, loadout = {}, slips, cut = Infinity, after = 0.5, shells = 1 } = o, dt = 1 / fps, T0 = 100, state = (t: number): Partial<ViewState> => (typeof o.state === 'function' ? o.state(t) : (o.state ?? {}));
    const rounds = way === 'empty' ? 0 : Math.ceil(WEAPONS[id]!.magSize * 0.3), { def, tan } = this.take(id, { loadout, state: { ...state(0), mag: rounds }, ...screen });
    const w = newWeapon(id, { [id]: loadout }), falls: { t: number; at: Matrix; shell: boolean }[] = [], cases: number[] = [];
    let t = 0, left = shells, end = Infinity;
    this.vm.onFall = (_, at, _s, _r, shell) => void falls.push({ t, at: at.clone(), shell });
    this.vm.onCase = () => void cases.push(t);
    w.mag = rounds;
    beginReload(w, T0);
    if (slips) fumble(w);
    for (let k = 0; k * dt < Math.min(end, cut) + after; k++) {
      t = k * dt;
      const now = T0 + t;
      if (t >= cut) w.reloading = false;
      if (w.reloading) {
        workReload(w, now);
        if (now >= w.reloadEnd) {
          w.reloading = false;
          if (def.perShellReload && --left > 0) beginReload(w, w.reloadEnd, w.way === 'empty' ? 'half' : 'next');
          else end = w.reloadEnd - T0;
        }
      }
      this.vm.update({ ...STILL, tan, ...state(t), dt, load: w.reloading ? { way: w.way, ...reloadPhase(w, now), caught: w.slipTo > 0 && !w.loaded } : null, lack: w.lack, mag: w.mag }, GREY);
      see(t, w);
    }
    this.vm.onFall = this.vm.onCase = () => {};
    return { falls, cases, end };
  }

  /** Corners of a mesh as it stands now, in the space of `n`. */
  corners(m: Mesh, n: TransformNode): Float32Array {
    m.skeleton?.prepare(true);
    const p = m.skeleton ? m.getPositionData(true, false)! : m.getVerticesData(VertexBuffer.PositionKind)!, to = m.computeWorldMatrix(true).multiply(Matrix.Invert(n.computeWorldMatrix(true))), out = new Float32Array(p.length), v = new Vector3();
    for (let i = 0; i < p.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(p[i]!, p[i + 1]!, p[i + 2]!, to, v);
      out[i] = v.x;
      out[i + 1] = v.y;
      out[i + 2] = v.z;
    }
    return out;
  }
  solid(on: TransformNode, meshes = this.drawnUnder(on)): Solid {
    return new Solid(on, meshes.map((m) => ({ p: this.corners(m, on), ix: m.getIndices()! })));
  }

  /** The corners of what hangs on a node, as shares of the picture (−1..1 is inside): how many of them are inside, and their middle. */
  seen(name: string, tan: number, [w, h]: [number, number] = [1280, 720]): { inside: number; mid: [number, number] } {
    const ty = tan, tx = (tan * w) / h, v = new Vector3(), mid: [number, number] = [0, 0];
    let n = 0, inside = 0;
    for (const m of this.drawnUnder(this.node(name))) {
      const wm = m.computeWorldMatrix(true), p = m.getVerticesData('position')!;
      for (let i = 0; i < p.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(p[i]!, p[i + 1]!, p[i + 2]!, wm, v);
        const x = v.x / v.z / tx, y = v.y / v.z / ty;
        n++;
        mid[0] += x;
        mid[1] += y;
        if (v.z > 0.04 && Math.abs(x) < 1 && Math.abs(y) < 1) inside++;
      }
    }
    return n ? { inside: inside / n, mid: [mid[0] / n, mid[1] / n] } : { inside: 0, mid };
  }

  /** How much of the picture the arms take (0..1). */
  arms(tan = STILL.tan, across = 16 / 9): number {
    const w = 64, h = 36, hit = new Uint8Array(w * h), tx = tan * across;
    for (const side of ['R', 'L'] as const) for (const m of this.drawnUnder(this.node(`vm_arm${side}`))) {
      const p = this.corners(m, this.vm.root), ix = m.getIndices()!;
      for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [ix[i]! * 3, ix[i + 1]! * 3, ix[i + 2]! * 3];
        if (Math.min(p[a + 2]!, p[b + 2]!, p[c + 2]!) < 0.04) continue;
        const X = [a, b, c].map((k) => ((p[k]! / p[k + 2]! / tx + 1) * w) / 2), Y = [a, b, c].map((k) => ((1 - p[k + 1]! / p[k + 2]! / tan) * h) / 2);
        for (let y = Math.max(0, Math.floor(Math.min(...Y))); y <= Math.min(h - 1, Math.floor(Math.max(...Y))); y++)
          for (let x = Math.max(0, Math.floor(Math.min(...X))); x <= Math.min(w - 1, Math.floor(Math.max(...X))); x++) hit[y * w + x] = 1;
      }
    }
    return hit.reduce((n, x) => n + x, 0) / hit.length;
  }

  /** How one hand holds a thing: how far the end of every finger is from it, and how far the deepest of its corners is inside (mm). Cuffs may be pressed in. */
  held(side: Side, by: Solid): { far: Record<Finger, number>; near: number; deep: number } {
    const hand = this.hand(side)!, p = this.corners(hand, by.on), names = hand.skeleton!.bones.map((b) => b.name);
    const joint = hand.getVerticesData(VertexBuffer.MatricesIndicesKind)!, share = hand.getVerticesData(VertexBuffer.MatricesWeightsKind)!, far = Object.fromEntries(FINGERS.map((f) => [f, 99])) as Record<Finger, number>;
    let deep = 0, near = 99;
    for (let i = 0; i < p.length / 3; i++) {
      const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!], arm = /arm|twist/.test(names[joint[i * 4]!]!);
      if (!arm && by.inside(x, y, z)) deep = Math.max(deep, by.distance(x, y, z) * 1000);
      if (!arm && i % 3 === 0) near = Math.min(near, by.distance(x, y, z) * 1000);
      for (let k = 0; k < 4; k++) if (share[i * 4 + k]! > 0.6 && i % 3 === 0) {
        const m = /^(\w+)_0[23]$/.exec(names[joint[i * 4 + k]!]!);
        if (m) far[m[1] as Finger] = Math.min(far[m[1] as Finger], by.distance(x, y, z) * 1000);
      }
    }
    return { far, near, deep };
  }
}

export type Finger = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export const FINGERS: Finger[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
/** So far a grip may go into a thing (mm): skin gives way by as much, and the solver leaves it that. */
export const SOFT = 3.5;
export const show = (h: { far: Record<Finger, number>; deep: number }): string => `${FINGERS.map((f) => `${f} ${h.far[f].toFixed(0)}`).join(', ')} mm away, ${h.deep.toFixed(1)} mm inside`;

/** A thing as cells of 2.5 mm: its skin, and what nothing from outside can reach. */
export class Solid {
  private readonly lo: number[];
  private readonly n: [number, number, number];
  private readonly cell: Uint8Array;
  private static readonly SIZE = 0.0025;

  constructor(readonly on: TransformNode, parts: { p: Float32Array; ix: ArrayLike<number> }[]) {
    const lo = [9, 9, 9], hi = [-9, -9, -9], S = Solid.SIZE;
    for (const { p } of parts) for (let i = 0; i < p.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
      hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
    }
    this.lo = lo.map((x) => x - 2 * S);
    const [a, b, c] = (this.n = hi.map((x, i) => Math.ceil((x - lo[i]!) / S) + 5) as [number, number, number]), cell = (this.cell = new Uint8Array(a * b * c).fill(2));
    for (const { p, ix } of parts) for (let t = 0; t < ix.length; t += 3) {
      const [i, j, k] = [ix[t]! * 3, ix[t + 1]! * 3, ix[t + 2]! * 3], e = (u: number, v: number) => Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!);
      const steps = Math.max(1, Math.ceil(Math.max(e(i, j), e(j, k), e(k, i)) / (S * 0.6)));
      for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
        const f = u / steps, g = v / steps, h = 1 - f - g;
        cell[this.at(p[i]! * h + p[j]! * f + p[k]! * g, p[i + 1]! * h + p[j + 1]! * f + p[k + 1]! * g, p[i + 2]! * h + p[j + 2]! * f + p[k + 2]! * g)] = 1;
      }
    }
    // the air: everything that can be reached from the edge
    const todo = new Int32Array(cell.length), near = [1, -1, a, -a, a * b, -a * b];
    let end = 0;
    cell[0] = 0;
    todo[end++] = 0;
    while (end) {
      const at = todo[--end]!, x = at % a, y = Math.floor(at / a) % b, z = Math.floor(at / (a * b));
      for (let d = 0; d < 6; d++) {
        if ((d === 0 && x === a - 1) || (d === 1 && x === 0) || (d === 2 && y === b - 1) || (d === 3 && y === 0) || (d === 4 && z === c - 1) || (d === 5 && z === 0)) continue;
        const to = at + near[d]!;
        if (cell[to] === 2) {
          cell[to] = 0;
          todo[end++] = to;
        }
      }
    }
  }
  private at(x: number, y: number, z: number): number {
    const S = Solid.SIZE, [a, b, c] = this.n, i = Math.floor((x - this.lo[0]!) / S), j = Math.floor((y - this.lo[1]!) / S), k = Math.floor((z - this.lo[2]!) / S);
    return i < 0 || j < 0 || k < 0 || i >= a || j >= b || k >= c ? -1 : i + a * (j + b * k);
  }
  inside(x: number, y: number, z: number): boolean {
    return this.cell[this.at(x, y, z)] === 2;
  }
  /** How far the skin of the thing is from here (m), looked for as far as 1 cm. */
  distance(x: number, y: number, z: number): number {
    const S = Solid.SIZE;
    let best = 0.01;
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) {
      const d = Math.max(0, Math.hypot(i, j, k) - 0.87) * S;
      if (d < best && this.cell[this.at(x + i * S, y + j * S, z + k * S)] === 1) best = d;
    }
    return best;
  }
}
