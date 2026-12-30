import { ChargeView } from './charge';
import { Torches } from './world/torches';
import { Color3, RawTexture, Texture, Vector3, type AbstractMesh, type Effect, type HavokPlugin } from './babylon';
import { type Horde, buildCollision, getMap, partsOf, type Machines, type CollisionWorld, type Destruction, type MapDef, type Drop, type MapVariant, type MapVariantId, type Smoke } from '@frontline/game-core';
import type { Loading } from '../core/loading';
import { Pace } from '../core/pace';
import type { Settings } from '../core/store';
import { loadMapParts, loadTemplates, tintCopies, type Templates } from './assets';
import { Atmosphere } from './atmosphere';
import { CharacterFactory, CharacterRig } from './characters';
import { ContactShade } from './contactShade';
import { Blasts } from './blasts';
import { Debris } from './debris';
import { Effects, ObjectiveVisuals } from './effects';
import { Litter } from './litter';
import { Trolleys } from './trolleys';
import { loadFx, type FxPictures } from './fxPictures';
import { GearFx } from './gearFx';
import { Hall } from './hall/hall';
import { Impacts } from './impacts';
import { loadIslandMap, type MapImage } from './islandMap';
import { PuffSystem } from './puffs';
import { MapRenderer } from './mapRenderer';
import { MaterialLibrary, type GroundSet } from './materials';
import { snowy } from './world/shore';
import { holdLightLimits } from './lightLimit';
import { initPhysics, StaticWorld } from './physics';
import { Renderer } from './renderer';
import { Paints, type Paint } from './paint';
import { metSide, People, type Body } from './people';
import { generate } from './textures';
import { COSMETICS } from '@frontline/game-core';
import { Sparks } from './sparks';
import { FlagView } from './flags';
import { FinePictures } from './finePictures';
import { Wardrobe } from './hands/wear';
import { Viewmodel } from './viewmodel';
import { RoyaleView } from './world/royaleView';
import { NightView } from './world/nightView';
import { Crowd } from './crowd';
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
  litter!: Litter;
  trolleys!: Trolleys;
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
  charge!: ChargeView;
  flags!: FlagView;
  /** Everybody who can be seen, and the figures that show them. */
  people!: People;
  factory!: CharacterFactory;
  /** The dark under everybody's feet. */
  contact!: ContactShade;
  viewmodel!: Viewmodel;
  private wardrobe!: Wardrobe;
  /** Whose hands were asked for last. */
  private own: { who: string; there: Promise<void> } | null = null;
  /** Sharper pictures for the weapon one looks at from close by. */
  fine!: FinePictures;
  variant: MapVariantId = 'storm_night';
  /** The lights on the weapons, on dark maps. */
  torches: Torches | null = null;
  /** The weather the map stands in the light of. */
  private lit: MapVariant | null = null;
  /** Stand in for everybody in a match, unseen: a shader is thrown away with the last figure that uses it, so these always stay. */
  private doubles: CharacterRig[] = [];
  /** The large map from above, for the minimap and the map screen. */
  plan: MapImage | null = null;
  /** Collision for ragdolls. */
  staticWorld: StaticWorld | null = null;

  /** Plane, canopies and what lies about: only where Battle Royale is played. */
  royale: RoyaleView | null = null;
  /** Set before a match of Night Watch is prepared; what one sees of it stands from then on until the next place. */
  horde: Horde | null = null;
  /** The next match is a raid: what is worth something has to be there. */
  salvage = false;
  night: NightView | null = null;

  /** The hall of the main menu, while it is there. */
  hall: Hall | null = null;

  /** The map that stands complete, but perhaps without a sky; null before the first one, in the middle of putting one up, or after that failed. */
  private standing: string | null = null;
  /** Whether what stands can be drawn: the map and its sky. */
  whole = false;
  /** Whether a match on this map only has to wait for its weather and what stands around the first place. */
  stands(id: string): boolean {
    return this.standing === id;
  }

  /** Whether any map stands. */
  get placed(): boolean {
    return !!this.standing;
  }

  /**
   * As far as the main menu: engine, weapons, people and the hall. Everything only a match needs comes
   * with the first map. `easy`: one step below the graphics that were chosen (after a start that did not
   * get through). `person`: who stands in the hall.
   */
  async boot(canvas: HTMLCanvasElement, settings: Settings, base: string, load: Loading, o: { easy?: boolean; person?: string } = {}): Promise<void> {
    await load.step('engine');
    this.renderer = new Renderer(canvas, settings, o.easy);
    const scene = this.renderer.scene, q = this.renderer.quality;
    installWorldLight();
    holdLightLimits(scene);
    this.mats = new MaterialLibrary(scene, q, base);
    await load.step('models');
    const tpl = loadTemplates(scene, base, (f) => load.done(f));
    this.people = new People(scene, base);
    // nobody has to be there for the menu to open: whoever does not arrive now is asked for again
    const person: Promise<Body | null> = o.person ? this.people.want(o.person, q.weaponPics).catch(() => null) : Promise.resolve(null);
    this.tpl = await load.until(tpl);
    this.factory = new CharacterFactory(scene, this.tpl, this.people);
    await load.until(person);
    // viewmodel clones the weapon templates before any instanced buffers get registered
    this.viewmodel = new Viewmodel(scene, this.renderer.camera, this.tpl, this.renderer.msaa ? 4 : 1);
    this.fine = new FinePictures(scene, base, this.tpl.materials, q.weaponPics);
    this.viewmodel.onWeapon = (id) => this.fine.want(id);
    this.viewmodel.setHidden(true);
    this.wardrobe = new Wardrobe(scene, base);
    await this.raiseHall(load);
  }

  /** Gives the one who plays somebody's hands. Those that did not come can be asked for again; until then the old ones stay. */
  hands(who: string): Promise<void> {
    if (this.own?.who === who) return this.own.there;
    const mine = { who, there: this.wardrobe.want(who).then((w) => {
      this.factory.hands.grips ??= w.grips;
      if (this.own === mine) this.viewmodel.wear(w, this.wardrobe.skeleton!);
    }) };
    this.own = mine;
    mine.there.catch((e: unknown) => {
      console.warn(`[hands] those of ${who} did not come:`, e);
      if (this.own === mine) this.own = null;
    });
    return mine.there;
  }

  /** Puts the menu's hall up, if it is not there. A phone has no room for it beside the large map. */
  async raiseHall(load: Loading): Promise<void> {
    if (this.hall) return;
    const { scene } = this, q = this.renderer.quality;
    if (q.family === 'mobile' && this.map?.terrain && this.standing) {
      await load.step('clear');
      await this.strip(null);
    }
    await load.step('hall');
    this.hall = await load.until(Hall.load(scene, this.mats.base, q, load.done));
  }

  /** A phone gives the hall's room to the match. */
  makeRoom(): void {
    if (this.renderer.quality.family !== 'mobile') return;
    this.hall?.dispose();
    this.hall = null;
  }

  /** What every match needs, on its way since the menu was there (or since now). */
  private kit: { fx: Promise<FxPictures>; physics: Promise<HavokPlugin | null> } | null = null;
  ahead(): NonNullable<Stage['kit']> {
    if (!this.kit) {
      const q = this.renderer.quality, k = (this.kit = { fx: loadFx(this.scene, this.mats.base), physics: q.physicsProps || q.ragdolls ? initPhysics(this.scene) : Promise.resolve(null) });
      // what fails here is asked for once more by the match that needs it
      for (const p of [k.fx, k.physics]) p.catch(() => (this.kit = this.fx ? this.kit : null));
    }
    return this.kit;
  }

  /** Smoke, loose pieces, explosions and all else that moves in a match; made with the first map, then moved to each next one. */
  private async equip(load: Loading): Promise<void> {
    const { scene, map } = this, q = this.renderer.quality;
    if (!this.fx) {
      await load.step('effects');
      const k = this.ahead();
      this.physics = await load.until(k.physics);
      this.fx = await load.until(k.fx);
      this.atmosphere.enableShadows(this.casters);
      this.factory.onCasters = this.atmosphere.changeCasters;
      this.contact = new ContactShade(scene);
      this.puffs = new PuffSystem(scene, this.fx, q.particles < 8 ? 150 : q.particles < 12 ? 240 : 340);
      this.puffs.place = (x, y, z) => this.atmosphere.light.share(x, y, z);
      this.effects = new Effects(scene, q, this.world, this.puffs);
      this.litter = new Litter(scene, q, this.world, this.tpl);
      this.litter.tint = (p) => this.sampleLight(p);
      this.trolleys = new Trolleys(this.tpl.items.get('trolley'));
      this.trolleys.tint = (p) => this.sampleLight(p);
      this.debris = new Debris(scene, this.world, q.particles < 8 ? 36 : 90, (vis) => this.mats.get(vis));
      this.sparks = new Sparks(scene, this.world, q.particles < 8 ? 70 : q.particles < 12 ? 140 : 220);
      this.blasts = new Blasts(scene, this.fx, q, this.world, this.puffs, this.debris, this.sparks);
      this.gearFx = new GearFx(scene, this.tpl.props, this.tpl.items, q, this.world, this.puffs, this.blasts, (p) => this.sampleLight(p));
      this.objectives = new ObjectiveVisuals(scene, this.tpl.props.get('dogtag'), this.tpl.props.get('beacon'));
      this.charge = new ChargeView(scene, this.tpl.props.get('charge'), this.tpl.props.get('charge_pack'));
      this.flags = new FlagView(scene, this.tpl.props.get('flag_stand'), this.tpl.props.get('flag_pole'));
      this.flags.light = (p) => this.sampleLight(p);
    } else for (const x of [this.effects, this.litter, this.debris, this.sparks, this.blasts, this.gearFx]) x.setWorld(this.world);
    if (this.mapRenderer.library) this.mapRenderer.library.onCasters = this.atmosphere.changeCasters;
    this.wreck = this.wreckage();
    this.trolleys.setRopes(map.volumes);
    this.syncSmokeLight();
    if (this.physics) this.staticWorld = new StaticWorld(scene, map, this.world);
  }

  /**
   * Makes a place ready to be played or shown: the map, if another one stands (shared models,
   * characters and effects stay), its weather, what stands around the first place (`at`), and every
   * shader all of that needs. When it fails or is called off in the middle, `whole` is false: a map
   * has to be prepared from the start before anything can be drawn again. `crew`: everybody who can
   * turn up in the match (people.ts); they come in while the map is put up. `me`: who of them plays here.
   */
  async prepare(id: string, variant: MapVariantId, at: { x: number; y: number; z: number } | null, load: Loading, crew: readonly string[], me: string): Promise<void> {
    this.people.keep(crew);
    this.night?.dispose();
    this.night = null;
    const dead = this.horde ? Promise.all([Crowd.load(this.scene, this.mats.base, this.renderer.quality.family === 'mobile'), loadMapParts(this.scene, this.mats.base, '+night', this.tpl)]) : null;
    dead?.catch(() => {});
    const goods = this.salvage ? loadMapParts(this.scene, this.mats.base, '+salvage', this.tpl) : null;
    goods?.catch(() => {});
    const hands = this.hands(me).catch(() => {});
    const side = metSide(this.renderer.quality), coming = crew.map((k) => this.people.want(k, side).catch((e: unknown) => console.warn(`[people] ${k} did not come:`, e)));
    if (this.standing !== id) {
      const map = getMap(id);
      if (this.mapRenderer) await load.step('clear');
      await this.strip(map);
      this.scene.blockMaterialDirtyMechanism = true;
      try {
        await this.raise(map, variant, load);
        await this.equip(load);
      } finally {
        // also when it was called off: the hall comes next, and its materials have to hear of changes
        this.scene.blockMaterialDirtyMechanism = false;
      }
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
    await load.step('crew');
    for (let i = 0; i < coming.length; i++) {
      await load.until(coming[i]!);
      load.done(i + 1, coming.length);
    }
    if (!this.people.kinds.length) throw new Error('The people for this match could not be loaded.');
    await load.until(hands);
    if (dead) this.night = new NightView(this.scene, this.tpl, this.mats, (await load.until(dead))[0], this.horde!);
    if (goods) await load.until(goods);
    await this.warm(load);
    // so that nothing on the weapon changes before the eyes of whoever holds it; a slow line keeps nobody out
    await load.until(Promise.race([Promise.all([this.fine.settled(), this.people.settled()]), new Promise<void>((ok) => setTimeout(ok, 3000))]));
    if (at) await this.lookAround(at, load);
  }

  /**
   * Takes the old map down before the new one goes up: a phone does not have room for two. What the
   * new one uses too stays.
   */
  private async strip(next: MapDef | null): Promise<void> {
    if (this.standing) {
      this.staticWorld?.dispose();
      this.staticWorld = null;
      this.wreck.dispose();
      (this as { wreck: DestructionView | null }).wreck = null;
      this.impacts.dispose();
      this.effects.reset();
      this.litter.clear();
      this.trolleys.clear();
      this.objectives.clear();
      this.charge.clear();
      this.flags.clear();
      this.puffs.clear();
      this.debris.clear();
      this.gearFx.clear();
      this.blasts.clear();
      this.contact.clear();
    }
    this.standing = null;
    this.royale?.dispose();
    this.royale = null;
    this.whole = false;
    this.torches?.dispose();
    this.torches = null;
    this.mapRenderer?.dispose();
    (this as { mapRenderer: MapRenderer | null }).mapRenderer = null;
    this.atmosphere?.free();
    this.lit = null;
    if (this.plan && 'close' in this.plan.canvas) this.plan.canvas.close();
    this.plan = null;
    await this.mats.release(next ? visualsOf(next) : [], next && groundOf(next));
  }

  /** All that throws a shadow in the sun. */
  private readonly casters = (): AbstractMesh[] => [...this.mapRenderer.shadowCasters(), ...this.factory.casters];

  /** The sea's ripples; the same for every map, like the sky they belong to. */
  private ripple: RawTexture | null = null;

  /** Puts a map up: surfaces, walls, ground, sky and light. */
  private async raise(map: MapDef, variant: MapVariantId, load: Loading): Promise<void> {
    const { scene, tpl } = this, q = this.renderer.quality, base = this.mats.base;
    await load.step('materials');
    const own = loadMapParts(scene, base, map.id, tpl);
    own.catch(() => {});
    const plan = map.terrain ? loadIslandMap(map, base) : null;
    await load.until(this.mats.ensure(visualsOf(map), load.done));
    await load.until(own);
    const soil = groundOf(map);
    if (soil) await load.until(this.mats.ensureTerrain(soil));
    this.plan = plan && (await load.until(plan));
    await load.step('walls');
    this.map = map;
    this.world = buildCollision(map);
    this.mapRenderer = new MapRenderer(scene, map, this.mats, tpl, q, this.world, await load.until(loadFaceBits(base, map)));
    this.mapRenderer.closed = !!map.variants[variant]?.closed;
    if (!this.ripple) {
      const px = generate('water_normal', q.texSize >= 1024 ? 512 : 256);
      this.ripple = RawTexture.CreateRGBATexture(px.normal, px.size, px.size, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE);
      this.ripple.name = 'water_n';
      this.ripple.gammaSpace = false;
      this.ripple.wrapU = this.ripple.wrapV = Texture.WRAP_ADDRESSMODE;
      this.ripple.anisotropicFilteringLevel = 4;
    }
    this.mapRenderer.ripple = this.ripple;
    await this.mapRenderer.build(new Pace(load.done));
    await load.step('sky');
    if (!this.atmosphere) {
      this.atmosphere = new Atmosphere(scene, q, map, this.ripple, base, (v) => this.renderer.expose(v));
    } else this.atmosphere.setMap(map, this.casters);
    this.atmosphere.useTerrain(this.mapRenderer.terrain);
    this.atmosphere.useShore(this.mapRenderer.shore);
    this.renderer.setMinFar(map.terrain ? 3400 : 0);
    await load.until(this.setVariant(variant));
  }

  /**
   * Builds every shader the match will need, so that nothing stalls the first shot or the first
   * explosion: also those of things that are drawn as copies and have none yet, and of people.
   */
  private async warm(load: Loading): Promise<void> {
    await load.step('shaders');
    this.factory.learn();
    // those of the last match go only when the new ones wear the same shaders
    const last = this.doubles;
    this.doubles = this.people.kinds.map((b, i) => {
      const r = new CharacterRig(this.scene, this.factory, this.tpl, `double${i}`, b).unlit();
      r.setVisible(false);
      return r;
    });
    // (its things are there before the first jump: no shader is made in the air)
    if (this.map.loot?.length && !this.royale) this.royale = new RoyaleView(this.scene, this.tpl, this.map.terrain);
    const copied = [...(this.royale?.sources ?? []), ...(this.night?.sources ?? []), ...[this.effects, this.litter, this.trolleys, this.blasts, this.objectives, this.charge, this.flags, this.factory].flatMap((x) => x.sources), ...this.viewmodel.gear.loose.map((p) => tintCopies(p.mesh))], sun = this.atmosphere;
    // every one is asked every time: asking is what sets a shader going
    this.mapRenderer.movers?.all(true);
    this.mapRenderer.surge?.all(true);
    this.mapRenderer.rig?.all(true);
    this.mapRenderer.house?.all(true);
    this.mapRenderer.cold?.all(true);
    // sand in the air: its first storm must not wait for a shader
    if (this.mapRenderer.desert) this.atmosphere.prime(this.renderer.camera), copied.push(...this.atmosphere.sand);
    if (this.atmosphere.city) copied.push(...this.atmosphere.city.sources);
    if (this.mapRenderer.facade) copied.push(...this.mapRenderer.facade.sources);
    this.torches?.all(true);
    const waiting = () => copied.filter((m) => !m.isReady(true, true)).length + this.factory.sources.filter((m) => !sun.castReady(m, true)).length + this.doubles.filter((r) => !sun.castReady(r.caster, false)).length > 0;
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
    this.mapRenderer.movers?.all(false);
    this.mapRenderer.surge?.all(false);
    this.mapRenderer.rig?.all(false);
    this.mapRenderer.house?.all(false);
    this.mapRenderer.cold?.all(false);
    this.torches?.all(false);
    for (const r of last) r.dispose();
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
    this.mapRenderer.eyes?.prime();
  }

  private wreckage(): DestructionView {
    const { scene, map, mats, debris, puffs, blasts, sparks, mapRenderer: renderer } = this, q = this.renderer.quality;
    const impacts = (this.impacts = new Impacts(scene, this.fx, q, this.world, map.boxes, puffs, debris, sparks));
    return new DestructionView({ scene, map, mats, renderer, impacts, sparks, debris, puffs, blasts, q, casters: this.atmosphere.changeCasters, solid: (a) => this.staticWorld?.changed(a) });
  }

  /** A match begins: what can break in it is drawn from its own state. */
  beginMatch(d: Destruction): void {
    for (const x of [this.effects, this.litter, this.debris, this.sparks, this.impacts, this.blasts, this.gearFx]) x.setWorld(d.world);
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
    // where it is dark everybody has a light on their weapon
    this.torches?.dispose();
    if (this.viewmodel) this.viewmodel.dark = !!v.dark;
    this.torches = v.dark ? new Torches(this.scene, this.world) : null;
    this.mapRenderer.relight();
    this.wreck?.relight();
    const dark = skyDarkness(v.sky.top);
    this.mapRenderer.setDarkness(dark, Math.min(1, 0.12 + v.fog.density * 60));
    // the town beyond the fence is painted for daylight (see `tone`): under the moon it would stand there chalk white
    // (what of it stands on the map itself gets as little of the sky as the map does, and all of a flare: `far`)
    const look = this.atmosphere.info?.look, far = look?.far ?? (look?.night ? 0.3 : 1), sun = look?.far ? 1 : far;
    for (const f of FAR_SURFACES) if (this.mats.has(f)) Object.assign(this.mats.get(f), { directIntensity: sun, environmentIntensity: far });
    this.mapRenderer.lampGain = 0.7 + dark * 1.9;
    this.syncSmokeLight();
    this.atmosphere.light.cap = v.dark ? 7 : 1.25;
  }

  /** What the machines of a platform or a house do to the picture: red light in a lockdown; a flare is the sun for as long as it burns, and without current every lamp is out. */
  updateRig(dt: number, m: Machines | null, now: number): void {
    const rig = this.mapRenderer.rig, air = this.atmosphere, v = this.map.variants[this.variant as MapVariantId];
    air.flare = rig?.flare ?? null;
    this.mapRenderer.pools?.update(now);
    this.mapRenderer.metro?.update(m);
    // (what stands: in the match, not in this stage's own copy of the walls, which nothing breaks)
    this.mapRenderer.cold?.update(dt, m, (b) => m?.stands(b) ?? true);
    this.mapRenderer.facade?.update(dt, m);
    this.mapRenderer.desert?.update(dt, m, this.renderer.camera.globalPosition, air, this.puffs);
    const house = this.mapRenderer.house;
    if (house) {
      house.update(m, now);
      this.mapRenderer.power(house.lamps);
      air.light.power(house.lamps);
      this.mapRenderer.eyes?.update(this.renderer.camera, dt, (e) => m?.stands(this.map.boxes[e.lens]!) ?? true);
    }
    if (!rig) return;
    rig.update(dt, m, now, this.puffs);
    if (this.map.flame && !v?.dark) rig.burn(dt, this.map.flame, 1);
    this.mapRenderer.power(rig.lamps);
    air.light.power(rig.lamps);
    // smoke in the air shows the flare too
    const was = this.smokeLit;
    this.smokeLit = rig.flare.k > 0.01;
    air.light.cap = v?.dark && !this.smokeLit ? 7 : 1.25;
    if (this.smokeLit) this.puffs.light(rig.flare.dir, rig.flare.color.scale(rig.flare.k * 1.2), this.smokeSky.copyFrom(rig.flare.color).scaleInPlace(0.12 * rig.flare.k).addInPlace(this.skyOf()), this.smokeSky);
    else if (was) this.syncSmokeLight();
  }
  private smokeLit = false;
  private readonly smokeSky = new Color3();
  private skyOf(): Color3 {
    return new Color3(...(this.atmosphere.info?.ambient ?? [0.02, 0.02, 0.03])).scale(0.75);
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
    this.litter.update(dt, cam.globalPosition, cam.getDirection(Vector3.LeftHandedForwardReadOnly));
    this.gearFx.update(dt, time, drops, smokes, cam.globalPosition);
    this.blasts.update(dt);
    this.debris.update(dt);
    this.sparks.update(dt, cam);
    this.impacts.update(cam.globalPosition, dt);
    this.puffs.update(dt, cam);
  }

  /** Between matches. */
  resetFx(): void {
    this.wreck.end();
    for (const x of [this.effects, this.litter, this.debris, this.sparks, this.impacts, this.blasts, this.gearFx]) x.setWorld(this.world);
    this.staticWorld?.setWorld(this.world);
    this.effects.reset();
    this.gearFx.clear();
    this.blasts.clear();
    this.debris.clear();
    this.puffs.clear();
  }

  private paints: Paints | null = null;
  /** What a cosmetic looks like on a weapon. */
  camo(id: string | undefined | null): Paint | null {
    return (this.paints ??= new Paints(this.scene, this.mats.base)).get(id);
  }

  get scene() {
    return this.renderer.scene;
  }

  sampleLight(p: Vector3): Color3 {
    return this.mapRenderer.sampleLight(p);
  }
}

/** Visual materials a map's geometry uses (so only those get painted). */
/** Which photographs a map's ground needs. */
const groundOf = (map: MapDef): GroundSet | null => (map.ground && snowy(map.ground) ? 'snow' : map.terrain || map.ground ? 'land' : null);

function visualsOf(map: MapDef): string[] {
  // terrain maps also lay roads and rail on the ground with these
  const ground = map.terrain ? ['asphalt', 'gravel', 'ballast', 'sleeper', 'steel_dark'] : [];
  const parts = (map.machines ?? []).flatMap((d) => [...partsOf(d), ...(d.kind === 'shuttle' && d.trolley ? [d.trolley] : [])]);
  return [...new Set([...[...map.boxes, ...parts.flatMap((p) => p.boxes)].flatMap((b) => (b.faces ? [b.vis, ...Object.values(b.faces)] : [b.vis])), ...ground, ...(map.props.some((p) => isFar(p.type)) ? FAR_SURFACES : [])])];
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
