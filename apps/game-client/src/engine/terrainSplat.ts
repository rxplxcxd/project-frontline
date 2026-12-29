import { MaterialPluginBase, type AbstractEngine, type BaseTexture, type Material, type MaterialDefines, type Scene, type SubMesh, type Texture, type UniformBuffer } from './babylon';

/**
 * Terrain splat shading as a plugin on a PBR material, so the ground keeps the engine's own
 * lighting, shadows, fog and tone mapping (a custom ShaderMaterial would have to redo all four).
 *
 * Per vertex the terrain mesh carries
 *   - `color`: the absolute albedo of the ground there (rgb, linear) and in `a` 1 minus the lava glow,
 *   - `splat`: weights of the four photo layers (grass, rock, sand, ground).
 * The layers only add detail: each is divided by its own mean colour, so a layer's texture
 * varies the vertex colour without shifting it. Rock is projected from the side on steep slopes.
 */
export class TerrainSplatPlugin extends MaterialPluginBase {
  /** grass, rock, sand, ground */
  layers: Texture[] = [];
  /** World metres per repeat of each layer. */
  metres: [number, number, number, number] = [4, 7, 3, 4];
  /** Linear mean colour of each layer's albedo (from the texture prep). */
  means: [number, number, number][] = [
    [0.32, 0.236, 0.106],
    [0.173, 0.123, 0.052],
    [0.228, 0.174, 0.11],
    [0.292, 0.249, 0.12],
  ];
  /** How strongly the photo layers modulate the vertex colour (0..1). */
  strength = 0.95;
  time = 0;
  /** Roughness of the fourth layer where it shines (ice). */
  gloss = 0;

  constructor(material: Material) {
    super(material, 'TerrainSplat', 210, { TERRAINSPLAT: false, TERRAINGLOSS: false });
    this._enable(true);
  }

  override getClassName(): string {
    return 'TerrainSplatPlugin';
  }

  override isCompatible(shaderLanguage: number): boolean {
    return shaderLanguage === 0; // GLSL (the game runs the WebGL engine)
  }

  override prepareDefines(defines: MaterialDefines): void {
    defines['TERRAINSPLAT'] = this.layers.length === 4;
    defines['TERRAINGLOSS'] = this.layers.length === 4 && this.gloss > 0;
  }

  override isReadyForSubMesh(_defines: MaterialDefines, _scene: Scene, _engine: AbstractEngine, _subMesh: SubMesh): boolean {
    return this.layers.every((t) => t.isReady());
  }

  override getSamplers(samplers: string[]): void {
    samplers.push('tsGrass', 'tsRock', 'tsSand', 'tsGround');
  }

  override getAttributes(attributes: string[]): void {
    attributes.push('splat');
  }

  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return {
      ubo: [
        { name: 'tsScale', size: 4, type: 'vec4' },
        { name: 'tsInv0', size: 3, type: 'vec3' },
        { name: 'tsInv1', size: 3, type: 'vec3' },
        { name: 'tsInv2', size: 3, type: 'vec3' },
        { name: 'tsInv3', size: 3, type: 'vec3' },
        { name: 'tsParams', size: 4, type: 'vec4' },
      ],
      fragment: `#ifdef TERRAINSPLAT
uniform vec4 tsScale; uniform vec3 tsInv0; uniform vec3 tsInv1; uniform vec3 tsInv2; uniform vec3 tsInv3; uniform vec4 tsParams;
#endif`,
    };
  }

  override bindForSubMesh(ubo: UniformBuffer): void {
    if (this.layers.length !== 4) return;
    const m = this.metres;
    ubo.updateFloat4('tsScale', 1 / m[0], 1 / m[1], 1 / m[2], 1 / m[3]);
    this.means.forEach((c, i) => ubo.updateFloat3('tsInv' + i, 1 / c[0], 1 / c[1], 1 / c[2]));
    ubo.updateFloat4('tsParams', this.strength, this.time, this.gloss, 0);
    ubo.setTexture('tsGrass', this.layers[0]!);
    ubo.setTexture('tsRock', this.layers[1]!);
    ubo.setTexture('tsSand', this.layers[2]!);
    ubo.setTexture('tsGround', this.layers[3]!);
  }

  override hasTexture(texture: BaseTexture): boolean {
    return this.layers.includes(texture as Texture);
  }

  override getActiveTextures(active: BaseTexture[]): void {
    active.push(...this.layers);
  }

  override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
    if (shaderType === 'vertex') {
      return {
        CUSTOM_VERTEX_DEFINITIONS: `#ifdef TERRAINSPLAT
attribute vec4 splat;
varying vec4 vSplat;
#endif`,
        CUSTOM_VERTEX_MAIN_END: `#ifdef TERRAINSPLAT
vSplat = splat;
#endif`,
      };
    }
    if (shaderType !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef TERRAINSPLAT
varying vec4 vSplat;
uniform sampler2D tsGrass; uniform sampler2D tsRock; uniform sampler2D tsSand; uniform sampler2D tsGround;
vec3 terrainGlow = vec3(0.0);
vec3 tsRel(vec3 c, vec3 inv) {
  vec3 r = c * inv;
  return mix(vec3(dot(r, vec3(0.3333))), r, 0.6);
}
#endif`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `#ifdef TERRAINSPLAT
{
  vec2 tp = vPositionW.xz;
  vec4 sw = max(vSplat, vec4(0.0));
  float sum = sw.x + sw.y + sw.z + sw.w;
  // weights that add up to less than 1 leave room for paving (town squares, quays, depots)
  sw /= max(sum, 1.0);
  float pave = 1.0 - min(sum, 1.0);
  vec3 an = abs(normalize(vNormalW));
  vec2 side = an.x > an.z ? vPositionW.zy : vPositionW.xy;
  vec3 rockTop = toLinearSpace(texture2D(tsRock, tp * tsScale.y).rgb);
  vec3 rockSide = toLinearSpace(texture2D(tsRock, side * tsScale.y).rgb);
  vec3 tex = tsRel(toLinearSpace(texture2D(tsGrass, tp * tsScale.x).rgb), tsInv0) * sw.x
    + tsRel(mix(rockSide, rockTop, smoothstep(0.5, 0.8, an.y)), tsInv1) * sw.y
    + tsRel(toLinearSpace(texture2D(tsSand, tp * tsScale.z).rgb), tsInv2) * sw.z
    + tsRel(toLinearSpace(texture2D(tsGround, tp * tsScale.w).rgb), tsInv3) * sw.w;
  if (pave > 0.0) {
    // 3 m slabs with darker joints and a little variation from slab to slab
    vec2 cp = tp / 3.0;
    vec2 gq = abs(fract(cp) - 0.5);
    float joint = smoothstep(0.455, 0.49, max(gq.x, gq.y));
    float slab = fract(sin(dot(floor(cp), vec2(12.9898, 78.233))) * 43758.5453);
    float grit = dot(toLinearSpace(texture2D(tsSand, tp * 0.6).rgb) * tsInv2, vec3(0.3333));
    tex += pave * vec3((0.9 + slab * 0.18) * (1.0 - joint * 0.5) * mix(1.0, grit, 0.35));
  }
  // a slow wash far below the layers' own scale breaks up the repeat seen from the air
  float wash = dot(toLinearSpace(texture2D(tsGround, tp * 0.0071 + vec2(0.31, 0.17)).rgb) * tsInv3, vec3(0.3333));
  tex *= mix(1.0, clamp(wash, 0.6, 1.4), 0.4);
  surfaceAlbedo *= mix(vec3(1.0), tex, tsParams.x);
  float lava = 1.0 - vColor.a;
  float crack = 1.0 - smoothstep(0.02, 0.1, dot(rockTop, vec3(0.3333)));
  float pulse = 0.8 + 0.2 * sin(tsParams.y * 1.3 + vPositionW.x * 0.07 + vPositionW.z * 0.05);
  terrainGlow = vec3(1.0, 0.28, 0.04) * lava * (0.25 + crack * 3.0) * pulse;
  surfaceAlbedo *= 1.0 - 0.5 * lava;
}
#endif`,
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: `#ifdef TERRAINGLOSS
metallicRoughness.g=mix(metallicRoughness.g,tsParams.z,smoothstep(0.45,0.9,vSplat.w));
#endif`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `#ifdef TERRAINSPLAT
finalEmissive += terrainGlow;
#endif`,
    };
  }
}
