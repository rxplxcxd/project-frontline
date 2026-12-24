/**
 * The menu's hall on its own, for looking at it from its cameras: tools/look/hall.mjs. With ?scene the
 * way the menu shows it: with the weapon on the bench, the operator on the platform and the moving camera.
 */
import { WEAPONS } from '@frontline/game-core';
import { Loading, WAYS } from '../core/loading';
import { loadSettings } from '../core/store';
import { watchView } from '../core/viewport';
import { Color4, Scene, Vector3 } from '../engine/babylon';
import { Hall, type StationId, type View } from '../engine/hall/hall';
import { holdLightLimits } from '../engine/lightLimit';
import { Renderer } from '../engine/renderer';
import { Stage } from '../engine/stage';
import { installWorldLight } from '../engine/world/worldLight';
import { HallScene } from '../game/hall/scene';

const q = new URLSearchParams(location.search), canvas = document.getElementById('render') as HTMLCanvasElement, settings = { ...loadSettings(), quality: (q.get('q') ?? 'pc-high') as never };
watchView();
const base = import.meta.env.BASE_URL, t0 = performance.now();
const read = (r: Renderer): void => {
  const gl = (r.engine as unknown as { _gl: WebGL2RenderingContext })._gl;
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
};

if (q.has('scene')) {
  const stage = new Stage(), load = new Loading(WAYS.start, (s) => (document.title = s.label));
  await stage.boot(canvas, settings, base, load);
  const hs = new HallScene(stage), at = q.get('at') as StationId | null;
  await hs.enter(false, at ?? 'home');
  hs.bench!.set('kv7', { optic: 'reddot' }, null);
  hs.ready!.set('pmpd', 0, 'kv7');
  await load.step('shaders');
  const loaded = performance.now() - t0;
  while (!hs.built) await new Promise((r) => setTimeout(r, 20));
  const frame = (n = 1): number => {
    const a = performance.now();
    for (let i = 0; i < n; i++) {
      hs.update();
      stage.scene.render();
    }
    read(stage.renderer);
    return (performance.now() - a) / n;
  };
  /** The scene goes on for so many steps of a tenth of a second, without pictures. */
  const settle = async (n = 12): Promise<void> => {
    for (let i = 0; i < n; i++) {
      hs.update();
      await new Promise((r) => setTimeout(r, 100));
    }
  };
  const go = async (id: StationId): Promise<void> => {
    if (hs.station !== id) hs.go(id);
    await settle(30);
  };
  frame(2);
  (window as unknown as { __hall: unknown }).__hall = { hall: stage.hall, r: stage.renderer, scene: stage.scene, hs, stage, frame, go, settle, took: loaded, WEAPONS, Vector3, draws: () => stage.scene.getActiveMeshes().length };
} else {
  const r = new Renderer(canvas, settings), scene = r.scene, cam = r.camera;
  installWorldLight();
  holdLightLimits(scene);
  scene.fogMode = Scene.FOGMODE_NONE;
  scene.clearColor = new Color4(0, 0, 0, 1);
  const hall = await Hall.load(scene, base, r.quality, (n, of) => (document.title = `hall ${n}/${of}`)), took = performance.now() - t0;
  scene.imageProcessingConfiguration.contrast = 1.06;
  r.expose(+(q.get('expose') ?? 1.5));
  cam.minZ = 0.1;
  cam.maxZ = 170;
  const go = (v: StationId | View, tall = false): void => {
    const s: View = typeof v === 'string' ? (tall ? hall.list.views[v].tall : hall.list.views[v]) : v;
    cam.position.set(...s.at);
    cam.rotation.set((s.pitch * Math.PI) / 180, (s.yaw * Math.PI) / 180, 0);
    cam.fov = (s.fov * Math.PI) / 180;
  };
  go('home');
  await scene.whenReadyAsync();
  const frame = (n = 1): number => {
    const a = performance.now();
    for (let i = 0; i < n; i++) {
      hall.update(0.016, cam.position);
      scene.render();
    }
    read(r);
    return (performance.now() - a) / n;
  };
  (window as unknown as { __hall: unknown }).__hall = { hall, r, scene, go, frame, took, Vector3, draws: () => scene.getActiveMeshes().length };
}
document.title = 'hall ready';
