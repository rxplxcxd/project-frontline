/**
 * The haze of a place, for every shader that draws something far away: world, sky and water.
 *
 * Its colour follows the sky just above the horizon all round the compass (five numbers per channel:
 * mean, sin, cos, sin 2x, cos 2x, fitted by tools/sky/build.py) plus a glow towards the sun. One
 * colour for all directions made a skyline away from the sun brighter than the sky behind it.
 */
export const hazeGlsl = (mean: string, ring: string, sun: string, type: 'vec3' | 'vec4'): string => `
uniform ${type} ${mean}; uniform ${type} ${ring}1; uniform ${type} ${ring}2; uniform ${type} ${ring}3; uniform ${type} ${ring}4; uniform ${type} ${sun};
vec3 hazeAt(vec3 v, vec3 toSun){
  vec2 d=v.xz/max(length(v.xz),0.02);
  vec3 c=${mean}.rgb+${ring}1.rgb*d.x+${ring}2.rgb*d.y+${ring}3.rgb*(2.0*d.x*d.y)+${ring}4.rgb*(d.y*d.y-d.x*d.x);
  return max(c,${mean}.rgb*0.12)+${sun}.rgb*pow(max(dot(v,toSun),0.0),8.0);
}`;

/** Names of the four further uniforms. */
export const HAZE_RING = ['1', '2', '3', '4'] as const;

/** The same on the CPU (light of the menu scene, particles). */
export function hazeAt(ring: readonly (readonly [number, number, number])[], x: number, z: number): [number, number, number] {
  const l = Math.max(Math.hypot(x, z), 1e-3), s = x / l, c = z / l;
  return [0, 1, 2].map((k) => Math.max(ring[0]![k]! * 0.12, ring[0]![k]! + ring[1]![k]! * s + ring[2]![k]! * c + ring[3]![k]! * 2 * s * c + ring[4]![k]! * (c * c - s * s))) as [number, number, number];
}
