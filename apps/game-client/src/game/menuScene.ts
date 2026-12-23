import { Color3, PointLight, Vector3 } from '../engine/babylon';
import { selectScenario, type Profile } from '@frontline/game-core';
import { view } from '../core/viewport';
import { CharacterRig, type RigState } from '../engine/characters';
import type { Stage } from '../engine/stage';
import { isWin, type MatchReport } from '../ui/results/report';
import type { Stand } from '../ui/results/screen';

/** Somebody who stands there: offset from the middle, where they look, and what they carry. */
interface Spot {
  f: string;
  look: number;
  w: string;
  dx: number;
  dz: number;
  yaw: number;
  /** After a match: on which side of the player they are seen, from behind. */
  side?: number;
}

/**
 * Main-menu backdrop: the real map, a slow cinematic camera and the featured
 * operation's operators standing on deck. Doubles as the gunsmith showcase, and after a match the
 * player stands there: with the best of the squad when it was won, alone when it was lost.
 */
export class MenuScene {
  private rigs: { rig: CharacterRig; at: Spot }[] = [];
  /** The match whose results are on the screen. */
  private match: MatchReport | null = null;
  private stand: Stand = { x: 0.16, half: 0.13, top: 0.24, bottom: 0.92 };
  private t = 0;
  private spin = 0.6;
  private hero = new Vector3(-60, 0, 0);
  private camPos = new Vector3();
  private camTarget = new Vector3();
  private mode: 'lobby' | 'gunsmith' | 'operator' = 'lobby';
  inspectWeapon: { id: string; loadout: Record<string, string> } | null = null;
  active = false;

  private key: PointLight;
  private rim: PointLight;

  /** Results are being shown here. */
  get afterMatch(): boolean {
    return !!this.match;
  }

  constructor(private stage: Stage) {
    // studio lights for the menu operators only (map lighting stays untouched)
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
    const meshes = [...this.stage.factory.sourceMeshes()];
    for (const t of this.stage.tpl.weapons.values()) for (const p of [...t.body, ...t.mag, ...t.bolt]) meshes.push(p.mesh);
    this.key.includedOnlyMeshes = meshes;
    this.rim.includedOnlyMeshes = meshes;
  }

  /** `match`: the one that has just been played; its people stand where they fought, under the same sky. */
  enter(profile: Profile, modeId: string, match: MatchReport | null = null): void {
    this.active = true;
    this.match = match;
    const map = this.stage.map;
    const sc = selectScenario(map.id, modeId);
    // without a connection the sky that is there has to do
    if (!match) this.stage.setVariant(sc.operation.map === map.id ? sc.operation.variant : 'fog_dawn').catch((e) => console.warn('[menu]', e));
    const show = map.showcase?.pos ?? { x: -60, y: 0, z: 0 };
    this.hero.set(show.x, show.y, show.z);
    this.camPos.setAll(0);
    this.stage.viewmodel.setHidden(true);
    this.stage.atmosphere.indoor = false;
    const g = this.stage.world.groundHeight(this.hero.x, this.hero.z, 3, 8, 0.3);
    if (g !== null && Number.isFinite(g)) this.hero.y = g;
    this.clearRigs();
    const fac = sc.teamFactions;
    const looks = [(Number(profile.settings[`look.${fac[0]}`] ?? 0)) | 0, 1, 2];
    const spots: Spot[] = match ? cast(match) : [
      { f: fac[0], look: looks[0]!, dx: 0.0, dz: 0, yaw: Math.PI / 2, w: profile.primary },
      { f: fac[0], look: looks[0]! + 1, dx: -0.9, dz: -1.25, yaw: Math.PI / 2 + 0.35, w: 'vx9' },
      { f: fac[0], look: looks[0]! + 2, dx: -1.1, dz: 1.35, yaw: Math.PI / 2 - 0.3, w: 'm12' },
    ];
    this.rigs = spots.map((at, i) => {
      const rig = new CharacterRig(this.stage.scene, this.stage.factory, this.stage.tpl, 'menu' + i);
      rig.setLook(at.f, at.look);
      rig.setWeapon(at.w);
      return { rig, at };
    });
    // a defeat stands in colder light
    const cold = !!match && !isWin(match.outcome) && match.outcome !== 'training';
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

  setFaction(profile: Profile, factionId: string): void {
    const look = Number(profile.settings[`look.${factionId}`] ?? 0) | 0;
    this.rigs.forEach((r, i) => r.rig.setLook(factionId, look + i));
    this.lightTargets();
  }

  setHeroWeapon(id: string): void {
    this.rigs[0]?.rig.setWeapon(id);
  }

  /** Where the results leave room for the player. */
  place(s: Stand): void {
    this.stand = s;
  }

  setMode(m: 'lobby' | 'gunsmith' | 'operator'): void {
    this.mode = m;
    if (m !== 'gunsmith') this.stage.viewmodel.setHidden(true);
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
  }

  update(dt: number): void {
    if (!this.active) return;
    this.t += dt;
    const cam = this.stage.renderer.camera;
    const h = this.hero;
    // camera: slow breathing orbit, framing depends on the screen
    let yawC: number, dist: number, height: number, look: Vector3, fov = 0.9;
    /** After a match: how far beside the player (in metres) somebody stands who is seen `share` of the picture beside them from `back` metres behind. */
    let beside = (_back: number, _share: number): number => 0;
    if (this.match) {
      // from how much of the picture the figure is to fill follows how far away the camera is, and
      // from where it is to stand how far beside it the camera looks
      const a = view.w / Math.max(1, view.h), s = this.stand, won = isWin(this.match.outcome);
      fov = a > 1 ? 0.9 : 0.52;
      const wide = 2 * Math.tan(fov / 2), share = Math.max(0.25, s.bottom - s.top), drift = Math.sin(this.t * 0.17);
      const away = (1.86 * a) / (wide * share);
      beside = (back, d) => (s.x - 0.5) * wide * back + d * wide * (away + back);
      dist = away + drift * 0.06;
      yawC = Math.PI / 2 + Math.sin(this.t * 0.11) * 0.035;
      // winners are looked up to; how far the camera tilts brings the middle of the figure to its height in the picture
      height = won ? 0.86 : 1.42;
      const tilt = Math.atan((0.93 - height) / dist) - Math.atan(((1 - s.top - s.bottom) * wide) / (2 * a));
      look = new Vector3(h.x, h.y + height + Math.tan(tilt) * dist, h.z + (0.5 - s.x) * wide * dist);
    } else if (this.mode === 'gunsmith') {
      yawC = Math.PI / 2 + 0.25 + Math.sin(this.t * 0.07) * 0.05;
      dist = 6.2;
      height = 2.1;
      look = new Vector3(h.x - 1.5, h.y + 1.6, h.z + 1.4);
    } else if (this.mode === 'operator') {
      yawC = Math.PI / 2 + 0.12 + Math.sin(this.t * 0.1) * 0.1;
      dist = 3.4;
      height = 1.55;
      look = new Vector3(h.x, h.y + 1.15, h.z - 0.3);
    } else {
      yawC = Math.PI / 2 + 0.35 + Math.sin(this.t * 0.06) * 0.22;
      dist = 5.4 + Math.sin(this.t * 0.05) * 0.4;
      height = 1.7 + Math.sin(this.t * 0.09) * 0.15;
      look = new Vector3(h.x, h.y + 1.25, h.z - 1.6);
    }
    const want = new Vector3(h.x + Math.sin(yawC) * dist, h.y + height, (this.match ? look.z : h.z) + Math.cos(yawC) * dist);
    // keep the camera out of walls (after a match it may look at the floor in front of the figure: the figure must stay in sight)
    const eye = this.match ? new Vector3(h.x, h.y + 1.15, h.z) : look, dir = want.subtract(eye);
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
    // operators: idle stance, breathing, occasionally glance at the camera
    const lost = !!this.match && !isWin(this.match.outcome) && this.match.outcome !== 'training';
    this.rigs.forEach(({ rig: r, at: s }, i) => {
      const pos = new Vector3(h.x + s.dx, h.y, h.z + (s.side ? beside(-s.dx, s.side * Math.min(0.13, this.stand.half * 0.72)) : s.dz));
      const g = Math.min(1, Math.max(0, (Math.sin(this.t * 0.23 + i * 2.1) - 0.5) / 0.25)), glance = 0.25 * g * g * (3 - 2 * g);
      // after a match everyone faces the camera, wherever it had to go
      const face = this.match ? Math.atan2(cam.position.x - pos.x, cam.position.z - pos.z) - Math.PI / 2 : 0;
      const st: RigState = {
        pos,
        yaw: s.yaw + face + glance * (this.match ? 0.4 : 1) * (i === 1 ? -1 : 1),
        pitch: (lost ? 0.2 : this.match ? 0.04 : 0.1) + Math.sin(this.t * 0.4 + i) * 0.03,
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
    });
    // gunsmith weapon
    if (this.mode === 'gunsmith' && this.inspectWeapon) {
      this.spin += dt * 0.35;
      this.stage.viewmodel.setHidden(false);
      const wide = view.w / Math.max(1, view.h);
      // a long weapon stands further away, so that it fits between the lists
      const off = new Vector3(wide > 1.2 ? 0.16 : 0, wide > 1.2 ? 0.12 : 0.2, Math.max(2.6, 2.05 * (this.stage.viewmodel.reach + 0.4)));
      this.stage.viewmodel.inspect(dt, Math.PI / 2 + Math.sin(this.spin) * 0.6 + 0.15, off, 0.06 + Math.sin(this.spin * 0.7) * 0.05);
    }
  }
}

/** Who stands there after a match: the player, and after a good one the two best next to them. */
function cast(m: MatchReport): Spot[] {
  const me = m.rows.find((r) => r.id === m.me);
  if (!me) return [];
  const spot = (r: MatchReport['rows'][number], dx: number, side: number, yaw: number): Spot => ({ f: r.faction, look: r.look, w: r.primary, dx, dz: 0, side, yaw: Math.PI / 2 + yaw });
  const by = isWin(m.outcome) ? m.rows.filter((r) => r !== me && (m.mode.teams ? r.team === me.team : true)).slice(0, 2) : [];
  return [spot(me, 0, 0, -0.12), ...by.map((r, i) => spot(r, -1.05, i ? 1 : -1, i ? -0.3 : 0.22))];
}
