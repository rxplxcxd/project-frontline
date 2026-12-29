/**
 * HUD lab: the real HUD and touch controls over a picture of the game, fed with invented match
 * states. For design review (tools/hud/lab.mjs takes the pictures); not part of the build.
 *
 * ?scene=calm|fight|heal|dom|board|ffa|throw|dead-ammo &device=touch|kbm|gamepad &bg=<name> &map=<name>
 */
import { newBody, newGear, newProfile, WEAPONS, type GearState, type PlayerState, type WeaponState } from '@frontline/game-core';
import '../styles.css';
import { audio } from '../audio/audio';
import { defaultSettings } from '../core/store';
import { watchView } from '../core/viewport';
import { Input } from '../game/input';
import { Hud, itemIcon, type HudFrame } from '../ui/hud';
import { weaponInfo } from '../ui/hud/cards';
import { applyHudPrefs } from '../ui/hud/prefs';
import { presetSlot, type PresetId } from '../ui/touchLayout';
import { uiState } from '../ui/uiState';
import { DeathScreen } from '../ui/deathScreen';
import { killIcon } from '../ui/hud/feed';
import { navDevice } from '../ui/focusNav';
import { PauseMenu } from '../ui/pause';
import { playMoment } from '../ui/results/moment';
import { ResultsScreen } from '../ui/results/screen';
import { labReport, type LabMatch } from './labReport';

const q = new URLSearchParams(location.search);
const scene = q.get('scene') ?? 'calm';
const device = (q.get('device') ?? 'touch') as 'touch' | 'kbm' | 'gamepad';
const ui = document.getElementById('ui')!;
(document.getElementById('shot') as HTMLImageElement).src = `/lab/${q.get('bg') ?? 'blackwater-1'}.jpg`;
for (const s of ['l', 'r', 't', 'b']) if (q.get(s)) document.documentElement.style.setProperty(`--safe-${s}`, `${q.get(s)}px`);

const st = defaultSettings();
st.inputProfile = device;
st.touchLabels = q.has('labels');
if (q.get('preset')) st.touchLayouts[0] = presetSlot(q.get('preset') as PresetId, 'x');
document.documentElement.style.setProperty('--hud-scale', String(st.hudScale));
document.body.classList.toggle('cb', q.has('cb'));
watchView();

const NAMES = ['Mara Voss', 'T. Okafor', 'Reyes', 'Lindqvist', 'Hale', 'IronGull52', 'Dockrat', 'Sable', 'Kowalczyk', 'Vane', 'N. Petrov', 'Quill'];
let seed = 7;
const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
function weapon(id: string, mag: number, reserve: number): WeaponState {
  return { id, def: WEAPONS[id]!, mag, reserve, loadout: { attachments: {} }, reloading: false, reloadEnd: 0, nextShot: 0, bloom: 0, shots: 0 } as unknown as WeaponState;
}
function player(i: number, team: number): PlayerState {
  const k = 18 - i - rnd(3), d = 4 + rnd(9), a = rnd(8);
  return {
    id: `p${i}`, name: NAMES[i] ?? `Player ${i}`, team, isBot: i > 6, difficulty: 'regular', faction: team === 0 ? 'pmpd' : 'aegis', hp: 100, alive: i % 5 !== 3,
    yaw: i, stats: { kills: Math.max(0, k), deaths: d, assists: a, score: Math.max(0, k) * 100 + a * 40, streak: 0 }, bounty: i === 6, secondWind: false,
    gear: newGear('assault'), body: newBody(), weapons: [], current: 0,
  } as unknown as PlayerState;
}
const rows = Array.from({ length: 12 }, (_, i) => player(i, i % 2));
rows.sort((a, b) => b.stats.score - a.stats.score);
const me = rows.find((p) => p.name === 'IronGull52') ?? rows[2]!;
me.alive = true;
me.team = 0;
const g: GearState = me.gear;
g.armor = 40;
me.stats.streak = 3;

uiState.enterGameplay();
const hud = new Hud(ui);
const input = new Input(document.getElementById('render') as HTMLCanvasElement, st);
if (device === 'touch') {
  input.buildTouch(ui);
  input.setTouchVisible(true);
}
input.enabled = true;
applyHudPrefs(st, hud);

const map = q.get('map') ?? 'blackwater';
const mm = await (await fetch(`/lab/${map}-mm.json`)).json();
const img = new Image();
img.src = mm.url ?? mm.img ?? mm.data ?? Object.values(mm).find((v) => typeof v === 'string');
await img.decode();
const cv = document.createElement('canvas');
cv.width = img.width;
cv.height = img.height;
cv.getContext('2d')!.drawImage(img, 0, 0);
hud.setMinimap({ canvas: cv, scale: mm.scale, ox: mm.ox, oz: mm.oz });
if (scene === 'island') input.showMapButton(true);

const primary = weapon('kv7', scene === 'ammo' ? 5 : 24, 120);
const sidearm = weapon('p9', 15, 45);
let time = 312.4;
const t0 = performance.now();
const pos = { x: map === 'blackwater' ? 12 : 4, y: 0, z: 2 };
const yaw = Number(q.get('yaw') ?? 0.6);

function frame(): HudFrame {
  const heal = scene === 'heal';
  me.hp = heal ? 34 : scene === 'fight' ? 71 : 100;
  g.use = heal ? { item: 'firstaid', start: time - 1.3, end: time + 1.5 } : null;
  g.boostUntil = heal ? time + 6 : -1;
  const [effort = 0, stress = 0, cold = 0] = (q.get('body') ?? '').split(',').map(Number);
  Object.assign(me.body, { effort, stress, cold });
  g.ready = scene === 'throw' ? { item: 'frag', since: time - 1.4 } : null;
  const reloading = scene === 'reload' ? 0.55 : -1;
  const friends = [[14, 14, 0.9, 'Mara Voss'], [2, 20, 2.4, 'Reyes'], [24, -6, 4.1, 'Hale']] as const;
  const W = innerWidth, H = innerHeight;
  const dom = scene === 'dom';
  return {
    me, weapon: primary, time, spread: 0.022, fov: 1.1, ads: 0, sprinting: false, glass: q.get('glass') ?? '',
    breath: q.has('air') ? { air: Number(q.get('air')), held: Number(q.get('air')) < 1, tip: Number(q.get('air')) < 1 ? '' : device === 'touch' ? 'release' : 'hold' } : null,
    modeShort: dom ? 'DOM' : 'TDM', teams: scene !== 'ffa', scoreF: dom ? 142 : 42, scoreE: dom ? 118 : 38, scoreLimit: dom ? 200 : 75, timeLeft: 391,
    objective: dom ? 'Capture and hold the beacons' : '', zoneName: map === 'blackwater' ? 'Container deck' : 'North yard', yaw, pos,
    blips: [
      ...friends.map(([x, z, y], i) => ({ x: pos.x + x, z: pos.z + z - 4, kind: 'friend' as const, yaw: y, loud: i === 1 })),
      ...(scene === 'fight' || dom ? [{ x: pos.x + 18, z: pos.z + 24, kind: 'enemy' as const }, { x: pos.x + 26, z: pos.z + 12, kind: 'enemy' as const, a: 0.5 }] : []),
      ...(dom ? [{ x: pos.x - 60, z: 6, kind: 'obj' as const, label: 'A', color: '#58aefc' }, { x: pos.x + 14, z: 22, kind: 'obj' as const, label: 'B', color: '#ffffff' }, { x: pos.x + 90, z: 6, kind: 'obj' as const, label: 'C', color: '#ff5a52' }] : []),
      { x: pos.x, z: pos.z, kind: 'self', yaw },
    ],
    tags: [
      { key: 'f1', x: W * 0.36, y: H * 0.42, text: 'Mara Voss', cls: 'f', hp: 80 },
      ...(dom ? [{ key: 'B', x: W * 0.57, y: H * 0.34, text: 'B', sub: '38 m', cls: 'obj' }] : []),
      ...(scene === 'fight' ? [{ key: 'e1', x: W * 0.505, y: H * 0.41, text: 'Dockrat', cls: 'e' }] : []),
    ],
    points: dom ? [{ id: 'A', owner: 0, capTeam: -1, progress: 0, contested: false }, { id: 'B', owner: -1, capTeam: 0, progress: 0.62, contested: false }, { id: 'C', owner: 1, capTeam: -1, progress: 0, contested: true }] : [],
    myTeam: 0, protect: false, reloading, stuck: scene === 'reload' && q.has('stuck'), lowHp: heal ? 0.45 : 0,
    slots: [weaponInfo(primary, true, reloading), weaponInfo(sidearm, false)],
    items: {
      nade: { icon: itemIcon('frag'), count: g.count.frag, active: !!g.ready },
      med: { icon: itemIcon('firstaid'), count: g.count.firstaid, active: heal, off: me.hp >= 100, use: heal ? 1.3 / 2.8 : 0 },
      plate: { icon: 'plate', count: g.count.plate },
    },
    interact: dom || scene === 'pickup' ? (scene === 'pickup' ? { label: 'First aid', text: 'Pick up first-aid kit', icon: 'x-pouch', act: true } : { label: 'Zipline', text: 'Ride the zipline', icon: 'x-hand', act: true }) : null,
    compass: scene === 'island' || device !== 'touch', marks: dom ? [{ dir: 0.8, color: '#ffffff' }, { dir: -0.4, color: '#58aefc' }] : [],
    threats: scene === 'throw' ? [{ dir: yaw + 2.2, dist: 3.4 }] : [], prompts: input.prompts,
  };
}

const at: [number, () => void][] = [];
const [a, b, c, d] = [rows[0]!, rows[1]!, rows[4]!, rows[5]!];
at.push([80, () => {
  hud.killfeed(a, b, 'vx9', false, me.id, 0, true);
  hud.killfeed(d, c, 'lr50', true, me.id, 0, true);
}]);
if (scene === 'fight') {
  const victim = { ...rows[7]!, id: 'v', team: 1, name: 'Dockrat' } as PlayerState;
  at.push([260, () => {
    // `by`: killed with something else (barrel, debris, …)
    const by = q.get('by') ?? 'kv7', shot = by === 'kv7';
    hud.killfeed(me, victim, by, shot, me.id, 0, true);
    hud.hitmarker(shot ? 'headkill' : 'kill');
    hud.killConfirm({ victim: 'Dockrat', headshot: shot, chain: 2, weaponIcon: killIcon(by), dist: 34 });
    hud.xpLine('Elimination', 100);
    if (shot) hud.xpLine('Headshot', 50);
    if (shot) hud.medal('headshot', 50);
    else hud.medal(by === 'debris' ? 'house_down' : 'fire_hazard', 100);
    hud.medal('double', 75);
    hud.medal('streak5', 150);
    hud.damageFrom(yaw + 2.3, 34);
    hud.damageFrom(yaw - 0.9, 18);
  }]);
}
if (scene === 'dom') at.push([300, () => hud.callout('B captured', 'Hold it', 'var(--h-friend)')]);
if (scene === 'calm') at.push([200, () => hud.radio('ANCHOR 1 · Reyes', 'Moving up on the left side.', 'var(--h-friend)')]);
if (scene === 'board' || scene === 'ffa') at.push([100, () => {
  uiState.set('SCOREBOARD_OPEN', true);
  hud.showScoreboard({ mode: scene === 'ffa' ? 'Free for All' : 'Team Deathmatch', place: 'Operation Salt Lantern', rows, myId: me.id, teams: scene !== 'ffa', myTeam: 0, teamScore: [42, 38], limit: 75, timeLeft: 391, ping: (id) => (rows.find((p) => p.id === id)!.isBot ? null : 24 + rnd(120)) });
}]);
if (q.get('tray')) at.push([150, () => {
  const el = document.querySelector<HTMLElement>(`.tbtn[data-id="${q.get('tray')}"] .tab`)!;
  const r = el.getBoundingClientRect();
  const t = new Touch({ identifier: 1, target: el, clientX: r.left + 20, clientY: r.top + 10 });
  el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], changedTouches: [t], targetTouches: [t] }));
}]);

let results: ResultsScreen | null = null;
let calls: string[] = [];
/** Every sound of the interface, and how many rewards were on the table when it came. */
const heard: { key: string; at: number; rows: number }[] = [];
const play = audio.play2d.bind(audio);
audio.play2d = (...a: Parameters<typeof play>) => {
  heard.push({ key: a[0], at: performance.now(), rows: document.querySelectorAll('.rw-l').length });
  play(...a);
};
if (scene === 'end' || scene === 'moment') {
  navDevice(device === 'gamepad' ? 'pad' : device === 'touch' ? 'touch' : q.has('keys') ? 'keys' : 'mouse', q.has('ps'));
  const { report, profile } = labReport({ outcome: (q.get('out') ?? 'win') as LabMatch['outcome'], amount: (q.get('amount') ?? 'some') as LabMatch['amount'], players: Number(q.get('players') ?? 12), teams: !q.has('ffa') });
  uiState.set('MATCH_END_SCREEN', true);
  // as at the end of a real match: the controls of the game hear nothing any more
  input.enabled = false;
  input.setTouchVisible(false);
  hud.setVisible(false);
  const show = () => {
    results = new ResultsScreen(ui, report, profile, { again: () => calls.push('again'), back: () => calls.push('back'), what: 'Domination, Blackwater' }, { review: q.has('review'), reduced: q.has('still') });
    if (q.get('tab')) document.querySelector<HTMLElement>(`.r-tabs [data-t="${q.get('tab')}"]`)!.click();
  };
  if (scene === 'end') show();
  else {
    const away = playMoment(ui, document.getElementById('shot')!, report, q.has('still'), () => {
      show();
      away();
    });
  }
  Object.assign(window, { __results: { report, profile, get screen() { return results; }, calls, heard } });
}
if (scene === 'dead' || scene === 'pause') {
  const profile = newProfile('IronGull52');
  Object.assign(profile, { level: 11, xp: 900 });
  profile.mastery.kv7 = { level: 4, xp: 220, kills: 61 };
  Object.assign(me.stats, { kills: 14, deaths: 9, assists: 5, score: 1860, headshots: 4, shots: 312, hits: 97, damage: 1842, bestStreak: 5, longest: 47, xp: 1240, weaponXp: { kv7: 310 }, deathsSinceKill: 0, medals: { headshot: 4, double: 2, streak5: 1, longshot: 2, payback: 1, first_blood: 1, capture: 2 } });
  for (const p of rows) p.stats.medals ??= {};
  if (scene === 'pause') {
    uiState.set('PAUSE_MENU_OPEN', true);
    input.setTouchVisible(false);
    new PauseMenu(ui, st, 'offline', 'Team Deathmatch · Salt Lantern', { resume: () => {}, leave: () => {}, changed: () => {} });
  } else if (scene === 'dead') {
    uiState.set('DEATH_SCREEN', true);
    me.alive = false;
    const killer = rows.find((p) => p.team === 1)!;
    const d = new DeathScreen(ui);
    d.show({ killer: q.has('self') ? null : killer, weapon: q.get('by') ?? (q.has('self') ? 'frag' : 'lr50'), hs: !q.has('self') && !q.has('by'), dist: 47, dmg: [{ id: killer.id, name: killer.name, dmg: 104, hits: 1 }, { id: 'z', name: 'Dockrat', dmg: 38, hits: 2 }], dealt: { dmg: 62, hits: 3 }, me, profile, currentWeapon: 'kv7', killerHp: 38, mode: { respawnDelay: 3 } as never, sea: true });
    d.update(0, 1.4);
  }
}

let last = t0;
function loop(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += scene === 'heal' || scene === 'throw' ? 0 : dt;
  while (at.length && now - t0 > at[0]![0]) at.shift()![1]();
  const f = frame();
  if (device === 'touch') {
    const thr = scene === 'throw';
    input.setSlots(f.slots);
    input.setItems(f.items!, { ...g.count, bandage: 2, firstaid: 1, medkit: 1, drink: 1, pills: 2, frag: 2, smoke: 1, flash: 1 }, { nade: 0, med: 1 });
    input.setContext(f.interact?.act ? f.interact.label : '', f.interact?.icon ?? '', q.has('tpp'), thr);
    input.setTouchState({ ads: false, crouch: scene === 'throw', prone: false, sprint: false });
    if (scene === 'reload') input.setCooldown('reload', 0.45);
    input.setNow('reload', f.stuck);
  }
  hud.update(f, dt, '', q.has('net') ? 'Frankfurt · 24 ms' : '');
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
(window as unknown as { __lab: unknown }).__lab = { hud, input };
