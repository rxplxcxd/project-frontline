/**
 * What only the night has: stars, the moon, shooting stars and northern lights, worked out in the sky's own shader (define NIGHT).
 * A photograph of stars is a smear at the size a sky can have in memory; points drawn at the size of a pixel stay points.
 * Light in the game's unit, see look.ts.
 */
export interface NightSky {
  /** How bright the stars are. */
  stars: number;
  /** Between these two brightnesses of the photograph a cloud closes over the stars. */
  clouds: [number, number];
  /** The disc: radius in radians (the real one has 0.0045, which nobody would call a moon in a game) and brightness. */
  moon: [number, number];
  /** How often a star falls: the share of the slots of eleven seconds that have one. */
  meteors: number;
  /** Northern lights. */
  aurora: number;
}

export const NIGHT_UNIFORMS = ['nightA', 'nightB', 'clock'];

export const nightGlsl = `
#ifdef NIGHT
uniform vec4 nightA; // stars, cloud from, cloud to, meteors
uniform vec3 nightB; // moon radius, moon light, aurora
uniform float clock;
float h1(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p){ return vec3(h1(p), h1(p + 17.7), h1(p + 41.3)); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(vec3(i, 1.0)), h1(vec3(i + vec2(1.0, 0.0), 1.0)), f.x), mix(h1(vec3(i + vec2(0.0, 1.0), 1.0)), h1(vec3(i + vec2(1.0), 1.0)), f.x), f.y);
}
// how near a direction is to the Milky Way, and how it is torn by dust
float milky(vec3 d){
  const vec3 pole = vec3(0.62, 0.34, -0.707);
  float off = dot(d, pole), band = exp(-off * off * 26.0);
  vec2 q = d.xz / (abs(d.y) + 0.6) * 3.0;
  float dust = vn(q * 1.7 + 3.0) * 0.6 + vn(q * 4.3) * 0.3 + vn(q * 9.0) * 0.1;
  return band * smoothstep(0.22, 0.72, dust + 0.25 * band);
}
vec3 starsAt(vec3 d, float px, float many){
  // the sky as the six sides of a box, each cut into cells with at most one star
  vec3 a = abs(d); float side; vec2 q;
  if (a.y >= a.x && a.y >= a.z) { side = d.y > 0.0 ? 1.0 : 2.0; q = d.xz / a.y; }
  else if (a.x >= a.z) { side = d.x > 0.0 ? 3.0 : 4.0; q = d.zy / a.x; }
  else { side = d.z > 0.0 ? 5.0 : 6.0; q = d.xy / a.z; }
  vec2 g = q * 46.0, c = floor(g);
  vec3 h = h3(vec3(c, side));
  // the point stays off the edges of its cell, so that it is never cut
  vec2 at = c + 0.2 + 0.6 * h.xy;
  float r = length(g - at) / 46.0, m = h1(vec3(c.yx, side + 9.0));
  // a handful of bright ones, many that are only just seen, and more of them along the Milky Way
  float mag = pow(m, 34.0) * 5.0 + 0.3 * pow(m, 9.0) + 0.05 * m;
  float size = px * (0.4 + 0.3 * clamp(mag, 0.0, 1.0));
  float glow = exp(-r * r / (size * size));
  float tw = 1.0 - 0.28 * smoothstep(0.55, 0.0, d.y) * (0.5 + 0.5 * sin(clock * (2.0 + 5.0 * h.z) + h.x * 50.0));
  vec3 tint = mix(vec3(1.0, 0.82, 0.66), vec3(0.74, 0.86, 1.0), smoothstep(0.1, 0.6, h.z));
  return tint * (glow * mag * tw * step(0.62 - 0.5 * many, h.z + 0.2 * m));
}
vec3 fallingStar(vec3 d){
  float slot = floor(clock / 11.0), t = clock - slot * 11.0;
  vec3 h = h3(vec3(slot, 3.0, 7.0));
  if (h.x > nightA.w || t > 1.1) return vec3(0.0);
  float yaw = h.y * 6.2832, el = 0.45 + 0.5 * h.z;
  vec3 from = vec3(sin(yaw) * cos(el), sin(el), cos(yaw) * cos(el));
  float turn = h1(vec3(slot, 9.0, 2.0)) * 2.4 - 1.2;
  vec3 e = normalize(cross(vec3(0.0, 1.0, 0.0), from)), n = cross(from, e);
  vec3 way = normalize(e * sin(turn) - n * cos(turn));
  float along = atan(dot(d, way), dot(d, from)), off = asin(clamp(dot(d, cross(from, way)), -1.0, 1.0));
  float head = t * 0.42, back = head - along;
  float tail = back > 0.0 ? exp(-back * 16.0) : exp(-back * back * 90000.0);
  return vec3(0.85, 0.95, 1.0) * (tail * exp(-off * off * 900000.0) * smoothstep(0.0, 0.12, t) * smoothstep(1.1, 0.5, t) * 2.2);
}
vec3 northernLights(vec3 d){
  if (d.y < 0.03) return vec3(0.0);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < AURORA; i++) {
    float k = float(i) / float(AURORA);
    vec2 p = d.xz * ((1.0 + k * 0.55) / (d.y + 0.16));
    // a curtain: a line that winds about, bright where one looks along it
    float w = p.y - 2.1 + 0.9 * vn(vec2(p.x * 0.42 + clock * 0.013, 3.0)) + 0.26 * vn(vec2(p.x * 1.7 - clock * 0.03, 8.0));
    float w2 = w - 1.5 + 0.5 * vn(vec2(p.x * 0.6 - clock * 0.01, 21.0));
    float ray = 0.45 + 0.55 * vn(vec2(p.x * 9.0 + clock * 0.12, 5.0));
    float c = exp(-w * w * 26.0) + 0.5 * exp(-w2 * w2 * 20.0);
    sum += mix(vec3(0.10, 0.95, 0.42), vec3(0.45, 0.16, 0.75), smoothstep(0.15, 1.0, k)) * (c * ray * (1.0 - k * 0.75));
  }
  float breath = 0.55 + 0.45 * vn(vec2(clock * 0.05, 2.0));
  return sum * (breath * smoothstep(0.03, 0.2, d.y) * smoothstep(1.0, 0.55, d.y) / float(AURORA));
}
vec3 nightAt(vec3 d, vec3 photo, vec3 moonDir){
  float px = max(length(fwidth(d)), 0.0004), cover = smoothstep(nightA.y, nightA.z, dot(photo, vec3(0.2126, 0.7152, 0.0722)));
  float open = 1.0 - cover, low = smoothstep(0.02, 0.22, d.y);
  vec3 c = photo;
  float toMoon = acos(clamp(dot(d, moonDir), -1.0, 1.0));
  // its light drowns the stars beside it
  float dim = open * low * smoothstep(nightB.x, nightB.x * 9.0 + 0.1, toMoon);
  // in a storm they stand only in the holes of the clouds, which wander with the wind
  if (nightA.y < 50.0) dim *= smoothstep(0.52, 0.74, vn(d.xz * (2.6 / (d.y + 0.35)) + vec2(clock * 0.012, 0.0)));
  float way = nightA.y < 50.0 ? 0.0 : milky(d);
  c += (starsAt(d, px, way) + vec3(0.8, 0.88, 1.0) * way * 0.011) * (nightA.x * dim);
  if (nightA.w > 0.0) c += fallingStar(d) * (open * low);
  if (nightB.z > 0.0) c += northernLights(d) * (nightB.z * open);
  // the air around it is lit, and in a storm the clouds before it are
  c += vec3(0.62, 0.74, 1.0) * (nightB.y * (0.05 * exp(-toMoon * 26.0) + 0.018 * exp(-toMoon * 6.0)));
  if (toMoon < nightB.x * 1.2) {
    vec3 e = normalize(cross(vec3(0.0, 1.0, 0.0), moonDir)), n = cross(moonDir, e);
    vec2 m = vec2(dot(d, e), dot(d, n)) / sin(nightB.x);
    float r = length(m), rim = smoothstep(1.0 + px / nightB.x, 1.0 - px / nightB.x, r);
    vec3 at = vec3(m, sqrt(max(0.0, 1.0 - r * r)));
    float day = smoothstep(-0.05, 0.3, dot(at, normalize(vec3(-0.55, 0.25, 0.8))));
    // seas and a few bright craters
    float sea = smoothstep(0.42, 0.66, vn(m * 1.7 + 4.3) * 0.7 + vn(m * 4.1 + 1.0) * 0.3);
    float spot = smoothstep(0.75, 0.95, vn(m * 7.0 + 9.0));
    vec3 face = vec3(1.0, 0.97, 0.9) * (0.95 - 0.42 * sea + 0.2 * spot) * (day + 0.012);
    // through a cloud it is a pale patch
    float veil = mix(0.35, 1.0, smoothstep(0.35, 0.65, vn(d.xz * 9.0 + clock * 0.02)));
    c = mix(c, c * 0.35 + face * nightB.y, rim * mix(1.0, 0.75 * veil, step(nightA.y, 50.0)));
  }
  return c;
}
#endif
`;
