import { Color3, Matrix, Vector3, Viewport } from '../engine/babylon';
import {
  currentSpread,
  emptyPlayerInput,
  eyeHeight,
  FACTIONS,
  MEDALS,
  MELEE,
  MoveEvent,
  Stance,
  WEAPONS,
  zoneAt,
  type GameEvent,
  type PlayerInput,
  type PlayerState,
  type Profile,
} from '@frontline/game-core';
import { audio } from '../audio/audio';
import type { Settings } from '../core/store';
import { CharacterRig, type JointName } from '../engine/characters';
import { renderMinimap } from '../engine/mapRenderer';
import { drawLabels } from '../engine/islandMap';
import type { Stage } from '../engine/stage';
import { DeathScreen } from '../ui/deathScreen';
import { Hud, type HudFrame, type MinimapBlip, type WorldTag } from '../ui/hud';
import { uiState } from '../ui/uiState';
import type { Buttons, Input } from './input';
import { AimController, aimPolicy, StanceController, type AdsSpeed } from './controls';
import type { Session } from './session';
import { CameraMotion, strideFor } from './cameraMotion';
import { coolBarrel, flashFor, FLASH_STYLES, type FlashClass, type MuzzleDevice } from '../engine/muzzleFx';

const MEDAL_BY_NAME = new Map(Object.values(MEDALS).map((m) => [m.name, m.id]));

export interface MatchSummary {
  session: Session;
  me: PlayerState;
  won: boolean;
  draw: boolean;
  weaponKills: Record<string, number>;
  weaponXp: Record<string, number>;
  duration: number;
}

interface DamageEntry {
  name: string;
  dmg: number;
  hits: number;
  weapon: string;
}

export class Game {
  readonly hud: Hud;
  private yaw = 0;
  private pitch = 0;
  private recoilRecover = 0;
  private visKick = 0;
  private visKickV = 0;
  private eyeH = 1.62;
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
  private perspective: 'fpp' | 'tpp';
  private tppProne = 0;
  private tppDist = 2.6;
  private paused = false;
  private ended = false;
  private endTimer = 0;
  private dmgLog = new Map<string, DamageEntry>();
  private death: DeathScreen;
  private killerId: string | null = null;
  private deathInfo: { killer: PlayerState | null; weapon: string; hs: boolean; dist: number } | null = null;
  private steps = new Map<string, { dist: number; last: { x: number; z: number } }>();
  /** enemy id → until when it shows on the minimap, and where it fired from */
  private loudUntil = new Map<string, { t: number; x: number; z: number }>();
  private weaponKills: Record<string, number> = {};
  private weaponXp: Record<string, number> = {};
  private matchXp = 0;
  private heartbeatT = 0;
  private lastLookDX = 0;
  private lastLookDY = 0;
  private tmp = { x: 0, y: 0, z: 0 };
  private startTime = performance.now();
  private hadFirstSpawn = false;
  private radioNext = 0;
  private equipStart = 0;
  private reloadStart = 0;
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
  /** What the aim and stance controllers decided last frame (tests, HUD). */
  lastAim: { ads: boolean; fire: boolean; source: string } = { ads: false, fire: false, source: 'none' };
  private announcedMatchPoint = false;
  onEnd: ((s: MatchSummary) => void) | null = null;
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
    for (const i of session.destroyed) stage.mapRenderer.destroyBox(i);
    // ~6 px per metre at 2x: matches the HUD minimap's zoom on high-DPI screens
    // the island's map is drawn once at ~2.3 m per pixel; the minimap shows 160 m around you
    if (session.map.terrain) {
      const img = renderMinimap(session.map, 1720);
      this.hud.setMinimap(img, 160);
      this.hud.setBigMap(img, session.map.name, (ctx, X, Z, px) => drawLabels(ctx, session.map, X, Z, px * 1.7));
      input.showMapButton(true);
    }
    else this.hud.setMinimap(renderMinimap(session.map, Math.round(512 * Math.min(2, Math.max(1, window.devicePixelRatio || 1)))));
    this.death = new DeathScreen(uiRoot);
    this.motion = new CameraMotion(settings.motion);
    this.perspective = session.mode.perspective === 'fpp' ? 'fpp' : settings.perspective;
    stage.setVariant(session.scenario.operation.map === session.map.id ? session.scenario.operation.variant : 'storm_night');
    stage.objectives.clear();
    if (session.mode.id === 'dom') stage.objectives.setupBeacons(session.map.capture);
    const v = stage.atmosphere.variant;
    audio.startAmbience(v.rain, v.wind, true, session.map.env ?? 'sea', v.id === 'fog_dawn');
    audio.setMusic('match', FACTIONS[this.me?.faction ?? 'pmpd'] ?? null);
    audio.occlusionTest = (a, b) => !session.world.raycast(a, norm(b, a), dist(a, b) - 0.3, 1 | 2);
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

  get me(): PlayerState | null {
    return this.session.players.get(this.session.localId) ?? null;
  }

  private applyLocalWeapon(me: PlayerState): void {
    const w = me.weapons[me.current]!;
    this.stage.viewmodel.setCamo(this.stage.camo(this.profile.camos[w.id]));
    this.stage.viewmodel.setWeapon(w.id, w.loadout, w.def);
    this.equipStart = performance.now();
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

  // ------------------------------------------------------------------ main loop
  frame(dtRaw: number): void {
    const dt = Math.min(0.1, dtRaw);
    const s = this.session;
    const btn = this.input.poll();
    let look = this.input.consumeLook();
    if (btn.pause && !this.ended) {
      if (this.hud.bigMapOpen) this.hud.showBigMap(false);
      else if (this.boardToggled) this.boardToggled = false;
      else this.setPaused(!this.paused);
    }
    if (btn.map && this.hud.hasBigMap && !this.paused) this.hud.showBigMap(!this.hud.bigMapOpen);
    const me = this.me;
    const alive = !!me?.alive;
    // overlays own the screen: the UI state decides which controls and inputs reach the game
    if (btn.scoreboardTap && !this.paused) this.boardToggled = !this.boardToggled;
    if (this.hud.bigMapOpen) this.boardToggled = false;
    this.boardOpen = !this.ended && !this.paused && (btn.scoreboard || this.boardToggled);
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
    const zoom = w ? 1 - (1 - w.def.adsZoom) * ads : 1;
    const aimMul = w?.def.scope ? this.settings.scopeSens : this.settings.adsSens;
    const sensK = (1 - ads) + ads * aimMul * zoom;
    if (!this.paused && alive) {
      this.yaw += look.dx * sensK;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + look.dy * sensK));
      // partial recoil recovery while not firing
      if (!this.lastAim.fire && this.recoilRecover > 0) {
        const r = Math.min(this.recoilRecover, (w?.def.recoil.recovery ?? 6) * 0.08 * dt * 3);
        this.pitch += r;
        this.recoilRecover -= r;
      }
      if (this.lastAim.fire) this.recoilRecover *= Math.exp(-dt * 1.5);
    }
    this.lastLookDX = look.dx * 450;
    this.lastLookDY = look.dy * 450;
    const prevSlot = this.slot;
    if (btn.swap && me) this.slot = me.current === 0 ? 1 : 0;
    if (btn.slot >= 0 && me && btn.slot < me.weapons.length) this.slot = btn.slot;
    if (this.slot !== prevSlot && this.settings.uiSounds) audio.play2d('ui_select', 0.22, 1, 'ui');
    if (btn.perspective && s.mode.perspective !== 'fpp') {
      this.perspective = this.perspective === 'fpp' ? 'tpp' : 'fpp';
    }
    // stance toggles and Smart Aim-on-Fire (touch keeps stance buttons as toggles whatever the setting)
    const sprintNow = btn.sprint && btn.fwd > 0.3;
    const sprintStart = sprintNow && !this.prevSprint;
    this.prevSprint = sprintNow;
    const stance = this.stance.step({
      crouchTap: btn.crouchTap, crouchHeld: btn.crouchHeld && !(btn.device === 'touch'), proneTap: btn.proneTap, proneHeld: btn.proneHeld,
      jumpTap: btn.jumpTap, sprintStart, toggle: this.settings.toggleCrouch || btn.device === 'touch',
    });
    const mv = me?.move;
    const canAim = alive && !!mv && mv.stance !== Stance.Slide && !mv.mantle && !mv.zip && !mv.ladder && !this.paused;
    const prefs = this.settings.aim[btn.device] ?? this.settings.aim.kbm;
    const aim = this.aim.step(prefs, { dt, fire: btn.fire, adsHeld: btn.adsHeld, adsTap: btn.adsTap, sprintStart, swapped: this.slot !== prevSlot, adsT: me?.adsT ?? 0, canAim }, w ? aimPolicy(w.def) : 'raise');
    this.lastAim = aim;
    this.input.setTouchState({ ads: aim.ads, crouch: stance.crouch, prone: stance.prone, sprint: sprintNow });
    // context action (zipline, ladder): the interact control does what the prompt says
    const ctx = me?.alive ? this.contextAction(me) : null;
    const ctxJump = btn.interact && ctx?.act === 'jump';
    const ctxCrouch = btn.interact && ctx?.act === 'crouch';
    // weapon inspect: started by its control, ended by anything that needs the weapon
    if (btn.inspect && alive && !w?.reloading) this.inspectT = this.inspectT > 0 ? 0 : 2.4;
    if (this.inspectT > 0 && (aim.ads || aim.fire || btn.reload || sprintNow || btn.melee || this.slot !== prevSlot)) this.inspectT = 0;
    this.inspectT = Math.max(0, this.inspectT - dt);
    this.meleeT = Math.max(0, this.meleeT - dt);
    const inp: PlayerInput = this.paused || !alive
      ? { ...emptyPlayerInput(), yaw: this.yaw, pitch: this.pitch, slot: this.slot, seq: ++this.seq }
      : {
          fwd: btn.fwd,
          right: btn.right,
          jump: btn.jump || ctxJump,
          crouch: stance.crouch || ctxCrouch,
          prone: stance.prone,
          sprint: sprintNow,
          ads: aim.ads,
          yaw: this.yaw,
          pitch: this.pitch,
          fire: aim.fire,
          reload: btn.reload,
          melee: btn.melee,
          slot: this.slot,
          seq: ++this.seq,
        };
    const offlinePause = this.paused && s.kind === 'offline';
    if (!offlinePause) s.update(dt, inp);
    for (const ev of s.drainEvents()) this.onEvent(ev);
    if (!this.hadFirstSpawn && me?.alive) {
      this.hadFirstSpawn = true;
      this.yaw = me.yaw;
    }
    // world
    this.updateRigs(dt);
    this.updateCamera(dt);
    const cam = this.stage.renderer.camera;
    this.stage.mapRenderer.update(dt, this.stage.atmosphere.lightningFlash, cam.position);
    this.stage.staticWorld?.update(cam.position);
    const zone = zoneAt(s.map, { x: cam.position.x, y: cam.position.y, z: cam.position.z });
    this.stage.atmosphere.indoor = !!zone?.indoor;
    const ground = s.world.groundHeight(cam.position.x, cam.position.z, cam.position.y, 8) ?? -999;
    this.stage.atmosphere.update(dt, cam.position, ground);
    this.stage.effects.update(dt);
    this.stage.objectives.syncTags(s.tags, (t) => this.teamColor(t));
    this.stage.objectives.update(dt);
    if (s.mode.id === 'dom') {
      for (const p of s.points) {
        const c = p.owner < 0 ? new Color3(0.9, 0.9, 0.9) : this.teamColor(p.owner);
        this.stage.objectives.setBeacon(p.id, c, p.contested || (p.progress > 0 && p.capTeam !== p.owner));
      }
    }
    const fwd = cam.getDirection(Vector3.Forward());
    audio.setListener(cam.position, fwd, zone?.reverb ?? 'outdoor', !!zone?.indoor);
    audio.setHum(cam.position.y < -1 ? 0.12 : zone?.indoor ? 0.05 : 0);
    // footsteps
    this.footsteps();
    // HUD + death screen
    this.updateHud(dt, zone?.name ?? '', this.boardOpen);
    if (this.hud.bigMapOpen && me) this.hud.drawBigMap(me.move.pos.x, me.move.pos.z, this.yaw);
    if (me && !me.alive && this.deathInfo) this.death.update(s.time, me.respawnAt);
    // low hp heartbeat
    if (me?.alive && me.hp < 30) {
      this.heartbeatT -= dt;
      if (this.heartbeatT <= 0) {
        audio.play2d('heartbeat', 0.6);
        this.heartbeatT = 0.95;
      }
    }
    // end of match
    if (s.ended && !this.ended) {
      this.ended = true;
      this.endTimer = 3.2;
      const won = s.mode.teams ? s.winner === me?.team : s.winnerId === s.localId;
      this.hud.callout(won ? 'VICTORY' : s.winner === -1 && s.mode.teams ? 'DRAW' : 'DEFEAT', s.mode.teams ? `${s.teamScore[me?.team ?? 0]} — ${s.teamScore[1 - (me?.team ?? 0)]}` : '', won ? 'var(--gold)' : '');
      audio.sting(won ? 'win' : 'loss');
      this.input.enabled = false;
      this.boardToggled = false;
      uiState.set('MATCH_END_SCREEN', true);
    }
    if (this.ended) {
      this.endTimer -= dt;
      if (this.endTimer <= 0 && this.onEnd && me) {
        const cb = this.onEnd;
        this.onEnd = null;
        const won = s.mode.teams ? s.winner === me.team : s.winnerId === s.localId;
        cb({ session: s, me, won, draw: s.mode.teams && s.winner === -1, weaponKills: this.weaponKills, weaponXp: this.weaponXp, duration: (performance.now() - this.startTime) / 1000 });
      }
    }
    this.stage.renderer.govern(dtRaw * 1000, this.settings.quality === 'auto');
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
    this.hud.radio(`${f.voice.callsign} · ${speaker.name}`, lines[Math.floor(Math.random() * lines.length)]!, this.session.mode.teams ? 'var(--friend)' : 'var(--accent)');
    audio.play2d('radio', 0.45 * this.settings.voice, 1, 'ui');
  }

  /**
   * Ladder / zipline context: the hint under the crosshair, and what the interact control does
   * (touch shows it as a context button).
   */
  private contextAction(me: PlayerState): { prompt: string; label: string; icon: string; act: 'jump' | 'crouch' | null } | null {
    const m = me.move;
    const touch = this.input.touchActive;
    const jump = touch ? 'JUMP' : this.input.profile === 'gamepad' ? 'A' : 'SPACE';
    const use = touch ? 'the hand button' : this.input.profile === 'gamepad' ? 'A' : 'F';
    if (m.zip) return { prompt: `Crouch or ${use} to drop`, label: 'DROP', icon: 'arrow-down', act: 'crouch' };
    if (m.ladder) return { prompt: `${jump} to let go`, label: 'LET GO', icon: 'arrow-up', act: 'jump' };
    const p = m.pos;
    const w = this.session.world;
    const z = w.volumeAt('zipline', p.x, p.y, p.z, 0, 2.5);
    if (z?.a && z.b) {
      const dx = z.b.x - z.a.x, dz = z.b.z - z.a.z;
      const k = Math.max(0, Math.min(1, ((p.x - z.a.x) * dx + (p.z - z.a.z) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
      const cx = z.a.x + dx * k, cz = z.a.z + dz * k, cy = z.a.y + (z.b.y - z.a.y) * k;
      const hang = cy - p.y;
      if (Math.hypot(p.x - cx, p.z - cz) < 1.2 && hang > 1.3 && hang < 3.2) return { prompt: `${jump} or ${use} to ride the zipline`, label: 'ZIPLINE', icon: 'open-the-door', act: 'jump' };
    }
    if (w.volumeAt('ladder', p.x, p.y, p.z, 0.6, 0.2)) return { prompt: 'Walk into the ladder to climb', label: '', icon: '', act: null };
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
        const def = WEAPONS[ev.w];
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
          this.stage.viewmodel.fire();
          muzzle = this.stage.viewmodel.muzzleWorld();
          this.stage.effects.smoke(muzzle, this.viewDir(), fx.smoke * 0.6);
          const ej = this.stage.viewmodel.ejectWorld();
          if (def && def.class !== 'SHOTGUN' && def.class !== 'SNIPER') this.stage.effects.casing(ej.pos, ej.dir, def.class === 'DMR');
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
        if (!ev.sup) this.stage.effects.muzzleLight(muzzle, (local ? 1 : 0.8) * fx.light);
        audio.shot(ev.w, ev.o, local, ev.sup);
        if (shooter && !ev.sup) this.loudUntil.set(ev.id, { t: s.time + 2, x: ev.o.x, z: ev.o.z });
        ev.e.forEach((end, i) => {
          if (i > 2 && def?.class === 'SHOTGUN') return;
          const to = new Vector3(end.x, end.y, end.z);
          this.stage.effects.tracer(muzzle, to, def?.class ?? 'AR', local);
          // near-miss crack
          if (!local && me?.alive && shooter && s.isEnemy(shooter, me)) {
            const eye = new Vector3(me.move.pos.x, me.move.pos.y + 1.5, me.move.pos.z);
            const o = new Vector3(ev.o.x, ev.o.y, ev.o.z);
            const d = to.subtract(o);
            const len = d.length();
            const t = Math.max(0, Math.min(len, Vector3.Dot(eye.subtract(o), d.normalize())));
            const closest = o.add(d.normalize().scale(t));
            if (Vector3.Distance(closest, eye) < 1.6 && t > 3) audio.play3d('whizz', closest, { vol: 0.8, ref: 2 });
          }
        });
        const dir = new Vector3(ev.e[0]!.x - ev.o.x, ev.e[0]!.y - ev.o.y, ev.e[0]!.z - ev.o.z).normalize();
        ev.imp.forEach((imp, i) => {
          this.stage.effects.impact(imp, dir);
          if (i < 2) {
            const m = imp.mat as string;
            audio.play3d(m === 'metal' || m === 'grate' ? 'imp_metal' : m === 'water' ? 'imp_water' : 'imp_soft', imp.point, { vol: 0.5, ref: 2, maxDist: 40 });
          }
        });
        break;
      }
      case 'hit': {
        const victim = s.players.get(ev.v);
        const rig = this.rigs.get(ev.v);
        if (rig) rig.hitFlash = 1;
        if (victim) {
          const c = { x: victim.move.pos.x, y: victim.move.pos.y + (ev.zone === 'head' ? 1.65 : ev.zone === 'legs' ? 0.6 : 1.2), z: victim.move.pos.z };
          this.stage.effects.impact({ point: c, normal: norm(ev.from, c), mat: 'metal', pen: false }, Vector3.Zero(), true);
        }
        if (ev.a === myId && ev.v !== myId) {
          if (ev.hp > 0) {
            this.hud.hitmarker(ev.zone === 'head' ? 'head' : 'hit');
            this.buzz(ev.zone === 'head' ? 18 : 10);
            audio.play2d(ev.zone === 'head' ? 'hit_head' : 'hit', 0.9, 1, 'ui');
          }
        }
        if (ev.v === myId) {
          const a = s.players.get(ev.a);
          const ang = Math.atan2(ev.from.x - (me?.move.pos.x ?? 0), ev.from.z - (me?.move.pos.z ?? 0)) - this.yaw;
          this.hud.damageFrom(ang);
          this.hud.flash(0.06);
          audio.play2d('hurt', 0.8);
          this.buzz(35);
          this.visKickV -= 4;
          if (a) {
            const e = this.dmgLog.get(a.id) ?? { name: a.name, dmg: 0, hits: 0, weapon: a.weapons[a.current]?.id ?? '' };
            e.dmg += ev.dmg;
            e.hits++;
            this.dmgLog.set(a.id, e);
          }
          if (this.stage.renderer.pipeline) this.stage.renderer.pipeline.chromaticAberration.aberrationAmount = 40;
        }
        break;
      }
      case 'kill': {
        const k = ev.k ? s.players.get(ev.k) ?? null : null;
        const v = s.players.get(ev.v);
        if (!v) break;
        this.hud.killfeed(k, v, ev.w, ev.hs, myId, me?.team ?? 0, s.mode.teams);
        const rig = this.rigs.get(ev.v);
        if (rig && this.stage.renderer.quality.ragdolls && this.stage.staticWorld?.ready(v.move.pos.x, v.move.pos.z)) {
          const from = k ? new Vector3(k.move.pos.x, k.move.pos.y + 1.4, k.move.pos.z) : new Vector3(v.move.pos.x, v.move.pos.y + 3, v.move.pos.z);
          const to = new Vector3(v.move.pos.x, v.move.pos.y + 1.2, v.move.pos.z);
          const dir = to.subtract(from).normalize();
          const power = (WEAPONS[ev.w]?.class === 'SHOTGUN' || WEAPONS[ev.w]?.class === 'SNIPER' ? 90 : 45) * (ev.hs ? 0.8 : 1);
          const joint: JointName = ev.hs ? 'j_head' : 'j_chest';
          const vel = new Vector3(v.move.vel.x, Math.max(0, v.move.vel.y), v.move.vel.z);
          try {
            rig.startRagdoll(dir.scale(power).add(new Vector3(0, 12, 0)), joint, vel);
          } catch (e) {
            console.warn('ragdoll failed', e);
          }
        }
        if (ev.k === myId && ev.v !== myId) {
          this.hud.hitmarker('kill');
          this.buzz([25, 40, 25]);
          audio.play2d(ev.hs ? 'kill_head' : 'kill', 0.9, 1, 'ui');
          this.weaponKills[ev.w] = (this.weaponKills[ev.w] ?? 0) + 1;
          if (ev.medals.includes('first_blood')) this.hud.callout('FIRST BLOOD', 'The harbour is awake', 'var(--accent)');
          if (ev.medals.includes('payback')) this.hud.callout('PAYBACK', `${v.name} won't forget that`, 'var(--gold)');
          if (ev.medals.includes('streak5')) this.hud.callout('BOUNTY ON YOU', 'Every enemy wants your tag now', 'var(--accent)');
          if (ev.medals.includes('bounty')) this.hud.callout('BOUNTY CLAIMED', '', 'var(--gold)');
          if (me && me.stats.streak >= 3 && me.stats.streak % 3 === 0) audio.sting('streak');
          if (!ev.medals.some((m) => m === 'first_blood' || m === 'payback' || m === 'streak5' || m === 'bounty')) this.radio(me, 'kill', 0.3);
        } else if (k && me && k.id !== myId && s.mode.teams && k.team === me.team && ev.v !== myId) {
          this.radio(k, 'kill', 0.14);
        }
        if (ev.v === myId) {
          this.killerId = ev.k || null;
          this.deathInfo = { killer: k, weapon: ev.w, hs: ev.hs, dist: ev.dist };
          this.death.show({
            killer: k,
            weapon: ev.w,
            hs: ev.hs,
            dist: ev.dist,
            dmg: [...this.dmgLog.values()],
            me: v,
            profile: this.profile,
            matchXp: this.matchXp,
            weaponXp: this.weaponXp,
            currentWeapon: v.weapons[v.current]?.id ?? 'kv7',
            killerHp: k ? Math.max(0, Math.round(k.hp)) : 0,
            mode: s.mode,
          });
          this.stage.viewmodel.setHidden(true);
          this.stage.effects.clearTracers();
          this.recoilRecover = 0;
          this.motion.reset();
          this.barrelHeat = 0;
        }
        break;
      }
      case 'spawn': {
        const rig = this.rigs.get(ev.id);
        rig?.reset();
        if (ev.id === myId && me) {
          this.yaw = me.yaw;
          this.pitch = 0;
          this.recoilRecover = 0;
          this.stage.effects.clearTracers();
          this.motion.reset();
          this.barrelHeat = 0;
          this.dmgLog.clear();
          this.deathInfo = null;
          this.death.hide();
          this.slot = me.current;
          this.stage.viewmodel.setHidden(this.perspective !== 'fpp');
          this.applyLocalWeapon(me);
          this.input.resetToggles();
          this.aim.reset();
          this.stance.reset();
          this.inspectT = this.meleeT = 0;
          if (this.settings.tutorialHints && !this.profile.tutorialDone && this.hadFirstSpawn === false) {
            this.hud.callout(s.scenario.operation.codename, s.mode.desc);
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
          this.meleeT = 0.45;
          this.inspectT = 0;
          audio.play2d('melee_swing', 0.55);
          if (ev.v) {
            audio.play2d('melee_hit', 0.8);
            this.buzz(20);
          }
        } else {
          this.rigs.get(ev.id)?.strike();
          audio.play3d(ev.v ? 'melee_hit' : 'melee_swing', at, { vol: 0.6, ref: 2, maxDist: 25 });
        }
        break;
      }
      case 'swap': {
        const p = s.players.get(ev.id);
        if (!p) break;
        if (ev.id === myId) {
          this.applyLocalWeapon(p);
          audio.play2d('swap', 0.6);
        }
        break;
      }
      case 'reload': {
        const p = s.players.get(ev.id);
        if (!p) break;
        const w = p.weapons[p.current]!;
        if (ev.id === myId) {
          if (w.mag === 0) this.radio(p, 'reload', 0.12);
          this.reloadStart = s.time;
          const dur = w.reloading ? w.reloadEnd - s.time : 2;
          if (w.def.perShellReload) {
            audio.play2d('shell', 0.6);
          } else {
            audio.play2d('magout', 0.6);
            setTimeout(() => audio.play2d('magin', 0.7), Math.max(200, dur * 600));
            if (w.def.class === 'SNIPER' || w.def.class === 'DMR') setTimeout(() => audio.play2d('bolt', 0.6), Math.max(300, dur * 900));
          }
        } else {
          audio.play3d('magout', { x: p.move.pos.x, y: p.move.pos.y + 1.2, z: p.move.pos.z }, { vol: 0.5, ref: 1.5, maxDist: 25 });
        }
        break;
      }
      case 'empty':
        if (ev.id === myId) audio.play2d('dry', 0.6, 1, 'sfx', 0.25);
        break;
      case 'xp':
        if (ev.id === myId) {
          this.matchXp += ev.amount;
          const cw = me?.weapons[me.current]?.id;
          if (cw) this.weaponXp[cw] = (this.weaponXp[cw] ?? 0) + ev.amount;
          const medal = MEDAL_BY_NAME.get(ev.reason);
          if (medal) {
            this.hud.medal(medal, ev.amount);
            const tier = MEDALS[medal]?.tier ?? 1;
            audio.play2d(`medal${tier}`, 0.55, 1, 'ui');
            if (medal === 'second_wind') this.hud.callout('SECOND WIND', 'Double XP until your next kill — you got this', 'var(--accent-2)');
            if (medal === 'comeback') this.hud.callout('COMEBACK', '', 'var(--accent-2)');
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
            this.stage.viewmodel.land(sp * this.settings.motion.weaponSway);
            audio.play2d('land', Math.min(1, 0.3 + sp / 14));
          } else {
            this.rigs.get(ev.id)?.land(sp);
            audio.play3d('land', pos, { vol: 0.7, ref: 2, maxDist: 35 });
          }
        }
        if (ev.ev & MoveEvent.SlideStart) {
          if (ev.id === myId) audio.play2d('slide', 0.55);
          else audio.play3d('slide', pos, { vol: 0.6, ref: 2, maxDist: 30 });
        }
        if (ev.ev & (MoveEvent.Mantle | MoveEvent.Vault) && ev.id === myId) audio.play2d('swap', 0.4, 0.8);
        if (ev.ev & MoveEvent.Jump && ev.id === myId) audio.play2d(`step_${p.move.groundMat === 'grate' ? 'grate' : 'metal'}`, 0.35, 0.9);
        break;
      }
      case 'tagTaken':
        if (ev.by === myId) audio.play2d(ev.confirm ? 'ui_confirm' : 'medal1', 0.6, 1, 'ui');
        break;
      case 'destroy': {
        const b = s.map.boxes[ev.i];
        if (b) {
          s.world.disable(b);
          this.stage.mapRenderer.destroyBox(ev.i);
          const c = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
          audio.play3d('imp_soft', c, { vol: 1, ref: 3, maxDist: 50 });
        }
        break;
      }
      case 'capture': {
        const mine = ev.team === me?.team;
        this.hud.callout(`${mine ? 'Captured' : 'Lost'} ${ev.point}`, mine ? 'Hold it!' : 'Take it back', mine ? 'var(--friend)' : 'var(--enemy)');
        audio.play2d(mine ? 'ui_confirm' : 'denied', 0.6, 1, 'ui');
        break;
      }
      case 'end': {
        if (!me) break;
        const won = s.mode.teams ? ev.winner === me.team : ev.winnerId === myId;
        const draw = s.mode.teams && ev.winner < 0;
        // FFA: only the winner gets a line; a podium finish is celebrated on the end screen
        if (!draw && (s.mode.teams || won)) this.radio(me, won ? 'win' : 'lose', 1, true);
        break;
      }
      case 'spawn' as never:
        break;
    }
  }

  private applyRecoil(weaponId: string): void {
    const me = this.me;
    const w = me?.weapons[me.current];
    const def = w?.def ?? WEAPONS[weaponId];
    if (!def) return;
    const ads = me?.adsT ?? 0;
    const first = (w?.shots ?? 0) <= 1 ? def.recoil.firstShot : 1;
    const crouchK = me?.move.stance === Stance.Crouch ? 0.85 : me?.move.stance === Stance.Prone ? 0.7 : 1;
    const v = def.recoil.vertical * first * crouchK * (1 - ads * 0.15);
    const hz = (Math.random() * 2 - 1 + def.recoil.bias) * def.recoil.horizontal * crouchK;
    this.pitch -= v;
    this.yaw += hz;
    this.recoilRecover += v * 0.55;
    this.visKickV -= def.recoil.visualKick * (def.class === 'SNIPER' || def.class === 'SHOTGUN' ? 14 : 6) * this.settings.motion.shake;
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
  private updateRigs(dt: number): void {
    const s = this.session;
    const seen = new Set<string>();
    for (const p of s.players.values()) {
      seen.add(p.id);
      let rig = this.rigs.get(p.id);
      if (!rig) {
        rig = new CharacterRig(this.stage.scene, this.stage.factory, this.stage.tpl, p.id);
        rig.setLook(p.faction, p.look);
        this.rigs.set(p.id, rig);
      }
      const local = p.id === s.localId;
      const showSelf = (!local || this.perspective === 'tpp' || !p.alive) && s.isVisible(p.id);
      rig.setVisible(showSelf);
      if (!showSelf) continue;
      const w = p.weapons[p.current]!;
      rig.setWeapon(w.id);
      const pos = s.renderPos(p.id, this.tmp);
      const vpos = new Vector3(pos.x, pos.y, pos.z);
      const reloadDur = w.def.perShellReload ? w.def.perShellReload + 0.25 : w.mag === 0 ? w.def.reloadEmptyTime : w.def.reloadTime;
      rig.update(
        {
          pos: vpos,
          yaw: local ? this.yaw : p.yaw,
          pitch: local ? this.pitch : p.pitch,
          vel: new Vector3(p.move.vel.x, p.move.vel.y, p.move.vel.z),
          onGround: p.move.onGround,
          stance: p.move.stance,
          sprinting: p.move.sprinting,
          ads: p.adsT,
          reloading: w.reloading,
          reloadT: w.reloading ? 1 - (w.reloadEnd - s.time) / reloadDur : 0,
          alive: p.alive,
          mantle: !!p.move.mantle,
          fireKick: Math.max(0, w.nextFire - s.time) > 0 ? 1 : 0,
          swapT: Math.max(0, Math.min(1, (p.equipEnd - s.time) / Math.max(0.1, w.def.equipTime))),
        },
        dt,
      );
      rig.setTint(this.stage.sampleLight(new Vector3(pos.x, pos.y + 1.2, pos.z)));
    }
    for (const [id, rig] of this.rigs) {
      if (seen.has(id)) continue;
      rig.dispose();
      this.rigs.delete(id);
    }
  }

  // ------------------------------------------------------------------ camera
  private updateCamera(dt: number): void {
    const s = this.session;
    const me = this.me;
    const cam = this.stage.renderer.camera;
    const vm = this.stage.viewmodel;
    if (!me) return;
    const w = me.weapons[me.current]!;
    const pos = s.renderPos(me.id, this.tmp);
    // visual kick spring
    // sub-stepped so the spring stays stable at very low frame rates
    for (let i = 0, n = Math.min(24, Math.max(1, Math.ceil(dt * 120))), h = dt / n; i < n; i++) {
      this.visKickV += (-this.visKick * 220 - this.visKickV * 18) * h;
      this.visKick += this.visKickV * h;
    }
    const speed = Math.hypot(me.move.vel.x, me.move.vel.z);
    // velocity relative to the view: forward along the yaw, right = (cos yaw, 0, -sin yaw)
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const water = s.world.terrain ? s.world.terrain.waterAt(pos.x, pos.z) : -Infinity;
    this.motion.prefs = this.settings.motion;
    const mo = me.alive
      ? this.motion.update({
          dt,
          fwd: me.move.vel.x * sy + me.move.vel.z * cy,
          right: me.move.vel.x * cy - me.move.vel.z * sy,
          footY: pos.y,
          onGround: me.move.onGround,
          sprinting: me.move.sprinting,
          crouched: me.move.stance === Stance.Crouch,
          prone: me.move.stance === Stance.Prone,
          sliding: me.move.stance === Stance.Slide,
          swimming: pos.y < water - 1.2,
          ads: this.visAds,
          land: this.pendingLand,
        })
      : this.motion.out;
    this.pendingLand = 0;
    // the local player's footsteps are heard on the footfalls the camera shows
    if (mo.stepped && me.move.stance !== Stance.Crouch) this.stepSound(me, true);
    const hipFov = (this.settings.fov * Math.PI) / 180;
    // the look of the aim transition (fast / normal / smooth); accuracy follows the simulation's adsT
    this.visAds = visualAds(this.visAds, me.adsT, this.settings.aim[this.input.profile]?.adsSpeed ?? 'normal', dt);
    const zoom = 1 - (1 - w.def.adsZoom) * this.visAds;
    const sprintFov = me.move.sprinting ? 1.06 : 1;
    let fov = hipFov * zoom * sprintFov;
    if (me.alive) {
      this.eyeH += (eyeHeight(me.move.stance) - this.eyeH) * Math.min(1, dt * 14);
      const eye = new Vector3(pos.x + cy * mo.x, pos.y + this.eyeH + mo.y, pos.z - sy * mo.x);
      const camPitch = this.pitch + this.visKick * 0.004;
      if (this.perspective === 'fpp') {
        cam.position.copyFrom(eye);
        // roll comes only from CameraMotion, which clamps it and always returns it to zero
        cam.rotation.set(camPitch + mo.pitch, this.yaw + mo.yaw, mo.roll);
        vm.setHidden(false);
        const scoped = !!w.def.scope && me.adsT > 0.92 && this.visAds > 0.85;
        vm.setHidden(scoped);
        if (scoped) fov = hipFov * w.def.adsZoom;
      } else {
        const fwd = new Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), -Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
        const right = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        // lying down the body stretches out behind the head: lift the camera over it
        this.tppProne += ((me.move.stance === Stance.Prone ? 1 : 0) - this.tppProne) * Math.min(1, dt * 6);
        const pivot = new Vector3(pos.x, pos.y + this.eyeH - 0.05 + this.tppProne * 0.55, pos.z).add(right.scale(0.5 - me.adsT * 0.1));
        const want = this.tppDist - me.adsT * 1.3 + this.tppProne * 0.4;
        const hit = s.world.raycast(pivot, { x: -fwd.x, y: -fwd.y, z: -fwd.z }, want + 0.3, 1 | 2);
        const d = hit ? Math.max(0.3, hit.t - 0.25) : want;
        // third person keeps the horizon fixed and only shows a share of the landing dip
        cam.position.copyFrom(pivot.subtract(fwd.scale(d)).add(new Vector3(0, 0.15 + Math.min(0, mo.y) * 0.35, 0)));
        cam.rotation.set(camPitch, this.yaw, 0);
        vm.setHidden(true);
      }
      vm.update(
        {
          ads: this.visAds,
          inspectT: this.inspectT > 0 ? 1 - this.inspectT / 2.4 : 0,
          meleeT: this.meleeT > 0 ? 1 - this.meleeT / 0.45 : 0,
          sprinting: me.move.sprinting,
          moving: Math.min(1, speed / 7.5),
          onGround: me.move.onGround,
          stance: me.move.stance,
          reloading: w.reloading,
          reloadT: w.reloading ? Math.min(1, (s.time - this.reloadStart) / Math.max(0.2, w.reloadEnd - this.reloadStart)) : 0,
          reloadDur: w.reloadEnd - this.reloadStart,
          equipT: Math.max(0, Math.min(1, (me.equipEnd - s.time) / Math.max(0.1, w.def.equipTime))),
          lookDX: this.lastLookDX,
          lookDY: this.lastLookDY,
          step: mo.step,
          swayScale: this.settings.motion.weaponSway,
          mag: w.mag,
          dt,
          mantle: !!me.move.mantle,
        },
        this.stage.sampleLight(eye),
      );
      // barrel smoke: wisps rise from a hot barrel once the shooting stops
      this.barrelHeat = coolBarrel(this.barrelHeat, dt);
      if (this.perspective === 'fpp' && this.barrelHeat > 0.25 && s.time - this.lastShotT > 0.35) {
        this.wispT -= dt;
        if (this.wispT <= 0) {
          this.wispT = 0.2 + Math.random() * 0.15;
          this.stage.effects.smoke(vm.muzzleWorld(), new Vector3(0, 1, 0), 0.3 + this.barrelHeat * 0.5);
        }
      }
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
      cam.position = Vector3.Lerp(cam.position, want, Math.min(1, dt * 4));
      const dir = focus.subtract(cam.position);
      const ty = Math.atan2(dir.x, dir.z);
      const tp = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z));
      cam.rotation.y = lerpAngle(cam.rotation.y, ty, Math.min(1, dt * 3));
      cam.rotation.x += (tp - cam.rotation.x) * Math.min(1, dt * 3);
      cam.rotation.z *= 0.9;
      vm.setHidden(true);
      fov = hipFov * (1 - 0.25 * k * (killer ? 1 : 0));
    }
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 18);
    // damage chroma fade
    const pp = this.stage.renderer.pipeline;
    if (pp && pp.chromaticAberration.aberrationAmount > 0) pp.chromaticAberration.aberrationAmount = Math.max(0, pp.chromaticAberration.aberrationAmount - dt * 120);
  }

  // ------------------------------------------------------------------ audio steps
  private footsteps(): void {
    const s = this.session;
    for (const p of s.players.values()) {
      // the local player's steps follow the camera's footfalls (updateCamera)
      if (p.id === s.localId && p.alive) continue;
      if (!p.alive || !p.move.onGround || p.move.stance === Stance.Slide) continue;
      let st = this.steps.get(p.id);
      if (!st) {
        st = { dist: 0, last: { x: p.move.pos.x, z: p.move.pos.z } };
        this.steps.set(p.id, st);
      }
      const d = Math.hypot(p.move.pos.x - st.last.x, p.move.pos.z - st.last.z);
      st.last = { x: p.move.pos.x, z: p.move.pos.z };
      if (d > 2) continue; // teleport
      st.dist += d;
      if (st.dist < strideFor(p.move.sprinting)) continue;
      st.dist = 0;
      if (p.move.stance === Stance.Crouch) continue; // crouch-walking is silent
      this.stepSound(p, false);
    }
  }

  /** Unit vector the local view looks along. */
  private viewDir(): Vector3 {
    const cp = Math.cos(this.pitch);
    return new Vector3(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  private stepSound(p: PlayerState, local: boolean): void {
    const gm = p.move.groundMat as string;
    const mat = gm === 'grate' ? 'grate' : gm === 'wood' ? 'wood' : gm === 'water' ? 'water' : gm === 'concrete' || gm === 'asphalt' ? 'concrete' : gm === 'gravel' || gm === 'sand' || gm === 'mud' ? 'gravel' : 'metal';
    const wet = this.stage.atmosphere.variant?.rain > 0 && !this.stage.atmosphere.indoor && mat === 'metal' && Math.random() < 0.4;
    if (local) audio.play2d(`step_${wet ? 'water' : mat}`, p.move.sprinting ? 0.42 : 0.3);
    else audio.play3d(`step_${wet ? 'water' : mat}`, { x: p.move.pos.x, y: p.move.pos.y, z: p.move.pos.z }, { vol: p.move.sprinting ? 1 : 0.7, ref: 2.2, maxDist: 32 });
  }

  // ------------------------------------------------------------------ HUD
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
      const best = s.ranking().find((p) => p.id !== me.id);
      scoreE = best?.stats.kills ?? 0;
    }
    if (teams && !this.announcedMatchPoint && s.scoreLimit > 0) {
      for (const t of [0, 1]) {
        if ((s.teamScore[t] ?? 0) >= s.scoreLimit - 5 && (this.lastTeamScore[t] ?? 0) < s.scoreLimit - 5) {
          this.hud.callout('MATCH POINT', t === myTeam ? 'Close it out' : 'Hold the line', t === myTeam ? 'var(--friend)' : 'var(--enemy)');
          this.announcedMatchPoint = true;
        }
      }
    }
    this.lastTeamScore = [...s.teamScore];
    const spread = me && w ? currentSpread(w.def, { ads: me.adsT, moving: Math.min(1, Math.hypot(me.move.vel.x, me.move.vel.z) / 6), airborne: !me.move.onGround, bloom: w.bloom, crouch: me.move.stance === Stance.Crouch, sliding: me.move.stance === Stance.Slide, prone: me.move.stance === Stance.Prone }) : 0.03;
    // world tags + minimap
    const tags: WorldTag[] = [];
    const blips: MinimapBlip[] = [];
    const eng = this.stage.renderer.engine;
    const vw = eng.getRenderWidth(), vh = eng.getRenderHeight();
    const sx = window.innerWidth / vw, sy = window.innerHeight / vh;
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
      if (friendly && p.alive) blips.push({ x: p.move.pos.x, z: p.move.pos.z, kind: 'friend', yaw: p.yaw });
      const loud = this.loudUntil.get(p.id);
      const visible = s.isVisible(p.id);
      // a withheld enemy pings where it fired from, never where it is now
      if (!friendly && p.alive && loud && loud.t > s.time) blips.push(visible ? { x: p.move.pos.x, z: p.move.pos.z, kind: 'enemy' } : { x: loud.x, z: loud.z, kind: 'enemy' });
      if (!p.alive || !me || !visible) continue;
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
            if (sp) tags.push({ key: p.id, x: sp.x, y: sp.y, text: isKiller ? `⟲ PAYBACK · ${p.name}` : p.name, cls: 'e' + (isKiller ? ' payback' : '') });
          }
        }
      }
    }
    if (me) blips.push({ x: me.move.pos.x, z: me.move.pos.z, kind: 'self', yaw: this.yaw });
    for (const cp of s.points) {
      const def = s.map.capture.find((c) => c.id === cp.id);
      if (!def) continue;
      const col = cp.owner < 0 ? '#ffffff' : cp.owner === myTeam ? '#4aa8ff' : '#ff4d4d';
      blips.push({ x: def.pos.x, z: def.pos.z, kind: 'obj', label: def.id, color: col });
      const sp = project(new Vector3(def.pos.x, def.pos.y + 2.6, def.pos.z));
      if (sp) tags.push({ key: 'cp' + def.id, x: sp.x, y: sp.y, text: def.id, sub: `${Math.round(Vector3.Distance(cam.position, new Vector3(def.pos.x, def.pos.y, def.pos.z)))} m`, cls: 'obj' });
    }
    for (const t of s.tags) {
      blips.push({ x: t.pos.x, z: t.pos.z, kind: 'tag', color: t.team === myTeam ? '#4aa8ff' : '#ffcc4d' });
      const d = Math.hypot(t.pos.x - cam.position.x, t.pos.z - cam.position.z);
      if (d < 30) {
        const sp = project(new Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z));
        if (sp) tags.push({ key: 'tag' + t.id, x: sp.x, y: sp.y, text: t.team === myTeam ? 'DENY' : 'CONFIRM', cls: 'obj' });
      }
    }
    const reloading = me && w && w.reloading ? Math.max(0, Math.min(1, (s.time - this.reloadStart) / Math.max(0.2, w.reloadEnd - this.reloadStart))) : -1;
    const ctxAct = me?.alive ? this.contextAction(me) : null;
    // touch HUD: the context button, weapon pills with ammo, cooldown rings on reload and melee
    if (this.input.touchActive) {
      this.input.setContext(ctxAct?.act ? ctxAct.label : '', ctxAct?.icon ?? '', s.mode.perspective !== 'fpp');
      this.input.setSlots(me?.alive ? me.weapons.map((wp, i) => ({ name: `${wp.def.name} · ${wp.def.fireMode.toUpperCase()}`, ammo: wp.def.magSize > 0 ? `${wp.mag} / ${wp.reserve}` : '', active: i === me.current })) : []);
      this.input.setCooldown('reload', reloading >= 0 ? 1 - reloading : 0);
      this.input.setCooldown('melee', me?.alive ? (me.meleeNext - s.time) / MELEE.cooldown : 0);
    }
    const frame: HudFrame = {
      me,
      weapon: w,
      spread,
      fov: cam.fov,
      // first person aims through the sight; over the shoulder the crosshair has to stay
      ads: this.perspective === 'fpp' ? (me?.adsT ?? 0) : 0,
      sprinting: !!me?.move.sprinting,
      scoped: !!(w?.def.scope && (me?.adsT ?? 0) > 0.92 && this.perspective === 'fpp' && me?.alive),
      modeShort: s.mode.short,
      teams,
      scoreF,
      scoreE,
      scoreLimit: s.scoreLimit,
      timeLeft: s.timeLimit > 0 ? s.timeLimit - s.time : -1,
      objective: s.mode.id === 'dom' ? 'Capture and hold the beacons' : s.mode.id === 'kc' ? 'Collect enemy tags · deny yours' : s.mode.id === 'training' ? 'Training · no limits' : '',
      zoneName,
      yaw: this.yaw,
      pos: { x: me?.move.pos.x ?? 0, z: me?.move.pos.z ?? 0 },
      blips,
      tags,
      points: s.points,
      myTeam,
      protect: !!me && me.alive && s.time < me.protectUntil,
      reloading,
      lowHp: me?.alive && me.hp < 55 ? ((55 - me.hp) / 55) * 0.85 : 0,
      prompt: ctxAct?.prompt ?? '',
    };
    const ni = s.netInfo();
    this.hud.update(frame, dt, '', ni ? `${ni.server} · ${ni.ping} ms${ni.loss > 0 ? ` · ${(ni.loss * 100).toFixed(0)}% loss` : ''}` : '');
    if (scoreboard !== this.scoreboardOn || (scoreboard && Math.floor(s.time * 4) !== Math.floor((s.time - dt) * 4))) {
      this.scoreboardOn = scoreboard;
      this.hud.showScoreboard(scoreboard || (this.ended && false), s.ranking(), s.localId, teams, myTeam, s.teamScore, `${s.mode.name} · ${s.scenario.operation.codename}`);
    }
  }

  dispose(): void {
    uiState.enterMenu();
    for (const r of this.rigs.values()) r.dispose();
    this.rigs.clear();
    this.hud.el.remove();
    this.death.dispose();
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
  b.interact = false;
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
  return prev + (e - prev) * Math.min(1, dt * 14);
}
