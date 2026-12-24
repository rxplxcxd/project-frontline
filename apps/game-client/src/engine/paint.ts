import { COSMETICS } from '@frontline/game-core';
import { MaterialPluginBase, PBRMaterial, RawTexture, RegisterClass, Texture, type BaseTexture, type Material, type Scene, type UniformBuffer } from './babylon';
import { pictures } from './pictures/pictures';

/** A camo as it lies on a weapon. */
export interface Paint {
  id: string;
  /** Seamless, drawn by tools/materials/camos.py. */
  picture: Texture;
  /** Repeats per metre, roughness, and how far it is metal: all of it, or only what is bright in it. */
  look: readonly [number, number, number, number];
  /** Its picture has arrived, or never will. */
  arrived: Promise<void>;
}

/** What is painted: receivers, stocks, handguards and magazines. Barrels, bolts, rubber and optics stay as they are. */
const PAINTED = /wpn_body/;
const SPRAYED = [1 / 0.42, 0.55, 0, 0] as const;
const LOOK: Record<string, Paint['look']> = { metal: [1 / 0.42, 0.3, 1, 0], marble: [1 / 0.42, 0.34, 0, 1], weave: [1 / 0.1, 0.38, 0, 0] };

const blanks = new WeakMap<Scene, Texture>();
/** Something for the slot of what is not painted. */
function blankOf(scene: Scene): Texture {
  let t = blanks.get(scene);
  if (!t) blanks.set(scene, (t = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, scene, false, false)));
  return t;
}

/**
 * A pattern sprayed over a weapon. It is laid on from the side, from above and from the front, by where
 * things are on the weapon, so it runs on over every part and needs no unwrapped picture. Where the
 * finish below is worn down to bright metal the paint is worn as well.
 *
 * Every weapon material has it from the start, painted or not: a camo only changes numbers and a picture,
 * and nothing has to be built when somebody draws another weapon in the middle of a match. Until its
 * picture has arrived the weapon simply stays as it was.
 */
class PaintPlugin extends MaterialPluginBase {
  paint: Paint | null = null;

  constructor(material: Material) {
    super(material, 'WeaponPaint', 215, { PAINTED: true });
    this._enable(true);
  }

  override getClassName(): string {
    return 'WeaponPaintPlugin';
  }

  override isCompatible(shaderLanguage: number): boolean {
    return shaderLanguage === 0;
  }

  override getSamplers(s: string[]): void {
    s.push('paintPic');
  }

  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return { ubo: [{ name: 'paintLook', size: 4, type: 'vec4' }], fragment: '#ifdef PAINTED\nuniform vec4 paintLook;\n#endif' };
  }

  override bindForSubMesh(ubo: UniformBuffer): void {
    const p = this.paint?.picture.isReady() ? this.paint : null;
    if (p) ubo.updateFloat4('paintLook', ...(p.look as [number, number, number, number]));
    else ubo.updateFloat4('paintLook', 0, 0, 0, 0);
    ubo.setTexture('paintPic', p?.picture ?? blankOf(this._material.getScene()));
  }

  override hasTexture(t: BaseTexture): boolean {
    return t === this.paint?.picture;
  }

  override getCustomCode(type: string): { [k: string]: string } | null {
    if (type === 'vertex')
      return {
        CUSTOM_VERTEX_DEFINITIONS: '#ifdef PAINTED\nvarying vec3 vPaintP; varying vec3 vPaintN;\n#endif',
        CUSTOM_VERTEX_MAIN_END: '#ifdef PAINTED\nvPaintP = position; vPaintN = normal;\n#endif',
      };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef PAINTED
uniform sampler2D paintPic; varying vec3 vPaintP; varying vec3 vPaintN;
// how much paint there is here, and how metallic it is
vec2 paintHere = vec2(0.0);
void paintOver(inout vec3 albedo) {
  vec3 w = pow(abs(normalize(vPaintN)), vec3(4.0)), q = vPaintP * paintLook.x;
  w /= w.x + w.y + w.z;
  vec3 c = toLinearSpace(texture2D(paintPic, q.zy).rgb * w.x + texture2D(paintPic, q.zx).rgb * w.y + texture2D(paintPic, q.xy).rgb * w.z);
  float metal = max(paintLook.z, paintLook.w * smoothstep(0.12, 0.3, dot(c, vec3(0.2126, 0.7152, 0.0722))));
  float here = 1.0, shade = 1.0;
#ifdef ALBEDO
  float lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  here = 1.0 - 0.85 * smoothstep(0.09, 0.26, lum);
  shade = 0.7 + 0.3 * smoothstep(0.012, 0.036, lum);
#endif
  // sprayed paint on metal is duller than its colour on a card; bare metal is not
  albedo = mix(albedo, c * mix(0.42, 1.0, metal) * shade, here);
  paintHere = vec2(here, metal);
}
#endif`,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: '#ifdef PAINTED\nif (paintLook.x > 0.0) paintOver(surfaceAlbedo);\n#endif',
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: '#ifdef PAINTED\nif (paintLook.x > 0.0) metallicRoughness = mix(metallicRoughness, vec2(paintHere.y, paintLook.y), paintHere.x);\n#endif',
    };
  }
}

// a copy of a material gets the plugins of its original by this name
RegisterClass('BABYLON.WeaponPaintPlugin', PaintPlugin);
const pluginOf = (m: Material | null): PaintPlugin | null => (m?.pluginManager?.getPlugin('WeaponPaint') as PaintPlugin | undefined) ?? null;

/** Gets a weapon's material ready to be painted, if it is one that is. Its copies are then as well. */
export function paintable(m: Material | null): void {
  if (m instanceof PBRMaterial && PAINTED.test(m.name) && !pluginOf(m)) new PaintPlugin(m);
}

/** Puts a camo on a weapon's material, or takes it off again. Nothing happens to what is not painted. */
export function paintWith(m: Material | null, p: Paint | null): void {
  const plugin = pluginOf(m);
  if (plugin) plugin.paint = p;
}
export const isPaintable = (m: Material | null): boolean => !!pluginOf(m);

/** The camos that somebody wears or looks at. */
export class Paints {
  private made = new Map<string, Paint>();

  constructor(private readonly scene: Scene, private readonly base: string) {}

  get(id: string | undefined | null): Paint | null {
    if (!id) return null;
    const c = this.made.get(id) ?? COSMETICS.find((x) => x.id === id && x.kind === 'camo');
    if (!c || 'look' in c) return c ?? null;
    const { texture, ready } = pictures.load(this.scene, `${this.base}assets/camos/${id.replace('camo_', '')}.webp`, 'colour');
    texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = 4;
    const arrived = ready.then(() => {}, (e) => {
      // the next time somebody wants it, it is asked for again
      console.warn('[paint]', id, e);
      this.made.delete(id);
    });
    const p: Paint = { id, picture: texture, look: LOOK[String(c.params.pattern)] ?? SPRAYED, arrived };
    this.made.set(id, p);
    return p;
  }
}
