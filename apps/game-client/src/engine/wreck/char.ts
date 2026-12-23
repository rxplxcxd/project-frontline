/** What a material looks like after a fire: the same surface, black with soot and rust. And what a lamp or a screen looks like without power. */
import { Color3, PBRMaterial, type Material } from '../babylon';
import { copyMaterial } from '../copyMaterial';
import { limitLights } from '../lightLimit';
import { unseen } from '../unseen';

export class Char {
  private readonly made = new Map<Material, Material>();
  private readonly out = new Map<Material, Material>();

  of(m: Material): Material {
    let c = this.made.get(m);
    if (!c) this.made.set(m, (c = unseen(m.getScene(), () => this.burnt(m))));
    return c;
  }

  private burnt(m: Material): Material {
    const c = copyMaterial(m, m.name + '_burnt');
    if (c instanceof PBRMaterial && m instanceof PBRMaterial) {
      this.still(c, m);
      c.albedoColor = m.albedoColor.multiply(new Color3(0.13, 0.115, 0.105));
      c.metallic = Math.min(0.2, m.metallic ?? 1);
      c.roughness = 1;
      c.alpha = 1;
    }
    return c;
  }

  /** A broken lamp or screen: dark glass. Everything else stays as it is. */
  off(m: Material): Material {
    if (!(m instanceof PBRMaterial) || !(m.unlit || m.emissiveTexture || m.emissiveColor.r + m.emissiveColor.g + m.emissiveColor.b > 0.01)) return m;
    let c = this.out.get(m);
    if (!c) this.out.set(m, (c = unseen(m.getScene(), () => this.dark(m))));
    return c;
  }

  private dark(m: PBRMaterial): PBRMaterial {
    const c = copyMaterial(m, m.name + '_off');
    this.still(c, m);
    if (m.unlit) c.albedoColor = m.albedoColor.scale(0.05);
    c.roughness = 0.22;
    c.metallic = 0;
    return c;
  }

  /** The copy takes as many lights as its original, and no longer glows. */
  private still(c: PBRMaterial, m: PBRMaterial): void {
    limitLights(c, m.maxSimultaneousLights);
    c.emissiveTexture = null;
    c.emissiveColor = new Color3(0, 0, 0);
    c.unlit = false;
  }

  dispose(): void {
    for (const list of [this.made, this.out]) {
      for (const [m, c] of list) if (c !== m) c.dispose(false, false);
      list.clear();
    }
  }
}
