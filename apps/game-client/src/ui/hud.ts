import { MEDS, PLATE, THROWS, WEAPONS, type GearUse, type MapDef, type PlayerState, type ThrowId, type WeaponState } from '@frontline/game-core';
import './hud/tokens.css';
import './hud/hud.css';
import './hud/royale.css';
import './hud/hunt.css';
import { view } from '../core/viewport';
import { clear, h, setText } from './dom';
import { icon } from './icons';
import { BigMap } from './hud/bigmap';
import type { Waypoints } from './hud/chart';
import { Scoreboard, type BoardData } from './hud/board';
import { ammoState, ItemFace, WeaponCard, type ItemInfo, type WeaponInfo } from './hud/cards';
import { Compass, type CompassMark } from './hud/compass';
import { KillFeed, killIcon, Rewards, type KillInfo } from './hud/feed';
import { HitFeedback, type HitKind } from './hud/hits';
import type { MapImage } from '../engine/islandMap';
import { Minimap, type Circles, type HudColors, type MinimapBlip } from './hud/minimap';
import { actionGlyph, promptKey, type PromptSource } from './hud/prompts';
import type { Action } from '../game/controls';
import { TopBar, type PointState } from './hud/topbar';
import { Altimeter, type AirState } from './hud/air';
import { BagPanel } from './hud/bag';
import { Vitals } from './hud/vitals';

export type { MinimapBlip } from './hud/minimap';
export type { BoardData } from './hud/board';
export type { ItemInfo, WeaponInfo } from './hud/cards';

export interface WorldTag {
  key: string;
  x: number;
  y: number;
  text: string;
  /** f, e, obj, plus state words (see hud.css). */
  cls: string;
  hp?: number;
  sub?: string;
  icon?: string;
}

/** The interaction the game offers right now. */
export interface InteractInfo {
  /** Short, for the touch button: "Zipline". */
  label: string;
  /** Full sentence part after the key prompt: "Ride the zipline". */
  text: string;
  icon: string;
  /** False: only a hint, no button does it ("Walk into the ladder to climb"). */
  act: boolean;
  /** A second, smaller line, and a colour for the edge of the prompt. */
  sub?: string;
  tone?: string;
  /** The control that does it, where that is not the one for doing things. */
  key?: Action;
}

export interface HudItems {
  nade: ItemInfo;
  med: ItemInfo;
  plate: ItemInfo;
}

export interface HudFrame {
  me: PlayerState | null;
  weapon: WeaponState | null;
  /** Match time (s). */
  time: number;
  spread: number; // radians
  fov: number;
  ads: number;
  sprinting: boolean;
  /** What the glass before the eye magnifies ("4x"), where it can be turned. */
  glass: string;
  /** Behind a magnifying sight: how much air is left (0..1), whether the breath is held, and whether to say how to. */
  breath: { air: number; held: boolean; tip: '' | 'hold' | 'release' } | null;
  modeShort: string;
  teams: boolean;
  scoreF: number;
  scoreE: number;
  scoreLimit: number;
  timeLeft: number;
  objective: string;
  /** Modes in rounds: what the clock counts, and hands that are busy with the charge. */
  line?: string;
  late?: boolean;
  work?: { icon: string; text: string; k: number; left: number } | null;
  /** Out of the round: over whose shoulder one looks. */
  watching?: string | null;
  zoneName: string;
  yaw: number;
  pos: { x: number; y: number; z: number };
  blips: MinimapBlip[];
  tags: WorldTag[];
  points: PointState[];
  myTeam: number;
  protect: boolean;
  reloading: number; // 0..1 or -1
  /** The magazine will not go into its well: a second push of the reload control helps. */
  stuck: boolean;
  lowHp: number;
  slots: WeaponInfo[];
  items: HudItems | null;
  interact: InteractInfo | null;
  /** Bearing strip on (large maps, or by setting). */
  compass: boolean;
  marks: CompassMark[];
  /** Live grenades close by: world direction and distance. */
  threats: { dir: number; dist: number }[];
  prompts: PromptSource;
  /** Battle Royale: how much armour the carrier holds, the air, how far outside the ring, circles on the map, what stands under the two numbers. */
  armorMax?: number;
  /** The lamp and its battery, where there are any. */
  torch?: { left: number; cells: number; fault: boolean; on: boolean } | null;
  air?: AirState | null;
  outside?: { by: number; hurt: number } | null;
  circles?: Circles | null;
  counts?: [string, string];
}

/**
 * The combat HUD. This class only lays the parts out and passes each its share of the frame; the
 * parts live in ui/hud/. On touch the weapon cards and item slots are the touch buttons
 * themselves (game/input.ts), so the dock at the bottom right is hidden there.
 */
export class Hud {
  readonly el: HTMLElement;
  private xh: HTMLElement;
  private xhParts: HTMLElement[];
  readonly hits = new HitFeedback();
  readonly minimap = new Minimap();
  readonly rewards = new Rewards();
  readonly feed = new KillFeed();
  private compass = new Compass();
  private vitals = new Vitals();
  private alti = new Altimeter();
  readonly bag = new BagPanel();
  private outEl = h('div', { class: 'outside' });
  /** After the last life of a match that goes on: which place it was, and the way out of it. */
  private readonly placeEl = h('div', { class: 'placed' });
  private placeSaid = '';
  onLeave: (() => void) | null = null;
  private top: TopBar;
  private boardView = new Scoreboard();
  private big: BigMap | null = null;
  private zoneEl = h('div', { class: 'zone-name' });
  private dock: { main: WeaponCard; side: WeaponCard; sideKey: HTMLElement; nick: HTMLElement; items: { face: ItemFace; key: HTMLElement }[] };
  private dockEl: HTMLElement;
  private calloutEl = h('div', { class: 'callout' });
  private tagsEl = h('div', { class: 'tags' });
  private tagEls = new Map<string, { el: HTMLElement; html: string }>();
  /** What a glass that can be turned magnifies, and the key for it. */
  private readonly glassEl = h('div', { class: 'glass-by' });
  private glassSaid = '';
  private readonly air = [h('i', { class: 'l' }), h('i', { class: 'r' })];
  private readonly airTip = h('span', { class: 'tip' });
  private readonly airEl = h('div', { class: 'breath' }, ...this.air, this.airTip);
  private airKey = '';
  private whiteout = h('div', { class: 'whiteout' });
  private ring: SVGSVGElement;
  private ringArc: SVGCircleElement;
  private hint = h('div', { class: 'ammo-hint' });
  private hintKey = '';
  private prompt = h('div', { class: 'ctx-prompt' });
  private promptKey = '';
  private useEl: HTMLElement;
  private usePic = h('span', { class: 'u-ic' });
  private useName = h('span', { class: 'u-n' });
  private useLeft = h('b', { class: 'u-t' });
  private useBar = h('i');
  private useKey = '';
  private threatEls: HTMLElement[] = [];
  private threatHost = h('div', { class: 'threats' });
  private perf = h('div', { class: 'perf' });
  private net = h('div', { class: 'netstat' });
  private prot = h('div', { class: 'spawnprot' }, 'Spawn protection');
  private radioEl = h('div', { class: 'radio' });
  private col: HudColors = { friend: '#58aefc', enemy: '#ff5a52' };
  private colT = 0;
  private keyState = '';
  private bigOpen = false;
  /** Touch: is this point below a button? Markers there fade so the button stays readable. */
  underButton: (x: number, y: number) => boolean = () => false;
  /** Last radio line (for tests and the accessibility log). */
  lastRadio = '';
  showPerf = false;

  constructor(root: HTMLElement) {
    this.xhParts = ['t', 'b', 'l', 'r', 'd'].map((c) => h('i', { class: c }));
    this.xh = h('div', { class: 'xh' }, ...this.xhParts);
    const ns = 'http://www.w3.org/2000/svg';
    this.ring = document.createElementNS(ns, 'svg');
    this.ring.setAttribute('viewBox', '0 0 46 46');
    this.ring.setAttribute('class', 'reload-ring');
    this.ring.innerHTML = '<circle cx="23" cy="23" r="20"/><circle class="a" cx="23" cy="23" r="20" pathLength="100" stroke-dasharray="100" transform="rotate(-90 23 23)"/>';
    this.ringArc = this.ring.querySelector('.a')!;
    this.top = new TopBar(this.compass.el);
    // desktop dock: items, the other weapon, the weapon in hand
    const items = ['nade', 'med', 'plate'].map(() => {
      const slot = h('div', { class: 'slot' });
      const key = h('span', { class: 'sk' });
      const face = new ItemFace(slot);
      slot.appendChild(key);
      return { face, key };
    });
    this.dock = { main: new WeaponCard('main'), side: new WeaponCard('side'), sideKey: h('span', { class: 'sk' }), nick: h('span', { class: 'wname' }), items };
    this.dock.side.el.appendChild(this.dock.sideKey);
    this.dockEl = h('div', { class: 'br' }, h('div', { class: 'dk-top' }, ...items.map((i) => i.face.host), this.dock.side.el), this.dock.main.el);
    this.dock.main.el.appendChild(this.dock.nick);
    this.useEl = h('div', { class: 'usebar' }, this.usePic, h('div', { class: 'u-c' }, h('div', { class: 'u-h' }, this.useName, this.useLeft), h('div', { class: 'u-b' }, this.useBar)));
    this.el = h('div', { class: 'hud' },
      this.hits.vignette, this.hits.flashEl, this.whiteout, this.tagsEl,
      h('div', { class: 'mid' }, this.hits.arcs, this.threatHost, this.xh, this.airEl, this.glassEl, this.hits.marker, this.ring, this.rewards.pops, this.rewards.picks),
      h('div', { class: 'tl' }, this.minimap.el, this.zoneEl),
      this.top.el, this.dockEl, h('div', { class: 'bl' }, this.vitals.el), this.feed.el,
      this.rewards.kill, this.rewards.medals, this.calloutEl, this.watchEl, this.hint, this.useEl, this.prompt,
      this.outEl, this.alti.el, this.placeEl,
      this.radioEl, this.prot, this.perf, this.net, this.boardView.el, this.bag.el);
    root.appendChild(this.el);
  }

  // ------------------------------------------------------------------ maps

  /** Builds the full-screen map once (see BigMap). */
  setBigMap(map: MapDef, base: string, ways: Waypoints): BigMap {
    this.big = new BigMap(map, base, ways);
    this.el.appendChild(this.big.el);
    return this.big;
  }
  get hasBigMap(): boolean {
    return !!this.big;
  }
  get bigMapOpen(): boolean {
    return this.bigOpen;
  }
  showBigMap(open: boolean): void {
    if (!this.big) return;
    this.bigOpen = open;
    this.big.show(open);
  }
  drawBigMap(x: number, z: number, yaw: number, blips: MinimapBlip[], circles: Circles | null, dt: number): void {
    this.big?.pad(dt);
    this.big?.draw(x, z, yaw, blips, this.col, circles);
  }
  setMinimap(img: MapImage | MapImage[], range = 42): void {
    this.minimap.setImage(img, range);
  }

  /** Changes the plan of the map that is on the screen: a bridge that is gone. */
  changeMinimap(draw: (img: MapImage) => void): void {
    this.minimap.change(draw);
  }

  /** Team colours in use (they follow the colour-blind setting). */
  get colors(): HudColors {
    return this.col;
  }

  /** The match is over: everything on the glass fades. */
  leave(): void {
    this.el.classList.add('over');
  }

  setVisible(v: boolean): void {
    this.el.style.display = v ? '' : 'none';
  }

  // ------------------------------------------------------------------ events
  hitmarker(kind: HitKind): void {
    this.hits.hit(kind);
  }
  /** `dir`: world yaw toward the attacker. */
  damageFrom(dir: number, dmg = 25): void {
    this.hits.damage(dir, dmg);
  }
  flash(strength = 0.25): void {
    this.hits.flash(strength);
  }

  /** `weapon`: weapon, grenade or 'melee' id; anything else reads as a fall. */
  killfeed(killer: PlayerState | null, victim: PlayerState, weapon: string, hs: boolean, myId: string, myTeam: number, teams: boolean): void {
    const side = (p: PlayerState): 'f' | 'e' => (p.id === myId || (teams && p.team === myTeam) ? 'f' : 'e');
    this.feed.add({
      killer: killer && killer.id !== victim.id ? killer.name : '',
      killerSide: killer ? side(killer) : 'w',
      victim: victim.name,
      victimSide: side(victim),
      icon: killIcon(weapon),
      headshot: hs,
      mine: killer?.id === myId || victim.id === myId,
    });
  }
  killConfirm(k: KillInfo): void {
    this.rewards.confirm(k);
  }
  medal(id: string, xp: number): void {
    this.rewards.medal(id, xp);
  }
  xpLine(text: string, xp: number): void {
    this.rewards.points(text, xp);
  }

  /** A pickup, named once with its icon. */
  picked(text: string, ic: string): void {
    this.rewards.note(text, ic);
  }

  /** Radio chatter subtitle (faction voice lines). */
  radio(speaker: string, text: string, color: string): void {
    this.lastRadio = `${speaker}: ${text}`;
    const line = h('div', { class: 'rl' }, h('span', { class: 'who', style: { color } }, h('i'), speaker), h('span', { class: 'txt' }, text));
    this.radioEl.replaceChildren(line);
    setTimeout(() => {
      if (this.radioEl.contains(line)) line.classList.add('out');
    }, 3200);
    setTimeout(() => line.remove(), 3700);
  }

  callout(big: string, small = '', color = ''): void {
    const c = h('div', { class: 'co', style: color ? { '--c': color } : {} }, h('div', { class: 'big' }, big), small ? h('div', { class: 'small' }, small) : null);
    if (color) c.style.setProperty('--c', color);
    this.calloutEl.replaceChildren(c);
    // names and markers behind the big letters step back while it is up
    this.el.classList.add('calling');
    setTimeout(() => {
      c.remove();
      if (!this.calloutEl.firstChild) this.el.classList.remove('calling');
    }, 2800);
  }

  showScoreboard(d: BoardData | null): void {
    this.boardView.show(d);
  }
  /** Touch: the open scoreboard was tapped (it closes). */
  set onBoardClose(fn: (() => void) | null) {
    this.boardView.onClose = fn;
  }

  // ------------------------------------------------------------------ per frame
  update(f: HudFrame, dt: number, perfText: string, netText: string): void {
    const me = f.me;
    const alive = !!me?.alive;
    this.readColors(dt);
    // crosshair
    const gap = Math.max(3, (Math.tan(f.spread) / Math.tan(f.fov / 2)) * (view.w / 2));
    const hands = !!me?.gear?.use || !!me?.gear?.ready;
    const xhVis = f.ads < 0.6 && !f.sprinting && alive && !me?.gear?.use && !f.work;
    this.xh.style.opacity = xhVis ? '1' : '0';
    this.xh.classList.toggle('throwing', !!me?.gear?.ready);
    if (xhVis) {
      const [t, b, l, r] = this.xhParts as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
      t.style.top = `${-gap - 9}px`;
      b.style.top = `${gap}px`;
      l.style.left = `${-gap - 9}px`;
      r.style.left = `${gap}px`;
    }
    // on a phone the button that turns it says so itself
    const glass = alive && f.prompts.device !== 'touch' ? f.glass : '';
    if (glass !== this.glassSaid) {
      this.glassEl.classList.toggle('on', !!glass);
      if (glass) this.glassEl.replaceChildren(h('b', {}, glass), ...(f.prompts.device === 'touch' ? [] : [h('span', {}, ...one(actionGlyph('zoom', f.prompts)))]));
      this.glassSaid = glass;
    }
    this.updateBreath(alive ? f.breath : null, f.prompts);
    this.hits.update(dt, f.yaw, f.lowHp);
    this.rewards.update(dt);
    this.feed.update(dt);
    this.vitals.update(me, f.time, dt, f.armorMax);
    this.vitals.torch(f.torch ?? null);
    this.alti.update(f.air ?? null);
    if (this.el.classList.contains('aloft') !== !!f.air) {
      this.el.classList.toggle('aloft', !!f.air);
      document.documentElement.toggleAttribute('data-aloft', !!f.air);
    }
    this.updateOutside(f.outside ?? null);
    this.top.update({ f: f.scoreF, e: f.scoreE, limit: f.scoreLimit, timeLeft: f.timeLeft, mode: f.modeShort, objective: f.objective, counts: f.counts, busy: !f.me?.alive || this.rewards.medals.childElementCount > 0, line: f.line, late: f.late, points: f.points, myTeam: f.myTeam }, dt);
    this.compass.el.style.display = f.compass ? '' : 'none';
    if (f.compass) this.compass.draw(f.yaw, f.marks);
    setText(this.zoneEl, f.zoneName);
    // flash grenade: white, then a slow return of the picture
    const g = me?.gear;
    const blind = g && alive && g.flashUntil > f.time ? (g.flashUntil - f.time) / Math.max(0.3, g.flashDur) : 0;
    this.whiteout.style.opacity = blind > 0 ? Math.min(1, blind * 1.6).toFixed(3) : '0';
    this.updateDock(f);
    this.updateUse(f, hands || !!f.work);
    this.updateHints(f, alive);
    this.updateThreats(f);
    this.prot.style.display = f.protect ? '' : 'none';
    this.updateTags(f.tags);
    this.updateWatch(f);
    this.minimap.draw(f.pos, f.yaw, f.fov, f.blips, this.col, f.circles ?? null);
    this.perf.style.display = this.showPerf ? '' : 'none';
    if (this.showPerf) setText(this.perf, perfText);
    setText(this.net, netText);
  }

  /** Team colours come from CSS (colour-blind setting); read twice a second, not every frame. */
  private readColors(dt: number): void {
    this.colT -= dt;
    if (this.colT > 0) return;
    this.colT = 0.5;
    const css = getComputedStyle(document.body);
    this.col = { friend: css.getPropertyValue('--h-friend').trim() || this.col.friend, enemy: css.getPropertyValue('--h-enemy').trim() || this.col.enemy };
  }

  private updateDock(f: HudFrame): void {
    const d = this.dock;
    const cur = f.slots.find((s) => s.active);
    const other = f.slots.find((s) => !s.active);
    if (cur) {
      d.main.set(cur);
      setText(d.nick, `${cur.name} ${cur.nick}`);
    }
    d.side.el.style.display = other ? '' : 'none';
    if (other) d.side.set(other);
    const it = f.items;
    if (it) [it.nade, it.med, it.plate].forEach((x, i) => d.items[i]!.face.set(x));
    // key prompts follow the device and the bindings
    const key = promptKey(f.prompts) + (other ? f.slots.indexOf(other) : '');
    if (key !== this.keyState) {
      this.keyState = key;
      (['throw', 'heal', 'plate'] as const).forEach((a, i) => d.items[i]!.key.replaceChildren(...one(actionGlyph(a, f.prompts))));
      const swap = f.prompts.device === 'gamepad' ? 'swap' : f.slots.indexOf(other!) === 0 ? 'slot1' : 'slot2';
      d.sideKey.replaceChildren(...one(actionGlyph(swap, f.prompts)));
      this.promptKey = this.hintKey = '';
    }
  }

  /** Progress of a medical item or plate, or the cooking time of a grenade in the hand. */
  /** An item took effect: the health or armour bar lights up once. */
  useDone(armor: boolean): void {
    this.vitals.pulse(armor);
  }

  private updateUse(f: HudFrame, hands: boolean): void {
    const g = f.me?.gear;
    const u = g?.use ?? null;
    const r = g?.ready ?? null;
    this.el.classList.toggle('hands-busy', hands);
    let key = '';
    let k = 0, left = 0;
    if (f.me?.alive && u) {
      key = u.item;
      k = (f.time - u.start) / Math.max(0.1, u.end - u.start);
      left = u.end - f.time;
    } else if (f.me?.alive && r && THROWS[r.item].cook) {
      key = `t-${r.item}`;
      left = THROWS[r.item].fuse - (f.time - r.since);
      k = 1 - left / THROWS[r.item].fuse;
    }
    const w = f.work;
    if (w) (key = `w-${w.icon}`), (k = w.k), (left = w.left);
    if (key !== this.useKey) {
      this.useKey = key;
      this.useEl.classList.toggle('on', key !== '');
      this.useEl.classList.toggle('cook', key.startsWith('t-'));
      if (w) {
        this.usePic.replaceChildren(icon(w.icon));
        setText(this.useName, w.text);
      } else if (key) {
        this.usePic.replaceChildren(icon(key.startsWith('t-') ? `g-${key.slice(2)}` : itemIcon(u!.item)));
        setText(this.useName, key.startsWith('t-') ? 'Release to throw' : useLabel(u!.item));
      }
    }
    if (!key) return;
    this.useBar.style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(3)})`;
    setText(this.useLeft, Math.max(0, left).toFixed(1));
    this.useEl.classList.toggle('late', key.startsWith('t-') && left < 1.2);
  }

  /** The breath behind a magnifying sight: a line that runs in from both ends as the air runs out. */
  private updateBreath(b: HudFrame['breath'], src: PromptSource): void {
    const on = !!b && (b.air < 0.995 || !!b.tip), el = this.airEl.classList;
    el.toggle('on', on);
    if (!b || !on) return;
    el.toggle('held', b.held);
    el.toggle('low', b.air < 0.3);
    for (const i of this.air) i.style.transform = `scaleX(${b.air.toFixed(3)})`;
    const key = b.tip && b.tip + promptKey(src);
    if (key === this.airKey) return;
    this.airKey = key;
    this.airTip.replaceChildren(...(b.tip === 'hold' ? [...one(actionGlyph('sprint', src)), 'Hold breath'] : b.tip ? ['Let go to shoot'] : []));
  }

  private updateHints(f: HudFrame, alive: boolean): void {
    // reload: a thin ring around the crosshair, next to the line on the weapon card
    const rl = alive && f.reloading >= 0;
    this.ring.style.opacity = rl ? '1' : '0';
    if (rl) this.ringArc.style.strokeDashoffset = String(100 - f.reloading * 100);
    const stuck = rl && f.stuck;
    this.ring.classList.toggle('stuck', stuck);
    // ammunition
    const w = f.weapon;
    const st = w && alive && !rl ? ammoState(w.mag, w.def.magSize) : '';
    const hk = stuck ? 'slip' : st === '' || !w ? '' : st === 'empty' ? (w.reserve > 0 ? 'reload' : 'none') : w.reserve > 0 ? 'low' : 'last';
    if (hk !== this.hintKey) {
      this.hintKey = hk;
      const t = { reload: 'Reload', none: 'No ammunition', low: 'Low ammo', last: 'Last rounds', slip: 'Push it in', '': '' }[hk];
      this.hint.className = `ammo-hint ${hk ? 'on' : ''} ${hk}`;
      if (hk) this.hint.replaceChildren(...one(hk === 'reload' || hk === 'slip' ? actionGlyph('reload', f.prompts) : null), t!);
    }
    // interaction
    const it = alive && !f.work ? f.interact : null;
    const pk = it ? `${it.text}|${it.act}|${it.icon}|${it.sub ?? ''}|${f.prompts.device}` : '';
    if (pk !== this.promptKey) {
      this.promptKey = pk;
      this.prompt.classList.toggle('on', !!it);
      this.prompt.classList.toggle('act', !!it?.act);
      if (it) this.prompt.replaceChildren(...one(it.act || it.key ? actionGlyph(it.key ?? 'interact', f.prompts) : null), icon(it.icon), it.sub ? h('span', { class: 'two' }, h('b', {}, it.text), h('small', {}, it.sub)) : h('span', {}, it.text));
      this.prompt.style.setProperty('--tone', it?.tone ?? 'transparent');
    }
  }

  private outSaid = '';
  private updateOutside(o: { by: number; hurt: number } | null): void {
    const said = o ? `${Math.ceil(o.by)}|${o.hurt}` : '';
    if (said === this.outSaid) return;
    this.outSaid = said;
    this.outEl.classList.toggle('on', !!o);
    if (o) this.outEl.replaceChildren(h('b', {}, 'Outside the ring'), h('span', {}, `${Math.ceil(o.by)} m · −${o.hurt} health a second`));
  }

  /** Which place somebody who is out has reached; null takes it away. */
  placed(p: { place: number; of: number; watching: boolean } | null, prompts: PromptSource): void {
    const said = p ? `${p.place}|${p.watching}|${prompts.device}` : '';
    if (said === this.placeSaid) return;
    this.placeSaid = said;
    this.placeEl.classList.toggle('on', !!p);
    if (!p) return;
    this.placeEl.replaceChildren(h('span', {}, 'You placed'), h('b', {}, `#${p.place}`), h('small', {}, `of ${p.of}`),
      h('button', { type: 'button', onclick: () => this.onLeave?.() }, ...(prompts.device === 'touch' ? [] : one(actionGlyph('interact', prompts))), 'To the result'));
  }

  private updateThreats(f: HudFrame): void {
    while (this.threatEls.length < f.threats.length) {
      const el = h('div', { class: 'threat' }, h('i'), h('span', {}, icon('g-frag')));
      this.threatHost.appendChild(el);
      this.threatEls.push(el);
    }
    this.threatEls.forEach((el, i) => {
      const t = f.threats[i];
      el.style.display = t ? '' : 'none';
      if (!t) return;
      const a = t.dir - f.yaw;
      el.style.setProperty('--a', `${a.toFixed(3)}rad`);
      el.style.setProperty('--na', `${(-a).toFixed(3)}rad`);
      el.classList.toggle('near', t.dist < 4);
    });
  }

  /** Whose shoulder one looks over; the next one with a click, a tap on it or the fire control. */
  onWatchNext: (() => void) | null = null;
  private readonly watchName = h('b');
  private readonly watchKey = h('span', { class: 'k' });
  private readonly watchEl = h('button', { class: 'watch', type: 'button', 'aria-label': 'Next teammate', onclick: () => this.onWatchNext?.() }, h('span', {}, 'Watching'), this.watchName, this.watchKey);
  private watchSaid = '';
  private updateWatch(f: HudFrame): void {
    const said = f.watching === undefined || f.watching === null ? '' : `${f.watching}|${f.prompts.device}`;
    if (said === this.watchSaid) return;
    this.watchSaid = said;
    this.watchEl.classList.toggle('on', !!said);
    if (!said) return;
    setText(this.watchName, f.watching!);
    this.watchKey.replaceChildren(...(f.prompts.device === 'touch' ? [icon('refresh')] : one(actionGlyph('fire', f.prompts))), 'Next');
  }

  private updateTags(tags: WorldTag[]): void {
    const seen = new Set<string>();
    for (const t of tags) {
      seen.add(t.key);
      let e = this.tagEls.get(t.key);
      if (!e) {
        e = { el: h('div', { class: 'wtag' }), html: '' };
        this.tagsEl.appendChild(e.el);
        this.tagEls.set(t.key, e);
      }
      const cls = `wtag ${t.cls}${this.underButton(t.x, t.y) ? ' under' : ''}`;
      if (e.el.className !== cls) e.el.className = cls;
      const sig = `${t.text}|${t.hp !== undefined ? Math.round(t.hp) : ''}|${t.sub ?? ''}|${t.icon ?? ''}`;
      if (e.html !== sig) {
        // built from text nodes: names come from players
        e.html = sig;
        clear(e.el);
        // an objective has its sign inside the diamond, everything else above its name
        const inside = !!t.icon && t.cls.startsWith('obj');
        if (t.icon && !inside) e.el.appendChild(icon(t.icon));
        e.el.appendChild(h('span', { class: 'n' }, inside ? icon(t.icon!) : t.text));
        if (t.hp !== undefined) e.el.appendChild(h('span', { class: 'hpm' }, h('i', { style: { width: `${Math.max(0, Math.min(100, t.hp))}%` } })));
        if (t.sub) e.el.appendChild(h('span', { class: 'd' }, t.sub));
      }
      e.el.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [k, e] of this.tagEls) {
      if (seen.has(k)) continue;
      e.el.remove();
      this.tagEls.delete(k);
    }
  }
}

function one(el: HTMLElement | null): HTMLElement[] {
  return el ? [el] : [];
}

export function itemIcon(id: GearUse['item'] | ThrowId | 'ammo'): string {
  return id === 'plate' ? 'plate' : id === 'ammo' ? 'bullet' : id === 'knock' || id === 'cell' ? 'x-lamp' : id in THROWS ? `g-${id}` : `m-${id}`;
}
function useLabel(id: GearUse['item']): string {
  return id === 'plate' ? PLATE.name : id === 'knock' ? 'Loose contact' : id === 'cell' ? 'Fresh battery' : MEDS[id].name;
}
