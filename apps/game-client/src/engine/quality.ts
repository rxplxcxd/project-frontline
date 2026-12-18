import type { QualityId } from '../core/store';

export interface QualityProfile {
  id: QualityId;
  label: string;
  /** device-pixel-ratio cap */
  dpr: number;
  shadows: 0 | 1024 | 2048 | 4096;
  texSize: 256 | 512 | 1024;
  bloom: boolean;
  fxaa: boolean;
  grain: boolean;
  ssao: boolean;
  maxLights: number;
  rain: number;
  splashes: boolean;
  lodBias: number;
  physicsProps: boolean;
  ragdolls: boolean;
  decals: number;
  waterDetail: number;
  viewDistance: number;
}

export const QUALITY: Record<QualityId, QualityProfile> = {
  potato: { id: 'potato', label: 'Potato', dpr: 0.6, shadows: 0, texSize: 256, bloom: false, fxaa: false, grain: false, ssao: false, maxLights: 2, rain: 500, splashes: false, lodBias: 0.5, physicsProps: false, ragdolls: false, decals: 24, waterDetail: 0, viewDistance: 160 },
  low: { id: 'low', label: 'Low', dpr: 0.8, shadows: 0, texSize: 256, bloom: false, fxaa: true, grain: false, ssao: false, maxLights: 3, rain: 1200, splashes: false, lodBias: 0.7, physicsProps: true, ragdolls: true, decals: 48, waterDetail: 1, viewDistance: 220 },
  medium: { id: 'medium', label: 'Medium', dpr: 1, shadows: 1024, texSize: 512, bloom: true, fxaa: true, grain: true, ssao: false, maxLights: 4, rain: 2600, splashes: true, lodBias: 1, physicsProps: true, ragdolls: true, decals: 96, waterDetail: 1, viewDistance: 320 },
  high: { id: 'high', label: 'High', dpr: 1.5, shadows: 2048, texSize: 1024, bloom: true, fxaa: true, grain: true, ssao: false, maxLights: 6, rain: 4200, splashes: true, lodBias: 1.3, physicsProps: true, ragdolls: true, decals: 160, waterDetail: 2, viewDistance: 420 },
  ultra: { id: 'ultra', label: 'Ultra', dpr: 2, shadows: 4096, texSize: 1024, bloom: true, fxaa: true, grain: true, ssao: true, maxLights: 8, rain: 6500, splashes: true, lodBias: 1.6, physicsProps: true, ragdolls: true, decals: 256, waterDetail: 2, viewDistance: 600 },
};

export const QUALITY_IDS: QualityId[] = ['potato', 'low', 'medium', 'high', 'ultra'];

export interface DeviceInfo {
  mobile: boolean;
  touch: boolean;
  cores: number;
  memory: number;
  renderer: string;
  software: boolean;
  webgpu: boolean;
}

export function detectDevice(gl?: WebGL2RenderingContext | null): DeviceInfo {
  const ua = navigator.userAgent;
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (touch && Math.min(screen.width, screen.height) < 820);
  let renderer = 'unknown';
  if (gl) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  }
  const software = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(renderer);
  return {
    mobile,
    touch,
    cores: navigator.hardwareConcurrency || 4,
    memory: (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4,
    renderer,
    software,
    webgpu: 'gpu' in navigator,
  };
}

/** Picks a starting profile; the runtime governor may step it down if frames drop. */
export function autoQuality(d: DeviceInfo): QualityId {
  if (d.software) return 'potato';
  if (d.mobile) return d.memory >= 6 && d.cores >= 8 ? 'medium' : 'low';
  if (/Intel|UHD|Iris|Mali|Adreno/i.test(d.renderer)) return 'medium';
  return d.cores >= 8 ? 'high' : 'medium';
}
