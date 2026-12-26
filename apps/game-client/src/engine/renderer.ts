import {
  Camera,
  Color3,
  Color4,
  DefaultRenderingPipeline,
  Effect,
  Engine,
  FreeCamera,
  ImageProcessingConfiguration,
  Scene,
  SSAO2RenderingPipeline,
  Vector3,
} from './babylon';
import type { Settings } from '../core/store';
import { diary } from '../core/diary';
import { onView, view } from '../core/viewport';
import { Governor } from './governor';
import { hookModels } from './pictures/gltf';
import { pictures } from './pictures/pictures';
import { autoQuality, detectDevice, QUALITY, resolveDensity, type Density, type DeviceInfo, type QualityProfile } from './quality';

export interface RenderStats {
  api: string;
  gpu: string;
  profile: string;
  cssW: number;
  cssH: number;
  renderW: number;
  renderH: number;
  dpr: number;
  density: number;
  densityTarget: number;
  densityFloor: number;
  hwScaling: number;
  linearPct: number;
  aa: string;
  sharpen: number;
  aniso: number;
}

/**
 * A finished program keeps its two shaders, and those keep their text, until they are taken off it:
 * the engine only marks them for deletion. On the large map that is 60 MB of text nobody reads again.
 */
function shedShaders(gl: WebGL2RenderingContext): void {
  const attach = gl.attachShader.bind(gl), drop = gl.deleteShader.bind(gl), home = new WeakMap<WebGLShader, WebGLProgram>();
  gl.attachShader = (p, s) => {
    home.set(s, p);
    attach(p, s);
  };
  gl.deleteShader = (s) => {
    const p = s && home.get(s);
    if (p) gl.detachShader(p, s!);
    drop(s);
  };
}

export class Renderer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: FreeCamera;
  readonly device: DeviceInfo;
  quality: QualityProfile;
  pipeline: DefaultRenderingPipeline | null = null;
  ssao: SSAO2RenderingPipeline | null = null;
  private userScale = 1;
  private density: Density = { target: 1, floor: 1 };
  /** Density currently rendered (between floor and target, moved by the governor). */
  private current = 1;
  private readonly governor = new Governor();
  /** True when the profile was chosen automatically and may be stepped down by the governor. */
  autoProfile = false;
  onQualityChange: ((q: QualityProfile) => void) | null = null;

  /** `easy`: one step below the graphics that were chosen. */
  constructor(readonly canvas: HTMLCanvasElement, settings: Settings, easy = false) {
    // shader sources are only needed until they are compiled; kept, they take 80 MB on the large map
    Effect.AutomaticallyClearCodeCache = true;
    this.engine = new Engine(canvas, false, {
      stencil: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      premultipliedAlpha: false,
      audioEngine: false,
      // AA happens on the post-process target (MSAA or FXAA), so the backbuffer needs none.
      antialias: false,
      failIfMajorPerformanceCaveat: false,
      // the engine would keep a second copy of every buffer and picture to build them again after the
      // phone has taken the graphics memory away; the game starts over instead (main.ts)
      doNotHandleContextLost: true,
    }, false);
    const gl = (this.engine as unknown as { _gl: WebGL2RenderingContext })._gl;
    shedShaders(gl);
    this.device = detectDevice(gl);
    pictures.start(gl);
    hookModels();
    this.autoProfile = settings.quality === 'auto';
    const qid = settings.quality === 'auto' ? autoQuality(this.device) : settings.quality;
    this.quality = QUALITY[qid] ?? QUALITY['pc-performance'];
    if (easy && this.quality.fallback) this.quality = QUALITY[this.quality.fallback];
    this.userScale = settings.renderScale;
    this.applyScaling(true);
    this.resize();
    this.engine.enableOfflineSupport = false;

    const scene = new Scene(this.engine);
    this.scene = scene;
    scene.clearColor = new Color4(0.03, 0.045, 0.06, 1);
    scene.ambientColor = new Color3(0, 0, 0);
    scene.skipPointerMovePicking = true;
    scene.skipPointerDownPicking = true;
    scene.skipPointerUpPicking = true;
    scene.constantlyUpdateMeshUnderPointer = false;
    scene.collisionsEnabled = false;
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.01;
    scene.fogColor = new Color3(0.07, 0.09, 0.11);
    const ip = scene.imageProcessingConfiguration;
    ip.toneMappingEnabled = true;
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = 1.001;
    ip.contrast = 1.12;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 1.6;
    ip.vignetteColor = new Color4(0, 0, 0, 0);
    ip.vignetteStretch = 0.4;

    const cam = new FreeCamera('cam', new Vector3(0, 8, -30), scene);
    cam.inputs.clear();
    // otherwise the engine only learns which way is up when the roll changes: a blast while looking down, and the
    // horizon stayed tilted for whoever then turned on the spot
    cam.updateUpVectorFromRotation = true;
    cam.minZ = 0.04;
    cam.maxZ = this.quality.viewDistance + 800;
    cam.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    cam.fov = (settings.fov * Math.PI) / 180;
    this.camera = cam;
    scene.activeCamera = cam;
    // viewmodel renders on top with its own depth
    scene.setRenderingAutoClearDepthStencil(1, true, true, false);
    this.buildPipeline();
    // CSS size changes (rotation, address bar, split view) change the ideal density.
    onView(() => this.applyScaling());
    scene.onBeforeAnimationsObservable.add(() => this.resize());
  }

  /** The picture has to be drawn anew in another size, even where nothing moves. */
  due = false;
  /**
   * Gives the canvas its new size. A canvas that changes its size is emptied, so this happens directly before a picture is drawn and
   * at no other time: done after drawing, the empty canvas is what the player sees, a black flash with the HUD still in place.
   */
  private resize(): void {
    if (!this.due) return;
    this.due = false;
    this.engine.setHardwareScalingLevel(1 / this.current);
  }

  private fresh = 0;
  /** The last step to the screen has its shaders. While a new one is being built the old picture stays, instead of a black one. */
  get ready(): boolean {
    if (!this.fresh) return true;
    if (performance.now() - this.fresh < 3000 && !this.camera._postProcesses.every((p) => !p || p.isReady())) return false;
    this.fresh = 0;
    return true;
  }

  /** Re-resolves the target density for the current CSS size and DPR; the next picture is drawn with it. */
  applyScaling(resetCurrent = false): void {
    const c = this.canvas;
    this.density = resolveDensity(this.quality, {
      cssWidth: c.clientWidth || view.w,
      cssHeight: c.clientHeight || view.h,
      dpr: window.devicePixelRatio || 1,
      software: this.device.software,
      userScale: this.userScale,
    });
    if (resetCurrent) this.current = this.density.target;
    this.current = Math.min(this.density.target, Math.max(this.density.floor, this.current));
    this.due = true;
  }

  setRenderScale(s: number): void {
    this.userScale = s;
    this.applyScaling(true);
  }

  get msaa(): boolean {
    return this.quality.aa === 'msaa4' && this.engine.webGLVersion >= 2 && !this.device.software;
  }

  buildPipeline(): void {
    this.pipeline?.dispose();
    this.ssao?.dispose();
    this.pipeline = null;
    this.ssao = null;
    const q = this.quality;
    const p = new DefaultRenderingPipeline('main', true, this.scene, [this.camera]);
    p.samples = this.msaa ? 4 : 1;
    p.fxaaEnabled = !this.msaa;
    p.bloomEnabled = q.bloom;
    // only what is brighter than white paper on the screen glows: lamps, fire, the sun on water
    p.bloomThreshold = 1.06;
    p.bloomWeight = 0.32;
    p.bloomKernel = 48;
    p.bloomScale = 0.5;
    // Film grain is gone for good: it read as noise/blur on small screens.
    p.grainEnabled = false;
    // Kept enabled at zero so the hit flash can drive it without recompiling.
    p.chromaticAberrationEnabled = true;
    p.chromaticAberration.aberrationAmount = 0;
    p.sharpenEnabled = q.sharpen > 0;
    if (p.sharpenEnabled) {
      p.sharpen.edgeAmount = q.sharpen;
      p.sharpen.colorAmount = 1;
    }
    p.depthOfFieldEnabled = false;
    p.imageProcessingEnabled = true;
    this.pipeline = p;
    this.fresh = performance.now();
    this.expose(this.scene.imageProcessingConfiguration.exposure);
    if (q.ssao) {
      try {
        const s = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [this.camera]);
        s.radius = 1.2;
        s.totalStrength = 1.0;
        s.samples = 12;
        s.maxZ = 80;
        this.ssao = s;
      } catch {
        this.ssao = null;
      }
    }
  }

  /**
   * How much light the picture takes in. The number is used once, at the very end and on the finished
   * picture, but the engine's own setter sends every surface of the map looking for its shader again:
   * 30 to 50 ms a frame for as long as the eye gets used to a room. So it is written directly.
   */
  expose(v: number): void {
    // exactly 1 is the one value that would need another shader
    if (!Number.isFinite(v)) return;
    const k = v === 1 ? 1.0001 : v;
    this.scene.imageProcessingConfiguration._exposure = k;
    // what glows is measured on the exposed picture
    const bloom = (this.pipeline as unknown as { bloom?: { _downscale: { _exposure: number } } } | null)?.bloom;
    if (bloom) bloom._downscale._exposure = k;
  }

  setQuality(q: QualityProfile, auto = this.autoProfile): void {
    this.quality = q;
    this.autoProfile = auto;
    this.applyScaling(true);
    this.buildPipeline();
    this.camera.maxZ = Math.max(q.viewDistance + 800, this.minFar);
    this.onQualityChange?.(q);
  }

  /** Far plane floor of the loaded map (the island is seen across kilometres; arenas need less). */
  minFar = 0;
  setMinFar(m: number): void {
    this.minFar = m;
    this.camera.maxZ = Math.max(this.quality.viewDistance + 800, m);
  }

  /**
   * Dynamic resolution: keeps frame time near budget by moving the density between the
   * profile's sharpness floor and its target. It never goes below the floor; if frames are
   * still too slow at the floor and the profile was auto-picked, it steps the profile down
   * (fewer shadows/lights/particles) instead of blurring the image.
   */
  /** `step`: when sharpness alone does not help, a profile below the chosen one may be taken. */
  govern(dtMs: number, enabled: boolean, step = true): void {
    if (!enabled) return;
    const to = this.governor.frame(dtMs, { current: this.current, ...this.density });
    if (to === null) return;
    if (to !== 'less') {
      diary.sharp(`${this.current.toFixed(2)} > ${to.toFixed(2)} (${Math.round(this.governor.p90)} ms)`);
      this.current = to;
      this.due = true;
    } else if (step && this.autoProfile && !this.device.software && this.quality.fallback) {
      diary.sharp(`${this.quality.id} > ${this.quality.fallback}`);
      this.setQuality(QUALITY[this.quality.fallback], true);
      this.governor.settle(6);
    }
  }

  /** Fraction of the profile's target density currently rendered (1 = no dynamic reduction). */
  get currentRenderScale(): number {
    return this.current / Math.max(1e-3, this.density.target);
  }

  stats(): RenderStats {
    const e = this.engine;
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const renderW = e.getRenderWidth();
    const cssW = c.clientWidth || view.w;
    return {
      api: e.isWebGPU ? 'WebGPU' : `WebGL${e.webGLVersion}`,
      gpu: this.device.renderer,
      profile: this.quality.label + (this.autoProfile ? ' (auto)' : ''),
      cssW,
      cssH: c.clientHeight || view.h,
      renderW,
      renderH: e.getRenderHeight(),
      dpr,
      density: this.current,
      densityTarget: this.density.target,
      densityFloor: this.density.floor,
      hwScaling: e.getHardwareScalingLevel(),
      linearPct: (renderW / Math.max(1, cssW * dpr)) * 100,
      aa: this.msaa ? 'MSAA 4x' : 'FXAA',
      sharpen: this.quality.sharpen,
      aniso: this.quality.aniso,
    };
  }
}
