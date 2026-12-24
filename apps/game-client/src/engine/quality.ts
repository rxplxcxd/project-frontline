import type { QualityId } from '../core/store';

/**
 * Graphics profiles.
 *
 * Resolution is NOT a fixed device-pixel-ratio cap any more (that rendered iPhones at ~27 % of
 * their native linear resolution and stretched the result, while the HTML HUD stayed sharp).
 * Each profile now has a pixel budget plus a sharpness floor; see resolveDensity().
 * Mobile savings come from geometry, view distance, shadows, lights and particles, not from blur.
 */
export interface QualityProfile {
  id: QualityId;
  label: string;
  blurb: string;
  /** Which device family the profile is tuned for (menu grouping, auto pick). */
  family: 'mobile' | 'pc' | 'competitive';
  /** Profile the frame-rate governor steps down to when this one cannot hold 30 fps at its floor. */
  fallback: QualityId | null;
  /** Internal render-pixel budget in megapixels the adaptive resolver aims for. */
  pixelBudget: number;
  /** Never render below this many device pixels per CSS pixel on high-DPR (>= 2) screens. */
  minDensity: number;
  /** Upper cap in device pixels per CSS pixel (further capped by the screen's own DPR). */
  maxDensity: number;
  /** Anti-aliasing: MSAA on the HDR target (WebGL2), or FXAA as the cheap fallback. */
  aa: 'fxaa' | 'msaa4';
  /** Edge sharpening strength (0 = off), compensates the remaining upscale. */
  sharpen: number;
  /** Anisotropic filtering level for world textures. */
  aniso: number;
  shadows: 0 | 1024 | 2048 | 4096;
  texSize: 256 | 512 | 1024;
  /** Side of the pictures of the weapon in hand (finePictures.ts); all others keep the 512 they come with. */
  weaponPics: 1024 | 2048;
  /** Scan-derived detail maps on procedural materials (one extra texture fetch per pixel). */
  detailMaps: boolean;
  bloom: boolean;
  ssao: boolean;
  maxLights: number;
  rain: number;
  splashes: boolean;
  /** Impact particle systems in the pool and whether brass casings are spawned. */
  particles: number;
  casings: boolean;
  lodBias: number;
  physicsProps: boolean;
  ragdolls: boolean;
  decals: number;
  waterDetail: number;
  viewDistance: number;
}

/**
 * Six profiles (directive v1.1 A1). Mobile profiles save on shadows, lights, particles and view
 * distance, never on sharpness: both keep at least 1.5 device px per CSS px on Retina phones.
 */
export const QUALITY: Record<QualityId, QualityProfile> = {
  'mobile-balanced': {
    id: 'mobile-balanced', label: 'Mobile Balanced', family: 'mobile', fallback: null,
    blurb: 'Phones and tablets on battery: sharp image, baked lighting, no shadows, shorter view distance.',
    pixelBudget: 1.4, minDensity: 1.5, maxDensity: 2, aa: 'fxaa', sharpen: 0.25, aniso: 4,
    shadows: 0, texSize: 512, weaponPics: 1024, detailMaps: true, bloom: false, ssao: false, maxLights: 3, rain: 2400, splashes: false, particles: 6, casings: false,
    lodBias: 0.75, physicsProps: true, ragdolls: true, decals: 48, waterDetail: 1, viewDistance: 240,
  },
  'mobile-high': {
    id: 'mobile-high', label: 'Mobile High', family: 'mobile', fallback: 'mobile-balanced',
    blurb: 'Recent phones and tablets: Retina-sharp, MSAA, soft shadows, bloom.',
    pixelBudget: 2.2, minDensity: 2, maxDensity: 3, aa: 'msaa4', sharpen: 0.12, aniso: 8,
    shadows: 1024, texSize: 1024, weaponPics: 1024, detailMaps: true, bloom: true, ssao: false, maxLights: 4, rain: 4500, splashes: false, particles: 8, casings: true,
    lodBias: 1, physicsProps: true, ragdolls: true, decals: 96, waterDetail: 1, viewDistance: 320,
  },
  'pc-performance': {
    id: 'pc-performance', label: 'PC Performance', family: 'pc', fallback: null,
    blurb: 'Integrated GPUs and older laptops: native resolution, no shadows, shorter view distance.',
    pixelBudget: 1.0, minDensity: 1.25, maxDensity: 2, aa: 'fxaa', sharpen: 0.3, aniso: 4,
    shadows: 0, texSize: 512, weaponPics: 1024, detailMaps: true, bloom: false, ssao: false, maxLights: 3, rain: 2400, splashes: false, particles: 6, casings: false,
    lodBias: 0.7, physicsProps: true, ragdolls: true, decals: 48, waterDetail: 1, viewDistance: 220,
  },
  competitive: {
    id: 'competitive', label: 'Competitive', family: 'competitive', fallback: 'pc-performance',
    blurb: 'Maximum clarity and frame rate: crisp edges, no bloom, light weather clutter.',
    pixelBudget: 1.8, minDensity: 1.5, maxDensity: 2.5, aa: 'msaa4', sharpen: 0.22, aniso: 8,
    shadows: 1024, texSize: 512, weaponPics: 2048, detailMaps: true, bloom: false, ssao: false, maxLights: 4, rain: 3000, splashes: false, particles: 10, casings: true,
    lodBias: 1, physicsProps: true, ragdolls: true, decals: 96, waterDetail: 1, viewDistance: 320,
  },
  'pc-high': {
    id: 'pc-high', label: 'PC High', family: 'pc', fallback: 'pc-performance',
    blurb: 'Near-native resolution, sharp shadows, bloom and full weather.',
    pixelBudget: 2.8, minDensity: 1.75, maxDensity: 3, aa: 'msaa4', sharpen: 0.15, aniso: 8,
    shadows: 2048, texSize: 1024, weaponPics: 2048, detailMaps: true, bloom: true, ssao: false, maxLights: 6, rain: 9000, splashes: true, particles: 10, casings: true,
    lodBias: 1.3, physicsProps: true, ragdolls: true, decals: 160, waterDetail: 2, viewDistance: 420,
  },
  'pc-ultra': {
    id: 'pc-ultra', label: 'PC Ultra', family: 'pc', fallback: 'pc-high',
    blurb: 'Native resolution, 4K shadow maps, ambient occlusion. For strong GPUs.',
    pixelBudget: 8.3, minDensity: 2, maxDensity: 4, aa: 'msaa4', sharpen: 0.1, aniso: 16,
    shadows: 4096, texSize: 1024, weaponPics: 2048, detailMaps: true, bloom: true, ssao: true, maxLights: 8, rain: 14000, splashes: true, particles: 12, casings: true,
    lodBias: 1.6, physicsProps: true, ragdolls: true, decals: 256, waterDetail: 2, viewDistance: 600,
  },
};

export const QUALITY_IDS: QualityId[] = ['mobile-balanced', 'mobile-high', 'pc-performance', 'competitive', 'pc-high', 'pc-ultra'];

/** Old stored profile ids -> new ones (settings written by earlier builds). */
export function migrateQualityId(id: string, mobile = false): QualityId | 'auto' {
  if (id === 'auto' || (QUALITY_IDS as string[]).includes(id)) return id as QualityId | 'auto';
  if (id === 'medium' || id === 'competitive') return 'competitive';
  if (id === 'high') return mobile ? 'mobile-high' : 'pc-high';
  if (id === 'ultra') return mobile ? 'mobile-high' : 'pc-ultra';
  return mobile ? 'mobile-balanced' : 'pc-performance'; // performance, potato, low, anything unknown
}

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
  // ?assumeGpu=1 is a test hook: screenshot comparisons in GPU-less CI must use the same
  // resolution path a real phone/desktop GPU gets instead of the software-rasteriser fallback.
  const software = /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(renderer) && new URLSearchParams(location.search).get('assumeGpu') !== '1';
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

/** Picks a starting profile; the dynamic-resolution governor then adapts within its sharpness floor. */
export function autoQuality(d: DeviceInfo): QualityId {
  if (d.software) return d.mobile ? 'mobile-balanced' : 'pc-performance';
  if (d.mobile) {
    // Apple GPUs (iOS reports no deviceMemory) and 8-core / 6 GB Android phones hold Mobile High.
    if (/Apple/i.test(d.renderer) || (d.memory >= 6 && d.cores >= 8)) return 'mobile-high';
    return 'mobile-balanced';
  }
  if (/Intel|UHD|Iris|Mali|Adreno/i.test(d.renderer)) return 'competitive';
  return d.cores >= 8 ? 'pc-high' : 'competitive';
}

export interface DensityInput {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  software: boolean;
  /** User resolution-scale multiplier (settings.renderScale). */
  userScale: number;
}

export interface Density {
  /** Device pixels rendered per CSS pixel before dynamic resolution. */
  target: number;
  /** Lowest density dynamic resolution may use. */
  floor: number;
}

/**
 * Adaptive render density: aim for the profile's pixel budget, never go below the sharpness floor
 * (1.0 on standard screens, profile.minDensity on high-DPR screens) and never above the native DPR.
 */
export function resolveDensity(q: QualityProfile, i: DensityInput): Density {
  const dpr = Math.max(1, i.dpr || 1);
  const cssPx = Math.max(1, i.cssWidth * i.cssHeight);
  if (i.software) {
    // CPU rasteriser (no GPU): the only case where we accept sub-native resolution.
    const t = Math.min(dpr, Math.max(0.5, Math.sqrt(0.35e6 / cssPx)));
    return { target: t, floor: Math.min(t, 0.5) };
  }
  const floor = Math.min(dpr, dpr >= 2 ? q.minDensity : 1);
  const cap = Math.min(dpr, q.maxDensity);
  const budget = Math.sqrt((q.pixelBudget * 1e6) / cssPx);
  const target = Math.min(cap, Math.max(floor, budget * Math.min(1.5, Math.max(0.75, i.userScale || 1))));
  return { target, floor: Math.min(floor, target) };
}
