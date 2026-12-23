import {
  Color3,
  Color4,
  LoadAssetContainerAsync,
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
import { limitLights } from './lightLimit';
import { loadSkinned, type SkinnedSource } from './skinning';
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
  bolt: BakedPart[];
  points: Record<string, Vector3>;
}

export interface Templates {
  weapons: Map<string, WeaponTemplate>;
  attachments: Map<string, WeaponTemplate>;
  arms: { R: BakedPart[]; L: BakedPart[] };
  props: Map<string, BakedPart[]>;
  /** skinned operator (body, clothing, gear, animation clips) */
  skinned: SkinnedSource;
  materials: Map<string, PBRMaterial>;
}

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

export async function loadTemplates(scene: Scene, base: string, onProgress: (f: number, label: string) => void): Promise<Templates> {
  MeshoptCompression.Configuration = { decoder: { url: `${base}vendor/meshopt_decoder.js` } };
  const materials = new Map<string, PBRMaterial>();
  const files = ['weapons/w_kv7', 'weapons/w_vx9', 'weapons/w_m12', 'weapons/w_lr50', 'weapons/w_sr3', 'weapons/w_p9', 'weapons/a_reddot', 'weapons/a_holo', 'weapons/a_ranger', 'weapons/a_comp', 'weapons/a_suppressor', 'weapons/a_flash', 'weapons/a_vgrip', 'weapons/a_agrip', 'weapons/a_laser', 'weapons/a_extmag', 'weapons/a_fastmag', 'weapons/arms', 'props/props', 'props/props_ext', 'props/gear'];
  const skinnedP = loadSkinned(scene, `${base}assets/characters/operator_ubc.glb`);
  const tpl = { weapons: new Map(), attachments: new Map(), arms: { R: [], L: [] }, props: new Map(), materials } as unknown as Templates;
  let done = 0;
  const results = await Promise.all(
    files.map(async (f) => {
      // packing merges equal meshes; as instances they would be left out below and stay in the scene
      const c = await LoadAssetContainerAsync(`${base}assets/${f}.glb`, scene, { pluginOptions: { gltf: { createInstances: false } } });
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
    if (name.startsWith('w_') || name.startsWith('a_')) {
      const assetRoot = findNode(root, name) ?? root;
      const points: Record<string, Vector3> = {};
      for (const d of assetRoot.getDescendants(false)) {
        if (!(d instanceof Mesh) || d.getTotalVertices() === 0) {
          const nm = cleanName(d.name);
          if (!nm.startsWith('w_') && !nm.startsWith('a_') && nm !== 'mag' && nm !== 'bolt') points[nm] = absPos(d);
        }
      }
      const magNode = findNode(assetRoot, 'mag');
      const boltNode = findNode(assetRoot, 'bolt');
      const magMeshes = magNode ? (magNode instanceof Mesh && magNode.getTotalVertices() > 0 ? [magNode, ...meshesUnder(magNode)] : meshesUnder(magNode)) : [];
      const boltMeshes = boltNode ? (boltNode instanceof Mesh && boltNode.getTotalVertices() > 0 ? [boltNode, ...meshesUnder(boltNode)] : meshesUnder(boltNode)) : [];
      const special = new Set<AbstractMesh>([...magMeshes, ...boltMeshes]);
      const bodyMeshes = meshesUnder(assetRoot).filter((m) => !special.has(m));
      const all = [...bodyMeshes, ...magMeshes, ...boltMeshes];
      all.forEach(bake);
      const t: WeaponTemplate = {
        id: name.slice(2),
        body: mergeByMaterial(bodyMeshes, name),
        mag: mergeByMaterial(magMeshes, name + '_mag'),
        bolt: mergeByMaterial(boltMeshes, name + '_bolt'),
        points,
      };
      if (magNode) t.points.mag = absPos(magNode);
      (name.startsWith('w_') ? tpl.weapons : tpl.attachments).set(t.id, t);
    } else if (name === 'arms') {
      for (const side of ['R', 'L'] as const) {
        const n = findNode(root, `arm_${side}`);
        if (!n) continue;
        const ms = n instanceof Mesh && n.getTotalVertices() > 0 ? [n, ...meshesUnder(n)] : meshesUnder(n);
        ms.forEach(bake);
        tpl.arms[side] = mergeByMaterial(ms, `arm_${side}`);
      }
    } else if (name === 'props' || name === 'props_ext' || name === 'gear') {
      const assetRoots = root.getDescendants(false).filter((d) => cleanName(d.name).startsWith('p_') && !(d instanceof Mesh));
      for (const ar of assetRoots) {
        const ms = meshesUnder(ar);
        ms.forEach(bake);
        // vertex colours carry an alpha channel that must not make the meshes see-through
        if (name === 'gear') for (const m of ms) m.hasVertexAlpha = false;
        tpl.props.set(cleanName(ar.name).slice(2), mergeByMaterial(ms, cleanName(ar.name)));
      }
    }
    // drop now-empty transform nodes
    for (const tn of c.transformNodes) if (tn.getChildren().length === 0) tn.dispose();
  }
  tpl.skinned = await skinnedP;
  onProgress(1, 'operator');
  return tpl;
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
