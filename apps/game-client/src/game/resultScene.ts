import { personOf } from '@frontline/game-core';
import { Color3, PointLight, Vector3 } from '../engine/babylon';
import { view } from '../core/viewport';
import type { CharacterRig, RigState } from '../engine/characters';
import type { Stage } from '../engine/stage';
import { isWin, type MatchReport } from '../ui/results/report';
import type { Stand } from '../ui/results/screen';

/** Somebody who stands there: how far behind the player, on which side of them (seen from behind), where they look and what they carry. */
interface Spot {
  f: string;
  look: number;
  w: string;
  dx: number;
  side: number;
  yaw: number;
}

/**
 * Behind the results of a match: the map it was fought on, under the same sky, and the player standing
 * there; with the best of the squad when it was won, alone when it was lost.
 */
export class ResultScene {
  private rigs: { rig: CharacterRig; at: Spot }[] = [];
  /** The match whose results are on the screen. */
  private match: MatchReport | null = null;
  private stand: Stand = { x: 0.16, half: 0.13, top: 0.24, bottom: 0.92 };
  private t = 0;
  private hero = new Vector3(-60, 0, 0);
  private camPos = new Vector3();
  private camTarget = new Vector3();
  active = false;

  private key: PointLight;
  private rim: PointLight;

  constructor(private stage: Stage) {
    // studio lights for these people only (map lighting stays untouched)
    this.key = new PointLight('menuKey', Vector3.Zero(), stage.scene);
    this.key.specular = new Color3(0.6, 0.55, 0.5);
    this.key.range = 14;
    this.rim = new PointLight('menuRim', Vector3.Zero(), stage.scene);
    this.rim.specular = new Color3(0.7, 0.8, 1);
    this.rim.range = 10;
    this.key.setEnabled(false);
    this.rim.setEnabled(false);
  }

  private lightTargets(): void {
    const meshes = [...this.stage.factory.sourceMeshes(), ...this.stage.factory.sources];
    this.key.includedOnlyMeshes = meshes;
    this.rim.includedOnlyMeshes = meshes;
  }

  /** `match`: the one that has just been played; `camos`: what the player's weapons wear. */
  enter(match: MatchReport, camos: Record<string, string> = {}): void {
    this.active = true;
    this.match = match;
    const show = this.stage.map.showcase?.pos ?? { x: -60, y: 0, z: 0 };
    this.hero.set(show.x, show.y, show.z);
    this.camPos.setAll(0);
    this.stage.viewmodel.setHidden(true);
    this.stage.atmosphere.indoor = false;
    const g = this.stage.world.groundHeight(this.hero.x, this.hero.z, 3, 8, 0.3);
    if (g !== null && Number.isFinite(g)) this.hero.y = g;
    this.clearRigs();
    this.rigs = cast(match).map((at, i) => {
      const who = personOf(at.f, at.look), rig = this.stage.factory.figure('menu' + i, who), { weaponPics } = this.stage.renderer.quality;
      rig.onWear = () => this.lightTargets();
      // the player stands in front of everybody and is looked at the longest
      this.stage.people.want(who, i ? Math.min(1024, weaponPics) : weaponPics).catch(() => {});
      rig.setWeapon(at.w, i ? null : this.stage.camo(camos[at.w]));
      this.stage.fine.want(at.w);
      return { rig, at };
    });
    // a defeat stands in colder light
    const cold = !isWin(match.outcome) && match.outcome !== 'training';
    this.key.diffuse = cold ? new Color3(0.74, 0.86, 1) : new Color3(1, 0.86, 0.72);
    this.rim.diffuse = cold ? new Color3(0.5, 0.68, 0.95) : new Color3(0.55, 0.75, 1);
    const h = this.hero;
    this.key.position.set(h.x + 3.2, h.y + 2.8, h.z - 2.2);
    this.rim.position.set(h.x - 2.6, h.y + 2.4, h.z + 1.6);
    this.key.setEnabled(true);
    this.rim.setEnabled(true);
    this.lightTargets();
    this.level = 0;
  }

  /** Strength of the two lights, following slowly what the place itself gives. */
  private level = 0;
  /**
   * They add what the operators lack and no more: white cloth must not glow in a lit room, and dark
   * gear must not vanish on a deck at night.
   */
  private adjust(dt: number): void {
    const a = this.stage.atmosphere.ambient(new Vector3(this.hero.x, this.hero.y + 1.3, this.hero.z)), has = a.r * 0.3 + a.g * 0.6 + a.b * 0.1;
    const want = Math.min(0.55, Math.max(0.12, 0.66 / this.stage.scene.imageProcessingConfiguration.exposure - has));
    this.level = this.level ? this.level + (want - this.level) * (1 - Math.exp(-dt * 1.5)) : want;
    this.key.intensity = this.level * 4.4;
    this.rim.intensity = this.level * 5.4;
  }

  /** Where the results leave room for the player. */
  place(s: Stand): void {
    this.stand = s;
  }

  leave(): void {
    this.active = false;
    this.match = null;
    this.key.setEnabled(false);
    this.rim.setEnabled(false);
    this.clearRigs();
    this.stage.viewmodel.setHidden(true);
  }

  private clearRigs(): void {
    for (const r of this.rigs) r.rig.dispose();
    this.rigs = [];
    this.stage.contact?.clear();
  }

  update(dt: number): void {
    const m = this.match;
    if (!this.active || !m) return;
    this.t += dt;
    const cam = this.stage.renderer.camera, h = this.hero;
    // from how much of the picture the figure is to fill follows how far away the camera is, and
    // from where it is to stand how far beside it the camera looks
    const a = view.w / Math.max(1, view.h), at = this.stand, won = isWin(m.outcome), lost = !won && m.outcome !== 'training', fov = a > 1 ? 0.9 : 0.52;
    const wide = 2 * Math.tan(fov / 2), share = Math.max(0.25, at.bottom - at.top), drift = Math.sin(this.t * 0.17);
    const away = (1.86 * a) / (wide * share);
    /** How far beside the player (in metres) somebody stands who is seen `d` of the picture beside them from `back` metres behind. */
    const beside = (back: number, d: number): number => (at.x - 0.5) * wide * back + d * wide * (away + back);
    const dist = away + drift * 0.06, yawC = Math.PI / 2 + Math.sin(this.t * 0.11) * 0.035;
    // winners are looked up to; how far the camera tilts brings the middle of the figure to its height in the picture
    const height = won ? 0.86 : 1.42, tilt = Math.atan((0.93 - height) / dist) - Math.atan(((1 - at.top - at.bottom) * wide) / (2 * a));
    const look = new Vector3(h.x, h.y + height + Math.tan(tilt) * dist, h.z + (0.5 - at.x) * wide * dist);
    const want = new Vector3(h.x + Math.sin(yawC) * dist, h.y + height, look.z + Math.cos(yawC) * dist);
    // keep the camera out of walls; it may look at the floor in front of the figure, but the figure must stay in sight
    const eye = new Vector3(h.x, h.y + 1.15, h.z), dir = want.subtract(eye);
    const len = dir.length();
    dir.scaleInPlace(1 / len);
    const hit = this.stage.world.raycast({ x: eye.x, y: eye.y, z: eye.z }, { x: dir.x, y: dir.y, z: dir.z }, len, 1 | 2);
    if (hit) want.copyFrom(eye.add(dir.scale(Math.max(0.6, hit.t - 0.3))));
    const k = 1 - Math.exp(-dt * 2.2);
    if (this.camPos.lengthSquared() === 0) {
      this.camPos.copyFrom(want);
      this.camTarget.copyFrom(look);
    }
    this.camPos.addInPlace(want.subtract(this.camPos).scale(k));
    this.camTarget.addInPlace(look.subtract(this.camTarget).scale(k));
    cam.position.copyFrom(this.camPos);
    cam.setTarget(this.camTarget);
    cam.fov = fov;
    this.stage.atmosphere.update(dt, cam.position, h.y);
    this.adjust(dt);
    this.stage.mapRenderer.update(dt, this.stage.atmosphere.lightningFlash, cam.position);
    this.stage.objectives.update(dt);
    this.stage.effects.update(dt);
    // idle stance, breathing, now and then a glance aside
    const { contact, world } = this.stage;
    contact.begin();
    this.rigs.forEach(({ rig: r, at: s }, i) => {
      const pos = new Vector3(h.x + s.dx, h.y, h.z + (s.side ? beside(-s.dx, s.side * Math.min(0.13, at.half * 0.72)) : 0));
      const g = Math.min(1, Math.max(0, (Math.sin(this.t * 0.23 + i * 2.1) - 0.5) / 0.25)), glance = 0.1 * g * g * (3 - 2 * g);
      // everyone faces the camera, wherever it had to go
      const face = Math.atan2(cam.position.x - pos.x, cam.position.z - pos.z) - Math.PI / 2;
      const st: RigState = {
        pos,
        yaw: s.yaw + face + glance * (i === 1 ? -1 : 1),
        pitch: (lost ? 0.2 : 0.04) + Math.sin(this.t * 0.4 + i) * 0.03,
        vel: Vector3.Zero(),
        onGround: true,
        stance: 0,
        sprinting: false,
        ads: 0,
        reloading: false,
        reloadT: 0,
        alive: true,
        mantle: false,
        fireKick: 0,
        swapT: 0,
        carry: 1,
      };
      r.update(st, dt);
      r.setTint(this.stage.sampleLight(new Vector3(pos.x, pos.y + 1.2, pos.z)));
      contact.add(r, world, cam.position);
    });
    contact.end();
  }
}

/** Who stands there after a match: the player, and after a good one the two best next to them. */
function cast(m: MatchReport): Spot[] {
  const me = m.rows.find((r) => r.id === m.me);
  if (!me) return [];
  const spot = (r: MatchReport['rows'][number], dx: number, side: number, yaw: number): Spot => ({ f: r.faction, look: r.look, w: r.primary, dx, side, yaw: Math.PI / 2 + yaw });
  const by = isWin(m.outcome) ? m.rows.filter((r) => r !== me && (m.mode.teams ? r.team === me.team : true)).slice(0, 2) : [];
  return [spot(me, 0, 0, -0.12), ...by.map((r, i) => spot(r, -1.05, i ? 1 : -1, i ? -0.3 : 0.22))];
}
