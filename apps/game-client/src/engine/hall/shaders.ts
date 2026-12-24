import { Effect } from '../babylon';
import { READ } from '../pictures/normals';

/**
 * How the hall is drawn. Its light was gathered beforehand (blender/hall/bake.py): the building has two
 * light pictures, the evening sky and all lamps, models have both at their corners. What a surface looks
 * like close up (joints, scratches, dents) comes from its normal map: the light in the air around it says
 * how much brighter or darker it gets when it is turned. Reflections come from round pictures taken in
 * the hall, set right for the place they are seen from.
 *
 * Values are linear light; exposure and film curve follow at the end as in the maps.
 */
const AIR = `
uniform highp sampler3D air; uniform vec4 air0; uniform vec4 air1; uniform vec4 air2;
vec3 airCell(vec3 p){ return (p - air0.xyz) * vec3(air1.xy, air1.x); }
/** Light that comes from one of six sides at a place. */
vec3 airSide(vec3 q, float k){
  vec3 c = texture(air, vec3(q.xy * air2.xy, (k * air1.z + clamp(q.z, 0.5, air1.z - 0.5)) * air2.z)).rgb;
  return c * c * c * air0.w;
}`;

const LAMPS = `
uniform vec4 lamps;
/** The lamps are switched on one bay after the other, from the gate to the front. x: how far that has come, y: strength, z: their hum. */
float lampsAt(vec3 p){
  float d = p.z - lamps.x;
  return lamps.y * smoothstep(-2.5, 2.5, d) * (1.0 + 0.35 * exp(-abs(d) * 0.6) * lamps.z);
}`;

const HAZE = `
uniform highp sampler3D mist; uniform vec4 haze; uniform vec4 focus;
/** What a place is about stands in the light; from y to z metres away everything steps back by x. */
float standing(vec3 p, vec3 eye){ return 1.0 - focus.x * smoothstep(focus.y, focus.z, distance(p, eye)); }
/** What the dust in the air adds and takes on the way from the eye. */
vec3 throughAir(vec3 col, vec3 eye, vec3 p){
  vec3 to = p - eye;
  float d = length(to), keep = exp(-d * haze.x), n = float(STEPS);
  vec3 sum = vec3(0.0);
  // each step reads the mean of the air it stands for, so few of them do; the grain only hides their edges
  float lod = log2(max(d / n * air1.x, 1.0)), j = 0.5 + 0.3 * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5);
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + j) / n;
    vec3 at = eye + to * t, q = airCell(at), c = textureLod(mist, vec3(q.xy * air2.xy, q.z / air1.z), lod).rgb;
    sum += c * c * c * air0.w * exp(-d * t * haze.x) * mix(1.0, lampsAt(at), haze.w);
  }
  return col * keep + sum * (d / n) * haze.x * haze.y;
}`;

const REFLECT = `
uniform samplerCube env; uniform vec4 envAt; uniform vec4 envIs; uniform vec3 boxLo; uniform vec3 boxHi;
/** What is seen in a surface: the round picture, moved from where it was taken to where it is looked into. */
vec3 seenIn(vec3 p, vec3 r, float rough){
  vec3 a = (boxHi - p) / r, b = (boxLo - p) / r, m = max(a, b);
  float t = max(min(min(m.x, m.y), m.z), 0.0);
  vec3 d = p + r * t - envAt.xyz;
  float lod = log2(envIs.x * (rough * rough + 0.0005)) * envIs.y;
  return textureLod(env, d, clamp(lod, 0.0, envIs.z)).rgb * envIs.w;
}
/** Share of the reflection for a surface: Karis' fit of the split sum. */
vec3 shine(vec3 f0, float rough, float nv){
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 k = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * k.x + k.y;
}`;

Effect.ShadersStore['hallVertexShader'] = `
precision highp float;
attribute vec3 position; attribute vec4 normal; attribute vec2 uv;
uniform mat4 viewProjection;
varying vec3 vP; varying vec3 vN; varying vec2 vUV;
#ifdef MODEL
attribute vec4 day; attribute vec4 lit;
uniform vec4 place;
varying vec3 vDay; varying vec3 vLit; varying float vKind;
#else
attribute vec4 base; attribute vec2 uv2; attribute vec4 color;
uniform float lift;
varying vec3 vB; varying vec2 vL; varying vec4 vC; varying float vKind;
#endif
void main(){
#ifdef MODEL
  vec3 p = position * place.w + place.xyz;
  // cube roots mix badly between corners that differ a lot, so they are undone here
  vDay = day.rgb * day.rgb * day.rgb; vLit = lit.rgb * lit.rgb * lit.rgb; vKind = normal.w;
#else
  vec3 p = position;
  p.y += lift * step(0.5, base.w);
  vB = base.xyz; vL = uv2; vC = vec4(color.rgb * color.rgb, color.a); vKind = normal.w;
#endif
  vP = p; vN = normal.xyz; vUV = uv;
  gl_Position = viewProjection * vec4(p, 1.0);
}`;

Effect.ShadersStore['hallFragmentShader'] = `
precision highp float;
precision highp sampler3D;
varying vec3 vP; varying vec3 vN; varying vec2 vUV;
uniform vec3 eye; uniform float range; uniform vec4 look;
#ifdef MODEL
varying vec3 vDay; varying vec3 vLit; varying float vKind;
#else
varying vec3 vB; varying vec2 vL; varying vec4 vC; varying float vKind;
uniform sampler2D light0; uniform sampler2D light1;
#endif
#ifdef COLOUR
uniform sampler2D col;
#endif
#ifdef RELIEF
uniform sampler2D nor; uniform sampler2D orm;
#endif
#ifdef MARK
uniform sampler2D orm;
#endif
#ifdef NOISE
uniform sampler2D noise;
#endif
#ifdef SIGNS
uniform vec4 signs; uniform vec4 hot0; uniform vec4 hot1; uniform float lift;
#endif
${AIR}
${LAMPS}
${HAZE}
${REFLECT}
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 lin(vec3 c){ return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
#ifdef RELIEF
${READ}#endif

/** Normal map without stored tangents: which way the picture runs follows from how it changes from pixel to pixel. */
vec3 turned(vec3 n, vec3 m){
  vec3 px = dFdx(vP), py = dFdy(vP);
  vec2 ux = dFdx(vUV), uy = dFdy(vUV);
  vec3 a = cross(py, n), b = cross(n, px);
  float side = sign(dot(n, cross(px, py)));
  vec3 T = (a * ux.x + b * uy.x) * side, B = (a * ux.y + b * uy.y) * side;
  float s = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return normalize((T * m.x + B * m.y) * s + n * m.z);
}

void main(){
  vec3 N = normalize(vN), V = normalize(eye - vP);
  vec3 albedo = vec3(0.5); float rough = 0.6, metal = 0.0, ao = 1.0, gloss = 1.0;
#ifdef MODEL
  vec3 base = N, day = vDay * range, lit = vLit * range;
#else
  vec3 base = normalize(vB), day = texture2D(light0, vL).rgb, lit = texture2D(light1, vL).rgb;
  day *= day * day * range; lit *= lit * lit * range;
#endif
#ifdef NOISE
  vec4 wide = texture2D(noise, vP.xz * 0.043 + vP.y * 0.071), fine = texture2D(noise, vP.zx * 0.29 + vP.y * 0.33);
#endif
#ifdef RELIEF
  vec3 o = texture2D(orm, vUV).rgb;
  vec3 m = flRelief(texture2D(nor, vUV)) * 2.0 - 1.0;
#ifdef TWICE
  // the same scan again, turned and at another size, takes over in every other patch: no two places have the same scratches
  vec2 uvB = vec2(vUV.y, -vUV.x) * 0.79 + vec2(0.37, 0.61);
  float other = smoothstep(0.46, 0.54, wide.b * 0.45 + fine.b * 0.55);
  vec3 mB = flRelief(texture2D(nor, uvB)) * 2.0 - 1.0;
  o = mix(o, texture2D(orm, uvB).rgb, other);
  m = mix(m, vec3(-mB.y, mB.x, mB.z), other);
#endif
#ifdef MODEL
  // these pictures stand on their head
  m.y = -m.y;
#endif
  m.xy *= look.x;
  N = turned(N, m);
  ao = o.r; rough = o.g; metal = o.b;
#endif
#ifdef PAINT
  {
    // o.r: where the paint still is. A second look at another scale breaks the repeating pattern of chips.
    ao = 1.0;
    vec3 raw = lin(texture2D(col, vUV).rgb);
#ifdef TWICE
    raw = mix(raw, lin(texture2D(col, uvB).rgb), other);
#endif
    float clean = clamp((vC.a - 0.5) * 2.0, 0.0, 1.0), bare = 1.0 - step(0.2, vC.a);
    // worn is what stands in the way or gets knocked: a few places, not half of everything
    float worn = smoothstep(0.5, 0.74, wide.r * 0.6 + fine.g * 0.4);
    float paint = max(max(o.r, 1.0 - worn), clean);
    vec3 coat = raw * vC.rgb * 2.5;
    coat = mix(vC.rgb, coat, mix(0.25, 1.0, worn));
    albedo = mix(mix(raw, coat, paint), vC.rgb, bare);
    metal = max(o.b * (1.0 - paint), bare);
    rough = clamp(o.g * 0.75 + 0.05 - bare * 0.22, 0.08, 1.0);
    // dust on what faces up, dirt towards the foot
    albedo = mix(albedo, vec3(0.16, 0.15, 0.135), clamp(base.y, 0.0, 1.0) * 0.28 * wide.g);
  }
#elif defined(COLOUR)
  albedo = lin(texture2D(col, vUV).rgb);
#ifndef MODEL
  albedo *= vC.rgb;
#endif
  albedo *= look.y;
#endif
#ifdef FLOOR
  {
    // years of traffic: darker lanes, dried spills, places that were ground smooth
    float lane = exp(-pow((abs(vP.x) - 1.25) * 1.5, 2.0)) * smoothstep(-24.0, -14.0, vP.z);
    float spots = smoothstep(0.55, 0.8, wide.b * 0.5 + fine.r * 0.5), polish = smoothstep(0.35, 0.75, wide.r);
    albedo *= mix(1.18, 0.72, wide.g) * (1.0 - lane * 0.3) * (1.0 - spots * 0.35);
    rough = clamp(rough + (polish - 0.5) * -0.34 + spots * -0.12 + (fine.g - 0.5) * 0.16, 0.12, 1.0);
  }
#endif
#ifdef PLAIN
  albedo = vC.rgb; rough = vKind > 0.5 ? 0.95 : 0.62; metal = 0.0; gloss = vKind > 0.5 ? 0.35 : 1.0;
#endif
#ifdef MARK
  {
    vec3 o = texture2D(orm, vUV * 0.31).rgb;
    float left = o.r * smoothstep(0.2, 0.5, wide.r * 0.55 + fine.g * 0.45);
    albedo = mix(vec3(0.05), vC.rgb, 0.18 + 0.66 * left); rough = 0.55;
  }
#endif
#ifdef PRINT
  rough = 0.42;
#endif
  // how the light changes when the surface is turned
  vec3 q = airCell(vP), ab = base * base, an = N * N;
  vec3 k = vec3(N.x > 0.0 ? 0.0 : 1.0, N.y > 0.0 ? 2.0 : 3.0, N.z > 0.0 ? 4.0 : 5.0), kb = vec3(base.x > 0.0 ? 0.0 : 1.0, base.y > 0.0 ? 2.0 : 3.0, base.z > 0.0 ? 4.0 : 5.0);
  vec3 X = airSide(q, k.x), Y = airSide(q, k.y), Z = airSide(q, k.z);
  vec3 now = X * an.x + Y * an.y + Z * an.z;
#ifdef TURNED
  // edges share the light of the face they belong to, which may look another way
  vec3 was = airSide(q, kb.x) * ab.x + airSide(q, kb.y) * ab.y + airSide(q, kb.z) * ab.z;
#else
  vec3 was = X * ab.x + Y * ab.y + Z * ab.z;
#endif
  vec3 e = vec3(0.004) + was * 0.12, ratio = clamp((now + e) / (was + e), 0.3, 2.2);
  float on = lampsAt(vP);
  vec3 here = day * look.z + lit * on;
#ifdef SIGNS
  // the sign under the pointer has its lamps turned up
  float n = floor((vP.x - signs.x) / signs.y), glow = 0.0;
  if (vP.y - lift > signs.z && vP.y - lift < signs.w && n >= 0.0 && n < 6.0) glow = n < 4.0 ? hot0[int(n)] : hot1[int(n) - 4];
  here *= 1.0 + glow * 0.9;
#endif
  vec3 soft = here * ratio * ao;
  float nv = clamp(dot(N, V), 0.02, 1.0);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  // where little light arrives, there is something in the way of the reflection too
  float open = clamp(lum(here) / (lum(now) * mix(look.z, on, 0.5) + 0.003) * 1.25, 0.0, 1.0);
  vec3 r = reflect(-V, N);
  // a reflection from below the surface does not exist
  r = normalize(r + base * max(0.0, 0.05 - dot(r, base)));
  vec3 seen = seenIn(vP, r, rough) * mix(0.25, 1.0, on * 0.5 + look.z * 0.5) * open * mix(1.0, ao, 0.6) * gloss;
  vec3 c = albedo * (1.0 - metal) * soft + seen * shine(f0, rough, nv);
#ifdef MODEL
  // bulbs of small lamps
  c += albedo * vKind * 9.0 * on;
#endif
  c = throughAir(c * standing(vP, eye), eye, vP);
#ifdef LAB
  // one part of the sum by itself (hall-lab.html)
  if (look.w > 0.5) c = look.w < 1.5 ? here : look.w < 2.5 ? albedo : look.w < 3.5 ? ratio * 0.5 : look.w < 4.5 ? seen : look.w < 5.5 ? N * 0.5 + 0.5 : look.w < 6.5 ? vec3(ao, rough, metal) : look.w < 7.5 ? vec3(open) : now;
#endif
  gl_FragColor = vec4(c, 1.0);
}`;

/** What shines by itself: lamps, screens, windows, the evening behind the gate; and glass. */
Effect.ShadersStore['hallglowFragmentShader'] = `
precision highp float;
precision highp sampler3D;
varying vec3 vP; varying vec3 vN; varying vec2 vUV; varying vec4 vC; varying float vKind; varying vec3 vB; varying vec2 vL;
uniform vec3 eye; uniform float range; uniform vec4 look; uniform float time;
#ifdef COLOUR
uniform sampler2D col;
#endif
${AIR}
${LAMPS}
${HAZE}
${REFLECT}
vec3 lin(vec3 c){ return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
void main(){
  vec3 c = vec3(0.0); float a = 1.0;
#ifdef LAMP
  c = vC.rgb * look.x * lampsAt(vP);
#endif
#ifdef SKY
  // dirty panes with the evening behind them; the ones in the roof have seen more weather
  vec3 dirt = lin(texture2D(col, vUV * 0.4).rgb);
  c = vec3(0.24, 0.33, 0.45) * mix(vec3(1.0), dirt, 0.55) * (vKind > 0.5 ? 0.7 : 1.1) * look.x * look.z;
#endif
#ifdef MIST
  c = mix(vec3(0.30, 0.38, 0.47), vec3(0.12, 0.17, 0.24), clamp(vUV.y, 0.0, 1.0)) * 1.2 * look.x * look.z;
#endif
#ifdef SCREEN
  vec3 s = lin(texture2D(col, vUV).rgb);
  // a slow line runs over the picture, as on every worn screen
  float line = exp(-pow(fract(vP.y * 0.9 + time * 0.11) * 9.0, 2.0));
  c = s * look.x * (1.0 + 0.12 * line) * smoothstep(0.0, 0.6, lamps.y);
#endif
#ifdef PANE
  vec3 V = normalize(eye - vP), N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  float f = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 5.0);
  c = seenIn(vP, reflect(-V, N), 0.03) * f;
  a = f + 0.05;
  gl_FragColor = vec4(c + vec3(0.01, 0.012, 0.012), a);
#else
  gl_FragColor = vec4(throughAir(c * standing(vP, eye), eye, vP), 1.0);
#endif
}`;
Effect.ShadersStore['hallglowVertexShader'] = Effect.ShadersStore['hallVertexShader']!;

/**
 * Dust: specks that drift about whoever looks, bright where a lamp shines into the air and gone in the dark.
 * They belong to the hall, not to the eye: every one keeps its place while the camera flies past it.
 */
Effect.ShadersStore['halldustVertexShader'] = `
precision highp float;
precision highp sampler3D;
/** Where it is in its box, 0 to 1, and which corner this is. */
attribute vec3 position; attribute vec2 uv;
uniform mat4 viewProjection; uniform vec3 eye; uniform vec3 box; uniform vec4 lens; uniform float time;
varying vec2 vAt; varying vec3 vLight;
${AIR}
${LAMPS}
uniform highp sampler3D mist;
void main(){
  vec3 s = position, k = fract(s.yzx * 7.31 + s.zxy * 3.17);
  vec3 drift = vec3(sin(time * 0.11 + s.y * 43.0) * 0.24 + time * 0.014, sin(time * 0.17 + s.z * 31.0) * 0.12 - time * 0.009, sin(time * 0.09 + s.x * 37.0) * 0.24 + time * 0.02);
  vec3 p = eye + (fract(s + (drift - eye) / box) - 0.5) * box;
  vec4 c = viewProjection * vec4(p, 1.0);
  // the eye is set to about two and a half metres: what floats closer or further off is a soft disc
  float d = max(c.w, 0.01), own = mix(0.0009, 0.0026, k.x * k.x * k.x), r = max(own + abs(d - 2.5) / max(d, 0.35) * 0.0011, lens.z * d);
  vec3 q = airCell(p), m = textureLod(mist, vec3(q.xy * air2.xy, q.z / air1.z), 0.0).rgb;
  // a speck smaller than a pixel is as large as one, and fainter instead; it tumbles, so it glints
  float seen = (own * own) / (r * r) * smoothstep(0.25, 0.6, d) * (1.0 - smoothstep(0.32, 0.5, d / box.z)) * (0.65 + 0.35 * sin(time * (0.7 + k.y * 1.6) + k.z * 40.0));
  vLight = m * m * m * air0.w * lampsAt(p) * seen;
  c.xy += uv * r * lens.xy;
  gl_Position = c;
  vAt = uv;
}`;
Effect.ShadersStore['halldustFragmentShader'] = `
precision highp float;
varying vec2 vAt; varying vec3 vLight;
uniform float strength;
void main(){
  float a = 1.0 - dot(vAt, vAt);
  if (a <= 0.0) discard;
  vec3 c = vLight * strength;
  // no speck outshines a lamp
  gl_FragColor = vec4(c * a / (1.0 + max(c.r, max(c.g, c.b)) * 3.0), 1.0);
}`;
