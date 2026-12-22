import { Color3, PhysicsBody, PhysicsMotionType, PhysicsShapeBox, Quaternion, Vector3, type HavokPlugin } from './babylon';
import { buildCollision, getMap, type CollisionWorld, type MapDef, type MapVariantId } from '@frontline/game-core';
import type { Settings } from '../core/store';
import { loadTemplates, type Templates } from './assets';
import { Atmosphere } from './atmosphere';
import { CharacterFactory } from './characters';
import { Effects, ObjectiveVisuals } from './effects';
import { MapRenderer } from './mapRenderer';
import { MaterialLibrary, texFromSet } from './materials';
import { initPhysics, StaticWorld } from './physics';
import { Renderer } from './renderer';
import { camoTexture, generate, type TexSet } from './textures';
import { COSMETICS } from '@frontline/game-core';
import { Viewmodel } from './viewmodel';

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
  objectives!: ObjectiveVisuals;
  factory!: CharacterFactory;
  viewmodel!: Viewmodel;
  variant: MapVariantId = 'storm_night';
  private propBodies: { body: PhysicsBody }[] = [];
  /** Collision for ragdolls and loose props. */
  staticWorld: StaticWorld | null = null;

  async boot(canvas: HTMLCanvasElement, settings: Settings, base: string, progress: Progress, mapId = 'blackwater'): Promise<void> {
    progress(0.02, 'Starting renderer');
    this.renderer = new Renderer(canvas, settings);
    const scene = this.renderer.scene;
    const q = this.renderer.quality;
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
    this.mapRenderer = new MapRenderer(scene, this.map, this.mats, tpl, q, this.world);
    this.mapRenderer.build();
    progress(0.84, 'Weather systems');
    await nextFrame();
    const water = generate('water_normal', q.texSize >= 1024 ? 512 : 256);
    const waterTex = texFromSet(scene, water, 'water', 4).normal;
    this.atmosphere = new Atmosphere(scene, q, this.map, waterTex);
    this.atmosphere.useTerrain(this.mapRenderer.terrain);
    this.renderer.setMinFar(this.map.terrain ? 3400 : 0);
    this.setVariant(defaultVariant(this.map));
    this.atmosphere.enableShadows(() => this.mapRenderer.shadowCasters());
    if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
    this.effects = new Effects(scene, q, this.world);
    this.objectives = new ObjectiveVisuals(scene, tpl.props.get('dogtag'), tpl.props.get('beacon'));
    this.factory = new CharacterFactory(scene, tpl);
    // viewmodel clones the weapon templates before any instanced buffers get registered
    this.viewmodel = new Viewmodel(scene, this.renderer.camera, tpl);
    progress(0.9, 'Physics props');
    if (phys) {
      this.buildPhysics();
      this.effects.onPropHit = (p, dir, force) => this.pushProps(p, dir, force * 6);
    }
    scene.blockMaterialDirtyMechanism = false;
    progress(0.95, 'Compiling shaders');
    await scene.whenReadyAsync();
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
    progress(0.65, `Building ${map.name}`);
    scene.blockMaterialDirtyMechanism = true;
    for (const pb of this.propBodies) pb.body.dispose();
    this.propBodies = [];
    this.staticWorld?.dispose();
    this.staticWorld = null;
    this.mapRenderer.dispose();
    this.effects.reset();
    this.objectives.clear();
    this.map = map;
    this.world = buildCollision(map);
    this.mapRenderer = new MapRenderer(scene, map, this.mats, this.tpl, this.renderer.quality, this.world);
    this.mapRenderer.build();
    this.effects.setWorld(this.world);
    this.atmosphere.setMap(map, () => this.mapRenderer.shadowCasters());
    if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
    this.atmosphere.useTerrain(this.mapRenderer.terrain);
    this.renderer.setMinFar(map.terrain ? 3400 : 0);
    this.setVariant(defaultVariant(map));
    if (this.physics) this.buildPhysics();
    scene.blockMaterialDirtyMechanism = false;
    progress(0.85, 'Compiling shaders');
    await scene.whenReadyAsync();
    progress(1, 'Ready');
    return true;
  }

  private buildPhysics(): void {
    const scene = this.scene;
    this.staticWorld = new StaticWorld(scene, this.map);
    for (const dp of this.mapRenderer.dynamicProps) {
      const body = new PhysicsBody(dp.node, PhysicsMotionType.DYNAMIC, true, scene);
      const shape = new PhysicsShapeBox(Vector3.Zero(), Quaternion.Identity(), dp.half.scale(2), scene);
      shape.material = { friction: 0.6, restitution: 0.2 };
      body.shape = shape;
      body.setMassProperties({ mass: dp.mass });
      body.setLinearDamping(0.2);
      body.setAngularDamping(0.3);
      this.propBodies.push({ body });
    }
  }

  setVariant(id: MapVariantId): void {
    const v = this.map.variants[id] ?? this.map.variants[defaultVariant(this.map)]!;
    this.variant = v.id;
    this.atmosphere.setVariant(v);
    this.mapRenderer.setDarkness(skyDarkness(v.sky.top));
    this.mats.setWetness(v.rain > 0 ? 1 : v.id === 'fog_dawn' ? 0.45 : 0);
  }

  /** Bullet/explosion push on loose props. */
  pushProps(p: Vector3, dir: Vector3, impulse: number): void {
    for (const pb of this.propBodies) {
      const n = pb.body.transformNode;
      const d = Vector3.Distance(n.getAbsolutePosition(), p);
      if (d > 0.9) continue;
      pb.body.applyImpulse(dir.normalizeToNew().scale(impulse * (1 - d / 0.9)), p);
    }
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
  return [...new Set([...map.boxes.flatMap((b) => (b.faces ? [b.vis, ...Object.values(b.faces)] : [b.vis])), ...ground])];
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
