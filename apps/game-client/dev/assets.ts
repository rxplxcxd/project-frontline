/**
 * Renders library models with the game's own loader and materials. Driven by
 * tools/asset-manager/preview.mjs (contact sheets, load check of every file).
 */
import { Color3, Color4, Constants, DirectionalLight, DynamicTexture, Engine, FreeCamera, HemisphericLight, ImageProcessingConfiguration, Mesh, MeshBuilder, ReflectionProbe, Scene, StandardMaterial, Vector3, Viewport } from '../src/engine/babylon';
import { LibLoader, LibMaterials } from '../src/engine/libAssets';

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

const loader = new LibLoader(scene, import.meta.env.BASE_URL, new LibMaterials(scene, import.meta.env.BASE_URL, { aniso: 4, maxLights: 2 }), { aniso: 4 });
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
  const parts = lod && m.lod1.length ? m.lod1 : m.lod0;
  const min = new Vector3(1e9, 1e9, 1e9), max = new Vector3(-1e9, -1e9, -1e9);
  for (const p of parts) {
    p.mesh.setEnabled(true);
    p.mesh.position.y = 0;
    p.mesh.computeWorldMatrix(true);
    p.mesh.refreshBoundingInfo();
    const b = p.mesh.getBoundingInfo().boundingBox;
    min.minimizeInPlace(b.minimumWorld);
    max.maximizeInPlace(b.maximumWorld);
  }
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
  for (const p of parts) p.mesh.setEnabled(false);
  // models are looked at once: free the textures again
  for (const p of [...m.lod0, ...m.lod1]) p.mesh.dispose(false, p.cls === null);
  return { png, tris: Math.round(m.triangles), draws: parts.length, dims: [max.x - min.x, max.y - min.y, max.z - min.z].map((v) => +v.toFixed(3)) };
}
Object.assign(window, { showAsset: show, ready: true, glError: () => engine._gl.getError(), Constants });
