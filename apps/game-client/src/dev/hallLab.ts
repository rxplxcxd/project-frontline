/** The menu's hall on its own, for looking at it from its cameras: tools/look/hall.mjs. */
import { loadSettings } from '../core/store';
import { watchView } from '../core/viewport';
import { Color4, Scene, Vector3 } from '../engine/babylon';
import { Hall, type StationId, type View } from '../engine/hall/hall';
import { Renderer } from '../engine/renderer';
import { holdLightLimits } from '../engine/lightLimit';
import { installWorldLight } from '../engine/world/worldLight';

const q = new URLSearchParams(location.search);
watchView();
const r = new Renderer(document.getElementById('render') as HTMLCanvasElement, { ...loadSettings(), quality: (q.get('q') ?? 'pc-high') as never });
const scene = r.scene, cam = r.camera;
installWorldLight();
holdLightLimits(scene);
scene.fogMode = Scene.FOGMODE_NONE;
scene.clearColor = new Color4(0, 0, 0, 1);
const t0 = performance.now();
const hall = await Hall.load(scene, import.meta.env.BASE_URL, r.quality, (n, of) => (document.title = `hall ${n}/${of}`));
const took = performance.now() - t0;
scene.imageProcessingConfiguration.contrast = 1.06;
r.expose(+(q.get('expose') ?? 1.5));
cam.minZ = 0.1;
cam.maxZ = 170;
function go(v: StationId | View, tall = false): void {
  const s: View = typeof v === 'string' ? (tall ? hall.list.views[v].tall : hall.list.views[v]) : v;
  cam.position.set(...s.at);
  cam.rotation.set((s.pitch * Math.PI) / 180, (s.yaw * Math.PI) / 180, 0);
  cam.fov = (s.fov * Math.PI) / 180;
}
go('home');
await scene.whenReadyAsync();
const frame = (n = 1): number => {
  const a = performance.now();
  for (let i = 0; i < n; i++) {
    hall.update(0.016, cam.position);
    scene.render();
  }
  const gl = (r.engine as unknown as { _gl: WebGL2RenderingContext })._gl;
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  return (performance.now() - a) / n;
};
(window as unknown as { __hall: unknown }).__hall = { hall, r, scene, go, frame, took, Vector3, draws: () => scene.getActiveMeshes().length };
document.title = 'hall ready';
