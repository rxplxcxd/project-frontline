/**
 * Renders library models with the game's own loader and materials. Driven by
 * tools/asset-manager/preview.mjs (contact sheets, load check of every file).
 */
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
import { Color3, Color4, Constants, DirectionalLight, DynamicTexture, Engine, FreeCamera, ImageProcessingConfiguration, Mesh, MeshBuilder, Scene, StandardMaterial, Vector3, Viewport } from '../src/engine/babylon';
import { LibLoader, LibMaterials, MODEL, type LibPart } from '../src/engine/libAssets';
import { dress } from '../src/engine/world/pages';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, antialias: true }, false);
const scene = new Scene(engine);
scene.clearColor = new Color4(0.2, 0.22, 0.25, 1);
const ip = scene.imageProcessingConfiguration;
ip.toneMappingEnabled = true;
ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
ip.exposure = 1.15;

// sky gradient -> reflection probe, the same way the game lights its materials
const sky = MeshBuilder.CreateSphere('sky', { diameter: 200, sideOrientation: Mesh.BACKSIDE }, scene);
const dt = new DynamicTexture('sky', { width: 8, height: 256 }, scene, false);
const g = dt.getContext() as CanvasRenderingContext2D;
const gr = g.createLinearGradient(0, 0, 0, 256);
for (const [s, c] of [[0, '#ffffff'], [0.3, '#c9dcef'], [0.48, '#eef1f2'], [0.52, '#8a857c'], [1, '#4c4842']] as const) gr.addColorStop(s, c);
g.fillStyle = gr;
g.fillRect(0, 0, 8, 256);
dt.update();
const sm = new StandardMaterial('sky', scene);
sm.emissiveTexture = dt;
sm.disableLighting = true;
sky.material = sm;
sky.layerMask = 0x10000000;
const probe = new ReflectionProbe('env', 64, scene, true, true);
probe.renderList!.push(sky);
probe.refreshRate = 0;
scene.environmentTexture = probe.cubeTexture;
const hemi = new HemisphericLight('h', new Vector3(0, 1, 0), scene);
hemi.intensity = 0.45;
hemi.groundColor = new Color3(0.35, 0.33, 0.3);
const sun = new DirectionalLight('s', new Vector3(-0.5, -1, 0.65), scene);
sun.intensity = 1.9;

const mats = new LibMaterials(scene, import.meta.env.BASE_URL, { aniso: 4, maxLights: 2 }), loader = new LibLoader(scene, import.meta.env.BASE_URL, mats, { aniso: 4 });
/** A part as a mesh of its own: flat models have none in the game, where they are only drawn merged. */
function meshOf({ mesh, shape: s, cls }: LibPart): Mesh {
  if (mesh) return mesh;
  const m = new Mesh('flat', scene);
  dress(m, s.painted ? MODEL : MODEL.without('color'), s.u8, s.n, s.min, s.max, s.idx);
  m.hasVertexAlpha = false;
  m.material = mats.get(cls!);
  return m;
}
const VIEWS: [number, number][] = [[-0.65, 0.42], [2.3, 0.3], [0, 1.15]];
const cams = VIEWS.map((_, i) => {
  const c = new FreeCamera('c' + i, Vector3.Zero(), scene);
  c.minZ = 0.001;
  c.maxZ = 1000;
  c.fov = 0.5;
  c.layerMask = 0x0fffffff;
  c.viewport = new Viewport(i / 3, 0, 1 / 3, 1);
  return c;
});
scene.activeCameras = cams;

async function show(id: string, lod = 0): Promise<{ png: string; tris: number; draws: number; dims: number[] } | { error: string }> {
  const m = await loader.load(id);
  if (!m) return { error: 'did not load' };
  const parts = m.variants.flatMap((v) => (lod && v.lod1.length ? v.lod1 : v.lod0));
  // variants of a set stand next to each other
  let at = 0;
  const offs = new Map<unknown, number>();
  if (m.variants.length > 1)
    for (const v of m.variants) {
      let lo = 1e9, hi = -1e9;
      for (const { shape } of v.lod0) {
        lo = Math.min(lo, shape.min.x);
        hi = Math.max(hi, shape.max.x);
      }
      for (const p of [...v.lod0, ...v.lod1]) offs.set(p, at - lo);
      at += (hi - lo) * 1.08;
    }
  const min = new Vector3(1e9, 1e9, 1e9), max = new Vector3(-1e9, -1e9, -1e9);
  const shown = parts.map((p) => {
    const mesh = meshOf(p), x = offs.get(p) ?? 0;
    mesh.setEnabled(true);
    mesh.position.set(x, 0, 0);
    min.minimizeInPlaceFromFloats(p.shape.min.x + x, p.shape.min.y, p.shape.min.z);
    max.maximizeInPlaceFromFloats(p.shape.max.x + x, p.shape.max.y, p.shape.max.z);
    return mesh;
  });
  const c = min.add(max).scale(0.5), r = Math.max(0.01, max.subtract(min).length() / 2);
  VIEWS.forEach(([yaw, pitch], i) => {
    const d = (r / Math.sin(0.25)) * 0.86;
    cams[i]!.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d);
    cams[i]!.minZ = d * 0.05;
    cams[i]!.maxZ = d * 4 + 300;
    cams[i]!.setTarget(c);
  });
  await scene.whenReadyAsync();
  scene.render();
  scene.render();
  const png = canvas.toDataURL('image/jpeg', 0.9);
  // models are looked at once: free them and their textures again
  parts.forEach((p, i) => p.cls && shown[i]!.dispose());
  loader.unload(id);
  return { png, tris: Math.round(m.triangles), draws: parts.length, dims: [max.x - min.x, max.y - min.y, max.z - min.z].map((v) => +v.toFixed(3)) };
}
/** Triangles whose winding agrees with their normals, per part (tools/debug/lib-winding.mjs). */
async function winding(id: string): Promise<string[]> {
  const m = await loader.load(id);
  if (!m) return ['did not load'];
  return m.variants.flatMap((v) => v.lod0).map(({ mesh, cls, shape }) => {
    const { pos: P, nrm: N, idx: I } = shape.spread();
    let agree = 0, against = 0;
    for (let i = 0; i < I.length; i += 3) {
      const [a, b, c] = [I[i]! * 3, I[i + 1]! * 3, I[i + 2]! * 3] as [number, number, number];
      const at = (A: ArrayLike<number>, o: number) => new Vector3(A[o], A[o + 1], A[o + 2]);
      const g = Vector3.Cross(at(P, b).subtract(at(P, a)), at(P, c).subtract(at(P, a)));
      if (Vector3.Dot(g, at(N, a).add(at(N, b)).add(at(N, c))) > 0) agree++;
      else against++;
    }
    return `${cls ?? 'own'}: mesh side ${mesh?.sideOrientation}, material side ${mesh?.material?.sideOrientation}, culling ${mesh?.material?.backFaceCulling}, winding along normal ${agree}, against ${against}`;
  });
}

Object.assign(window, { winding, showAsset: show, ready: true, glError: () => engine._gl.getError(), Constants });
