import { LoadAssetContainerAsync, Quaternion, Vector3, type Mesh, type PBRMaterial, type Scene, type Skeleton, type TransformNode } from './babylon';

/**
 * Loader for the skinned operator (operator_ubc.glb: Quaternius Universal Base Character body,
 * Universal Animation Library clips, project gear; see blender/importers/operator_ubc.py).
 *
 * The client does not use Babylon animation groups for characters. Every clip is sampled once
 * at load time into flat arrays (local rotation per bone and frame, plus translation where a clip
 * moves a bone), and each character blends those samples itself every frame. That keeps the
 * per-character cost to a few hundred quaternion operations, and leaves room for the parts
 * a shooter needs on top of a clip: aim pitch/yaw through the spine, legs turned toward the
 * movement direction, and both hands on the weapon (two-bone IK).
 */

export const CLIP_FPS = 30;

export interface SkinClip {
  name: string;
  /** seconds */
  dur: number;
  /** samples (first and last are the clip's first and last frame) */
  n: number;
  /** per bone: n * 4 floats (x, y, z, w), or null when the clip leaves the bone at rest */
  rot: (Float32Array | null)[];
  /** per bone: n * 3 floats, or null */
  pos: (Float32Array | null)[];
}

export interface NodeTRS {
  pos: Vector3;
  rot: Quaternion;
  scale: Vector3;
}

export interface SkinnedSource {
  /** template skeleton (not in the scene); every character clones it */
  skeleton: Skeleton;
  names: string[];
  index: Map<string, number>;
  /** parent bone index, -1 for the root */
  parent: Int16Array;
  restPos: Vector3[];
  restRot: Quaternion[];
  /** transforms from the glTF root down to the node the skinned meshes hang from */
  chain: NodeTRS[];
  /** template meshes by glTF node name: body, kit_base, v_* gear variants */
  meshes: Map<string, Mesh>;
  skinMat: PBRMaterial | null;
  clips: Map<string, SkinClip>;
}

function trs(n: TransformNode): NodeTRS {
  return {
    pos: n.position.clone(),
    rot: n.rotationQuaternion ? n.rotationQuaternion.clone() : Quaternion.FromEulerVector(n.rotation),
    scale: n.scaling.clone(),
  };
}

export async function loadSkinned(scene: Scene, url: string): Promise<SkinnedSource> {
  const c = await LoadAssetContainerAsync(url, scene);
  const sk = c.skeletons[0];
  if (!sk) throw new Error('operator_ubc: no skeleton');
  const bones = sk.bones;
  const names = bones.map((b) => b.name);
  const index = new Map(names.map((n, i) => [n, i]));
  const parent = new Int16Array(bones.length);
  const restPos: Vector3[] = [];
  const restRot: Quaternion[] = [];
  const nodeToBone = new Map<TransformNode, number>();
  bones.forEach((b, i) => {
    const p = b.getParent();
    parent[i] = p ? bones.indexOf(p) : -1;
    if (parent[i]! >= i) throw new Error('operator_ubc: bones are not parent-first');
    const node = b.getTransformNode();
    if (!node) throw new Error('operator_ubc: bone without node ' + b.name);
    nodeToBone.set(node, i);
    const t = trs(node);
    restPos.push(t.pos);
    restRot.push(t.rot);
  });
  // chain of transforms above the root bone (glTF __root__ handedness flip, armature node)
  const chain: NodeTRS[] = [];
  let up = bones[0]!.getTransformNode()!.parent as TransformNode | null;
  while (up) {
    chain.unshift(trs(up));
    up = up.parent as TransformNode | null;
  }

  const clips = new Map<string, SkinClip>();
  for (const g of c.animationGroups) {
    const fpsSrc = g.targetedAnimations[0]?.animation.framePerSecond ?? 60;
    const dur = Math.max(1 / CLIP_FPS, (g.to - g.from) / fpsSrc);
    const n = Math.max(2, Math.round(dur * CLIP_FPS) + 1);
    const clip: SkinClip = { name: g.name, dur, n, rot: names.map(() => null), pos: names.map(() => null) };
    for (const ta of g.targetedAnimations) {
      const bi = nodeToBone.get(ta.target as TransformNode);
      if (bi === undefined) continue;
      const a = ta.animation;
      const prop = a.targetProperty;
      if (prop === 'rotationQuaternion') {
        const out = new Float32Array(n * 4);
        let prev: Quaternion | null = null;
        for (let k = 0; k < n; k++) {
          const q = (a.evaluate(g.from + ((g.to - g.from) * k) / (n - 1)) as Quaternion).clone();
          // keep consecutive samples in one hemisphere so blending and lerping stay short-path
          if (prev && Quaternion.Dot(prev, q) < 0) q.scaleInPlace(-1);
          prev = q;
          out.set([q.x, q.y, q.z, q.w], k * 4);
        }
        clip.rot[bi] = out;
      } else if (prop === 'position') {
        const out = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) {
          const v = a.evaluate(g.from + ((g.to - g.from) * k) / (n - 1)) as Vector3;
          out.set([v.x, v.y, v.z], k * 3);
        }
        clip.pos[bi] = out;
      }
    }
    clips.set(g.name, clip);
  }
  for (const g of [...c.animationGroups]) g.dispose();

  const meshes = new Map<string, Mesh>();
  for (const m of c.meshes) if (m.getTotalVertices() > 0) meshes.set(m.name.replace(/\.\d+$/, ''), m as Mesh);
  const skinMat = (c.materials.find((m) => m.name === 'mat_skin') as PBRMaterial | undefined) ?? null;
  return { skeleton: sk, names, index, parent, restPos, restRot, chain, meshes, skinMat, clips };
}

/** Samples a clip at time t (seconds, wrapped when loop) and accumulates it with weight w. */
export function accumulateClip(src: SkinnedSource, clip: SkinClip, t: number, loop: boolean, w: number, rot: Float32Array, pos: Float32Array, posW: Float32Array): void {
  let u = t / clip.dur;
  u = loop ? u - Math.floor(u) : Math.min(1, Math.max(0, u));
  const f = u * (clip.n - 1);
  const i0 = Math.min(clip.n - 2, Math.floor(f));
  const a = f - i0;
  const nb = src.names.length;
  for (let b = 0; b < nb; b++) {
    const r = clip.rot[b];
    let x: number, y: number, z: number, ww: number;
    if (r) {
      const o0 = i0 * 4, o1 = o0 + 4;
      x = r[o0]! + (r[o1]! - r[o0]!) * a;
      y = r[o0 + 1]! + (r[o1 + 1]! - r[o0 + 1]!) * a;
      z = r[o0 + 2]! + (r[o1 + 2]! - r[o0 + 2]!) * a;
      ww = r[o0 + 3]! + (r[o1 + 3]! - r[o0 + 3]!) * a;
    } else {
      const q = src.restRot[b]!;
      x = q.x;
      y = q.y;
      z = q.z;
      ww = q.w;
    }
    const o = b * 4;
    // hemisphere alignment against what is already accumulated
    const d = rot[o]! * x + rot[o + 1]! * y + rot[o + 2]! * z + rot[o + 3]! * ww;
    const s = d < 0 ? -w : w;
    rot[o] += x * s;
    rot[o + 1] += y * s;
    rot[o + 2] += z * s;
    rot[o + 3] += ww * s;
    const p = clip.pos[b];
    if (p) {
      const o0 = i0 * 3, o1 = o0 + 3, q = b * 3;
      pos[q] += (p[o0]! + (p[o1]! - p[o0]!) * a) * w;
      pos[q + 1] += (p[o0 + 1]! + (p[o1 + 1]! - p[o0 + 1]!) * a) * w;
      pos[q + 2] += (p[o0 + 2]! + (p[o1 + 2]! - p[o0 + 2]!) * a) * w;
      posW[b] += w;
    }
  }
}
