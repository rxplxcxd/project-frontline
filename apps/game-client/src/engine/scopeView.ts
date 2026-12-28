/**
 * The picture in a magnifying glass. A second camera stands where the eye is and looks along the barrel with a view as narrow as the
 * glass makes it; what it sees is shown on the pane (optics.ts) and nowhere else. Around the glass the world stays as far away as it is.
 *
 * It runs only while an eye is behind such a glass, draws only what stands in the narrow view, and takes its list from what the main
 * camera has in sight already. No shader is built for it: the picture is of the same kind as the one the main camera draws into.
 */
import { Camera, Color4, Constants, FreeCamera, Frustum, Matrix, Plane, Quaternion, RenderTargetTexture, Vector3, type AbstractMesh, type Observer, type Scene } from './babylon';

/** How many times closer the glass in front of the eye brings what is seen through it (1: none). Read by whoever saves work on far things. */
export const closer = { by: 1 };
/** The camera that sees warmth instead of light, while there is one (bodyHeat.ts). */
export const thermal: { eye: Camera | null } = { eye: null };

/** The view of the second camera is a little wider than the pane, which moves about before the eye. */
const ROOM = 1.12;

export class ScopeView {
  readonly picture: RenderTargetTexture;
  private readonly cam: FreeCamera;
  private readonly planes = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0));
  private readonly list: AbstractMesh[] = [];
  private readonly turn = new Quaternion();
  private readonly dir = new Vector3(0, 0, 1);
  private readonly watch: Observer<Camera>;
  private readonly clear = new Color4();
  private on = false;
  /** Tangent of half of what the second camera sees. */
  private tan = 0.1;

  constructor(private readonly scene: Scene, private readonly main: Camera, side: number, samples: number) {
    const caps = scene.getEngine().getCaps(), half = !!caps.textureHalfFloatRender;
    const cam = (this.cam = new FreeCamera('scope', new Vector3(), scene, false));
    cam.inputs.clear();
    cam.rotationQuaternion = new Quaternion();
    cam.fovMode = Camera.FOVMODE_VERTICAL_FIXED;
    const t = (this.picture = new RenderTargetTexture('scope', side, scene, {
      generateMipMaps: false, type: half ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE, samplingMode: Constants.TEXTURE_BILINEAR_SAMPLINGMODE,
      generateDepthBuffer: true, generateStencilBuffer: false, samples,
    }));
    t.wrapU = t.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
    t.activeCamera = cam;
    t.renderParticles = true;
    t.renderSprites = true;
    t.renderList = null;
    // where nothing is drawn nothing is warm
    t.onClearObservable.add((e) => e.clear(this.clear.copyFrom(scene.clearColor).set(scene.clearColor.r, scene.clearColor.g, scene.clearColor.b, 1), true, true, true));
    t.getCustomRenderList = (_face, all, count) => this.seen(all as readonly AbstractMesh[] | null, count);
    this.watch = scene.onBeforeCameraRenderObservable.add((c) => c === this.main && this.on && this.follow())!;
  }

  /** Side of the picture for a screen so many pixels high. */
  static side(height: number): number {
    return height < 560 ? 512 : height < 860 ? 768 : 1024;
  }

  /** `by`: how many times closer; `dir`: where the barrel points, as the eye sees it; `half`: tangent of half the pane. Returns the scale for the shader. */
  show(by: number, dir: Vector3, half: number, heat = false): number {
    thermal.eye = heat ? this.cam : null;
    closer.by = Math.max(1, by);
    this.dir.copyFrom(dir).normalize();
    this.tan = Math.max(0.004, (half * ROOM) / closer.by);
    if (!this.on) {
      this.on = true;
      this.main.customRenderTargets.push(this.picture);
    }
    return half * ROOM;
  }

  hide(): void {
    closer.by = 1;
    thermal.eye = null;
    if (!this.on) return;
    this.on = false;
    const l = this.main.customRenderTargets, i = l.indexOf(this.picture);
    if (i >= 0) l.splice(i, 1);
  }

  get running(): boolean {
    return this.on;
  }
  /** How many things it drew last. */
  get drawn(): number {
    return this.list.length;
  }

  /** Into place, once the main camera has its own for this picture. */
  private follow(): void {
    const { cam, main } = this, w = main.getWorldMatrix();
    w.decompose(undefined, cam.rotationQuaternion!, cam.position);
    cam.rotationQuaternion!.multiplyInPlace(Quaternion.FromUnitVectorsToRef(Vector3.LeftHandedForwardReadOnly, this.dir, this.turn));
    cam.fov = 2 * Math.atan(this.tan);
    cam.minZ = main.minZ;
    cam.maxZ = main.maxZ;
    // its picture is square: left to itself the engine would take the shape of the screen, and everybody in the glass would be drawn thin
    const e = this.scene.getEngine();
    Matrix.PerspectiveFovLHToRef(cam.fov, 1, cam.minZ, cam.maxZ, this.lens, true, e.isNDCHalfZRange, 0, e.useReverseDepthBuffer);
    cam.freezeProjectionMatrix(this.lens);
    Frustum.GetPlanesToRef(cam.getViewMatrix(true).multiplyToRef(this.lens, this.both), this.planes);
  }
  private readonly both = new Matrix();
  private readonly lens = new Matrix();

  /** What stands in the narrow view; never the weapon itself. */
  private seen(all: readonly AbstractMesh[] | null, count: number): AbstractMesh[] {
    const out = this.list;
    out.length = 0;
    if (all) for (let i = 0; i < count; i++) {
      const m = all[i]!;
      if (m.renderingGroupId === 0 && (m.alwaysSelectAsActiveMesh || m.isInFrustum(this.planes))) out.push(m);
    }
    return out;
  }

  dispose(): void {
    this.hide();
    this.scene.onBeforeCameraRenderObservable.remove(this.watch);
    this.picture.dispose();
    this.cam.dispose();
  }
}
