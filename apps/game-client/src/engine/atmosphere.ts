import {
  Color3,
  Color4,
  DirectionalLight,
  DynamicTexture,
  Effect,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  ReflectionProbe,
  ShaderMaterial,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
  Vector4,
  type Scene,
  type Texture,
} from './babylon';
import type { MapDef, MapVariant } from '@frontline/game-core';
import type { QualityProfile } from './quality';
import { hexRgb } from './textures';

const c3 = (h: string) => {
  const [r, g, b] = hexRgb(h);
  return new Color3(r, g, b);
};

Effect.ShadersStore['skyVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(){ vDir = position; gl_Position = worldViewProjection * vec4(position,1.0); gl_Position.z = gl_Position.w * 0.99999; }`;

Effect.ShadersStore['skyFragmentShader'] = `
precision highp float;
varying vec3 vDir;
uniform vec3 top; uniform vec3 horizon; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 fogCol;
uniform float time; uniform float flash; uniform float clouds; uniform float wind; uniform float fogAmt;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0; float a=0.5; for(int i=0;i<5;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = mix(horizon, top, pow(clamp(y,0.0,1.0),0.55));
  if (y < 0.0) col = mix(horizon, fogCol, clamp(-y*6.0,0.0,1.0));
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  col += sunCol * (pow(sd, 900.0) * 6.0 + pow(sd, 40.0) * 0.35 + pow(sd, 6.0) * 0.12);
  if (y > -0.02) {
    vec2 uv = d.xz / (y + 0.12) * 0.6 + vec2(time*0.012*wind, time*0.004*wind);
    float c = fbm(uv*1.3);
    float c2 = fbm(uv*3.1 + c*1.7 + time*0.01);
    float cov = smoothstep(1.0 - clouds, 1.0 - clouds + 0.35, c*0.7 + c2*0.45);
    vec3 cloudCol = mix(horizon*0.55, top*1.4 + sunCol*0.15, c2);
    cloudCol += vec3(0.75,0.8,1.0) * flash * (0.6 + c2);
    cloudCol += sunCol * pow(sd, 8.0) * 0.6 * (1.0 - c);
    col = mix(col, cloudCol, cov * smoothstep(-0.02, 0.15, y));
  }
  col += vec3(0.6,0.65,0.8) * flash * 0.25;
  col = mix(col, fogCol, fogAmt * (1.0 - smoothstep(0.0, 0.35, y)));
  gl_FragColor = vec4(col, 1.0);
}`;

Effect.ShadersStore['waterVertexShader'] = `
precision highp float;
attribute vec3 position;
uniform mat4 world; uniform mat4 viewProjection; uniform float time; uniform float waves;
varying vec3 vPos; varying float vWave;
void main(){
  vec4 wp = world * vec4(position,1.0);
  float w = sin(wp.x*0.11 + time*0.9)*0.5 + sin(wp.z*0.07 + time*0.6 + wp.x*0.03)*0.6 + sin((wp.x+wp.z)*0.21 + time*1.7)*0.18;
  wp.y += w * waves;
  vWave = w; vPos = wp.xyz;
  gl_Position = viewProjection * wp;
}`;

Effect.ShadersStore['waterFragmentShader'] = `
precision highp float;
varying vec3 vPos; varying float vWave;
uniform vec3 cameraPos; uniform vec3 deep; uniform vec3 shallow; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 fogCol; uniform vec3 skyCol;
uniform float time; uniform float fogDensity; uniform float flash; uniform float waves; uniform vec4 shipBox;
uniform sampler2D normalSampler; uniform samplerCube envSampler;
void main(){
  vec2 uv1 = vPos.xz * 0.045 + vec2(time*0.012, time*0.008);
  vec2 uv2 = vPos.xz * 0.11 + vec2(-time*0.02, time*0.015);
  vec3 n1 = texture2D(normalSampler, uv1).xyz*2.0-1.0;
  vec3 n2 = texture2D(normalSampler, uv2).xyz*2.0-1.0;
  vec3 nrm = normalize(vec3(n1.x+n2.x, 2.4 / (0.6 + waves), n1.y+n2.y));
  vec3 v = normalize(cameraPos - vPos);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(nrm, v), 0.0), 5.0);
  vec3 r = reflect(-v, nrm); r.y = abs(r.y);
  vec3 env = textureCube(envSampler, r).rgb;
  vec3 col = mix(deep, shallow, clamp(vWave*0.3+0.4, 0.0, 1.0));
  col = mix(col, env * 0.9 + skyCol*0.1, fres);
  vec3 hdir = normalize(normalize(sunDir) + v);
  col += sunCol * pow(max(dot(nrm, hdir), 0.0), 220.0) * 3.0;
  col += vec3(0.7,0.75,0.9) * flash * fres * 0.6;
  // foam where the hull meets the water
  vec2 q = abs(vPos.xz - shipBox.xy) - shipBox.zw;
  float dShip = length(max(q, 0.0)) + min(max(q.x,q.y),0.0);
  float foamN = texture2D(normalSampler, vPos.xz*0.3 + time*0.05).x;
  float foam = (1.0 - smoothstep(0.0, 3.5, dShip)) * smoothstep(0.35, 0.75, foamN + vWave*0.15);
  col = mix(col, vec3(0.75,0.8,0.82), foam * 0.6);
  float dist = length(cameraPos - vPos);
  float fog = 1.0 - exp(-pow(dist * fogDensity, 2.0));
  col = mix(col, fogCol, clamp(fog, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

export class Atmosphere {
  readonly hemi: HemisphericLight;
  readonly moon: DirectionalLight;
  shadows: ShadowGenerator | null = null;
  private sky: Mesh;
  private skyMat: ShaderMaterial;
  private water: Mesh | null = null;
  private ground: Mesh | null = null;
  private land = false;
  private waterMat: ShaderMaterial | null = null;
  private probe: ReflectionProbe;
  private horizon = new TransformNode('horizon');
  private rain: ParticleSystem | null = null;
  private splash: ParticleSystem | null = null;
  private time = 0;
  private flash = 0;
  private nextLightning = 6;
  variant!: MapVariant;
  onThunder: ((delay: number, power: number) => void) | null = null;
  indoor = false;

  constructor(private scene: Scene, private q: QualityProfile, private map: MapDef, waterNormal: Texture) {
    this.hemi = new HemisphericLight('hemi', new Vector3(0.1, 1, 0.05), scene);
    this.moon = new DirectionalLight('moon', new Vector3(-0.4, -1, 0.3), scene);
    this.moon.position = new Vector3(40, 80, -30);
    this.sky = MeshBuilder.CreateSphere('sky', { diameter: 3000, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
    this.sky.infiniteDistance = true;
    this.sky.isPickable = false;
    this.sky.parent = this.horizon;
    this.skyMat = new ShaderMaterial('skyMat', scene, { vertex: 'sky', fragment: 'sky' }, {
      attributes: ['position'],
      uniforms: ['worldViewProjection', 'top', 'horizon', 'sunCol', 'sunDir', 'fogCol', 'time', 'flash', 'clouds', 'wind', 'fogAmt'],
    });
    this.skyMat.backFaceCulling = false;
    this.skyMat.disableDepthWrite = true;
    this.sky.material = this.skyMat;
    this.sky.applyFog = false;

    // reflection probe of the sky only – baked once, refreshed on variant change / lightning off
    this.probe = new ReflectionProbe('envProbe', q.texSize >= 1024 ? 128 : 64, scene, true, true);
    this.probe.renderList!.push(this.sky);
    this.probe.refreshRate = 0; // render once
    this.probe.position = new Vector3(0, 10, 0);
    scene.environmentTexture = this.probe.cubeTexture;

    {
      const sub = q.waterDetail >= 2 ? 160 : q.waterDetail >= 1 ? 96 : 32;
      this.water = MeshBuilder.CreateGround('water', { width: 1600, height: 1600, subdivisions: sub }, scene);
      this.water.position.y = map.waterY;
      this.water.isPickable = false;
      this.water.parent = this.horizon;
      this.waterMat = new ShaderMaterial('waterMat', scene, { vertex: 'water', fragment: 'water' }, {
        attributes: ['position'],
        uniforms: ['world', 'viewProjection', 'time', 'waves', 'cameraPos', 'deep', 'shallow', 'sunCol', 'sunDir', 'fogCol', 'skyCol', 'fogDensity', 'flash', 'shipBox'],
        samplers: ['normalSampler', 'envSampler'],
      });
      this.waterMat.setTexture('normalSampler', waterNormal);
      this.waterMat.setTexture('envSampler', this.probe.cubeTexture);
      this.water.material = this.waterMat;
    }
    this.buildRain();
    this.applyEnv(map);
  }

  /** Land maps: no ocean, a far ground plane under the map's own ground slab. */
  private applyEnv(map: MapDef): void {
    const land = map.env === 'land';
    if (this.water && this.waterMat) {
      this.water.setEnabled(!land);
      this.water.position.y = map.waterY;
      const b = map.bounds;
      this.waterMat.setVector4('shipBox', new Vector4((b.min.x + b.max.x) / 2 + 3, 0, (b.max.x - b.min.x) / 2 - 6, 12.6));
    }
    if (land && !this.ground) {
      const g = MeshBuilder.CreateGround('farGround', { width: 2400, height: 2400, subdivisions: 1 }, this.scene);
      g.position.y = -0.04;
      g.isPickable = false;
      const gm = new StandardMaterial('farGroundMat', this.scene);
      gm.diffuseColor = new Color3(0.27, 0.25, 0.22);
      gm.specularColor = Color3.Black();
      g.material = gm;
      g.receiveShadows = true;
      this.ground = g;
    }
    this.ground?.setEnabled(land);
    this.land = land;
  }

  /** After Stage.loadMap: re-target ocean/ground and the shadow caster list. */
  setMap(map: MapDef, casters: () => Mesh[]): void {
    this.map = map;
    this.applyEnv(map);
    const sm = this.shadows?.getShadowMap();
    if (this.shadows && sm) {
      sm.renderList = [];
      for (const m of casters()) this.shadows.addShadowCaster(m, false);
    }
  }

  private buildRain(): void {
    const q = this.q;
    const tex = new DynamicTexture('rainTex', { width: 16, height: 128 }, this.scene, false);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.7, 'rgba(220,235,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0.9)');
    ctx.fillStyle = g;
    ctx.fillRect(6, 0, 4, 128);
    tex.hasAlpha = true;
    tex.update();
    const ps = new ParticleSystem('rain', q.rain, this.scene);
    ps.particleTexture = tex;
    ps.emitter = new Vector3(0, 20, 0);
    ps.minEmitBox = new Vector3(-22, 0, -22);
    ps.maxEmitBox = new Vector3(22, 6, 22);
    ps.color1 = new Color4(0.75, 0.82, 0.9, 0.35);
    ps.color2 = new Color4(0.6, 0.7, 0.8, 0.22);
    ps.colorDead = new Color4(0.6, 0.7, 0.8, 0);
    ps.minSize = 0.03;
    ps.maxSize = 0.045;
    ps.minScaleY = 14;
    ps.maxScaleY = 20;
    ps.minLifeTime = 0.9;
    ps.maxLifeTime = 1.1;
    ps.emitRate = q.rain * 0.9;
    ps.direction1 = new Vector3(-2, -24, -1);
    ps.direction2 = new Vector3(-1, -26, 1);
    ps.minEmitPower = 1;
    ps.maxEmitPower = 1;
    ps.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.updateSpeed = 1 / 60;
    this.rain = ps;
    if (q.splashes) {
      const st = new DynamicTexture('splashTex', { width: 32, height: 32 }, this.scene, false);
      const c = st.getContext() as CanvasRenderingContext2D;
      const rg = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      rg.addColorStop(0, 'rgba(255,255,255,0.8)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = rg;
      c.fillRect(0, 0, 32, 32);
      st.hasAlpha = true;
      st.update();
      const sp = new ParticleSystem('splash', 600, this.scene);
      sp.particleTexture = st;
      sp.emitter = new Vector3(0, 0, 0);
      sp.minEmitBox = new Vector3(-9, 0.02, -9);
      sp.maxEmitBox = new Vector3(9, 0.02, 9);
      sp.color1 = new Color4(0.8, 0.85, 0.9, 0.16);
      sp.color2 = new Color4(0.7, 0.75, 0.8, 0.1);
      sp.colorDead = new Color4(0.7, 0.75, 0.8, 0);
      sp.minSize = 0.015;
      sp.maxSize = 0.05;
      sp.minLifeTime = 0.12;
      sp.maxLifeTime = 0.22;
      sp.emitRate = 700;
      sp.direction1 = new Vector3(-0.3, 1, -0.3);
      sp.direction2 = new Vector3(0.3, 1.6, 0.3);
      sp.minEmitPower = 0.4;
      sp.maxEmitPower = 0.9;
      sp.gravity = new Vector3(0, -9, 0);
      sp.blendMode = ParticleSystem.BLENDMODE_ADD;
      this.splash = sp;
    }
  }

  enableShadows(casters: () => Mesh[]): void {
    if (!this.q.shadows) return;
    const sg = new ShadowGenerator(this.q.shadows, this.moon);
    sg.usePercentageCloserFiltering = true;
    sg.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
    sg.bias = 0.0008;
    sg.normalBias = 0.02;
    sg.darkness = 0.15;
    this.moon.shadowMinZ = 1;
    this.moon.shadowMaxZ = 260;
    this.moon.autoUpdateExtends = false;
    this.moon.orthoLeft = -95;
    this.moon.orthoRight = 95;
    this.moon.orthoTop = 40;
    this.moon.orthoBottom = -40;
    for (const m of casters()) sg.addShadowCaster(m, false);
    this.shadows = sg;
  }

  setVariant(v: MapVariant): void {
    this.variant = v;
    const s = this.scene;
    s.fogColor = c3(v.fog.color);
    s.fogDensity = v.fog.density;
    s.clearColor = Color4.FromColor3(c3(v.fog.color));
    s.imageProcessingConfiguration.exposure = v.exposure;
    this.hemi.intensity = v.ambient;
    // readable ambient: night maps stay moody, but silhouettes and floors never go black
    this.hemi.diffuse = c3(v.sky.horizon).scale(2.2).add(new Color3(0.2, 0.22, 0.26));
    this.hemi.groundColor = c3(v.fog.color).scale(1.1).add(new Color3(0.06, 0.06, 0.07));
    this.hemi.specular = new Color3(0.1, 0.1, 0.12);
    const md = v.moon.dir;
    this.moon.direction = new Vector3(md.x, md.y, md.z).normalize();
    this.moon.position = this.moon.direction.scale(-120);
    this.moon.diffuse = c3(v.moon.color);
    this.moon.intensity = v.moon.intensity;
    this.moon.specular = c3(v.moon.color);
    const sm = this.skyMat;
    sm.setColor3('top', c3(v.sky.top));
    sm.setColor3('horizon', c3(v.sky.horizon));
    sm.setColor3('sunCol', c3(v.sky.sun));
    sm.setColor3('fogCol', c3(v.fog.color));
    sm.setVector3('sunDir', this.moon.direction.scale(-1));
    sm.setFloat('clouds', v.rain > 0 ? 0.9 : v.id === 'overcast_day' ? 0.8 : v.id === 'fog_dawn' ? 0.55 : 0.35);
    sm.setFloat('wind', v.wind);
    sm.setFloat('fogAmt', Math.min(1, v.fog.density * 35));
    sm.setFloat('flash', 0);
    if (this.waterMat) {
      const wm = this.waterMat;
      const fog = c3(v.fog.color);
      wm.setColor3('deep', c3(v.sky.top).scale(0.25).add(new Color3(0.01, 0.03, 0.04)));
      wm.setColor3('shallow', c3(v.sky.horizon).scale(0.35).add(new Color3(0.0, 0.04, 0.05)));
      wm.setColor3('sunCol', c3(v.sky.sun).scale(v.moon.intensity * 0.8));
      wm.setVector3('sunDir', this.moon.direction.scale(-1));
      wm.setColor3('fogCol', fog);
      wm.setColor3('skyCol', c3(v.sky.horizon));
      wm.setFloat('fogDensity', v.fog.density);
      wm.setFloat('waves', v.waves);
    }
    if (this.rain) {
      if (v.rain > 0) {
        this.rain.emitRate = this.q.rain * v.rain;
        this.rain.start();
        this.splash?.start();
      } else {
        this.rain.stop();
        this.splash?.stop();
      }
    }
    this.probe.refreshRate = 0;
    this.probe.cubeTexture.resetRefreshCounter();
    this.nextLightning = 4 + Math.random() * 6;
  }

  update(dt: number, camPos: Vector3, groundY: number): void {
    this.time += dt;
    const v = this.variant;
    // horizon rocking (the ship is static for fair collision; the world moves around it)
    const w = v?.waves ?? 0.5;
    this.horizon.rotation.z = Math.sin(this.time * 0.31) * 0.012 * w;
    this.horizon.rotation.x = Math.sin(this.time * 0.19 + 1.3) * 0.007 * w;
    this.horizon.position.y = Math.sin(this.time * 0.43) * 0.25 * w;
    this.skyMat.setFloat('time', this.time);
    if (this.waterMat) {
      this.waterMat.setFloat('time', this.time);
      this.waterMat.setVector3('cameraPos', camPos);
      this.waterMat.setFloat('flash', this.flash);
    }
    if (this.water) {
      // keep the water grid centred under the camera for detail where it matters (snap to avoid swimming)
      this.water.position.x = Math.round(camPos.x / 20) * 20;
      this.water.position.z = Math.round(camPos.z / 20) * 20;
    }
    // lightning
    if (v?.lightning) {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.flash = 1;
        const power = 0.5 + Math.random() * 0.5;
        this.onThunder?.(0.4 + Math.random() * 2.6, power);
        this.nextLightning = 7 + Math.random() * 16;
        if (Math.random() < 0.35) this.nextLightning = 0.18 + Math.random() * 0.25; // double strike
      }
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * (this.flash > 0.5 ? 3 : 1.6));
      const f = this.flash * (0.7 + Math.random() * 0.3);
      this.skyMat.setFloat('flash', f);
      this.hemi.intensity = (v?.ambient ?? 0.3) + f * 1.8;
    }
    // rain follows the camera; hidden indoors
    if (this.rain && v && v.rain > 0) {
      const e = this.rain.emitter as Vector3;
      e.set(camPos.x + 2, camPos.y + 12, camPos.z);
      const on = !this.indoor;
      this.rain.emitRate = on ? this.q.rain * v.rain : 0;
      if (this.splash) {
        const se = this.splash.emitter as Vector3;
        se.set(camPos.x, groundY, camPos.z);
        this.splash.emitRate = on && groundY > -100 ? 700 * v.rain : 0;
      }
    }
  }

  get lightningFlash(): number {
    return this.flash;
  }
}
