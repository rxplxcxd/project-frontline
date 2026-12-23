import { Color3, RawTexture, Texture, Vector3, type Effect, type HavokPlugin } from './babylon';
import { buildCollision, FACTIONS, getMap, type CollisionWorld, type Destruction, type MapDef, type Drop, type MapVariant, type MapVariantId, type Smoke } from '@frontline/game-core';
import type { Loading } from '../core/loading';
import { Pace } from '../core/pace';
import type { Settings } from '../core/store';
import { loadTemplates, type Templates } from './assets';
import { Atmosphere } from './atmosphere';
import { CharacterFactory, CharacterRig } from './characters';
import { Blasts } from './blasts';
import { Debris } from './debris';
import { Effects, ObjectiveVisuals } from './effects';
import { loadFx, type FxPictures } from './fxPictures';
import { GearFx } from './gearFx';
import { Impacts } from './impacts';
import { loadIslandMap, type MapImage } from './islandMap';
import { PuffSystem } from './puffs';
import { MapRenderer } from './mapRenderer';
import { MaterialLibrary } from './materials';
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
  private fx!: FxPictures;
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
  /** The large map from above, for the minimap and the map screen. */
  plan: MapImage | null = null;
  /** Collision for ragdolls. */
  staticWorld: StaticWorld | null = null;

  /** The map that stands complete, but perhaps without a sky; null in the middle of putting one up, or after that failed. */
  private standing: string | null = null;
  /** Whether what stands can be drawn: the map and its sky. */
  whole = false;
  /** Whether a match on this map only has to wait for its weather and what stands around the first place. */
  stands(id: string): boolean {
    return this.standing === id;
  }

  /** `easy`: one step below the graphics that were chosen (after a start that did not get through). */
  async boot(canvas: HTMLCanvasElement, settings: Settings, base: string, load: Loading, o: { map: string; variant?: MapVariantId; easy?: boolean }): Promise<void> {
    await load.step('engine');
    this.renderer = new Renderer(canvas, settings, o.easy);
    const scene = this.renderer.scene, q = this.renderer.quality, first = getMap(o.map);
    installWorldLight();
    holdLightLimits(scene);
    scene.blockMaterialDirtyMechanism = true;
    const physP = q.physicsProps || q.ragdolls ? initPhysics(scene) : Promise.resolve(null);
    this.mats = new MaterialLibrary(scene, q, base);
    // on their way while the models load; `raise` waits for them
    this.mats.ensure(visualsOf(first)).catch(() => {});
    const fx = loadFx(scene, base);
    fx.catch(() => {});
    await load.step('models');
    this.tpl = await load.until(loadTemplates(scene, base, (f) => load.done(f)));
    this.physics = await load.until(physP);
    await this.raise(first, o.variant ?? defaultVariant(first), load);
    await load.step('effects');
    this.fx = await load.until(fx);
    this.atmosphere.enableShadows(() => this.mapRenderer.shadowCasters());
    if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
    this.puffs = new PuffSystem(scene, this.fx, q.particles < 8 ? 150 : q.particles < 12 ? 240 : 340);
    this.puffs.place = (x, y, z) => this.atmosphere.light.share(x, y, z);
    this.effects = new Effects(scene, q, this.world, this.puffs);
    this.debris = new Debris(scene, this.world, q.particles < 8 ? 36 : 90, (vis) => this.mats.get(vis));
    this.sparks = new Sparks(scene, this.world, q.particles < 8 ? 70 : q.particles < 12 ? 140 : 220);
    this.blasts = new Blasts(scene, this.fx, q, this.world, this.puffs, this.debris, this.sparks);
    this.gearFx = new GearFx(scene, this.tpl.props, q, this.world, this.puffs, this.blasts, (p) => this.sampleLight(p));
    this.wreck = this.wreckage();
    this.syncSmokeLight();
    this.objectives = new ObjectiveVisuals(scene, this.tpl.props.get('dogtag'), this.tpl.props.get('beacon'));
    this.factory = new CharacterFactory(scene, this.tpl);
    // viewmodel clones the weapon templates before any instanced buffers get registered
    this.viewmodel = new Viewmodel(scene, this.renderer.camera, this.tpl);
    if (this.physics) this.staticWorld = new StaticWorld(scene, first, this.world);
    scene.blockMaterialDirtyMechanism = false;
    this.standing = first.id;
    this.whole = true;
    await this.warm(load);
  }

  /**
   * Makes a place ready to be played or shown: the map, if another one stands (shared models,
   * characters and effects stay), its weather, what stands around the first place (`at`), and every
   * shader all of that needs. When it fails or is called off in the middle, `whole` is false: a map
   * has to be prepared from the start before anything can be drawn again.
   */
  async prepare(id: string, variant: MapVariantId, at: { x: number; y: number; z: number } | null, load: Loading): Promise<void> {
    if (this.standing !== id) {
      const map = getMap(id);
      await load.step('clear');
      await this.strip(map);
      await this.raise(map, variant, load);
      for (const x of [this.effects, this.debris, this.sparks, this.blasts, this.gearFx]) x.setWorld(this.world);
      this.wreck = this.wreckage();
      if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
      if (this.physics) this.staticWorld = new StaticWorld(this.scene, map, this.world);
      this.syncSmokeLight();
      this.scene.blockMaterialDirtyMechanism = false;
      this.standing = id;
    } else {
      if (this.variant !== variant || !this.whole) {
        await load.step('sky');
        this.whole = false;
        this.atmosphere.free();
        this.lit = null;
      }
      await load.until(this.setVariant(variant));
    }
    this.whole = true;
    if (at && this.mapRenderer.library) {
      await load.step('furniture');
      await this.mapRenderer.library.prime(new Vector3(at.x, at.y + 1.6, at.z), 9000, load.done);
    }
    await this.warm(load);
    if (at) await this.lookAround(at, load);
  }

  /**
   * Takes the old map down before the new one goes up: a phone does not have room for two. What the
   * new one uses too stays.
   */
  private async strip(next: MapDef): Promise<void> {
    if (this.standing) {
      this.staticWorld?.dispose();
      this.staticWorld = null;
      this.wreck.dispose();
      (this as { wreck: DestructionView | null }).wreck = null;
      this.impacts.dispose();
      this.effects.reset();
      this.objectives.clear();
      this.puffs.clear();
      this.debris.clear();
      this.gearFx.clear();
      this.blasts.clear();
    }
    this.standing = null;
    this.whole = false;
    this.scene.blockMaterialDirtyMechanism = true;
    this.mapRenderer.dispose();
    this.atmosphere.free();
    this.lit = null;
    if (this.plan && 'close' in this.plan.canvas) this.plan.canvas.close();
    this.plan = null;
    await this.mats.release(visualsOf(next), !!next.terrain);
  }

  /** Puts a map up: surfaces, walls, ground, sky and light. */
  private async raise(map: MapDef, variant: MapVariantId, load: Loading): Promise<void> {
    const { scene, tpl } = this, q = this.renderer.quality, base = this.mats.base;
    await load.step('materials');
    const plan = map.terrain ? loadIslandMap(map, base) : null;
    await load.until(this.mats.ensure(visualsOf(map), load.done));
    if (map.terrain) await load.until(this.mats.ensureTerrain());
    this.plan = plan && (await load.until(plan));
    await load.step('walls');
    this.map = map;
    this.world = buildCollision(map);
    this.mapRenderer = new MapRenderer(scene, map, this.mats, tpl, q, this.world, await load.until(loadFaceBits(base, map)));
    await this.mapRenderer.build(new Pace(load.done));
    await load.step('sky');
    if (!this.atmosphere) {
      const px = generate('water_normal', q.texSize >= 1024 ? 512 : 256), water = RawTexture.CreateRGBATexture(px.normal, px.size, px.size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
      water.name = 'water_n';
      water.gammaSpace = false;
      water.wrapU = water.wrapV = Texture.WRAP_ADDRESSMODE;
      water.anisotropicFilteringLevel = 4;
      this.atmosphere = new Atmosphere(scene, q, map, water, base, (v) => this.renderer.expose(v));
    } else this.atmosphere.setMap(map, () => this.mapRenderer.shadowCasters());
    this.atmosphere.useTerrain(this.mapRenderer.terrain);
    this.renderer.setMinFar(map.terrain ? 3400 : 0);
    await load.until(this.setVariant(variant));
  }

  /**
   * Builds every shader the match will need, so that nothing stalls the first shot or the first
   * explosion: also those of things that are drawn as copies and have none yet, and of an opponent.
   */
  private async warm(load: Loading): Promise<void> {
    await load.step('shaders');
    if (!this.stand) {
      this.stand = new CharacterRig(this.scene, this.factory, this.tpl, 'stand');
      this.stand.setLook(Object.keys(FACTIONS)[0]!, 0);
      this.stand.unlit().setVisible(false);
    }
    const copied = [this.effects, this.blasts, this.objectives, this.factory].flatMap((x) => x.sources), waiting = () => copied.filter((m) => !m.isReady(true, true)).length > 0;
    waiting();
    let all = false, end = performance.now() + 20000, had = 0;
    void this.scene.whenReadyAsync().then(() => (all = true));
    const shaders = (this.renderer.engine as unknown as { _compiledEffects: Record<string, Effect> })._compiledEffects;
    while (!all || waiting()) {
      const list = Object.values(shaders), n = list.filter((e) => e.isReady()).length;
      load.done(n, list.length);
      // as long as one after the other gets finished there is no hurry
      if (n !== had) (had = n), (end = performance.now() + 20000);
      // one surface that never gets ready must not keep anybody out of the match
      if (performance.now() > end) {
        console.warn('[stage] not every shader was ready in time');
        break;
      }
      await new Promise((r) => setTimeout(r, 24));
    }
  }

  /** Draws the first place once in every direction. A graphics card puts off much of its work until a thing is drawn for the first time: textures, buffers, the last shaders. */
  private async lookAround(at: { x: number; y: number; z: number }, load: Loading): Promise<void> {
    await load.step('look');
    const cam = this.renderer.camera, eye = new Vector3(at.x, at.y + 1.62, at.z);
    this.atmosphere.settleEye(eye);
    for (let i = 0; i < 4; i++) {
      cam.position.copyFrom(eye);
      cam.rotation.set(0, (i * Math.PI) / 2, 0);
      this.mapRenderer.update(0, 0, eye);
      this.atmosphere.update(0, eye, at.y);
      this.scene.render();
      load.done(i + 1, 4);
      await new Promise((r) => setTimeout(r));
    }
  }

  private wreckage(): DestructionView {
    const { scene, map, mats, debris, puffs, blasts, sparks, mapRenderer: renderer } = this, q = this.renderer.quality;
    const impacts = (this.impacts = new Impacts(scene, this.fx, q, this.world, map.boxes, puffs, debris, sparks));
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
