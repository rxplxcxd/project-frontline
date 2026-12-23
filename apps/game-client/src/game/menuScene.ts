import { Color3, PointLight, Vector3 } from '../engine/babylon';
import { selectScenario, type Profile } from '@frontline/game-core';
import { view } from '../core/viewport';
import { CharacterRig, type RigState } from '../engine/characters';
import type { Stage } from '../engine/stage';

/**
 * Main-menu backdrop: the real map, a slow cinematic camera and the featured
 * operation's operators standing on deck. Doubles as the gunsmith showcase.
 */
export class MenuScene {
  private rigs: CharacterRig[] = [];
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

  constructor(private stage: Stage) {
    // studio lights for the menu operators only (map lighting stays untouched)
    this.key = new PointLight('menuKey', Vector3.Zero(), stage.scene);
    this.key.diffuse = new Color3(1, 0.86, 0.72);
    this.key.specular = new Color3(0.6, 0.55, 0.5);
    this.key.range = 14;
    this.rim = new PointLight('menuRim', Vector3.Zero(), stage.scene);
    this.rim.diffuse = new Color3(0.55, 0.75, 1);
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

  enter(profile: Profile, modeId: string): void {
    this.active = true;
    const map = this.stage.map;
    const sc = selectScenario(map.id, modeId);
    // without a connection the sky that is there has to do
    this.stage.setVariant(sc.operation.map === map.id ? sc.operation.variant : 'fog_dawn').catch((e) => console.warn('[menu]', e));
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
    const spots = [
      { f: fac[0], look: looks[0]!, dx: 0.0, dz: 0, yaw: Math.PI / 2, w: profile.primary },
      { f: fac[0], look: looks[0]! + 1, dx: -0.9, dz: -1.25, yaw: Math.PI / 2 + 0.35, w: 'vx9' },
      { f: fac[0], look: looks[0]! + 2, dx: -1.1, dz: 1.35, yaw: Math.PI / 2 - 0.3, w: 'm12' },
    ];
    spots.forEach((s, i) => {
      const rig = new CharacterRig(this.stage.scene, this.stage.factory, this.stage.tpl, 'menu' + i);
      rig.setLook(s.f, s.look);
      rig.setWeapon(s.w);
      (rig as unknown as { menuSpot: typeof s }).menuSpot = s;
      this.rigs.push(rig);
    });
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
    this.rigs.forEach((r, i) => r.setLook(factionId, look + i));
    this.lightTargets();
  }

  setHeroWeapon(id: string): void {
    this.rigs[0]?.setWeapon(id);
  }

  setMode(m: 'lobby' | 'gunsmith' | 'operator'): void {
    this.mode = m;
    if (m !== 'gunsmith') this.stage.viewmodel.setHidden(true);
  }

  leave(): void {
    this.active = false;
    this.key.setEnabled(false);
    this.rim.setEnabled(false);
    this.clearRigs();
    this.stage.viewmodel.setHidden(true);
  }

  private clearRigs(): void {
    for (const r of this.rigs) r.dispose();
    this.rigs = [];
  }

  update(dt: number): void {
    if (!this.active) return;
    this.t += dt;
    const cam = this.stage.renderer.camera;
    const h = this.hero;
    // camera: slow breathing orbit, framing depends on the screen
    let yawC: number, dist: number, height: number, look: Vector3;
    if (this.mode === 'gunsmith') {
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
    const want = new Vector3(h.x + Math.sin(yawC) * dist, h.y + height, h.z + Math.cos(yawC) * dist);
    // keep the camera out of walls
    const dir = want.subtract(look);
    const len = dir.length();
    dir.scaleInPlace(1 / len);
    const hit = this.stage.world.raycast({ x: look.x, y: look.y, z: look.z }, { x: dir.x, y: dir.y, z: dir.z }, len, 1 | 2);
    if (hit) want.copyFrom(look.add(dir.scale(Math.max(0.6, hit.t - 0.3))));
    const k = 1 - Math.exp(-dt * 2.2);
    if (this.camPos.lengthSquared() === 0) {
      this.camPos.copyFrom(want);
      this.camTarget.copyFrom(look);
    }
    this.camPos.addInPlace(want.subtract(this.camPos).scale(k));
    this.camTarget.addInPlace(look.subtract(this.camTarget).scale(k));
    cam.position.copyFrom(this.camPos);
    cam.setTarget(this.camTarget);
    cam.fov = 0.9;
    this.stage.atmosphere.update(dt, cam.position, h.y);
    this.adjust(dt);
    this.stage.mapRenderer.update(dt, this.stage.atmosphere.lightningFlash, cam.position);
    this.stage.objectives.update(dt);
    this.stage.effects.update(dt);
    // operators: idle stance, breathing, occasionally glance at the camera
    this.rigs.forEach((r, i) => {
      const s = (r as unknown as { menuSpot: { dx: number; dz: number; yaw: number } }).menuSpot;
      const pos = new Vector3(h.x + s.dx, h.y, h.z + s.dz);
      const glance = Math.sin(this.t * 0.23 + i * 2.1) > 0.6 ? 0.25 : 0;
      const st: RigState = {
        pos,
        yaw: s.yaw + glance * (i === 1 ? -1 : 1),
        pitch: 0.12 + Math.sin(this.t * 0.4 + i) * 0.03,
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
