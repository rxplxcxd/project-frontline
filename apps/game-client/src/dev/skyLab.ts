/** Development only (tools/sky/prefilter.mjs): turns a panorama into Babylon's prefiltered .env format. */
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture';
import { EnvironmentTextureTools } from '@babylonjs/core/Misc/environmentTextureTools';
import { Engine, Scene, FreeCamera, Vector3 } from '../engine/babylon';
import '@babylonjs/core/Materials/Textures/baseTexture.polynomial';
import '@babylonjs/core/Engines/Extensions/engine.readTexture';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';

const engine = new Engine(document.getElementById('render') as HTMLCanvasElement, false);
const scene = new Scene(engine);
new FreeCamera('c', Vector3.Zero(), scene);

async function convert(b64: string, size: number): Promise<string> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes]));
  const tex = await new Promise<HDRCubeTexture>((res, rej) => {
    const t: HDRCubeTexture = new HDRCubeTexture(url, scene, size, false, true, false, true, () => res(t), (m) => rej(new Error(m ?? 'load failed')), false, true, true);
  });
  const buf = new Uint8Array((await EnvironmentTextureTools.CreateEnvTextureAsync(tex, { imageType: 'image/png' })) as ArrayBuffer);
  let s = '';
  for (let i = 0; i < buf.length; i += 32768) s += String.fromCharCode(...buf.subarray(i, i + 32768));
  tex.dispose();
  return btoa(s);
}
(window as unknown as { __sky: unknown }).__sky = { convert };
