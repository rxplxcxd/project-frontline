import { getUnpacked } from '../core/files';
import { PBRMaterial, Quaternion, Vector3, type AssetContainer, type Mesh, type Scene, type Skeleton, type TransformNode } from './babylon';
import { sharpen, unsharpen, type Fine } from './finePictures';
import { frame } from './frames';
import type { Held } from './grip';
import { loadModel } from './models';
import { buildFor, readMoves, type Build, type Moves } from './moves';
import type { QualityProfile } from './quality';

/**
 * The people of the game: three for each side, everyone with a body, clothes and a face of their own (made by blender/people out
 * of the figures of Microsoft Rocketbox, packed by tools/pack-people.mjs). They are fetched one by one when somebody is to be
 * seen, and go again when nobody shows them any more.
 */
/** How fine the pictures are of whoever one meets in a match: 0 stands for those that came with the model. */
export const metSide = (q: Pick<QualityProfile, 'weaponPics'>): number => (q.weaponPics > 1024 ? 1024 : 0);

export interface Place {
  pos: Vector3;
  rot: Quaternion;
  scale: Vector3;
}

/** Turns (four numbers per joint) and places of a pose, in the frame of the whole figure. */
export interface Pose {
  W: Quaternion[];
  WP: Vector3[];
}

/** One person, ready to be worn by any number of figures. Meshes, joints and materials are only copied from. */
export interface Body {
  key: string;
  names: string[];
  bone: Record<string, number>;
  /** The joint above, -1 for the first. Joints come after the ones above them. */
  parent: Int16Array;
  restPos: Vector3[];
  restRot: Quaternion[];
  /** The same turns in a row, for blending. */
  rest: Float32Array;
  /** Where the joints are at rest, in the frame of the whole figure. */
  still: Pose;
  /** Nodes above the first joint: the engine turns models from another hand. */
  chain: Place[];
  skeleton: Skeleton;
  /** All that is drawn from close by; hair and glasses have materials of their own. */
  near: { mesh: Mesh; part: 'body' | 'hair' | 'glass' }[];
  /** The body with a third of the triangles. */
  far: Mesh;
  materials: PBRMaterial[];
  build: Build;
  hands: Hands;
  /** To which arm a bone belongs, from the shoulder down: 0 none, 1 the right one, 2 the left one. */
  armOf: Uint8Array;
  /** Joints of both legs, and how long thigh and calf are. */
  legs: { thigh: number; calf: number; foot: number; a: number; b: number }[];
  /** Both hands round each weapon they have had to hold so far. */
  holds: Map<string, { l: Held; r: Held }>;
}

/** How the right hand holds what is not a weapon, measured on this very body. Round weapons both close in their own way (grip.ts). */
export interface Hands {
  /** Turns of its finger joints in a fist. */
  fist: Map<number, Quaternion>;
  /** Turn of the hand towards what it holds. */
  grip: Quaternion;
  /** Upper arm and forearm. */
  arm: { a: number; b: number };
}

/** Where all joints are when each has the turn L and the place P in the frame of the one above. */
export function poseOf(parent: ArrayLike<number>, L: readonly Quaternion[], P: readonly Vector3[]): Pose {
  const W: Quaternion[] = [], WP: Vector3[] = [];
  for (let i = 0; i < L.length; i++) {
    const p = parent[i]!;
    W.push(p < 0 ? L[i]!.clone() : W[p]!.multiply(L[i]!));
    WP.push(p < 0 ? P[i]!.clone() : WP[p]!.add(P[i]!.applyRotationQuaternion(W[p]!)));
  }
  return { W, WP };
}

export function handsOf(b: Pick<Body, 'parent' | 'restPos' | 'restRot' | 'bone' | 'names' | 'build'>): Hands {
  const { bone, names } = b, up = new Vector3(0, 1, 0);
  const L = b.restRot.map((q, i) => {
    const g = b.build.grip.get(i);
    return g ? new Quaternion(...g) : q.clone();
  });
  const held = poseOf(b.parent, L, b.restPos), rest = poseOf(b.parent, b.restRot, b.restPos), h = bone.hand_r!;
  // the right index finger lies along the frame: that is where the barrel points
  const barrel = held.WP[bone.index_03_r!]!.subtract(held.WP[bone.index_01_r!]!).normalize();
  return {
    fist: new Map(names.flatMap((n, i): [number, Quaternion][] => (/^(index|middle|ring|pinky|thumb)_\d+_r$/.test(n) ? [[i, L[i]!.clone()]] : []))),
    grip: Quaternion.Inverse(frame(barrel, up, new Quaternion())).multiply(held.W[h]!),
    arm: { a: Vector3.Distance(rest.WP[bone.upperarm_r!]!, rest.WP[bone.lowerarm_r!]!), b: Vector3.Distance(rest.WP[bone.lowerarm_r!]!, rest.WP[h]!) },
  };
}

const placeOf = (n: TransformNode): Place => ({ pos: n.position.clone(), rot: n.rotationQuaternion?.clone() ?? Quaternion.FromEulerVector(n.rotation), scale: n.scaling.clone() });

/** Takes a loaded model apart. */
export function bodyFrom(key: string, c: AssetContainer, moves: Moves): Body {
  const skeleton = c.skeletons[0], names = skeleton?.bones.map((b) => b.name) ?? [];
  if (!skeleton || names.join() !== moves.joints.join()) throw new Error(`${key}: its joints are not those of the movements`);
  const nodes = skeleton.bones.map((b) => b.getTransformNode()!), at = nodes.map(placeOf);
  const parent = Int16Array.from(skeleton.bones, (b) => {
    const p = b.getParent();
    return p ? skeleton.bones.indexOf(p) : -1;
  });
  const chain: Place[] = [];
  for (let up = nodes[0]!.parent as TransformNode | null; up; up = up.parent as TransformNode | null) chain.unshift(placeOf(up));
  const mesh = (n: string) => c.meshes.find((m) => m.getTotalVertices() > 0 && m.name.replace(/\.\d+$/, '') === n) as Mesh | undefined;
  const near = (['body', 'hair', 'glass'] as const).flatMap((part) => {
    const m = mesh(part);
    // strands are lit the way the head bulges under them, whichever side of their sheet one sees
    if (m && part === 'hair') (m.material as PBRMaterial).twoSidedLighting = false;
    return m ? [{ mesh: m, part }] : [];
  });
  const bone = Object.fromEntries(names.map((n, i) => [n, i])), restPos = at.map((t) => t.pos), restRot = at.map((t) => t.rot);
  const b = {
    key, names, bone, parent, restPos, restRot, chain, skeleton, near, far: mesh('far') ?? near[0]!.mesh,
    rest: Float32Array.from(restRot.flatMap((q) => [q.x, q.y, q.z, q.w])),
    materials: [...new Set(near.map((m) => m.mesh.material as PBRMaterial))],
    build: buildFor(moves, restPos[bone.calf_l!]!.length()),
    still: poseOf(parent, restRot, restPos),
    legs: ['l', 'r'].map((k) => {
      const calf = bone[`calf_${k}`]!, foot = bone[`foot_${k}`]!;
      return { thigh: bone[`thigh_${k}`]!, calf, foot, a: restPos[calf]!.length(), b: restPos[foot]!.length() };
    }),
  };
  const armOf = new Uint8Array(b.parent.length);
  for (let i = 0; i < armOf.length; i++) armOf[i] = i === b.bone.upperarm_r ? 1 : i === b.bone.upperarm_l ? 2 : (armOf[b.parent[i]!] ?? 0);
  return { ...b, armOf, hands: handsOf(b), holds: new Map() };
}

interface Guest {
  body: Promise<Body>;
  there: Body | null;
  all: AssetContainer | null;
  /** Figures that show them. */
  users: number;
  /** Longest side of the pictures they have been given (0: those of the model). */
  side: number;
  fine: Promise<Fine> | null;
}

export class People {
  private moves: Promise<Moves> | null = null;
  /** Who was asked for last comes last. */
  private readonly guests = new Map<string, Guest>();
  /** So many stay although nobody shows them. */
  private room = 4;
  private needed: ReadonlySet<string> = new Set();

  constructor(private readonly scene: Scene, private readonly base: string) {}

  /** Fetches a person; `side`: how fine their pictures are to be (1024 or 2048; 0: as the model has them). */
  want(key: string, side = 0): Promise<Body> {
    let g = this.guests.get(key);
    if (!g) {
      const made: Guest = (g = { body: null as unknown as Promise<Body>, there: null, all: null, users: 0, side: 0, fine: null });
      made.body = this.fetch(key, made);
      made.body.catch(() => this.guests.get(key) === made && this.guests.delete(key));
    } else this.guests.delete(key);
    this.guests.set(key, g);
    const who = g;
    if (side > who.side) {
      who.side = side;
      void who.body.then((b) => {
        if (this.guests.get(key) !== who || who.side !== side) return;
        const old = who.fine;
        who.fine = (old ?? Promise.resolve(null)).then((f) => {
          if (f) unsharpen(f);
          return sharpen(this.scene, `${this.base}assets/people/fine/${side}/${key}`, b.materials);
        });
      }, () => {});
    }
    this.trim();
    return who.body;
  }

  /** Whoever is there already. */
  get(key: string): Body | null {
    return this.guests.get(key)?.there ?? null;
  }

  /** Somebody else in their place: of the same side, if possible. */
  instead(key: string): Body | null {
    const all = [...this.guests.values()].flatMap((g) => (g.there ? [g.there] : [])), side = key.replace(/\d+$/, '');
    return all.find((b) => b.key.startsWith(side)) ?? all[0] ?? null;
  }

  /** These stay whether somebody shows them or not; the others go, but for the last few. */
  keep(keys: readonly string[]): void {
    this.needed = new Set(keys);
    this.trim();
  }

  /** Everybody who is there. */
  get all(): Body[] {
    return [...this.guests.values()].flatMap((g) => (g.there ? [g.there] : []));
  }

  /** As few as have between them every kind of surface people are made of. */
  get kinds(): Body[] {
    const seen = new Set<string>();
    return [...this.guests.values()].flatMap(({ there: b }) => {
      const fresh = b?.near.some((x) => !seen.has(x.part));
      for (const x of b?.near ?? []) seen.add(x.part);
      return b && fresh ? [b] : [];
    });
  }

  /** The finer pictures of everybody are there, or could not be had. */
  async settled(): Promise<void> {
    await Promise.all([...this.guests.values()].map((g) => g.body.then(() => g.fine, () => null)));
  }

  /** One more figure shows this person, or one less. */
  shown(b: Body, by: 1 | -1): void {
    const g = this.guests.get(b.key);
    if (g?.there === b) g.users += by;
    if (by < 0) this.trim();
  }

  private trim(): void {
    let spare = [...this.guests].filter(([k, g]) => !g.users && !this.needed.has(k));
    spare = spare.slice(0, Math.max(0, spare.length - this.room));
    for (const [k, g] of spare) {
      if (!g.there) continue; // still on the way: the next one to come looks again
      this.guests.delete(k);
      const { all } = g;
      void (g.fine ?? Promise.resolve(null)).then((f) => {
        if (f) unsharpen(f);
        all?.dispose();
      });
    }
  }

  private async fetch(key: string, g: Guest): Promise<Body> {
    this.moves ??= getUnpacked(`${this.base}assets/people/moves.gz`).then(readMoves);
    // what did not arrive is asked for again by the next one
    this.moves.catch(() => (this.moves = null));
    const [moves, c] = await Promise.all([this.moves, loadModel(`${this.base}assets/people/${key}.glb`, this.scene)]);
    g.all = c;
    return (g.there = bodyFrom(key, c, moves));
  }
}
