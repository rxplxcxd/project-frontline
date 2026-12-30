import { DIP, Siege } from './siege';
import { goalsOf, type Goals } from './goals';
import { HuntPlay } from './hunt';
import { Works } from './works';
import { Color3, Matrix, Vector3, Viewport } from '../engine/babylon';
import {
  canTake,
  currentSpread,
  emptyPlayerInput,
  FACTIONS,
  Lack,
  lies,
  MED_IDS,
  gearName,
  type MedId,
  MEDALS,
  MEDS,
  MELEE,
  MoveEvent,
  nearestDrop,
  pickMed,
  personOf,
  pickThrow,
  PLATE,
  reloadPhase,
  BoxFlag,
  Climb,
  Stance,
  traceShot,
  THROW_IDS,
  throwArc,
  THROWS,
  ARMS, isBlade, strikeOf,
  weatherFor,
  magnifies,
  zoneAt,
  type GameEvent,
  type GearId,
  type HitTarget,
  type MatchResult,
  type PlayerInput,
  type PlayerState,
  type PlayerStats,
  type Profile,
  type Vec3,
  type WeaponState,
  swims,
  stowed,
  TORCH,
} from '@frontline/game-core';
import { hear } from '../audio/propagation';
import { audio } from '../audio/audio';
import { saveSettings, type Settings } from '../core/store';
import { view } from '../core/viewport';
import type { CharacterRig, JointName } from '../engine/characters';
import { worldLight } from '../engine/world/worldLight';
import { renderMinimap } from '../engine/mapRenderer';
import type { Shine } from '../engine/world/torches';
import type { Stage } from '../engine/stage';
import { DeathScreen } from '../ui/deathScreen';
import { killIcon } from '../ui/hud/feed';
import { titleCase } from '../ui/dom';
import { Hud, itemIcon, type HudFrame, type HudItems, type InteractInfo, type MinimapBlip, type WorldTag } from '../ui/hud';
import { weaponInfo } from '../ui/hud/cards';
import { Waypoints, wayColor } from '../ui/hud/chart';
import type { CompassMark } from '../ui/hud/compass';
import { applyHudPrefs, compassOn } from '../ui/hud/prefs';
import { uiState } from '../ui/uiState';
import { BodySounds } from './bodySounds';
import { InHand } from './inHand';
import type { Buttons, Input } from './input';
import { AimController, aimPolicy, StanceController, type AdsSpeed, type AimOut } from './controls';
import { LOOKING } from '../engine/inspect';
import { Figure } from './figures';
import { Grasps, handle } from './grasp';
import type { Ahead, Session } from './session';
import { CameraMotion, strideFor, type MotionInput } from './cameraMotion';
import { Signs } from './signs';
import { RoyalePlay } from './royale';
import { NightPlay } from './night';
import { SalvagePlay } from './salvage';
import { LocalSession } from './session';
import { Breath } from '../engine/handling';
import { halfHeight } from '../engine/sightLine';
import { BLOW_LANDS, BLOW_TIME, type Stroke, type HoldState, type ViewState } from '../engine/viewmodel';
import { coolBarrel, flashFor, FLASH_STYLES, type FlashClass, type MuzzleDevice } from '../engine/muzzleFx';

/** Medals of a kill chain and how many kills they stand for. */
const CHAINS: Record<string, number> = { double: 2, triple: 3, fury: 4, frenzy: 5 };

/** The lamp's control is held this long to change lamps (s). */
const LAMP_HOLD = 0.4;
/** So far away people are drawn on the large map (m). */
const FAR = 330, SEEN = new Vector3();
const CARRIES: Record<string, number> = { wheels: 34, skid: 24, rung: 20, edge: 18, heave: 14, down: 16, drag: 12, stow: 10, draw: 10, kit: 10, cloth: 6 };
/** A context action: what the prompt says and which simulation input carries it out. */
type ContextAction = InteractInfo & { input: 'jump' | 'crouch' | 'take' | null; held?: boolean };

/** How heavy a bullet is, for the hole it makes (1 = assault rifle). */
const CALIBRE: Record<string, number> = { PISTOL: 0.8, SMG: 0.82, SHOTGUN: 0.62, AR: 1, LMG: 1.08, DMR: 1.2, SNIPER: 1.5 };

const dirOf = (yaw: number, pitch: number): Vector3 => new Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

/** What a match came to, for the books and the results screen. */
export interface MatchSummary {
  session: Session;
  me: PlayerState;
  outcome: MatchResult['outcome'];
  stats: PlayerStats;
  place: number;
  duration: number;
}

interface DamageEntry {
  id: string;
  name: string;
  dmg: number;
  hits: number;
}

/** How a blow sounds in the air, by what is swung (rate), and what is heard when it meets somebody. */
const WHOOSH: Record<string, number> = { fists: 0.85, claw: 1.25, field: 1.12, cane: 0.92 };
const hitOf = (by: string | undefined): string => (by === 'fists' ? 'fist_hit' : isBlade(by) ? 'blade_hit' : 'melee_hit');

export class Game {
  readonly hud: Hud;
  private yaw = 0;
  private pitch = 0;
  /** The view riding up with the weapon. */
  private climb = new Climb();
  /**
   * How the picture just drawn looked past the view itself (steps, landings, shakes, the kick), and where in it the sights pointed, right and
   * down of its middle (rad). With the eye it was drawn from, and how that eye moves (m/s), this says what the next shot has to hit.
   */
  private readonly sights = { yaw: 0, pitch: 0, roll: 0, right: 0, down: 0 };
  /** From where the last picture looked, beside the eyes of the body (m to the right and up: steps, landings, the shoulder), and how fast that changed. */
  private readonly nodAt = { right: 0, up: 0 };
  private readonly nodV = { right: 0, up: 0 };
  private nodTpp = false;
  private eyeY = NaN;
  /** How far the glasses of both weapons are turned (times), and what the eye sees of that already. */
  private readonly turned = new Map<string, number>();
  private closeBy = 1;
  private breath = new Breath();
  /** How often the breath was held on purpose, and whether it is right now. After the second time nobody has to be told. */
  private breaths = 0;
  /** The same for shots through a telescope that fell because the finger let go. */
  private letGo = 0;
  private holding = false;
  /** Head bob, landing, step smoothing and lean for the first-person camera (presentation only). */
  private motion: CameraMotion;
  /** Impact speed of a landing since the last camera update. */
  private pendingLand = 0;
  /** Barrel heat of the local weapon (0..1): smoke wisps after long strings of fire. */
  private barrelHeat = 0;
  private wispT = 0;
  private lastShotT = 0;
  private slot = 0;
  private seq = 0;
  private rigs = new Map<string, CharacterRig>();
  private readonly figures = new Map<string, Figure>();
  private chosen: 'fpp' | 'tpp';
  /** Whoever is a thing looks at it from behind. */
  private get perspective(): 'fpp' | 'tpp' {
    return this.hunt?.hiding ? 'tpp' : this.chosen;
  }
  private readonly hunt: HuntPlay | null = null;
  /** How the own weapon is being loaded in this picture (signs.ts). */
  private loading: ViewState['load'] = null;
  private tppProne = 0;
  private vaulting = false;
  private tppSide = 0.5;
  private tppDist = 2.6;
  private paused = false;
  private ended = false;
  /** How fast the picture runs: when the match is decided the world comes to a stop within a moment. */
  private pace = 1;
  /** Damage taken and dealt in this life, by player id (death screen). */
  private dmgLog = new Map<string, DamageEntry>();
  private dealtLog = new Map<string, { dmg: number; hits: number }>();
  private death: DeathScreen;
  private killerId: string | null = null;
  private siege: Siege | null = null;
  private goals: Goals | null = null;
  private royale: RoyalePlay | null = null;
  private night: NightPlay | null = null;
  /** A raid: `royale` is the same object. */
  readonly salvage: SalvagePlay | null = null;
  private bagWas = false;
  /** The bag of Battle Royale is on the screen. */
  get bagOpen(): boolean {
    return this.hud.bag.open;
  }
  private showBag(on: boolean): void {
    const r = this.session.royale;
    if (!r || on === this.bagOpen) return;
    this.hud.bag.show(on, r, this.me);
    if (on) this.input.exitLock();
    else if (!this.input.touchActive && !this.paused) this.input.requestLock();
    if (this.settings.uiSounds) audio.play2d(on ? 'ui_open' : 'ui_close', 0.3, 1, 'ui');
  }
  /** Places one has marked on the map. */
  readonly ways = new Waypoints();
  get mapOpen(): boolean {
    return this.hud.bigMapOpen;
  }
  /** The map needs the pointer (or the fingers) for itself; one can go on walking. */
  private showMap(on: boolean): void {
    if (on === this.mapOpen || (on && !this.hud.hasBigMap)) return;
    if (on && this.bagOpen) this.showBag(false);
    this.hud.showBigMap(on);
    if (on) this.input.exitLock();
    else if (!this.input.touchActive && !this.paused && !this.ended) this.input.requestLock();
    if (this.settings.uiSounds) audio.play2d(on ? 'ui_open' : 'ui_close', 0.3, 1, 'ui');
  }
  private works: Works | null = null;
  /** Out of the round: whom one looks at, and the smoothed way they look. */
  private watched: PlayerState | null = null;
  private shown = '';
  private lookYaw = 0;
  private lookPitch = 0;
  private nextPlease = false;
  private fireWas = false;
  private deathInfo: { killer: PlayerState | null; weapon: string; hs: boolean; dist: number } | null = null;
  private steps = new Map<string, { dist: number; last: { x: number; z: number } }>();
  /** enemy id → until when it shows on the minimap, and where it fired from */
  private loudUntil = new Map<string, { t: number; x: number; z: number }>();
  /** Breath, heart, vapour, the sounds of loading. */
  private readonly signs: Signs;
  /** When a shot last made the holder flinch (s). */
  private flinched = 0;
  /** The player's own turn of the view in this picture, right and down (rad). */
  private turnYaw = 0;
  /** How far the turntable under one's feet was turned in the picture before this one. */
  private table: number | null = null;
  private carried(me: PlayerState | null | undefined): number {
    const on = me && !me.move.mantle ? this.session!.world.movers[me.move.on] : undefined, was = this.table;
    this.table = on && (on.slant || on.showAngle) ? on.showAngle : null;
    if (was === null || this.table === null) return 0;
    const d = this.table - was;
    return d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  }
  private turnPitch = 0;
  private tmp = { x: 0, y: 0, z: 0 };
  private hadFirstSpawn = false;
  private radioNext = 0;
  private scoreboardOn = false;
  /** Scoreboard opened by a tap (touch) and kept open until the next tap. */
  private boardToggled = false;
  private boardOpen = false;
  private lastTeamScore = [0, 0];
  private aim = new AimController();
  private stance = new StanceController();
  private prevSprint = false;
  /** Visual aim fraction (eased per the ADS transition setting; the simulation's adsT stays authoritative). */
  private visAds = 0;
  /** Weapon inspect and melee animation timers (s left). */
  private inspectT = 0;
  private meleeT = 0;
  /** How long it takes and when it lands (s); with a blade or a fist also which one. */
  private blow: { secs: number; lands: number; stroke: Stroke | null } = { secs: BLOW_TIME, lands: BLOW_LANDS, stroke: null };
  private blows = 0;

  /** The blow of `by`, after the last one of these hands. */
  private blowOf(by: string | undefined, n: number): { secs: number; lands: number; stroke: Stroke | null } {
    const s = by ? strikeOf(by, by === 'fists') : null;
    return s ? { secs: s.rest, lands: s.lands, stroke: { by: by!, n, lands: s.lands / s.rest } } : { secs: BLOW_TIME, lands: BLOW_LANDS, stroke: null };
  }
  /** Camera shake from explosions, 0..1. */
  private trauma = 0;
  private shakeT = 0;
  /** What the others hold instead of the weapon (from events), and what is in one's own hands (from the rules). */
  private readonly inHand = new InHand();
  private readonly bodySounds = new BodySounds((key, vol, rate) => audio.own(key, vol, rate));
  private readonly grasps: Grasps;
  private inOwnHands: HoldState | null = null;
  /** The blow under way finds somebody: heard and felt when the weapon is there. */
  private strikes = false;
  /** What the aim and stance controllers decided last frame (tests, HUD). */
  lastAim: AimOut = { ads: false, fire: false, source: 'none', waiting: false };
  private announcedMatchPoint = false;
  /** Grenade in the selection (index into THROW_IDS) and medical item (index into MED_IDS, -1 = by the wound). */
  private nadeSel = 0;
  private medSel = -1;
  /** Medicine picked from the touch tray: used as soon as the hands are free. */
  private plateNow = false;
  private medPick: { i: number; until: number } | null = null;
  /** Told once, as soon as it is certain what the match came to. */
  onResult: ((m: MatchSummary) => void) | null = null;
  onPause: ((paused: boolean) => void) | null = null;

  constructor(
    private stage: Stage,
    readonly session: Session,
    private settings: Settings,
    private profile: Profile,
    private input: Input,
    uiRoot: HTMLElement,
  ) {
    this.hud = new Hud(uiRoot);
    this.hud.underButton = (x, y) => this.input.underButton(x, y);
    this.stage.gearFx.sound = (key, p, vol, ref, maxDist) => audio.play3d(key, p, { vol, ref, maxDist });
    this.stage.wreck.fx.onSound = (family, at, size, how) => audio.world.crash(family, at, size, how);
    this.stage.wreck.fires.onBurn = (id, at, power) => audio.world.burn(id, at, power);
    audio.world.most = stage.renderer.quality.family === 'mobile' ? 9 : 16;
    this.applyHudSettings();
    stage.beginMatch(session.destruction);
    // ~6 px per metre at 2x: matches the HUD minimap's zoom on high-DPI screens
    // the island's map is drawn once at ~2.3 m per pixel; the minimap shows 160 m around you
    if (session.map.terrain) {
      const img = stage.plan ?? renderMinimap(session.map, 1720);
      this.hud.setMinimap(img, 160);
      const big = this.hud.setBigMap(session.map, `${import.meta.env.BASE_URL}assets/maps/${session.map.id}`, this.ways);
      big.onClose = () => this.showMap(false);
      big.onMark = (set) => this.settings.uiSounds && audio.play2d(set ? 'ui_open' : 'ui_close', 0.3, 1, 'ui');
      input.showMapButton(true);
    }
    else {
      const px = Math.round(512 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
      this.hud.setMinimap(session.map.storeys?.map((y) => renderMinimap(session.map, px, y)) ?? renderMinimap(session.map, px));
    }
    this.death = new DeathScreen(uiRoot);
    this.signs = new Signs(session, stage);
    this.grasps = new Grasps(session.world, (m) => swims(session.map, session.world, m));
    this.fallout();
    this.motion = new CameraMotion(settings.motion);
    this.chosen = session.mode.perspective === 'fpp' ? 'fpp' : settings.perspective;
    void stage.setVariant(weatherFor(session.scenario.operation, session.map.id));
    stage.objectives.clear();
    if (session.mode.id === 'dom') stage.objectives.setupBeacons(session.map.capture);
    this.siege = session.rounds ? new Siege(session, stage, this.hud) : null;
    this.salvage = session instanceof LocalSession && session.match.raid && stage.royale ? new SalvagePlay(session, stage, this.hud, session.match.raid) : null;
    this.royale = this.salvage ?? (session.royale && stage.royale ? new RoyalePlay(session, stage, this.hud) : null);
    input.bag = !!this.royale;
    this.night = session instanceof LocalSession && session.match.horde && stage.night ? new NightPlay(session, stage, this.hud) : null;
    this.lamp = !!this.night;
    this.hunt = session.hunt ? new HuntPlay(session, stage, this.hud) : null;
    this.goals = this.royale ?? this.night ?? this.hunt ?? goalsOf(session, stage, this.hud);
    this.hud.bag.onClose = () => this.showBag(false);
    this.hud.bag.onUse = (id) => {
      this.showBag(false);
      if (id === 'plate') this.plateNow = true;
      else this.medPick = { i: MED_IDS.indexOf(id as MedId), until: this.session.time + 1.5 };
    };
    this.hud.onLeave = () => this.royale?.leave();
    this.works = session.machines && !this.hunt ? new Works(session, session.machines, this.hud, () => this.stage.mapRenderer.facade, () => this.stage.mapRenderer.controls) : null;
    const v = stage.atmosphere.variant;
    audio.beds.rate = stage.renderer.quality.family === 'mobile' ? 24000 : 0;
    audio.startAmbience(session.map.around ?? session.map.env ?? 'sea', { rain: v.rain, wind: v.wind, waves: v.waves, night: /night|dusk/.test(v.id), dawn: v.id === 'fog_dawn' });
    audio.setMusic('match', FACTIONS[this.me?.faction ?? 'pmpd'] ?? null);
    audio.pathOf = (ear, src) => hear(session.world, ear, src);
    audio.zoneOf = (p) => zoneAt(session.map, p)?.reverb ?? 'outdoor';
    audio.most = stage.renderer.quality.family === 'mobile' ? 22 : 40;
    stage.atmosphere.onThunder = (delay, power) => audio.thunder(delay, power);
    this.input.enabled = true;
    this.input.resetToggles();
    this.input.onTouchButton = (id) => this.onTouchButton(id);
    uiState.enterGameplay();
    this.hud.onBoardClose = () => (this.boardToggled = false);
    const me = this.me;
    if (me) {
      this.yaw = me.yaw;
      this.applyLocalWeapon(me);
    }
  }

  /** What leaves weapons and hands: seen through one's own eyes it comes from the weapon before them, everything else from the figures. */
  private fallout(): void {
    const { stage, signs } = this, vm = stage.viewmodel, { litter } = stage, eye = () => stage.renderer.camera.globalPosition, mine = (p: PlayerState) => p.id === this.session.localId && this.perspective === 'fpp';
    const moving = (p: PlayerState) => new Vector3(p.move.vel.x, p.move.vel.y * 0.5, p.move.vel.z), near = (p: PlayerState, m: number) => this.session.isVisible(p.id) && Vector3.DistanceSquared(eye(), p.move.pos as Vector3) < m * m;
    const paintOf = (p: PlayerState, w: string) => (p.id === this.session.localId ? stage.camo(this.profile.camos[w]) : null);
    vm.onCase = () => {
      const me = this.me, ej = vm.ejectWorld();
      if (me && this.perspective === 'fpp') litter.thrown(me.weapons[me.current]!.def, ej.pos, ej.dir, ej.along, moving(me), eye());
    };
    vm.onFall = (what, at, v, spin, kind) => {
      const me = this.me;
      if (!me || this.perspective !== 'fpp') return;
      // (when the weapon is changed in the middle of it, it is still the old one's)
      const paint = paintOf(me, vm.weapon ?? '');
      litter.drops(what.map((m) => ({ part: { mesh: stage.factory.partFrom(m.part.mesh, paint), mat: m.part.mat }, at: m.at })), at, v.addInPlace(moving(me)), spin, eye(), kind);
    };
    vm.onCue = (key, vol, rate) => audio.own(key, vol, rate);
    signs.onCase = (p) => {
      if (mine(p) || !near(p, 16)) return;
      const ej = this.rigs.get(p.id)?.ejects();
      if (ej) litter.thrown(p.weapons[p.current]!.def, ej.at, ej.out, ej.along, moving(p));
    };
    signs.onFall = (p) => {
      if (mine(p) || !near(p, 24)) return;
      const w = p.weapons[p.current]!, t = stage.tpl.weapons.get(w.id), at = this.rigs.get(p.id)?.magWorld;
      if (t && at) litter.drops(t.spent.map((part) => ({ part: { mesh: stage.factory.partFrom(part.mesh, paintOf(p, w.id)), mat: part.mat } })), at, moving(p).addInPlaceFromFloats(0, -0.5, 0), new Vector3(1.5, 0.4, 2));
    };
    litter.onLand = (p, kind) => audio.world.crash(kind === 'mag' || kind === 'metal' ? 'metal' : 'plastic', p, { mag: 0.1, shell: 0.03, metal: 0.06, plastic: 0.05 }[kind], 'drop');
  }

  /** Settings → HUD (also while the match runs). */
  applyHudSettings(): void {
    applyHudPrefs(this.settings, this.hud);
    const st = this.settings, glass = this.stage.viewmodel.glass;
    glass.setInk(st.reticle);
    glass.prefer({ open: st.markOpen, deep: st.markDeep, bright: st.markBright, heat: st.heatLook, night: st.nightLook });
  }

  get me(): PlayerState | null {
    return this.session.players.get(this.session.localId) ?? null;
  }

  /** `secs`: how long the rules give the hands to change to it. */
  private applyLocalWeapon(me: PlayerState, secs = 0): void {
    const w = me.weapons[me.current]!, vm = this.stage.viewmodel, take = (): void => {
      const paint = this.stage.camo(this.profile.camos[w.id]);
      vm.setCamo(paint);
      vm.setWeapon(w.id, w.loadout, w.def);
      // its magazine will lie on the ground in the same colours: they are put on it now and not when it falls
      if (paint) for (const p of vm.loose) this.stage.factory.partFrom(p.mesh, paint);
    };
    void this.stage.hands(personOf(me.faction, me.look)).catch(() => {});
    vm.change(w.def, secs, take);
  }

  setPaused(p: boolean): void {
    if (this.ended) return;
    this.paused = p;
    this.input.enabled = !p;
    uiState.set('PAUSE_MENU_OPEN', p);
    if (p) this.boardToggled = false;
    this.onPause?.(p);
    if (!p && !this.input.touchActive) this.input.requestLock();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** The match is over, the result is out and the world stands still: there is nothing new to draw. */
  get still(): boolean {
    return this.ended && !this.onResult && this.pace <= 0;
  }

  // ------------------------------------------------------------------ main loop
  frame(dtRaw: number): void {
    const real = Math.min(0.1, dtRaw);
    if (this.ended) this.pace = Math.max(0, this.pace - real / 0.8);
    const dt = Math.max(1e-4, real * this.pace ** 2);
    const s = this.session;
    const btn = this.input.poll();
    let look = this.input.consumeLook();
    if (btn.pause && !this.ended) {
      if (this.mapOpen) this.showMap(false);
      else if (this.boardToggled) this.boardToggled = false;
      else this.setPaused(!this.paused);
    }
    if (btn.map && !this.paused && !this.ended) this.showMap(!this.mapOpen);
    if (this.mapOpen && (this.ended || this.paused)) this.showMap(false);
    const me = this.me;
    const alive = !!me?.alive;
    // overlays own the screen: the UI state decides which controls and inputs reach the game
    if (btn.scoreboardTap && !this.paused) this.boardToggled = !this.boardToggled;
    if (this.hud.bigMapOpen) this.boardToggled = false;
    this.boardOpen = !this.ended && !this.paused && (btn.scoreboard || this.boardToggled);
    // where one carries a bag, that is what the control shows
    if (this.royale) {
      const push = btn.scoreboardTap || (btn.scoreboard && !this.bagWas);
      this.bagWas = btn.scoreboard;
      if (push && !this.paused && !this.ended && alive && !this.royale.aloft) this.showBag(!this.bagOpen);
      if (this.bagOpen && (!alive || this.ended || this.paused)) this.showBag(false);
      if (this.bagOpen && me) this.hud.bag.draw(this.session.royale!, me);
      this.boardToggled = this.boardOpen = false;
    }
    uiState.set('INVENTORY_OPEN', this.bagOpen);
    uiState.set('SCOREBOARD_OPEN', this.boardOpen);
    uiState.set('MAP_OPEN', this.hud.bigMapOpen);
    uiState.set('DEATH_SCREEN', !!me && !alive && !!this.deathInfo);
    const rules = uiState.rules;
    if (!rules.actions) blockActions(btn);
    if (!rules.move) {
      btn.fwd = 0;
      btn.right = 0;
      btn.sprint = false;
      btn.sprintLock = false;
    }
    if (!rules.look) look = { dx: 0, dy: 0 };
    // look: hip sensitivity, aim sensitivity for sights, scope sensitivity for magnified scopes
    const ads = me ? me.adsT : 0;
    const w = me?.weapons[me.current];
    const zoom = w ? 1 - (1 - w.def.adsZoom / (w.def.glass ? this.closeBy : 1)) * ads : 1;
    const aimMul = w && magnifies(w.def) ? this.settings.scopeSens : this.settings.adsSens;
    const sensK = (1 - ads) + ads * aimMul * zoom;
    if (!this.paused && alive) {
      this.turnYaw = look.dx * sensK;
      this.turnPitch = look.dy * sensK;
      const ride = this.climb.step(dt, this.lastAim.fire && !!w && w.def.fireMode === 'auto' && w.mag > 0 && !w.reloading, this.turnPitch, w?.def.recoil.recovery ?? 6);
      // the stage goes round and whoever stands on it with it: they go on looking at what they were looking at
      this.yaw += this.turnYaw + ride.yaw + this.carried(me);
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + this.turnPitch + ride.pitch));
      if (this.siege) {
        const [yaw, down] = this.siege.bend(dt, this.yaw, this.pitch);
        this.yaw += yaw;
        this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + down));
      }
    } else this.turnYaw = this.turnPitch = 0;
    const prevSlot = this.slot;
    if (btn.swap && me && me.weapons.length > 1) this.slot = me.current === 0 ? 1 : 0;
    if (btn.slot >= 0 && me && btn.slot < me.weapons.length) this.slot = btn.slot;
    if (this.slot !== prevSlot && this.settings.uiSounds) audio.play2d('ui_select', 0.22, 1, 'ui');
    if (btn.perspective && s.mode.perspective !== 'fpp') {
      this.chosen = this.chosen === 'fpp' ? 'tpp' : 'fpp';
    }
    // behind a magnifying sight the sprint control holds the breath; on glass it is held by itself while the player stands still
    this.turnGlass(w, ads, btn, dt);
    const magnified = !!w && !!me && magnifies(w.def) && me.adsT > 0.55, touch = btn.device === 'touch';
    const holding = magnified && alive && !w!.reloading && (touch ? Math.hypot(btn.fwd, btn.right) < 0.15 : btn.breath);
    if (holding && !this.holding && !touch) this.breaths++;
    this.holding = holding;
    this.breath.update(dt, holding, me?.body.effort ?? 0);
    // stance toggles and Smart Aim-on-Fire (touch keeps stance buttons as toggles whatever the setting)
    const sprintNow = btn.sprint && btn.fwd > 0.3 && !(magnified && holding && !touch);
    const sprintStart = sprintNow && !this.prevSprint;
    this.prevSprint = sprintNow;
    const stance = this.stance.step({
      crouchTap: btn.crouchTap, crouchHeld: btn.crouchHeld && !(btn.device === 'touch'), proneTap: btn.proneTap, proneHeld: btn.proneHeld,
      jumpTap: btn.jumpTap, sprintStart, toggle: this.settings.toggleCrouch || btn.device === 'touch',
    });
    const mv = me?.move;
    const canAim = alive && !!mv && mv.stance !== Stance.Slide && !mv.mantle && !mv.zip && !mv.ladder && !this.paused;
    const own = this.settings.aim[btn.device] ?? this.settings.aim.kbm, bare = !!w && !!strikeOf(w.id, this.empty);
    // fists and blades are not raised to the eye: fire strikes with them, and nothing else
    const prefs = bare ? { ...own, aimOnFire: false, adsMode: own.adsMode === 'fire' ? ('toggle' as const) : own.adsMode } : own;
    const aimed = this.aim.step(prefs, { dt, fire: btn.fire, adsHeld: btn.adsHeld, adsTap: btn.adsTap, sprintStart, swapped: this.slot !== prevSlot || (this.empty && !this.emptyWas), stowed: this.empty && !this.emptyWas, adsT: me?.adsT ?? 0, canAim }, w ? aimPolicy(w.def) : 'raise');
    // (a thing has no sights: that control turns it on the spot, for as long as it is held)
    const aim = this.hunt?.hiding ? { ...aimed, ads: btn.adsHeld || btn.adsTap, fire: btn.fire } : aimed;
    // (an aim that is latched ends when the weapon goes away)
    this.emptyWas = this.empty;
    if (this.lastAim.waiting && aim.fire) this.letGo++;
    this.lastAim = aim;
    this.input.setTouchState({ ads: aim.ads, crouch: stance.crouch, prone: stance.prone, sprint: sprintNow });
    // context action (zipline, ladder, pouch): the interact control does what the prompt says
    const ctx = me?.alive ? this.contextAction(me) : null;
    // the charge, a lever want the control held; pouches and ladders a push
    const act = (ctx?.held ? btn.interactHeld : btn.interact) && !this.paused ? (ctx?.input ?? null) : null;
    this.nextPlease = btn.fire && !this.fireWas;
    this.fireWas = btn.fire;
    // on a gamepad the reload button interacts while something is offered
    if (act && btn.device === 'gamepad') btn.reload = false;
    const gear = me ? this.gearInput(me, btn) : null;
    // weapon inspect: started by its control, ended by anything that needs the weapon
    if (btn.inspect && alive && !w?.reloading && !me?.gear.use && !me?.gear.ready) this.inspectT = this.inspectT > 0 ? 0 : LOOKING;
    if (this.inspectT > 0 && (aim.ads || aim.fire || btn.reload || sprintNow || btn.melee || this.slot !== prevSlot)) this.inspectT = 0;
    this.inspectT = Math.max(0, this.inspectT - dt);
    this.swing(dt);
    this.handsFree(btn, aim, me && alive ? me : null, this.slot !== prevSlot);
    const lampFix = this.lampKey(btn, me && alive ? me : null, dt);
    const inp: PlayerInput = this.paused || !alive
      ? { ...emptyPlayerInput(), lamp: this.lamp, empty: this.empty, yaw: this.yaw, pitch: this.pitch, slot: this.slot, seq: ++this.seq, melee: !!me?.gear.ready }
      : {
          fwd: btn.fwd,
          right: btn.right,
          jump: btn.jump || act === 'jump',
          crouch: stance.crouch || act === 'crouch',
          prone: stance.prone,
          sprint: sprintNow,
          ads: aim.ads,
          yaw: this.yaw,
          pitch: this.pitch,
          fire: aim.fire,
          reload: btn.reload,
          melee: btn.melee || !!gear?.cancel,
          slot: this.slot,
          seq: ++this.seq,
          throwing: !!gear?.throwing,
          heal: !!gear?.heal,
          equip: btn.plate || this.plateNow,
          take: act === 'take',
          lamp: this.lamp,
          empty: this.empty,
          lampFix,
          nade: this.nadeSel,
          med: gear?.med ?? this.medSel,
        };
    this.plateNow = false;
    if (this.royale && !alive && this.deathInfo && btn.interact) this.royale.leave();
    const eyes = me && alive ? s.ahead(real, inp) : null;
    if (me && eyes) inp.at = this.underSights(me, eyes, dt);
    const offlinePause = this.paused && s.kind === 'offline';
    if (!offlinePause) s.update(real, inp);
    for (const ev of s.drainEvents()) this.onEvent(ev);
    this.inOwnHands = me ? this.inHand.at(me, s.own.time) : null;
    if (!this.hadFirstSpawn && me?.alive) {
      this.hadFirstSpawn = true;
      this.yaw = me.yaw;
    }
    // world
    this.updateRigs(dt);
    this.updateCamera(dt);
    const cam = this.stage.renderer.camera;
    if (me?.alive && !offlinePause && !this.ended) this.signs.own(dt, me, this.stage.viewmodel.motion.breaths, this.mouthOf(me), this.viewDir());
    this.stage.mapRenderer.movers?.update(dt, s.machines);
    if (s.machines) this.stage.mapRenderer.controls?.update(dt, s.machines, s.time);
    this.stage.mapRenderer.shore?.update(dt, s.machines);
    this.stage.mapRenderer.surge?.update(s.machines, s.time, cam);
    this.stage.updateRig(dt, s.machines, s.time);
    this.shine(dt);
    this.stage.mapRenderer.update(dt, this.stage.atmosphere.lightningFlash, cam.position);
    this.stage.staticWorld?.update(cam.position);
    const zone = zoneAt(s.map, { x: cam.position.x, y: cam.position.y, z: cam.position.z });
    this.stage.atmosphere.indoor = !!zone?.indoor;
    const ground = s.world.groundHeight(cam.position.x, cam.position.z, cam.position.y, 8) ?? -999;
    const surge = this.stage.mapRenderer.surge, air = this.stage.atmosphere;
    // (whoever wants a steady picture gets a third of the roll: nobody has to be seasick)
    if (surge) air.lean = surge.swell(s.machines, s.time, air.waves, air.crest);
    const blow = s.machines?.gust(s.time);
    air.gust.k = blow?.k ?? 0;
    if (blow) air.gust.dir = blow.dir;
    air.steady = Math.min(1, 0.3 + 1.4 * this.motion.prefs.moveSway);
    air.update(dt, cam.position, ground);
    this.stage.effects.update(dt);
    // aiming arc while a grenade is held (first and third person)
    const g = me?.alive ? me.gear.ready : null;
    if (g && me) {
      const path = throwArc(s.world, { ...me, yaw: this.yaw, pitch: this.pitch }, g.item);
      const end = path[path.length - 1]!;
      this.stage.gearFx.showArc(path, g.item === 'frag' && Math.hypot(end.x - me.move.pos.x, end.z - me.move.pos.z) < 5);
    } else this.stage.gearFx.showArc(null);
    this.stage.updateFx(dt, s.time, s.drops, s.smokes);
    this.stage.trolleys.update(dt, this.riders(), s.world.volumes);
    this.stage.objectives.syncTags(s.tags, (t) => this.teamColor(t));
    this.stage.objectives.update(dt);
    if (s.mode.id === 'dom') {
      for (const p of s.points) {
        const c = p.owner < 0 ? new Color3(0.9, 0.9, 0.9) : this.teamColor(p.owner);
        this.stage.objectives.setBeacon(p.id, c, p.contested || (p.progress > 0 && p.capTeam !== p.owner));
      }
    }
    this.siege?.view(dt, this.rigs, (t) => this.teamColor(t));
    this.goals?.view(dt, this.rigs, (t) => this.teamColor(t));
    this.works?.update(dt, this.me ?? null, cam.position);
    const fwd = cam.getDirection(Vector3.Forward());
    audio.setListener(cam.position, fwd, zone?.reverb ?? 'outdoor', !!zone?.indoor);
    audio.stand({ covered: !!zone?.indoor || this.stage.mapRenderer.openAt(cam.position) === false, indoor: !!zone?.indoor, height: cam.position.y, shore: this.shoreAt(cam.position, dt) });
    audio.world.update();
    // footsteps
    this.footsteps();
    // HUD + death screen
    this.updateHud(dt, s.map.pois ? this.placeAt(cam.position) : (zone?.name ?? ''), this.boardOpen);
    if (me && !me.alive && this.deathInfo && !this.ended) {
      if (this.watched) this.death.hide();
      else this.death.update(s.time, me.respawnAt);
    }
    // end of match
    if (s.ended && !this.ended) {
      this.ended = true;
      this.input.enabled = false;
      this.boardToggled = false;
      this.death.hide();
      this.hud.leave();
      uiState.set('MATCH_END_SCREEN', true);
    }
    if (this.ended && this.onResult) {
      const m = this.summary();
      if (m) {
        const told = this.onResult;
        this.onResult = null;
        told(m);
      }
    }
    this.stage.renderer.govern(dtRaw * 1000, this.settings.quality === 'auto');
  }

  /**
   * What the match came to; null until that is certain (`atOnce`: with what is known). `how`: it
   * ends without a result, because this was training or because the device or the line gave up.
   */
  summary(how?: 'training' | 'cut', atOnce = false): MatchSummary | null {
    const s = this.session, me = this.me, r = how ? null : s.result(atOnce);
    if (!me || (!how && !r)) return null;
    if (r) return { session: s, me, ...r };
    return { session: s, me, outcome: how!, stats: me.stats, place: s.ranking().indexOf(me) + 1, duration: me.since < 0 ? 0 : s.time - me.since };
  }

  /**
   * Grenade and medicine controls for this frame: what the buttons select, and which of the
   * simulation's inputs they become. A grenade in the hand is put away by the cancel control, by
   * aiming, and by anything that takes the controls away (never thrown by opening a menu).
   */
  private gearInput(me: PlayerState, btn: Buttons): { throwing: boolean; cancel: boolean; heal: boolean; med: number } {
    const g = me.gear, now = this.session.time;
    const step = (ids: readonly GearId[], from: number, auto: boolean): number => {
      const n = ids.length;
      for (let k = 1; k <= n + 1; k++) {
        const i = auto ? ((from + 1 + k) % (n + 1)) - 1 : (from + k) % n;
        if (i < 0 || g.count[ids[i]!] > 0) return i;
      }
      return from;
    };
    const prevN = this.nadeSel, prevM = this.medSel;
    // the choice follows what is still carried
    const cur = pickThrow(g, this.nadeSel);
    if (cur && !g.ready) this.nadeSel = THROW_IDS.indexOf(cur);
    if (btn.nextNade && !g.ready) this.nadeSel = step(THROW_IDS, this.nadeSel, false);
    if (btn.pickNade >= 0) this.nadeSel = btn.pickNade;
    if (btn.nextMed) this.medSel = step(MED_IDS, this.medSel, true);
    if (this.medSel >= 0 && g.count[MED_IDS[this.medSel]!] <= 0) this.medSel = -1;
    if (((btn.nextNade || btn.pickNade >= 0) && this.nadeSel !== prevN) || (btn.nextMed && this.medSel !== prevM)) if (this.settings.uiSounds) audio.play2d('ui_tick', 0.25, 1, 'ui');
    let heal = btn.heal, med = this.medSel;
    if (btn.pickMed >= 0) {
      // another item is running: this press ends it, the next free step starts the picked one
      this.medPick = { i: btn.pickMed, until: now + 1 };
      heal = !!g.use;
    } else if (this.medPick) {
      if (now > this.medPick.until || !me.alive) this.medPick = null;
      else if (!g.use && !g.heldHeal) {
        heal = true;
        med = this.medPick.i;
        this.medPick = null;
      } else heal = false;
    }
    if (heal && !g.use && !g.ready && !pickMed(g, me.hp, med) && this.settings.uiSounds) audio.play2d('ui_error', 0.2, 1, 'ui', 0.3);
    const cancel = !!g.ready && (btn.cancel || btn.adsTap || !uiState.rules.actions);
    return { throwing: btn.throwHeld, cancel, heal, med };
  }

  // ------------------------------------------------------------------ events
  /**
   * Faction radio chatter: short voice lines as subtitles with a radio chirp.
   * Rate-limited so it stays flavour, never noise.
   */
  /** Haptic tick for touch players; a no-op where the browser has no vibration API (iOS). */
  private buzz(pattern: number | number[]): void {
    if (!this.settings.haptics || !this.input.touchActive || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(pattern);
    } catch {
      /* blocked before the first user gesture: ignore */
    }
  }

  private radio(speaker: PlayerState | null | undefined, kind: 'spawn' | 'kill' | 'reload' | 'win' | 'lose', chance: number, force = false): void {
    if (!speaker || (!force && (Math.random() > chance || performance.now() < this.radioNext))) return;
    const f = FACTIONS[speaker.faction];
    const lines = f?.lines[kind];
    if (!f || !lines?.length) return;
    this.radioNext = performance.now() + 9000;
    this.hud.radio(`${f.voice.callsign} · ${speaker.name}`, lines[Math.floor(Math.random() * lines.length)]!, this.session.mode.teams ? 'var(--h-friend)' : 'var(--h-accent)');
    audio.play2d('radio', 0.45 * this.settings.voice, 1, 'ui');
  }

  /** A short line over the radio that is not tied to a faction's phrases. */
  private radioLine(p: PlayerState, text: string, chance: number): void {
    const f = FACTIONS[p.faction];
    if (!f || Math.random() > chance || performance.now() < this.radioNext) return;
    this.radioNext = performance.now() + 7000;
    this.hud.radio(`${f.voice.callsign} · ${p.name}`, text, 'var(--h-friend)');
    audio.play2d('radio', 0.4 * this.settings.voice, 1, 'ui');
  }

  /**
   * What the interact control does here: ziplines, ladders and the pouches of fallen players.
   * The HUD shows the text with the bound key; touch shows a button with the short label.
   */
  private contextAction(me: PlayerState): ContextAction | null {
    const m = me.move, siege = this.siege?.context(me);
    if (this.hunt?.hiding) return null;
    if (siege) return { ...siege, held: true };
    const shift = this.night?.context(me);
    if (shift) return { ...shift, held: true };
    if (this.night?.down) return null;
    if (this.royale) {
      const thing = this.royale.context(me);
      if (thing || this.royale.aloft) return thing;
    }
    if (m.zip) return { label: 'Drop', text: 'Drop from the zipline', icon: 'arrow-down', act: true, input: 'crouch' };
    if (m.ladder) return { label: 'Let go', text: 'Let go of the ladder', icon: 'arrow-down', act: true, input: 'jump' };
    if (m.mantle) return null;
    const p = m.pos;
    const w = this.session.world;
    const z = w.volumeAt('zipline', p.x, p.y, p.z, 0, 2.5);
    if (z?.a && z.b) {
      const dx = z.b.x - z.a.x, dz = z.b.z - z.a.z;
      const k = Math.max(0, Math.min(1, ((p.x - z.a.x) * dx + (p.z - z.a.z) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
      const cx = z.a.x + dx * k, cz = z.a.z + dz * k, cy = z.a.y + (z.b.y - z.a.y) * k;
      const hang = cy - p.y;
      if (Math.hypot(p.x - cx, p.z - cz) < 1.2 && hang > 1.3 && hang < 3.2) return { label: 'Zipline', text: 'Ride the zipline', icon: 'x-hand', act: true, input: 'jump' };
    }
    const d = nearestDrop(this.session.drops, me);
    if (d) {
      const name = gearName(d.item);
      return canTake(me, d)
        ? { label: 'Take', text: `Take ${name.toLowerCase()}`, icon: itemIcon(d.item), act: true, input: 'take' }
        : { label: '', text: `${name}: you cannot carry more`, icon: itemIcon(d.item), act: false, input: null };
    }
    const lever = this.works?.context(me);
    if (lever) return lever;
    if (w.volumeAt('ladder', p.x, p.y, p.z, 0.6, 0.2)) return { label: '', text: 'Walk into the ladder to climb', icon: 'arrow-up', act: false, input: null };
    return null;
  }

  /** Feedback for touch buttons: a short tick on Android, a soft click for the quieter controls. */
  private onTouchButton(id: string): void {
    if (this.settings.buttonHaptics && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(id === 'fire' || id === 'fireL' ? 6 : 10);
      } catch {
        /* not allowed yet */
      }
    }
    if (this.settings.uiSounds && ['crouch', 'prone', 'ads', 'inspect', 'interact', 'perspective', 'sprint'].includes(id)) audio.play2d('ui_tick', 0.12, 1, 'ui');
  }

  private onEvent(ev: GameEvent): void {
    const s = this.session;
    const myId = s.localId;
    const me = this.me;
    switch (ev.t) {
      case 'shot': {
        const shooter = s.players.get(ev.id);
        const local = ev.id === myId;
        const def = ARMS[ev.w];
        let muzzle: Vector3;
        const cls = (def?.class ?? 'AR') as FlashClass;
        const sw = shooter?.weapons.find((x) => x.id === ev.w);
        const devId = sw?.loadout?.muzzle;
        const device: MuzzleDevice = devId === 'suppressor' || devId === 'flashhider' || devId === 'comp' ? devId : null;
        const fx = flashFor(cls, device, local ? (shooter?.adsT ?? 0) : 0, Math.random());
        if (local) {
          this.barrelHeat = Math.min(1, this.barrelHeat + fx.heat);
          this.lastShotT = s.time;
        }
        if (local && this.perspective === 'fpp') {
          this.stage.viewmodel.fire(sw?.mag);
          muzzle = this.stage.viewmodel.muzzleWorld();
          this.stage.effects.smoke(muzzle, this.viewDir(), fx.smoke * 0.6);
          this.applyRecoil(ev.w);
        } else {
          const rig = this.rigs.get(ev.id);
          muzzle = rig ? this.rigMuzzle(rig, ev.o) : new Vector3(ev.o.x, ev.o.y - 0.1, ev.o.z);
          if (!ev.sup) this.stage.effects.worldFlash(muzzle, FLASH_STYLES[cls]?.world ?? 0.55, fx.life + 0.01);
          // smoke only where it can be seen
          const camP = this.stage.renderer.camera.position;
          if (Vector3.DistanceSquared(camP, muzzle) < 45 * 45) {
            const yaw = shooter?.yaw ?? 0;
            this.stage.effects.smoke(muzzle, new Vector3(Math.sin(yaw), 0, Math.cos(yaw)), fx.smoke * 0.5);
          }
          if (local) this.applyRecoil(ev.w);
        }
        if (shooter && sw && !this.signs.shot(shooter, sw, local ? s.own.time : s.time)) this.signs.onCase(shooter);
        if (!ev.sup) this.stage.effects.muzzleLight(muzzle, (local ? 1 : 0.8) * fx.light);
        audio.shot(ev.w, ev.o, local, ev.sup);
        if (shooter && !ev.sup) this.loudUntil.set(ev.id, { t: s.time + 2, x: ev.o.x, z: ev.o.z });
        ev.e.forEach((end, i) => {
          if (i > 2 && def?.class === 'SHOTGUN') return;
          const to = new Vector3(end.x, end.y, end.z);
          this.stage.wreck.passed(ev.o, end);
          this.stage.effects.tracer(muzzle, to, def && def.class !== 'BLADE' ? def.class : 'AR', local);
          // near-miss crack
          if (!local && me?.alive && shooter && s.isEnemy(shooter, me)) {
            const eye = new Vector3(me.move.pos.x, me.move.pos.y + 1.5, me.move.pos.z);
            const o = new Vector3(ev.o.x, ev.o.y, ev.o.z);
            const d = to.subtract(o);
            const len = d.length();
            const t = Math.max(0, Math.min(len, Vector3.Dot(eye.subtract(o), d.normalize())));
            const closest = o.add(d.normalize().scale(t));
            const miss = Vector3.Distance(closest, eye);
            if (miss < 1.6 && t > 3) {
              audio.play3d('whizz', closest, { vol: 0.8, ref: 2 });
              // one ducks away from it a little, however calm one is
              if (s.time > this.flinched + 0.2) {
                this.flinched = s.time;
                const side = Math.sign(Math.sin(Math.atan2(closest.x - eye.x, closest.z - eye.z) - this.yaw)) || 1, near = 1 - miss / 1.6;
                this.stage.viewmodel.motion.jolt(-side * 0.16 * near, 0.12 * near, side * 0.3 * near);
              }
            }
          }
        });
        const cal = CALIBRE[cls] ?? 1;
        ev.imp.forEach((imp, i) => {
          const hit = this.stage.impacts.bullet(ev.o, imp, cal);
          if (hit && i < 2) audio.world.strike(hit.sound, hit.at, cal, hit.flat);
        });
        break;
      }
      case 'hit': {
        const victim = s.players.get(ev.v);
        const rig = this.rigs.get(ev.v);
        if (rig) rig.hitFlash = 1;
        if (victim) {
          const c = { x: victim.move.pos.x, y: victim.move.pos.y + (ev.zone === 'head' ? 1.65 : ev.zone === 'legs' ? 0.6 : 1.2), z: victim.move.pos.z };
          const n = norm(ev.from, c);
          if (this.hunt?.hidden(victim)) this.hunt.struck(victim);
          else this.stage.impacts.flesh(new Vector3(c.x, c.y, c.z), new Vector3(n.x, n.y, n.z), !!ev.ab);
        }
        if (ev.a === myId && ev.v !== myId) {
          const e = this.dealtLog.get(ev.v) ?? { dmg: 0, hits: 0 };
          e.dmg += ev.dmg;
          e.hits++;
          this.dealtLog.set(ev.v, e);
          if (ev.hp > 0) {
            const plated = ev.zone !== 'head' && !!ev.ab;
            this.hud.hitmarker(ev.zone === 'head' ? 'head' : plated ? 'armor' : 'hit');
            this.buzz(ev.zone === 'head' ? 18 : 10);
            const vol = this.settings.hud.markerSound;
            audio.play2d(ev.zone === 'head' ? 'hit_head' : plated ? 'hit_armor' : 'hit', 0.9 * vol, 1, 'ui');
            if (plated && ev.ar === 0) audio.play2d('armor_break', 0.8 * vol, 1, 'ui');
          }
        }
        if (ev.v === myId) {
          const a = s.players.get(ev.a);
          this.hud.damageFrom(Math.atan2(ev.from.x - (me?.move.pos.x ?? 0), ev.from.z - (me?.move.pos.z ?? 0)), ev.dmg);
          this.hud.flash(Math.min(0.16, 0.04 + ev.dmg * 0.0014));
          if (!this.hunt?.hiding) audio.play2d('hurt', 0.8);
          if (ev.ab) audio.play2d(ev.ar === 0 ? 'armor_break' : 'hit_armor', 0.6);
          this.buzz(35);
          // it jerks away from where the hit came from
          const side = Math.sin(Math.atan2(ev.from.x - (me?.move.pos.x ?? 0), ev.from.z - (me?.move.pos.z ?? 0)) - this.yaw), hard = Math.min(1, ev.dmg / 45);
          this.stage.viewmodel.motion.jolt(-side * 0.9 * hard, -(0.35 + 0.4 * Math.random()) * hard, side * 1.3 * hard);
          if (a) {
            const e = this.dmgLog.get(a.id) ?? { id: a.id, name: a.name, dmg: 0, hits: 0 };
            e.dmg += ev.dmg;
            e.hits++;
            this.dmgLog.set(a.id, e);
          }
          if (this.stage.renderer.pipeline) this.stage.renderer.pipeline.chromaticAberration.aberrationAmount = 40;
        }
        break;
      }
      case 'kill': {
        // one's own grenade has no killer
        const k = ev.k && ev.k !== ev.v ? s.players.get(ev.k) ?? null : null;
        const v = s.players.get(ev.v);
        if (!v) break;
        this.hud.killfeed(k, v, ev.w, ev.hs, myId, me?.team ?? 0, s.mode.teams);
        const rig = this.rigs.get(ev.v);
        if (rig && !this.hunt?.hidden(v) && this.stage.renderer.quality.ragdolls && this.stage.staticWorld?.ready(v.move.pos.x, v.move.pos.z)) {
          const from = k ? new Vector3(k.move.pos.x, k.move.pos.y + 1.4, k.move.pos.z) : new Vector3(v.move.pos.x, v.move.pos.y + 3, v.move.pos.z);
          const to = new Vector3(v.move.pos.x, v.move.pos.y + 1.2, v.move.pos.z);
          const rolling = ev.w === 'train' ? this.rolling(v.move.pos) : null;
          const dir = rolling ?? to.subtract(from).normalize();
          const power = (ARMS[ev.w]?.class === 'SHOTGUN' || ARMS[ev.w]?.class === 'SNIPER' ? 90 : 45) * (ev.hs ? 0.8 : 1);
          const joint: JointName = ev.hs ? 'j_head' : 'j_chest';
          const vel = new Vector3(v.move.vel.x, Math.max(0, v.move.vel.y), v.move.vel.z), wagon = s.world.movers[v.move.on];
          // (who stood on a wagon was as fast as the wagon)
          if (wagon?.on) vel.addInPlaceFromFloats((wagon.d.x * 60) / 0.7, 0, (wagon.d.z * 60) / 0.7);
          try {
            rig.startRagdoll(dir.scale(power).add(new Vector3(0, 12, 0)), joint, vel);
          } catch (e) {
            console.warn('ragdoll failed', e);
          }
        }
        if (ev.k === myId && ev.v !== myId) {
          this.hud.hitmarker(ev.hs ? 'headkill' : 'kill');
          const chain = ev.medals.reduce((n, m) => Math.max(n, CHAINS[m] ?? 1), 1);
          this.hud.killConfirm({ victim: v.name, headshot: ev.hs, chain, weaponIcon: killIcon(ev.w), dist: ev.dist, what: s.hunt ? 'FOUND' : undefined });
          this.buzz([25, 40, 25]);
          audio.play2d(ev.hs ? 'kill_head' : 'kill', 0.9 * Math.max(0.35, this.settings.hud.markerSound), 1, 'ui');
          if (ev.medals.includes('first_blood')) this.hud.callout('First blood', 'The harbour is awake', 'var(--h-accent)');
          if (ev.medals.includes('payback')) this.hud.callout('Payback', `${v.name} won't forget that`, 'var(--h-gold)');
          if (ev.medals.includes('streak5')) this.hud.callout('Bounty on you', 'Every enemy wants your tag now', 'var(--h-accent)');
          if (ev.medals.includes('bounty')) this.hud.callout('Bounty claimed', '', 'var(--h-gold)');
          if (me && me.stats.streak >= 3 && me.stats.streak % 3 === 0) audio.sting('streak');
          if (!ev.medals.some((m) => m === 'first_blood' || m === 'payback' || m === 'streak5' || m === 'bounty')) this.radio(me, 'kill', 0.3);
        } else if (k && me && k.id !== myId && s.mode.teams && k.team === me.team && ev.v !== myId) {
          this.radio(k, 'kill', 0.14);
        }
        if (ev.v === myId) {
          this.killerId = k?.id ?? null;
          this.deathInfo = { killer: k, weapon: ev.w, hs: ev.hs, dist: ev.dist };
          if (!this.hunt?.hidden(v)) this.death.show({
            killer: k,
            weapon: ev.w,
            hs: ev.hs,
            dist: ev.dist,
            dmg: [...this.dmgLog.values()],
            dealt: k ? this.dealtLog.get(k.id) ?? null : null,
            me: v,
            profile: this.profile,
            currentWeapon: v.weapons[v.current]?.id ?? 'kv7',
            killerHp: k ? Math.max(0, Math.round(k.hp)) : 0,
            mode: s.mode,
            sea: (s.map.env ?? 'sea') === 'sea',
          });
          this.stage.viewmodel.setHidden(true);
          this.stage.effects.clearTracers();
          this.climb.reset();
          this.motion.reset();
          this.barrelHeat = 0;
        }
        break;
      }
      case 'spawn': {
        const rig = this.rigs.get(ev.id);
        rig?.reset();
        this.figures.get(ev.id)?.reset();
        if (ev.id === myId && me) {
          this.yaw = me.yaw;
          this.pitch = 0;
          this.climb.reset();
          this.stage.effects.clearTracers();
          this.stage.atmosphere.settleEye(new Vector3(me.move.pos.x, me.move.pos.y + 1.6, me.move.pos.z));
          this.motion.reset();
          this.stage.viewmodel.fresh();
          this.inHand.reset();
          this.grasps.reset();
          this.bodySounds.reset();
          this.eyeY = NaN;
          this.barrelHeat = 0;
          this.dmgLog.clear();
          this.dealtLog.clear();
          this.deathInfo = null;
          this.death.hide();
          this.slot = me.current;
          this.stage.viewmodel.setHidden(this.perspective !== 'fpp');
          this.applyLocalWeapon(me, Math.max(0, me.equipEnd - s.time));
          this.input.resetToggles();
          this.aim.reset();
          this.stance.reset();
          this.inspectT = this.meleeT = this.trauma = 0;
          this.strikes = false;
          this.signs.reset();
          this.bornAt = s.time;
          if (this.settings.tutorialHints && !this.profile.tutorialDone && this.hadFirstSpawn === false) {
            this.hud.callout(titleCase(s.scenario.operation.codename), s.mode.desc);
          }
          this.radio(me, 'spawn', 0.35, !this.hadFirstSpawn);
        }
        break;
      }
      case 'melee': {
        const p = s.players.get(ev.id);
        if (!p) break;
        const at = { x: p.move.pos.x, y: p.move.pos.y + 1.2, z: p.move.pos.z };
        if (ev.id === myId) {
          this.blow = this.blowOf(ev.by, this.lamp && p.empty ? 0 : this.blows++);
          this.meleeT = this.blow.secs;
          this.inspectT = 0;
          audio.play2d('melee_swing', 0.55, WHOOSH[ev.by ?? ''] ?? 1);
          this.strikes = !!ev.v;
        } else {
          const b = this.blowOf(ev.by, p.lamp && p.empty ? 0 : Math.floor(s.time / (strikeOf(ev.by ?? '', ev.by === 'fists')?.rest ?? 1)));
          this.rigs.get(ev.id)?.strike(b.stroke, b.secs);
          audio.play3d(ev.v ? hitOf(ev.by) : 'melee_swing', at, { vol: 0.6, ref: 2, maxDist: 25 });
        }
        break;
      }
      case 'swap': {
        const p = s.players.get(ev.id);
        if (!p) break;
        if (ev.id === myId) this.applyLocalWeapon(p, p.equipEnd - s.time);
        const def = p.weapons[p.current]!.def;
        if (isBlade(def.id)) audio[ev.id === myId ? 'play2d' : 'play3d']('blade_draw', ...((ev.id === myId ? [0.4] : [p.move.pos, { vol: 0.3, ref: 2, maxDist: 14 }]) as [never, never]));
        (ev.id === myId ? this.bodySounds : this.figures.get(ev.id))?.swap(Math.max(0, p.equipEnd - s.time - def.equipTime), Math.min(1, def.build.mass / 6));
        break;
      }
      case 'stow': {
        const p = s.players.get(ev.id);
        if (!p) break;
        const { build, equipTime } = p.weapons[p.current]!.def;
        if (ev.id === myId) {
          if (ev.on) this.stage.viewmodel.stow();
          else if (p.equipEnd - s.time <= equipTime + 0.02) this.applyLocalWeapon(p, p.equipEnd - s.time);
        }
        (ev.id === myId ? this.bodySounds : this.figures.get(ev.id))?.swap(0, Math.min(1, build.mass / 6));
        break;
      }
      case 'reload': {
        const p = s.players.get(ev.id);
        if (!p) break;
        // (its sounds come as the hands get there: Signs.reload)
        if (ev.id === myId && p.weapons[p.current]!.mag === 0) this.radio(p, 'reload', 0.12);
        break;
      }
      case 'empty':
        if (ev.id === myId) audio.play2d(me ? audio.of('dry', me.weapons[me.current]!.id) : 'dry', 0.6, 1, 'sfx', 0.25);
        break;
      case 'xp':
        if (ev.id === myId) {
          const medal = ev.medal;
          if (medal) {
            this.hud.medal(medal, ev.amount);
            const tier = MEDALS[medal]?.tier ?? 1;
            audio.play2d(`medal${tier}`, 0.55, 1, 'ui');
            if (medal === 'second_wind') this.hud.callout('Second wind', 'Double XP until your next kill', 'var(--h-accent)');
            if (medal === 'comeback') this.hud.callout('Comeback', '', 'var(--h-accent)');
          } else this.hud.xpLine(ev.reason, ev.amount);
        }
        break;
      case 'move': {
        const p = s.players.get(ev.id);
        if (!p) break;
        const pos = { x: p.move.pos.x, y: p.move.pos.y, z: p.move.pos.z };
        if (ev.ev & MoveEvent.Land) {
          // the event carries the speed: several simulation ticks can run in one frame
          const sp = ev.ls ?? p.move.landSpeed;
          if (ev.id === myId) {
            this.pendingLand = Math.max(this.pendingLand, sp);
            this.stepSound(p, true, 'land', Math.min(0.9, 0.2 + sp / 16));
          } else {
            this.rigs.get(ev.id)?.land(sp);
            this.stepSound(p, false, 'land', 0.7);
          }
        }
        if (ev.ev & MoveEvent.Vault && ev.id === myId) this.vaulting = true;
        if (ev.ev & MoveEvent.SlideStart) {
          if (ev.id !== myId) audio.play3d('slide', pos, { vol: 0.6, ref: 2, maxDist: 30 });
        }
        if (ev.ev & MoveEvent.Jump && ev.id === myId) this.stepSound(p, true, 'step', 0.35, 0.9);
        break;
      }
      case 'tagTaken':
        if (ev.by === myId) audio.play2d(ev.confirm ? 'ui_confirm' : 'medal1', 0.6, 1, 'ui');
        break;
      case 'burst':
        this.stage.wreck.event(ev);
        this.explosion(ev.pos, ev.k === 'cylinder' || ev.k === 'grenade40' ? 1.05 : ev.k === 'tank' ? 1.9 : 1.4);
        break;
      case 'break':
      case 'crack':
      case 'moved':
      case 'rubble':
        this.stage.wreck.event(ev);
        break;
      case 'watch':
        if (this.night) this.night.markerSound = this.settings.hud.markerSound;
        this.night?.event(ev);
        break;
      case 'hunt':
      case 'shape':
      case 'whistle':
      case 'found':
      case 'innocent':
      case 'trick':
      case 'hill':
      case 'flag':
      case 'drop_stage':
      case 'ring':
      case 'loot':
      case 'crate':
      case 'safe':
      case 'away':
      case 'raid':
        this.goals?.event(ev);
        break;
      case 'capture': {
        if (this.goals) {
          this.goals.event(ev);
          break;
        }
        const mine = ev.team === me?.team;
        this.hud.callout(`${ev.point} ${mine ? 'captured' : 'lost'}`, mine ? 'Hold it' : 'Take it back', mine ? 'var(--h-friend)' : 'var(--h-enemy)');
        audio.play2d(mine ? 'ui_confirm' : 'denied', 0.6, 1, 'ui');
        break;
      }
      case 'machine':
        this.works?.event(ev);
        break;
      case 'round':
      case 'case':
        this.siege?.event(ev);
        break;
      case 'end': {
        if (!me) break;
        const won = s.mode.teams ? ev.winner === me.team : ev.winnerId === myId;
        const draw = s.mode.teams && ev.winner < 0;
        // FFA: only the winner gets a line; a podium finish is celebrated on the end screen
        if (!draw && (s.mode.teams || won)) this.radio(me, won ? 'win' : 'lose', 1, true);
        break;
      }
      default:
        this.onGearEvent(ev);
    }
  }

  /** What a detonation does to ears and stomach; `size` 1 is a hand grenade. */
  private explosion(pos: { x: number; y: number; z: number }, size: number): void {
    const ear = this.stage.renderer.camera.position, d = Math.hypot(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z);
    audio.world.blast(pos, size);
    // the pressure is felt: hard close by, a tremble further out; less behind a wall
    const open = this.session.world.raycast(ear, norm(pos, ear), Math.max(0.1, d - 0.4), 1 | 2) === null;
    const k = Math.max(0, 1 - d / (26 * size)) ** 1.6 * (open ? 1 : 0.55);
    this.trauma = Math.min(1, this.trauma + k * 1.1);
    this.stage.viewmodel.motion.jolt((Math.random() - 0.5) * 2.4 * k, -1.2 * k, (Math.random() - 0.5) * 3 * k);
    if (this.me?.alive && d < 9 * size) audio.deafen(1.6 + (1 - d / (9 * size)) * 2.2, (1 - d / (9 * size)) * (open ? 0.9 : 0.4));
    if (k > 0.25) this.buzz([30, 20, 40]);
  }

  // ------------------------------------------------------------------ grenades, medicine, pouches
  private onGearEvent(ev: GameEvent): void {
    const s = this.session, myId = s.localId, me = this.me, fx = this.stage.gearFx;
    const near = (id: string, key: string, vol: number, ref = 1.5, maxDist = 22) => {
      const p = s.players.get(id);
      if (p && s.isVisible(id)) audio.play3d(key, { x: p.move.pos.x, y: p.move.pos.y + 1.2, z: p.move.pos.z }, { vol, ref, maxDist });
    };
    switch (ev.t) {
      case 'pull':
        if (ev.id === myId) break;
        near(ev.id, 'pin', 0.7);
        break;
      case 'throw': {
        const p = s.players.get(ev.id), own = ev.id === myId;
        // one's own leaves the hand one has just seen it in, when the hand lets go
        fx.throw(ev.pid, ev.k, ev.id, ev.o, ev.v, ev.fuse, own && this.perspective === 'fpp' ? this.stage.viewmodel.gear.release : undefined);
        if (own) this.buzz(12);
        else {
          near(ev.id, 'throw', 0.7, 2, 28);
          // team mates call their grenades
          if (p && me && s.mode.teams && p.team === me.team && ev.k === 'frag') this.radioLine(p, 'Frag out!', 0.35);
        }
        break;
      }
      case 'boom': {
        fx.boom(ev.pid, ev.k, ev.pos);
        if (ev.k === 'smoke') audio.play3d('smoke_hiss', ev.pos, { vol: 0.8, ref: 3, maxDist: 60 });
        else if (ev.k === 'flash') audio.play3d('flashbang', ev.pos, { vol: 1.2, ref: 8, maxDist: 220 });
        else {
          this.explosion(ev.pos, 1);
        }
        break;
      }
      case 'flash':
        if (ev.v === myId) {
          audio.deafen(ev.dur * 1.25, Math.min(1, 0.35 + ev.dur / 4));
          this.trauma = Math.min(1, this.trauma + 0.35);
          this.buzz([40, 30, 20]);
        }
        break;
      case 'use': {
        // (one hears one's own hands with every single thing they do: vm.onCue)
        if (ev.id === myId) break;
        near(ev.id, `use_${ev.item === 'firstaid' || ev.item === 'medkit' ? 'kit' : ev.item}`, 0.5);
        break;
      }
      case 'used':
        if (ev.id === myId && ev.item !== 'knock' && ev.item !== 'cell') {
          audio.play2d(ev.item === 'plate' ? 'ui_confirm' : 'heal_done', 0.4, 1, 'ui');
          this.hud.useDone(ev.item === 'plate');
          this.buzz(15);
        }
        break;
      case 'cancel':
        break;
      case 'torch':
        if (ev.id !== myId) break;
        if (ev.k === 'fault') audio.own('lamp_fault', 0.7, 1);
        this.buzz(ev.k === 'fault' ? 40 : 15);
        break;
      case 'drop':
        audio.play3d('pouch', ev.d.pos, { vol: 0.4, ref: 1.5, maxDist: 16 });
        break;
      case 'taken':
        if (ev.by === myId) {
          audio.play2d('pouch', 0.6);
          this.hud.picked(ev.item === 'ammo' ? 'Ammunition' : `${gearName(ev.item)}${ev.n > 1 ? ` ×${ev.n}` : ''}`, itemIcon(ev.item));
        } else if (ev.by) near(ev.by, 'pouch', 0.4);
        break;
      default:
        break;
    }
  }

  /** The blow with the weapon: it is heard and felt when it lands, not when the button goes down. */
  private swing(dt: number): void {
    this.meleeT = Math.max(0, this.meleeT - dt);
    const { secs, lands, stroke } = this.blow, late = secs - this.meleeT - lands;
    if (!this.strikes || late < 0) return;
    this.strikes = false;
    audio.play2d(hitOf(stroke?.by), 0.8);
    this.buzz(20);
    this.stage.viewmodel.motion.jolt(stroke ? 0.5 : 1.5, 0.35, stroke ? 0.3 : 0.7, Math.min(dt, late));
  }

  private applyRecoil(weaponId: string): void {
    const me = this.me, def = me?.weapons[me.current]?.def ?? ARMS[weaponId];
    if (!def) return;
    const crouchK = me?.move.stance === Stance.Crouch ? 0.85 : me?.move.stance === Stance.Prone ? 0.7 : 1;
    this.climb.shot(def.recoil, crouchK * (1 - (me?.adsT ?? 0) * 0.15), Math.random());
  }

  private rigMuzzle(rig: CharacterRig, o: { x: number; y: number; z: number }): Vector3 {
    return rig.muzzleWorld() ?? new Vector3(o.x, o.y - 0.15, o.z);
  }

  private teamColor(team: number): Color3 {
    const me = this.me;
    const friendly = this.session.mode.teams ? team === me?.team : false;
    return friendly ? new Color3(0.29, 0.66, 1) : this.settings.colorblind ? new Color3(1, 0.64, 0.1) : new Color3(1, 0.3, 0.3);
  }

  // ------------------------------------------------------------------ characters
  /** Time those whose turn it was not are still to be moved by. */
  private readonly owed = new Map<string, number>();
  private pictures = 0;
  private updateRigs(dt: number): void {
    this.pictures++;
    const s = this.session, { contact } = this.stage, eye = this.stage.renderer.camera.position;
    const seen = new Set<string>();
    contact.begin();
    for (const p of s.players.values()) {
      seen.add(p.id);
      let rig = this.rigs.get(p.id);
      if (!rig) {
        rig = this.stage.factory.figure(p.id, personOf(p.faction, p.look));
        rig.turn = this.rigs.size;
        this.rigs.set(p.id, rig);
        this.figures.set(p.id, new Figure(rig, s.world, p.id === s.localId ? undefined : (key, vol, rate) => this.heard(p.id, key, vol, rate), (m) => swims(s.map, s.world, m)));
      }
      const local = p.id === s.localId;
      if (this.hunt?.hidden(p)) {
        rig.setVisible(false, false);
        continue;
      }
      const up = this.royale?.air(p.id, s.time) ?? null, far = !!this.royale && !local && Vector3.DistanceSquared(eye, SEEN.set(p.move.pos.x, p.move.pos.y, p.move.pos.z)) > (up ? 420 : FAR) ** 2;
      const showSelf = (!local || this.perspective === 'tpp' || !p.alive || !!up) && s.isVisible(p.id) && !far && !this.royale?.aboard(p.id);
      // through one's own eyes there is no body to see, but its shadow goes along where the sun throws any
      const shade = showSelf || (local && !this.royale?.aboard(p.id) && this.stage.renderer.quality.shadows > 0);
      rig.setVisible(showSelf, shade);
      const w = p.weapons[p.current]!, load = this.signs.load(p, w, local ? s.own.time : s.time);
      if (local) this.loading = load;
      if (!shade) continue;
      // fifty people are too many to move every one of them in every picture: those far off take turns
      let span = dt;
      if (this.royale && !local) {
        const x = p.move.pos.x - eye.x, y = p.move.pos.y - eye.y, z = p.move.pos.z - eye.z, d = Math.hypot(x, y, z), f = this.stage.renderer.camera.getForwardRay(1).direction;
        const turn = d > 45 && x * f.x + y * f.y + z * f.z < d * 0.35 ? 5 : d > 110 && this.closeBy < 1.5 ? 2 : 1;
        span += this.owed.get(p.id) ?? 0;
        if (turn > 1 && (this.pictures + rig.turn) % turn && span < 0.12) {
          this.owed.set(p.id, span);
          if (turn < 5) contact.add(rig, this.stage.world, eye);
          continue;
        }
        this.owed.delete(p.id);
      }
      const now = local ? s.own.time : s.time, pos = s.renderPos(p.id, this.tmp);
      rig.carry(w.id, local ? this.stage.camo(this.profile.camos[w.id]) : null, p.equipEnd - now, p.empty);
      this.figures.get(p.id)!.update(p, {
        work: s.rounds?.state.work.find((w) => w.id === p.id) ?? null, control: this.works?.at(p.id, now) ?? null, controls: this.stage.mapRenderer.controls,
        pos, yaw: local ? this.yaw : p.yaw, pitch: local ? this.pitch : p.pitch, now, step: s.time, dt: span, load, bare: w.lack === Lack.Mag, eye: local ? s.own.eye : undefined, jumps: !local && s.kind === 'online',
        hold: local ? this.inOwnHands : undefined, air: up,
      });
      rig.setTint(this.stage.sampleLight(new Vector3(pos.x, pos.y + 1.2, pos.z)));
      if (!showSelf) continue;
      contact.add(rig, this.stage.world, eye);
      if (!local && p.alive) this.signs.other(span, p, this.mouthOf(p)!, dirOf(p.yaw, p.pitch));
    }
    contact.end();
    for (const [id, rig] of this.rigs) {
      if (seen.has(id)) continue;
      rig.dispose();
      this.rigs.delete(id);
      this.figures.delete(id);
      this.signs.forget(id);
    }
  }

  /** What the glass before the eye magnifies, for the display ('' without one that can be turned). */
  private glassText = '';
  private glassOf = '';
  /** What it is set to; the picture may still be on its way there. */
  private glassTo = 1;
  /** Turns the glass: by steps, or smoothly where it can. Each weapon keeps its own setting for the match. */
  private turnGlass(w: WeaponState | undefined, ads: number, btn: Buttons, dt: number): void {
    const g = w?.def.glass, key = g ? `${w!.id} ${g.steps.join()}` : '';
    if (!g) {
      this.closeBy = 1;
      this.glassOf = this.glassText = '';
      return this.input.setScope('');
    }
    const least = g.steps[0]!, most = g.steps[g.steps.length - 1]!, was = this.turned.get(key) ?? least;
    let to = was;
    const live = most > least && this.perspective === 'fpp' && ads > 0.5 && !this.paused;
    if (live) {
      if (g.turns && btn.turn) to = Math.max(least, Math.min(most, to * 2 ** btn.turn));
      const above = g.steps.find((x) => x > to * 1.02), below = [...g.steps].reverse().find((x) => x < to / 1.02);
      if (btn.zoom === 'next') to = above ?? least;
      else if (btn.zoom === 'more') to = above ?? most;
      else if (btn.zoom === 'less') to = below ?? least;
      if (to !== was) {
        this.turned.set(key, to);
        // the ring clicks at its steps, and where it comes to an end
        if (btn.zoom || g.steps.some((x) => (was < x && to >= x) || (was > x && to <= x))) g.two ? audio.play2d('clack', 0.14, 1.35, 'sfx', 0.05) : audio.play2d('slip', 0.16, 1.5, 'sfx', 0.05);
      }
    }
    this.glassTo = to;
    // the picture follows the ring, it does not jump
    this.closeBy = key === this.glassOf ? this.closeBy * (to / this.closeBy) ** (1 - Math.exp(-dt * 16)) : to;
    this.glassOf = key;
    this.glassText = live ? `${to < 9.95 ? to.toFixed(1).replace(/\.0$/, '') : Math.round(to)}x` : '';
    this.input.setScope(this.glassText);
  }

  /** Where the breath of a body comes out: below the middle of the picture for whoever looks through its eyes, at the figure's mouth for the rest. */
  private mouthOf(p: PlayerState): Vector3 | null {
    if (p.id !== this.session.localId) return this.rigs.get(p.id)?.headPos.addInPlace(dirOf(p.yaw, p.pitch).scaleInPlace(0.13)) ?? null;
    if (this.perspective === 'tpp') return this.rigs.get(p.id)?.headPos.addInPlace(this.viewDir().scaleInPlace(0.13)) ?? null;
    const cam = this.stage.renderer.camera;
    // through a telescope one sees nothing of it
    return this.stage.viewmodel.scope.running ? null : cam.position.add(cam.getDirection(new Vector3(0, -0.13, 0.2)));
  }

  // ------------------------------------------------------------------ camera
  /** Explosion shake: layered smooth waves, strongest at once and gone within a second. */
  private shake(dt: number): { x: number; y: number; z: number } {
    this.trauma = Math.max(0, this.trauma - dt * 1.25, (this.works?.grip ?? 0) * 0.5);
    const k = this.trauma * this.trauma * this.settings.motion.shake;
    if (k < 1e-4) return { x: 0, y: 0, z: 0 };
    this.shakeT += dt;
    const t = this.shakeT, w = (a: number, b: number) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 2.13 + b * 1.7) * 0.4;
    return { x: w(41, 0.3) * 0.03 * k, y: w(37, 2.1) * 0.024 * k, z: w(29, 4.4) * 0.028 * k };
  }

  /** What the head's movement follows from: how a body goes and stands. */
  private going(m: PlayerState['move'], v: Vec3, swimming: boolean, land: number, dt: number): MotionInput {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    return {
      dt, fwd: v.x * sy + v.z * cy, right: v.x * cy - v.z * sy, onGround: m.onGround, sprinting: m.sprinting, crouched: m.stance === Stance.Crouch, prone: m.stance === Stance.Prone,
      sliding: m.stance === Stance.Slide, swimming, ads: this.visAds, land,
    };
  }

  private updateCamera(dt: number): void {
    const s = this.session;
    const me = this.me;
    const cam = this.stage.renderer.camera;
    const vm = this.stage.viewmodel;
    if (!me) return;
    // everything here belongs to the moment this picture shows, which lies between two steps of the simulation
    const w = me.weapons[me.current]!, own = s.own, soft = (rate: number): number => 1 - Math.exp(-dt * rate);
    const pos = s.renderPos(me.id, this.tmp);
    // velocity relative to the view: forward along the yaw, right = (cos yaw, 0, -sin yaw)
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), goR = own.vel.x * cy - own.vel.z * sy, goF = own.vel.x * sy + own.vel.z * cy;
    const water = s.world.terrain ? s.world.terrain.waterAt(pos.x, pos.z) : -Infinity;
    this.motion.prefs = this.settings.motion;
    // over a wall and down on the far side: that is a landing too
    if (this.vaulting && !me.move.mantle) {
      this.vaulting = false;
      if (me.alive && me.move.onGround) {
        this.pendingLand = Math.max(this.pendingLand, 5.5);
        this.stepSound(me, true, 'land', 0.4);
      }
    }
    const mo = me.alive
      ? this.motion.update({ ...this.going(me.move, own.vel, pos.y < water - 1.2, this.pendingLand, dt), bend: this.perspective === 'fpp' ? this.grasps.nod(me, own.time, s.time) : 0 })
      : this.motion.out;
    this.pendingLand = 0;
    // the local player's footsteps are heard on the footfalls the camera shows
    if (mo.stepped && me.move.stance !== Stance.Crouch && me.move.stance !== Stance.Prone) this.stepSound(me, true);
    const hipFov = (this.settings.fov * Math.PI) / 180;
    // the look of the aim transition (fast / normal / smooth); accuracy follows the simulation's adsT
    this.visAds = visualAds(this.visAds, own.ads, this.settings.aim[this.input.profile]?.adsSpeed ?? 'normal', dt);
    // loading takes the weapon off the eye for as long as it lasts, and the picture with it
    const up = 1 - vm.loading, aim = this.visAds * up, zoom = 1 - (1 - w.def.adsZoom) * aim;
    const sprintFov = me.move.sprinting ? 1.06 : 1;
    let fov = hipFov * zoom * sprintFov;
    const br = this.royale;
    if (br) br.words = this.input.touchActive;
    if (br?.aloft) {
      br.shake = this.settings.motion.shake;
      fov = hipFov * br.camera(dt, cam, this.yaw, this.pitch);
      vm.setHidden(true);
      this.watched = null;
      this.eyeY = NaN;
    } else if (me.alive) {
      this.watched = null;
      const eyeY = pos.y + own.eye, rise = Number.isFinite(this.eyeY) ? (eyeY - this.eyeY) / Math.max(1e-3, dt) : 0;
      this.eyeY = eyeY;
      const fpp = this.perspective === 'fpp', sh = this.shake(dt), dip = (this.siege?.kneel ?? 0) * DIP;
      // from behind only a share of a landing is seen, and the horizon stays fixed
      const eye = fpp ? new Vector3(pos.x + cy * mo.x, eyeY + mo.y - dip, pos.z - sy * mo.x) : new Vector3(pos.x, eyeY + Math.min(0, mo.y) * 0.35, pos.z);
      if (fpp) {
        // (whoever works a lever bends over it)
        const bent = this.works?.lean(me, eye, this.pitch, dt);
        if (bent) (eye.x += bent.x), (eye.z += bent.z);
        cam.position.copyFrom(eye);
        // roll comes only from CameraMotion, which clamps it and always returns it to zero
        cam.rotation.set(this.pitch + mo.pitch + sh.x, this.yaw + mo.yaw + sh.y, mo.roll + sh.z);
        vm.setHidden(false);
        // two sights in one: the glass is always as strong as it is, the eye goes from one to the other
        const g = me.weapons[me.current]?.def.glass, two = g?.two ? g.steps[g.steps.length - 1]! : 0;
        vm.by = two || this.closeBy;
        vm.near = !!two && this.glassTo < 2;
      } else {
        const back = this.viewDir().scaleInPlace(-1);
        // lying down the body stretches out behind the head: lift the camera over it
        this.tppProne += ((me.move.stance === Stance.Prone ? 1 : 0) - this.tppProne) * soft(6);
        // a wall beside the player pushes the camera in, or one could look through it
        const thing = this.hunt?.back, side = 0.5 - own.ads * 0.1 + (thing?.side ?? 0), wall = s.world.raycast(eye, { x: cy, y: 0, z: -sy }, side + 0.22, 1 | 2), free = wall ? Math.max(0, wall.t - 0.22) : side;
        this.tppSide = Math.min(free, this.tppSide + (free - this.tppSide) * soft(8));
        const from = this.shoulder(eye), want = this.tppDist - own.ads * 1.3 + this.tppProne * 0.4 + (thing?.far ?? 0);
        const hit = s.world.raycast(from, back, want + 0.3, 1 | 2);
        cam.position.copyFrom(from.add(back.scale(hit ? Math.max(0.3, hit.t - 0.25) : want)));
        cam.rotation.set(this.pitch + sh.x, this.yaw + sh.y, 0);
        vm.setHidden(true);
      }
      br?.settle(dt, cam);
      // (without the head's own movement, which is worked out ahead by its own rules)
      const right = fpp ? 0 : this.tppSide, up = fpp ? -dip : this.shoulder(eye).y - eye.y, turned = this.nodTpp !== !fpp;
      this.nodV.right = dt > 1e-3 && !turned ? (right - this.nodAt.right) / dt : 0;
      this.nodV.up = dt > 1e-3 && !turned ? (up - this.nodAt.up) / dt : 0;
      Object.assign(this.nodAt, { right, up });
      this.nodTpp = !fpp;
      const held = this.grasps.at(me, own.time, s.time, eye, dt), grasp = fpp ? this.siege?.grasp ?? this.works?.grasp(me, eye, dt) ?? held : null;
      if (!this.hunt?.hiding) this.bodySounds.update(dt, me, grasp, mo.stepped);
      vm.update(
        {
          ads: this.visAds,
          inspectT: this.inspectT > 0 ? Math.max(1e-6, LOOKING - this.inspectT) : 0,
          meleeT: this.meleeT > 0 ? 1 - this.meleeT / this.blow.secs : 0,
          stroke: this.blow.stroke,
          sprinting: me.move.sprinting,
          onGround: me.move.onGround,
          stance: me.move.stance,
          load: w.reloading ? this.loading : null,
          lack: w.lack,
          body: this.signs.body,
          equip: me.equipEnd - own.time,
          turnYaw: this.turnYaw,
          turnPitch: this.turnPitch,
          pitch: this.pitch,
          vel: [goR, rise, goF],
          blocked: fpp ? this.inTheWay(eye, w.def.build.reach) : 0,
          steady: this.breath.steady,
          step: mo.step,
          swayScale: this.settings.motion.weaponSway,
          mag: w.mag,
          dt,
          hold: this.inOwnHands,
          torch: this.lamp && me.empty && !stowed(me),
          grasp,
          tan: halfHeight(hipFov, w.def.adsZoom, this.stage.scene.getEngine().getRenderWidth(), this.stage.scene.getEngine().getRenderHeight()),
        },
        this.stage.sampleLight(eye),
      );
      const at = this.sights, { line, motion: { head } } = vm;
      if (fpp) {
        // the head feels a little of every shot
        const k = this.settings.motion.shake;
        cam.rotation.x += head.pitch * k;
        cam.rotation.y += head.yaw * k;
        cam.rotation.z += head.roll * k;
      }
      at.yaw = cam.rotation.y - this.yaw;
      at.pitch = cam.rotation.x - this.pitch;
      at.roll = cam.rotation.z;
      at.right = fpp ? line.yaw : 0;
      at.down = fpp ? line.pitch : 0;
      // barrel smoke: wisps rise from a hot barrel once the shooting stops
      this.barrelHeat = coolBarrel(this.barrelHeat, dt);
      if (fpp && this.barrelHeat > 0.25 && s.time - this.lastShotT > 0.35) {
        this.wispT -= dt;
        if (this.wispT <= 0) {
          this.wispT = 0.2 + Math.random() * 0.15;
          this.stage.effects.smoke(vm.muzzleWorld(), new Vector3(0, 1, 0), 0.3 + this.barrelHeat * 0.5);
        }
      }
    } else if ((this.watched = br ? br.watched(dt, this.nextPlease, this.killerId) : this.night ? this.night.watched(dt, this.nextPlease) : this.hunt ? this.hunt.watched(this.nextPlease) : (this.siege?.watched(this.nextPlease) ?? null))) {
      fov = hipFov;
      this.overTheShoulder(this.watched, soft);
    } else {
      // death cam: rise behind the body and look at the killer
      const t = s.time - me.deathTime;
      const body = new Vector3(pos.x, pos.y + 1.0, pos.z);
      const killer = this.killerId ? s.players.get(this.killerId) : null;
      const focus = killer && killer.alive && t > 0.6 ? new Vector3(killer.move.pos.x, killer.move.pos.y + 1.3, killer.move.pos.z) : body;
      const k = Math.min(1, t / 1.4);
      const back = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      let want = body.add(back.scale(2.2 * k)).add(new Vector3(0, 0.6 + 1.6 * k, 0));
      const hit = s.world.raycast(body, norm(want, body), dist(want, body), 1 | 2);
      if (hit) want = new Vector3(hit.point.x, hit.point.y, hit.point.z).subtract(norm3(want, body).scale(0.3));
      // whoever was run over lies under the wagons: one looks on from beside the track
      const beside = this.deathInfo?.weapon === 'train' ? this.beside(body) : null;
      if (beside) {
        want = beside;
        if (this.besideAt !== me.deathTime) (this.besideAt = me.deathTime), cam.position.copyFrom(beside);
      }
      cam.position = Vector3.Lerp(cam.position, want, soft(4));
      const dir = focus.subtract(cam.position);
      const ty = Math.atan2(dir.x, dir.z);
      const tp = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      cam.rotation.y = lerpAngle(cam.rotation.y, ty, soft(3));
      cam.rotation.x += (tp - cam.rotation.x) * soft(3);
      cam.rotation.z *= 1 - soft(6);
      vm.setHidden(true);
      fov = hipFov * (1 - 0.25 * k * (killer ? 1 : 0));
    }
    cam.fov += (fov - cam.fov) * soft(18);
    // damage chroma fade
    const pp = this.stage.renderer.pipeline;
    if (pp && pp.chromaticAberration.aberrationAmount > 0) pp.chromaticAberration.aberrationAmount = Math.max(0, pp.chromaticAberration.aberrationAmount - dt * 120);
  }

  private besideAt = -1;

  /** Which way whatever drives over this place is going. */
  private rolling(p: Vec3): Vector3 | null {
    for (const m of this.session.world.movers) {
      const v = Math.hypot(m.d.x, m.d.z);
      if (m.runs && m.on && v > 1e-4 && p.x > m.lo.x - 2 && p.x < m.hi.x + 2 && p.z > m.lo.z - 2 && p.z < m.hi.z + 2) return new Vector3(m.d.x / v, 0, m.d.z / v);
    }
    return null;
  }

  /** A free place next to the track from which one sees this one (trains between them do not count). */
  private beside(body: Vector3): Vector3 | null {
    const w = this.session.world, along = this.rolling(body) ?? this.along;
    this.along = along;
    if (!along) return null;
    for (const far of [5.5, 4.5, 3.6, 2.8]) for (const side of [1, -1]) {
      const p = new Vector3(body.x - along.z * far * side - along.x * 1.5, body.y + 1.3, body.z + along.x * far * side - along.z * 1.5);
      if (w.query(p.x - 0.3, p.y - 0.3, p.z - 0.3, p.x + 0.3, p.y + 0.3, p.z + 0.3, []).length) continue;
      const hit = w.raycast(p, norm(body, p), dist(body, p), 1 | 2);
      if (!hit || hit.box.mover !== undefined) return p;
    }
    return null;
  }
  private along: Vector3 | null = null;

  // ------------------------------------------------------------------ audio steps
  private footsteps(): void {
    const s = this.session;
    for (const p of s.players.values()) {
      // (one's own steps follow the camera's footfalls: updateCamera)
      if (p.id === s.localId || !p.alive || !s.isVisible(p.id) || !this.rigs.get(p.id)?.landed) continue;
      // crouch-walking is silent, and lying down it is elbows and cloth (BodySounds)
      if (p.move.stance === Stance.Stand) this.stepSound(p, false);
    }
  }

  /** 0..1: how much of the room a weapon needs in front of the eye is taken up by something solid. */
  private inTheWay(eye: Vector3, reach: number): number {
    const need = reach + 0.36, hit = this.session.world.raycast(eye, this.viewDir(), need, BoxFlag.INVISIBLE);
    return hit ? Math.min(1, (need - hit.t) / (need - 0.4)) : 0;
  }

  /** From behind, the camera looks along a line past this point beside the head. */
  private shoulder(eye: Vector3): Vector3 {
    return new Vector3(eye.x + Math.cos(this.yaw) * this.tppSide, eye.y + 0.1 + this.tppProne * 0.55 + (this.hunt?.back.up ?? 0), eye.z - Math.sin(this.yaw) * this.tppSide);
  }

  /**
   * The point under the sights, or from behind under the crosshair, in the picture that is being worked out, with the eyes of the body at `body`.
   * The shot goes there. It leaves from the eye of the simulation, which is a moment ahead and knows nothing of steps, landings and shoulders.
   */
  private underSights(me: PlayerState, body: Ahead, dt: number): { x: number; y: number; z: number } {
    const s = this.session, a = this.sights, yaw = this.yaw, def = me.weapons[me.current]!.def, water = s.world.terrain ? s.world.terrain.waterAt(body.x, body.z) : -Infinity;
    // the head is carried on by the very rules that move it, or a landing would come as a surprise
    const land = this.vaulting && !body.body.mantle && body.body.onGround ? Math.max(body.land, 5.5) : body.land;
    const mo = this.motion.peek(this.going(body.body, body.vel, body.y - body.body.eye < water - 1.2, Math.max(this.pendingLand, land), dt)), fpp = !this.nodTpp;
    const right = this.nodAt.right + this.nodV.right * dt + (fpp ? mo.x : 0), up = this.nodAt.up + this.nodV.up * dt + (fpp ? mo.y : Math.min(0, mo.y) * 0.35);
    const from = new Vector3(body.x + Math.cos(yaw) * right, body.y + up, body.z - Math.sin(yaw) * right);
    const cd = Math.cos(a.down), dir = Vector3.TransformNormal(new Vector3(Math.sin(a.right) * cd, -Math.sin(a.down), Math.cos(a.right) * cd), Matrix.RotationYawPitchRoll(yaw + a.yaw, this.pitch + a.pitch, a.roll));
    const others: HitTarget[] = [];
    for (const p of s.players.values()) {
      if (p.alive && p.id !== me.id && s.isVisible(p.id)) others.push({ id: p.id, pos: s.renderPos(p.id, { x: 0, y: 0, z: 0 }), height: p.move.height, alive: true, prone: p.move.stance === Stance.Prone ? p.yaw : null });
    }
    this.hunt?.hunt.targets(me, others);
    return traceShot(s.world, from, dir, Math.max(300, def.range), others, me.id, 0).end;
  }

  /** Rounds: over the shoulder of somebody who is still in, looking where they look. */
  private overTheShoulder(p: PlayerState, soft: (rate: number) => number): void {
    const s = this.session, cam = this.stage.renderer.camera, at = s.renderPos(p.id, { x: 0, y: 0, z: 0 }), new_ = this.shown !== p.id;
    this.shown = p.id;
    this.lookYaw = new_ ? p.yaw : lerpAngle(this.lookYaw, p.yaw, soft(14));
    this.lookPitch = new_ ? p.pitch : this.lookPitch + (p.pitch - this.lookPitch) * soft(14);
    const eye = new Vector3(at.x, at.y + p.move.eye + 0.12, at.z), dir = dirOf(this.lookYaw, this.lookPitch), side = new Vector3(Math.cos(this.lookYaw), 0, -Math.sin(this.lookYaw));
    const wall = s.world.raycast(eye, { x: side.x, y: 0, z: side.z }, 0.72, 1 | 2), from = eye.add(side.scale(wall ? Math.max(0, wall.t - 0.22) : 0.5));
    const hit = s.world.raycast(from, dir.scale(-1), 2.7, 1 | 2);
    cam.position.copyFrom(from.subtract(dir.scale(hit ? Math.max(0.3, hit.t - 0.25) : 2.4)));
    cam.rotation.set(this.lookPitch, this.lookYaw, 0);
    this.stage.viewmodel.setHidden(true);
  }

  /** Unit vector the local view looks along. */
  private viewDir(): Vector3 {
    return dirOf(this.yaw, this.pitch);
  }

  /** The lights on the weapons: one's own lies along the bore, everybody else's sits at their muzzle and points where they aim. */
  private shine(dt: number): void {
    const T = this.stage.torches, s = this.session, me = this.me, own = !!me?.alive && me.lamp;
    if (!T) return;
    const seen = this.perspective === 'fpp' ? this.stage.viewmodel : null, people: { p: PlayerState; at: Vector3; dir?: Vector3 }[] = [];
    let mine: Shine | null = null;
    if (own) {
      const rig = this.rigs.get(me.id), held = me.empty ? (seen ? seen.torchLight(this.pitch) : rig?.torchLight()) : null, blade = !me.empty && isBlade(me.weapons[me.current]?.id), at = held?.at ?? (blade ? this.chestLamp(me) : seen ? seen.lampWorld() : rig?.muzzleWorld());
      if (at) mine = { at, dir: held?.dir ?? (seen && !blade ? seen.boreDir() : this.viewDir()), hand: me.empty, glow: me.torch.glow };
    }
    for (const p of s.players.values()) {
      if (!p.lamp || !p.alive || p.id === s.localId || !s.isVisible(p.id)) continue;
      const rig = this.rigs.get(p.id), held = p.empty ? rig?.torchLight() : null, at = held?.at ?? (!p.empty && isBlade(p.weapons[p.current]?.id) ? this.chestLamp(p) : rig?.muzzleWorld());
      if (at) people.push({ p, at, dir: held?.dir });
    }
    T.update(dt, this.stage.renderer.camera.globalPosition, mine, people);
    this.stage.viewmodel.shine(own && !me!.empty, own && me!.empty ? me!.torch.glow : 0);
    this.input.setLamp(true, own);
  }
  /** In the dark for the first time: a word on the light, until it has been on once. */
  private bornAt = 0;
  /** Another push on the weapon one has in the hands puts it away; so does its own control. Whatever needs it brings it back. */
  private handsFree(btn: Buttons, aim: { ads: boolean; fire: boolean }, me: PlayerState | null, other: boolean): void {
    const id = me?.weapons[me.current]?.id ?? '';
    if (!me || id !== this.gunWas) this.empty = false;
    this.gunWas = id;
    if (!me) return;
    if ((btn.slot >= 0 && !other && btn.slot === me.current) || btn.stow) this.empty = !this.empty;
    else if (other || btn.swap || aim.ads || btn.reload || btn.inspect || this.session.horde?.downed(me.id)) this.empty = false;
  }
  /** Whoever has a blade in the hand wears the lamp on the vest. */
  private chestLamp(p: PlayerState): Vector3 {
    const { pos, stance } = p.move, up = stance === Stance.Prone ? 0.3 : stance === Stance.Crouch ? 0.85 : 1.3;
    return new Vector3(pos.x + Math.sin(p.yaw) * 0.2, pos.y + up, pos.z + Math.cos(p.yaw) * 0.2);
  }
  private gunWas = '';
  private emptyWas = false;

  private lampHint(): InteractInfo | null {
    const t = this.session.horde && this.lamp ? this.me?.torch : null;
    if (t && !this.me!.gear.use) {
      if (t.fault) return { label: '', text: 'Light is out: strike it', icon: 'x-lamp', act: false, key: 'lamp' };
      if (t.cells > 0 && t[this.me!.empty ? 'hand' : 'gun'] < TORCH.low) return { label: '', text: 'Hold: fresh battery', icon: 'x-lamp', act: false, key: 'lamp' };
    }
    if (this.lamp || !this.stage.torches || this.settings.lampKnown || !this.settings.tutorialHints || this.session.time - this.bornAt > 14) return null;
    return { label: '', text: 'Your light', icon: 'x-lamp', act: false, key: 'lamp' };
  }

  /** Whether one wants one's light on, and whether it is the lamp in the hand; both stay so from life to life. */
  private lamp = false;
  /** The weapon is to be put away. */
  private empty = false;
  private lampDown = -1;

  /**
   * One control for all of it: pressed and let go it puts the light on or out, held the weapon goes away and the lamp comes into the hand, or back again.
   * Where lamps can fail, a press strikes the one that has gone out, and holding puts a fresh battery into one that runs low. True: do that.
   */
  private lampKey(btn: Buttons, me: PlayerState | null, dt: number): boolean {
    if (!me || !this.stage.torches) {
      this.lampDown = -1;
      return false;
    }
    const t = me.torch, has = !!this.session.horde, low = has && t[me.empty ? 'hand' : 'gun'] < TORCH.low && t.cells > 0;
    let tapped = false, fix = false;
    if (btn.lamp && !btn.lampHeld) tapped = true;
    else if (btn.lampHeld && this.lampDown < 0 && btn.lamp) this.lampDown = 0;
    else if (this.lampDown >= 0 && this.lampDown < LAMP_HOLD) {
      if (!btn.lampHeld) (tapped = true), (this.lampDown = -1);
      else if ((this.lampDown += dt) >= LAMP_HOLD) {
        if (low && this.lamp) fix = true;
        else {
          this.empty = !this.empty;
          if (!this.lamp) this.lamp = true;
          audio.own('latch', 0.3, 1.5);
        }
      }
    } else if (!btn.lampHeld) this.lampDown = -1;
    if (tapped && has && t.fault && this.lamp) fix = true;
    else if (tapped) {
      this.lamp = !this.lamp;
      audio.own('latch', 0.3, this.lamp ? 1.9 : 1.7);
    }
    if ((tapped || fix) && !this.settings.lampKnown) (this.settings.lampKnown = true), saveSettings(this.settings);
    // (the rules answer to a press, and a press has to last for a step of theirs)
    this.fixFor = fix ? 0.06 : Math.max(0, this.fixFor - dt);
    return fix || this.fixFor > 0;
  }
  private fixFor = 0;

  /** Who hangs on a rope, and where the bar in their hands is. */
  private riders(): { id: string; p: Vec3 }[] {
    const out: { id: string; p: Vec3 }[] = [];
    for (const p of this.session.players.values()) {
      const z = p.move.zip;
      if (!z || !p.alive) continue;
      if (p.id === this.session.localId && this.perspective === 'fpp') {
        out.push({ id: p.id, p: this.grasps.bar });
        continue;
      }
      const at = this.session.renderPos(p.id, { x: 0, y: 0, z: 0 }), n = Math.hypot(z.bx - z.ax, z.bz - z.az) || 1;
      out.push({ id: p.id, p: handle({ move: { eye: 0 } }, at, { x: (z.bx - z.ax) / n, y: 0, z: (z.bz - z.az) / n }) });
    }
    return out;
  }

  /** Metres to the nearest open water on a map with land; looked for twice a second, further apart the further away. */
  private shoreAt(p: Vec3, dt: number): number {
    const t = this.session.world.terrain;
    if (!t) return 1000;
    if ((this.shoreIn -= dt) > 0) return this.shore;
    this.shoreIn = 0.5;
    for (const r of [0, 8, 16, 28, 45, 70, 100, 140]) {
      for (let k = 0; k < (r ? 12 : 1); k++) {
        const x = p.x + Math.cos((k * Math.PI) / 6) * r, z = p.z + Math.sin((k * Math.PI) / 6) * r;
        if (t.heightAt(x, z) < t.waterAt(x, z) - 0.05) return (this.shore = r);
      }
    }
    return (this.shore = 1000);
  }
  private shore = 1000;
  private shoreIn = 0;

  /** The water on the ground somebody stands on, 0..1: rain and fog wet what lies open. */
  private wetAt(p: PlayerState): number {
    if (this.session.machines && this.session.machines.wet(p.move.pos) > 0.03) return 1;
    const wet = worldLight.wet;
    if (!wet) return 0;
    const at = p.move.pos, open = this.stage.mapRenderer?.openAt(at) ?? !this.session.map.zones.some((z) => z.indoor && at.x > z.min.x && at.x < z.max.x && at.y > z.min.y && at.y < z.max.y && at.z > z.min.z && at.z < z.max.z);
    return open ? wet : 0;
  }

  /** Hands, elbows and gear of somebody else, from where they are; how far each carries (m). */
  private heard(id: string, key: string, vol: number, rate: number): void {
    const p = this.session.players.get(id);
    if (!p || !this.session.isVisible(id)) return;
    const low = key === 'down' || key === 'drag' || key === 'skid' || p.move.stance === Stance.Prone;
    audio.world.other(key, id, { x: p.move.pos.x, y: p.move.pos.y + (low ? 0.2 : key === 'wheels' ? 2.2 : 1.2), z: p.move.pos.z }, vol * 1.3, rate, CARRIES[key] ?? 10);
  }

  private stepSound(p: PlayerState, local: boolean, how: 'step' | 'land' = 'step', vol = p.move.sprinting ? (local ? 0.42 : 1) : local ? 0.3 : 0.7, rate = 1): void {
    const at = p.move.pos;
    const wet = this.wetAt(p);
    this.stage.impacts?.tread(at, p.move.groundMat, wet, how === 'land' ? 1.6 : p.move.sprinting ? 1 : 0.5);
    audio.tread(p.move.groundMat, how, wet, vol, local ? undefined : { x: at.x, y: at.y, z: at.z }, how === 'land' ? 35 : 32, rate);
  }

  // ------------------------------------------------------------------ HUD
  /** What the place is called on the map of a large country. */
  private placeAt(p: Vector3): string {
    let name = '', most = 1.15;
    for (const q of this.session.map.pois!) {
      const k = Math.hypot(q.x - p.x, q.z - p.z) / q.r;
      if (k < most) (most = k), (name = q.name);
    }
    return name;
  }

  private updateHud(dt: number, zoneName: string, scoreboard: boolean): void {
    const s = this.session;
    const me = this.me;
    const cam = this.stage.renderer.camera;
    const w = me?.weapons[me.current] ?? null;
    const teams = s.mode.teams;
    const myTeam = me?.team ?? 0;
    let scoreF = 0, scoreE = 0;
    if (teams) {
      scoreF = s.teamScore[myTeam] ?? 0;
      scoreE = s.teamScore[1 - myTeam] ?? 0;
    } else if (me) {
      scoreF = me.stats.kills;
      if (this.salvage) (scoreF = this.salvage.worth), (scoreE = me.stats.kills);
      else if (this.royale) (scoreF = this.royale.alive), (scoreE = me.stats.kills);
      else scoreE = s.ranking().find((p) => p.id !== me.id)?.stats.kills ?? 0;
    }
    if (teams && !this.announcedMatchPoint && s.scoreLimit > 0) {
      const near = s.flags ? 1 : s.hill ? 10 : 5;
      for (const t of [0, 1]) {
        if (!s.rounds && (s.teamScore[t] ?? 0) >= s.scoreLimit - near && (this.lastTeamScore[t] ?? 0) < s.scoreLimit - near) {
          this.hud.callout('Match point', t === myTeam ? 'Close it out' : 'Hold the line', t === myTeam ? 'var(--h-friend)' : 'var(--h-enemy)');
          this.announcedMatchPoint = true;
        }
      }
    }
    this.lastTeamScore = [...s.teamScore];
    const spread = me && w && strikeOf(w.id, me.empty) ? 0.016 : me && w ? currentSpread(w.def, { ads: me.adsT, moving: Math.min(1, Math.hypot(me.move.vel.x, me.move.vel.z) / 6), airborne: !me.move.onGround, bloom: w.bloom, crouch: me.move.stance === Stance.Crouch, sliding: me.move.stance === Stance.Slide, prone: lies(me.move), }) : 0.03;
    // world tags + minimap
    const tags: WorldTag[] = [];
    const blips: MinimapBlip[] = [];
    const eng = this.stage.renderer.engine;
    const vw = eng.getRenderWidth(), vh = eng.getRenderHeight();
    const sx = view.w / vw, sy = view.h / vh;
    const transform = cam.getTransformationMatrix();
    const vp = new Viewport(0, 0, vw, vh);
    const project = (p: Vector3): { x: number; y: number } | null => {
      const v = Vector3.Project(p, Matrix.IdentityReadOnly, transform, vp);
      if (v.z < 0 || v.z > 1) return null;
      return { x: v.x * sx, y: v.y * sy };
    };
    const camFwd = cam.getDirection(Vector3.Forward());
    for (const p of s.players.values()) {
      if (p.id === s.localId) continue;
      const friendly = teams && p.team === myTeam;
      const loud = this.loudUntil.get(p.id);
      const heard = loud ? Math.max(0, Math.min(1, (loud.t - s.time) / 1.2)) : 0;
      if (friendly && p.alive) blips.push({ ...p.move.pos, kind: 'friend', yaw: p.yaw, loud: heard > 0.6 });
      const visible = s.isVisible(p.id);
      // a withheld enemy pings where it fired from, never where it is now
      if (!friendly && p.alive && loud && heard > 0 && !this.hunt?.hidden(p)) blips.push(visible ? { ...p.move.pos, kind: 'enemy', a: heard } : { x: loud.x, z: loud.z, kind: 'enemy', a: heard });
      if (this.hunt?.hidden(p)) continue;
      if (!p.alive || !me || !visible || p === this.watched || this.royale?.aboard(p.id)) continue;
      const head = new Vector3(p.move.pos.x, p.move.pos.y + p.move.height + 0.35, p.move.pos.z);
      const toP = head.subtract(cam.position);
      const d = toP.length();
      if (friendly) {
        if (d < 70) {
          const sp = project(head);
          if (sp) tags.push({ key: p.id, x: sp.x, y: sp.y, text: p.name, cls: 'f', hp: p.hp });
        }
      } else {
        // enemy names only when aimed at and visible – no wallhacks
        const ang = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(toP.normalizeToNew(), camFwd))));
        const isKiller = p.id === this.killerId;
        if ((ang < 0.05 + 0.6 / Math.max(4, d) || (isKiller && ang < 0.5)) && d < 90) {
          const chest = new Vector3(p.move.pos.x, p.move.pos.y + 1.2, p.move.pos.z);
          if (s.world.raycast(cam.position, norm3(chest, cam.position), d, 1 | 2) === null) {
            const sp = project(head);
            if (sp) tags.push({ key: p.id, x: sp.x, y: sp.y, text: p.name, sub: isKiller ? 'Payback' : undefined, cls: 'e' + (isKiller ? ' payback' : '') });
          }
        }
      }
    }
    if (me) blips.push({ x: me.move.pos.x, z: me.move.pos.z, kind: 'self', yaw: this.yaw });
    const marks: CompassMark[] = [];
    const col = this.hud.colors;
    const px = me?.move.pos.x ?? 0, pz = me?.move.pos.z ?? 0;
    if (!this.goals) for (const cp of s.points) {
      const def = s.map.capture.find((c) => c.id === cp.id);
      if (!def) continue;
      const own = cp.owner < 0 ? '' : cp.owner === myTeam ? ' own' : ' foe';
      const c = own === ' own' ? col.friend : own ? col.enemy : '#ffffff';
      blips.push({ x: def.pos.x, z: def.pos.z, kind: 'obj', label: def.id, color: c });
      marks.push({ dir: Math.atan2(def.pos.x - px, def.pos.z - pz), color: c, label: def.id });
      const sp = project(new Vector3(def.pos.x, def.pos.y + 2.6, def.pos.z));
      if (sp) tags.push({ key: 'cp' + def.id, x: sp.x, y: sp.y, text: def.id, sub: `${Math.round(Vector3.Distance(cam.position, new Vector3(def.pos.x, def.pos.y, def.pos.z)))} m`, cls: `obj${own}` });
    }
    if (this.works) blips.push(...this.works.blips());
    const siege = (this.siege ?? this.goals)?.marks(project, cam.position, col);
    if (siege) tags.push(...siege.tags), blips.push(...siege.blips), marks.push(...siege.marks);
    for (const t of s.tags) {
      blips.push({ x: t.pos.x, z: t.pos.z, kind: 'tag', color: t.team === myTeam ? col.friend : '#f0c15a' });
      const d = Math.hypot(t.pos.x - cam.position.x, t.pos.z - cam.position.z);
      if (d < 30) {
        const sp = project(new Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z));
        if (sp) tags.push({ key: 'tag' + t.id, x: sp.x, y: sp.y, text: t.team === myTeam ? 'Deny' : 'Confirm', cls: t.team === myTeam ? 'own' : 'pay' });
      }
    }
    if (me?.alive && !this.royale?.aloft && this.ways.arrive(px, pz) && this.settings.uiSounds) audio.play2d('ui_close', 0.3, 1.2, 'ui');
    for (const p of this.ways.list) {
      const color = wayColor(p), label = String(p.n);
      blips.push({ x: p.x, z: p.z, kind: 'way', label, color });
      marks.push({ dir: Math.atan2(p.x - px, p.z - pz), color, dot: p.n });
      const sp = project(new Vector3(p.x, Math.max(s.map.terrain?.heightAt(p.x, p.z) ?? 0, s.map.terrain?.waterAt(p.x, p.z) ?? 0) + 2.4, p.z));
      if (sp) tags.push({ key: `way${label}`, x: sp.x, y: sp.y, text: label, sub: `${Math.round(Math.hypot(p.x - px, p.z - pz))} m`, cls: `way w${label}` });
    }
    if (this.mapOpen) this.hud.drawBigMap(px, pz, this.yaw, blips, this.royale?.circles() ?? null, dt);
    const load = w?.reloading ? reloadPhase(w, s.time) : null, reloading = load ? load.r : -1, stuck = !!load && load.slip > 0;
    // pouches: a mark over each one close by, dots on the map
    for (const d of s.drops) {
      const dist2 = Math.hypot(d.pos.x - cam.position.x, d.pos.z - cam.position.z);
      if (dist2 > 26) continue;
      blips.push({ x: d.pos.x, z: d.pos.z, kind: 'drop' });
      if (dist2 > 14 || Math.abs(d.pos.y - cam.position.y) > 4) continue;
      const sp = project(new Vector3(d.pos.x, d.pos.y + 0.55, d.pos.z));
      if (sp) tags.push({ key: 'drop' + d.did, x: sp.x, y: sp.y, text: '', icon: itemIcon(d.item), cls: 'drop' });
    }
    // live frag grenades: a dot on the map, a warning mark when one lies close
    const threats: { dir: number; dist: number }[] = [];
    if (me?.alive) {
      for (const g of this.stage.gearFx.live()) {
        const by = s.players.get(g.by);
        const mine = g.by === s.localId, harmful = mine || !by || !teams || by.team !== myTeam;
        const dx = g.pos.x - px, dz = g.pos.z - pz, d = Math.hypot(dx, dz, g.pos.y - me.move.pos.y);
        if (d < 40 && (mine || !harmful || d < 14)) blips.push({ x: g.pos.x, z: g.pos.z, kind: 'nade' });
        if (g.kind === 'frag' && harmful && d < 9 && (!mine || g.fuse < 2.9)) threats.push({ dir: Math.atan2(dx, dz), dist: d });
      }
      threats.sort((a, b) => a.dist - b.dist);
      threats.length = Math.min(threats.length, 3);
    }
    const ctxAct = me?.alive ? (this.contextAction(me) ?? this.lampHint()) : null;
    const slots = me?.alive ? me.weapons.map((wp, i) => weaponInfo(wp, i === me.current, reloading, me.empty && i === me.current)) : [];
    const items = me?.alive ? (this.hunt?.items() ?? this.hudItems(me)) : null;
    // touch HUD: the context button, weapon cards with ammo, items, cooldown rings on reload and melee
    if (this.input.touchActive) {
      this.input.setContext(ctxAct?.act ? ctxAct.label : '', ctxAct?.icon ?? '', s.mode.perspective !== 'fpp', !!me?.alive && !!me.gear.ready);
      this.input.setGuise(this.hunt?.hiding ? HuntPlay.BUTTONS : null);
      this.input.setSlots(slots);
      if (items && me) this.input.setItems(items, me.gear.count, { nade: this.nadeSel, med: this.medSel });
      this.input.setCooldown('reload', reloading >= 0 ? 1 - reloading : 0);
      this.input.setNow('reload', stuck);
      this.input.setCooldown('melee', me?.alive ? (me.meleeNext - s.time) / (strikeOf(w?.id ?? '', me.empty)?.rest ?? MELEE.cooldown) : 0);
    }
    const clock = this.siege?.clock ?? this.royale?.clock ?? this.hunt?.clock;
    if (this.hunt) this.hunt.prompts = this.input.prompts;
    if (this.night) (scoreF = this.night.round), (scoreE = this.night.marks0);
    const frame: HudFrame = {
      me,
      weapon: w,
      time: s.time,
      spread,
      fov: cam.fov,
      // first person aims through the sight; over the shoulder the crosshair has to stay
      ads: this.perspective === 'fpp' && me ? s.own.ads : 0,
      sprinting: !!me?.move.sprinting,
      glass: me?.alive ? this.glassText : '',
      breath: this.perspective === 'fpp' && me && w && magnifies(w.def) && s.own.ads > 0.9
        ? { air: this.breath.air, held: this.holding && !this.breath.spent, tip: this.lastAim.waiting && this.letGo < 2 ? 'release' : this.breaths < 2 && this.breath.air > 0.99 && this.input.prompts.device !== 'touch' ? 'hold' : '' } : null,
      modeShort: s.mode.short,
      teams,
      scoreF,
      scoreE,
      scoreLimit: s.scoreLimit,
      timeLeft: this.night ? this.night.left : clock ? clock.left : s.timeLimit > 0 ? s.timeLimit - s.time : -1,
      line: this.siege?.clock?.line ?? this.goals?.line,
      late: clock?.late,
      work: this.siege?.work ?? this.night?.work ?? this.salvage?.work ?? this.works?.work ?? null,
      watching: this.watched?.name ?? null,
      objective: this.siege ? this.siege.objective : this.goals ? this.goals.objective : s.mode.id === 'dom' ? 'Capture and hold the beacons' : s.mode.id === 'kc' ? 'Collect enemy tags · deny yours' : s.mode.id === 'training' ? 'Training · no limits' : '',
      zoneName,
      yaw: this.yaw,
      pos: { x: me?.move.pos.x ?? 0, y: me?.move.pos.y ?? 0, z: me?.move.pos.z ?? 0 },
      blips,
      tags,
      points: this.goals ? this.goals.chips : s.points,
      myTeam,
      protect: !!me && me.alive && s.time < me.protectUntil,
      reloading,
      stuck,
      lowHp: me?.alive && me.hp < 55 ? ((55 - me.hp) / 55) * 0.85 : 0,
      slots,
      items,
      interact: ctxAct,
      compass: compassOn(this.settings, this.hud.hasBigMap),
      marks,
      threats,
      prompts: this.input.prompts,
      ...(this.night ? { counts: ['Round', 'Marks'] as [string, string] } : {}),
      torch: s.horde && me ? { left: me.torch[me.empty ? 'hand' : 'gun'], cells: me.torch.cells, fault: me.torch.fault, on: this.lamp } : null,
      ...(this.royale ? { armorMax: me ? s.royale!.armorMax(me.id) : undefined, air: this.royale.airState(), outside: this.royale.outside(), circles: this.royale.circles(), counts: [this.salvage ? 'Goods' : 'Alive', 'Kills'] as [string, string] } : {}),
    };
    this.hud.placed(this.royale && !this.salvage && me && !me.alive && this.deathInfo && !s.ended ? { place: this.royale.place, of: s.players.size, watching: !!this.watched } : null, this.input.prompts);
    const ni = s.netInfo();
    this.hud.update(frame, dt, '', ni ? `${ni.server} · ${ni.ping} ms${ni.loss > 0 ? ` · ${(ni.loss * 100).toFixed(0)}% loss` : ''}` : '');
    if (scoreboard !== this.scoreboardOn || (scoreboard && Math.floor(s.time * 4) !== Math.floor((s.time - dt) * 4))) {
      this.scoreboardOn = scoreboard;
      this.hud.showScoreboard(scoreboard
        ? { mode: s.mode.name, place: s.map.name, rows: s.ranking(), myId: s.localId, teams, myTeam, teamScore: s.teamScore, limit: s.scoreLimit, timeLeft: s.timeLimit > 0 ? s.timeLimit - s.time : -1, ping: (id) => s.pingOf(id) }
        : null);
    }
  }

  /** Item slots for the HUD: what a press of each control would use, and how far a running one is. */
  private hudItems(me: PlayerState): HudItems {
    const g = me.gear, now = this.session.time;
    const k = g.use ? Math.max(0.01, Math.min(1, (now - g.use.start) / Math.max(0.1, g.use.end - g.use.start))) : 0;
    const med = g.use && g.use.item in MEDS ? (g.use.item as MedId) : (pickMed(g, me.hp, this.medSel) ?? MED_IDS[this.medSel] ?? MED_IDS.find((id) => g.count[id] > 0) ?? 'bandage');
    const thr = g.ready?.item ?? pickThrow(g, this.nadeSel) ?? THROW_IDS[this.nadeSel]!;
    const useMed = !!g.use && g.use.item in MEDS;
    return {
      nade: { icon: itemIcon(thr), count: g.count[thr], active: !!g.ready },
      med: { icon: itemIcon(med), count: g.count[med], active: useMed, off: !useMed && !pickMed(g, me.hp, this.medSel), use: useMed ? k : 0 },
      plate: { icon: 'plate', count: g.count.plate, active: g.use?.item === 'plate', off: g.armor >= (this.session.royale?.armorMax(me.id) ?? PLATE.max) && g.use?.item !== 'plate', use: g.use?.item === 'plate' ? k : 0 },
    };
  }

  dispose(): void {
    document.documentElement.removeAttribute('data-aloft');
    this.hud.bag.open && this.showBag(false);
    uiState.enterMenu();
    audio.world.clear();
    this.stage.wreck.fx.onSound = this.stage.wreck.fires.onBurn = null;
    for (const r of this.rigs.values()) r.dispose();
    this.rigs.clear();
    this.figures.clear();
    this.stage.contact?.clear();
    this.hud.el.remove();
    this.death.dispose();
    this.siege?.dispose();
    this.goals?.dispose();
    this.works?.dispose();
    this.stage.objectives.clear();
    this.input.enabled = false;
    this.input.showMapButton(false);
    this.session.dispose();
  }
}

/** Everything that acts in the world is off while an overlay owns the screen. */
function blockActions(b: Buttons): void {
  b.fire = false;
  b.adsHeld = false;
  b.adsTap = false;
  b.jump = false;
  b.jumpTap = false;
  b.crouchHeld = false;
  b.crouchTap = false;
  b.proneHeld = false;
  b.proneTap = false;
  b.reload = false;
  b.swap = false;
  b.slot = -1;
  b.melee = false;
  b.inspect = false;
  b.lamp = false;
  b.interact = false;
  b.throwHeld = false;
  b.cancel = false;
  b.heal = false;
  b.plate = false;
  b.nextNade = b.nextMed = false;
  b.pickNade = b.pickMed = -1;
  b.perspective = false;
}

function dist(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
function norm(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  const d = dist(a, b) || 1;
  return { x: (a.x - b.x) / d, y: (a.y - b.y) / d, z: (a.z - b.z) / d };
}
function norm3(a: Vector3, b: Vector3): Vector3 {
  return a.subtract(b).normalize();
}
function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/**
 * Visual aim fraction from the simulation's: 'fast' eases out (the sights snap up), 'normal' is a
 * smoothstep, 'smooth' also trails a little. Only FOV and weapon motion use it.
 */
export function visualAds(prev: number, adsT: number, speed: AdsSpeed, dt: number): number {
  if (speed === 'fast') return 1 - (1 - adsT) * (1 - adsT);
  const e = adsT * adsT * (3 - 2 * adsT);
  if (speed === 'normal') return e;
  return prev + (e - prev) * (1 - Math.exp(-dt * 14));
}
