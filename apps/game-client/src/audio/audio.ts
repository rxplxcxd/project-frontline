import { WEAPONS, type FactionDef, type SurfaceMaterial } from '@frontline/game-core';
import { getBytes } from '../core/files';
import * as S from './synth';
import { air, echo, type Path } from './propagation';
import { Beds, FAR_CLIPS, layersOf, type Place, type Surroundings, type Weather } from './beds';
import { loadClips, type Clips } from './clipBank';
import WORKS from '../content/workSounds.json';
import RIG from '../content/rigSounds.json';
import COLD from '../content/coldSounds.json';
import METRO from '../content/metroSounds.json';
import STUDIO from '../content/studioSounds.json';
import DESERT from '../content/desertSounds.json';
import ROYALE from '../content/royaleSounds.json';
import HUNTS from '../content/huntSounds.json';
import NIGHTS from '../content/nightSounds.json';
import SALVAGE from '../content/salvageSounds.json';
import FACADE from '../content/facadeSounds.json';
import HOUSE from '../content/houseSounds.json';
import STORM from '../content/stormSounds.json';
import { GROUND_CLIPS, tread } from './groundSounds';
import { GUN_CLIPS, nearFar } from './gunSounds';
import { WorldSounds, type Emit, type Voice } from './worldSounds';

type Vec = { x: number; y: number; z: number };

export interface AudioSettings {
  master: number;
  sfx: number;
  /** Wind, water, machines: what a place sounds like by itself. */
  ambience: number;
  /** Everybody's steps, one's own and those of others alike; 1 is the full strength, there is no louder. */
  steps: number;
  music: number;
  voice: number;
}

/**
 * WebAudio engine: buses, 3D panning, zone reverb, occlusion, ambience beds and a
 * small generative score. Weapons, steps, ambience and music come from synth.ts; hits, breakage,
 * blasts and fire are recordings (worldSounds.ts), and so are the interface sounds.
 */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ui!: GainNode;
  private music!: GainNode;
  private amb!: GainNode;
  /** What plays inside a room: not dulled by its walls. */
  private ambIn!: GainNode;
  private ambFilter!: BiquadFilterNode;
  /** `send`: the room one stands in. `own`: rooms others make a noise in, heard from outside them. */
  private reverbs = new Map<string, { conv: ConvolverNode; send: GainNode; own: GainNode }>();
  private buffers = new Map<string, AudioBuffer[]>();
  private ambTimers = new Set<number>();
  private listener = { x: 0, y: 0, z: 0 };
  private zone = 'outdoor';
  /** The way from a source to the ear (propagation.ts), and the zone a place lies in. Without them everything is heard straight. */
  pathOf: ((ear: Vec, src: Vec) => Path) | null = null;
  zoneOf: ((p: Vec) => string) | null = null;
  /** Sounds of the world at once; phones get fewer. The one that matters least makes room. */
  most = 40;
  private voices: { v: Voice; loud: number }[] = [];
  /** How many had to make room or were not worth a voice (read by the tests). */
  readonly spared = { stopped: 0, hushed: 0 };
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicMode: 'off' | 'menu' | 'match' | 'tension' = 'off';
  private musicFaction: FactionDef | null = null;
  private nextNote = 0;
  private settings: AudioSettings = { master: 0.8, sfx: 0.9, ambience: 0.9, steps: 1, music: 0.45, voice: 0.8 };
  private lastPlay = new Map<string, number>();
  ready = false;
  private hrtf = true;
  /** Everything in the world passes through this; it closes while the ears ring. */
  private ears!: BiquadFilterNode;
  /** Hits, breakage, blasts, fire. */
  readonly world: WorldSounds = new WorldSounds(this);
  /** Sea, wind, rain, birds, machines. */
  readonly beds: Beds = new Beds(this, () => this.amb, () => this.ambIn);

  /** Must be called from a user gesture. */
  async unlock(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => undefined);
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx({ latencyHint: 'interactive' });
    this.ctx = ctx;
    // Generate every buffer at the device's rate. The reverb impulse responses used to be made
    // at a fixed 44.1 kHz; on a 48 kHz device (most phones and Macs) setting them on a
    // ConvolverNode threw "buffer sample rate of 44100 does not match the context rate of
    // 48000 Hz", which aborted unlock() and left the whole game silent.
    S.setSampleRate(ctx.sampleRate);
    document.documentElement.dataset.audioRate = String(ctx.sampleRate);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    this.master = ctx.createGain();
    this.master.connect(comp).connect(ctx.destination);
    this.ears = ctx.createBiquadFilter();
    this.ears.type = 'lowpass';
    this.ears.frequency.value = 22000;
    this.ears.Q.value = 0.3;
    this.ears.connect(this.master);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.ears);
    this.ui = ctx.createGain();
    this.ui.connect(this.master);
    this.music = ctx.createGain();
    this.music.connect(this.master);
    this.ambFilter = ctx.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 20000;
    this.amb = ctx.createGain();
    this.amb.connect(this.ambFilter).connect(this.ears);
    this.ambIn = ctx.createGain();
    this.ambIn.connect(this.ears);
    for (const k of ['outdoor', 'room', 'hall', 'corridor'] as const) {
      const conv = ctx.createConvolver();
      const [l, r] = S.impulse(k, 77);
      const b = ctx.createBuffer(2, l.length, S.SR);
      b.copyToChannel(l as Float32Array<ArrayBuffer>, 0);
      b.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
      const send = ctx.createGain();
      send.gain.value = k === 'outdoor' ? 0.35 : 0;
      const own = ctx.createGain();
      own.gain.value = k === 'outdoor' ? 0 : 0.4;
      try {
        conv.buffer = b;
        send.connect(conv).connect(this.sfx);
        own.connect(conv);
      } catch (e) {
        // should not happen any more (same rate); if a browser still refuses, play dry rather
        // than lose all sound, and say so
        console.warn(`reverb "${k}" unavailable:`, e);
      }
      this.reverbs.set(k, { conv, send, own });
    }
    this.applySettings(this.settings);
    await new Promise((r) => setTimeout(r, 0));
    this.buildBank();
    this.ready = true;
    void this.loadSamples().then(() => this.world.load(`${this.sampleBase}audio/world/bank.mp3`));
    void this.loadBank(ctx, 'guns/bank', 'gunSounds', GUN_CLIPS);
    void this.loadBank(ctx, 'ground/bank', 'groundSounds', GROUND_CLIPS);
    // dull by nature: half the rate holds all of it
    void this.loadBank(ctx, 'beds/far', 'farSounds', FAR_CLIPS, 24000);
    if (this.works) this.needWorks();
    if (this.storm) this.needStorm();
    if (this.rig) this.needRig();
    if (this.house) this.needHouse();
    if (this.cold) this.needCold();
    if (this.metro) this.needMetro();
    if (this.studio) this.needStudio();
    if (this.desert) this.needDesert();
    if (this.royale) this.needRoyale();
    if (this.nights) this.needNight();
    if (this.hunts) this.needHunt();
    if (this.salvage) this.needSalvage();
    if (this.facade) this.needFacade();
    document.documentElement.dataset.audio = 'ready';
    if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
  }

  /** Trains and cranes: only fetched where there are any. */
  needWorks(): void {
    this.works = true;
    if (this.ctx && this.ready && !this.has('loop_roll')) void this.loadBank(this.ctx, 'works/bank', 'workSounds', (WORKS as unknown as { clips: Clips }).clips, 32000);
  }
  private works = false;

  /** A ship in a storm: the same. */
  needStorm(): void {
    this.storm = true;
    if (this.ctx && this.ready && !this.has('loop_rush')) void this.loadBank(this.ctx, 'storm/bank', 'stormSounds', (STORM as unknown as { clips: Clips }).clips, 32000);
  }
  private storm = false;

  /** A drilling platform: the same. */
  needRig(): void {
    this.rig = true;
    if (this.ctx && this.ready && !this.has('loop_diesel')) void this.loadBank(this.ctx, 'rig/bank', 'rigSounds', (RIG as unknown as { clips: Clips }).clips, 32000);
  }
  private rig = false;

  /** A house with a band and shutters: the same. */
  needHouse(): void {
    this.house = true;
    if (this.ctx && this.ready && !this.has('loop_band')) void this.loadBank(this.ctx, 'house/bank', 'houseSounds', (HOUSE as unknown as { clips: Clips }).clips, 32000);
  }
  private house = false;

  /** A station in the ice: the same. */
  needCold(): void {
    this.cold = true;
    if (this.ctx && this.ready && !this.has('loop_freeze')) void this.loadBank(this.ctx, 'cold/bank', 'coldSounds', (COLD as unknown as { clips: Clips }).clips, 32000);
  }
  private cold = false;

  /** A station under the ground: the same. */
  needMetro(): void {
    this.metro = true;
    if (this.ctx && this.ready && !this.has('loop_wheels')) void this.loadBank(this.ctx, 'metro/bank', 'metroSounds', (METRO as unknown as { clips: Clips }).clips, 32000);
  }
  private metro = false;

  /** A film studio: the same. */
  needStudio(): void {
    this.studio = true;
    if (this.ctx && this.ready && !this.has('loop_table')) void this.loadBank(this.ctx, 'studio/bank', 'studioSounds', (STUDIO as unknown as { clips: Clips }).clips, 32000);
  }
  private studio = false;

  /** An airfield in the desert: the same. */
  needDesert(): void {
    this.desert = true;
    if (this.ctx && this.ready && !this.has('loop_dust')) void this.loadBank(this.ctx, 'desert/bank', 'desertSounds', (DESERT as unknown as { clips: Clips }).clips, 32000);
  }
  private desert = false;

  /** A plane, a canopy, the ring: the same. */
  needRoyale(): void {
    this.royale = true;
    if (this.ctx && this.ready && !this.has('loop_plane')) void this.loadBank(this.ctx, 'royale/bank', 'royaleSounds', (ROYALE as unknown as { clips: Clips }).clips, 32000);
  }
  private royale = false;

  /** The infected, boards, machines of Night Watch: the same. */
  needNight(): void {
    this.nights = true;
    if (this.ctx && this.ready && !this.has('inf_moan')) void this.loadBank(this.ctx, 'night/bank', 'nightSounds', (NIGHTS as unknown as { clips: Clips }).clips, 32000);
  }
  private nights = false;

  /** The pipe, squeaks and bumps of Prop Hunt: the same. */
  needHunt(): void {
    this.hunts = true;
    if (this.ctx && this.ready && !this.has('prop_whistle')) void this.loadBank(this.ctx, 'hunt/bank', 'huntSounds', (HUNTS as unknown as { clips: Clips }).clips, 32000);
  }
  private hunts = false;

  /** Boats and safes of Salvage: the same. */
  needSalvage(): void {
    this.salvage = true;
    if (this.ctx && this.ready && !this.has('loop_boat')) void this.loadBank(this.ctx, 'salvage/bank', 'salvageSounds', (SALVAGE as unknown as { clips: Clips }).clips, 32000);
  }
  private salvage = false;

  /** Lifts and gondolas high over the town, and gusts: the same. */
  needFacade(): void {
    this.facade = true;
    if (this.ctx && this.ready && !this.has('loop_rack')) void this.loadBank(this.ctx, 'facade/bank', 'facadeSounds', (FACADE as unknown as { clips: Clips }).clips, 32000);
  }
  private facade = false;

  /** A step or a landing. Without a place it is one's own. `wet` 0..1: the water on the ground there. */
  tread(mat: SurfaceMaterial, how: 'step' | 'land', wet: number, vol: number, at?: Vec, maxDist = 32, rate = 1): void {
    const t = tread(mat, how, wet, (k) => this.buffers.has(k));
    vol *= this.settings?.steps ?? 1;
    for (const [key, v] of [[t.key, vol], [t.wet, vol * t.splash]] as const) {
      if (!key || v < 0.02) continue;
      if (at) this.play3d(key, at, { vol: v, ref: 2.2, maxDist, rate, weight: 3 });
      else this.play2d(key, v, rate);
    }
  }

  private async loadBank(ctx: AudioContext, name: string, tag: 'huntSounds' | 'salvageSounds' | 'nightSounds' | 'royaleSounds' | 'gunSounds' | 'groundSounds' | 'farSounds' | 'workSounds' | 'stormSounds' | 'rigSounds' | 'houseSounds' | 'coldSounds' | 'metroSounds' | 'studioSounds' | 'desertSounds' | 'facadeSounds', clips: Clips, rate: number = S.SR): Promise<void> {
    const mark = document.documentElement.dataset;
    try {
      const bank = await loadClips(ctx, `${this.sampleBase}audio/${name}.mp3`, rate, clips);
      for (const [key, list] of bank) this.buffers.set(key, list);
      mark[tag] = String([...bank.values()].reduce((s, l) => s + l.length, 0));
    } catch (e) {
      console.warn(`${name} sounds unavailable, synthesised ones play instead:`, e);
      mark[tag] = 'failed';
    }
  }

  has(key: string): boolean {
    return this.buffers.has(key);
  }

  /** The sound of one weapon if there is one of its own, the common one otherwise. */
  of(key: string, weapon: string): string {
    return this.buffers.has(`${key}_${weapon}`) ? `${key}_${weapon}` : key;
  }

  setQualityHrtf(on: boolean): void {
    this.hrtf = on;
  }

  applySettings(s: AudioSettings): void {
    this.settings = s;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.master, t, 0.05);
    this.sfx.gain.setTargetAtTime(s.sfx, t, 0.05);
    this.ui.gain.setTargetAtTime(s.sfx * 0.8, t, 0.05);
    this.music.gain.setTargetAtTime(s.music * 0.5, t, 0.2);
    this.amb.gain.setTargetAtTime(s.ambience * 0.7, t, 0.2);
    this.ambIn.gain.setTargetAtTime(s.ambience, t, 0.2);
  }

  private buf(mono: Float32Array): AudioBuffer {
    const b = this.ctx!.createBuffer(1, mono.length, S.SR);
    b.copyToChannel(mono as Float32Array<ArrayBuffer>, 0);
    return b;
  }

  private add(key: string, gen: (i: number) => Float32Array, variants = 1): void {
    const list: AudioBuffer[] = [];
    for (let i = 0; i < variants; i++) list.push(this.buf(gen(i)));
    this.buffers.set(key, list);
  }

  private buildBank(): void {
    for (const w of Object.values(WEAPONS)) {
      this.add(`shot_${w.id}`, (i) => S.gunshot(w.sound, 100 + i * 7 + w.id.length, 'close'), 3);
      this.add(`far_${w.id}`, (i) => S.gunshot(w.sound, 300 + i, 'distant'), 2);
      this.add(`sup_${w.id}`, (i) => S.gunshot(w.sound, 500 + i, 'suppressed'), 2);
    }
    for (const m of ['metal', 'grate', 'wood', 'water', 'concrete', 'gravel']) this.add(`step_${m}`, (i) => S.footstep(m, 900 + i * 13), 4);
    this.add('land', (i) => S.landThud(40 + i), 2);
    this.add('slide', () => S.slideSound(5));
    this.add('dry', () => S.dryFire(3));
    this.add('magout', () => S.mechSound('magout', 11));
    this.add('magin', () => S.mechSound('magin', 12));
    this.add('slip', (i) => S.mechSound('slip', 17 + i), 2);
    this.add('clack', () => S.mechSound('clack', 13));
    this.add('draw', () => S.mechSound('draw', 14));
    this.add('shell', (i) => S.mechSound('shell', 15 + i), 2);
    this.add('swap', () => S.mechSound('swap', 16));
    this.add('imp_metal', (i) => S.bulletImpact('metal', 60 + i), 3);
    this.add('imp_soft', (i) => S.bulletImpact('soft', 70 + i), 2);
    this.add('imp_flesh', (i) => S.bulletImpact('flesh', 80 + i), 2);
    this.add('imp_water', () => S.bulletImpact('water', 90));
    this.add('whizz', (i) => S.whizz(95 + i), 3);
    this.add('hit', () => S.hitTick(false));
    this.add('hit_head', () => S.hitTick(true));
    this.add('kill', () => S.killDing(false));
    this.add('kill_head', () => S.killDing(true));
    this.add('hit_armor', () => S.armorTick());
    this.add('armor_break', () => S.armorBreak());
    this.add('frag', (i) => S.explosion(1100 + i, 'close'), 2);
    this.add('frag_far', () => S.explosion(1120, 'distant'));
    this.add('flashbang', () => S.flashBang(1130));
    this.add('ears', () => S.earRing());
    this.add('smoke_hiss', () => S.smokeHiss(1140));
    this.add('pin', () => S.pinPull(1150));
    this.add('nade_bounce', (i) => S.grenadeBounce(1160 + i), 3);
    this.add('throw', (i) => S.meleeSwing(1170 + i), 2);
    for (const k of ['bandage', 'kit', 'drink', 'pills', 'plate'] as const) this.add(`use_${k}`, () => S.useSound(k, 1180 + k.length));
    this.add('pouch', () => S.pouch(1190));
    this.add('levelup', () => S.levelUp());
    this.add('medal1', () => S.medalSting(1));
    this.add('medal2', () => S.medalSting(2));
    this.add('medal3', () => S.medalSting(3));
    this.add('ui_click', () => S.uiClick());
    // stand-ins until the Kenney interface sounds (CC0, public/audio/ui) are decoded
    this.add('ui_tick', () => S.uiHover());
    this.add('ui_select', () => S.uiClick());
    this.add('ui_back', () => S.uiClick());
    this.add('ui_drop', () => S.uiClick());
    this.add('ui_toggle', () => S.uiClick());
    this.add('ui_switch', () => S.uiClick());
    this.add('ui_open', () => S.uiHover());
    this.add('ui_close', () => S.uiHover());
    this.add('ui_error', () => S.denied());
    this.add('melee_swing', (i) => S.meleeSwing(700 + i), 2);
    this.add('melee_hit', (i) => S.meleeHit(720 + i), 2);
    this.add('radio', (i) => S.radioChirp(510 + i), 2);
    this.add('ui_hover', () => S.uiHover());
    this.add('ui_confirm', () => S.uiConfirm());
    this.add('heal_done', () => S.healDone());
    this.add('denied', () => S.denied());
    this.add('charge_beep', () => S.beep(1960, 0.055));
    this.add('charge_beep_fast', () => S.beep(2350, 0.045));
    this.add('charge_set', () => S.chargeSet());
    this.add('round_go', () => S.roundGo());
    this.add('heartbeat', () => S.heartbeat());
    this.add('hurt', (i) => S.damageThump(30 + i), 2);
    this.add('rain', () => S.rainLoop(6, 1));
    this.add('wind', () => S.windLoop(8, 2));
    this.add('sea', () => S.seaLoop(9, 3));
    this.add('hum', () => S.humLoop(4, 4));
    this.add('thunder', (i) => S.thunder(200 + i, 1), 2);
    this.add('creak', (i) => S.creak(300 + i), 3);
    this.add('foghorn', () => S.foghorn());
    this.add('yard', () => S.yardLoop(10, 5));
    this.add('trainhorn', (i) => S.trainHorn(600 + i), 2);
    this.add('clank', (i) => S.clank(620 + i), 3);
    this.add('gull', (i) => S.birds(640 + i), 3);
  }

  /** Base URL of the public folder (set by main before the first unlock). */
  sampleBase = '/';

  /**
   * Recorded interface sounds (Kenney "Interface Sounds" and "UI SFX", CC0; see
   * public/audio/ui/SOURCE.md). Decoded at the context's rate; until they arrive, or if a file
   * fails, the synthesized stand-ins above play instead.
   */
  private async loadSamples(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    const files: Record<string, string> = {
      ui_click: 'click', ui_tick: 'tick', ui_select: 'select', ui_confirm: 'confirm', ui_back: 'back', ui_drop: 'drop',
      ui_toggle: 'toggle', ui_switch: 'switch', ui_open: 'open', ui_close: 'close', ui_error: 'error',
    };
    let loaded = 0;
    await Promise.all(Object.entries(files).map(async ([key, f]) => {
      try {
        const b = await ctx.decodeAudioData((await getBytes(`${this.sampleBase}audio/ui/${f}.wav`)).buffer);
        this.buffers.set(key, [b]);
        loaded++;
      } catch {
        /* keep the synthesized stand-in */
      }
    }));
    // read by the browser tests
    document.documentElement.dataset.uiSamples = `${loaded}/${Object.keys(files).length}`;
  }

  private pick(key: string): AudioBuffer | null {
    const l = this.buffers.get(key);
    if (!l || !l.length) return null;
    if (l.length < 3) return l[Math.floor(Math.random() * l.length)]!;
    // never the same twice running: the ear hears that at once in a burst
    const last = this.lastPick.get(key) ?? -1, i = last < 0 ? Math.floor(Math.random() * l.length) : (last + 1 + Math.floor(Math.random() * (l.length - 1))) % l.length;
    this.lastPick.set(key, i);
    return l[i]!;
  }
  private readonly lastPick = new Map<string, number>();

  /** Where the listener is. */
  get ear(): Vec {
    return this.listener;
  }

  setListener(p: Vec, fwd: Vec, zone: string, indoor: boolean): void {
    this.listener = { x: p.x, y: p.y, z: p.z };
    const ctx = this.ctx;
    if (!ctx) return;
    const L = ctx.listener;
    const t = ctx.currentTime;
    // WebAudio is right-handed; Babylon is left-handed: mirror Z
    if (L.positionX) {
      L.positionX.setTargetAtTime(p.x, t, 0.02);
      L.positionY.setTargetAtTime(p.y, t, 0.02);
      L.positionZ.setTargetAtTime(-p.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02);
      L.forwardY.setTargetAtTime(fwd.y, t, 0.02);
      L.forwardZ.setTargetAtTime(-fwd.z, t, 0.02);
      L.upX.value = 0;
      L.upY.value = 1;
      L.upZ.value = 0;
    } else {
      (L as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(p.x, p.y, -p.z);
      (L as unknown as { setOrientation: (...a: number[]) => void }).setOrientation(fwd.x, fwd.y, -fwd.z, 0, 1, 0);
    }
    if (zone !== this.zone) {
      this.zone = zone;
      for (const [k, r] of this.reverbs) r.send.gain.setTargetAtTime(k === zone ? (k === 'outdoor' ? 0.35 : 0.5) : 0, t, 0.3);
    }
    this.ambFilter.frequency.setTargetAtTime(indoor ? 700 : 20000, t, 0.25);
  }

  /**
   * Hearing after a flash or a blast close by: the world turns dull and distant, then comes back
   * over `dur` seconds. `k` 0..1 is how badly.
   */
  deafen(dur: number, k: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready || k < 0.05) return;
    const t = ctx.currentTime, f = this.ears.frequency;
    const now = f.value;
    f.cancelScheduledValues(t);
    f.setValueAtTime(Math.min(now, 22000), t);
    f.exponentialRampToValueAtTime(Math.max(260, 5000 * Math.pow(0.06, k)), t + 0.04);
    f.setValueAtTime(Math.max(260, 5000 * Math.pow(0.06, k)), t + dur * 0.35);
    f.exponentialRampToValueAtTime(22000, t + dur);
    this.play2d('ears', 0.5 * k, 1, 'ui', 0.8);
  }

  /** Like play2d, for sounds an action can cut short: returns what stops it. */
  playHeld(key: string, vol = 1): () => void {
    const ctx = this.ctx, b = this.ready ? this.pick(key) : null;
    if (!ctx || !b) return () => {};
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b;
    g.gain.value = vol;
    src.connect(g).connect(this.sfx);
    src.start();
    return () => {
      g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      src.stop(ctx.currentTime + 0.15);
    };
  }

  /** One's own breath. */
  breath(way: 'in' | 'out', vol: number, rate: number): void {
    this.world.inner(`breath_${way}`, vol, rate);
  }

  /** What one's own hands do. Until the recordings are there, what the game can make itself. */
  own(key: string, vol: number, rate: number): void {
    if (!this.world.inner(`own_${key}`, vol, rate)) this.play2d(key, vol, rate);
  }

  /** A part of a recording heard inside the head, not at a place. */
  flat(b: AudioBuffer, vol: number, rate: number, from: number, dur: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b;
    src.playbackRate.value = rate;
    g.gain.value = vol;
    src.connect(g).connect(this.sfx);
    src.start(0, from, dur);
  }

  /** Non-positional (UI / local player). */
  play2d(key: string, vol = 1, rate = 1, bus: 'sfx' | 'ui' = 'sfx', minGap = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return;
    if (minGap > 0) {
      const last = this.lastPlay.get(key) ?? 0;
      if (ctx.currentTime - last < minGap) return;
      this.lastPlay.set(key, ctx.currentTime);
    }
    const b = this.pick(key);
    if (!b) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(bus === 'ui' ? this.ui : this.sfx);
    if (bus === 'sfx') {
      const r = this.reverbs.get(this.zone);
      if (r) g.connect(r.send);
    }
    src.start();
  }

  /** Positional one-shot with distance delay, occlusion and distance-based variant. */
  play3d(key: string, pos: Vec, opts: { vol?: number; ref?: number; rate?: number; far?: string; farDist?: number; maxDist?: number; weight?: number } = {}): void {
    if (!this.ctx || !this.ready) return;
    const l = this.listener, useFar = opts.far && Math.hypot(pos.x - l.x, pos.y - l.y, pos.z - l.z) > (opts.farDist ?? 45);
    const b = this.pick(useFar ? opts.far! : key);
    if (b) this.emit(b, pos, opts);
  }

  /** A sound at a place in the world: it comes the way sound comes, late from far off, and the rooms at both ends answer. */
  emit(b: AudioBuffer, pos: Vec, opts: Emit = {}): Voice | null {
    const ctx = this.ctx;
    if (!ctx || !this.ready) return null;
    const ear = this.listener, dist = Math.hypot(pos.x - ear.x, pos.y - ear.y, pos.z - ear.z), ref = opts.ref ?? 4;
    if (dist > (opts.maxDist ?? 400)) return null;
    const ask = (p: Vec): Path => (dist > 1.5 && this.pathOf ? this.pathOf(ear, p) : { gain: 1, cut: air(dist), at: p, way: dist });
    let where = pos, path = ask(pos);
    // is it worth one of the voices?
    const arrives = (opts.vol ?? 1) * path.gain * Math.min(1, ref / Math.max(ref, path.way)), loud = arrives * (opts.weight ?? 1), now = ctx.currentTime;
    if (!opts.loop) {
      if (arrives < 0.004) return this.spared.hushed++, null;
      this.voices = this.voices.filter((x) => x.v.end > now);
      if (this.voices.length >= this.most) {
        const least = this.voices.reduce((x, y) => (y.loud < x.loud ? y : x));
        if (least.loud >= loud) return this.spared.hushed++, null;
        least.v.stop(0.06);
        this.voices.splice(this.voices.indexOf(least), 1);
        this.spared.stopped++;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = b;
    const rate = opts.loop ? (opts.rate ?? 1) : (opts.rate ?? 1) * (0.97 + Math.random() * 0.06);
    src.playbackRate.value = rate;
    const panner = ctx.createPanner();
    panner.panningModel = this.hrtf && dist < 30 ? 'HRTF' : 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = ref;
    panner.rolloffFactor = 1;
    panner.maxDistance = 1000;
    const put = (p: Vec) => {
      if (panner.positionX) {
        panner.positionX.value = p.x;
        panner.positionY.value = p.y;
        panner.positionZ.value = -p.z;
      } else (panner as unknown as { setPosition: (x: number, y: number, z: number) => void }).setPosition(p.x, p.y, -p.z);
    };
    put(path.at);
    const g = ctx.createGain(), wall = ctx.createGain(), dull = ctx.createBiquadFilter();
    g.gain.value = opts.vol ?? 1;
    wall.gain.value = path.gain;
    dull.type = 'lowpass';
    dull.Q.value = 0.4;
    dull.frequency.value = Math.min(path.cut, ctx.sampleRate * 0.45);
    src.connect(dull).connect(wall).connect(panner).connect(g).connect(this.sfx);
    // the farther it has come, the more of what one hears is the place
    const here = this.reverbs.get(this.zone), room = this.zoneOf?.(pos), there = room && room !== this.zone && room !== 'outdoor' ? this.reverbs.get(room) : null;
    const wet = ctx.createGain();
    wet.gain.value = 2 * echo(path.way);
    g.connect(wet);
    if (here) wet.connect(here.send);
    if (there) wet.connect(there.own);
    const at = now + (path.way > 60 ? path.way / 343 : 0), from = opts.from ?? 0, dur = opts.dur ?? b.duration - from;
    if (opts.loop) {
      src.loop = true;
      src.loopStart = from;
      src.loopEnd = from + dur;
      src.start(at, from);
    } else if (opts.dur === undefined) src.start(at);
    else src.start(at, from, dur);
    const v: Voice = {
      gain: g,
      end: opts.loop ? Infinity : at + dur / rate,
      move: (p) => {
        // round a corner it stays at the corner until the way is asked for again
        if (path.at === where) put((path = { ...path, at: p }).at);
        where = p;
      },
      again: () => {
        const e = this.listener, d = Math.hypot(where.x - e.x, where.y - e.y, where.z - e.z);
        path = d > 1.5 && this.pathOf ? this.pathOf(e, where) : { gain: 1, cut: air(d), at: where, way: d };
        put(path.at);
        wall.gain.setTargetAtTime(path.gain, ctx.currentTime, 0.12);
        dull.frequency.setTargetAtTime(Math.min(path.cut, ctx.sampleRate * 0.45), ctx.currentTime, 0.12);
      },
      pace: (r) => void src.playbackRate.setTargetAtTime(r, ctx.currentTime, 0.12),
      stop: (fade = 0.05) => {
        g.gain.cancelScheduledValues(ctx.currentTime);
        g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
        src.stop(ctx.currentTime + fade * 1.4);
      },
    };
    if (!opts.loop) this.voices.push({ v, loud });
    return v;
  }

  shot(weaponId: string, pos: Vec, local: boolean, suppressed: boolean): void {
    const key = suppressed ? `sup_${weaponId}` : `shot_${weaponId}`;
    if (local) {
      this.play2d(key, suppressed ? 0.7 : 0.95);
      return;
    }
    if (suppressed) return this.play3d(key, pos, { vol: 0.6, ref: 3, maxDist: 60, weight: 2 });
    // near one hears the crack and the action, far off the rumble that rolls over the place, in between both
    const l = this.listener, [near, far] = nearFar(Math.hypot(pos.x - l.x, pos.y - l.y, pos.z - l.z));
    if (near > 0.08) this.play3d(key, pos, { vol: 1.1 * near, ref: 9, maxDist: 500, weight: 2 });
    if (far > 0.08) this.play3d(`far_${weaponId}`, pos, { vol: 1.1 * far, ref: 9, maxDist: 500, weight: 2 });
  }

  // ------------------------------------------------------------------ ambience
  startAmbience(env: Surroundings, w: Weather): void {
    if (!this.ctx || !this.ready) return;
    this.stopAmbience();
    // distant one-shots: ship creaks and the foghorn at sea, horns, couplers and birds in the yard
    // the island: birds over the surf and a far-off ship's horn
    const events: [string, number, number, number][] = env === 'land'
      ? [['trainhorn', 35, 70, 0.32], ['clank', 10, 26, 0.3]]
      : env === 'island'
        ? [['gull', 9, 26, 0.2], ['foghorn', 70, 140, 0.12]]
        // the menu's hall: somebody works at the far end, and the harbour is outside
        : env === 'shore'
          ? [...(w.night || w.rain > 0.5 ? [] : [['gull', 14, 38, 0.13] as [string, number, number, number]])]
        : env === 'town'
          ? []
        : env === 'hall'
          ? [['clank', 16, 46, 0.1], ['creak', 24, 70, 0.08], ['foghorn', 80, 170, 0.06]]
          : [['creak', 12, 28, 0.22], ...(w.night || w.rain > 0.5 ? [] : [['gull', 14, 40, 0.13] as [string, number, number, number]]), ['foghorn', 45, 90, 0.25]];
    for (const [key, min, max, vol] of events) {
      const fire = () => {
        this.ambTimers.delete(t);
        if (!this.ctx) return;
        this.playAmbient(key, vol * (0.6 + Math.random() * 0.4));
        schedule();
      };
      let t = 0;
      const schedule = () => {
        t = window.setTimeout(fire, (min + Math.random() * (max - min)) * 1000);
        this.ambTimers.add(t);
      };
      schedule();
    }
    this.beds.start(layersOf(env, w));
    this.beds.update(this.place);
  }

  private place: Place = { covered: false, indoor: false, height: 0, shore: 1000 };

  /** Where the player stands, for the bed of sound. */
  stand(p: Place): void {
    this.place = p;
    this.beds.update(p);
  }

  /** A synthesised loop, until its recording is there. */
  loop(key: string): AudioBuffer | null {
    return this.pick(key);
  }

  /** Non-positional far sound on the ambience bus, randomly panned. */
  private playAmbient(key: string, vol: number): void {
    const ctx = this.ctx;
    const b = this.pick(key);
    if (!ctx || !b) return;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;
    const g = ctx.createGain();
    g.gain.value = vol;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    src.connect(g).connect(pan).connect(this.amb);
    src.start();
  }

  stopAmbience(): void {
    for (const t of this.ambTimers) clearTimeout(t);
    this.ambTimers.clear();
    if (!this.ctx) return;
    this.beds.stop();
  }

  thunder(delay: number, power: number): void {
    if (!this.ctx || !this.ready) return;
    const b = this.pick('thunder');
    if (!b) return;
    const src = this.ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = 0.92 + Math.random() * 0.14;
    const g = this.ctx.createGain();
    g.gain.value = 0.9 * power;
    src.connect(g).connect(this.amb);
    src.start(this.ctx.currentTime + delay);
  }

  // ------------------------------------------------------------------ generative music
  setMusic(mode: 'off' | 'menu' | 'match' | 'tension', faction: FactionDef | null): void {
    if (!this.ctx || !this.ready) return;
    this.musicMode = mode;
    if (faction) this.musicFaction = faction;
    if (mode === 'off') {
      if (this.musicTimer !== null) clearInterval(this.musicTimer);
      this.musicTimer = null;
      return;
    }
    if (this.musicTimer === null) {
      this.nextNote = this.ctx.currentTime + 0.1;
      this.musicTimer = window.setInterval(() => this.scheduleMusic(), 100);
    }
  }

  private scheduleMusic(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const f = this.musicFaction;
    const root = f?.music.root ?? 57;
    const scale = f?.music.scale ?? [0, 2, 3, 5, 7, 8, 10];
    const bpm = (f?.music.bpm ?? 96) * (this.musicMode === 'menu' ? 0.75 : 1);
    const step = 60 / bpm / 2;
    const prog = [0, 5, 3, 4];
    while (this.nextNote < ctx.currentTime + 0.3) {
      const s = this.musicStep;
      const bar = Math.floor(s / 16) % prog.length;
      const deg = prog[bar]!;
      const chord = [0, 2, 4].map((k) => scale[(deg + k) % scale.length]! + 12 * Math.floor((deg + k) / scale.length));
      const t = this.nextNote;
      if (s % 16 === 0) for (const n of chord) this.pad(root - 12 + n, t, step * 16, this.musicMode === 'menu' ? 0.05 : 0.035);
      if (s % 16 === 0) this.bass(root - 24 + chord[0]!, t, step * 7);
      if (this.musicMode !== 'menu' && s % 4 === 0) this.pulse(t, s % 8 === 0 ? 0.08 : 0.04);
      if (s % 2 === 0 && Math.random() < (this.musicMode === 'menu' ? 0.35 : 0.2)) {
        const n = chord[Math.floor(Math.random() * 3)]! + (Math.random() < 0.5 ? 12 : 24);
        this.pluck(root + n - 12, t, step * 3, 0.03);
      }
      this.musicStep++;
      this.nextNote += step;
    }
  }

  private freq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  private pad(midi: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0, t + dur);
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = this.freq(midi);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    lp.connect(g).connect(this.music);
  }
  private bass(midi: number, t: number, dur: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = this.freq(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  private pluck(midi: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = this.freq(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    const d = ctx.createDelay();
    d.delayTime.value = 0.33;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    o.connect(g);
    g.connect(this.music);
    g.connect(d).connect(fb).connect(d);
    fb.connect(this.music);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  private pulse(t: number, vol: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.18);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 0.2);
  }

  /** Brass: two saws behind a filter that opens with the note. */
  private horn(midi: number, t: number, dur: number, vol: number, bright: number): void {
    const ctx = this.ctx!, lp = ctx.createBiquadFilter(), g = ctx.createGain();
    lp.type = 'lowpass';
    lp.Q.value = 0.9;
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.linearRampToValueAtTime(1700 * bright, t + 0.07);
    lp.frequency.exponentialRampToValueAtTime(380, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.035);
    g.gain.setValueAtTime(vol, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = this.freq(midi);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    lp.connect(g).connect(this.music);
  }
  /** A large drum. */
  private boom(t: number, vol: number): void {
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(82, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.35);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1);
    o.connect(g).connect(this.music);
    o.start(t);
    o.stop(t + 1.15);
  }

  /** A few bars for how a match ends, in the key of the side: a victory is played out, a defeat sinks, a draw stays open. */
  sting(kind: 'win' | 'podium' | 'draw' | 'loss' | 'streak'): void {
    if (!this.ctx || !this.ready) return;
    const t = this.ctx.currentTime + 0.05, root = this.musicFaction?.music.root ?? 57;
    const chord = (at: number, notes: number[], dur: number, bright = 1, vol = 0.05) => notes.forEach((n) => this.horn(root + n, t + at, dur, vol, bright));
    const under = (at: number, notes: number[], dur: number) => notes.forEach((n) => this.pad(root + n, t + at, dur, 0.045));
    switch (kind) {
      case 'streak':
        [0, 7, 12].forEach((n, i) => this.pluck(root + n, t + i * 0.12, 0.9, 0.06));
        break;
      case 'win':
        this.boom(t, 0.24);
        chord(0, [-12, 0, 4, 7], 0.42);
        chord(0.42, [-7, 0, 5, 9], 0.42);
        chord(0.84, [-5, 2, 7, 11], 0.44);
        this.boom(t + 1.28, 0.3);
        chord(1.28, [-12, 4, 7, 12, 16], 2.1, 1.25);
        under(1.1, [-12, 0, 4, 7], 3);
        [12, 16, 19, 24].forEach((n, i) => this.pluck(root + n, t + 1.34 + i * 0.09, 1.1, 0.045));
        break;
      case 'podium':
        this.boom(t, 0.2);
        chord(0, [-5, 2, 7, 11], 0.5);
        this.boom(t + 0.5, 0.24);
        chord(0.5, [-12, 4, 7, 12], 1.8);
        under(0.4, [-12, 0, 4], 2.4);
        break;
      case 'draw':
        this.boom(t, 0.18);
        chord(0, [-12, 0, 7], 1, 0.7);
        chord(1, [-12, 2, 7], 1.8, 0.6);
        under(0, [-12, -5], 2.8);
        break;
      case 'loss':
        this.boom(t, 0.3);
        chord(0, [-12, 0, 3], 0.85, 0.42);
        chord(0.8, [-16, -4, 3], 0.85, 0.38);
        chord(1.6, [-12, -5, 0, 3], 2, 0.34, 0.042);
        under(0, [-24, -12, -9], 3.4);
    }
  }
}

export const audio = new AudioEngine();
