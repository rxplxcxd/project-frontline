import type { Material, Scene, Texture } from './babylon';
import type { Kind } from './pictures/blocks';
import { pictures } from './pictures/pictures';

/** What a weapon's pictures are for, the slots they are found in, and their names in assets/weapons/fine (tools/pack-glb.mjs --weapon). */
const ROLES = [
  { name: 'colour', kind: 'colour', srgb: true, slots: ['albedoTexture'] },
  { name: 'normal', kind: 'normal', srgb: false, slots: ['bumpTexture'] },
  { name: 'orm', kind: 'colour', srgb: false, slots: ['metallicTexture', 'ambientTexture'] },
] as const satisfies readonly { name: string; kind: Kind; srgb: boolean; slots: readonly string[] }[];

/** Models that have finer pictures than the ones inside them. */
export const FINE = ['kv7', 'vx9', 'p9', 'm12', 'sr3', 'lr50'];
/** The sights, grips and muzzle devices share one set; some of them are on every weapon. */
const KIT = 'kit';
/** So many weapons keep theirs: both of a match, and one more while looking around on the bench. */
const KEEP = 3;

interface Fine {
  /** The textures of the weapon, each with a second hand on the picture it came with. */
  swapped: { texture: Texture; plain: Texture }[];
  pictures: Texture[];
}
type Slots = Record<string, Texture | null>;

/**
 * Weapons come with pictures of 512 pixels, enough for those that others carry. The one in hand or on the bench gets the same
 * with 1,024 or 2,048: fetched when it is taken up, and given back when others have taken its place. Its textures stay what they
 * are and only show something else, so all that wear them get sharper together and no shader is built.
 */
export class FinePictures {
  private readonly had = new Map<string, Promise<Fine | null>>();
  private kit: Promise<Fine | null> | null = null;

  constructor(private readonly scene: Scene, private readonly base: string, private readonly materials: ReadonlyMap<string, Material>, private readonly side: number) {}

  /** The weapon with this id is looked at from close by. */
  want(id: string): void {
    if (!FINE.includes(id)) return;
    this.kit ??= this.fetch(KIT);
    const had = this.had.get(id);
    this.had.delete(id);
    this.had.set(id, had ?? this.fetch(id));
    for (const [old, f] of [...this.had].slice(0, -KEEP)) {
      this.had.delete(old);
      void f.then((x) => x && this.back(x));
    }
  }

  /** Everything asked for is there, or could not be had. */
  async settled(): Promise<void> {
    await Promise.all([this.kit, ...this.had.values()]);
  }

  private async fetch(id: string): Promise<Fine | null> {
    const wear = [...this.materials].filter(([k]) => k === id || k.endsWith(`_${id}`)).map(([, m]) => m as unknown as Slots);
    if (!wear.length) return null;
    const got = await Promise.allSettled(ROLES.map((r) => pictures.load(this.scene, `${this.base}assets/weapons/fine/${this.side}/${id}_${r.name}.webp`, r.kind, { flip: false, srgb: r.srgb }).ready));
    const f: Fine = { swapped: [], pictures: got.flatMap((g) => (g.status === 'fulfilled' ? [g.value] : [])) };
    // one that did not arrive leaves the weapon as it was: nobody is told, nothing is missing
    ROLES.forEach((r, i) => {
      const g = got[i]!;
      if (g.status === 'rejected') return console.info(`[weapons] no finer ${r.name} for ${id}:`, g.reason);
      for (const t of new Set(wear.flatMap((m) => r.slots.map((s) => m[s])))) {
        if (!t) continue;
        const plain = t.clone();
        if (t.replaceImage(g.value)) f.swapped.push({ texture: t, plain });
        else plain.dispose();
      }
    });
    return f;
  }

  private back(f: Fine): void {
    for (const { texture, plain } of f.swapped) {
      texture.replaceImage(plain);
      plain.dispose();
    }
    for (const p of f.pictures) p.dispose();
  }
}
