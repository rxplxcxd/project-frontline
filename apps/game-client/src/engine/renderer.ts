import {
  Camera,
  Color3,
  Color4,
  DefaultRenderingPipeline,
  Engine,
  FreeCamera,
  ImageProcessingConfiguration,
  Scene,
  SSAO2RenderingPipeline,
  Vector3,
} from '@babylonjs/core';
import type { Settings } from '../core/store';
import { autoQuality, detectDevice, QUALITY, type DeviceInfo, type QualityProfile } from './quality';

export class Renderer {
  readonly engine: Engine;
  readonly scene: Scene;
  readonly camera: FreeCamera;
  readonly device: DeviceInfo;
  quality: QualityProfile;
  pipeline: DefaultRenderingPipeline | null = null;
  ssao: SSAO2RenderingPipeline | null = null;
  private renderScale = 1;
  private frameTimes: number[] = [];
  private governorCooldown = 5;
  onQualityChange: ((q: QualityProfile) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement, settings: Settings) {
    this.engine = new Engine(canvas, false, {
      stencil: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      premultipliedAlpha: false,
      audioEngine: false,
      antialias: false,
      failIfMajorPerformanceCaveat: false,
    }, false);
    const gl = (this.engine as unknown as { _gl: WebGL2RenderingContext })._gl;
    this.device = detectDevice(gl);
    const qid = settings.quality === 'auto' ? autoQuality(this.device) : settings.quality;
    this.quality = QUALITY[qid];
    this.renderScale = settings.renderScale;
    this.applyScaling();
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
    ip.exposure = 1.0;
    ip.contrast = 1.12;
    ip.vignetteEnabled = true;
    ip.vignetteWeight = 1.6;
    ip.vignetteColor = new Color4(0, 0, 0, 0);
    ip.vignetteStretch = 0.4;

    const cam = new FreeCamera('cam', new Vector3(0, 8, -30), scene);
    cam.inputs.clear();
    cam.minZ = 0.04;
    cam.maxZ = this.quality.viewDistance + 800;
    cam.fovMode = Camera.FOVMODE_HORIZONTAL_FIXED;
    cam.fov = (settings.fov * Math.PI) / 180;
    this.camera = cam;
    scene.activeCamera = cam;
    // viewmodel renders on top with its own depth
    scene.setRenderingAutoClearDepthStencil(1, true, true, false);
    this.buildPipeline();
    window.addEventListener('resize', () => this.engine.resize());
  }

  get dpr(): number {
    return Math.min(window.devicePixelRatio || 1, this.quality.dpr);
  }

  applyScaling(): void {
    const scale = Math.max(0.35, this.dpr * this.renderScale);
    this.engine.setHardwareScalingLevel(1 / scale);
  }

  setRenderScale(s: number): void {
    this.renderScale = s;
    this.applyScaling();
  }

  buildPipeline(): void {
    this.pipeline?.dispose();
    this.ssao?.dispose();
    this.pipeline = null;
    this.ssao = null;
    const q = this.quality;
    if (!q.bloom && !q.fxaa && !q.grain) return;
    const p = new DefaultRenderingPipeline('main', true, this.scene, [this.camera]);
    p.samples = 1;
    p.fxaaEnabled = q.fxaa;
    p.bloomEnabled = q.bloom;
    p.bloomThreshold = 0.82;
    p.bloomWeight = 0.32;
    p.bloomKernel = 48;
    p.bloomScale = 0.5;
    p.grainEnabled = q.grain;
    p.grain.intensity = 5;
    p.grain.animated = true;
    p.chromaticAberrationEnabled = true;
    p.chromaticAberration.aberrationAmount = 0;
    p.sharpenEnabled = q.texSize >= 1024;
    if (p.sharpenEnabled) p.sharpen.edgeAmount = 0.18;
    p.imageProcessingEnabled = true;
    this.pipeline = p;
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

  setQuality(q: QualityProfile): void {
    this.quality = q;
    this.applyScaling();
    this.buildPipeline();
    this.camera.maxZ = q.viewDistance + 800;
    this.onQualityChange?.(q);
  }

  /** Dynamic resolution: keeps frame time near budget by nudging render scale. */
  govern(dtMs: number, enabled: boolean): void {
    if (!enabled) return;
    this.frameTimes.push(dtMs);
    if (this.frameTimes.length < 90) return;
    const sorted = [...this.frameTimes].sort((a, b) => a - b);
    const p90 = sorted[Math.floor(sorted.length * 0.9)]!;
    this.frameTimes.length = 0;
    if (this.governorCooldown-- > 0) return;
    if (p90 > 28 && this.renderScale > 0.55) {
      this.renderScale = Math.max(0.55, this.renderScale - 0.1);
      this.applyScaling();
    } else if (p90 < 14 && this.renderScale < 1) {
      this.renderScale = Math.min(1, this.renderScale + 0.05);
      this.applyScaling();
    }
  }

  get currentRenderScale(): number {
    return this.renderScale;
  }
}
