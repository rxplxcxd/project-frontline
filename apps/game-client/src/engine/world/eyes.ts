/**
 * The cameras of a house and the wall of screens that shows what they see. All screens share one picture, a field for each camera; one
 * field is drawn at a time, some a second, and only while somebody stands before the wall. The screen one looks at gets every other turn.
 * A camera whose lens is shot out leaves its screen dark.
 */
import { Camera, Color3, Color4, Constants, DynamicTexture, FreeCamera, Frustum, Material, Matrix, Mesh, Plane, RenderTargetTexture, StandardMaterial, TransformNode, Vector3, VertexData, Viewport, type AbstractMesh, type BaseTexture, type PBRMaterial, type Scene } from '../babylon';
import { EYE, type EyeDef, type HouseDef } from '@frontline/game-core';
import type { PlaceProp } from './houseView';

/** Screens across and up; their middles from each other (m) (casino.py, monitors). */
const COLS = 4, ROWS = 3, STEP = [1.3, 0.63] as const;
/** From here on somebody can see what is on them (m); fields drawn in a second. */
const SEEN = 11, RATE = 13;
const DARK = new Color4(0.006, 0.008, 0.009, 1);

export class HouseEyes {
  private readonly picture: RenderTargetTexture;
  private readonly cam: FreeCamera;
  private readonly lens = new Matrix();
  private readonly both = new Matrix();
  private readonly planes = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0));
  private readonly list: AbstractMesh[] = [];
  private readonly words: DynamicTexture;
  private readonly was: { mat: PBRMaterial; tex: BaseTexture | null } | null = null;
  private readonly dead: boolean[];
  private turn = 0;
  private due = 0;
  private odd = false;
  private on = false;
  /** Fields that have been drawn since the wall was last out of sight. */
  private fresh = 0;

  constructor(private readonly scene: Scene, private readonly def: HouseDef, place: PlaceProp, screens: PBRMaterial | null, side: number, root: TransformNode) {
    const eyes = def.eyes!, s = def.screens!;
    this.dead = eyes.map(() => false);
    for (const e of eyes) {
      const q = place({ type: 'cctv', pos: { ...e.at }, rotY: Math.atan2(e.to.x - e.at.x, e.to.z - e.at.z) });
      if (q) q.node.rotation.x = Math.atan2(e.at.y - e.to.y, Math.hypot(e.to.x - e.at.x, e.to.z - e.at.z));
    }
    const cam = (this.cam = new FreeCamera('eyes', new Vector3(), scene, false));
    cam.inputs.clear();
    cam.minZ = 0.08;
    cam.maxZ = 90;
    cam.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
    const half = !!scene.getEngine().getCaps().textureHalfFloatRender;
    const t = (this.picture = new RenderTargetTexture('eyes', { width: side * COLS, height: Math.round(side * 0.45) * ROWS }, scene, {
      generateMipMaps: false, type: half ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE, generateDepthBuffer: true, generateStencilBuffer: false,
    }));
    t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    // the field for the first camera is where the file has the last column, and its pictures run downwards
    t.uScale = t.vScale = -1;
    t.uOffset = t.vOffset = 1;
    t.activeCamera = cam;
    t.renderList = null;
    t.renderParticles = false;
    t.renderSprites = false;
    t.onClearObservable.add((e) => {
      const w = t.getRenderWidth(), h = t.getRenderHeight(), v = cam.viewport;
      e.enableScissor(Math.round(v.x * w), Math.round(v.y * h), Math.round(v.width * w), Math.round(v.height * h));
      e.clear(this.dead[this.turn] ? DARK : scene.clearColor, true, true, true);
      e.disableScissor();
    });
    t.getCustomRenderList = () => this.seen();
    if (screens) {
      this.was = { mat: screens, tex: screens.emissiveTexture };
      screens.emissiveTexture = t;
      screens.emissiveColor = Color3.White();
      screens.emissiveIntensity = 2.1;
    }

    // what stands on each picture: number, place, and that there is none
    const words = (this.words = new DynamicTexture('eyesText', { width: 1024, height: 372 }, scene, true));
    words.hasAlpha = true;
    const m = new StandardMaterial('eyesTextMat', scene);
    m.diffuseTexture = words;
    m.useAlphaFromDiffuseTexture = true;
    m.emissiveColor = new Color3(0.85, 0.9, 0.88);
    m.specularColor = Color3.Black();
    m.disableLighting = true;
    m.transparencyMode = Material.MATERIAL_ALPHABLEND;
    m.disableDepthWrite = true;
    const mesh = new Mesh('eyesText', scene), w = (COLS * STEP[0]) / 2, h = (ROWS * STEP[1]) / 2, d = new VertexData();
    // seen from its +z
    d.positions = [w, -h, 0, -w, -h, 0, -w, h, 0, w, h, 0];
    d.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    d.indices = [0, 2, 1, 0, 3, 2];
    d.applyToMesh(mesh);
    mesh.material = m;
    m.backFaceCulling = false;
    mesh.isPickable = false;
    mesh.parent = root;
    mesh.position.set(s.at.x + Math.sin(s.yaw) * 0.045, s.at.y + 0.02, s.at.z + Math.cos(s.yaw) * 0.045);
    mesh.rotation.y = s.yaw;
    this.write();
  }

  private write(): void {
    const g = this.words.getContext() as CanvasRenderingContext2D, W = 1024 / COLS, H = 372 / ROWS;
    g.clearRect(0, 0, 1024, 372);
    g.textBaseline = 'alphabetic';
    this.def.eyes!.forEach((e, i) => {
      const x = (i % COLS) * W, y = Math.floor(i / COLS) * H, l = x + W * 0.08, o = this.dead[i]!;
      g.font = '600 15px "Barlow Condensed", "Arial Narrow", sans-serif';
      g.fillStyle = 'rgba(0,0,0,.55)';
      const s = `CAM ${String(i + 1).padStart(2, '0')}  ${e.name.toUpperCase()}`;
      g.fillRect(l - 4, y + H * 0.12, g.measureText(s).width + 8, 19);
      g.fillStyle = o ? '#8d9896' : '#e9f2ef';
      g.fillText(s, l, y + H * 0.12 + 15);
      if (o) {
        g.font = '600 20px "Barlow Condensed", "Arial Narrow", sans-serif';
        g.textAlign = 'center';
        g.fillStyle = '#c9d4d1';
        g.fillText('NO SIGNAL', x + W / 2, y + H * 0.58);
        g.textAlign = 'left';
      } else {
        g.fillStyle = '#ff4a3d';
        g.beginPath();
        g.arc(x + W * 0.9, y + H * 0.2, 4, 0, 7);
        g.fill();
      }
    });
    this.words.update();
  }

  /** The screen in the middle of what somebody at `at` looks at along `dir`; -1: none. */
  private looked(at: Vector3, dir: Vector3): number {
    const s = this.def.screens!, nx = Math.sin(s.yaw), nz = Math.cos(s.yaw), into = dir.x * nx + dir.z * nz;
    if (into > -0.05) return -1;
    const t = -((at.x - s.at.x) * nx + (at.z - s.at.z) * nz) / into;
    // (the first picture is on the left of whoever looks at the wall)
    const x = -((at.x + dir.x * t - s.at.x) * nz - (at.z + dir.z * t - s.at.z) * nx), y = at.y + dir.y * t - s.at.y;
    const c = Math.floor(x / STEP[0] + COLS / 2), r = Math.floor(ROWS / 2 - y / STEP[1]);
    return c < 0 || c >= COLS || r < 0 || r >= ROWS ? -1 : r * COLS + c;
  }

  update(main: Camera, dt: number, whole: (e: EyeDef) => boolean): void {
    const s = this.def.screens!, at = main.globalPosition, dx = at.x - s.at.x, dz = at.z - s.at.z, eyes = this.def.eyes!;
    const near = Math.hypot(dx, dz) < SEEN && Math.abs(at.y - s.at.y) < 2.4 && dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw) > 0;
    let write = false;
    if (near) eyes.forEach((e, i) => {
      const d = !whole(e);
      if (d !== this.dead[i]) ((this.dead[i] = d), (write = true));
    });
    if (write) this.write();
    this.due -= dt;
    // (the first round of all fields goes faster)
    const go = near && this.due <= 0;
    if (go) {
      this.due = this.fresh < eyes.length ? 0 : 1 / RATE;
      const look = (this.odd = !this.odd) && this.fresh >= eyes.length ? this.looked(at, main.getForwardRay(1).direction) : -1;
      this.turn = look >= 0 ? look : (this.last = (this.last + 1) % eyes.length);
      this.fresh++;
      this.aim(eyes[this.turn]!, this.turn);
    }
    if (!near) this.fresh = 0;
    if (go !== this.on) {
      this.on = go;
      const l = main.customRenderTargets, i = l.indexOf(this.picture);
      if (go) l.push(this.picture);
      else if (i >= 0) l.splice(i, 1);
    }
  }
  private last = -1;

  private aim(e: EyeDef, i: number): void {
    const { cam } = this, l = Math.hypot(e.to.x - e.at.x, e.to.y - e.at.y, e.to.z - e.at.z), k = 0.1 / l;
    cam.position.set(e.at.x + (e.to.x - e.at.x) * k, e.at.y + (e.to.y - e.at.y) * k, e.at.z + (e.to.z - e.at.z) * k);
    cam.setTarget(new Vector3(e.to.x, e.to.y, e.to.z));
    cam.viewport = new Viewport((i % COLS) / COLS, 1 - (Math.floor(i / COLS) + 1) / ROWS, 1 / COLS, 1 / ROWS);
    const g = this.scene.getEngine();
    cam.fov = 2 * Math.atan(EYE.high);
    Matrix.PerspectiveFovLHToRef(cam.fov, EYE.wide / EYE.high, cam.minZ, cam.maxZ, this.lens, true, g.isNDCHalfZRange, 0, g.useReverseDepthBuffer);
    cam.freezeProjectionMatrix(this.lens);
    Frustum.GetPlanesToRef(cam.getViewMatrix(true).multiplyToRef(this.lens, this.both), this.planes);
  }

  private seen(): AbstractMesh[] {
    const out = this.list;
    out.length = 0;
    if (this.dead[this.turn]) return out;
    for (const m of this.scene.meshes) if (m.renderingGroupId === 0 && m.isEnabled() && m.isVisible && (m.alwaysSelectAsActiveMesh || m.isInFrustum(this.planes))) out.push(m);
    return out;
  }

  /** Every field once, while loading: a camera sees places the first look around does not, and their shaders have to be there. */
  prime(): void {
    this.def.eyes!.forEach((e, i) => {
      this.turn = i;
      this.aim(e, i);
      this.picture.render();
    });
    this.turn = 0;
  }

  /** The fields drawn so far and how many things were in the last (for tests). */
  get state(): { drawn: number; things: number; dead: boolean[]; turn: number } {
    return { drawn: this.fresh, things: this.list.length, dead: this.dead, turn: this.turn };
  }

  dispose(): void {
    if (this.was) this.was.mat.emissiveTexture = this.was.tex;
    this.picture.dispose();
    this.words.dispose();
    this.cam.dispose();
  }
}
