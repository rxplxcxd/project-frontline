import { newProfile, readProfile, refreshChallenges, type Profile } from '@frontline/game-core';
import { migrateQualityId } from '../engine/quality';
import { MOTION_PRESETS, matchPreset, type MotionPreset, type MotionPrefs } from '../game/cameraMotion';
import { AIM_DEFAULTS, PROFILES, type AimPrefs, type Binds, type InputProfile, type PadBinds } from '../game/controls';
import { Vault, type Kept } from './vault';
import { migrateTouchCustom, normalizeSlots, type TouchLayoutSlot } from '../ui/touchLayout';

/** Local (offline) persistence. Never trusted by an online server. */
const PROFILE_KEY = 'frontline.profile.v2';
const SETTINGS_KEY = 'frontline.settings.v1';

export type QualityId = 'mobile-balanced' | 'mobile-high' | 'pc-performance' | 'competitive' | 'pc-high' | 'pc-ultra';

export interface HudPrefs {
  mapSize: number;
  mapOpacity: number;
  /** The minimap turns with the player; off: north stays up. */
  mapRotate: boolean;
  /** 1 = the map's own range, smaller shows less and larger. */
  mapZoom: number;
  marker: 'all' | 'kills' | 'off';
  /** Volume of the hit confirmation sounds (0..1). */
  markerSound: number;
  /** Strength of the damage direction arcs (0..1). */
  damage: number;
  /** auto: only on large maps. */
  compass: 'auto' | 'on' | 'off';
}

export const HUD_DEFAULTS: HudPrefs = { mapSize: 1, mapOpacity: 0.92, mapRotate: true, mapZoom: 1, marker: 'all', markerSound: 0.8, damage: 1, compass: 'auto' };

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
  ambience: number;
  steps: number;
  music: number;
  voice: number;
  showFps: boolean;
  perspective: 'fpp' | 'tpp';
  colorblind: boolean;
  crosshair: string;
  /** Colour of the lit mark in optics and scopes. */
  reticle: string;
  /** The mark in open sights and in magnifying ones ('own': the one each sight comes with), and how bright it is. */
  markOpen: string;
  markDeep: string;
  markBright: number;
  /** What a thermal sight shows warm things as, and the phosphor of night vision. */
  heatLook: 'white' | 'black';
  nightLook: 'green' | 'white';
  hudScale: number;
  /** Calmer menus and transitions (CSS); switching it on also picks the 'reduced' camera preset. */
  reduceMotion: boolean;
  /** Camera comfort preset; 'custom' once a single value is changed. */
  motionPreset: MotionPreset | 'custom';
  /** Head bob, sway, landing, inertia, weapon sway and shake (0 = off, 1 = full). */
  motion: MotionPrefs;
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
  /** Small names under the touch buttons. */
  touchLabels: boolean;
  /** HUD readouts: minimap size, opacity, rotation and zoom; hit markers; damage indicator strength; compass. */
  hud: HudPrefs;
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
  /** Has had the light on the weapon on: nobody has to be told of it again. */
  lampKnown: boolean;
  /** In one's own matches a magazine can miss its well under heavy fire. */
  slips: boolean;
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
  ambience: 0.9,
  steps: 1,
  music: 0.45,
  voice: 0.8,
  showFps: false,
  perspective: 'fpp',
  colorblind: false,
  crosshair: '#ffffff',
  reticle: '#ff3b30',
  markOpen: 'own',
  markDeep: 'own',
  markBright: 1,
  heatLook: 'white',
  nightLook: 'green',
  hudScale: 1,
  reduceMotion: false,
  motionPreset: 'balanced',
  motion: { ...MOTION_PRESETS.balanced },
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
  touchLabels: false,
  hud: { ...HUD_DEFAULTS },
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
  lampKnown: false,
  slips: true,
  graphicsApi: 'webgl2',
};

/** Fewer and calmer movements: chosen here, or in the device's own settings. */
export const lessMotion = (s: { reduceMotion: boolean }): boolean => s.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function safeSet(key: string, v: string): void {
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
  return { ...DEFAULT_SETTINGS, aim: cloneAim(AIM_DEFAULTS), touchLayouts: normalizeSlots([]), motion: { ...MOTION_PRESETS.balanced }, hud: { ...HUD_DEFAULTS } };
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
  s.hud = { ...HUD_DEFAULTS, ...(parsed.hud ?? {}) };
  s.touchSlot = Math.max(0, Math.min(s.touchLayouts.length - 1, Number(s.touchSlot) | 0));
  delete s.touchCustom;
  // 0.7 and earlier had a 'reduce motion' switch and one camera-shake slider
  const old = parsed as Partial<Settings> & { cameraShake?: number };
  if (!parsed.motion) {
    const base: MotionPreset = parsed.reduceMotion ? 'reduced' : 'balanced';
    const m = { ...MOTION_PRESETS[base] };
    if (typeof old.cameraShake === 'number') m.shake = Math.max(0, Math.min(m.shake, old.cameraShake));
    s.motion = m;
  } else s.motion = { ...MOTION_PRESETS.balanced, ...parsed.motion };
  for (const k of Object.keys(s.motion) as (keyof MotionPrefs)[]) {
    const v = Number(s.motion[k]);
    s.motion[k] = Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : MOTION_PRESETS.balanced[k];
  }
  s.motionPreset = matchPreset(s.motion);
  delete (s as Partial<Settings> & { cameraShake?: number }).cameraShake;
  return s;
}

export function loadSettings(): Settings {
  const raw = safeGet(SETTINGS_KEY);
  if (!raw) return defaultSettings();
  try {
    const had = JSON.parse(raw) as Partial<Settings>, s = upgradeSettings(had);
    // until 0.19 the surroundings hung on the effects: whoever turned those down keeps it that way
    s.ambience = had.ambience ?? had.sfx ?? s.ambience;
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

const vault = new Vault<Profile>(() => localStorage, PROFILE_KEY, (raw) => readProfile(raw), ['frontline.diary.v1']);

export function loadProfile(): Profile {
  const found = vault.open(), p = found ?? newProfile(randomCallsign());
  refreshChallenges(p);
  // (whether anything is kept here is known by trying)
  vault.write(p);
  return p;
}
/** Tells how it went: not every browser keeps what it is given. */
/** Who wants to know when the progress was saved (the account). */
export const saved = { tell: (): void => {} };
export function saveProfile(p: Profile): Kept {
  saved.tell();
  return vault.write(p);
}
export function resetProfile(old: Profile): Profile {
  return replaceProfile(old, newProfile(randomCallsign()));
}
/** Another profile in place of this one; `formerProfile` gives the old one back. */
export function replaceProfile(old: Profile, p: Profile): Profile {
  refreshChallenges(p);
  saved.tell();
  vault.replace(old, p);
  return p;
}
export const formerProfile = (): Profile | null => vault.former();
/** Whether the last save was kept, and whether the one read at the start had to be taken from the copy. */
export const saveState = (): { kept: Kept; mended: boolean } => ({ kept: vault.kept, mended: vault.mended });
/** Takes over what another window has saved meanwhile. The object stays the same one. */
export function freshen(p: Profile): boolean {
  const n = vault.news();
  if (!n) return false;
  Object.assign(p, n);
  return true;
}
/** Asks the browser not to clear this page's data when it needs room. */
export function askToStay(): void {
  // (Firefox would ask the player about it in the middle of something else)
  if (!/firefox/i.test(navigator.userAgent)) void navigator.storage?.persist?.().catch(() => false);
}

/** The profile as a file, and back. */
export const profileFile = (p: Profile): string => JSON.stringify({ game: 'FRONTLINE', kind: 'profile', saved: new Date().toISOString(), profile: p }, null, 1);
export function fromFile(text: string): Profile | null {
  try {
    const o = JSON.parse(text) as { kind?: string; profile?: unknown };
    // (files from before 0.43 are the bare profile)
    return readProfile(o?.kind === 'profile' ? o.profile : o, true);
  } catch {
    return null;
  }
}

const A = ['Grey', 'Salt', 'Iron', 'Night', 'Harbor', 'Copper', 'Storm', 'Quiet', 'Lucky', 'Cold', 'Rapid', 'Low'];
const B = ['Heron', 'Anchor', 'Tide', 'Kite', 'Lantern', 'Gull', 'Wake', 'Rook', 'Fathom', 'Bosun', 'Pike', 'Mast'];
export function randomCallsign(): string {
  const r = (n: number) => Math.floor(Math.random() * n);
  return `${A[r(A.length)]}${B[r(B.length)]}${10 + r(89)}`;
}
