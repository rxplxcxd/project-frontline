/**
 * Effects lab: explosions, smoke, hands and poses on a real map at fixed moments (dev only,
 * pictures by tools/fx/lab.mjs). Time is stepped by hand, so a picture shows exactly t seconds.
 */
import { Loading, WAYS } from '../core/loading';
import { getMap, WEAPONS, type GearId, type Smoke } from '@frontline/game-core';
import '../styles.css';
import { defaultSettings } from '../core/store';
import { Vector3 } from '../engine/babylon';
import { fetchMap } from '../game/mapFiles';
import { CharacterRig } from '../engine/characters';
import { defaultVariant, Stage } from '../engine/stage';
import type { HoldState } from '../engine/viewmodel';

const q = new URLSearchParams(location.search);
const st = defaultSettings();
st.quality = (q.get('quality') ?? 'mobile-high') as typeof st.quality;
st.renderScale = Number(q.get('rs') ?? 1);
const stage = new Stage();

export interface Shot {
  /** x, z, yaw (deg), pitch (deg), eye height over the ground */
  cam: [number, number, number, number, number];
  do: 'frag' | 'flash' | 'smoke' | 'hold' | 'rig' | 'drops' | 'arc' | 'none' | 'debris';
  /** Metres in front of the camera. */
  at?: number;
  t: number;
  item?: GearId;
  phase?: HoldState['phase'];
  /** Weapon in view. */
  weapon?: string;
  ry?: number;
}

const rigs: CharacterRig[] = [];
const STEP = 1 / 60;

function render(n = 1): void {
  for (let i = 0; i < n; i++) stage.scene.render();
}

async function shot(s: Shot): Promise<void> {
  const cam = stage.renderer.camera;
  stage.resetFx();
  for (const r of rigs.splice(0)) r.dispose();
  const [x, z, yaw, pitch, eye] = s.cam;
  const gy = stage.world.groundHeight(x, z, 60, 200) ?? 0;
  const y0 = q.has('y') ? Number(q.get('y')) : gy;
  cam.position.set(x, y0 + eye, z);
  cam.rotation.set((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0);
  cam.fov = (st.fov * Math.PI) / 180;
  cam.computeWorldMatrix();
  const f = new Vector3(Math.sin(cam.rotation.y), 0, Math.cos(cam.rotation.y));
  const at = cam.position.add(f.scale(s.at ?? 6));
  at.y = (stage.world.groundHeight(at.x, at.z, y0 + 1.2, 30) ?? y0) + 0.04;
  const smokes: Smoke[] = [];
  const vm = stage.viewmodel;
  const showVm = !!s.weapon || s.do === 'hold';
  vm.setHidden(!showVm);
  if (showVm) vm.setWeapon(s.weapon ?? 'kv7', { attachments: {} } as never, WEAPONS[s.weapon ?? 'kv7']!);
  let now = 100;
  if (s.do === 'frag') stage.gearFx.boom(1, 'frag', at);
  if (s.do === 'flash') stage.gearFx.boom(1, 'flash', at);
  if (s.do === 'smoke') smokes.push({ pid: 1, pos: { x: at.x, y: at.y, z: at.z }, start: 100, until: 113 });
  const drops = s.do === 'drops' ? (['ammo', 'frag', 'smoke', 'flash', 'bandage', 'firstaid', 'medkit', 'drink', 'pills', 'plate'] as GearId[]).map((item, i) => {
    const side = new Vector3(f.z, 0, -f.x).scale(((i % 5) - 2) * 0.75), p = at.add(side).add(f.scale(Math.floor(i / 5) * 0.8));
    return { did: i + 1, item, n: 1, until: 125, pos: { x: p.x, y: at.y - 0.04, z: p.z } };
  }) : [];
  if (s.do === 'rig') {
    for (let i = 0; i < 3; i++) {
      const r = new CharacterRig(stage.scene, stage.factory, stage.tpl, `lab${i}`);
      r.setLook(['pmpd', 'ironwake', 'pmpd'][i]!, i);
      r.setWeapon(s.weapon ?? 'kv7');
      r.setVisible(true);
      rigs.push(r);
    }
  }
  const total = Math.max(s.t, 0.001);
  const pre = s.do === 'hold' || s.do === 'rig' ? 0.5 : 0;
  for (let t = -pre; t <= total + 1e-6; t += STEP) {
    now = 100 + Math.max(0, t);
    const hold = (tt: number, k = 1): HoldState => ({ item: s.item ?? 'frag', phase: s.phase ?? 'ready', t: Math.max(0, tt) * k });
    if (showVm) {
      vm.update({ ads: 0, sprinting: false, moving: 0, onGround: true, stance: 0, reloading: false, reloadT: 0, reloadDur: 1, equipT: 0, lookDX: 0, lookDY: 0, mag: 20, dt: STEP, mantle: false, tan: 0.32, hold: s.do === 'hold' ? (s.phase === 'ready' ? hold(t) : { ...hold(0), t: Math.max(0, total <= 1 ? Math.min(total, t + pre) : 1) }) : null }, stage.sampleLight(cam.position));
    }
    rigs.forEach((r, i) => {
      const p = at.add(new Vector3(f.z, 0, -f.x).scale((i - 1) * 1.15));
      r.update({ pos: new Vector3(p.x, at.y - 0.04, p.z), yaw: cam.rotation.y + ((s.ry ?? 150) * Math.PI) / 180 + i * 0.6, pitch: 0, vel: Vector3.Zero(), onGround: true, stance: 0, sprinting: false, ads: 0, reloading: false, reloadT: 0, alive: true, mantle: false, fireKick: 0, swapT: 0, hold: { ...hold(0), t: s.phase === 'ready' ? Math.max(0, t) : Math.min(total, 1) } }, STEP);
      r.setTint(stage.sampleLight(p.add(new Vector3(0, 1.2, 0))));
    });
    stage.effects.update(STEP);
    if (s.do === 'smoke' && t % 0.1 > STEP * 1.5 && total - t > 0.3) continue;
    stage.updateFx(STEP, now, drops, smokes);
  }
  if (s.do === 'arc') {
    const v = f.scale(13).add(new Vector3(0, 4.5, 0));
    const path = [];
    for (let i = 0; i < 40; i++) {
      const t = i / 30, y = cam.position.y - 0.05 + v.y * t - 6.5 * t * t;
      path.push({ x: cam.position.x + f.x * 0.25 + v.x * t + f.z * 0.16, y: Math.max(at.y, y), z: cam.position.z + f.z * 0.25 + v.z * t - f.x * 0.16 });
      if (y < at.y) break;
    }
    stage.gearFx.showArc(path);
    stage.puffs.update(0.01, cam);
  }
  stage.mapRenderer.update(STEP, 0, cam.position);
  stage.atmosphere.update(STEP, cam.position, y0);
  render(2);
}

async function boot(): Promise<void> {
  await stage.boot(document.getElementById('render') as HTMLCanvasElement, st, import.meta.env.BASE_URL, new Loading(WAYS.start, (s) => (document.title = s.label)));
  const map = q.get('map') ?? 'blackwater';
  await fetchMap(map);
  await stage.prepare(map, (q.get('variant') ?? defaultVariant(getMap(map))) as never, null, new Loading(WAYS.first, (s) => (document.title = s.label)));
  render(3);
  (window as unknown as { __fx: unknown }).__fx = { stage, shot, render };
}
void boot();
