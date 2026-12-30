import {
  Color3,
  Color4,
  Matrix,
  MeshoptCompression,
  Mesh,
  PBRMaterial,
  TransformNode,
  Vector3,
  VertexBuffer,
  type AbstractMesh,
  type Material,
  type Node,
  type Scene,
} from './babylon';
import { loadModel } from './models';
import { paintable } from './paint';
import { limitLights } from './lightLimit';
import { IRONS, SIGHTS } from './sightLine';
import { bakeOwn } from './winding';

export const HIDDEN_Y = -5000;

/** Mesh baked into its asset-root space (mirror from the glTF RH->LH conversion removed). */
export interface BakedPart {
  mesh: Mesh;
  mat: string;
}

export interface WeaponTemplate {
  id: string;
  body: BakedPart[];
  mag: BakedPart[];
  /** Its magazine drawn out, for more rounds. */
  longMag: BakedPart[];
  /** Both without the cartridge on top. */
  spent: BakedPart[];
  longSpent: BakedPart[];
  /** One shell, lying along z round the origin, its rim behind. */
  shell: BakedPart[];
  bolt: BakedPart[];
  /** Turns about `points.trigger`. */
  trigger: BakedPart[];
  /** What is pulled to load the first round, where the bolt has no handle of its own. */
  charge: BakedPart[];
  barrel: BakedPart[];
  /** The muzzle device it comes with; taken off when another one is mounted. */
  tip: BakedPart[];
  /** Weapons: their own sights as they stand without an optic … */
  irons: BakedPart[];
  /** … and with one: folded down, where they can be. */
  folded: BakedPart[];
  /** Other barrels: how much longer they are, and what is different with them. */
  other: Partial<Record<'long' | 'short', { by: number; barrel: BakedPart[]; irons: BakedPart[]; folded: BakedPart[] }>>;
  /** The whole weapon with few triangles, for whoever sees it in somebody else's hands. */
  far: BakedPart[];
  /** The pane one looks through: an optic's, or that of the scope a weapon always wears. */
  lens: BakedPart | null;
  points: Record<string, Vector3>;
}

/** Something for the hands that is worked on there: a grenade, a jar, a box that opens (blender/lib/thing.py). */
export interface ItemTemplate {
  id: string;
  /** What is all one piece with it (`body`) and what moves, each about its own origin. */
  parts: Map<string, BakedPart[]>;
  /** Where the origin of every part is, and the places on it that have a name (m, from the middle of the thing). */
  points: Record<string, Vector3>;
}

export interface Templates {
  weapons: Map<string, WeaponTemplate>;
  attachments: Map<string, WeaponTemplate>;
  items: Map<string, ItemTemplate>;
  /** Things that stand or lie somewhere; items are among them, all their parts in one. */
  props: Map<string, BakedPart[]>;
  materials: Map<string, PBRMaterial>;
}

/** Everything of a weapon or an attachment that can come into the player's hands. */
export const partsOf = (t: WeaponTemplate): BakedPart[] => [
  ...t.body, ...t.mag, ...t.longMag, ...t.spent, ...t.longSpent, ...t.shell, ...t.bolt, ...t.trigger, ...t.charge, ...t.barrel, ...t.tip, ...t.irons, ...t.folded,
  ...Object.values(t.other).flatMap((o) => [...o.barrel, ...o.irons, ...o.folded]),
  ...(t.lens ? [t.lens] : []),
];

function matName(m: Material | null): string {
  return (m?.name ?? 'none').replace(/^mat_/, '').replace(/\.\d+$/, '');
}

function cleanName(n: string): string {
  return n.replace(/\.\d+$/, '').replace(/_primitive\d+$/, '');
}

/** Bakes a loaded mesh into world space and detaches it. */
function bake(m: Mesh): Mesh {
  const wm = m.computeWorldMatrix(true).clone();
  m.parent = null;
  m.rotationQuaternion = null;
  m.position.setAll(0);
  m.rotation.setAll(0);
  m.scaling.setAll(1);
  m.makeGeometryUnique();
  bakeOwn(m, wm);
  m.computeWorldMatrix(true);
  m.refreshBoundingInfo();
  return m;
}

/** Puts a model that is only ever drawn as copies out of sight. */
function hide(m: Mesh): void {
  m.position.y = HIDDEN_Y;
  m.isPickable = false;
  m.receiveShadows = true;
  // its bounds have to go along, also when its geometry is changed later (so no doNotSyncBoundingInfo
  // here): left where the model was built, in the middle of the map, every one of these would count as
  // in view and cost a draw call of its own
  m.computeWorldMatrix(true);
}

/** Lets every copy of a mesh have a colour of its own. */
export function tintCopies(m: Mesh): Mesh {
  if (!m.instancedBuffers?.color) {
    m.registerInstancedBuffer('color', 4);
    m.instancedBuffers.color = new Color4(1, 1, 1, 1);
  }
  return m;
}

function meshesUnder(n: Node): Mesh[] {
  return n.getChildMeshes(false).filter((c): c is Mesh => c instanceof Mesh && c.getTotalVertices() > 0);
}

function findNode(root: Node, name: string): Node | null {
  if (cleanName(root.name) === name) return root;
  for (const c of root.getDescendants(false)) if (cleanName(c.name) === name) return c;
  return null;
}

function absPos(n: Node): Vector3 {
  (n as TransformNode).computeWorldMatrix(true);
  return (n as TransformNode).getAbsolutePosition().clone();
}

/** Merge baked parts per material slot (keeps draw calls low). */
function mergeByMaterial(parts: Mesh[], name: string): BakedPart[] {
  const groups = new Map<string, Mesh[]>();
  for (const p of parts) {
    const k = matName(p.material);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(p);
  }
  const out: BakedPart[] = [];
  for (const [k, list] of groups) {
    const merged = list.length === 1 ? list[0]! : Mesh.MergeMeshes(list, true, true, undefined, false, false)!;
    merged.name = `${name}_${k}`;
    hide(merged);
    out.push({ mesh: merged, mat: k });
  }
  return out;
}

/** The parts of a model that are more than its body, by the names of their nodes (blender/lib/gun.py). */
const GROUPS = ['mag', 'round', 'bolt', 'tip', 'barrel', 'trigger', 'charge', 'shell', 'far'] as const;

/** Takes a weapon or an attachment apart: what moves on its own, what one looks through, the points things are held and mounted by. */
function weaponTemplate(assetRoot: Node, name: string): WeaponTemplate {
  const points: Record<string, Vector3> = {};
  for (const d of assetRoot.getDescendants(false)) {
    if (!(d instanceof Mesh) || d.getTotalVertices() === 0) {
      const nm = cleanName(d.name);
      if (!nm.startsWith('w_') && !nm.startsWith('a_') && !(GROUPS as readonly string[]).includes(nm)) points[nm] = absPos(d);
    }
  }
  const nodes = GROUPS.map((g) => findNode(assetRoot, g)), special = new Set<AbstractMesh>(), own = {} as Record<(typeof GROUPS)[number], Mesh[]>;
  GROUPS.forEach((g, i) => {
    const n = nodes[i]!;
    own[g] = !n ? [] : n instanceof Mesh && n.getTotalVertices() > 0 ? [n, ...meshesUnder(n)] : meshesUnder(n);
    for (const m of own[g]) special.add(m);
    // what turns or is taken hold of. Before the meshes are taken off their nodes: a part may be a mesh itself
    if (n && (g === 'mag' || g === 'trigger' || g === 'charge')) points[g] = absPos(n);
  });
  const all = meshesUnder(assetRoot), lens = all.filter((m) => matName(m.material) === 'lens'), body = all.filter((m) => !special.has(m) && !lens.includes(m));
  all.forEach(bake);
  // the magazine as it is mostly seen has its cartridge in one piece with it
  const copy = (m: Mesh): Mesh => {
    const c = m.clone(m.name, null, true, false) as Mesh;
    c.makeGeometryUnique();
    return c;
  };
  const spent = own.round.length ? mergeByMaterial(own.mag.map(copy), `${name}_spent`) : [];
  own.mag.push(...own.round.splice(0));
  const parts = Object.fromEntries(GROUPS.map((g) => [g, mergeByMaterial(own[g], `${name}_${g}`)])) as Record<(typeof GROUPS)[number], BakedPart[]>;
  return { id: name.slice(2), body: mergeByMaterial(body, name), ...parts, spent, longMag: [], longSpent: [], irons: [], folded: [], other: {}, lens: mergeByMaterial(lens, name)[0] ?? null, points };
}

/** Takes a thing for the hands apart: nodes `<thing>__<part>`, and empty ones `<thing>__at_<place>`. */
function itemTemplate(root: Node, id: string): ItemTemplate {
  const it: ItemTemplate = { id, parts: new Map(), points: {} }, groups = new Map<string, Mesh[]>();
  for (const n of root.getDescendants(false)) {
    const [thing, name] = cleanName(n.name).split('__');
    if (thing !== id || !name || name.endsWith('_mesh')) continue;
    // (a part of several materials comes as a node with a piece for each, of the same name: the node has them all)
    if (groups.has(name)) continue;
    it.points[name.replace(/^at_/, '')] = absPos(n);
    if (!name.startsWith('at_')) groups.set(name, n instanceof Mesh && n.getTotalVertices() > 0 ? [n, ...meshesUnder(n)] : meshesUnder(n));
  }
  for (const [name, ms] of groups) {
    const p = it.points[name]!, back = Matrix.Translation(-p.x, -p.y, -p.z);
    for (const m of ms) bake(m).bakeTransformIntoVertices(back);
    it.parts.set(name, mergeByMaterial(ms, `${id}_${name}`));
  }
  return it;
}

/** The whole of it in one piece, as it lies around or is carried by others. */
function inOne(it: ItemTemplate): BakedPart[] {
  return mergeByMaterial(
    [...it.parts].flatMap(([name, parts]) => parts.map(({ mesh }) => {
      const m = mesh.clone(mesh.name, null, true, false) as Mesh, p = it.points[name]!;
      m.makeGeometryUnique();
      m.position.setAll(0);
      m.bakeTransformIntoVertices(Matrix.Translation(p.x, p.y, p.z));
      return m;
    })),
    it.id,
  );
}

/** Copies parts of the kit on to the places where they stand on a weapon. */
function mounted(list: { part: WeaponTemplate; at: Vector3 }[], name: string): BakedPart[] {
  return mergeByMaterial(
    list.flatMap(({ part, at }) => part.body.map(({ mesh }) => {
      const m = mesh.clone(mesh.name, null, true, false) as Mesh;
      m.makeGeometryUnique();
      m.position.setAll(0);
      m.bakeTransformIntoVertices(Matrix.Translation(at.x, at.y, at.z));
      return m;
    })),
    name,
  );
}

/** Longer magazines are the weapon's own with a longer middle; `mag_end` is where a loop to pull at goes. */
function fitMagazines(tpl: Templates): void {
  for (const t of tpl.weapons.values()) {
    const all = t.mag.map((p) => p.mesh.getVerticesData(VertexBuffer.PositionKind)!);
    let top = -Infinity, low = Infinity;
    for (const v of all) for (let i = 1; i < v.length; i += 3) (top = Math.max(top, v[i]!)), (low = Math.min(low, v[i]!));
    const L = top - low;
    if (!(L > 0)) continue;
    // the middle of a slice between two depths (0 top, 1 bottom)
    const slice = (a: number, b: number): Vector3 => {
      const lo = new Vector3(9, 9, 9), hi = new Vector3(-9, -9, -9), v3 = new Vector3();
      for (const v of all) for (let i = 0; i < v.length; i += 3) {
        const d = (top - v[i + 1]!) / L;
        if (d < a || d > b) continue;
        v3.set(v[i]!, v[i + 1]!, v[i + 2]!);
        lo.minimizeInPlace(v3);
        hi.maximizeInPlace(v3);
      }
      return lo.addInPlace(hi).scaleInPlace(0.5);
    };
    const end = slice(0.9, 1), way = end.subtract(slice(0.3, 0.7)), more = Math.max(0.34 * L, 0.022);
    // short box magazines go straight down
    if (L < 0.08) way.set(0, -1, 0);
    way.normalize().scaleInPlace(more);
    t.points.mag_end = new Vector3(end.x, low, end.z);
    const long = (p: BakedPart): BakedPart => {
      const m = p.mesh.clone(`${p.mesh.name}_long`, null, true, false) as Mesh;
      m.makeGeometryUnique();
      const v = Float32Array.from(m.getVerticesData(VertexBuffer.PositionKind)!);
      for (let i = 0; i < v.length; i += 3) {
        const k = Math.max(0, Math.min(1, ((top - v[i + 1]!) / L - 0.35) / 0.45));
        v[i] = v[i]! + way.x * k;
        v[i + 1] = v[i + 1]! + way.y * k;
        v[i + 2] = v[i + 2]! + way.z * k;
      }
      m.setVerticesData(VertexBuffer.PositionKind, v, false, 3);
      hide(m);
      return { mesh: m, mat: p.mat };
    };
    t.longMag = t.mag.map(long);
    t.longSpent = t.spent.map(long);
  }
}

/**
 * The same barrel longer and shorter: the plain stretch of it between two marks gives way, all beyond goes along. Marks and
 * lengths come with the model (blender/lib/gun.py, `barrel`).
 */
function fitBarrels(tpl: Templates): void {
  for (const t of tpl.weapons.values()) {
    const { barrel_a: a, barrel_b: b, barrel_long, barrel_short } = t.points;
    if (!a || !b || !t.barrel.length) continue;
    for (const [kind, to] of [['long', barrel_long], ['short', barrel_short]] as const) {
      if (!to) continue;
      const by = to.z - b.z;
      const barrel = t.barrel.map((p) => {
        const m = p.mesh.clone(`${p.mesh.name}_${kind}`, null, true, false) as Mesh;
        m.makeGeometryUnique();
        const v = Float32Array.from(m.getVerticesData(VertexBuffer.PositionKind)!);
        for (let i = 2; i < v.length; i += 3) v[i]! += by * Math.max(0, Math.min(1, (v[i]! - a.z) / (b.z - a.z)));
        m.setVerticesData(VertexBuffer.PositionKind, v, false, 3);
        hide(m);
        return { mesh: m, mat: p.mat };
      });
      t.other[kind] = { by, barrel, irons: [], folded: [] };
    }
  }
}

/** Gives every weapon its own sights, standing and folded, and the point the eye looks through. */
function fitIrons(tpl: Templates): void {
  for (const t of tpl.weapons.values()) {
    const irons = IRONS[t.id], kit = tpl.attachments;
    if (!irons) continue;
    const set = [{ name: irons.rear, at: t.points.iron_rear! }, ...(irons.front ? [{ name: irons.front, at: t.points.iron_front! }] : [])];
    // what stands on the barrel goes along with a longer one
    const stands = (kind: string, folded: boolean, by = 0) => mounted(set.map((s, i) => ({ part: (folded ? kit.get(`${s.name}_dn`) : undefined) ?? kit.get(s.name)!, at: i && by ? s.at.add(new Vector3(0, 0, by)) : s.at })), `w_${t.id}_${kind}`);
    const folds = set.some((s) => kit.has(`${s.name}_dn`));
    t.irons = stands('irons', false);
    // what cannot be folded down looks the same with an optic: the same meshes. A slide has room for one of both, and a scope makes way for another one
    t.folded = irons.slide || SIGHTS[irons.rear]?.mark ? [] : folds ? stands('folded', true) : t.irons;
    const onBarrel = !!irons.front && !!t.points.barrel_b && t.points.iron_front!.z > t.points.barrel_b.z;
    for (const [kind, o] of Object.entries(t.other)) {
      o.irons = onBarrel ? stands(`irons_${kind}`, false, o.by) : t.irons;
      o.folded = !onBarrel ? t.folded : folds ? stands(`folded_${kind}`, true, o.by) : o.irons;
    }
    const rear = kit.get(irons.rear)!;
    t.lens = rear.lens;
    t.points.sight = set[0]!.at.add(rear.points.sight!);
    if (set[1]) t.points.sight_front = set[1].at.add(kit.get(set[1].name)!.points.sight!);
  }
}

/** Everything that can be in somebody's hands. */
export const WEAPON_FILES = ['w_kv7', 'w_vx9', 'w_m12', 'w_lr50', 'w_sr3', 'w_p9', 'kit', 'optics', 'optics2', 'lamp', 'blades'].map((n) => `weapons/${n}`);
export const ITEM_FILES = ['weapons/items', 'weapons/torch', 'weapons/bags', 'weapons/rope'];
const PROP_FILES = ['props/props', 'props/props_ext', 'props/charge', 'props/flag', 'props/crane', 'props/controls'];
/** What only one map shows comes with that map. */
const MAP_FILES: Record<string, string[]> = { deepwater: ['props/rig'], high_stakes: ['props/casino'], sunfall: ['props/lagoon'], cold_storage: ['props/polar'], last_train: ['props/metro'], final_cut: ['props/studio'], paper_wings: ['props/wings', 'props/studio'], skyhook: ['props/skyhook', 'props/casino'], meridian_island: ['props/royale'], '+night': ['props/night'], '+salvage': ['props/salvage'] };

/** Loads models and takes them apart; the operator is loaded on its own (skinning.ts). */
export async function loadParts(scene: Scene, base: string, files: string[], onProgress: (f: number, label: string) => void = () => {}): Promise<Templates> {
  const materials = new Map<string, PBRMaterial>();
  const tpl: Templates = { weapons: new Map(), attachments: new Map(), items: new Map(), props: new Map(), materials };
  let done = 0;
  const results = await Promise.all(
    files.map(async (f) => {
      // packing merges equal meshes; as instances they would be left out below and stay in the scene
      const c = await loadModel(`${base}assets/${f}.glb`, scene, false);
      onProgress(++done / (files.length + 1), f.split('/')[1]!);
      return { f, c };
    }),
  );
  for (const { f, c } of results) {
    c.addAllToScene();
    for (const m of [...c.materials]) {
      if (m instanceof PBRMaterial) {
        m.usePhysicalLightFalloff = false;
        limitLights(m, 4);
        paintable(m);
        // worn edges narrower than a pixel would glitter along their whole length
        m.enableSpecularAntiAliasing = f.startsWith('weapons/');
        const k = matName(m);
        const prev = materials.get(k);
        if (!prev) materials.set(k, m);
        else if (prev !== m && m.albedoTexture && prev.albedoTexture) {
          // Same textured material embedded in several files (e.g. a rifle and its attachments
          // from one source model): share one instance so the textures exist once on the GPU.
          for (const mesh of c.meshes) if (mesh.material === m) mesh.material = prev;
          m.dispose(true, true);
        }
      }
    }
    const root = c.rootNodes[0]!;
    const name = f.split('/')[1]!;
    root.computeWorldMatrix(true);
    if (name.startsWith('w_')) {
      const t = weaponTemplate(findNode(root, name) ?? root, name);
      tpl.weapons.set(t.id, t);
    } else if (name === 'blades') {
      for (const d of root.getDescendants(false).filter((n) => /^w_/.test(n.name) && !(n instanceof Mesh))) {
        const t = weaponTemplate(d, cleanName(d.name));
        tpl.weapons.set(t.id, t);
      }
    } else if (/^(kit|optics2?|lamp)$/.test(name)) {
      // sights, muzzle devices, grips and lasers, one node each
      for (const d of root.getDescendants(false).filter((n) => /^a_/.test(n.name) && !(n instanceof Mesh))) {
        const t = weaponTemplate(d, cleanName(d.name));
        tpl.attachments.set(t.id, t);
      }
    } else {
      for (const ar of root.getDescendants(false).filter((d) => cleanName(d.name).startsWith('p_') && !(d instanceof Mesh))) {
        const id = cleanName(ar.name).slice(2);
        if (ITEM_FILES.includes(f)) {
          const it = itemTemplate(ar, id);
          tpl.items.set(id, it);
          tpl.props.set(id, inOne(it));
          continue;
        }
        const ms = meshesUnder(ar);
        ms.forEach(bake);
        tpl.props.set(id, mergeByMaterial(ms, cleanName(ar.name)));
      }
    }
    // drop now-empty transform nodes
    for (const tn of c.transformNodes) if (tn.getChildren().length === 0) tn.dispose();
  }
  // blades are carried and held like the other weapons, only that they come together in one file
  fitBarrels(tpl);
  fitIrons(tpl);
  fitMagazines(tpl);
  return tpl;
}

export function loadTemplates(scene: Scene, base: string, onProgress: (f: number, label: string) => void): Promise<Templates> {
  MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } };
  return loadParts(scene, base, [...WEAPON_FILES, ...ITEM_FILES, ...PROP_FILES], onProgress);
}

/** Models of this map alone, added to the others once. */
export async function loadMapParts(scene: Scene, base: string, map: string, tpl: Templates): Promise<void> {
  const files = MAP_FILES[map];
  if (!files) return;
  delete MAP_FILES[map];
  try {
    for (const [id, parts] of (await loadParts(scene, base, files)).props) tpl.props.set(id, parts);
  } catch (e) {
    MAP_FILES[map] = files;
    throw e;
  }
}

/** sRGB hex -> linear Color3 */
export function linColor(hex: string): Color3 {
  return Color3.FromHexString(hex).toLinearSpace();
}

/** Fill a mesh's vertex colors with one colour (used to bake material slots into one material). */
export function paintVertices(m: Mesh, c: Color3, a = 1): void {
  const n = m.getTotalVertices();
  const cols = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    cols[i * 4] = c.r;
    cols[i * 4 + 1] = c.g;
    cols[i * 4 + 2] = c.b;
    cols[i * 4 + 3] = a;
  }
  m.setVerticesData(VertexBuffer.ColorKind, cols, false, 4);
}
