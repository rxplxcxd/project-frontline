import {
  applyAttachments,
  ATTACHMENTS,
  availableMapId,
  isLargeMap,
  buyCosmetic,
  COSMETICS,
  DIFFICULTIES,
  DIFFICULTY_IDS,
  FACTIONS,
  getMap,
  isAttachmentUnlocked,
  isCosmeticOwned,
  isWeaponUnlocked,
  KIT_IDS,
  KITS,
  MAP_LIST,
  masteryXpForLevel,
  MAX_MASTERY,
  MEDALS,
  MEDS,
  MODES,
  PLATE,
  PRIMARY_IDS,
  repXpForLevel,
  SECONDARY_IDS,
  selectScenario,
  THROWS,
  ttkMs,
  WEAPONS,
  xpForLevel,
  type AttachmentSlot,
  type Cosmetic,
  type DifficultyId,
  type GearId,
  type ModeId,
  type Profile,
} from '@frontline/game-core';
import { CREDITS, LICENSE_URL } from '../content/credits';
import { audio } from '../audio/audio';
import { resetProfile, saveProfile, saveSettings, type HudPrefs, type QualityId, type Settings } from '../core/store';
import { QUALITY, QUALITY_IDS } from '../engine/quality';
import { MOTION_KEYS, MOTION_PRESETS, matchPreset, type MotionPreset, type MotionPrefs } from '../game/cameraMotion';
import { buildControlsRows } from './controlsSettings';
import { renderMinimap } from '../engine/mapRenderer';
import { drawLabels } from '../engine/islandMap';
import type { Stage } from '../engine/stage';
import type { MenuScene } from '../game/menuScene';
import { clear, factionBadge, fmtTime, h, toast } from './dom';
import { itemIcon } from './hud';
import { medalSvg } from './hud/medals';
import { icon } from './icons';

export interface PlayRequest {
  map: string;
  mode: ModeId;
  difficulty: DifficultyId;
  bots: number;
  mixed: boolean;
  online: string | null;
}

export interface MenuCallbacks {
  play(r: PlayRequest): void;
  settingsChanged(s: Settings, key: keyof Settings): void;
  profileReplaced(p: Profile): void;
}

type ScreenId = 'play' | 'loadout' | 'operator' | 'challenges' | 'shop' | 'career' | 'settings';

const NAV: { id: ScreenId; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'loadout', label: 'Gunsmith' },
  { id: 'operator', label: 'Operators' },
  { id: 'challenges', label: 'Challenges' },
  { id: 'shop', label: 'Armory' },
  { id: 'career', label: 'Career' },
  { id: 'settings', label: 'Settings' },
];

const SLOT_NAMES: Record<AttachmentSlot, string> = { optic: 'Optic', muzzle: 'Muzzle', barrel: 'Barrel', underbarrel: 'Underbarrel', magazine: 'Magazine', laser: 'Laser' };

export class Menu {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private navEl: HTMLElement;
  private top: HTMLElement;
  private screen: ScreenId = 'play';
  private selWeapon: string;
  private settingsTab = 'gameplay';
  private wpnFilter: 'primary' | 'secondary' = 'primary';

  constructor(
    private root: HTMLElement,
    private stage: Stage,
    private scene3d: MenuScene,
    private profile: Profile,
    private settings: Settings,
    private cb: MenuCallbacks,
  ) {
    this.selWeapon = profile.primary;
    this.top = h('div', { class: 'menu-top' });
    this.navEl = h('nav', { class: 'menu-nav' });
    this.body = h('div', { class: 'menu-body' });
    this.el = h('div', { class: 'menu' }, this.top, this.navEl, this.body);
    root.appendChild(this.el);
    this.renderTop();
    this.renderNav();
    this.show('play');
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && this.screen === 'play' && (e.target as HTMLElement).tagName !== 'INPUT') this.startOffline();
    });
    if (!profile.tutorialDone) setTimeout(() => this.welcome(), 400);
  }

  setProfile(p: Profile): void {
    this.profile = p;
    this.renderTop();
    this.show(this.screen);
  }

  // ------------------------------------------------------------------ chrome
  private renderTop(): void {
    const p = this.profile;
    clear(this.top);
    const need = xpForLevel(p.level);
    const title = COSMETICS.find((c) => c.id === p.equippedTitle)?.name ?? '"Fresh Off the Boat"';
    const sc = selectScenario(this.mapId, this.playMode);
    this.top.append(
      h('div', { class: 'logo', title: 'PROJECT: FRONTLINE' }, h('img', { src: `${import.meta.env.BASE_URL}brand/frontline-wordmark-320.png`, srcset: `${import.meta.env.BASE_URL}brand/frontline-wordmark-320.png 1x, ${import.meta.env.BASE_URL}brand/frontline-wordmark-640.webp 2x`, alt: 'FRONTLINE', width: '320', height: '59', draggable: 'false' })),
      h('span', { class: 'chip accent', title: sc.operation.briefing }, '● ' + sc.operation.codename),
      h('div', { class: 'spacer' }),
      h('div', { class: 'currency', title: 'Credits — earned by playing. Never sold for real money.' }, h('i', { class: 'coin' }), p.credits.toLocaleString()),
      h('div', { class: 'player-chip', onclick: () => this.show('career') },
        h('div', { class: 'lvl' }, String(p.level)),
        h('div', {}, h('div', { class: 'nm' }, p.name), h('div', { class: 'tt' }, title), h('div', { class: 'bar' }, h('i', { style: { width: `${(p.xp / need) * 100}%` } }))),
      ),
    );
  }

  private renderNav(): void {
    clear(this.navEl);
    const openCh = this.profile.challenges.filter((c) => c.kind === 'daily' && !c.done).length;
    for (const n of NAV) {
      const b = h('button', {
        class: n.id === this.screen ? 'on' : '',
        onclick: () => {
          audio.play2d('ui_click', 0.4);
          this.show(n.id);
        },
        onmouseenter: () => audio.play2d('ui_hover', 0.15, 1, 'ui', 0.04),
      }, n.label, n.id === 'challenges' && openCh ? h('span', { class: 'badge' }, String(openCh)) : null);
      this.navEl.appendChild(b);
    }
    this.navEl.appendChild(h('div', { class: 'nav-foot' },
      `v${safe(() => __VERSION__, '0.0.0')} · ${safe(() => __COMMIT__, 'dev').slice(0, 7)}`, h('br'),
      `Build ${safe(() => __BUILD_TIME__, '').slice(0, 16).replace('T', ' ')}`, h('br'),
      'Original, CC0 and CC BY assets: see Settings → Credits.', h('br'),
      'No real-money purchases.',
    ));
  }

  show(id: ScreenId): void {
    this.screen = id;
    this.el.className = `menu s-${id}`;
    this.renderNav();
    clear(this.body);
    this.scene3d.setMode(id === 'loadout' ? 'gunsmith' : id === 'operator' ? 'operator' : 'lobby');
    const s = h('div', { class: 'screen' });
    this.body.appendChild(s);
    switch (id) {
      case 'play': this.playScreen(s); break;
      case 'loadout': this.loadoutScreen(s); break;
      case 'operator': this.operatorScreen(s); break;
      case 'challenges': this.challengeScreen(s); break;
      case 'shop': this.shopScreen(s); break;
      case 'career': this.careerScreen(s); break;
      case 'settings': this.settingsScreen(s); break;
    }
  }

  /** The map chosen on the Play screen (falls back to the default if it is not playable). */
  private get mapId(): string {
    return availableMapId(this.settings.map, true);
  }

  /** The island runs as an offline free-roam preview until Battle Royale lands. */
  private get roam(): boolean {
    return isLargeMap(this.mapId);
  }

  /** Mode actually played: free roam is training with no bots. */
  private get playMode(): ModeId {
    return this.roam ? 'training' : ((this.settings.mode as ModeId) ?? 'tdm');
  }

  hide(): void {
    this.el.style.display = 'none';
  }
  unhide(): void {
    this.el.style.display = '';
    this.renderTop();
    this.show(this.screen === 'settings' ? 'play' : this.screen);
  }

  // ------------------------------------------------------------------ play
  private playScreen(s: HTMLElement): void {
    const st = this.settings;
    const mode = MODES[st.mode as ModeId] ?? MODES.tdm;
    const sc = selectScenario(this.mapId, this.roam ? 'training' : mode.id);
    const op = sc.operation;
    const myFac = FACTIONS[sc.teamFactions[0]]!;
    const theirFac = FACTIONS[sc.teamFactions[1]]!;
    const sideIdx = op.factions[0] === sc.teamFactions[0] ? 0 : 1;

    const opCard = h('div', { class: 'op-card' },
      h('div', { class: 'code' }, 'FEATURED OPERATION · THIS WEEK'),
      h('div', { class: 'name' }, op.codename),
      h('div', { class: 'brief' }, op.briefing),
      h('div', { class: 'brief', style: { marginTop: '8px', color: 'var(--text)' } }, h('b', {}, 'Your side: '), op.sideBrief[sideIdx]),
      h('div', { class: 'sides' }, factionBadge(myFac), h('span', { class: 'vs' }, 'VS'), factionBadge(theirFac)),
    );

    const modes = h('div', { class: 'modes', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '8px' } });
    for (const m of Object.values(MODES)) {
      const card = h('div', {
        class: `mode-card${m.id === mode.id ? ' on' : ''}`,
        onclick: () => {
          audio.play2d('ui_click', 0.4);
          this.set('mode', m.id);
          this.show('play');
          this.renderTop();
        },
      },
      h('div', { class: 'ic' }, m.icon),
      h('div', { class: 'nm' }, m.name),
      h('div', { class: 'ds' }, m.desc),
      m.id === 'tdm' ? h('span', { class: 'tag chip accent' }, 'Featured') : m.id === 'training' ? h('span', { class: 'tag chip ok' }, 'Warm-up') : m.xpMult > 1 ? h('span', { class: 'tag chip gold' }, `${Math.round((m.xpMult - 1) * 100)}% XP`) : null,
      );
      modes.appendChild(card);
    }

    const diffSeg = seg(DIFFICULTY_IDS.map((d) => [d, DIFFICULTIES[d].name]), st.difficulty, (v) => {
      this.set('difficulty', v);
      diffDesc.textContent = DIFFICULTIES[v as DifficultyId].desc;
    });
    const diffDesc = h('div', { class: 'muted', style: { fontSize: '12px' } }, DIFFICULTIES[st.difficulty as DifficultyId]?.desc ?? '');
    const botOpts: [string, string][] = [['-1', `Auto (${mode.defaultBots})`], ['1', '1'], ['3', '3'], ['5', '5'], ['7', '7'], ['9', '9'], ['11', '11']];
    const botSeg = seg(botOpts, String(st.bots), (v) => this.set('bots', Number(v)));
    const mixed = toggle(!!this.profile.settings.mixedBots, (v) => {
      this.profile.settings.mixedBots = v;
      saveProfile(this.profile);
    });

    const play = h('button', { class: 'btn primary big', onclick: () => this.startOffline() }, this.roam ? 'Explore island' : mode.id === 'training' ? 'Start training' : 'Deploy');
    const online = this.roam ? h('span', { class: 'muted', style: { fontSize: '12px' } }, 'Online: arena maps only for now') : h('button', { class: 'btn', onclick: () => this.onlineModal() }, 'Online match');
    const left = h('div', { class: 'col scroll', style: { minHeight: '0', paddingRight: '6px' } },
      opCard,
      h('h3', { style: { marginTop: '4px' } }, 'Mode'),
      modes,
      h('div', { class: 'row' }, h('span', { class: 'field-label' }, 'Bot skill'), diffSeg),
      diffDesc,
      h('div', { class: 'row' }, h('span', { class: 'field-label' }, 'Bots'), botSeg),
      h('div', { class: 'row' }, h('span', { class: 'field-label' }, 'Mixed skill'), mixed, h('span', { class: 'muted', style: { fontSize: '12px' } }, 'Bots spread one step around your pick')),
      h('div', { class: 'play-cta' }, play, online, h('span', { class: 'muted', style: { fontSize: '12px' } }, h('span', { class: 'kbd' }, 'Enter'), ' to deploy')),
    );

    const mapInfo = MAP_LIST.find((m) => m.id === this.mapId)!;
    const mapDef = getMap(this.mapId);
    // rasterised at the screen's pixel density (was 1x and looked soft on phones)
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const mm = renderMinimap(mapDef, Math.round(512 * dpr));
    const thumb = h('div', { class: 'thumb' });
    const tc = document.createElement('canvas');
    const TW = 520, TH = 150;
    tc.width = Math.round(TW * dpr);
    tc.height = Math.round(TH * dpr);
    const ctx = tc.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#07111b';
    ctx.fillRect(0, 0, TW, TH);
    // minimaps are long along x (bow / west yard on the left): draw as-is, centred
    const sc2 = Math.min((TW - 24) / mm.canvas.width, (TH - 20) / mm.canvas.height);
    const dw = mm.canvas.width * sc2, dh = mm.canvas.height * sc2, dx = (TW - dw) / 2, dy = (TH - dh) / 2;
    if (mapDef.terrain) {
      // terrain maps read north-up, like the printed map: objectives marked, only the city named
      ctx.save();
      ctx.translate(0, dy * 2 + dh);
      ctx.scale(1, -1);
      ctx.drawImage(mm.canvas, dx, dy, dw, dh);
      ctx.restore();
      const k = sc2 * mm.scale;
      const marked = { ...mapDef, pois: (mapDef.pois ?? []).filter((p) => p.objective || p.kind === 'city') };
      drawLabels(ctx, marked, (x) => dx + (x - mm.ox) * k, (z) => dy + dh - (z - mm.oz) * k, 300, (p) => p.kind === 'city');
    } else ctx.drawImage(mm.canvas, dx, dy, dw, dh);
    thumb.appendChild(tc);
    const variant = mapDef.variants[op.variant];
    const mapCard = h('div', { class: 'map-card' }, thumb, h('div', { class: 'info' },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, mapInfo.name), h('span', { class: 'chip' }, variant?.name ?? op.variant)),
      h('div', { class: 'muted', style: { fontSize: '12px', marginTop: '4px' } }, mapInfo.blurb ?? mapDef.lore),
    ));
    const more = h('div', { class: 'map-pick' }, ...MAP_LIST.map((m) => m.available
      ? h('button', {
        class: `map-chip${m.id === this.mapId ? ' on' : ''}`,
        title: m.subtitle,
        onclick: () => {
          if (m.id === this.mapId) return;
          audio.play2d('ui_click', 0.4);
          this.set('map', m.id);
          this.show('play');
          this.renderTop();
        },
      }, h('b', {}, m.name), h('span', {}, m.large ? 'Free roam preview · no bots' : m.subtitle))
      : h('span', { class: 'map-chip locked', title: m.subtitle }, h('b', {}, m.name), h('span', {}, 'Planned'))));

    const daily = h('div', { class: 'daily-strip' }, h('h3', {}, 'Daily challenges'));
    for (const c of this.profile.challenges.filter((x) => x.kind === 'daily')) daily.appendChild(chRow(c));
    const opCh = this.profile.challenges.find((x) => x.kind === 'operation' && x.weapon === op.id);
    if (opCh) {
      daily.appendChild(h('h3', { style: { marginTop: '8px' } }, 'Operation challenge'));
      daily.appendChild(chRow(opCh));
    }
    const right = h('div', { class: 'col scroll', style: { minHeight: '0' } }, mapCard, more, daily, this.tipBox());
    s.classList.add('play-screen');
    s.append(h('h2', {}, 'Deploy'), h('div', { class: 'sub' }, 'Offline matches run entirely in your browser — bots, progression and unlocks included.'), h('div', { class: 'play-grid' }, left, right));
  }

  private tipBox(): HTMLElement {
    const tips = [
      'Slide out of a sprint (crouch while sprinting) to drop under fire and keep your speed.',
      'Walk up to a ledge and press jump to mantle — the container stacks are climbable.',
      'Suppressed weapons keep you off the enemy minimap when you fire.',
      'Every death shows who got you and from where — use the Payback tag to settle the score.',
      'Bots hear footsteps too. Crouch-walking is silent.',
      'Weapon mastery unlocks attachments and camos. Play the guns you like — everything is earned in-game.',
      'Below deck the cargo hold is dry-ish, dark and loud. Great for shotguns.',
    ];
    const t = tips[Math.floor(Date.now() / 60000) % tips.length]!;
    return h('div', { class: 'shop-note' }, h('b', {}, 'Field note — '), t);
  }

  private startOffline(): void {
    audio.play2d('ui_confirm', 0.6);
    this.cb.play({ map: this.mapId, mode: this.playMode, difficulty: this.settings.difficulty as DifficultyId, bots: this.roam ? 0 : this.settings.bots, mixed: !!this.profile.settings.mixedBots, online: null });
  }

  private onlineModal(): void {
    const input = h('input', { type: 'text', value: this.settings.serverUrl || defaultServer(), placeholder: 'ws://localhost:2567', style: { width: '100%' } }) as HTMLInputElement;
    const m = modal('Online match', [
      h('div', { class: 'muted', style: { fontSize: '13px', lineHeight: '1.5' } }, 'Connect to a FRONTLINE dedicated server (Colyseus, server-authoritative). Run one locally with ', h('span', { class: 'kbd' }, 'npm run server'), ' and connect to ws://localhost:2567. Empty slots are filled with bots.'),
      input,
      h('div', { class: 'muted', style: { fontSize: '12px' } }, `Mode: ${MODES[this.settings.mode as ModeId]?.name ?? 'TDM'} · Map: ${MAP_LIST.find((m) => m.id === this.mapId)?.name ?? ''} · up to 8 players`),
    ], [
      ['Cancel', () => true],
      ['Connect', () => {
        const url = input.value.trim();
        if (!/^wss?:\/\//.test(url)) {
          toast('Server address must start with ws:// or wss://');
          return false;
        }
        this.set('serverUrl', url);
        this.cb.play({ map: this.mapId, mode: (this.settings.mode as ModeId) ?? 'tdm', difficulty: this.settings.difficulty as DifficultyId, bots: this.settings.bots, mixed: false, online: url });
        return true;
      }, true],
    ]);
    this.root.appendChild(m);
    input.focus();
  }

  private welcome(): void {
    const name = h('input', { type: 'text', value: this.profile.name, maxlength: '16', style: { width: '100%' } }) as HTMLInputElement;
    const touch = matchMedia('(pointer: coarse)').matches;
    const m = modal('Welcome aboard, Operator', [
      h('div', { class: 'muted', style: { fontSize: '13px', lineHeight: '1.6' } }, 'PROJECT: FRONTLINE is a fast, fair, competitive shooter set in the fictional harbour city of Port Meridian. Everything you unlock is earned by playing — no pay-to-win, ever.'),
      h('div', { class: 'field-label' }, 'Callsign'),
      name,
      touch
        ? h('div', { class: 'muted', style: { fontSize: '12px', lineHeight: '1.6' } }, 'Touch: left thumb moves (push to the edge to sprint), right thumb looks. Buttons on the right fire, aim, jump, crouch and reload.')
        : h('div', { style: { fontSize: '12px', lineHeight: '2', color: 'var(--text-dim)' } },
          h('span', { class: 'kbd' }, 'WASD'), ' move · ', h('span', { class: 'kbd' }, 'Shift'), ' sprint · ', h('span', { class: 'kbd' }, 'Space'), ' jump/mantle · ', h('span', { class: 'kbd' }, 'C'), ' crouch / slide', h('br'),
          h('span', { class: 'kbd' }, 'LMB'), ' fire · ', h('span', { class: 'kbd' }, 'RMB'), ' aim · ', h('span', { class: 'kbd' }, 'R'), ' reload · ', h('span', { class: 'kbd' }, '1/2/Q'), ' swap · ', h('span', { class: 'kbd' }, 'V'), ' camera · ', h('span', { class: 'kbd' }, 'Tab'), ' scores'),
      h('div', { class: 'muted', style: { fontSize: '12px' } }, 'Tip: start with Bot Training on Recruit to get a feel for the guns.'),
    ], [
      ['Go to training', () => {
        this.finishWelcome(name.value);
        this.set('mode', 'training');
        this.set('difficulty', 'recruit');
        this.show('play');
        return true;
      }],
      ['Let\'s go', () => {
        this.finishWelcome(name.value);
        return true;
      }, true],
    ]);
    this.root.appendChild(m);
  }

  private finishWelcome(name: string): void {
    const n = name.trim().replace(/[^\w .\-]/g, '').slice(0, 16);
    if (n) this.profile.name = n;
    this.profile.tutorialDone = true;
    saveProfile(this.profile);
    this.renderTop();
  }

  // ------------------------------------------------------------------ gunsmith
  private loadoutScreen(s: HTMLElement): void {
    const p = this.profile;
    const ids = this.wpnFilter === 'primary' ? PRIMARY_IDS : SECONDARY_IDS;
    if (!ids.includes(this.selWeapon)) this.selWeapon = ids.includes(p.primary) ? p.primary : ids.includes(p.secondary) ? p.secondary : ids[0]!;
    const wid = this.selWeapon;
    const def = WEAPONS[wid]!;
    const lo = (p.loadouts[wid] ??= {});
    this.scene3d.inspectWeapon = { id: wid, loadout: lo as Record<string, string> };
    const vm = this.stage.viewmodel;
    vm.setCamo(this.stage.camo(p.camos[wid]));
    vm.setWeapon(wid, lo, applyAttachments(def, lo));
    this.scene3d.setHeroWeapon(this.wpnFilter === 'primary' ? wid : p.primary);

    // left: weapon list
    const list = h('div', { class: 'wlist' });
    const filter = seg([['primary', 'Primary'], ['secondary', 'Secondary']], this.wpnFilter, (v) => {
      this.wpnFilter = v as 'primary' | 'secondary';
      this.show('loadout');
    });
    for (const id of ids) {
      const w = WEAPONS[id]!;
      const unlocked = isWeaponUnlocked(p, id);
      const m = p.mastery[id] ?? { level: 1, xp: 0, kills: 0 };
      const equipped = p.primary === id || p.secondary === id;
      list.appendChild(h('div', {
        class: `wl-card${id === wid ? ' on' : ''}${unlocked ? '' : ' locked'}`,
        onclick: () => {
          audio.play2d('ui_click', 0.35);
          this.selWeapon = id;
          if (unlocked) {
            if (SECONDARY_IDS.includes(id)) p.secondary = id;
            else p.primary = id;
            saveProfile(p);
            audio.play2d('magin', 0.35);
          }
          this.show('loadout');
        },
      },
      h('div', { class: 'wn' }, `${w.name} `, h('span', { class: 'muted', style: { fontWeight: '600' } }, w.nickname), equipped ? h('span', { class: 'chip accent', style: { marginLeft: '6px', padding: '0 6px' } }, 'equipped') : null),
      h('div', { class: 'wc' }, `${w.class} · ${w.manufacturer}`),
      h('div', { class: 'wm' }, unlocked ? `M${m.level}` : `LV ${w.unlockLevel}`),
      ));
    }

    // centre: stats under the 3D weapon
    const mod = applyAttachments(def, lo);
    const stats = h('div', { class: 'panel', style: { padding: '14px', marginTop: 'auto' } },
      h('div', { class: 'row', style: { justifyContent: 'space-between', marginBottom: '6px' } },
        h('div', {}, h('div', { style: { fontWeight: '800', fontSize: '20px', letterSpacing: '.06em' } }, `${def.name} “${def.nickname}”`), h('div', { class: 'muted', style: { fontSize: '12px' } }, def.lore)),
      ),
      statBar('Damage', def.ui.damage, 0),
      statBar('Fire rate', def.ui.fireRate, 0),
      statBar('Range', def.ui.range, Math.sign(mod.damage.rangeEnd - def.damage.rangeEnd)),
      statBar('Accuracy', def.ui.accuracy, Math.sign(def.spread.hip - mod.spread.hip)),
      statBar('Mobility', def.ui.mobility, Math.sign(def.adsTime - mod.adsTime) || Math.sign(mod.moveSpeedMult - def.moveSpeedMult)),
      statBar('Control', def.ui.control, Math.sign(def.recoil.vertical - mod.recoil.vertical)),
      h('div', { class: 'row', style: { marginTop: '8px', gap: '6px' } },
        h('span', { class: 'chip' }, `${mod.rpm} RPM`),
        h('span', { class: 'chip' }, `Mag ${mod.magSize}`),
        h('span', { class: 'chip' }, `TTK 10m ${Math.round(ttkMs(mod, 10))} ms`),
        h('span', { class: 'chip' }, `TTK 35m ${Math.round(ttkMs(mod, 35))} ms`),
        h('span', { class: 'chip' }, `ADS ${Math.round(mod.adsTime * 1000)} ms`),
      ),
    );
    const centre = h('div', { class: 'col', style: { minHeight: '0', justifyContent: 'flex-end' } }, stats);

    // right: attachments + camos + mastery
    const m = p.mastery[wid] ?? { level: 1, xp: 0, kills: 0 };
    const right = h('div', { class: 'col scroll', style: { minHeight: '0' } });
    right.appendChild(h('div', { class: 'panel', style: { padding: '12px' } },
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, `Mastery ${m.level}`), h('span', { class: 'muted', style: { fontSize: '12px' } }, m.level >= MAX_MASTERY ? 'MAX' : `${m.xp} / ${masteryXpForLevel(m.level)}`)),
      h('div', { class: 'bar teal', style: { marginTop: '6px' } }, h('i', { style: { width: `${m.level >= MAX_MASTERY ? 100 : (m.xp / masteryXpForLevel(m.level)) * 100}%` } })),
      h('div', { class: 'muted', style: { fontSize: '11px', marginTop: '6px' } }, `${m.kills} kills · next unlock: ${nextMasteryUnlock(wid, m.level)}`),
    ));
    const slots = h('div', { class: 'slots', style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
    for (const slot of def.slots) {
      const opts = h('div', { class: 'opts' });
      const none = h('span', { class: `att${!lo[slot] ? ' on' : ''}`, onclick: () => this.setAtt(wid, slot, undefined) }, 'None');
      opts.appendChild(none);
      for (const a of Object.values(ATTACHMENTS)) {
        if (a.slot !== slot || !a.classes.includes(def.class)) continue;
        const ok = isAttachmentUnlocked(p, wid, a.id);
        opts.appendChild(h('span', {
          class: `att${lo[slot] === a.id ? ' on' : ''}${ok ? '' : ' locked'}`,
          title: ok ? a.desc : `${a.desc} — unlocks at mastery ${a.mastery}`,
          onclick: () => {
            if (!ok) {
              audio.play2d('denied', 0.4);
              toast(`${a.name} unlocks at ${def.name} mastery ${a.mastery}`);
              return;
            }
            this.setAtt(wid, slot, a.id);
          },
        }, a.name));
      }
      slots.appendChild(h('div', { class: 'slot' }, h('div', { class: 'sn' }, SLOT_NAMES[slot]), opts));
    }
    right.append(h('h3', { style: { margin: '4px 0 0' } }, 'Attachments'), slots);
    const camos = h('div', { class: 'camos' });
    const camoList = COSMETICS.filter((c) => c.kind === 'camo');
    camos.appendChild(h('div', { class: `camo${!p.camos[wid] ? ' on' : ''}`, title: 'Factory finish', style: { background: '#2a2d31' }, onclick: () => this.setCamo(wid, null) }));
    for (const c of camoList) {
      const owned = isCosmeticOwned(p, c.id, wid);
      camos.appendChild(h('div', {
        class: `camo${p.camos[wid] === c.id ? ' on' : ''}${owned ? '' : ' locked'}`,
        title: `${c.name}${owned ? '' : c.unlock?.mastery ? ` — mastery ${c.unlock.mastery}` : ` — ${c.price} credits in the Armory`}`,
        style: { background: camoCss(c) },
        onclick: () => {
          if (!owned) {
            audio.play2d('denied', 0.4);
            toast(c.unlock?.mastery ? `${c.name}: reach ${def.name} mastery ${c.unlock.mastery}` : `${c.name}: available in the Armory`);
            return;
          }
          this.setCamo(wid, c.id);
        },
      }, owned ? null : h('span', { class: 'lk' }, '🔒')));
    }
    right.append(h('h3', { style: { margin: '6px 0 0' } }, 'Camo'), camos);

    // field kit: grenades, medicine and plates every spawn starts with
    const kits = h('div', { class: 'kits' });
    for (const id of KIT_IDS) {
      const k = KITS[id];
      kits.appendChild(h('button', {
        class: `kit${p.kit === id ? ' on' : ''}`,
        'aria-pressed': String(p.kit === id),
        onclick: () => {
          p.kit = id;
          saveProfile(p);
          audio.play2d('pouch', 0.6, 1, 'ui');
          this.show('loadout');
        },
      },
      h('b', {}, k.name), h('span', { class: 'kd' }, k.desc),
      h('span', { class: 'ki' }, ...(Object.entries(k.items) as [GearId, number][]).map(([g, n]) => h('span', { title: g === 'plate' ? PLATE.name : g in THROWS ? THROWS[g as 'frag'].name : MEDS[g as 'bandage'].name }, icon(itemIcon(g as 'frag')), String(n))))));
    }
    list.append(h('h3', { style: { margin: '12px 0 6px' } }, 'Field kit'), kits);

    s.append(
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h2', {}, 'Gunsmith'), filter),
      h('div', { class: 'loadout-grid' }, h('div', { class: 'col scroll', style: { minHeight: '0' } }, list), centre, right),
    );
  }

  private setAtt(wid: string, slot: AttachmentSlot, id: string | undefined): void {
    const lo = (this.profile.loadouts[wid] ??= {});
    if (id) lo[slot] = id;
    else delete lo[slot];
    saveProfile(this.profile);
    audio.play2d(slot === 'magazine' ? 'magin' : 'bolt', 0.4);
    this.show('loadout');
  }

  private setCamo(wid: string, id: string | null): void {
    if (id) this.profile.camos[wid] = id;
    else delete this.profile.camos[wid];
    saveProfile(this.profile);
    audio.play2d('ui_confirm', 0.4);
    this.show('loadout');
  }

  // ------------------------------------------------------------------ operators
  private operatorScreen(s: HTMLElement): void {
    const p = this.profile;
    const sc = selectScenario(this.mapId, this.playMode);
    let sel = (p.settings.viewFaction as string) ?? sc.teamFactions[0];
    if (!FACTIONS[sel]) sel = sc.teamFactions[0];
    const f = FACTIONS[sel]!;
    this.scene3d.setFaction(p, sel);
    const list = h('div', { class: 'wlist' });
    for (const fac of Object.values(FACTIONS)) {
      const rep = p.reputation[fac.id] ?? { level: 1, xp: 0 };
      list.appendChild(h('div', {
        class: `wl-card${fac.id === sel ? ' on' : ''}`,
        onclick: () => {
          p.settings.viewFaction = fac.id;
          saveProfile(p);
          audio.play2d('ui_click', 0.35);
          this.show('operator');
        },
      }, h('div', { class: 'wn' }, factionBadge(fac, false), ' ', fac.short), h('div', { class: 'wc' }, fac.kind), h('div', { class: 'wm' }, `REP ${rep.level}`)));
    }
    const lookKey = `look.${sel}`;
    const look = Number(p.settings[lookKey] ?? 0) | 0;
    const looks = seg([['0', 'Look I'], ['1', 'Look II'], ['2', 'Look III']], String(look), (v) => {
      p.settings[lookKey] = Number(v);
      saveProfile(p);
      this.scene3d.setFaction(p, sel);
    });
    const rep = p.reputation[sel] ?? { level: 1, xp: 0 };
    const inOp = sc.teamFactions.includes(sel);
    const info = h('div', { class: 'panel', style: { padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' } },
      h('div', { class: 'row' }, factionBadge(f), inOp ? h('span', { class: 'chip accent' }, 'In this week\'s operation') : null),
      h('div', { style: { fontWeight: '800', fontSize: '18px' } }, f.name),
      h('div', { style: { fontStyle: 'italic', color: f.colors.accent } }, `“${f.motto}”`),
      h('div', { class: 'muted', style: { fontSize: '13px', lineHeight: '1.55' } }, f.lore),
      h('div', { style: { fontSize: '12px' } }, h('b', {}, 'Specialty: '), f.specialty),
      h('div', { class: 'row' }, h('span', { class: 'field-label' }, 'Appearance'), looks),
      h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('b', {}, `Reputation ${rep.level}`), h('span', { class: 'muted', style: { fontSize: '12px' } }, `${rep.xp} / ${repXpForLevel(rep.level)}`)),
      h('div', { class: 'bar blue' }, h('i', { style: { width: `${(rep.xp / repXpForLevel(rep.level)) * 100}%` } })),
      h('div', { class: 'muted', style: { fontSize: '11px' } }, 'Your side in a match is set by the running operation. Appearance is remembered per faction. Reputation grows whenever you fight for a faction.'),
    );
    s.append(h('h2', {}, 'Operators'), h('div', { class: 'loadout-grid' }, h('div', { class: 'col scroll', style: { minHeight: '0' } }, list), h('div', {}), h('div', { class: 'col scroll', style: { minHeight: '0' } }, info)));
  }

  // ------------------------------------------------------------------ challenges
  private challengeScreen(s: HTMLElement): void {
    const p = this.profile;
    const now = new Date();
    const tomorrow = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    const left = (tomorrow.getTime() - now.getTime()) / 1000;
    const groups: [string, string, typeof p.challenges][] = [
      ['Daily', `Resets in ${Math.floor(left / 3600)}h ${Math.floor((left % 3600) / 60)}m`, p.challenges.filter((c) => c.kind === 'daily')],
      ['Weekly', 'Resets Monday 00:00 UTC', p.challenges.filter((c) => c.kind === 'weekly')],
      ['Operations', 'Tied to the operation rotation', p.challenges.filter((c) => c.kind === 'operation')],
      ['Career', 'Permanent milestones', p.challenges.filter((c) => c.kind === 'career')],
    ];
    const wrap = h('div', { class: 'scroll', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px', minHeight: '0', alignContent: 'start' } });
    for (const [title, sub, list] of groups) {
      const col = h('div', { class: 'col panel', style: { padding: '14px', gap: '8px' } }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h3', { style: { margin: '0' } }, title), h('span', { class: 'muted', style: { fontSize: '11px' } }, sub)));
      for (const c of list) col.appendChild(chRow(c));
      wrap.appendChild(col);
    }
    s.append(h('h2', {}, 'Challenges'), h('div', { class: 'sub' }, 'Progress counts in every mode, including bot matches. Rewards are credits and XP — never randomised.'), wrap);
  }

  // ------------------------------------------------------------------ shop
  private shopScreen(s: HTMLElement): void {
    const p = this.profile;
    const grid = h('div', { class: 'shop-grid scroll', style: { minHeight: '0', alignContent: 'start' } });
    const items = COSMETICS.filter((c) => c.price > 0 || c.unlock?.level);
    for (const c of items) {
      const owned = isCosmeticOwned(p, c.id);
      const equipped = p.equippedCard === c.id || p.equippedTitle === c.id;
      let action: HTMLElement;
      if (owned) {
        if (c.kind === 'card' || c.kind === 'title') {
          action = h('button', {
            class: `btn small${equipped ? ' primary' : ''}`,
            onclick: () => {
              if (c.kind === 'card') p.equippedCard = c.id;
              else p.equippedTitle = c.id;
              saveProfile(p);
              audio.play2d('ui_confirm', 0.4);
              this.renderTop();
              this.show('shop');
            },
          }, equipped ? 'Equipped' : 'Equip');
        } else action = h('span', { class: 'chip ok' }, c.kind === 'camo' ? 'Owned · Gunsmith' : 'Owned');
      } else if (c.price > 0) {
        action = h('button', {
          class: 'btn small',
          disabled: p.credits < c.price ? 'true' : undefined,
          onclick: () => {
            const m = modal(`Buy ${c.name}?`, [h('div', { class: 'muted' }, `${c.price.toLocaleString()} credits. Cosmetic only — no gameplay advantage.`)], [
              ['Cancel', () => true],
              ['Buy', () => {
                const r = buyCosmetic(p, c.id);
                if (r.ok) {
                  saveProfile(p);
                  audio.play2d('medal2', 0.6);
                  toast(`${c.name} added to your collection`, 'gold');
                } else toast(r.reason ?? 'Not possible');
                this.renderTop();
                this.show('shop');
                return true;
              }, true],
            ]);
            this.root.appendChild(m);
          },
        }, h('i', { class: 'coin', style: { display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%', background: 'var(--gold)', marginRight: '6px' } }), c.price.toLocaleString());
      } else action = h('span', { class: 'chip' }, `Level ${c.unlock?.level}`);
      grid.appendChild(h('div', { class: 'shop-item' },
        h('div', { class: 'sw', style: { background: swatchCss(c) } }, c.kind === 'title' ? h('div', { style: { position: 'absolute', inset: '0', display: 'grid', placeItems: 'center', fontWeight: '800', letterSpacing: '.08em' } }, c.name) : null),
        h('div', { class: 'bd' },
          h('div', { class: 'nm' }, c.name),
          h('div', { class: `rarity-${c.rarity}`, style: { fontSize: '11px', letterSpacing: '.12em', textTransform: 'uppercase' } }, `${c.rarity} ${c.kind}`),
          h('div', { class: 'ft' }, action),
        ),
      ));
    }
    s.append(
      h('h2', {}, 'Armory'),
      h('div', { class: 'shop-note' }, 'Everything here is cosmetic and bought with credits you earn by playing. No real money, no loot boxes, no random drops, no stat boosts. Mastery camos can only be earned.'),
      grid,
    );
  }

  // ------------------------------------------------------------------ career
  private careerScreen(s: HTMLElement): void {
    const p = this.profile;
    const st = p.stats;
    const kd = st.deaths ? (st.kills / st.deaths).toFixed(2) : st.kills.toFixed(2);
    const tiles = h('div', { class: 'career-grid' },
      tile(String(p.level), 'Level'),
      tile(p.totalXp.toLocaleString(), 'Total XP'),
      tile(String(st.matches), 'Matches'),
      tile(st.matches ? `${Math.round((st.wins / st.matches) * 100)}%` : '—', 'Win rate'),
      tile(String(st.kills), 'Kills'),
      tile(kd, 'K/D'),
      tile(st.kills ? `${Math.round((st.headshots / st.kills) * 100)}%` : '—', 'Headshot %'),
      tile(String(st.bestStreak), 'Best streak'),
      tile(st.longest ? `${Math.round(st.longest)} m` : '—', 'Longest kill'),
      tile(fmtTime(st.playTime).replace(/^(\d+):/, '$1m ') + 's', 'Time played'),
    );
    const mastery = h('div', { class: 'panel', style: { padding: '14px' } }, h('h3', {}, 'Weapon mastery'));
    for (const id of [...PRIMARY_IDS, ...SECONDARY_IDS]) {
      const w = WEAPONS[id]!;
      const m = p.mastery[id] ?? { level: 1, xp: 0, kills: 0 };
      mastery.appendChild(h('div', { class: 'mastery-row' }, h('span', {}, h('b', {}, w.name), ' ', h('span', { class: 'muted' }, w.nickname)), h('div', { class: 'bar teal' }, h('i', { style: { width: `${m.level >= MAX_MASTERY ? 100 : (m.xp / masteryXpForLevel(m.level)) * 100}%` } })), h('span', { class: 'chip' }, `M${m.level}`)));
    }
    const reps = h('div', { class: 'panel', style: { padding: '14px' } }, h('h3', {}, 'Faction reputation'));
    for (const f of Object.values(FACTIONS)) {
      const r = p.reputation[f.id] ?? { level: 1, xp: 0 };
      reps.appendChild(h('div', { class: 'rep-row' }, factionBadge(f, false), h('div', {}, h('div', { style: { fontSize: '12px', marginBottom: '4px' } }, f.short), h('div', { class: 'bar blue' }, h('i', { style: { width: `${(r.xp / repXpForLevel(r.level)) * 100}%` } }))), h('span', { class: 'chip' }, `REP ${r.level}`)));
    }
    const medals = h('div', { class: 'panel', style: { padding: '14px' } }, h('h3', {}, 'Medal case'));
    const mg = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(64px, 1fr))', gap: '8px' } });
    for (const m of Object.values(MEDALS)) {
      const n = st.medals[m.id] ?? 0;
      mg.appendChild(h('div', { title: `${m.name} — ${m.desc}`, style: { textAlign: 'center', opacity: n ? '1' : '.28', fontSize: '10px' } }, h('div', { html: medalSvg(m.id, m.tier, 40) }), h('div', {}, n ? `×${n}` : m.name)));
    }
    medals.appendChild(mg);
    const hist = h('div', { class: 'panel', style: { padding: '14px' } }, h('h3', {}, 'Recent matches'));
    if (!p.history.length) hist.appendChild(h('div', { class: 'muted', style: { fontSize: '13px' } }, 'No matches yet — your story starts with the first deploy.'));
    for (const m of p.history.slice(0, 12)) {
      hist.appendChild(h('div', { class: 'xprow', style: { gridTemplateColumns: '70px 1fr auto' } },
        h('span', { style: { color: m.result === 'win' ? 'var(--ok)' : m.result === 'draw' ? 'var(--warn)' : 'var(--text-dim)', fontWeight: '700' } }, m.result.toUpperCase()),
        h('span', {}, `${MODES[m.mode as ModeId]?.short ?? m.mode} · ${m.kills}/${m.deaths}`),
        h('b', {}, `+${m.xp} XP`),
      ));
    }
    s.append(h('h2', {}, 'Career'), h('div', { class: 'col scroll', style: { minHeight: '0' } }, tiles, h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' } }, mastery, reps, medals, hist)));
  }

  // ------------------------------------------------------------------ settings
  private settingsScreen(s: HTMLElement): void {
    const tabs: [string, string][] = [['gameplay', 'Gameplay'], ['controls', 'Controls'], ['graphics', 'Graphics'], ['hud', 'HUD'], ['audio', 'Audio'], ['access', 'Accessibility'], ['data', 'Profile & data'], ['credits', 'Credits']];
    const tabEl = h('div', { class: 'settings-tabs' });
    for (const [id, label] of tabs) tabEl.appendChild(h('button', { class: id === this.settingsTab ? 'on' : '', onclick: () => { this.settingsTab = id; this.show('settings'); } }, label));
    const rows = h('div', { class: 'scroll', style: { minHeight: '0' } });
    buildSettingsRows(rows, this.settingsTab, this.settings, (k, v) => this.set(k, v), {
      reset: () => {
        const m = modal('Reset profile?', [h('div', { class: 'muted' }, 'This wipes level, unlocks, credits and stats stored in this browser. It cannot be undone.')], [
          ['Cancel', () => true],
          ['Reset', () => {
            const p = resetProfile();
            this.cb.profileReplaced(p);
            toast('Profile reset');
            return true;
          }, true],
        ]);
        this.root.appendChild(m);
      },
      exportProfile: () => {
        const blob = new Blob([JSON.stringify(this.profile, null, 2)], { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: 'frontline-profile.json' });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
      profile: this.profile,
      stage: this.stage,
    });
    s.append(h('h2', {}, 'Settings'), h('div', { class: 'settings-wrap' }, tabEl, rows));
  }

  private set<K extends keyof Settings>(k: K, v: Settings[K]): void {
    this.settings[k] = v;
    saveSettings(this.settings);
    this.cb.settingsChanged(this.settings, k);
  }

  dispose(): void {
    this.el.remove();
  }
}

// ==================================================================== shared builders

export function buildSettingsRows(
  rows: HTMLElement,
  tab: string,
  st: Settings,
  set: <K extends keyof Settings>(k: K, v: Settings[K]) => void,
  extra: { reset?: () => void; exportProfile?: () => void; profile?: Profile; stage?: Stage } = {},
): void {
  const slider = (k: keyof Settings, label: string, desc: string, min: number, max: number, step: number, fmt: (v: number) => string) => {
    const out = h('output', {}, fmt(st[k] as number));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(st[k]) }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = fmt(Number(r.value));
      set(k, Number(r.value) as never);
    });
    rows.appendChild(setRow(label, desc, r, out));
  };
  const tog = (k: keyof Settings, label: string, desc: string) => rows.appendChild(setRow(label, desc, toggle(!!st[k], (v) => set(k, v as never))));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  switch (tab) {
    case 'gameplay': {
      const name = h('input', { type: 'text', value: extra.profile?.name ?? '', maxlength: '16' }) as HTMLInputElement;
      name.addEventListener('change', () => {
        if (!extra.profile) return;
        const n = name.value.trim().replace(/[^\w .\-]/g, '').slice(0, 16);
        if (n) {
          extra.profile.name = n;
          saveProfile(extra.profile);
        }
      });
      if (extra.profile) rows.appendChild(setRow('Callsign', 'Shown on scoreboards and killfeeds.', name));
      slider('fov', 'Field of view', 'Horizontal FOV in first person.', 70, 110, 1, (v) => `${v}°`);
      rows.appendChild(setRow('Default camera', 'Ranked playlists force first person.', seg([['fpp', 'First person'], ['tpp', 'Third person']], st.perspective, (v) => set('perspective', v as 'fpp' | 'tpp'))));
      tog('tutorialHints', 'Hints', 'Contextual tips on the death screen and in menus.');
      break;
    }
    case 'controls':
      buildControlsRows(rows, st, set);
      break;
    case 'graphics': {
      const q = seg([['auto', 'Auto'], ...QUALITY_IDS.map((id) => [id, QUALITY[id].label] as [string, string])], st.quality, (v) => set('quality', v as QualityId | 'auto'));
      q.classList.add('grid');
      const cur = extra.stage?.renderer.quality;
      const row = setRow('Quality preset', `Auto picks a preset for your device${cur ? ` (now: ${cur.label} — ${cur.blurb})` : ''}. Resolution adapts to hold the frame rate but never drops below each preset's sharpness floor.`, q);
      row.classList.add('stack');
      rows.appendChild(row);
      slider('renderScale', 'Resolution scale', 'Multiplies the preset\'s pixel budget. 100% is recommended; the sharpness floor always applies.', 0.75, 1.5, 0.05, pct);
      tog('showFps', 'Render & performance overlay', 'Render resolution, DPR, scaling, FPS, frame time, draw calls, triangles, texture memory. Also F3.');
      const dev = extra.stage?.renderer.device;
      if (dev) rows.appendChild(setRow('Device', `${dev.renderer || 'unknown GPU'}${dev.software ? ' (software renderer — expect low performance)' : ''}`, h('span', { class: 'chip' }, 'WebGL2')));
      rows.appendChild(setRow('Graphics API', 'WebGPU support is planned; this build renders with WebGL2 everywhere.', h('span', { class: 'chip' }, 'WebGL2')));
      break;
    }
    case 'hud':
      buildHudRows(rows, st, set);
      break;
    case 'audio':
      slider('master', 'Master volume', '', 0, 1, 0.01, pct);
      slider('sfx', 'Effects', 'Weapons, footsteps, impacts.', 0, 1, 0.01, pct);
      slider('music', 'Music', 'Generative score, follows the action.', 0, 1, 0.01, pct);
      slider('voice', 'Voice & radio', 'Callouts and announcer.', 0, 1, 0.01, pct);
      break;
    case 'credits':
      rows.appendChild(h('div', { class: 'credits' },
        h('p', { class: 'muted' }, 'PROJECT: FRONTLINE is built with free assets. Everything not listed here (maps, textures, audio, music, other models) is original work generated by the project\'s own tools.'),
        ...CREDITS.map((c) => h('div', { class: 'credit' },
          h('b', {}, c.title), ' by ', h('span', {}, c.author), ' · ',
          h('a', { href: LICENSE_URL[c.license], target: '_blank', rel: 'noopener' }, c.license), ' · ',
          h('a', { href: c.url, target: '_blank', rel: 'noopener' }, 'source'),
          h('div', { class: 'muted' }, `Used for: ${c.use}. Changes: ${c.changes}`),
        )),
        libraryCredits(),
        h('p', { class: 'muted' }, 'Engine: Babylon.js (Apache-2.0), Havok physics (MIT), Colyseus (MIT). Full lists: content/ASSET_LICENSES.md and documentation/ASSET_LICENSE_MANIFEST.md in the repository.'),
      ));
      break;
    case 'access':
      tog('colorblind', 'Colour-blind palette', 'Enemy markers become orange instead of red.');
      buildMotionRows(rows, st, set);
      break;
    case 'data':
      rows.appendChild(setRow('Export profile', 'Download your local progress as JSON.', h('button', { class: 'btn small', onclick: () => extra.exportProfile?.() }, 'Export')));
      rows.appendChild(setRow('Reset profile', 'Start over from level 1.', h('button', { class: 'btn small', onclick: () => extra.reset?.() }, 'Reset')));
      rows.appendChild(h('div', { class: 'shop-note', style: { marginTop: '14px' } }, 'Offline progress lives only in this browser (localStorage). Online accounts and cloud saves are planned; see docs/SECURITY.md for the authentication design.'));
      break;
  }
}

/** HUD: sizes and opacities, map behaviour, hit feedback. */
function buildHudRows(rows: HTMLElement, st: Settings, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void): void {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const put = <K extends keyof HudPrefs>(k: K, v: HudPrefs[K]) => set('hud', { ...st.hud, [k]: v });
  const slide = (label: string, desc: string, min: number, max: number, step: number, get: () => number, on: (v: number) => void) => {
    const out = h('output', {}, pct(get()));
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), value: String(get()), 'aria-label': label }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = pct(Number(r.value));
      on(Number(r.value));
    });
    rows.appendChild(setRow(label, desc, r, out));
  };
  slide('HUD size', 'Everything except the touch buttons, which have their own size.', 0.75, 1.3, 0.05, () => st.hudScale, (v) => set('hudScale', v));
  const c = h('input', { type: 'color', value: st.crosshair, 'aria-label': 'Crosshair colour' }) as HTMLInputElement;
  c.addEventListener('input', () => set('crosshair', c.value));
  rows.appendChild(setRow('Crosshair colour', '', c));
  rows.appendChild(h('h3', {}, 'Minimap'));
  slide('Size', '', 0.7, 1.5, 0.05, () => st.hud.mapSize, (v) => put('mapSize', v));
  slide('Opacity', '', 0.3, 1, 0.05, () => st.hud.mapOpacity, (v) => put('mapOpacity', v));
  slide('Range', 'How much of the surroundings it shows.', 0.6, 1.8, 0.05, () => st.hud.mapZoom, (v) => put('mapZoom', v));
  rows.appendChild(setRow('Turns with you', 'Off: north always stays up.', toggle(st.hud.mapRotate, (v) => put('mapRotate', v))));
  rows.appendChild(setRow('Compass', 'Bearings and objectives above the score.', seg([['auto', 'Large maps'], ['on', 'Always'], ['off', 'Off']], st.hud.compass, (v) => put('compass', v as HudPrefs['compass']))));
  rows.appendChild(h('h3', {}, 'Hit feedback'));
  rows.appendChild(setRow('Hit marker', 'Hits, headshots, armour and kills each have their own mark.', seg([['all', 'All hits'], ['kills', 'Kills only'], ['off', 'Off']], st.hud.marker, (v) => put('marker', v as HudPrefs['marker']))));
  slide('Hit marker sound', '', 0, 1, 0.05, () => st.hud.markerSound, (v) => put('markerSound', v));
  slide('Damage direction', 'Strength of the arcs that point to whoever hit you.', 0, 1, 0.05, () => st.hud.damage, (v) => put('damage', v));
}

/** Attributions of the model library. The list is long, so it loads when the page is opened. */
function libraryCredits(): HTMLElement {
  const list = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  import('../content/libCredits.json')
    .then((m) => {
      const by = LICENSE_URL['CC BY 4.0'];
      list.replaceChildren(
        ...(m.default as [string, string, string][]).map(([title, author, url]) =>
          h('div', { class: 'credit' }, h('b', {}, title), ' by ', h('span', {}, author), ' · ', h('a', { href: by, target: '_blank', rel: 'noopener' }, 'CC BY 4.0'), ' · ', h('a', { href: url, target: '_blank', rel: 'noopener' }, 'source')),
        ),
      );
    })
    .catch(() => list.replaceChildren(h('p', { class: 'muted' }, 'The list could not be loaded. It is also in documentation/ASSET_LICENSE_MANIFEST.md.')));
  return h('div', {},
    h('h3', {}, 'Model library'),
    h('p', { class: 'muted' }, 'Furniture, vehicles, tools, plants and equipment around the maps. Public domain (CC0) models come from Poly Haven and 3dassets.dev (AI-generated). The models below are used under CC BY 4.0. Changes to all of them: rescaled, geometry reduced and cleaned, textures resized, a lighter version for distance added.'),
    list,
  );
}

/** Camera comfort: three presets and the single values behind them. */
function buildMotionRows(rows: HTMLElement, st: Settings, set: <K extends keyof Settings>(k: K, v: Settings[K]) => void): void {
  const sliders: Record<string, { r: HTMLInputElement; out: HTMLElement }> = {};
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const show = () => {
    for (const k of MOTION_KEYS) {
      const e = sliders[k];
      if (!e) continue;
      e.r.value = String(st.motion[k]);
      e.out.textContent = pct(st.motion[k]);
    }
  };
  const presets = seg([['realistic', 'Realistic'], ['balanced', 'Balanced'], ['reduced', 'Reduced motion'], ['custom', 'Custom']], st.motionPreset, (v) => {
    if (v !== 'custom') {
      set('motion', { ...MOTION_PRESETS[v as MotionPreset] });
      set('motionPreset', v as MotionPreset);
      show();
    } else set('motionPreset', 'custom');
  });
  presets.classList.add('motion-presets');
  const row = setRow('Camera motion', 'Realistic: full head bob, sway and landing. Balanced: the default. Reduced motion: a steady camera and weapon. The horizon stays level in every preset.', presets);
  row.classList.add('stack');
  rows.appendChild(row);
  const markPreset = () => {
    const id = matchPreset(st.motion);
    set('motionPreset', id);
    presets.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', ['realistic', 'balanced', 'reduced', 'custom'][i] === id));
  };
  const LABEL: Record<keyof MotionPrefs, [string, string]> = {
    headBob: ['Head bob', 'Up and down with every footstep.'],
    moveSway: ['Movement sway', 'Side sway while walking and running, lean while strafing and sliding.'],
    landing: ['Landing', 'How hard the camera dips when you land.'],
    inertia: ['Camera inertia', 'Follow-through on starts, stops and direction changes.'],
    weaponSway: ['Weapon sway', 'Weapon weight, sway and bob in first person.'],
    shake: ['Camera shake', 'Recoil kick and explosions.'],
  };
  for (const k of MOTION_KEYS) {
    const out = h('output', {}, pct(st.motion[k]));
    const r = h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(st.motion[k]) }) as HTMLInputElement;
    r.addEventListener('input', () => {
      out.textContent = pct(Number(r.value));
      set('motion', { ...st.motion, [k]: Number(r.value) });
      markPreset();
    });
    sliders[k] = { r, out };
    rows.appendChild(setRow(LABEL[k][0], LABEL[k][1], r, out));
  }
  rows.appendChild(setRow('Reduce UI motion', 'Calmer menus and transitions. Switching it on also selects Reduced motion.', toggle(st.reduceMotion, (v) => {
    set('reduceMotion', v);
    if (v) {
      set('motion', { ...MOTION_PRESETS.reduced });
      set('motionPreset', 'reduced');
      show();
      presets.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === 2));
    }
  })));
}

export function setRow(label: string, desc: string, ...ctl: (Node | string)[]): HTMLElement {
  return h('div', { class: 'set-row' }, h('div', {}, h('div', { class: 'lb' }, label), desc ? h('div', { class: 'ds' }, desc) : null), h('div', { class: 'ctl' }, ...ctl));
}

export function seg(opts: [string, string][], value: string, onChange: (v: string) => void): HTMLElement {
  const el = h('div', { class: 'seg' });
  for (const [v, label] of opts) {
    const b = h('button', {
      class: v === value ? 'on' : '',
      onclick: () => {
        el.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
        b.classList.add('on');
        audio.play2d('ui_click', 0.35);
        onChange(v);
      },
    }, label);
    el.appendChild(b);
  }
  return el;
}

export function toggle(on: boolean, onChange: (v: boolean) => void): HTMLElement {
  const el = h('div', { class: `toggle${on ? ' on' : ''}`, role: 'switch', tabindex: '0' });
  const flip = () => {
    const v = !el.classList.contains('on');
    el.classList.toggle('on', v);
    audio.play2d('ui_click', 0.35);
    onChange(v);
  };
  el.addEventListener('click', flip);
  el.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      flip();
    }
  });
  return el;
}

export function modal(title: string, content: Node[], buttons: [string, () => boolean, boolean?][]): HTMLElement {
  const back = h('div', { class: 'modal-back' });
  const row = h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '6px' } });
  for (const [label, fn, primary] of buttons) {
    row.appendChild(h('button', {
      class: `btn${primary ? ' primary' : ''}`,
      onclick: () => {
        if (fn()) back.remove();
      },
    }, label));
  }
  back.appendChild(h('div', { class: 'modal panel' }, h('h3', {}, title), ...content, row));
  back.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') back.remove();
  });
  return back;
}

function chRow(c: Profile['challenges'][number]): HTMLElement {
  return h('div', { class: `ch-row${c.done ? ' done' : ''}` },
    h('span', {}, c.done ? '✓ ' : '', c.text),
    h('span', { class: 'rw' }, c.done ? 'COMPLETE' : `+${c.reward} ¢ · +${c.xp} XP`),
    h('div', { class: 'bar' }, h('i', { style: { width: `${(c.progress / c.target) * 100}%` } })),
    h('span', { class: 'muted', style: { fontSize: '11px' } }, `${c.progress} / ${c.target}`),
  );
}

function tile(v: string, k: string): HTMLElement {
  return h('div', { class: 'stat-tile' }, h('div', { class: 'v' }, v), h('div', { class: 'k' }, k));
}

function statBar(label: string, v: number, delta: number): HTMLElement {
  const pips = h('div', { class: 'pips' });
  for (let i = 1; i <= 5; i++) {
    let cls = i <= v ? 'on' : '';
    if (delta > 0 && i === Math.min(5, v + 1)) cls = 'up';
    if (delta < 0 && i === v) cls = 'down';
    pips.appendChild(h('i', { class: cls }));
  }
  return h('div', { class: 'statbar' }, h('span', {}, label), pips);
}

function nextMasteryUnlock(wid: string, level: number): string {
  const w = WEAPONS[wid]!;
  const att = Object.values(ATTACHMENTS).filter((a) => a.mastery > level && a.classes.includes(w.class) && w.slots.includes(a.slot)).sort((a, b) => a.mastery - b.mastery)[0];
  const camo = COSMETICS.filter((c) => c.kind === 'camo' && (c.unlock?.mastery ?? 0) > level).sort((a, b) => (a.unlock!.mastery ?? 0) - (b.unlock!.mastery ?? 0))[0];
  if (att && (!camo || att.mastery <= (camo.unlock?.mastery ?? 99))) return `${att.name} at M${att.mastery}`;
  if (camo) return `${camo.name} camo at M${camo.unlock?.mastery}`;
  return 'everything unlocked';
}

function camoCss(c: Cosmetic): string {
  const a = String(c.params.a), b = String(c.params.b), d = String(c.params.c);
  switch (c.params.pattern) {
    case 'digital': return `conic-gradient(${a} 0 25%, ${b} 0 50%, ${d} 0 75%, ${a} 0) 0 0/12px 12px`;
    case 'stripe': return `repeating-linear-gradient(60deg, ${a} 0 6px, ${b} 6px 10px, ${d} 10px 14px)`;
    case 'metal': return `linear-gradient(135deg, ${d}, ${b} 40%, ${a} 60%, ${d})`;
    case 'two': return `linear-gradient(135deg, ${a} 50%, ${d} 50%)`;
    case 'weave': return `repeating-linear-gradient(45deg, ${a} 0 3px, ${b} 3px 6px), ${a}`;
    case 'wave': return `radial-gradient(circle at 30% 120%, ${a} 30%, transparent 31%), radial-gradient(circle at 70% -20%, ${b} 30%, transparent 31%), ${d}`;
    case 'marble': return `linear-gradient(115deg, ${a} 40%, ${d} 42%, ${a} 44%, ${b} 70%, ${a})`;
    default: return `radial-gradient(circle at 30% 30%, ${b} 18%, transparent 19%), radial-gradient(circle at 70% 60%, ${d} 22%, transparent 23%), ${a}`;
  }
}

function swatchCss(c: Cosmetic): string {
  if (c.kind === 'camo') return camoCss(c);
  if (c.kind === 'card') return `linear-gradient(120deg, ${c.params.a}, ${c.params.b})`;
  if (c.kind === 'charm') return `radial-gradient(circle at 50% 50%, ${c.params.color} 14%, transparent 15%), #151c25`;
  return 'linear-gradient(135deg, #1a2430, #0f151c)';
}

function defaultServer(): string {
  if (location.protocol === 'https:' && !/localhost|127\.0\.0\.1/.test(location.hostname)) return '';
  return `ws://${location.hostname || 'localhost'}:2567`;
}

function safe(f: () => string, d: string): string {
  try {
    return f() || d;
  } catch {
    return d;
  }
}
