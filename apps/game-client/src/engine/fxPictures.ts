import { Texture, type Scene } from './babylon';
import { pictures } from './pictures/pictures';

/** Smoke, dust and fire (tools/fx/atlas.py) and what a bullet leaves behind (tools/fx/bullets.py). */
export interface FxPictures {
  puffs: Texture;
  bullets: Texture;
  bulletRelief: Texture;
}

/** They are there before anything is built that shows them: a shader without its picture would never be ready. */
export async function loadFx(scene: Scene, base: string): Promise<FxPictures> {
  const get = async (name: string, aniso: number) => {
    // seen as large as the screen: left as they are
    const { texture: t, ready } = pictures.load(scene, `${base}assets/fx/${name}.webp`, null);
    t.wrapU = t.wrapV = Texture.CLAMP_ADDRESSMODE;
    t.anisotropicFilteringLevel = aniso;
    return ready;
  };
  const [puffs, bullets, bulletRelief] = await Promise.all([get('puffs', 4), get('bullets', 4), get('bullets_n', 4)]);
  return { puffs, bullets, bulletRelief };
}
