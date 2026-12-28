/**
 * What one sees in a sight: its glass, the mark in it, and a free way through.
 *
 * The mark of a real sight lies far away, on the line the shot takes. So it is not a thing on the weapon: the
 * shader draws it by direction, around the middle of the picture, and the pane only decides where it can be
 * seen. However the weapon sways or kicks, the mark shows where the next shot goes.
 *
 * `clear` is the same pane once more, drawn before the rest of the weapon and without colour: nothing that
 * lies behind it gets drawn any more. So no front sight, barrel or suppressor can stand in the picture, on no
 * weapon and with no combination of attachments.
 */
import { Color3, Constants, DynamicTexture, Effect, ShaderMaterial, Texture, Vector2, Vector4, type Mesh, type Scene, type TransformNode, type Vector3 } from './babylon';
import type { ScopeView } from './scopeView';
import type { Mark, Sight } from './sightLine';

const CLEAR = 'sightClear';

Effect.ShadersStore['sightVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldView; uniform mat4 projection;
uniform vec4 pane;   // its middle and half its size
varying vec3 vP; varying vec2 vQ;
void main(){
  vec4 p = worldView * vec4(position, 1.0);
  vP = p.xyz; vQ = (position.xy - pane.xy) / pane.zw;
  gl_Position = projection * p;
}`;
Effect.ShadersStore['sightFragmentShader'] = `
precision highp float;
varying vec3 vP; varying vec2 vQ;
uniform sampler2D mark; uniform sampler2D picture;
uniform vec2 through; // half of what the picture in a magnifying glass shows (tangent), how much of it is seen
uniform vec4 axis;   // where the mark stands (tangents), half the size of its picture (tangent), how bright it is
uniform vec4 glass;  // aimed 0..1, how much the glass hides from the side, how square it is (2 = round, a scope), how wide its dark rim
uniform vec4 edge;   // eye off the middle (x, y), whether the mark shows from the side, how dark the rim is
uniform vec3 ink; uniform vec3 sky;
void main(){
  vec3 t = texture2D(mark, (vP.xy / vP.z - axis.xy) / axis.z * 0.5 + 0.5).rgb;
  vec2 q = abs(vQ + edge.xy);
  float e = pow(pow(q.x, glass.z) + pow(q.y, glass.z), 1.0 / glass.z);
  float aim = glass.x, show = mix(edge.z, 1.0, aim), shine = smoothstep(-0.9, 1.1, vQ.y + 0.3 * vQ.x);
  // from the side the glass shows the sky, from behind no more than a breath of colour
  float a = mix(glass.y, 0.03, aim);
  // a scope is a dark tube behind its lens: only a crescent of sky shows in it
  if (glass.z < 3.0) shine = 0.12 * shine + 0.75 * smoothstep(0.25, 1.0, length(vQ + vec2(0.35, -0.45))) * smoothstep(-0.2, 1.0, vQ.y - 0.5 * vQ.x);
  vec3 c = sky * mix(vec3(0.035, 0.05, 0.07) + vec3(0.2, 0.25, 0.32) * shine * shine, vec3(0.32, 0.46, 0.5), aim) * a;
  // behind a magnifying glass the eye sees the picture of a second camera, never the world itself
  vec3 near = texture2D(picture, clamp((vP.xy / vP.z - axis.xy) / through.x * 0.5 + 0.5, 0.0, 1.0)).rgb;
  c = mix(c, near, through.y); a = mix(a, 1.0, through.y);
  float black = max(t.b * show, smoothstep(1.0 - glass.w, 1.02, e) * edge.w);
  c *= 1.0 - black;
  a += (1.0 - a) * black;
  vec3 lit = mix(ink, vec3(1.0), t.r * 0.1) * t.r + ink * t.g * 0.4;
  gl_FragColor = vec4(c + lit * axis.w * show, a);
}`;

/** Marks are drawn once at load: red = lit, green = its glow, blue = etched black. `deg` is the angle from the middle to the border of the picture. */
interface Drawing { px: number; deg: number; grow?: number; draw: (g: CanvasRenderingContext2D, k: number) => void }

const glow = (g: CanvasRenderingContext2D, w: number, path: () => void): void => {
  for (const [f, a] of [[7, 0.05], [4.4, 0.09], [2.7, 0.16], [1.7, 0.25]] as const) {
    g.strokeStyle = `rgba(0,255,0,${a})`;
    g.lineWidth = w * f;
    path();
    g.stroke();
  }
  g.strokeStyle = '#f00';
  g.lineWidth = w;
  path();
  g.stroke();
};
const spot = (g: CanvasRenderingContext2D, r: number, halo: number): void => {
  const f = g.createRadialGradient(0, 0, 0, 0, 0, halo);
  f.addColorStop(0, 'rgba(0,255,0,0.75)');
  f.addColorStop(r / halo, 'rgba(0,255,0,0.55)');
  f.addColorStop(0.55, 'rgba(0,255,0,0.12)');
  f.addColorStop(1, 'rgba(0,255,0,0)');
  g.fillStyle = f;
  g.fillRect(-halo, -halo, halo * 2, halo * 2);
  g.fillStyle = '#f00';
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
};
/** Lines that reach the border go on to the edge of the glass: the picture's last pixels repeat. */
const bar = (g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number): void => {
  g.strokeStyle = '#00f';
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
};

const DRAWINGS: Record<Mark, Drawing> = {
  dot: { px: 128, deg: 0.72, draw: (g, k) => spot(g, 0.15 * k, 0.65 * k) },
  ring: {
    px: 512, deg: 1.75, draw: (g, k) => {
      glow(g, 0.07 * k, () => { g.beginPath(); g.arc(0, 0, 1.12 * k, 0, 7); });
      for (let i = 0; i < 4; i++) {
        const c = Math.cos((i * Math.PI) / 2), s = Math.sin((i * Math.PI) / 2);
        glow(g, 0.07 * k, () => { g.beginPath(); g.moveTo(c * 1.12 * k, s * 1.12 * k); g.lineTo(c * 1.36 * k, s * 1.36 * k); });
      }
      spot(g, 0.085 * k, 0.3 * k);
    },
  },
  cross: {
    px: 512, deg: 2.6, grow: 2.6, draw: (g, k) => {
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1]] as const) {
        bar(g, x * 0.95 * k, y * 0.95 * k, x * 1.75 * k, y * 1.75 * k, 0.034 * k);
        bar(g, x * 1.75 * k, y * 1.75 * k, x * 3 * k, y * 3 * k, 0.105 * k);
        bar(g, x * 1.35 * k - y * 0.1 * k, y * 1.35 * k - x * 0.1 * k, x * 1.35 * k + y * 0.1 * k, y * 1.35 * k + x * 0.1 * k, 0.034 * k);
      }
      glow(g, 0.05 * k, () => { g.beginPath(); g.arc(0, 0, 0.62 * k, Math.PI * 0.72, Math.PI * 2.28); });
      spot(g, 0.066 * k, 0.24 * k);
    },
  },
  // for long shots: thin lines with a tick for every so much, heavy posts outside, a small lit cross in the middle. One unit is a hundredth of the radius
  fine: {
    px: 1024, deg: 100, grow: 0.185, draw: (g, k) => {
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1]] as const) {
        bar(g, x * 3.4 * k, y * 3.4 * k, x * 62 * k, y * 62 * k, 0.36 * k);
        bar(g, x * 62 * k, y * 62 * k, x * 104 * k, y * 104 * k, 1.7 * k);
        for (let i = 1; i <= 5; i++) {
          const d = i * 10 * k, l = (i % 2 ? 1.3 : 2.4) * k;
          bar(g, x * d - y * l, y * d - x * l, x * d + y * l, y * d + x * l, 0.36 * k);
        }
        glow(g, 0.34 * k, () => { g.beginPath(); g.moveTo(x * 1 * k, y * 1 * k); g.lineTo(x * 5 * k, y * 5 * k); });
      }
      bar(g, 0, -3.4 * k, 0, -104 * k, 0.36 * k);
      spot(g, 0.3 * k, 1.1 * k);
    },
  },
};
/** Marks of glasses that magnify. */
const deep = (m: Mark): boolean => m === 'cross' || m === 'fine';

export class SightGlass {
  private readonly mats = {} as Record<Mark, ShaderMaterial>;
  private readonly clearMat: ShaderMaterial;
  private pane: Mesh | null = null;
  private clear: Mesh | null = null;
  private sight: Sight | null = null;
  private readonly ink = new Color3(1, 0.07, 0.035);
  private readonly axis = new Vector4();
  private readonly glass = new Vector4();
  private readonly edge = new Vector4();
  private readonly size = new Vector4(0, 0, 1, 1);

  private readonly through = new Vector2(1, 0);

  constructor(scene: Scene, private readonly view: ScopeView) {
    const make = (name: string, blend: boolean) => {
      const m = new ShaderMaterial(name, scene, { vertex: 'sight', fragment: 'sight' }, { attributes: ['position'], uniforms: ['worldView', 'projection', 'pane', 'axis', 'glass', 'edge', 'ink', 'sky', 'through'], samplers: ['mark'], needAlphaBlending: blend });
      m.backFaceCulling = false;
      return m;
    };
    for (const k of Object.keys(DRAWINGS) as Mark[]) {
      const d = DRAWINGS[k], tex = new DynamicTexture(`mark_${k}`, d.px, scene, true, Texture.TRILINEAR_SAMPLINGMODE), g = tex.getContext() as CanvasRenderingContext2D;
      g.fillStyle = '#000';
      g.fillRect(0, 0, d.px, d.px);
      g.globalCompositeOperation = 'lighter';
      g.translate(d.px / 2, d.px / 2);
      d.draw(g, d.px / 2 / d.deg);
      tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
      tex.anisotropicFilteringLevel = 1;
      tex.update();
      const m = (this.mats[k] = make(`sight_${k}`, true));
      m.alphaMode = Constants.ALPHA_PREMULTIPLIED;
      m.disableDepthWrite = true;
      m.setTexture('mark', tex);
      m.setTexture('picture', view.picture);
      this.send(m);
    }
    this.clearMat = make(CLEAR, false);
    this.clearMat.disableColorWrite = true;
    this.clearMat.setTexture('mark', this.mats.dot.getActiveTextures()[0]!);
    this.clearMat.setTexture('picture', view.picture);
    this.send(this.clearMat);
    // the free way comes before everything it has to hold back; the rest stays sorted by material
    scene.setRenderingOrder(1, (a, b) => {
      const p = a.getMesh(), q = b.getMesh(), first = Number(q.name === CLEAR) - Number(p.name === CLEAR);
      return first || (p.material?.uniqueId ?? 0) - (q.material?.uniqueId ?? 0);
    });
  }

  private send(m: ShaderMaterial): void {
    m.setVector4('axis', this.axis);
    m.setVector2('through', this.through);
    m.setVector4('glass', this.glass);
    m.setVector4('edge', this.edge);
    m.setVector4('pane', this.size);
    m.setColor3('ink', this.ink);
    m.setColor3('sky', Color3.White());
  }

  /** Colour of the lit marks, any way CSS writes hex. */
  setInk(hex: string): void {
    const c = Color3.FromHexString(hex).toLinearSpace(), top = Math.max(c.r, c.g, c.b, 0.01);
    this.ink.set(c.r / top, c.g / top, c.b / top);
  }

  /** Puts the glass of a sight on the weapon. `src`: its pane as the kit has it. */
  fit(src: Mesh, sight: Sight, parent: TransformNode, at: Vector3): void {
    this.remove();
    if (!sight.mark) return;
    this.sight = sight;
    const { minimum: lo, maximum: hi } = src.getBoundingInfo().boundingBox;
    this.size.set((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (hi.x - lo.x) / 2, (hi.y - lo.y) / 2);
    const pane = (name: string, material: ShaderMaterial): Mesh => {
      const m = src.clone(name, parent, true, false) as Mesh;
      m.setEnabled(true);
      m.position.copyFrom(at);
      m.material = material;
      m.renderingGroupId = 1;
      m.isPickable = false;
      m.receiveShadows = false;
      m.alwaysSelectAsActiveMesh = true;
      return m;
    };
    this.pane = pane('sightPane', this.mats[sight.mark]);
    this.clear = pane(CLEAR, this.clearMat);
    this.clear.setEnabled(false);
  }

  remove(): void {
    this.pane?.dispose();
    this.clear?.dispose();
    this.pane = this.clear = null;
    this.sight = null;
    this.view.hide();
  }

  get fitted(): boolean {
    return !!this.pane;
  }
  /** What it is fixed to. */
  get on(): TransformNode | null {
    return this.pane ? (this.pane.parent as TransformNode) : null;
  }
  /** For panes that lie ready until they are needed: their program is built while the map loads, not when somebody aims for the first time. */
  get blank(): ShaderMaterial {
    return this.mats.dot;
  }

  /**
   * `aim`: 0 at the hip, 1 with the eye behind the glass. `dir`: where the weapon points, `middle`: the centre
   * of the pane, both as the eye sees them. `exposure`: of the picture, so that the mark is equally bright by
   * day and by night. `by`: how many times closer the glass brings what is behind it.
   */
  update(aim: number, dir: Vector3, middle: Vector3, sky: Color3, exposure: number, by = 1): void {
    const s = this.sight, pane = this.pane;
    if (!s?.mark || !pane) return;
    const d = DRAWINGS[s.mark], cross = deep(s.mark), k = Math.max(0, Math.min(1, (aim - 0.5) / 0.4)), open = k * k * (3 - 2 * k), m = this.mats[s.mark];
    this.clear!.setEnabled(aim > 0.5);
    // the mark stands where the weapon points, at the hip and behind the glass: that is where the shot goes
    const z = dir.z > 0.05 ? dir.z : 1e-4, x = dir.x / z, y = dir.y / z;
    // one that magnifies is dark until the eye is near enough to see the picture in it
    const seen = cross ? Math.max(0, Math.min(1, (aim - 0.62) / 0.26)) : 0;
    if (seen > 0) this.through.x = this.view.show(by, dir, s.r / Math.max(0.03, middle.z));
    else this.view.hide();
    this.through.y = seen;
    this.axis.set(x, y, Math.tan((d.deg * (d.grow ?? 1) * Math.PI) / 180), 2.6 / Math.max(0.05, exposure));
    this.glass.set(open, cross ? 0.94 : 0.15, cross ? 2 : 7, cross ? 0.2 : 0.07);
    // an eye beside the line through a scope sees its shade come in from the side
    const off = cross ? (2.2 * open) / s.r : 0;
    this.edge.set((middle.x - x * middle.z) * off, (middle.y - y * middle.z) * off, cross ? 0 : 1, cross ? 0.35 + 0.65 * open : 0.4);
    this.send(m);
    m.setColor3('sky', sky);
  }
}
