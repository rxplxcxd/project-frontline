import { ShaderStore } from '../babylon';

/**
 * One way to read relief pictures, however they are stored: plain (x y z), as BC5 (x y, nothing in blue) or as
 * ASTC (x in the colour, y in alpha, see blocks.ts). Only the last kind has an alpha below one.
 */
export const READ = `vec3 flRelief(vec4 t){
bool two=t.a<0.998; if(!two&&t.b>0.002) return t.xyz;
vec2 n=vec2(t.x,two?t.a:t.y); vec2 v=n*2.0-1.0;
return vec3(n,sqrt(max(0.0,1.0-dot(v,v)))*0.5+0.5);
}
`;

/** Every material of the engine reads its relief through this from now on. Before the first shader is built. */
export function readRelief(): void {
  const S = ShaderStore.IncludesShadersStore;
  if (S['bumpFragmentFunctions']!.includes('flRelief')) return;
  S['bumpFragmentFunctions'] = `#ifdef BUMP\n${READ}#endif\n${S['bumpFragmentFunctions']}`;
  const at = /(TEXRD|texture2D)\(bumpSampler,\s*vBumpUV(\s*\+\s*uvOffset)?\)\.xyz/g, plain = S['bumpFragment']!, n = plain.match(at)?.length ?? 0;
  if (n < 3) throw new Error(`relief: ${n} places found in the engine's shader, 3 expected`);
  S['bumpFragment'] = plain.replace(at, (m) => `flRelief(${m.slice(0, -4)})`);
}
