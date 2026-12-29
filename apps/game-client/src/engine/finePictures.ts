import type { Material, Scene, Texture } from './babylon';
import type { Kind } from './pictures/blocks';
import { pictures } from './pictures/pictures';

/** What the pictures of a weapon or a person are for, the slots they are found in, and what their files are called (tools/pack-glb.mjs --weapon, tools/pack-people.mjs). */
const ROLES = [
  { name: 'colour', kind: 'colour', srgb: true, slots: ['albedoTexture'] },
  { name: 'normal', kind: 'normal', srgb: false, slots: ['bumpTexture'] },
  { name: 'orm', kind: 'colour', srgb: false, slots: ['metallicTexture', 'ambientTexture'] },
] as const satisfies readonly { name: string; kind: Kind; srgb: boolean; slots: readonly string[] }[];

/** Models that have finer pictures than the ones inside them. */
export const FINE = ['kv7', 'vx9', 'p9', 'm12', 'sr3', 'lr50'];
/** Sights, grips and muzzle devices share one set, some of them are on every weapon; and so does what else comes into the hands. */
const KIT = ['kit', 'optics', 'optics2', 'items', 'bags', 'lamp'];
/** So many weapons keep theirs: both of a match, and one more while looking around on the bench. */
const KEEP = 3;

export interface Fine {
  /** The textures of the model, each with a second hand on the picture it came with. */
  swapped: { texture: Texture; plain: Texture }[];
  pictures: Texture[];
}
type Slots = Record<string, Texture | null>;

/**
 * Lets materials show finer pictures than those their model came with; `stem` is the path of the files without `_colour.webp` and
 * so on. The textures stay what they are and only show something else, so all that wear them get sharper together and no shader is built.
 */
export async function sharpen(scene: Scene, stem: string, materials: readonly Material[]): Promise<Fine> {
  const wear = materials as unknown as readonly Slots[], holes = materials.some((m) => m.needAlphaTesting() || m.needAlphaBlending());
  const got = await Promise.allSettled(ROLES.map((r) => pictures.load(scene, `${stem}_${r.name}.webp`, holes && r.kind === 'colour' ? 'alpha' : r.kind, { flip: false, srgb: r.srgb }).ready));
  const f: Fine = { swapped: [], pictures: got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : [])) };
  // one that did not arrive leaves the model as it was: nobody is told, nothing is missing
  ROLES.forEach((r, i) => {
    const g = got[i]!;
    if (g.status === 'rejected') return console.info(`[pictures] no finer ${r.name}: ${stem}`, g.reason);
    for (const t of new Set(wear.flatMap((m) => r.slots.map((s) => m[s])))) {
      if (!t) continue;
      const plain = t.clone();
      if (t.replaceImage(g.value)) f.swapped.push({ texture: t, plain });
      else plain.dispose();
    }
  });
  return f;
}

/** Back to the pictures the model came with. */
export function unsharpen(f: Fine): void {
  for (const { texture, plain } of f.swapped) {
    texture.replaceImage(plain);
    plain.dispose();
  }
  for (const p of f.pictures) p.dispose();
}

/**
 * Weapons come with pictures of 512 pixels, enough for those that others carry. The one in hand or on the bench gets the same
 * with 1,024 or 2,048: fetched when it is taken up, and given back when others have taken its place.
 */
export class FinePictures {
  private readonly had = new Map<string, Promise<Fine | null>>();
  private kit: Promise<(Fine | null)[]> | null = null;

  constructor(private readonly scene: Scene, private readonly base: string, private readonly materials: ReadonlyMap<string, Material>, private readonly side: number) {}

  /** The weapon with this id is looked at from close by. */
  want(id: string): void {
    if (!FINE.includes(id)) return;
    this.kit ??= Promise.all(KIT.map((k) => this.fetch(k)));
    const had = this.had.get(id);
    this.had.delete(id);
    this.had.set(id, had ?? this.fetch(id));
    for (const [old, f] of [...this.had].slice(0, -KEEP)) {
      this.had.delete(old);
      void f.then((x) => x && unsharpen(x));
    }
  }

  /** Everything asked for is there, or could not be had. */
  async settled(): Promise<void> {
    await Promise.all([this.kit, ...this.had.values()]);
  }

  private async fetch(id: string): Promise<Fine | null> {
    const wear = [...this.materials].filter(([k]) => k === id || k.endsWith(`_${id}`)).map(([, m]) => m);
    return wear.length ? sharpen(this.scene, `${this.base}assets/weapons/fine/${this.side}/${id}`, wear) : null;
  }
}
