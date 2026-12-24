import { Vector3, type AbstractMesh, type CubeTexture } from '../../engine/babylon';
import { CharacterRig, type RigState } from '../../engine/characters';
import type { Stage } from '../../engine/stage';
import { worldPlugin } from '../../engine/world/worldLight';
import { Shade } from './shade';

/** How somebody on the platform stands: the weapon low, in the hands, at the eye, or kneeling with it. */
export type Stance = 'ease' | 'ready' | 'aim' | 'crouch';
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** The operator on the ready platform: the same figure, clothes and movements as in a match. */
export class Ready {
  private rig: CharacterRig | null = null;
  private readonly wide: Shade;
  private readonly feet: Shade;
  private key = '';
  private yaw = 0;
  private yawV = 0;
  private held = false;
  private t = 4;
  private carry = 1;
  private ads = 0;
  stance: Stance = 'ease';
  /** 1 all of the figure; more is closer, up to the face. */
  near = 1;
  private nearTo = 1;
  changed: () => void = () => {};

  constructor(private readonly stage: Stage, private readonly at: Vector3, private readonly env: CubeTexture) {
    this.wide = new Shade(stage.scene, 'readyShade');
    this.feet = new Shade(stage.scene, 'readyFeet');
    this.wide.put(at.x, at.y + 0.004, at.z, 1.9, 1.7, 0.5);
    this.feet.put(at.x, at.y + 0.006, at.z, 0.86, 0.62, 0.75);
  }

  get drawn(): AbstractMesh[] {
    return [...(this.rig?.parts ?? []), this.wide.mesh, this.feet.mesh];
  }

  set(faction: string, look: number, weapon: string, camo?: string | null): void {
    const key = `${faction} ${look} ${weapon} ${camo ?? ''}`, s = this.stage;
    s.fine.want(weapon);
    if (key === this.key) return;
    this.key = key;
    if (!this.rig) {
      this.rig = new CharacterRig(s.scene, s.factory, s.tpl, 'ready');
      for (const m of this.rig.materials) {
        m.reflectionTexture = this.env;
        // here everybody can be seen well enough
        const w = worldPlugin(m);
        if (w) w.lift = 1;
      }
    }
    this.rig.setLook(faction, look);
    this.rig.setWeapon(weapon, s.camo(camo));
    this.changed();
  }

  hold(on: boolean): void {
    this.held = on;
  }
  drag(dx: number, dt: number): void {
    this.yaw -= dx * 4.2;
    this.yawV = this.yawV * 0.4 - (dx * 4.2 * 0.6) / Math.max(0.004, dt);
  }
  push(x: number, dt: number): void {
    this.yawV += (-x * 3 - this.yawV) * Math.min(1, dt * 9);
  }
  zoom(k: number): void {
    this.nearTo = clamp(this.nearTo * k, 1, 3);
  }
  home(): void {
    this.nearTo = 1;
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.yawV = -this.yaw * 3;
  }

  update(dt: number, eye: Vector3, calm: boolean): void {
    const r = this.rig;
    if (!r) return;
    this.t += dt;
    const follow = (k: number) => 1 - Math.exp(-dt * k);
    if (!this.held) this.yaw += this.yawV * dt;
    this.yawV *= 1 - follow(3.2);
    this.near += (this.nearTo - this.near) * follow(7);
    this.carry += ((this.stance === 'ease' ? 1 : 0) - this.carry) * follow(5);
    this.ads += ((this.stance === 'aim' || this.stance === 'crouch' ? 1 : 0) - this.ads) * follow(5);
    const t = this.t, w = calm ? 0 : 1;
    // now and then a look across the hall, otherwise at whoever is looking
    const g = clamp((Math.sin(t * 0.21) - 0.55) / 0.2, 0, 1), away = 0.34 * g * g * (3 - 2 * g) * this.carry * w;
    const front = Math.PI + this.yaw, st: RigState = {
      pos: this.at,
      yaw: front + away - 0.06 + Math.sin(t * 0.33) * 0.02 * w,
      pitch: 0.05 * this.carry + Math.sin(t * 0.4) * 0.018 * w,
      body: front + 0.2 - 0.32 * this.ads,
      vel: Vector3.Zero(),
      onGround: true,
      stance: this.stance === 'crouch' ? 1 : 0,
      sprinting: false,
      ads: this.ads,
      reloading: false,
      reloadT: 0,
      alive: true,
      mantle: false,
      fireKick: 0,
      swapT: 0,
      carry: this.carry,
    };
    r.update(st, dt);
    void eye;
  }

  /** Where the head is, for coming closer. */
  get head(): Vector3 {
    return this.rig?.headPos ?? this.at.add(new Vector3(0, 1.65, 0));
  }

  dispose(): void {
    this.rig?.dispose();
    this.rig = null;
    this.wide.dispose();
    this.feet.dispose();
  }
}
