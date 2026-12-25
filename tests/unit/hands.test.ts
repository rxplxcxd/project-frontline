import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAttachments, ATTACHMENTS, GEAR_WIRE, PEOPLE, WEAPONS, crewOf, type GearId, type Loadout } from '../../packages/game-core/src/index.js';
import { loadParts, WEAPON_FILES } from '../../apps/game-client/src/engine/assets';
import { Color3, Matrix, Vector3, VertexBuffer, type Mesh, type Scene, type TransformNode } from '../../apps/game-client/src/engine/babylon';
import type { GripFile } from '../../apps/game-client/src/engine/hands/bones';
import { WEAR, Wardrobe } from '../../apps/game-client/src/engine/hands/wear';
import { halfHeight } from '../../apps/game-client/src/engine/sightLine';
import { Viewmodel, type ViewState } from '../../apps/game-client/src/engine/viewmodel';
import { headlessScene, PUBLIC } from './headless';

/**
 * The player's own hands on everything they hold, with the real models and the real first-person code: closed round it, not inside of it,
 * for every kind of hand and glove; and everybody who can be played has hands of their own.
 */
const DEG = Math.PI / 180, GREY = new Color3(0.5, 0.5, 0.5), ROOT = join(fileURLToPath(new URL('../../', import.meta.url)), '/');
const file = JSON.parse(readFileSync(`${PUBLIC}assets/hands/grips.json`, 'utf8')) as GripFile;
const STILL: ViewState = {
  ads: 0, sprinting: false, onGround: true, stance: 0, reloading: false, reloadT: 0, equipT: 0, turnYaw: 0, turnPitch: 0, pitch: 0, vel: [0, 0, 0], mag: 12, steady: 1, dt: 1 / 60, mantle: false, hold: null,
  tan: halfHeight(82 * DEG, 1, 1280, 720),
};

let scene: Scene, vm: Viewmodel, wardrobe: Wardrobe;
beforeAll(async () => {
  const h = await headlessScene(1280, 720);
  scene = h.scene;
  vm = new Viewmodel(scene, h.camera, await loadParts(scene, PUBLIC, [...WEAPON_FILES, 'props/gear']));
  wardrobe = new Wardrobe(scene, PUBLIC, true);
}, 60000);

const wear = async (who: string): Promise<void> => vm.wear(await wardrobe.want(who), wardrobe.skeleton!);
const node = (name: string): TransformNode => scene.getTransformNodeByName(name)!;
const drawnUnder = (n: TransformNode): Mesh[] => (n.getChildMeshes() as Mesh[]).filter((m) => m.isEnabled() && m.getTotalVertices() > 0 && !/sight(Pane|Clear)|^flash|laser/i.test(m.name));

/** Corners of a mesh as it stands now, in the space of `n`. */
function corners(m: Mesh, n: TransformNode): Float32Array {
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

/** A thing as cells of 2.5 mm: its skin, and what nothing from outside can reach. */
class Solid {
  private readonly lo: number[];
  private readonly n: [number, number, number];
  private readonly cell: Uint8Array;
  private static readonly SIZE = 0.0025;

  constructor(readonly on: TransformNode, meshes: Mesh[]) {
    const parts = meshes.map((m) => ({ p: corners(m, on), ix: m.getIndices()! })), lo = [9, 9, 9], hi = [-9, -9, -9], S = Solid.SIZE;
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

type Finger = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
const FINGERS: Finger[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

/** So far a grip may go into a thing (mm): skin gives way by as much, and the solver leaves it that. */
const SOFT = 3.5;

/** How one hand holds a thing: how far the end of every finger is from it, and how far the deepest of its corners is inside (mm). Cuffs may be pressed in. */
function held(side: 'R' | 'L', by: Solid): { far: Record<Finger, number>; deep: number } {
  const hand = drawnUnder(node(`vm_arm${side}`)).find((m) => /hand/.test(m.name))!, p = corners(hand, by.on), names = hand.skeleton!.bones.map((b) => b.name);
  const joint = hand.getVerticesData(VertexBuffer.MatricesIndicesKind)!, share = hand.getVerticesData(VertexBuffer.MatricesWeightsKind)!, far = Object.fromEntries(FINGERS.map((f) => [f, 99])) as Record<Finger, number>;
  let deep = 0;
  for (let i = 0; i < p.length / 3; i++) {
    const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    if (!/arm|twist/.test(names[joint[i * 4]!]!) && by.inside(x, y, z)) deep = Math.max(deep, by.distance(x, y, z) * 1000);
    for (let k = 0; k < 4; k++) if (share[i * 4 + k]! > 0.6 && i % 3 === 0) {
      const m = /^(\w+)_0[23]$/.exec(names[joint[i * 4 + k]!]!);
      if (m) far[m[1] as Finger] = Math.min(far[m[1] as Finger], by.distance(x, y, z) * 1000);
    }
  }
  return { far, deep };
}
const show = (h: { far: Record<Finger, number>; deep: number }): string => `${FINGERS.map((f) => `${f} ${h.far[f].toFixed(0)}`).join(', ')} mm away, ${h.deep.toFixed(1)} mm inside`;

/** One of everybody who has the same kind of hands. */
const KINDS = [...new Map(Object.entries(WEAR).map(([who, w]) => [`${w.hand}${w.slim ? ' slim' : ''}`, who]))];

describe('hands for everybody', () => {
  it('everybody who can be played has hands and sleeves, just those their colours were painted for', () => {
    const people = Object.keys(PEOPLE).flatMap(crewOf), painted = JSON.parse(readFileSync(`${ROOT}blender/hands/people.json`, 'utf8')) as Record<string, { hand: string; slim?: boolean; sleeve?: string | null }>;
    expect(Object.keys(WEAR).sort()).toEqual([...people].sort());
    for (const who of people) {
      const w = WEAR[who]!, p = painted[who]!;
      expect({ hand: w.hand, slim: !!w.slim, sleeve: w.sleeve }, who).toEqual({ hand: p.hand, slim: !!p.slim, sleeve: p.sleeve ?? null });
      for (const f of [`${w.hand}_hand.glb`, `${w.sleeve ?? `${w.hand}_arm`}.glb`, `tone/${who}_hand.webp`, `tone/${who}_arm.webp`]) expect(existsSync(`${PUBLIC}assets/hands/${f}`), `${who}: ${f}`).toBe(true);
    }
  });

  it('every kind of hand knows how to hold every weapon and every item', () => {
    for (const [kind, { grips }] of Object.entries(file.hands)) {
      for (const d of Object.values(WEAPONS)) {
        const g = grips[d.id]!, under = d.slots.includes('underbarrel') ? Object.values(ATTACHMENTS).filter((a) => a.slot === 'underbarrel' && a.classes.includes(d.class)).map((a) => a.id) : [];
        for (const way of ['right', 'left', d.perShellReload ? 'shell' : 'mag', ...under]) expect(g[way], `${kind}: ${d.id} ${way}`).toBeTruthy();
        // the first finger has three places
        for (const at of ['rest', 'ready', 'fire'] as const) expect(g.right![at], `${kind}: ${d.id} trigger`).toHaveLength(4);
      }
      for (const id of GEAR_WIRE) expect(grips[id]?.right, `${kind}: ${id}`).toBeTruthy();
    }
  });
});

describe('hands on a weapon', () => {
  it.each(Object.keys(WEAPONS))('%s: closed round it and not inside, whoever holds it', async (id) => {
    const report: string[] = [], base = WEAPONS[id]!, unders = [undefined, ...(base.slots.includes('underbarrel') ? ['vgrip', 'agrip'] : [])];
    for (const under of unders) {
      const loadout = { underbarrel: under } as Loadout, def = applyAttachments(base, loadout);
      let solid: Solid | null = null;
      for (const [kind, who] of KINDS) {
        await wear(who);
        vm.setWeapon(id, loadout, def);
        for (let i = 0; i < 40; i++) vm.update(STILL, GREY);
        solid ??= new Solid(node('vm_gun'), drawnUnder(node('vm_gun')));
        const R = held('R', solid), L = held('L', solid), say = `${kind} ${under ?? ''}`;
        // the first finger lies along the weapon while nobody aims
        for (const f of ['thumb', 'middle', 'ring', 'pinky'] as const) if (R.far[f] > 5) report.push(`${say} right: ${show(R)}`);
        if (['thumb', 'index', 'middle', 'ring'].filter((f) => L.far[f as Finger] <= 5).length < 3) report.push(`${say} left: ${show(L)}`);
        if (R.deep > SOFT) report.push(`${say} right: ${show(R)}`);
        if (L.deep > SOFT) report.push(`${say} left: ${show(L)}`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);

  it.each(Object.values(WEAPONS).filter((d) => !d.perShellReload).map((d) => d.id))('%s: the left hand has the magazine when it is out', async (id) => {
    const report: string[] = [], def = WEAPONS[id]!;
    let solid: Solid | null = null;
    for (const [kind, who] of KINDS) {
      await wear(who);
      vm.setWeapon(id, {}, def);
      for (let r = 0; r < 0.36; r += 0.01) vm.update({ ...STILL, reloading: true, reloadT: r }, GREY);
      solid ??= new Solid(node('vm_mag'), drawnUnder(node('vm_mag')));
      const L = held('L', solid);
      if (L.far.thumb > 5 || ['index', 'middle', 'ring'].filter((f) => L.far[f as Finger] <= 5).length < 2 || L.deep > SOFT) report.push(`${kind}: ${show(L)}`);
    }
    expect(report).toEqual([]);
  }, 60000);
});

/** How far a wrist is bent (degrees) while the hand is in the picture; 0 when nobody sees it. */
function bent(side: 'R' | 'L'): number {
  const hand = drawnUnder(node(`vm_arm${side}`)).find((m) => /hand/.test(m.name));
  if (!hand) return 0;
  hand.skeleton!.prepare(true);
  const joint = (n: string): Matrix => hand.skeleton!.bones.find((b) => b.name === n)!.getFinalMatrix(), h = joint('hand'), way = h.getTranslation().subtract(joint('lowerarm').getTranslation()).normalize();
  const eye = Vector3.TransformCoordinates(h.getTranslation(), hand.computeWorldMatrix(true).multiply(Matrix.Invert(scene.activeCamera!.computeWorldMatrix(true)))), tan = STILL.tan * 1.15;
  if (eye.z < 0.04 || Math.abs(eye.y / eye.z) > tan || Math.abs(eye.x / eye.z) > (tan * 1280) / 720) return 0;
  return Math.acos(Math.min(1, Vector3.Dot(way, new Vector3(h.m[8]!, h.m[9]!, h.m[10]!).normalize()))) / DEG;
}

describe('wrists', () => {
  /** As far as a wrist bends without looking broken. */
  const MOST = 62;
  const doing: Record<string, (t: number) => Partial<ViewState>> = {
    'at the hip': () => ({}),
    aiming: (t) => ({ ads: Math.min(1, t * 5) }),
    'aiming up': () => ({ ads: 1, pitch: -1.2 }),
    sprinting: () => ({ sprinting: true, vel: [0, 0, 7.7] }),
    'before a wall': () => ({ blocked: 0.8 }),
    'taking it up': (t) => ({ equipT: Math.max(0, 1 - t / 0.45) }),
    reloading: (t) => ({ reloading: true, reloadT: Math.min(1, t) }),
  };
  it.each(Object.keys(WEAPONS))('%s: bent no further than a wrist goes, whatever one does', async (id) => {
    const report: string[] = [];
    for (const who of ['fcig_0', 'pmpd_0']) {
      await wear(who);
      vm.setWeapon(id, {}, WEAPONS[id]!);
      for (const [what, state] of Object.entries(doing)) {
        for (let i = 0; i < 40; i++) vm.update(STILL, GREY);
        const most = { R: 0, L: 0 };
        for (let t = 0; t < 1; t += 1 / 60) {
          vm.update({ ...STILL, ...state(t) }, GREY);
          for (const side of ['R', 'L'] as const) most[side] = Math.max(most[side], bent(side));
        }
        for (const side of ['R', 'L'] as const) if (most[side] > MOST) report.push(`${who} ${what} ${side}: ${most[side].toFixed(0)}°`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);
});

describe('hands on what one carries', () => {
  it.each([...GEAR_WIRE])('%s', async (id: GearId) => {
    const report: string[] = [];
    vm.setWeapon('kv7', {}, WEAPONS.kv7!);
    let solid: Solid | null = null;
    for (const [kind, who] of KINDS) {
      await wear(who);
      const phase = id === 'frag' || id === 'smoke' || id === 'flash' ? 'ready' : 'use';
      for (let i = 0; i < 40; i++) vm.update({ ...STILL, hold: { item: id, phase, t: phase === 'ready' ? 1 : 0.03 } }, GREY);
      solid ??= new Solid(node('vm_thing'), drawnUnder(node('vm_thing')));
      const R = held('R', solid), closed = FINGERS.filter((f) => R.far[f] <= 5).length;
      if (closed < 3 || R.deep > SOFT) report.push(`${kind} right: ${show(R)}`);
      if (id === 'plate' || id === 'medkit' || id === 'firstaid') {
        const L = held('L', solid);
        if (FINGERS.filter((f) => L.far[f] <= 5).length < 3 || L.deep > SOFT) report.push(`${kind} left: ${show(L)}`);
      }
    }
    expect(report).toEqual([]);
  }, 60000);
});
