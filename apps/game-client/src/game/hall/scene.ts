import type { AttachmentSlot } from '@frontline/game-core';
import { view } from '../../core/viewport';
import { Color3, Color4, ColorCurves, Matrix, SpotLight, Vector3, type AbstractMesh, type CubeTexture, type Effect, type Light } from '../../engine/babylon';
import { round, type Hall, type StationId } from '../../engine/hall/hall';
import type { Stage } from '../../engine/stage';
import { refreshWorldLight, worldLight } from '../../engine/world/worldLight';
import { Bench, COUNTER, WORKBENCH } from './bench';
import { Briefing } from './briefing';
import { across, Flight, poseOf, type Places, type Pose } from './journey';
import { Ready } from './ready';

/** The part of the picture the controls leave free: its middle and its size, in parts of the picture. */
export interface Free {
  x: number;
  y: number;
  w: number;
  h: number;
  aspect: number;
  /** How far the lens is shifted, in parts of the picture. */
  shiftX: number;
  shiftY: number;
}
type Rect = { x: number; y: number; w: number; h: number };

const RAD = Math.PI / 180, clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number): number => ((v = clamp((v - a) / (b - a), 0, 1)), v * v * (3 - 2 * v));
/** From here on, in parts of the way, the controls of a place are there before the camera has quite arrived. */
const NEAR = 0.56;
/** Bays of the hall with lamps of their own, from the gate to the front. */
const BAYS = [36, 27, 18, 9, 0, -9, -18, -30];
/** Places that are about one thing: how far its background steps back, and between which distances from the eye. */
const FOCUS: Partial<Record<StationId, [dim: number, near: number, far: number]>> = { weapons: [0.55, 2.2, 3.5], shop: [0.5, 2.2, 3.4], operators: [0.35, 5.6, 8.4] };

/**
 * The main menu's place: one hall, one camera that flies between seven places in it, a weapon on the bench, one on
 * the counter of the stores and an operator on the platform. It takes over the scene while it is shown and gives everything back.
 */
export class HallScene {
  active = false;
  /** Where the camera is, or is on its way to. */
  station: StationId = 'home';
  /** The controls of a place can be shown now. */
  near: (id: StationId) => void = () => {};
  /** A sound of the hall: a relay for a row of lamps, the chains of the signs. */
  sound: (what: 'relay' | 'chain', at: { x: number; y: number; z: number }) => void = () => {};
  /** Less movement: cuts through the dark, no hovering. */
  calm = false;
  bench: Bench | null = null;
  /** The same weapon in the stores, in what is being looked at there. */
  counter: Bench | null = null;
  ready: Ready | null = null;
  /** Drawn frames may be left out: nothing moves but the hover of the camera. */
  get resting(): boolean {
    return this.active && !this.flight && this.intro >= 1 && performance.now() - this.touched > 1500;
  }

  private hall: Hall | null = null;
  private briefing: Briefing | null = null;
  private readonly envs: CubeTexture[] = [];
  private lights: Light[] = [];
  private kept: { light: typeof worldLight; undo: () => void } | null = null;
  private flight: { f: Flight; since: number; told: boolean; cut: boolean } | null = null;
  private pose: Pose = { at: [0, 7.9, -26], yaw: 0, pitch: 6, fov: 60 };
  private readonly shift = { x: 0, y: 0 };
  /** How much wider the lens is than the place asks for. */
  private open = 1;
  private rect: Rect | null = null;
  private lean = { x: 0, y: 0, tx: 0, ty: 0 };
  private last = 0;
  private lift = 0;
  private hot = [0, 0, 0, 0, 0, 0];
  private over = -1;
  private intro = 1;
  private bay = 0;
  private touched = 0;
  private readonly list = { data: [] as AbstractMesh[], length: 0 };
  private readonly held = new Set<Effect>();
  private readonly proj = Matrix.Identity();
  /** 1 while a cut hides the picture. */
  dark = 0;

  constructor(private readonly stage: Stage) {}

  /** The hall is up and may be drawn. `first`: its lamps are switched on one row after the other. */
  async enter(first = false, station: StationId = 'home'): Promise<void> {
    const { stage } = this, hall = stage.hall;
    if (!hall || this.active) return;
    const base = import.meta.env.BASE_URL, s = stage.scene;
    if (this.hall !== hall) {
      this.hall = hall;
      this.envs.length = 0;
      this.envs.push(...(await Promise.all(['weapons', 'operators'].map((n) => round(s, `${base}assets/hall/${n}.env`)))));
      hall.keep(...this.envs);
      this.briefing = new Briefing(s, hall, base, stage.renderer.quality.family === 'mobile');
    }
    this.active = true;
    this.takeOver(hall);
    this.build(hall);
    this.station = station;
    this.flight = null;
    this.pose = poseOf(this.places[station], this.tall);
    this.shift.x = this.shift.y = this.lean.x = this.lean.y = 0;
    this.last = performance.now();
    this.lift = station === 'home' ? 0 : 1;
    this.intro = first && !this.calm ? 0 : 1;
    this.bay = 0;
    hall.state.front = this.intro < 1 ? 60 : -60;
    hall.setVisible(true);
    this.update();
  }

  leave(): void {
    if (!this.active) return;
    this.active = false;
    this.flight = null;
    this.keepShaders();
    this.bench?.dispose();
    this.counter?.dispose();
    this.ready?.dispose();
    this.bench = this.counter = this.ready = null;
    for (const l of this.lights) l.dispose();
    this.lights = [];
    this.hall?.setVisible(false);
    this.kept?.undo();
    this.kept = null;
  }

  /** The scene's light, lens and list of things to draw, for the time the hall is shown. */
  private takeOver(hall: Hall): void {
    const { scene: s, renderer: r } = this.stage, cam = r.camera, ip = s.imageProcessingConfiguration, light = { ...worldLight };
    const was = { env: s.environmentTexture, fog: s.fogDensity, clear: s.clearColor, contrast: ip.contrast, exposure: ip.exposure, curves: ip.colorCurves, curved: ip.colorCurvesEnabled, minZ: cam.minZ, fov: cam.fov, list: s.getActiveMeshCandidates, on: s.lights.filter((l) => l.isEnabled()) };
    for (const l of was.on) l.setEnabled(false);
    Object.assign(worldLight, { map: null, mapSun: null, vol: hall.airTexture, volRange: hall.list.range, grid: hall.list.air, place: null, ground: null, groundSun: null, roof: null, roofTop: null, wet: 0, rain: 0, flash: 0, density: 0, gain: 1, shadows: true });
    s.environmentTexture = this.envs[1]!;
    s.fogDensity = 0;
    s.clearColor = new Color4(0, 0, 0, 1);
    ip.contrast = 1.06;
    ip.colorCurves = new ColorCurves();
    ip.colorCurvesEnabled = true;
    r.expose(1.5);
    cam.minZ = 0.1;
    cam.maxZ = 170;
    s.getActiveMeshCandidates = () => this.list as never;
    refreshWorldLight(s);
    this.kept = {
      light,
      undo: () => {
        Object.assign(worldLight, light);
        s.environmentTexture = was.env;
        s.fogDensity = was.fog;
        s.clearColor = was.clear;
        ip.contrast = was.contrast;
        ip.colorCurves = was.curves;
        ip.colorCurvesEnabled = was.curved;
        r.expose(was.exposure);
        cam.minZ = was.minZ;
        cam.fov = was.fov;
        r.setMinFar(r.minFar);
        cam.unfreezeProjectionMatrix();
        s.getActiveMeshCandidates = was.list;
        for (const l of was.on) l.setEnabled(true);
        refreshWorldLight(s);
      },
    };
  }

  private build(hall: Hall): void {
    const { stage } = this, s = stage.scene, [weapons, operators] = this.envs as [CubeTexture, CubeTexture], one = stage.renderer.quality.family === 'mobile' && !stage.renderer.quality.shadows;
    const bench = (this.bench = new Bench(stage, weapons, WORKBENCH)), counter = (this.counter = new Bench(stage, weapons, COUNTER)), ready = (this.ready = new Ready(stage, new Vector3(...hall.list.spots.ready), operators));
    // the lamps' light is in the air already: these give shape and highlights to what stands in it
    const spot = (name: string, at: [number, number, number], to: [number, number, number], colour: [number, number, number], strength: number, wide: number): SpotLight => {
      const p = new Vector3(...at), l = new SpotLight(name, p, new Vector3(...to).subtract(p).normalize(), wide * RAD, 2, s);
      l.diffuse = new Color3(...colour);
      l.specular = l.diffuse;
      l.intensity = strength;
      l.range = 12;
      this.lights.push(l);
      return l;
    };
    const lamp = [spot('hallLamp', [9, 2.7, -3.3], [10.9, 1.3, -2.2], [1, 0.87, 0.7], 3.5, 100), ...(one ? [] : [spot('hallStrip', [12.6, 2.6, -1], [10.9, 1.25, -2.2], [0.78, 0.9, 1], 3, 100)])];
    const till = [spot('hallTill', [-6.5, 2.9, 10.7], [-8.2, 1.7, 12], [1, 0.9, 0.76], 3, 100), ...(one ? [] : [spot('hallShelf', [-9.4, 2.9, 13.3], [-8.2, 1.65, 12], [0.8, 0.9, 1], 3, 100)])];
    const crew = [spot('hallKey', [6.9, 4.1, 7.2], [9.1, 1.3, 9.9], [1, 0.88, 0.72], 0.95, 60), ...(one ? [] : [spot('hallRim', [11.7, 3.5, 12.9], [9.1, 1.3, 9.9], [0.74, 0.88, 1], 1.7, 90)])];
    const share = (): void => {
      const a = bench.drawn, b = ready.drawn, c = counter.drawn;
      for (const l of lamp) l.includedOnlyMeshes = a;
      for (const l of till) l.includedOnlyMeshes = c;
      for (const l of crew) l.includedOnlyMeshes = [...b, ...stage.factory.sources];
      this.list.data = [...hall.meshes, ...a, ...b, ...c];
      this.list.length = this.list.data.length;
    };
    bench.changed = ready.changed = counter.changed = share;
    share();
  }

  /** Shaders of figures and weapons in this light are thrown away with their last user: one more user, for good. */
  private keepShaders(): void {
    for (const m of [...(this.bench?.drawn ?? []), ...(this.counter?.drawn ?? []), ...(this.ready?.drawn ?? [])])
      for (const sub of m.subMeshes ?? []) {
        const e = sub.effect as (Effect & { _refCount: number }) | null;
        if (!e || this.held.has(e)) continue;
        this.held.add(e);
        e._refCount++;
      }
  }

  /** Lens and light once more, after the renderer was set up anew. */
  settle(): void {
    if (!this.active) return;
    const { renderer: r, scene: s } = this.stage;
    r.camera.minZ = 0.1;
    r.camera.maxZ = 170;
    s.imageProcessingConfiguration.contrast = 1.06;
    r.expose(1.5);
  }

  /** Everything that is drawn here has its shaders. */
  get built(): boolean {
    this.ready?.arrive();
    return !this.ready?.coming && this.list.data.every((m) => m.isReady(true));
  }
  get count(): [number, number] {
    // the player's figure counts as well: a number that is full means that nothing is waited for any more
    return [this.list.data.filter((m) => m.isReady(true)).length + (this.ready?.coming ? 0 : 1), this.list.length + 1];
  }
  /** What cannot be drawn yet, by name. */
  get missing(): string[] {
    return [...(this.ready?.coming ? ['figure'] : []), ...this.list.data.filter((m) => !m.isReady(true)).map((m) => m.name)];
  }

  private get places(): Places {
    return this.hall!.list.views as Places;
  }
  private get tall(): boolean {
    return view.w < view.h;
  }

  /** Off to another place; from the middle of a journey too. */
  go(id: StationId): void {
    if (!this.active || id === this.station) return;
    const now = performance.now(), P = this.places;
    this.touched = now;
    if (this.calm) this.flight = { f: Flight.between(P, id, id === 'home' ? 'play' : 'home', this.tall), since: now, told: false, cut: true };
    else if (this.flight) {
      const { f, since } = this.flight;
      this.flight = { f: f.divert(P, Math.min(1, (now - since) / 1000 / f.seconds), id, this.tall), since: now, told: false, cut: false };
    } else this.flight = { f: Flight.between(P, this.station, id, this.tall), since: now, told: false, cut: false };
    if (this.station === 'home' || id === 'home') this.sound('chain', { x: 0, y: 6, z: -9 });
    this.station = id;
    this.rect = null;
    this.over = -1;
    this.bench?.home();
    this.counter?.home();
    this.ready?.home();
  }

  /** The map that is talked about: on the table and on the big screen. */
  plan(map: string, mode: string, operation = ''): void {
    void this.briefing?.show(map, mode, operation);
  }

  /** What the controls of the present place leave free (null: all of it). */
  frame(r: Rect | null): void {
    this.rect = r;
  }
  /** The pointer rests on a sign: its lamp is turned up. -1: on none. */
  point(sign: number): void {
    this.over = sign;
  }
  /** Where the mouse is, -1 to 1 from the middle: the camera leans that way a little. */
  leanTo(x: number, y: number): void {
    this.lean.tx = x;
    this.lean.ty = y;
  }
  stir(): void {
    this.touched = performance.now();
  }

  update(): void {
    const hall = this.hall;
    if (!this.active || !hall) return;
    // journeys take their time by the clock, however few pictures there are of them
    const now = performance.now(), dt = clamp((now - this.last) / 1000, 0, 0.1), real = (now - this.last) / 1000, P = this.places, tall = this.tall, cam = this.stage.renderer.camera, t = now / 1000;
    this.last = now;
    const follow = (k: number) => 1 - Math.exp(-real * k);

    // ---- where the camera is
    let still = 1, there = 1;
    const fl = this.flight;
    if (fl) {
      const k = Math.min(1, (now - fl.since) / 1000 / (fl.cut ? 0.36 : fl.f.seconds));
      if (fl.cut) {
        this.dark = k < 0.5 ? k * 2 : 2 - k * 2;
        if (k >= 0.5) this.pose = poseOf(P[this.station], tall);
      } else {
        this.pose = fl.f.at(k);
        still = 1 - Math.sin(Math.PI * k);
        there = k;
      }
      if (!fl.told && k >= NEAR) {
        fl.told = true;
        this.near(this.station);
      }
      if (k >= 1) {
        this.flight = null;
        this.dark = 0;
      }
    } else this.pose = poseOf(P[this.station], tall);

    // ---- held by something that hovers: a breath of movement, and a lean towards the pointer
    const p = this.pose, h = this.calm ? 0 : this.station === 'home' ? 1 : 0.4, L = this.lean;
    L.x += ((this.calm ? 0 : L.tx) - L.x) * follow(2.6);
    L.y += ((this.calm ? 0 : L.ty) - L.y) * follow(2.6);
    cam.position.set(
      p.at[0] + h * (0.035 * Math.sin(t * 0.31) + 0.016 * Math.sin(t * 0.73 + 1.3)) + L.x * 0.05 * h,
      p.at[1] + h * (0.03 * Math.sin(t * 0.41 + 0.7) + 0.012 * Math.sin(t * 0.97)),
      p.at[2] + h * 0.025 * Math.sin(t * 0.27 + 2.1),
    );
    cam.rotation.set((p.pitch + h * 0.1 * Math.sin(t * 0.37 + 0.4) + L.y * 0.42 * h * still) * RAD, (p.yaw + h * 0.14 * Math.sin(t * 0.23) + L.x * 0.75 * h * still) * RAD, 0);
    const aspect = view.w / Math.max(1, view.h), closer = this.station === 'operators' ? this.ready!.near : 1;
    const half = Math.tan((across(p.fov, aspect, tall) * RAD) / 2), k = follow(fl ? 3 : 6);
    // upright, somebody stands above the panel from head to foot whatever shape the screen has
    const all = tall && this.rect && this.station === 'operators' ? (1.02 * aspect) / Math.max(0.2, this.rect.h) / (hall.list.spots.ready[2]! - P.operators!.tall!.at[2]) / half : 1;
    this.open += (Math.max(1, all) - this.open) * k;
    cam.fov = 2 * Math.atan((half * this.open) / closer);
    this.shiftLens(k, aspect, closer);

    // ---- lamps and signs
    if (this.intro < 1) this.lampsOn(dt);
    const s = hall.state, up = this.station === 'home' && !tall ? 0 : 1;
    this.lift += clamp(up - this.lift, -real / 1.6, real / 1.3);
    // upright there is no room for them: plates of the menu take their place, and the load is off the hook
    s.lift = tall ? 40 : 2.2 * smooth(0, 1, this.lift);
    s.hum = 0;
    // the small screens stand behind the panels at the table: what they show would run through the text
    s.screens += ((this.station === 'play' ? 0 : 1) - s.screens) * follow(2.5);
    const [dim, near, far] = FOCUS[this.station] ?? [0, s.focus[1], s.focus[2]], f = follow(3), shown = this.station === 'shop' && !this.counter!.offered ? 0 : there;
    s.focus = [s.focus[0] + (dim * shown - s.focus[0]) * f, s.focus[1] + (near - s.focus[1]) * f, s.focus[2] + (far - s.focus[2]) * f];
    for (let i = 0; i < 6; i++) s.hot[i] = this.hot[i]! += ((this.over === i ? 1 : 0) - this.hot[i]!) * follow(this.over === i ? 12 : 5);
    worldLight.eye = [cam.position.x, cam.position.y, cam.position.z];
    worldLight.time = t;
    hall.update(dt, cam.position);
    // names and controls are put where things are in this picture, not where they were in the one before
    cam.getViewMatrix(true);
    cam.getProjectionMatrix(true);

    // ---- who and what is shown
    const free: Free = { ...(this.rect ?? (tall ? { x: 0.5, y: 0.3, w: 0.94, h: 0.4 } : { x: 0.5, y: 0.5, w: 0.5, h: 0.7 })), aspect, shiftX: this.shift.x, shiftY: this.shift.y };
    const step = real > 0.25 ? real : dt;
    this.bench!.update(step, this.station === 'weapons' ? there : 0, cam, free, this.calm);
    this.counter!.update(step, this.station === 'shop' ? there : 0, cam, free, this.calm);
    this.ready!.update(dt, cam.position, this.calm);
  }

  /**
   * Moves what the place is about into the middle of what is free, without turning the camera: beside
   * the panels in a wide picture, above them in an upright one. Walls stay upright that way.
   */
  private shiftLens(k: number, aspect: number, closer: number): void {
    const r = this.rect, cam = this.stage.renderer.camera;
    let x = 0, y = 0;
    if (r && this.tall) y = r.y - 0.5;
    else if (r) x = r.x - 0.5;
    if (closer > 1.001) {
      // up to the face
      const d = this.ready!.head.subtract(cam.position), q = cam.getDirection(Vector3.Up()), a = Vector3.Dot(d, q) / Vector3.Dot(d, cam.getDirection(Vector3.Forward())), high = Math.tan(cam.fov / 2) / aspect;
      y += (a / high / 2 + (r?.y ?? 0.5) - 0.5 - y) * smooth(1, 1.8, closer) * 0.86;
    }
    this.shift.x += (x - this.shift.x) * k;
    this.shift.y += (y - this.shift.y) * k;
    if (Math.abs(this.shift.x) + Math.abs(this.shift.y) < 1e-4) {
      cam.unfreezeProjectionMatrix();
      return;
    }
    cam.unfreezeProjectionMatrix();
    this.proj.copyFrom(cam.getProjectionMatrix(true));
    const m = this.proj.m as unknown as number[];
    cam.freezeProjectionMatrix(this.proj.setRowFromFloats(2, m[8]! + this.shift.x * 2, m[9]! - this.shift.y * 2, m[10]!, m[11]!));
  }

  /** One row of lamps after the other, from the gate to the front. */
  private lampsOn(dt: number): void {
    const s = this.hall!.state;
    this.intro = Math.min(1, this.intro + dt / 2.1);
    const n = Math.min(BAYS.length, Math.floor(this.intro * (BAYS.length + 1)));
    if (n > this.bay) {
      this.bay = n;
      this.sound('relay', { x: n % 2 ? -8 : 8, y: 9, z: (BAYS[n - 1] ?? -30) + 4 });
    }
    s.front = this.intro >= 1 ? -60 : n ? BAYS[n - 1]! : 60;
  }

  /** A point of the hall in the picture, in CSS pixels; false behind the camera. */
  spot(p: Vector3, out: { x: number; y: number }): boolean {
    const m = this.stage.renderer.camera.getTransformationMatrix().m, w = p.x * m[3]! + p.y * m[7]! + p.z * m[11]! + m[15]!;
    if (w <= 0.01) return false;
    out.x = (0.5 + (p.x * m[0]! + p.y * m[4]! + p.z * m[8]! + m[12]!) / w / 2) * view.w;
    out.y = (0.5 - (p.x * m[1]! + p.y * m[5]! + p.z * m[9]! + m[13]!) / w / 2) * view.h;
    return true;
  }
  /** Where a slot of the weapon on the bench is in the picture. */
  slot(id: AttachmentSlot, out: { x: number; y: number }): boolean {
    return !!this.bench?.point(id, this.tmp) && this.spot(this.tmp, out);
  }
  private readonly tmp = new Vector3();
  /** How far the signs are up at the moment, in metres. */
  get lifted(): number {
    return this.hall?.state.lift ?? 0;
  }
  get list3d(): Hall['list'] | null {
    return this.hall?.list ?? null;
  }
}
