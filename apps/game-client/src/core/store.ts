import { migrateProfile, newProfile, refreshChallenges, type Profile } from '@frontline/game-core';
import { migrateQualityId } from '../engine/quality';

/** Local (offline) persistence. Never trusted by an online server. */
const PROFILE_KEY = 'frontline.profile.v2';
const SETTINGS_KEY = 'frontline.settings.v1';

export type QualityId = 'mobile-balanced' | 'mobile-high' | 'pc-performance' | 'competitive' | 'pc-high' | 'pc-ultra';

export interface Settings {
  quality: QualityId | 'auto';
  renderScale: number;
  fov: number;
  sens: number;
  adsSens: number;
  invertY: boolean;
  toggleAds: boolean;
  toggleCrouch: boolean;
  autoSprint: boolean;
  master: number;
  sfx: number;
  music: number;
  voice: number;
  showFps: boolean;
  perspective: 'fpp' | 'tpp';
  colorblind: boolean;
  crosshair: string;
  hudScale: number;
  reduceMotion: boolean;
  cameraShake: number;
  touchLayout: number;
  /** Per-button positions and sizes from the touch layout editor (absent = defaults). */
  touchCustom?: Record<string, { r: number; b: number; s: number }>;
  touchOpacity: number;
  /** Short vibrations on hits, kills and damage (Android browsers; iOS Safari has no vibration API). */
  haptics: boolean;
  gyro: boolean;
  difficulty: string;
  bots: number;
  mode: string;
  map: string;
  serverUrl: string;
  playerName: string;
  tutorialHints: boolean;
  graphicsApi: 'webgl2' | 'webgpu';
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto',
  renderScale: 1,
  fov: 82,
  sens: 1.0,
  adsSens: 0.85,
  invertY: false,
  toggleAds: false,
  toggleCrouch: true,
  autoSprint: false,
  master: 0.8,
  sfx: 0.9,
  music: 0.45,
  voice: 0.8,
  showFps: false,
  perspective: 'fpp',
  colorblind: false,
  crosshair: '#ffffff',
  hudScale: 1,
  reduceMotion: false,
  cameraShake: 1,
  touchLayout: 1,
  touchOpacity: 0.85,
  haptics: true,
  gyro: false,
  difficulty: 'regular',
  bots: -1,
  mode: 'tdm',
  map: 'blackwater',
  serverUrl: '',
  playerName: '',
  tutorialHints: true,
  graphicsApi: 'webgl2',
};

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode / quota – play continues without persistence */
  }
}

export function loadSettings(): Settings {
  const raw = safeGet(SETTINGS_KEY);
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    const s = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
    // Profiles were renamed twice (potato/low/medium -> performance/competitive -> the six
    // mobile/pc profiles); old render scales below 0.75 only made the 3D view blurry and are reset.
    const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    s.quality = migrateQualityId(String(s.quality), mobile);
    if (!(s.renderScale >= 0.75 && s.renderScale <= 1.5)) s.renderScale = 1;
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
export function saveSettings(s: Settings): void {
  safeSet(SETTINGS_KEY, JSON.stringify(s));
}

export function loadProfile(): Profile {
  const raw = safeGet(PROFILE_KEY);
  let p: Profile;
  if (!raw) p = newProfile(randomCallsign());
  else {
    try {
      p = migrateProfile(JSON.parse(raw));
    } catch {
      p = newProfile(randomCallsign());
    }
  }
  refreshChallenges(p);
  return p;
}
export function saveProfile(p: Profile): void {
  safeSet(PROFILE_KEY, JSON.stringify(p));
}
export function resetProfile(): Profile {
  const p = newProfile(randomCallsign());
  refreshChallenges(p);
  saveProfile(p);
  return p;
}

const A = ['Grey', 'Salt', 'Iron', 'Night', 'Harbor', 'Copper', 'Storm', 'Quiet', 'Lucky', 'Cold', 'Rapid', 'Low'];
const B = ['Heron', 'Anchor', 'Tide', 'Kite', 'Lantern', 'Gull', 'Wake', 'Rook', 'Fathom', 'Bosun', 'Pike', 'Mast'];
export function randomCallsign(): string {
  const r = (n: number) => Math.floor(Math.random() * n);
  return `${A[r(A.length)]}${B[r(B.length)]}${10 + r(89)}`;
}
