import { crewOf, personOf } from '@frontline/game-core';
import { Vector3, type AbstractMesh, type CubeTexture } from '../../engine/babylon';
import { CharacterRig, type RigState } from '../../engine/characters';
import type { Paint } from '../../engine/paint';
import type { Stage } from '../../engine/stage';
import { worldPlugin } from '../../engine/world/worldLight';
import { Shade } from './shade';

/** How somebody on the platform stands: the weapon low, in the hands, at the eye, or kneeling with it. */
export type Stance = 'ease' | 'ready' | 'aim' | 'crouch';
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/**
 * How strong the lamps are and how much of the hall's light is left: a photographer gives people shape with lamps, not with light
 * from everywhere, and turns them down for snow camouflage and white shirts, which throw back far more of it than navy cloth.
 */
const LIGHT: [lamps: number, around: number] = [2, 0.45], BRIGHT: Record<string, [number, number]> = { northstar: [1, 0.38], hct_1: [1.2, 0.4], hct_2: [1.4, 0.42] };

/** The operator on the ready platform: the same people, weapons and movements as in a match. */
export class Ready {
  private rig: CharacterRig | null = null;
  /** Whoever comes next stands there unseen until everything they wear can be drawn: nobody appears without hair. */
  private next: CharacterRig | null = null;
  private readonly wide: Shade;
  private readonly feet: Shade;
  private who = '';
  private weapon: [id: string, paint: Paint | null] | null = null;
  private away = false;
  private gone = false;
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
    for (const s of [this.wide, this.feet]) s.mesh.setEnabled(false);
  }

  get drawn(): AbstractMesh[] {
    return [...(this.rig?.parts ?? []), ...(this.next?.parts ?? []), this.wide.mesh, this.feet.mesh];
  }
  /** Whoever was asked for is still on their way. */
  get coming(): boolean {
    return !this.away && !!this.who && this.rig?.person !== this.who;
  }

  set(faction: string, look: number, weapon: string, camo?: string | null): void {
    const s = this.stage, who = personOf(faction, look);
    s.fine.want(weapon);
    this.weapon = [weapon, s.camo(camo)];
    for (const r of [this.rig, this.next]) r?.setWeapon(...this.weapon);
    if (who !== this.who || this.away) {
      this.who = who;
      this.away = false;
      s.people.want(who, s.renderer.quality.weaponPics).then(() => this.who === who && !this.gone && this.invite(who), (e: unknown) => {
        if (this.who !== who) return;
        // the last one stays where they are, and the next click asks once more
        this.away = true;
        console.info(`[people] ${who} did not come:`, e);
      });
    }
    this.changed();
  }

  /** The others of a side: they are the ones most likely looked at next. */
  ahead(faction: string): void {
    for (const who of crewOf(faction)) this.stage.people.want(who).catch(() => {});
  }

  private invite(who: string): void {
    this.next?.dispose();
    this.next = null;
    if (this.rig?.person !== who) {
      const r = (this.next = this.stage.factory.figure(this.rig?.id === 'ready' ? 'readyNext' : 'ready', who));
      for (const m of r.materials) {
        m.reflectionTexture = this.env;
        [m.directIntensity, m.environmentIntensity] = BRIGHT[who] ?? BRIGHT[who.replace(/_\d+$/, '')] ?? LIGHT;
        // here everybody can be seen well enough
        const w = worldPlugin(m);
        if (w) w.lift = 1;
      }
      r.setWeapon(...this.weapon!);
      r.setVisible(false);
    }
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

  /** Whoever was asked for takes the place, once everything of them can be drawn. Also asked while nothing is drawn yet. */
  arrive(): void {
    if (this.next?.parts.every((m) => m.isReady(true))) {
      this.rig?.dispose();
      this.rig = this.next;
      this.next = null;
      this.rig.setVisible(true);
      for (const s of [this.wide, this.feet]) s.mesh.setEnabled(true);
      this.changed();
    }
  }

  update(dt: number, eye: Vector3, calm: boolean): void {
    this.arrive();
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
      alive: true,
      mantle: false,
      fireKick: 0,
      swapT: 0,
      carry: this.carry,
      // the eyes find whoever is looking before the head does; over the sights they look where the weapon points
      look: away > 0.1 || this.ads > 0.4 ? undefined : eye,
    };
    r.update(st, dt);
  }

  /** Where the head is, for coming closer. */
  get head(): Vector3 {
    return this.rig?.headPos ?? this.at.add(new Vector3(0, 1.65, 0));
  }

  dispose(): void {
    this.gone = true;
    for (const r of [this.rig, this.next]) r?.dispose();
    this.rig = this.next = null;
    this.wide.dispose();
    this.feet.dispose();
  }
}
