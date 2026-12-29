import skyData from '../../content/skies.json';
import lightData from '../../content/light.json';
import type { ProbeGrid } from './layout';
import type { NightSky } from './nightSky';

/**
 * The art direction in numbers: one entry per place and weather (documentation/CREATIVE_QUALITY_AUDIT.md).
 * Light is measured in "open white ground under this sky = 1", so exposure alone decides how dark
 * a night is, and the same paint looks the same on every map.
 */
export interface Look {
  exposure: number;
  contrast: number;
  /** -100..100: colour strength of the whole picture, and hue pushes for shadows and highlights. */
  saturation: number;
  shadows?: { hue: number; density: number };
  highlights?: { hue: number; density: number };
  /** Haze per metre and the height it thins out over. */
  haze: number;
  hazeHeight: number;
  /** How much of the glow around the sun ends up in the haze. */
  glow: number;
  /** Sun strength on top of the sky's own numbers. */
  sun: number;
  /** How far the eye adapts in dark rooms (1 = not at all). */
  adapt: number;
  /** Clouds move this fast. */
  drift: number;
  water: { deep: [number, number, number]; shallow: [number, number, number] };
  night?: NightSky;
  /** At night, for a tower that stands on the map and is drawn like the town beyond it: how much of the sky it gets. */
  far?: number;
}

const SEA = { deep: [0.012, 0.03, 0.036] as [number, number, number], shallow: [0.03, 0.07, 0.075] as [number, number, number] };
const LAGOON = { deep: [0.008, 0.045, 0.065] as [number, number, number], shallow: [0.03, 0.12, 0.13] as [number, number, number] };

export const LOOKS: Record<string, Look> = {
  // Blackwater: steel, salt and rain. Cold sky, warm lamps.
  bw_storm: { exposure: 1.5, contrast: 1.08, saturation: -8, shadows: { hue: 215, density: 26 }, highlights: { hue: 38, density: 14 }, haze: 0.0085, hazeHeight: 60, glow: 0.6, sun: 1, adapt: 1.1, drift: 1, water: SEA, night: { stars: 0.7, clouds: [0.02, 0.045], moon: [0.017, 0.9], meteors: 0, aurora: 0 } },
  bw_night: { exposure: 1.5, contrast: 1.08, saturation: -8, shadows: { hue: 215, density: 26 }, highlights: { hue: 38, density: 14 }, haze: 0.0035, hazeHeight: 60, glow: 0.6, sun: 1, adapt: 1.1, drift: 1, water: SEA, night: { stars: 0.9, clouds: [90, 100], moon: [0.014, 1.5], meteors: 0.5, aurora: 0.16 } },
  bw_dawn: { exposure: 1.5, contrast: 1.07, saturation: -6, shadows: { hue: 210, density: 20 }, highlights: { hue: 35, density: 18 }, haze: 0.0105, hazeHeight: 26, glow: 0.45, sun: 1, adapt: 2, drift: 0.25, water: SEA },
  bw_dusk: { exposure: 1.35, contrast: 1.08, saturation: 0, shadows: { hue: 225, density: 26 }, highlights: { hue: 30, density: 20 }, haze: 0.0035, hazeHeight: 40, glow: 0.3, sun: 1, adapt: 2, drift: 0.2, water: SEA },
  bw_day: { exposure: 1.6, contrast: 1.08, saturation: -8, shadows: { hue: 205, density: 14 }, haze: 0.0042, hazeHeight: 50, glow: 0.7, sun: 1, adapt: 2, drift: 0.5, water: SEA },
  // Dead Freight: rust, ballast and low sun. Warm dust against blue shade.
  df_dawn: { exposure: 1.5, contrast: 1.08, saturation: 0, shadows: { hue: 220, density: 18 }, highlights: { hue: 36, density: 22 }, haze: 0.0085, hazeHeight: 18, glow: 0.35, sun: 1, adapt: 2, drift: 0.2, water: SEA },
  df_night: { exposure: 1.5, contrast: 1.08, saturation: -8, shadows: { hue: 215, density: 26 }, highlights: { hue: 38, density: 14 }, haze: 0.0035, hazeHeight: 60, glow: 0.6, sun: 1, adapt: 1.1, drift: 1, water: SEA, night: { stars: 0.9, clouds: [90, 100], moon: [0.014, 1.5], meteors: 0.5, aurora: 0 } },
  df_day: { exposure: 2.0, contrast: 1.07, saturation: -4, shadows: { hue: 210, density: 10 }, haze: 0.0032, hazeHeight: 45, glow: 0.7, sun: 1, adapt: 2, drift: 0.4, water: SEA },
  df_dusk: { exposure: 1.65, contrast: 1.08, saturation: 2, shadows: { hue: 230, density: 24 }, highlights: { hue: 28, density: 22 }, haze: 0.0038, hazeHeight: 30, glow: 0.3, sun: 1, adapt: 2, drift: 0.2, water: SEA },
  // Deepwater: open sea around steel. Yellow lamps, black water, and now and then red light from above.
  dw_night: { exposure: 1.5, contrast: 1.08, saturation: -4, shadows: { hue: 215, density: 24 }, highlights: { hue: 38, density: 12 }, haze: 0.003, hazeHeight: 60, glow: 0.5, sun: 1, adapt: 1.1, drift: 1, water: SEA, night: { stars: 0.9, clouds: [90, 100], moon: [0.014, 1.2], meteors: 0.5, aurora: 0 }, far: 0.06 },
  dw_dawn: { exposure: 1.3, contrast: 1.12, saturation: -2, shadows: { hue: 212, density: 18 }, highlights: { hue: 34, density: 18 }, haze: 0.0032, hazeHeight: 16, glow: 0.25, sun: 1, adapt: 2, drift: 0.25, water: SEA },
  dw_day: { exposure: 1.6, contrast: 1.09, saturation: -10, shadows: { hue: 205, density: 16 }, haze: 0.0048, hazeHeight: 60, glow: 0.7, sun: 1, adapt: 2, drift: 0.9, water: SEA },
  // High Stakes: gold, red and marble by lamplight; outside a warm town night, dusk behind palms, neon in the rain.
  hs_night: { exposure: 1.5, contrast: 1.08, saturation: 2, shadows: { hue: 235, density: 16 }, highlights: { hue: 40, density: 16 }, haze: 0.0026, hazeHeight: 50, glow: 0.5, sun: 1, adapt: 1.1, drift: 0.6, water: LAGOON, night: { stars: 0.6, clouds: [90, 100], moon: [0.014, 1.2], meteors: 0.3, aurora: 0 }, far: 0.12 },
  hs_dusk: { exposure: 1.4, contrast: 1.08, saturation: 2, shadows: { hue: 235, density: 20 }, highlights: { hue: 34, density: 18 }, haze: 0.003, hazeHeight: 40, glow: 0.35, sun: 1, adapt: 1.6, drift: 0.2, water: LAGOON },
  hs_rain: { exposure: 1.5, contrast: 1.08, saturation: 0, shadows: { hue: 240, density: 22 }, highlights: { hue: 36, density: 14 }, haze: 0.0075, hazeHeight: 55, glow: 0.5, sun: 1, adapt: 1.1, drift: 1, water: LAGOON, night: { stars: 0, clouds: [0.02, 0.045], moon: [0.017, 0.4], meteors: 0, aurora: 0 }, far: 0.12 },
  // Sunfall: white sand and water one sees the bottom of; evening over the reef; a warm monsoon that hides everything.
  sf_day: { exposure: 0.95, contrast: 1.1, saturation: 4, shadows: { hue: 205, density: 14 }, highlights: { hue: 44, density: 8 }, haze: 0.0011, hazeHeight: 60, glow: 0.4, sun: 1, adapt: 2, drift: 0.4, water: LAGOON },
  sf_dusk: { exposure: 1.2, contrast: 1.1, saturation: 4, shadows: { hue: 240, density: 20 }, highlights: { hue: 30, density: 20 }, haze: 0.0021, hazeHeight: 45, glow: 0.3, sun: 1, adapt: 2, drift: 0.2, water: LAGOON },
  sf_rain: { exposure: 1.5, contrast: 1.08, saturation: -4, shadows: { hue: 210, density: 24 }, highlights: { hue: 38, density: 14 }, haze: 0.009, hazeHeight: 50, glow: 0.5, sun: 1, adapt: 1.1, drift: 1, water: LAGOON, night: { stars: 0, clouds: [0.02, 0.045], moon: [0.017, 0.4], meteors: 0, aurora: 0 }, far: 0.12 },
  // Cold Storage: a low sun over snow and long blue shadows; green light over black; a wall of snow with lamps in it.
  cs_day: { exposure: 0.92, contrast: 1.12, saturation: 0, shadows: { hue: 215, density: 24 }, highlights: { hue: 34, density: 14 }, haze: 0.0016, hazeHeight: 40, glow: 0.4, sun: 1, adapt: 2, drift: 0.2, water: SEA },
  cs_night: { exposure: 1.4, contrast: 1.08, saturation: 2, shadows: { hue: 205, density: 24 }, highlights: { hue: 40, density: 12 }, haze: 0.0024, hazeHeight: 50, glow: 0.4, sun: 1, adapt: 1.2, drift: 0.4, water: SEA, night: { stars: 1, clouds: [90, 100], moon: [0.013, 1.1], meteors: 0.5, aurora: 0.55 }, far: 0.08 },
  fc_dusk: { exposure: 1.35, contrast: 1.08, saturation: 4, shadows: { hue: 230, density: 16 }, highlights: { hue: 34, density: 18 }, haze: 0.003, hazeHeight: 40, glow: 0.35, sun: 1, adapt: 1.5, drift: 0.2, water: SEA },
  fc_night: { exposure: 1.45, contrast: 1.08, saturation: 3, shadows: { hue: 230, density: 16 }, highlights: { hue: 38, density: 16 }, haze: 0.0026, hazeHeight: 50, glow: 0.45, sun: 1, adapt: 1.1, drift: 0.5, water: SEA, night: { stars: 0.8, clouds: [90, 100], moon: [0.014, 1.2], meteors: 0.3, aurora: 0 }, far: 0.12 },
  sk_dawn: { exposure: 1.12, contrast: 1.07, saturation: 2, shadows: { hue: 215, density: 18 }, highlights: { hue: 36, density: 18 }, haze: 0.0022, hazeHeight: 90, glow: 0.4, sun: 1, adapt: 2, drift: 0.2, water: SEA },
  sk_dusk: { exposure: 1.35, contrast: 1.09, saturation: 4, shadows: { hue: 228, density: 22 }, highlights: { hue: 32, density: 18 }, haze: 0.0022, hazeHeight: 90, glow: 0.4, sun: 1, adapt: 1.8, drift: 0.2, water: SEA },
  sk_rain: { exposure: 1.5, contrast: 1.08, saturation: -4, shadows: { hue: 218, density: 24 }, highlights: { hue: 36, density: 14 }, haze: 0.005, hazeHeight: 90, glow: 0.4, sun: 1, adapt: 1.3, drift: 1, water: SEA, night: { stars: 0, clouds: [0.02, 0.045], moon: [0.017, 0.4], meteors: 0, aurora: 0 }, far: 0.12 },
  pw_noon: { exposure: 0.72, contrast: 1.1, saturation: 4, shadows: { hue: 220, density: 16 }, highlights: { hue: 38, density: 12 }, haze: 0.0014, hazeHeight: 34, glow: 0.35, sun: 1, adapt: 2.1, drift: 0.15, water: SEA },
  pw_dusk: { exposure: 1.2, contrast: 1.08, saturation: 6, shadows: { hue: 235, density: 18 }, highlights: { hue: 34, density: 20 }, haze: 0.0034, hazeHeight: 36, glow: 0.5, sun: 1, adapt: 1.7, drift: 0.15, water: SEA },
  pw_night: { exposure: 1.4, contrast: 1.08, saturation: 2, shadows: { hue: 225, density: 16 }, highlights: { hue: 40, density: 14 }, haze: 0.0022, hazeHeight: 50, glow: 0.4, sun: 1, adapt: 1.15, drift: 0.3, water: SEA, night: { stars: 1.3, clouds: [96, 100], moon: [0.018, 1.5], meteors: 0.5, aurora: 0 }, far: 0.2 },
  lt_night: { exposure: 1.25, contrast: 1.1, saturation: 4, shadows: { hue: 210, density: 14 }, highlights: { hue: 42, density: 12 }, haze: 0.004, hazeHeight: 50, glow: 0.2, sun: 1, adapt: 1.6, drift: 0.1, water: SEA },
  lt_closed: { exposure: 1.3, contrast: 1.1, saturation: 4, shadows: { hue: 210, density: 14 }, highlights: { hue: 42, density: 12 }, haze: 0.007, hazeHeight: 50, glow: 0.2, sun: 1, adapt: 1.5, drift: 0.1, water: SEA },
  cs_white: { exposure: 1.35, contrast: 1.04, saturation: -6, shadows: { hue: 212, density: 20 }, highlights: { hue: 38, density: 14 }, haze: 0.045, hazeHeight: 90, glow: 0.3, sun: 1, adapt: 1.2, drift: 1, water: SEA, night: { stars: 0, clouds: [0.02, 0.045], moon: [0.017, 0.2], meteors: 0, aurora: 0 }, far: 0.08 },
  // Meridian Island: clear sea air, sunlit slopes, blue distance.
  mi_day: { exposure: 0.78, contrast: 1.1, saturation: -4, shadows: { hue: 215, density: 14 }, highlights: { hue: 42, density: 10 }, haze: 0.00042, hazeHeight: 170, glow: 0.4, sun: 1, adapt: 1.9, drift: 0.3, water: LAGOON },
  mi_dusk: { exposure: 0.95, contrast: 1.1, saturation: 0, shadows: { hue: 230, density: 20 }, highlights: { hue: 30, density: 18 }, haze: 0.0006, hazeHeight: 150, glow: 0.3, sun: 1, adapt: 1.9, drift: 0.2, water: LAGOON },
};

type V3 = [number, number, number];

export interface SkyInfo {
  /** What the open sky gives, as a part of what it gives by day. */
  open: number;
  id: string;
  range: number;
  low: number;
  level: number;
  sun: V3;
  sunFrom: V3;
  haze: V3;
  hazeSun: V3;
  /** Haze over the compass, see world/haze.ts. */
  ring: V3[];
  zenith: V3;
  ambient: V3;
  ground: V3;
  look: Look;
}

export interface LightInfo {
  range: number;
  width: number;
  height: number;
  probeRange: number;
  /** The same place with every lamp out (a second pair of pictures): its numbers. */
  out?: { range: number; probeRange: number };
  /** Arenas. */
  grid?: ProbeGrid;
  /** Terrain maps. */
  groundRange?: number;
}

const SKIES = skyData as unknown as Record<string, Omit<SkyInfo, 'id' | 'look' | 'open'> & { map: string; variant: string; night?: number }>;
const LIGHTS = lightData as unknown as Record<string, LightInfo>;

/** Sky of a map's weather, in units of its own open-ground light. */
export function skyFor(map: string, variant: string): SkyInfo {
  const all = Object.entries(SKIES).filter(([, s]) => s.map === map);
  const [id, s] = all.find(([, x]) => x.variant === variant) ?? all[0] ?? Object.entries(SKIES)[0]!;
  // at night the sky gives a few hundredths of what it would by day; the lamps burn as they always do
  const level = s.level / (s.night ?? 1);
  const n = (v: V3): V3 => [v[0] / level, v[1] / level, v[2] / level];
  return { id, open: s.night ?? 1, range: s.range / level, low: s.low, level, sunFrom: s.sunFrom, sun: n(s.sun), haze: n(s.haze), hazeSun: n(s.hazeSun), ring: s.ring.map(n), zenith: n(s.zenith), ambient: n(s.ambient), ground: n(s.ground), look: LOOKS[id]! };
}

export const lightFor = (sky: string): LightInfo | null => LIGHTS[sky] ?? null;
