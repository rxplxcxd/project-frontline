import { migrateProfile, newProfile, refreshChallenges, type Profile } from '@frontline/game-core';
import { migrateQualityId } from '../engine/quality';
import { AIM_DEFAULTS, PROFILES, type AimPrefs, type Binds, type InputProfile, type PadBinds } from '../game/controls';
import { migrateTouchCustom, normalizeSlots, type TouchLayoutSlot } from '../ui/touchLayout';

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
  /** Old single custom layout (0.6 and earlier); migrated into touchLayouts[0] on load. */
  touchCustom?: Record<string, { r: number; b: number; s: number }>;
  touchOpacity: number;
  /** 'auto' follows the device in use; a laptop touchpad has to be chosen here. */
  inputProfile: 'auto' | InputProfile;
  /** Aim-on-Fire, aim mode, behaviour after firing and transition style, per input profile. */
  aim: Record<InputProfile, AimPrefs>;
  /** Horizontal / vertical look multipliers (all devices). */
  sensX: number;
  sensY: number;
  /** Look speed of a finger on the screen and of a laptop touchpad. */
  touchSens: number;
  touchpadSens: number;
  /** Multiplier while looking through a magnified scope (snipers); adsSens covers other sights. */
  scopeSens: number;
  /** Key overrides per keyboard profile (missing actions keep the defaults). */
  binds?: Partial<Record<'kbm' | 'touchpad', Partial<Binds>>>;
  /** Gamepad button overrides (standard mapping). */
  padBinds?: Partial<PadBinds>;
  /** Five saved touch layouts and the one in use. */
  touchLayouts: TouchLayoutSlot[];
  touchSlot: number;
  /** Dragging on the fire button also turns the view. */
  fireLook: boolean;
  /** Short tick on touch-button presses (Android; iOS browsers cannot vibrate). */
  buttonHaptics: boolean;
  /** Soft interface sounds on buttons, toggles and the layout editor. */
  uiSounds: boolean;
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
  inputProfile: 'auto',
  aim: cloneAim(AIM_DEFAULTS),
  sensX: 1,
  sensY: 1,
  touchSens: 1,
  touchpadSens: 1.5,
  scopeSens: 0.8,
  touchLayouts: normalizeSlots([]),
  touchSlot: 0,
  fireLook: true,
  buttonHaptics: false,
  uiSounds: true,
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

function cloneAim(a: Record<InputProfile, AimPrefs>): Record<InputProfile, AimPrefs> {
  const out = {} as Record<InputProfile, AimPrefs>;
  for (const p of PROFILES) out[p] = { ...a[p] };
  return out;
}

/** Fresh defaults (nested objects are copies, so changing one settings object never leaks into another). */
export function defaultSettings(): Settings {
  return { ...DEFAULT_SETTINGS, aim: cloneAim(AIM_DEFAULTS), touchLayouts: normalizeSlots([]) };
}

/** Fills nested settings added after a save was written, and carries old values over. */
export function upgradeSettings(parsed: Partial<Settings>): Settings {
  const s = { ...defaultSettings(), ...parsed };
  const aim = cloneAim(AIM_DEFAULTS);
  for (const p of PROFILES) aim[p] = { ...aim[p], ...(parsed.aim?.[p] ?? {}) };
  // 'Toggle aim' from 0.6 and earlier becomes the keyboard profile's aim mode
  if (!parsed.aim && parsed.toggleAds) aim.kbm.adsMode = 'toggle';
  s.aim = aim;
  let slots = parsed.touchLayouts;
  if (!Array.isArray(slots) && parsed.touchCustom) {
    const m = migrateTouchCustom(parsed.touchCustom, parsed.touchLayout ?? 1);
    slots = m ? [m] : [];
  }
  s.touchLayouts = normalizeSlots(slots);
  s.touchSlot = Math.max(0, Math.min(s.touchLayouts.length - 1, Number(s.touchSlot) | 0));
  delete s.touchCustom;
  return s;
}

export function loadSettings(): Settings {
  const raw = safeGet(SETTINGS_KEY);
  if (!raw) return defaultSettings();
  try {
    const s = upgradeSettings(JSON.parse(raw) as Partial<Settings>);
    // Profiles were renamed twice (potato/low/medium -> performance/competitive -> the six
    // mobile/pc profiles); old render scales below 0.75 only made the 3D view blurry and are reset.
    const mobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    s.quality = migrateQualityId(String(s.quality), mobile);
    if (!(s.renderScale >= 0.75 && s.renderScale <= 1.5)) s.renderScale = 1;
    return s;
  } catch {
    return defaultSettings();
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
