import { Color3, Vector3, type HavokPlugin } from './babylon';
import { buildCollision, FACTIONS, getMap, type CollisionWorld, type Destruction, type MapDef, type Drop, type MapVariant, type MapVariantId, type Smoke } from '@frontline/game-core';
import type { Settings } from '../core/store';
import { loadTemplates, type Templates } from './assets';
import { Atmosphere } from './atmosphere';
import { CharacterFactory, CharacterRig } from './characters';
import { Blasts } from './blasts';
import { Debris } from './debris';
import { Effects, ObjectiveVisuals } from './effects';
import { GearFx } from './gearFx';
import { Impacts } from './impacts';
import { PuffSystem } from './puffs';
import { MapRenderer } from './mapRenderer';
import { MaterialLibrary, texFromSet } from './materials';
import { holdLightLimits } from './lightLimit';
import { initPhysics, StaticWorld } from './physics';
import { Renderer } from './renderer';
import { camoTexture, generate, type TexSet } from './textures';
import { COSMETICS } from '@frontline/game-core';
import { Sparks } from './sparks';
import { Viewmodel } from './viewmodel';
import { loadFaceBits } from './world/lightAssets';
import { FAR_SURFACES, isFar } from './world/skyline';
import { DestructionView } from './wreck/view';
import { installWorldLight } from './world/worldLight';

export type Progress = (f: number, label: string) => void;

/** Everything 3D that lives for the whole session: renderer, map, atmosphere, assets. */
export class Stage {
  renderer!: Renderer;
  physics: HavokPlugin | null = null;
  mats!: MaterialLibrary;
  tpl!: Templates;
  map!: MapDef;
  world!: CollisionWorld;
  mapRenderer!: MapRenderer;
  atmosphere!: Atmosphere;
  effects!: Effects;
  /** Smoke, dust and fire sprites; loose pieces; explosions; grenades, clouds and pouches. */
  puffs!: PuffSystem;
  debris!: Debris;
  sparks!: Sparks;
  /** Bullet marks and what a surface gives off when it is hit. */
  impacts!: Impacts;
  blasts!: Blasts;
  gearFx!: GearFx;
  /** Holes, ruins and debris (packages/game-core/src/destruction). */
  wreck!: DestructionView;
  objectives!: ObjectiveVisuals;
  factory!: CharacterFactory;
  viewmodel!: Viewmodel;
  variant: MapVariantId = 'storm_night';
  /** The weather the map stands in the light of. */
  private lit: MapVariant | null = null;
  /** Stands in for all opponents, unseen: a shader is thrown away with the last figure that uses it, so one always stays. */
  private stand: CharacterRig | null = null;
  /** Collision for ragdolls. */
  staticWorld: StaticWorld | null = null;

  async boot(canvas: HTMLCanvasElement, settings: Settings, base: string, progress: Progress, mapId = 'blackwater'): Promise<void> {
    progress(0.02, 'Starting renderer');
    this.renderer = new Renderer(canvas, settings);
    const scene = this.renderer.scene;
    const q = this.renderer.quality;
    installWorldLight();
    holdLightLimits(scene);
    scene.blockMaterialDirtyMechanism = true;
    progress(0.05, 'Starting physics');
    const physP = q.physicsProps || q.ragdolls ? initPhysics(scene) : Promise.resolve(null);
    progress(0.08, 'Painting materials');
    const first = getMap(mapId);
    this.mats = new MaterialLibrary(scene, q, base);
    const matsP = this.mats.init(visualsOf(first), (f) => progress(0.08 + f * 0.3, 'Painting materials'));
    const tplP = loadTemplates(scene, base, (f, l) => progress(0.4 + f * 0.3, `Loading ${l}`));
    const terrainP = first.terrain ? this.mats.ensureTerrain() : Promise.resolve();
    const [phys, , tpl] = await Promise.all([physP, matsP, tplP, terrainP]);
    this.physics = phys;
    this.tpl = tpl;
    progress(0.72, `Building ${first.name.charAt(0)}${first.name.slice(1).toLowerCase()}`);
    await nextFrame();
    this.map = first;
    this.world = buildCollision(this.map);
    this.mapRenderer = new MapRenderer(scene, this.map, this.mats, tpl, q, this.world, await loadFaceBits(base, first));
    this.mapRenderer.build();
    progress(0.84, 'Weather systems');
    await nextFrame();
    const water = generate('water_normal', q.texSize >= 1024 ? 512 : 256);
    const waterTex = texFromSet(scene, water, 'water', 4).normal;
    this.atmosphere = new Atmosphere(scene, q, this.map, waterTex, base, (v) => this.renderer.expose(v));
    this.atmosphere.useTerrain(this.mapRenderer.terrain);
    this.renderer.setMinFar(this.map.terrain ? 3400 : 0);
    await this.setVariant(defaultVariant(this.map));
    this.atmosphere.enableShadows(() => this.mapRenderer.shadowCasters());
    if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
    this.puffs = new PuffSystem(scene, base, q.particles < 8 ? 150 : q.particles < 12 ? 240 : 340);
    this.puffs.place = (x, y, z) => this.atmosphere.light.share(x, y, z);
    this.effects = new Effects(scene, q, this.world, this.puffs);
    this.debris = new Debris(scene, this.world, q.particles < 8 ? 36 : 90, (vis) => this.mats.get(vis));
    this.sparks = new Sparks(scene, this.world, q.particles < 8 ? 70 : q.particles < 12 ? 140 : 220);
    this.blasts = new Blasts(scene, base, q, this.world, this.puffs, this.debris, this.sparks);
    this.gearFx = new GearFx(scene, tpl.props, q, this.world, this.puffs, this.blasts, (p) => this.sampleLight(p));
    this.wreck = this.wreckage();
    this.syncSmokeLight();
    this.objectives = new ObjectiveVisuals(scene, tpl.props.get('dogtag'), tpl.props.get('beacon'));
    this.factory = new CharacterFactory(scene, tpl);
    // viewmodel clones the weapon templates before any instanced buffers get registered
    this.viewmodel = new Viewmodel(scene, this.renderer.camera, tpl);
    if (phys) this.staticWorld = new StaticWorld(scene, this.map, this.world);
    scene.blockMaterialDirtyMechanism = false;
    progress(0.95, 'Compiling shaders');
    await this.warm();
    progress(1, 'Ready');
  }

  /**
   * Swaps the loaded map (geometry, lights, collision, physics, atmosphere). Shared
   * materials, prop templates and characters stay; new materials are painted on demand.
   */
  async loadMap(id: string, progress: Progress = () => {}): Promise<boolean> {
    const map = getMap(id);
    if (map.id === this.map.id) return false;
    const scene = this.scene;
    progress(0.05, 'Painting materials');
    await this.mats.ensure(visualsOf(map), (f) => progress(0.05 + f * 0.55, 'Painting materials'));
    if (map.terrain) await this.mats.ensureTerrain();
    const bits = await loadFaceBits(this.mats.base, map);
    progress(0.65, `Building ${map.name}`);
    scene.blockMaterialDirtyMechanism = true;
    this.staticWorld?.dispose();
    this.staticWorld = null;
    this.wreck.dispose();
    this.impacts.dispose();
    this.mapRenderer.dispose();
    this.lit = null;
    this.effects.reset();
    this.objectives.clear();
    this.map = map;
    this.world = buildCollision(map);
    this.mapRenderer = new MapRenderer(scene, map, this.mats, this.tpl, this.renderer.quality, this.world, bits);
    this.mapRenderer.build();
    this.effects.setWorld(this.world);
    this.puffs.clear();
    this.debris.setWorld(this.world);
    this.sparks.setWorld(this.world);
    this.blasts.setWorld(this.world);
    this.gearFx.setWorld(this.world);
    this.wreck = this.wreckage();
    this.atmosphere.setMap(map, () => this.mapRenderer.shadowCasters());
    if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
    this.atmosphere.useTerrain(this.mapRenderer.terrain);
    this.renderer.setMinFar(map.terrain ? 3400 : 0);
    await this.setVariant(defaultVariant(map));
    if (this.physics) this.staticWorld = new StaticWorld(scene, map, this.world);
    scene.blockMaterialDirtyMechanism = false;
    progress(0.85, 'Compiling shaders');
    await this.warm();
    progress(1, 'Ready');
    return true;
  }

  /**
   * Builds every shader the match will need, so that nothing stalls the first shot or the first
   * explosion: also those of things that are drawn as copies and have none yet, and of an opponent.
   */
  private async warm(): Promise<void> {
    if (!this.stand) {
      this.stand = new CharacterRig(this.scene, this.factory, this.tpl, 'stand');
      this.stand.setLook(Object.keys(FACTIONS)[0]!, 0);
      this.stand.unlit().setVisible(false);
    }
    const copied = [this.effects, this.blasts, this.objectives, this.factory].flatMap((x) => x.sources), waiting = () => copied.filter((m) => !m.isReady(true, true)).length > 0;
    waiting();
    const end = performance.now() + 20000, pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // one surface that never gets ready must not keep anybody out of the match
    await Promise.race([this.scene.whenReadyAsync(), pause(20000)]);
    while (waiting() && performance.now() < end) await pause(16);
    if (performance.now() >= end) console.warn('[stage] not every shader was ready in time');
  }

  /** The last step before a match, behind its briefing card: the weather, what stands around the first place, and the shaders all of that needs. */
  async settle(variant: MapVariantId, at: { x: number; y: number; z: number }, progress: Progress = () => {}): Promise<void> {
    progress(0.9, 'Weather');
    await this.setVariant(variant);
    await this.mapRenderer.library?.prime(new Vector3(at.x, at.y + 1.6, at.z), 9000, (f) => progress(0.9 + f * 0.07, 'Furnishing'));
    progress(0.97, 'Compiling shaders');
    await this.warm();
    await this.lookAround(at);
    progress(1, 'Ready');
  }

  /** Draws the first place once in every direction. A graphics card puts off much of its work until a thing is drawn for the first time: textures, buffers, the last shaders. */
  private async lookAround(at: { x: number; y: number; z: number }): Promise<void> {
    const cam = this.renderer.camera, eye = new Vector3(at.x, at.y + 1.62, at.z);
    this.atmosphere.settleEye(eye);
    for (let i = 0; i < 4; i++) {
      cam.position.copyFrom(eye);
      cam.rotation.set(0, (i * Math.PI) / 2, 0);
      this.mapRenderer.update(0, 0, eye);
      this.atmosphere.update(0, eye, at.y);
      this.scene.render();
      await new Promise((r) => setTimeout(r));
    }
  }

  private wreckage(): DestructionView {
    const { scene, map, mats, debris, puffs, blasts, sparks, mapRenderer: renderer } = this, q = this.renderer.quality;
    const impacts = (this.impacts = new Impacts(scene, mats.base, q, this.world, map.boxes, puffs, debris, sparks));
    return new DestructionView({ scene, map, mats, renderer, impacts, sparks, debris, puffs, blasts, q, casters: this.atmosphere.changeCasters, solid: (a) => this.staticWorld?.changed(a) });
  }

  /** A match begins: what can break in it is drawn from its own state. */
  beginMatch(d: Destruction): void {
    for (const x of [this.effects, this.debris, this.sparks, this.impacts, this.blasts, this.gearFx]) x.setWorld(d.world);
    this.staticWorld?.setWorld(d.world);
    this.wreck.begin(d);
  }

  /** Changes the weather; resolves when its sky and light are loaded and on. */
  async setVariant(id: MapVariantId): Promise<void> {
    const v = this.map.variants[id] ?? this.map.variants[defaultVariant(this.map)]!;
    this.variant = v.id;
    await this.atmosphere.setVariant(v);
    // the menu, the briefing card and the match all ask for it: once is enough
    if (this.variant !== v.id || this.lit === v) return;
    this.lit = v;
    this.mapRenderer.relight();
    this.wreck?.relight();
    const dark = skyDarkness(v.sky.top);
    this.mapRenderer.setDarkness(dark);
    this.mapRenderer.lampGain = 0.7 + dark * 1.9;
    this.syncSmokeLight();
  }

  /** Smoke is lit by the same sun and sky as the map. */
  syncSmokeLight(): void {
    if (!this.puffs) return;
    const { moon, info } = this.atmosphere;
    if (!info) return;
    const sky = new Color3(...info.ambient), ground = new Color3(...info.haze).scale(0.45);
    this.puffs.light(moon.direction, new Color3(...info.sun).scale(0.8), sky.scale(0.75), ground);
  }

  /** Effects that live beside the match: grenades, clouds, pouches, debris, smoke. */
  updateFx(dt: number, time: number, drops: readonly Drop[], smokes: readonly Smoke[]): void {
    const cam = this.renderer.camera;
    this.wreck.update(dt, cam.globalPosition);
    this.gearFx.update(dt, time, drops, smokes, cam.globalPosition);
    this.blasts.update(dt);
    this.debris.update(dt);
    this.sparks.update(dt, cam);
    this.impacts.update(cam.globalPosition);
    this.puffs.update(dt, cam);
  }

  /** Between matches. */
  resetFx(): void {
    this.wreck.end();
    for (const x of [this.effects, this.debris, this.sparks, this.impacts, this.blasts, this.gearFx]) x.setWorld(this.world);
    this.staticWorld?.setWorld(this.world);
    this.effects.reset();
    this.gearFx.clear();
    this.blasts.clear();
    this.debris.clear();
    this.puffs.clear();
  }

  private camoCache = new Map<string, TexSet>();
  /** Procedural camo texture set for a cosmetic id (cached). */
  camo(id: string | undefined | null): TexSet | null {
    if (!id) return null;
    let t = this.camoCache.get(id);
    if (!t) {
      const c = COSMETICS.find((x) => x.id === id && x.kind === 'camo');
      if (!c) return null;
      t = camoTexture(c.params, this.renderer.quality.texSize >= 1024 ? 512 : 256);
      this.camoCache.set(id, t);
    }
    return t;
  }

  get scene() {
    return this.renderer.scene;
  }

  sampleLight(p: Vector3): Color3 {
    return this.mapRenderer.sampleLight(p);
  }
}

/** Visual materials a map's geometry uses (so only those get painted). */
function visualsOf(map: MapDef): string[] {
  // terrain maps also lay roads and rail on the ground with these
  const ground = map.terrain ? ['asphalt', 'gravel', 'ballast', 'sleeper', 'steel_dark'] : [];
  return [...new Set([...map.boxes.flatMap((b) => (b.faces ? [b.vis, ...Object.values(b.faces)] : [b.vis])), ...ground, ...(map.props.some((p) => isFar(p.type)) ? FAR_SURFACES : [])])];
}

/** The map's signature weather: Blackwater's storm, otherwise the first variant listed. */
export function defaultVariant(map: MapDef): MapVariantId {
  if (map.variants.storm_night) return 'storm_night';
  return Object.keys(map.variants)[0] as MapVariantId;
}

/** 1 for a night sky, 0 for daylight: light beams in the air only read as such in the dark. */
export function skyDarkness(topHex: string): number {
  const n = parseInt(topHex.slice(1), 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return Math.min(1, Math.max(0, (0.32 - lum) / 0.24));
}

function nextFrame(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => r()));
}
