/**
 * What makes people stand out in a thermal sight. Their materials leave a trace in the fourth channel of the picture, which nobody
 * reads otherwise: where it is empty, something warm was drawn (optics.ts makes the picture of it). Only the camera behind such a sight
 * gets it. Whatever is drawn over them afterwards fills the channel again, so smoke hides people from it as it does from the eye.
 *
 * Every person has it from the start: it is one number, and nothing has to be built when somebody first looks through a thermal sight.
 */
import { MaterialPluginBase, RegisterClass, type Material, type Scene, type UniformBuffer } from './babylon';
import { thermal } from './scopeView';

class HeatPlugin extends MaterialPluginBase {
  constructor(material: Material) {
    super(material, 'BodyHeat', 220, { BODYHEAT: true });
    this._enable(true);
  }

  override getClassName(): string {
    return 'BodyHeatPlugin';
  }

  override isCompatible(shaderLanguage: number): boolean {
    return shaderLanguage === 0;
  }

  override getUniforms(): { ubo: { name: string; size: number; type: string }[]; fragment: string } {
    return { ubo: [{ name: 'bodyWarm', size: 1, type: 'float' }], fragment: '#ifdef BODYHEAT\nuniform float bodyWarm;\n#endif' };
  }

  override bindForSubMesh(ubo: UniformBuffer, scene: Scene): void {
    ubo.updateFloat('bodyWarm', thermal.eye && scene.activeCamera === thermal.eye ? 1 : 0);
  }

  override getCustomCode(type: string): { [k: string]: string } | null {
    return type === 'fragment' ? { CUSTOM_FRAGMENT_MAIN_END: '#ifdef BODYHEAT\ngl_FragColor.a *= 1.0 - bodyWarm;\n#endif' } : null;
  }
}
RegisterClass('BABYLON.BodyHeatPlugin', HeatPlugin);

/** Makes a material that of something warm. Not for what is drawn see-through: that needs the channel itself. */
export function warm(m: Material): void {
  if (!m.needAlphaBlending() && !m.pluginManager?.getPlugin('BodyHeat')) new HeatPlugin(m);
}
