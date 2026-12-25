import { getBytes } from '../../core/files';
import { PBRMaterial, type AssetContainer, type Mesh, type Scene, type Skeleton, type Texture } from '../babylon';
import { copyMaterial } from '../copyMaterial';
import { limitLights } from '../lightLimit';
import { loadModel } from '../models';
import { pictures } from '../pictures/pictures';
import { unseen } from '../unseen';
import { Bones, gripFrom, type Grip, type GripFile } from './bones';

type HandShape = 'strong' | 'slim' | 'tactical' | 'leather' | 'fingerless';
type Sleeve = 'army' | 'bomber' | 'shirt' | 'knit';

/**
 * What everybody has on hands and forearms, as their figure shows it: bare hands or gloves, and a sleeve or none (blender/hands/people.json).
 * Colours are everybody's own (assets/hands/tone), shapes are shared.
 */
export const WEAR: Record<string, { hand: HandShape; sleeve: Sleeve | null; slim?: true }> = {
  pmpd_0: { hand: 'leather', sleeve: 'army', slim: true },
  pmpd_1: { hand: 'fingerless', sleeve: 'bomber' },
  pmpd_2: { hand: 'strong', sleeve: null },
  dockside_0: { hand: 'strong', sleeve: 'shirt' },
  dockside_1: { hand: 'slim', sleeve: 'bomber', slim: true },
  dockside_2: { hand: 'strong', sleeve: 'bomber' },
  fcig_0: { hand: 'tactical', sleeve: 'army' },
  fcig_1: { hand: 'tactical', sleeve: 'army' },
  fcig_2: { hand: 'tactical', sleeve: 'army', slim: true },
  aegis_0: { hand: 'strong', sleeve: null },
  aegis_1: { hand: 'slim', sleeve: 'army', slim: true },
  aegis_2: { hand: 'strong', sleeve: 'shirt' },
  mis_0: { hand: 'strong', sleeve: 'army' },
  mis_1: { hand: 'leather', sleeve: 'army' },
  mis_2: { hand: 'leather', sleeve: 'army', slim: true },
  blackwake_0: { hand: 'strong', sleeve: 'bomber' },
  blackwake_1: { hand: 'strong', sleeve: 'knit' },
  blackwake_2: { hand: 'leather', sleeve: 'army' },
  atlas_0: { hand: 'tactical', sleeve: null },
  atlas_1: { hand: 'strong', sleeve: 'army' },
  atlas_2: { hand: 'tactical', sleeve: 'army', slim: true },
  northstar_0: { hand: 'fingerless', sleeve: 'bomber' },
  northstar_1: { hand: 'tactical', sleeve: 'army' },
  northstar_2: { hand: 'slim', sleeve: 'army', slim: true },
  hct_0: { hand: 'strong', sleeve: 'shirt' },
  hct_1: { hand: 'strong', sleeve: 'shirt' },
  hct_2: { hand: 'leather', sleeve: 'army', slim: true },
};

/** Grips of one hand: of every weapon, by what is held (blender/hands/grip.py). */
export type Grips = Record<string, Record<string, Grip>>;

export interface Worn {
  who: string;
  size: number;
  grips: Grips;
  /** The cloth of a bandage: threads and relief. */
  weave: { colour: Texture | null; normal: Texture | null };
  /** Hand and sleeve, or hand and bare forearm. Only copied from. */
  pieces: { mesh: Mesh; skeleton: Skeleton; material: PBRMaterial; sleeve: boolean }[];
}

/** So many people's hands stay when others are asked for. */
const KEEP = 2;

/** The hands of whoever the player is: fetched when a match is to begin, all that people share only once. */
export class Wardrobe {
  private file: Promise<{ bones: Bones; hands: Record<string, { size: number; grips: Grips }> }> | null = null;
  private readonly shapes = new Map<string, Promise<AssetContainer>>();
  private readonly people = new Map<string, Promise<Worn>>();
  private bones: Bones | null = null;
  private weave: Promise<Worn['weave']> | null = null;

  /** `plain`: without colours, for tests that have no pictures. */
  constructor(private readonly scene: Scene, private readonly base: string, private readonly plain = false) {}

  /** The joints all arms share; there once anybody's hands are. */
  get skeleton(): Bones | null {
    return this.bones;
  }

  want(who: string): Promise<Worn> {
    const had = this.people.get(who), got = had ?? this.fetch(who);
    this.people.delete(who);
    this.people.set(who, got);
    if (!had) got.catch(() => this.people.get(who) === got && this.people.delete(who));
    for (const [k, w] of [...this.people].slice(0, -KEEP)) {
      this.people.delete(k);
      void w.then((x) => {
        for (const p of x.pieces) {
          const colour = p.material.albedoTexture;
          p.material.dispose(false, false);
          colour?.dispose();
        }
      }, () => {});
    }
    return got;
  }

  private async fetch(who: string): Promise<Worn> {
    const w = WEAR[who];
    if (!w) throw new Error(`nobody knows what ${who} has on their hands`);
    const kind = w.slim ? 'slim' : 'strong', url = `${this.base}assets/hands/`;
    this.file ??= getBytes(`${url}grips.json`).then((b) => {
      const f = JSON.parse(new TextDecoder().decode(b)) as GripFile;
      this.bones = new Bones(f);
      return { bones: this.bones, hands: Object.fromEntries(Object.entries(f.hands).map(([k, h]) => [k, { size: h.size, grips: Object.fromEntries(Object.entries(h.grips).map(([id, all]) => [id, Object.fromEntries(Object.entries(all).map(([n, g]) => [n, gripFrom(g)]))])) }])) };
    });
    this.file.catch(() => (this.file = null));
    const parts = [{ file: `${w.hand}_hand`, colour: `${who}_hand`, sleeve: false }, { file: w.sleeve ?? `${w.hand}_arm`, colour: `${who}_arm`, sleeve: !!w.sleeve }];
    this.weave ??= Promise.all((['colour', 'normal'] as const).map((k) => (this.plain ? null : pictures.load(this.scene, `${url}gauze_${k}.webp`, k, { flip: false, srgb: k === 'colour' }).ready))).then(([colour, normal]) => ({ colour: colour ?? null, normal: normal ?? null }));
    this.weave.catch(() => (this.weave = null));
    const [f, shapes, colours, weave] = await Promise.all([
      this.file,
      Promise.all(parts.map((p) => this.shape(p.file))),
      Promise.all(parts.map((p): Promise<Texture | null> => (this.plain ? Promise.resolve(null) : pictures.load(this.scene, `${url}tone/${p.colour}.webp`, 'colour', { flip: false, srgb: true }).ready))),
      this.weave,
    ]);
    // all gloves are cut like the leather one and hold everything as it does (blender/hands/sewn.py)
    const hand = f.hands[w.hand === 'strong' || w.hand === 'slim' ? kind : `leather_${kind}`]!;
    return {
      who, size: hand.size, grips: hand.grips, weave,
      pieces: shapes.map((c, i) => {
        const mesh = c.meshes.find((m) => m.getTotalVertices() > 0) as Mesh;
        const material = unseen(this.scene, () => {
          const m = copyMaterial(mesh.material as PBRMaterial, `${parts[i]!.file}_${who}`);
          m.albedoTexture = colours[i]!;
          m.usePhysicalLightFalloff = false;
          limitLights(m, 4);
          return m;
        });
        return { mesh, skeleton: c.skeletons[0]!, material, sleeve: parts[i]!.sleeve };
      }),
    };
  }

  private shape(file: string): Promise<AssetContainer> {
    let c = this.shapes.get(file);
    if (!c) {
      this.shapes.set(file, (c = loadModel(`${this.base}assets/hands/${file}.glb`, this.scene)));
      c.catch(() => this.shapes.delete(file));
    }
    return c;
  }
}
