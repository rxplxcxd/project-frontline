import { FACTIONS, MEDALS, WEAPONS, type PlayerState, type WeaponState } from '@frontline/game-core';
import { clear, fmtTime, h, medalSvg, setText } from './dom';

export interface WorldTag {
  key: string;
  x: number;
  y: number;
  text: string;
  cls: string;
  hp?: number;
  sub?: string;
}

export interface MinimapBlip {
  x: number;
  z: number;
  kind: 'friend' | 'enemy' | 'self' | 'obj' | 'tag';
  yaw?: number;
  label?: string;
  color?: string;
}

export interface HudFrame {
  me: PlayerState | null;
  weapon: WeaponState | null;
  spread: number; // radians
  fov: number;
  ads: number;
  sprinting: boolean;
  scoped: boolean;
  modeShort: string;
  teams: boolean;
  scoreF: number;
  scoreE: number;
  scoreLimit: number;
  timeLeft: number;
  objective: string;
  zoneName: string;
  yaw: number;
  pos: { x: number; z: number };
  blips: MinimapBlip[];
  tags: WorldTag[];
  points: { id: string; owner: number; capTeam: number; progress: number; contested: boolean }[];
  myTeam: number;
  protect: boolean;
  reloading: number; // 0..1 or -1
  lowHp: number;
  /** Context prompt under the crosshair (ladder, zipline), or '' */
  prompt?: string;
}

interface FeedItem {
  el: HTMLElement;
  t: number;
}

export class Hud {
  readonly el: HTMLElement;
  private xh: HTMLElement;
  private xhParts: HTMLElement[];
  private hm: HTMLElement;
  private hmT = 0;
  private dmgind: HTMLElement;
  private vignette: HTMLElement;
  private flashEl: HTMLElement;
  private mmCanvas: HTMLCanvasElement;
  private mmRes = 256;
  private mmCtx: CanvasRenderingContext2D;
  private zoneEl: HTMLElement;
  private scoreF: HTMLElement;
  private scoreE: HTMLElement;
  private clock: HTMLElement;
  private limEl: HTMLElement;
  private objEl: HTMLElement;
  private pointsEl: HTMLElement;
  private magEl: HTMLElement;
  private resEl: HTMLElement;
  private wname: HTMLElement;
  private pips: HTMLElement;
  private hpWrap: HTMLElement;
  private hpBar: HTMLElement;
  private hpLag: HTMLElement;
  private hpNum: HTMLElement;
  private streakEl: HTMLElement;
  private feed: HTMLElement;
  private feedItems: FeedItem[] = [];
  private center: HTMLElement;
  private calloutEl: HTMLElement;
  private tagsEl: HTMLElement;
  private tagEls = new Map<string, HTMLElement>();
  private scope: HTMLElement;
  private reloadRing: HTMLElement;
  private promptEl!: HTMLElement;
  private promptText = '';
  private reloadArc: SVGCircleElement;
  private perf: HTMLElement;
  private net: HTMLElement;
  private prot: HTMLElement;
  private board: HTMLElement;
  private mmImage: { canvas: HTMLCanvasElement; scale: number; ox: number; oz: number } | null = null;
  private lastPipCount = -1;
  private dmgArrows: { el: HTMLElement; ang: number; t: number }[] = [];
  private lastHp = 100;
  private medalQueue: { id: string; xp: number }[] = [];
  private medalT = 0;
  private radioEl: HTMLElement;
  /** Last radio line (for tests and the accessibility log). */
  lastRadio = '';
  showPerf = false;

  constructor(root: HTMLElement) {
    this.xhParts = ['t', 'b', 'l', 'r', 'd'].map((c) => h('i', { class: c }));
    this.xh = h('div', { class: 'xh' }, ...this.xhParts);
    this.hm = h('div', { class: 'hm' }, ...[45, 135, 225, 315].map((a) => h('i', { style: { transform: `rotate(${a}deg) translateY(-9px)` } })));
    this.dmgind = h('div', { class: 'dmgind' });
    this.vignette = h('div', { class: 'vignette' });
    this.flashEl = h('div', { class: 'flash' });
    // drawn in a 256-unit space, backed by up to 2x device pixels so it stays sharp on phones
    this.mmRes = Math.round(256 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
    this.mmCanvas = h('canvas', { width: this.mmRes, height: this.mmRes });
    this.mmCtx = this.mmCanvas.getContext('2d')!;
    this.zoneEl = h('div', { class: 'zone-name' });
    const tl = h('div', { class: 'tl' }, h('div', { class: 'minimap' }, this.mmCanvas, h('span', { class: 'n' }, 'N')), this.zoneEl);
    this.scoreF = h('div', { class: 's f' }, '0');
    this.scoreE = h('div', { class: 's e' }, '0');
    this.clock = h('span', {}, '10:00');
    this.limEl = h('span', { class: 'lim' }, '');
    this.objEl = h('div', { class: 'objective' });
    this.pointsEl = h('div', { class: 'points' });
    const top = h('div', { class: 'top' }, h('div', { class: 'score' }, this.scoreF, h('div', { class: 'clock' }, h('div', {}, this.clock, this.limEl)), this.scoreE), this.pointsEl, this.objEl);
    this.magEl = h('span', { class: 'mag' }, '30');
    this.resEl = h('span', { class: 'res' }, '/ 120');
    this.wname = h('div', { class: 'wname' });
    this.pips = h('div', { class: 'magpips' });
    const br = h('div', { class: 'br' }, h('div', { class: 'ammo' }, this.magEl, this.resEl), this.pips, this.wname);
    this.hpBar = h('i');
    this.hpLag = h('b');
    this.hpNum = h('span', {}, '100');
    this.streakEl = h('div', { class: 'streak' });
    this.hpWrap = h('div', { class: 'hp' }, h('div', { class: 'hpn' }, h('span', {}, 'HEALTH'), this.hpNum), h('div', { class: 'hpbar' }, this.hpLag, this.hpBar));
    const bl = h('div', { class: 'bl' }, this.hpWrap, this.streakEl);
    this.feed = h('div', { class: 'tr' });
    this.center = h('div', { class: 'center-feed' });
    this.calloutEl = h('div', { class: 'callout' });
    this.radioEl = h('div', { class: 'radio' });
    this.tagsEl = h('div', { class: 'tags' });
    this.scope = h('div', { class: 'scope' }, h('div', { class: 'mil' }), h('div', { class: 'dot' }));
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 46 46');
    svg.setAttribute('width', '46');
    svg.setAttribute('height', '46');
    const bg = document.createElementNS(svgNS, 'circle');
    bg.setAttribute('cx', '23');
    bg.setAttribute('cy', '23');
    bg.setAttribute('r', '20');
    bg.setAttribute('fill', 'none');
    bg.setAttribute('stroke', 'rgba(255,255,255,0.15)');
    bg.setAttribute('stroke-width', '3');
    this.reloadArc = document.createElementNS(svgNS, 'circle');
    this.reloadArc.setAttribute('cx', '23');
    this.reloadArc.setAttribute('cy', '23');
    this.reloadArc.setAttribute('r', '20');
    this.reloadArc.setAttribute('fill', 'none');
    this.reloadArc.setAttribute('stroke', '#fff');
    this.reloadArc.setAttribute('stroke-width', '3');
    this.reloadArc.setAttribute('stroke-dasharray', '125.6');
    this.reloadArc.setAttribute('transform', 'rotate(-90 23 23)');
    svg.append(bg, this.reloadArc);
    this.reloadRing = h('div', { class: 'reload-ring' });
    this.reloadRing.appendChild(svg);
    this.perf = h('div', { class: 'perf' });
    this.net = h('div', { class: 'netstat' });
    this.prot = h('div', { class: 'spawnprot' }, 'Spawn protection');
    this.promptEl = h('div', { class: 'ctx-prompt' });
    this.board = h('div', { class: 'scoreboard panel', style: { display: 'none' } });
    this.el = h('div', { class: 'hud' }, this.scope, this.vignette, this.flashEl, this.tagsEl, this.dmgind, this.xh, this.hm, this.reloadRing, tl, top, br, bl, this.feed, this.center, this.calloutEl, this.radioEl, this.prot, this.promptEl, this.perf, this.net, this.board);
    root.appendChild(this.el);
  }

  // ------------------------------------------------------------------ full-screen map (large maps)
  private bigEl: HTMLElement | null = null;
  private bigCv: HTMLCanvasElement | null = null;
  private bigBase: HTMLCanvasElement | null = null;
  private bigK = 1;
  private bigO = { x: 0, z: 0, h: 0 };
  bigMapOpen = false;

  /**
   * Builds the full-screen map once: the relief image turned north-up, with names drawn by
   * `labels` (given canvas coordinates for world x and z, and the canvas size in px).
   */
  setBigMap(img: { canvas: HTMLCanvasElement; scale: number; ox: number; oz: number }, title: string, labels: (ctx: CanvasRenderingContext2D, X: (x: number) => number, Z: (z: number) => number, px: number) => void): void {
    const W = img.canvas.width, H = img.canvas.height;
    const base = document.createElement('canvas');
    base.width = W;
    base.height = H;
    const ctx = base.getContext('2d')!;
    ctx.save();
    ctx.translate(0, H);
    ctx.scale(1, -1);
    ctx.drawImage(img.canvas, 0, 0);
    ctx.restore();
    this.bigK = img.scale;
    this.bigO = { x: img.ox, z: img.oz, h: H };
    labels(ctx, (x) => (x - img.ox) * img.scale, (z) => H - (z - img.oz) * img.scale, W);
    this.bigBase = base;
    this.bigCv = h('canvas', { width: W, height: H });
    this.bigEl = h('div', { class: 'bigmap', style: { display: 'none' } },
      h('div', { class: 'frame' }, this.bigCv, h('div', { class: 'cap' }, h('b', {}, title), h('span', {}, 'M / MAP to close'))));
    this.el.appendChild(this.bigEl);
  }

  get hasBigMap(): boolean {
    return !!this.bigEl;
  }

  showBigMap(open: boolean): void {
    if (!this.bigEl) return;
    this.bigMapOpen = open;
    this.bigEl.style.display = open ? '' : 'none';
  }

  /** Redraws the player marker (north-up; yaw 0 faces north). */
  drawBigMap(x: number, z: number, yaw: number, marks: { x: number; z: number; kind: 'friend' | 'enemy' | 'obj' }[] = []): void {
    if (!this.bigMapOpen || !this.bigCv || !this.bigBase) return;
    const ctx = this.bigCv.getContext('2d')!;
    ctx.drawImage(this.bigBase, 0, 0);
    const X = (v: number) => (v - this.bigO.x) * this.bigK, Z = (v: number) => this.bigO.h - (v - this.bigO.z) * this.bigK;
    const u = this.bigCv.width / 300;
    for (const m of marks) {
      ctx.fillStyle = m.kind === 'enemy' ? '#ff4d4d' : m.kind === 'obj' ? '#ffd15a' : '#4aa8ff';
      ctx.beginPath();
      ctx.arc(X(m.x), Z(m.z), u * 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(X(x), Z(z));
    ctx.rotate(yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.lineWidth = u * 0.7;
    ctx.beginPath();
    ctx.moveTo(0, -u * 5);
    ctx.lineTo(u * 3.4, u * 3.6);
    ctx.lineTo(0, u * 1.6);
    ctx.lineTo(-u * 3.4, u * 3.6);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  /** `range`: metres from the centre to the edge (the island needs far more than an arena). */
  setMinimap(img: { canvas: HTMLCanvasElement; scale: number; ox: number; oz: number }, range = 42): void {
    this.mmImage = img;
    this.mmRange = range;
  }
  private mmRange = 42;

  setVisible(v: boolean): void {
    this.el.style.display = v ? '' : 'none';
  }

  // ------------------------------------------------------------------ events
  hitmarker(kind: 'hit' | 'kill' | 'head'): void {
    this.hm.className = 'hm ' + (kind === 'kill' ? 'kill' : kind === 'head' ? 'head' : '');
    this.hmT = kind === 'kill' ? 0.45 : 0.22;
  }

  damageFrom(angleRel: number): void {
    const el = h('i', { style: { transform: `rotate(${angleRel}rad)`, opacity: '1' } });
    this.dmgind.appendChild(el);
    this.dmgArrows.push({ el, ang: angleRel, t: 1.4 });
  }

  flash(strength = 0.25): void {
    this.flashEl.style.transition = 'none';
    this.flashEl.style.opacity = String(strength);
    requestAnimationFrame(() => {
      this.flashEl.style.transition = 'opacity .35s';
      this.flashEl.style.opacity = '0';
    });
  }

  killfeed(killer: PlayerState | null, victim: PlayerState, weapon: string, hs: boolean, myId: string, myTeam: number, teams: boolean): void {
    const side = (p: PlayerState | null) => (!p ? 'w' : p.id === myId || (teams && p.team === myTeam) ? 'f' : 'e');
    const w = WEAPONS[weapon];
    const el = h('div', { class: 'kf' + (killer?.id === myId || victim.id === myId ? ' me' : '') }, killer ? h('span', { class: side(killer) }, killer.name) : null, h('span', { class: 'w' }, killer ? `${w?.name ?? weapon}` : 'overboard'), hs ? h('span', { class: 'hs' }, '◎') : null, h('span', { class: side(victim) }, victim.name));
    this.feed.appendChild(el);
    this.feedItems.push({ el, t: 6 });
    while (this.feedItems.length > 6) this.feedItems.shift()!.el.remove();
  }

  medal(id: string, xp: number): void {
    this.medalQueue.push({ id, xp });
  }

  xpLine(text: string, xp: number): void {
    const el = h('div', { class: 'xpline' }, text + ' ', h('b', {}, `+${xp}`));
    this.center.appendChild(el);
    setTimeout(() => el.remove(), 1700);
    while (this.center.children.length > 5) this.center.firstElementChild?.remove();
  }

  /** Radio chatter subtitle (faction voice lines), bottom-left above the health bar. */
  radio(speaker: string, text: string, color: string): void {
    this.lastRadio = `${speaker}: ${text}`;
    clear(this.radioEl);
    const line = h('div', { class: 'rl' }, h('span', { class: 'who', style: { color } }, '◉ ' + speaker), h('span', { class: 'txt' }, `“${text}”`));
    this.radioEl.appendChild(line);
    setTimeout(() => {
      if (this.radioEl.contains(line)) line.classList.add('out');
    }, 3200);
    setTimeout(() => {
      if (this.radioEl.contains(line)) clear(this.radioEl);
    }, 3700);
  }

  callout(big: string, small = '', color = ''): void {
    clear(this.calloutEl);
    const b = h('div', { class: 'big', style: color ? { color } : {} }, big);
    this.calloutEl.append(b, small ? h('div', { class: 'small' }, small) : '');
    setTimeout(() => {
      if (this.calloutEl.contains(b)) clear(this.calloutEl);
    }, 2700);
  }

  showScoreboard(on: boolean, rows: PlayerState[], myId: string, teams: boolean, myTeam: number, teamScore: number[], title: string): void {
    this.board.style.display = on ? '' : 'none';
    if (!on) return;
    clear(this.board);
    this.board.onclick = () => this.onBoardClose?.();
    this.board.appendChild(h('h3', { style: { margin: '0 0 6px', letterSpacing: '.16em' } }, title));
    const table = (list: PlayerState[]) => {
      const t = h('table', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Name'), h('th', {}, 'Score'), h('th', {}, 'K'), h('th', {}, 'D'), h('th', {}, 'A'), h('th', {}, 'Streak'), h('th', {}, '')));
      list.forEach((p, i) =>
        t.appendChild(
          h('tr', { class: (p.id === myId ? 'me ' : '') + (p.alive ? '' : 'dead') }, h('td', {}, String(i + 1)), h('td', {}, p.name + (p.isBot ? '' : ' ★')), h('td', {}, String(p.stats.score)), h('td', {}, String(p.stats.kills)), h('td', {}, String(p.stats.deaths)), h('td', {}, String(p.stats.assists)), h('td', {}, String(p.stats.streak)), h('td', { class: 'faint' }, p.isBot ? (p.difficulty ?? 'bot') : 'player')),
        ),
      );
      return t;
    };
    if (teams) {
      for (const team of [myTeam, 1 - myTeam]) {
        const f = rows.find((p) => p.team === team);
        const fac = f ? FACTIONS[f.faction] : undefined;
        this.board.appendChild(h('div', { class: 'tm ' + (team === myTeam ? 'f' : 'e') }, h('span', {}, fac?.short ?? (team === myTeam ? 'Friendly' : 'Enemy')), h('span', {}, String(teamScore[team] ?? 0))));
        this.board.appendChild(table(rows.filter((p) => p.team === team)));
      }
    } else this.board.appendChild(table(rows));
    this.board.appendChild(h('div', { class: 'close-hint' }, 'Tap to close'));
  }

  /** Touch: the open scoreboard was tapped (it closes). */
  onBoardClose: (() => void) | null = null;

  // ------------------------------------------------------------------ per frame
  update(f: HudFrame, dt: number, perfText: string, netText: string): void {
    // crosshair
    const vw = window.innerWidth;
    const gapPx = Math.max(3, (Math.tan(f.spread) / Math.tan(f.fov / 2)) * (vw / 2));
    const xhVis = f.ads < 0.6 && !f.sprinting && !!f.me?.alive;
    this.xh.style.opacity = xhVis ? '1' : '0';
    if (xhVis) {
      const [t, b, l, r] = this.xhParts as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
      t.style.top = `${-gapPx - 8}px`;
      b.style.top = `${gapPx}px`;
      l.style.left = `${-gapPx - 8}px`;
      r.style.left = `${gapPx}px`;
    }
    this.scope.style.opacity = f.scoped ? '1' : '0';
    // hitmarker
    if (this.hmT > 0) {
      this.hmT -= dt;
      const k = Math.max(0, this.hmT / 0.3);
      this.hm.style.opacity = String(Math.min(1, k * 2));
      this.hm.style.transform = `scale(${1 + (1 - k) * 0.4})`;
    } else this.hm.style.opacity = '0';
    // damage arrows
    for (let i = this.dmgArrows.length - 1; i >= 0; i--) {
      const a = this.dmgArrows[i]!;
      a.t -= dt;
      a.el.style.opacity = String(Math.max(0, a.t / 1.4));
      if (a.t <= 0) {
        a.el.remove();
        this.dmgArrows.splice(i, 1);
      }
    }
    // hp
    const me = f.me;
    const hp = me ? Math.max(0, Math.round(me.hp)) : 0;
    setText(this.hpNum, String(hp));
    this.hpBar.style.width = `${hp}%`;
    if (hp < this.lastHp) this.hpLag.style.width = `${this.lastHp}%`;
    this.hpLag.style.width = `${hp}%`;
    this.lastHp = hp;
    this.hpWrap.classList.toggle('low', hp < 35);
    this.vignette.style.opacity = String(f.lowHp);
    const streak = me?.stats.streak ?? 0;
    setText(this.streakEl, me?.secondWind ? 'Second Wind · Double XP' : me?.bounty ? 'Bounty on you · stay alive' : streak >= 2 ? `Streak ${streak}` : '');
    // ammo
    const w = f.weapon;
    if (w) {
      setText(this.magEl, String(w.mag));
      setText(this.resEl, `/ ${w.reserve}`);
      this.magEl.className = 'mag' + (w.mag === 0 ? ' empty' : w.mag <= Math.ceil(w.def.magSize * 0.25) ? ' low' : '');
      setText(this.wname, `${w.def.name} ${w.def.nickname}`);
      const n = Math.min(w.def.magSize, 40);
      if (n !== this.lastPipCount) {
        clear(this.pips);
        for (let i = 0; i < n; i++) this.pips.appendChild(h('i'));
        this.lastPipCount = n;
      }
      const shown = w.def.magSize > 40 ? Math.round((w.mag / w.def.magSize) * 40) : w.mag;
      const pipsEls = this.pips.children;
      for (let i = 0; i < pipsEls.length; i++) (pipsEls[i] as HTMLElement).className = i < shown ? '' : 'off';
    }
    // context prompt
    const pr = f.prompt ?? '';
    if (pr !== this.promptText) {
      this.promptText = pr;
      this.promptEl.textContent = pr;
      this.promptEl.classList.toggle('on', pr !== '');
    }
    // reload ring
    if (f.reloading >= 0) {
      this.reloadRing.style.opacity = '1';
      this.reloadArc.setAttribute('stroke-dashoffset', String(125.6 * (1 - f.reloading)));
    } else this.reloadRing.style.opacity = '0';
    // score
    setText(this.scoreF, String(f.scoreF));
    setText(this.scoreE, String(f.scoreE));
    setText(this.clock, f.timeLeft > 0 ? fmtTime(f.timeLeft) : '∞');
    setText(this.limEl, f.scoreLimit > 0 ? `${f.modeShort} · ${f.scoreLimit}` : f.modeShort);
    setText(this.objEl, f.objective);
    setText(this.zoneEl, f.zoneName);
    this.prot.style.display = f.protect ? '' : 'none';
    // capture points
    if (f.points.length) {
      if (this.pointsEl.children.length !== f.points.length) {
        clear(this.pointsEl);
        for (const p of f.points) this.pointsEl.appendChild(h('div', { class: 'point', 'data-id': p.id }, p.id));
      }
      f.points.forEach((p, i) => {
        const el = this.pointsEl.children[i] as HTMLElement;
        el.className = 'point' + (p.owner === f.myTeam ? ' f' : p.owner >= 0 ? ' e' : '');
        el.style.boxShadow = p.contested ? '0 0 12px rgba(255,204,77,.8)' : p.capTeam >= 0 && p.progress > 0 ? `0 0 0 ${Math.round(p.progress * 6)}px ${p.capTeam === f.myTeam ? 'rgba(74,168,255,.45)' : 'rgba(255,77,77,.45)'}` : '';
      });
    } else if (this.pointsEl.children.length) clear(this.pointsEl);
    // killfeed decay
    for (let i = this.feedItems.length - 1; i >= 0; i--) {
      const it = this.feedItems[i]!;
      it.t -= dt;
      if (it.t < 0.5) it.el.style.opacity = String(Math.max(0, it.t / 0.5));
      if (it.t <= 0) {
        it.el.remove();
        this.feedItems.splice(i, 1);
      }
    }
    // medals: one at a time, quick cadence
    this.medalT -= dt;
    if (this.medalT <= 0 && this.medalQueue.length) {
      const m = this.medalQueue.shift()!;
      const def = MEDALS[m.id];
      const el = h('div', { class: 'medal' }, h('div', { class: 'ic', html: medalSvg(m.id, def?.tier ?? 1) }), h('div', { class: 'nm' }, def?.name ?? m.id), h('div', { class: 'xp' }, `+${m.xp} XP`));
      this.center.prepend(el);
      setTimeout(() => el.remove(), 2300);
      this.medalT = 0.55;
    }
    // world tags
    const seen = new Set<string>();
    for (const t of f.tags) {
      seen.add(t.key);
      let el = this.tagEls.get(t.key);
      if (!el) {
        el = h('div', { class: 'wtag' });
        this.tagsEl.appendChild(el);
        this.tagEls.set(t.key, el);
      }
      el.className = 'wtag ' + t.cls;
      // names come from players: always escape before building markup
      const text = escapeHtml(t.text);
      const html = t.hp !== undefined ? `${text}<div class="hpm"><i style="width:${Math.max(0, Math.min(100, Number(t.hp) || 0))}%"></i></div>` : t.sub ? `${text}<span class="d">${escapeHtml(t.sub)}</span>` : text;
      if (el.innerHTML !== html) el.innerHTML = html;
      el.style.left = `${t.x}px`;
      el.style.top = `${t.y}px`;
    }
    for (const [k, el] of this.tagEls) {
      if (seen.has(k)) continue;
      el.remove();
      this.tagEls.delete(k);
    }
    this.drawMinimap(f);
    this.perf.style.display = this.showPerf ? '' : 'none';
    if (this.showPerf) setText(this.perf, perfText);
    setText(this.net, netText);
  }

  private drawMinimap(f: HudFrame): void {
    const ctx = this.mmCtx;
    const S = 256;
    const range = this.mmRange; // metres radius
    const k = S / 2 / range;
    const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw);
    const toScreen = (x: number, z: number): [number, number] => {
      const dx = x - f.pos.x, dz = z - f.pos.z;
      return [S / 2 + k * (dx * cy - dz * sy), S / 2 - k * (dx * sy + dz * cy)];
    };
    const r = this.mmRes / S;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, S, S);
    const img = this.mmImage;
    if (img) {
      const s = img.scale;
      const ex = img.ox - f.pos.x, ez = img.oz - f.pos.z;
      ctx.setTransform((r * k * cy) / s, (-r * k * sy) / s, (-r * k * sy) / s, (-r * k * cy) / s, r * (S / 2 + k * (ex * cy - ez * sy)), r * (S / 2 - k * (ex * sy + ez * cy)));
      ctx.globalAlpha = 0.85;
      ctx.drawImage(img.canvas, 0, 0);
      ctx.globalAlpha = 1;
      ctx.setTransform(r, 0, 0, r, 0, 0);
    }
    const css = getComputedStyle(document.body);
    const friend = css.getPropertyValue('--friend').trim() || '#4aa8ff';
    const enemy = css.getPropertyValue('--enemy').trim() || '#ff4d4d';
    for (const b of f.blips) {
      let [x, y] = toScreen(b.x, b.z);
      const r = Math.hypot(x - S / 2, y - S / 2);
      if (b.kind === 'obj') {
        const lim = S / 2 - 14;
        if (r > lim) {
          x = S / 2 + ((x - S / 2) * lim) / r;
          y = S / 2 + ((y - S / 2) * lim) / r;
        }
      } else if (r > S / 2 - 6) continue;
      ctx.save();
      ctx.translate(x, y);
      if (b.kind === 'friend' || b.kind === 'self') {
        ctx.rotate((b.yaw ?? f.yaw) - f.yaw);
        ctx.fillStyle = b.kind === 'self' ? '#ffffff' : friend;
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(5, 5);
        ctx.lineTo(0, 2);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'enemy') {
        ctx.fillStyle = enemy;
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'obj') {
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,.65)';
        ctx.fill();
        ctx.strokeStyle = b.color ?? '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = b.color ?? '#fff';
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label ?? '', 0, 1);
      } else if (b.kind === 'tag') {
        ctx.fillStyle = b.color ?? '#ffcc4d';
        ctx.fillRect(-3, -3, 6, 6);
      }
      ctx.restore();
    }
  }
}

const HTML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeHtml(x: string): string {
  return String(x).replace(/[&<>"']/g, (c) => HTML_ESC[c]!);
}
