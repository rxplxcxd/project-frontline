import { RAID } from './raid.js';
import { DROP, REACH, RINGS } from './royale.js';
import type { LootItem } from './loot.js';
import type { WeaponState } from './reload.js';
import { clamp, pitchTo, rng, vdist, vdist2d, wrapAngle, yawTo, type Vec3 } from './math.js';
import { ladderPush, PLAYER_RADIUS, STAND_HEIGHT, Stance } from './movement.js';
import { LinkType, WHOLE } from './nav.js';
import type { Match, PlayerState } from './match.js';
import { targetPoints } from './combat.js';
import { strainOf } from './body.js';
import { BoxFlag } from './world.js';
import { canTake, MED_IDS, nearestDrop, THROW_IDS, THROW_WINDUP, throwArc, THROWS, type ThrowId } from './gear.js';
import { within } from './rounds.js';
import { dazzles } from './lamp.js';
import type { GateDef } from './thermal.js';
import { zoneAt } from './maps/types.js';

/** How far one sees somebody in driving snow (m). */
const WHITE_OUT = 24;
const indoors = (m: Match, p: PlayerState): boolean => !!zoneAt(m.map, { x: p.move.pos.x, y: p.move.pos.y + 1, z: p.move.pos.z })?.indoor;

export type DifficultyId = 'recruit' | 'regular' | 'veteran' | 'elite' | 'specialist';

export interface Difficulty {
  id: DifficultyId;
  name: string;
  desc: string;
  reaction: number;
  aimSpeed: number;
  aimError: number;
  errorDecay: number;
  fovDeg: number;
  hearing: number;
  headshot: number;
  burstMin: number;
  burstMax: number;
  burstPause: number;
  strafe: number;
  cover: number;
  viewDist: number;
  tolerance: number;
  teamwork: number;
  aggression: number;
}

export const DIFFICULTIES: Record<DifficultyId, Difficulty> = {
  recruit: { id: 'recruit', name: 'Recruit', desc: 'Slow reactions, loose aim, wanders in the open.', reaction: 0.7, aimSpeed: 2.0, aimError: 0.15, errorDecay: 0.55, fovDeg: 95, hearing: 22, headshot: 0.04, burstMin: 3, burstMax: 5, burstPause: 0.5, strafe: 0.15, cover: 0, viewDist: 50, tolerance: 2.4, teamwork: 0, aggression: 0.4 },
  regular: { id: 'regular', name: 'Regular', desc: 'Normal reactions, uses basic cover, sticks with the team.', reaction: 0.46, aimSpeed: 3.2, aimError: 0.095, errorDecay: 0.95, fovDeg: 110, hearing: 35, headshot: 0.1, burstMin: 4, burstMax: 7, burstPause: 0.36, strafe: 0.45, cover: 0.3, viewDist: 70, tolerance: 1.8, teamwork: 0.3, aggression: 0.55 },
  veteran: { id: 'veteran', name: 'Veteran', desc: 'Good positioning, picks targets, fights at its preferred range.', reaction: 0.33, aimSpeed: 4.4, aimError: 0.068, errorDecay: 1.35, fovDeg: 120, hearing: 45, headshot: 0.18, burstMin: 5, burstMax: 9, burstPause: 0.28, strafe: 0.65, cover: 0.6, viewDist: 85, tolerance: 1.5, teamwork: 0.55, aggression: 0.65 },
  elite: { id: 'elite', name: 'Elite', desc: 'Sharp reactions, cover discipline and coordinated pushes.', reaction: 0.25, aimSpeed: 5.8, aimError: 0.048, errorDecay: 1.85, fovDeg: 125, hearing: 55, headshot: 0.27, burstMin: 6, burstMax: 12, burstPause: 0.22, strafe: 0.8, cover: 0.8, viewDist: 95, tolerance: 1.3, teamwork: 0.8, aggression: 0.7 },
  specialist: { id: 'specialist', name: 'Specialist', desc: 'Demanding opponents that adapt to every situation.', reaction: 0.19, aimSpeed: 7.2, aimError: 0.036, errorDecay: 2.3, fovDeg: 130, hearing: 60, headshot: 0.36, burstMin: 8, burstMax: 14, burstPause: 0.18, strafe: 0.9, cover: 1, viewDist: 100, tolerance: 1.15, teamwork: 1, aggression: 0.8 },
};

export const DIFFICULTY_IDS: DifficultyId[] = ['recruit', 'regular', 'veteran', 'elite', 'specialist'];

/**
 * People differ at the same skill: what one does, not how well one shoots. `near`: how much closer than usual somebody likes to fight,
 * `round`: how readily they go round alone, `shine`: how readily they put on their light where it is dark.
 */
export const NATURES = {
  steady: { aggression: 1, cover: 1, teamwork: 1, strafe: 1, near: 1, round: 1, shine: 0.6 },
  bold: { aggression: 1.3, cover: 0.65, teamwork: 0.8, strafe: 1.2, near: 0.7, round: 0.6, shine: 0.9 },
  careful: { aggression: 0.7, cover: 1.35, teamwork: 1, strafe: 0.8, near: 1.25, round: 0.7, shine: 0.35 },
  sly: { aggression: 1, cover: 1, teamwork: 0.7, strafe: 1, near: 0.85, round: 2, shine: 0.15 },
  loyal: { aggression: 0.95, cover: 1.1, teamwork: 1.4, strafe: 0.9, near: 1, round: 0.5, shine: 0.6 },
} as const;
export type NatureId = keyof typeof NATURES;

interface Memory {
  pos: Vec3;
  t: number;
  visible: boolean;
}

/** What a round asks of somebody (Search and Destroy). */
interface Duty {
  goal: Vec3;
  /** What one stays near to, and how far away (m) an enemy may be to go after them. */
  base: Vec3;
  leash: number;
  /** Nothing but an enemy in sight keeps one from it. */
  firm: boolean;
  /** Arrived within this many metres. */
  close: number;
  look?: Vec3;
  /** Hands on the charge: when nobody is in sight, or whatever happens. */
  work?: 'free' | 'now';
}

/** A place to fight from: out of the enemy's sight at `hide`, in it a step further on (or by standing up). */
interface Post {
  hide: Vec3;
  peek: Vec3;
  /** hidden only while crouching: standing up is the look over it */
  low: boolean;
  /** what it hides from */
  from: Vec3;
  until: number;
  out: boolean;
  /** when it was last changed between hiding and looking out */
  since: number;
  looks: number;
}

/** What a team does about an enemy it knows of: one keeps them where they are, the others come from the sides. */
type Part = 'push' | 'hold' | 'left' | 'right';

/** Steps to the side in which another place to set out from is looked for (m). */
const BESIDE: readonly [number, number][] = [[1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3], [1.6, 1.6], [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6]];

type State = 'roam' | 'engage' | 'search' | 'retreat';

const BOT_NAMES = [
  'Halloran', 'Okafor', 'Varga', 'Lindqvist', 'Moreau', 'Tanaka', 'Brennan', 'Castell', 'Ivers', 'Duarte', 'Novak', 'Sato', 'Reyes', 'Kowal',
  'Achterberg', 'Mbeki', 'Quill', 'Ferrante', 'Holm', 'Petrova', 'Dunmore', 'Arkwright', 'Vasquez', 'Nakamura', 'Calloway', 'Strand', 'Oyelaran', 'Pike',
];
/**
 * Bot callsign for slot `i`. The stride (11) is coprime with the list length so the
 * first BOT_NAMES.length slots are all distinct; `taken` skips names already in use
 * (servers replace bots over time, so slot numbers keep growing).
 */
export function botName(i: number, seed: number, taken?: ReadonlySet<string>): string {
  const n = BOT_NAMES.length;
  for (let k = 0; k < n; k++) {
    const name = BOT_NAMES[(((i + k) * 11 + seed) % n + n) % n]!;
    if (!taken || !taken.has(name)) return name;
  }
  return `${BOT_NAMES[((i * 11 + seed) % n + n) % n]!} ${i}`;
}

/** Ways planned in the step a match is in: a search is the dearest thing a bot does, and ten of them in one step are a stutter. */
const planned = new WeakMap<Match, { t: number; n: number }>();
const PLANS = 2;
/** The arm as a spring: how hard it pulls for a given aim speed, and how much of the swing is damped (under 1 it runs a little past). */
const AIM_PULL = 1.9, AIM_DAMP = 0.82;

/** So far a bot goes to pull a lever or press a button (m). */
const JOB_WAY = 55;

export class BotBrain {
  readonly d: Difficulty;
  readonly nature: NatureId;
  private rnd: () => number;
  state: State = 'roam';
  target: string | null = null;
  private acquiredAt = 0;
  private memory = new Map<string, Memory>();
  private path: number[] = [];
  private pathIdx = 0;
  goal: Vec3 | null = null;
  private repathAt = 0;
  private dearUntil = 0;
  private zoned = 0;
  private rerouteAt = 0;
  /** where it wants to go as soon as it is its turn to plan */
  private wish: { goal: Vec3; via?: Vec3 } | null = null;
  private nextPerceive = 0;
  private lastNoiseT = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private errYaw = 0;
  /** Until when a light in the eyes spoils the aim; when to think again about one's own; whether it is wanted. */
  private dazzled = -1;
  private lampAt = 0;
  private lampOn = false;
  private errPitch = 0;
  private strafe = 1;
  private strafeUntil = 0;
  private crouchUntil = 0;
  private burstLeft = 0;
  private burstPauseUntil = 0;
  private semiToggle = false;
  private stuckT = 0;
  /** Where this bot gave up on a path because it could not move (flow audit statistic, last 40). */
  readonly stuckAt: Vec3[] = [];
  private lastPos: Vec3 = { x: 0, y: 0, z: 0 };
  private jumpUntil = 0;
  /** where it was when it last got on by a metre on its way, and when it last asked for the way */
  private mark = { pos: { x: 0, y: 0, z: 0 } as Vec3, t: 0, seen: -9 };
  private aimHead = false;
  /** Grenade being thrown: view angles to reach, and the earliest release. */
  private nade: { item: ThrowId; yaw: number; pitch: number; from: number; until: number } | null = null;
  private nextNade = 0;
  private nextGear = 0;
  private lookAround = 0;
  private post: Post | null = null;
  private nextPost = 0;
  /** Where one stands guard in a mode with a place to hold, what one looks at from there, and what it is for. */
  private ways: { of: Vec3; by: Vec3[] }[] = [];
  /** The other site is the one they came to: that is where one is needed for a while. */
  private alarm: { site: number; until: number } | null = null;
  private waits: { of: Vec3; at: Vec3 } | null = null;
  /** King of the Hill: where one stands in it. */
  private spot: { id: string; at: Vec3; until: number } | null = null;
  /** Domination: the point one has taken on, and whether it is only to be watched. */
  claim: { id: string; keep: boolean; until: number } | null = null;
  /** Since when one fight after the other has kept them from where they were going, and when they last fought. */
  private heldAt = 0;
  private foughtAt = -9;
  private againAt = 0;
  private guard: { of: Vec3; at: Vec3; look: Vec3; until: number } | null = null;
  private hurtAt = -10;
  private part: Part = 'push';
  private partFor: string | null = null;
  private partUntil = 0;
  /** speed of the target as the eyes have taken it in so far: whoever turns on their heel is lost for a moment */
  private seenVel = { x: 0, z: 0 };
  private yawVel = 0;
  private pitchVel = 0;
  private headAt = 0;
  private onlyHead = false;

  constructor(readonly id: string, diff: DifficultyId, seed: number) {
    this.rnd = rng(seed);
    this.nature = (Object.keys(NATURES) as NatureId[])[Math.floor(this.rnd() * 5)]!;
    const d = DIFFICULTIES[diff], n = NATURES[this.nature], part = (v: number) => Math.min(1, v);
    this.d = { ...d, aggression: part(d.aggression * n.aggression), cover: part(d.cover * n.cover), teamwork: part(d.teamwork * n.teamwork), strafe: part(d.strafe * n.strafe) };
  }

  onSpawn(m: Match, p: PlayerState): void {
    this.state = 'roam';
    this.target = null;
    this.memory.clear();
    this.path = [];
    this.goal = null;
    this.claim = null;
    this.aimYaw = p.yaw;
    this.aimPitch = 0;
    this.repathAt = m.time;
    this.wish = null;
    this.post = null;
    this.guard = this.waits = this.alarm = null;
    this.ways = [];
    this.spot = null;
    this.part = 'push';
    this.partFor = null;
    this.yawVel = this.pitchVel = 0;
    this.nade = null;
    this.nextNade = m.time + 4 + this.rnd() * 8;
    this.nextGear = m.time + 1;
  }

  onDamaged(m: Match, p: PlayerState, attacker: PlayerState): void {
    // Being hit reveals the rough direction of the attacker (no wall knowledge beyond that).
    const err = 4 * (1 - this.d.cover * 0.5);
    this.memory.set(attacker.id, { pos: { x: attacker.move.pos.x + (this.rnd() - 0.5) * err, y: attacker.move.pos.y, z: attacker.move.pos.z + (this.rnd() - 0.5) * err }, t: m.time, visible: false });
    if (!this.target || this.state !== 'engage') this.lookAround = m.time + 1.2;
    this.hurtAt = m.time;
    // shot at from where this place hides nothing
    if (this.post && !this.post.out && vdist(this.post.from, attacker.move.pos) > 6) this.post = null;
    void p;
  }

  update(m: Match, p: PlayerState, dt: number): void {
    const inp = p.input;
    inp.jump = false;
    inp.reload = false;
    inp.fire = false;
    inp.sprint = false;
    inp.crouch = false;
    inp.ads = false;
    inp.throwing = false;
    inp.heal = false;
    inp.equip = false;
    inp.take = false;
    if (m.royale?.aloft(p.id)) return this.descend(m, p);
    if (this.wish) this.setGoal(m, p, this.wish.goal, this.wish.via);
    const eye = m.eyePos(p);
    // blinded by a flash: sees nothing new and forgets who stood where in view
    const blind = m.time < p.gear.flashUntil - 0.25;
    if (blind) for (const mem of this.memory.values()) mem.visible = false;

    // ---------------- perception
    if (!blind && m.time >= this.nextPerceive) {
      this.nextPerceive = m.time + 0.12 + this.rnd() * 0.08;
      this.perceive(m, p, eye);
    }

    // ---------------- one's own light: where it is dark the bold shine more often than the sly, and whoever has just been shot at puts it out
    if (m.weather?.dark) {
      if (m.time >= this.lampAt) {
        this.lampAt = m.time + 2.5 + this.rnd() * 3;
        this.lampOn = m.dark.at(p.move.pos) < 0.45 && this.rnd() < (0.35 + this.d.aggression * 0.75) * NATURES[this.nature].shine;
      }
      inp.lamp = this.lampOn && !(this.state === 'retreat' || (this.state !== 'engage' && m.time - p.lastDamageTime < 3));
    }

    // ---------------- what the round asks of one
    const duty = m.raid ? this.raiding(m, p) : m.royale ? this.survive(m, p) : this.flee(m, p) ?? (m.hunt ? this.seek(m, p) : m.rounds ? this.duty(m, p) : m.hill ? this.onHill(m, p) : m.flags ? this.atFlags(m, p) : (m.mode.id === 'dom' ? this.atPoints(m, p) : null) ?? (m.machines ? this.errand(m, p) : null));

    // ---------------- decide
    const tgt = this.target ? m.players.get(this.target) : undefined;
    const tMem = this.target ? this.memory.get(this.target) : undefined;
    const w = p.weapons[p.current]!;
    const lowHp = p.hp < 35;
    if (tgt && tgt.alive && tMem?.visible) {
      this.state = lowHp && this.d.cover > 0.5 && this.rnd() < this.d.cover * dt * 2 ? 'retreat' : this.state === 'retreat' && lowHp ? 'retreat' : 'engage';
    } else if (this.state === 'retreat' && p.hp < 70) {
      // keep retreating until healed
    } else {
      let newest: Memory | null = null;
      let newestId: string | null = null;
      for (const [id, mem] of this.memory) {
        const o = m.players.get(id);
        if (!o || !o.alive) continue;
        // whoever has something to do does not run after a sound, and whoever holds a place does not leave it for one far away
        if (duty && (duty.firm || vdist(mem.pos, duty.base) > duty.leash)) continue;
        if (m.time - mem.t < 5 && (!newest || mem.t > newest.t)) {
          newest = mem;
          newestId = id;
        }
      }
      if (newest && this.d.aggression > 0.3) {
        this.state = 'search';
        this.target = newestId;
        this.takePart(m, p, newestId!, newest.pos);
        // (from cover one goes where the cover is: two minds about the way would plan it anew at every step)
        if (!this.post && (!this.goal || (vdist(this.goal, newest.pos) > 3 && m.time > this.rerouteAt))) {
          this.rerouteAt = m.time + 0.5;
          this.setGoal(m, p, newest.pos, this.wayRound(m, p, newest.pos));
        }
      } else {
        this.state = 'roam';
        this.target = null;
      }
    }

    // ---------------- reload management
    if (w.mag === 0 && w.reserve > 0 && !w.reloading) inp.reload = true;
    if (this.state !== 'engage' && w.mag < w.def.magSize * 0.4 && w.reserve > 0 && !w.reloading) inp.reload = true;
    // swap to sidearm when primary is dry in close combat
    if (this.state === 'engage' && p.current === 0 && w.reloading && this.d.aggression > 0.6 && tgt && vdist(tgt.move.pos, p.move.pos) < 12) inp.slot = 1;
    if (this.state !== 'engage' && p.current === 1 && !w.reloading) inp.slot = 0;
    if (p.current === 1 && p.weapons[1]!.mag === 0) inp.slot = 0;
    if (m.royale) inp.slot = this.choose(m, p, tgt && tMem?.visible ? vdist(tgt.move.pos, p.move.pos) : -1);

    // ---------------- gear: grenades at a last known position, medicine and plates out of the fight
    this.useGear(m, p, eye, tgt, tMem);

    // ---------------- act
    let moveDir: Vec3 | null = null;
    let desiredYaw = this.aimYaw;
    let desiredPitch = 0;
    if (this.state === 'engage' && tgt) {
      const dist = vdist(tgt.move.pos, p.move.pos);
      const tp = targetPoints(tgt.move.pos, tgt.move.height, tgt.move.stance === Stance.Prone ? tgt.yaw : null);
      const base = this.aimHead ? tp.head : tp.chest;
      // the eyes follow at the speed they have seen so far, so a sudden turn is overshot and then made good
      const v = tgt.move.vel, lag = this.d.reaction * 0.45, k = 1 - Math.exp(-dt / (this.d.reaction * 0.7));
      this.seenVel.x += (v.x - this.seenVel.x) * k;
      this.seenVel.z += (v.z - this.seenVel.z) * k;
      // (and lead by most of what the arm trails behind: the better the shot, the more of it)
      const lead = 0.03 + ((2 * AIM_DAMP) / (this.d.aimSpeed * AIM_PULL)) * (0.35 + this.d.aimSpeed * 0.07);
      const aimPt = { x: base.x + this.seenVel.x * lead + (this.seenVel.x - v.x) * lag, y: base.y, z: base.z + this.seenVel.z * lead + (this.seenVel.z - v.z) * lag };
      desiredYaw = yawTo(eye, aimPt);
      desiredPitch = pitchTo(eye, aimPt);
      // errors decay while tracking
      const decay = Math.exp(-this.d.errorDecay * dt);
      this.errYaw *= decay;
      this.errPitch *= decay;
      // moving targets are harder
      const lateral = Math.abs(tgt.move.vel.x * Math.cos(desiredYaw) - tgt.move.vel.z * Math.sin(desiredYaw));
      this.errYaw += (this.rnd() - 0.5) * lateral * 0.0025 * (1.6 - this.d.aimSpeed / 7.2);
      // and so it is for somebody who is out of breath, shot at or cold: the same hands as a player's
      // (a light in the eyes at night is worse than either)
      if (m.weather?.dark && tMem?.visible && dazzles(tgt, m.eyePos(tgt), eye) && m.dark.at(p.move.pos) < 0.6) this.dazzled = m.time + 0.8;
      const s = strainOf(p.body), shaky = (s.hand - 1) * 0.0045 + s.tremor * 2 + (m.time < this.dazzled ? this.d.aimError * 0.12 : 0);
      this.errYaw += (this.rnd() - 0.5) * shaky;
      this.errPitch += (this.rnd() - 0.5) * shaky * 0.7;
      const reacted = m.time - this.acquiredAt > this.d.reaction;
      // preferred range by weapon class
      const cls = w.def.class;
      const like = NATURES[this.nature].near, [lo, hi] = cls === 'SHOTGUN' ? [0, 8] : cls === 'SMG' ? [4, 16] : cls === 'SNIPER' ? [25, 80] : cls === 'DMR' ? [15, 55] : cls === 'PISTOL' ? [3, 15] : [8, 30];
      const prefMin = lo! * like, prefMax = hi! * like;
      // strafing
      if (m.time > this.strafeUntil) {
        this.strafe = this.rnd() < 0.5 ? -1 : 1;
        this.strafeUntil = m.time + 0.35 + this.rnd() * 0.9;
        if (this.d.strafe > 0.6 && this.rnd() < 0.18 && p.move.onGround) this.crouchUntil = m.time + 0.5 + this.rnd() * 0.8;
      }
      const fx = Math.sin(desiredYaw), fz = Math.cos(desiredYaw);
      const rx = Math.cos(desiredYaw), rz = -Math.sin(desiredYaw);
      let mf = 0;
      if (dist > prefMax) mf = 1;
      else if (dist < prefMin) mf = -0.7;
      // a mate in the way: out from behind them
      const blocked = this.mateInLine(m, p, eye, dist);
      const ms = blocked ? this.strafe : this.rnd() < this.d.strafe ? this.strafe * this.d.strafe : 0;
      if (m.time - this.foughtAt > 1.5) this.heldAt = m.time;
      this.foughtAt = m.time;
      // on the way to a flag, or home with one: somebody far off does not stop them, and nobody for long: they shoot as they go
      const onward = m.flags && duty?.firm && dist > (m.time - this.heldAt > 4 ? 9 : 24) && !blocked && vdist2d(p.move.pos, duty.goal) > duty.close ? duty.goal : null;
      if (onward && (!this.goal || vdist(this.goal, onward) > 1.2 || m.time > this.repathAt || (this.pathIdx >= this.path.length && m.time > this.againAt))) this.setGoal(m, p, onward);
      const way = onward ? this.followPath(m, p) : null;
      // Shots give a place away: after a while in one place somebody with a long rifle, too, goes on for a few steps.
      const at = this.anchor, q = p.move.pos;
      if (Math.hypot(q.x - at.x, q.z - at.z) > 1.5) (at.x = q.x), (at.z = q.z), (at.t = m.time);
      if (m.time - at.t > 9) (this.shiftUntil = m.time + 2.2), (at.t = m.time);
      if (way) moveDir = way;
      else if (dist > prefMax + 6 || (m.time < this.shiftUntil && dist > 9)) {
        // close the distance via nav
        if (!this.goal || vdist(this.goal, tgt.move.pos) > 6 || m.time > this.repathAt) this.setGoal(m, p, tgt.move.pos);
        moveDir = this.followPath(m, p);
      } else if (m.time < this.shiftUntil) {
        // too close to walk round to: past them, always to the same side
        moveDir = { x: fx * 0.7 + rx * this.strafe, y: 0, z: fz * 0.7 + rz * this.strafe };
        this.strafeUntil = Math.max(this.strafeUntil, this.shiftUntil);
      } else {
        moveDir = { x: fx * mf + rx * ms, y: 0, z: fz * mf + rz * ms };
      }
      inp.ads = dist > 9 && cls !== 'SHOTGUN' ? true : cls === 'SNIPER';
      if (m.time < this.crouchUntil) inp.crouch = true;
      // firing
      const angErr = Math.abs(wrapAngle(this.aimYaw - desiredYaw)) + Math.abs(this.aimPitch - desiredPitch);
      const tol = Math.max(0.02, Math.atan2(0.45, dist)) * this.d.tolerance;
      if (reacted && angErr < tol && dist < w.def.range && !blocked) {
        if (w.def.fireMode === 'auto') {
          if (m.time >= this.burstPauseUntil) {
            if (this.burstLeft <= 0) this.burstLeft = this.d.burstMin + Math.floor(this.rnd() * (this.d.burstMax - this.d.burstMin + 1));
            inp.fire = true;
            const before = w.shots;
            void before;
            if (w.nextFire <= m.time + dt && w.mag > 0) {
              this.burstLeft--;
              if (this.burstLeft <= 0) this.burstPauseUntil = m.time + this.d.burstPause * (0.6 + this.rnd() * 0.8) * (dist > 25 ? 1.5 : 1);
            }
          }
        } else {
          this.semiToggle = !this.semiToggle;
          inp.fire = this.semiToggle && m.time >= w.nextFire;
        }
      }
      // recoil compensation: bots pull down a bit while firing
      if (inp.fire) this.aimPitch += w.def.recoil.vertical * 0.15 * (1 - this.d.aimSpeed / 10);
    } else if (this.state === 'retreat') {
      if (!this.post && (!this.goal || m.time > this.repathAt)) {
        const cover = this.findCover(m, p);
        if (cover) this.setGoal(m, p, cover);
      }
      moveDir = this.followPath(m, p);
      inp.sprint = true;
      if (tgt) {
        desiredYaw = yawTo(eye, tgt.move.pos);
        desiredPitch = 0;
      } else if (moveDir) desiredYaw = Math.atan2(moveDir.x, moveDir.z);
      if (p.hp > 80) this.state = 'roam';
    } else {
      // roam / search
      const there = duty && this.state === 'roam' && !this.post && m.time > this.noWay ? duty : null;
      if (there) {
        if (!this.goal || vdist(this.goal, there.goal) > 1.2 || m.time > this.repathAt || (this.pathIdx >= this.path.length && m.time > this.againAt && vdist2d(p.move.pos, there.goal) > there.close)) this.setGoal(m, p, there.goal);
      } else if (!this.goal || m.time > this.repathAt || (this.path.length && this.pathIdx >= this.path.length)) {
        if (this.state === 'roam' && !this.post) this.setGoal(m, p, this.pickRoamGoal(m, p));
      }
      moveDir = this.followPath(m, p);
      if (!moveDir && m.royale && there && !this.wish) moveDir = this.straight(m, p, there);
      inp.sprint = this.state === 'roam' && !!moveDir;
      if (moveDir) desiredYaw = Math.atan2(moveDir.x, moveDir.z);
      if (there && vdist2d(p.move.pos, there.goal) < there.close && Math.abs(p.move.pos.y - there.goal.y) < 1.5) {
        // there: stand, keep an eye on the way they will come, look about now and then
        moveDir = null;
        inp.sprint = false;
        inp.crouch = this.d.cover > 0.6 && !there.firm;
        if (there.look) desiredYaw = yawTo(eye, there.look) + Math.sin(m.time * 0.7 + this.d.reaction * 40) * 0.45;
      }
      if (this.state === 'search') {
        const mem = this.target ? this.memory.get(this.target) : undefined;
        if (mem && vdist(mem.pos, p.move.pos) < 18) {
          desiredYaw = yawTo(eye, mem.pos);
          desiredPitch = pitchTo(eye, { x: mem.pos.x, y: mem.pos.y + 1.3, z: mem.pos.z });
          inp.sprint = false;
          inp.ads = this.d.cover > 0.5;
        }
        if (mem && vdist(mem.pos, p.move.pos) < 2.5) this.memory.delete(this.target!);
      }
      if (m.time < this.lookAround) {
        desiredYaw += Math.sin(m.time * 3) * 1.2;
        inp.sprint = false;
      }
      desiredPitch = clamp(desiredPitch, -0.6, 0.6);
    }

    // ---------------- cover: whoever is hit, empty or hurt gets out of sight, sees to it and looks out again
    const held = this.fightFromCover(m, p, eye, dt);
    if (held) {
      moveDir = held.dir;
      inp.sprint = held.run && !(tMem?.visible && inp.fire);
      inp.crouch = held.crouch;
      if (held.look && !tMem?.visible) {
        desiredYaw = yawTo(eye, held.look);
        desiredPitch = clamp(pitchTo(eye, held.look), -0.6, 0.6);
        inp.ads = this.post!.out && w.def.class !== 'SHOTGUN';
      }
      if (held.run && moveDir && !tMem?.visible) desiredYaw = Math.atan2(moveDir.x, moveDir.z);
    } else if (this.state === 'search' && this.part === 'hold' && tMem && !tMem.visible && !w.reloading) {
      // keeps the enemy where they were seen while the others go round
      const d = vdist(tMem.pos, p.move.pos), at = { x: tMem.pos.x, y: tMem.pos.y + 1.25, z: tMem.pos.z };
      if (d > 7 && d < 45 && m.los(eye, { x: eye.x + (at.x - eye.x) * 0.8, y: eye.y + (at.y - eye.y) * 0.8, z: eye.z + (at.z - eye.z) * 0.8 })) {
        moveDir = null;
        inp.sprint = false;
        inp.crouch = this.d.cover > 0.5;
        inp.ads = w.def.class !== 'SHOTGUN';
        desiredYaw = yawTo(eye, at);
        desiredPitch = pitchTo(eye, at);
        const on = Math.abs(wrapAngle(this.aimYaw - desiredYaw)) < 0.04, age = m.time - tMem.t;
        if (on && w.def.fireMode === 'auto' && w.mag > w.def.magSize * 0.45 && age > 0.3 && age < 3 && Math.sin(m.time * 5 + this.d.reaction * 40) > 0.35 && !this.mateInLine(m, p, eye, d)) inp.fire = true;
      }
    }

    // ---------------- the train that takes people along
    const trip = m.machines && !(this.state === 'engage' && tMem?.visible) ? this.board(m, p, !!duty?.firm) ?? this.hitch(m, p, !!duty?.firm) : null;
    if (trip) {
      moveDir = trip.dir;
      inp.sprint = trip.run;
      inp.crouch = false;
      if (!tMem?.visible) {
        desiredYaw = trip.dir && trip.run ? Math.atan2(trip.dir.x, trip.dir.z) : yawTo(eye, trip.look);
        desiredPitch = 0;
      }
      this.mark.t = m.time;
    }

    // a grenade at the feet: get away from it
    const flee = this.fleeGrenade(m, p, eye);
    if (flee) {
      moveDir = flee;
      if (!tMem?.visible) {
        desiredYaw = Math.atan2(flee.x, flee.z);
        desiredPitch = 0;
        inp.sprint = true;
      }
    }
    // a gust: down on one knee while it blows, where there is an edge within three steps downwind
    const wind = m.machines?.gust();
    if (wind && (wind.phase === 'blow' || (wind.phase === 'warn' && wind.left < 0.3)) && p.move.onGround && m.machines!.windy(p.move.pos, STAND_HEIGHT, wind.dir)) {
      const { x, y, z } = p.move.pos;
      if (m.world.groundHeight(x + wind.dir[0] * 3, z + wind.dir[1] * 3, y + 0.4, 1.5) === null) (inp.crouch = true), (inp.sprint = false);
    }
    // a train: nobody walks in front of one, and whoever is on its track gets off it
    if (m.machines && p.move.on < 0) {
      const { pos } = p.move, off = m.machines.off(pos, 4.5);
      if (off) {
        // (across, if that is where they are going and there is time; along the track as well, a lamp post may be in the way)
        const go = moveDir && Math.sign(moveDir.z) === -off && Math.abs(moveDir.z) > 0.5 && m.machines.off(pos, 2.2) === 0 ? -off : off;
        moveDir = { x: (moveDir?.x ?? 0) * 0.35, y: 0, z: go };
        inp.sprint = false;
      } else if (moveDir) {
        const d = Math.hypot(moveDir.x, moveDir.z) || 1, x = pos.x + (moveDir.x / d) * 1.1, z = pos.z + (moveDir.z / d) * 1.1;
        if (m.machines.danger({ x, y: pos.y, z }, 3.2)) {
          moveDir = m.machines.danger({ x, y: pos.y, z: pos.z }, 3.2) ? null : { x: moveDir.x, y: 0, z: 0 };
          inp.sprint = false;
          // (that is waiting, not being stuck)
          this.mark.t = m.time;
        }
      }
    }
    if (blind) {
      inp.fire = false;
      inp.sprint = false;
      desiredYaw += Math.sin(m.time * 5) * 0.6;
    }
    const n = this.nade;
    if (n) {
      desiredYaw = n.yaw;
      desiredPitch = n.pitch;
      moveDir = flee;
      inp.fire = false;
      inp.ads = false;
      const onTarget = Math.abs(wrapAngle(this.aimYaw - n.yaw)) + Math.abs(this.aimPitch - n.pitch) < 0.05;
      inp.throwing = !(m.time >= n.until && (onTarget || m.time > n.until + 0.6));
      inp.nade = THROW_IDS.indexOf(n.item);
      if (!inp.throwing || p.gear.count[n.item] <= 0) {
        this.nade = null;
        this.nextNade = m.time + 13 + this.rnd() * 14;
      }
    }

    // both hands on the charge: nothing else, unless somebody is there who has to be dealt with first
    if (duty?.work && !flee && (!tMem?.visible || duty.work === 'now')) {
      // (hands at a lever, feet still: that is not being caught on something)
      this.mark.t = m.time;
      moveDir = null;
      this.nade = null;
      Object.assign(inp, { take: true, fire: false, throwing: false, melee: false, ads: false, sprint: false, crouch: !!m.rounds, heal: false, equip: false, slot: p.current });
    }

    // ---------------- aim smoothing
    const speed = n ? 9 : this.state === 'engage' ? this.d.aimSpeed : 4.5;
    const err = this.state === 'engage' && !n, om = speed * AIM_PULL, zeta = AIM_DAMP;
    this.yawVel += (wrapAngle(desiredYaw + (err ? this.errYaw : 0) - this.aimYaw) * om * om - 2 * zeta * om * this.yawVel) * dt;
    this.pitchVel += ((desiredPitch + (err ? this.errPitch : 0) - this.aimPitch) * om * om - 2 * zeta * om * this.pitchVel) * dt;
    this.yawVel = clamp(this.yawVel, -11, 11);
    this.pitchVel = clamp(this.pitchVel, -7, 7);
    this.aimYaw = wrapAngle(this.aimYaw + this.yawVel * dt);
    this.aimPitch += this.pitchVel * dt;
    inp.yaw = this.aimYaw;
    inp.pitch = clamp(this.aimPitch, -1.3, 1.3);

    // ---------------- movement into local axes
    if (moveDir) {
      const len = Math.hypot(moveDir.x, moveDir.z);
      if (len > 0.01) {
        const mx = moveDir.x / len, mz = moveDir.z / len;
        const fx = Math.sin(inp.yaw), fz = Math.cos(inp.yaw);
        const rx = Math.cos(inp.yaw), rz = -Math.sin(inp.yaw);
        inp.fwd = clamp(mx * fx + mz * fz, -1, 1) * Math.min(1, len);
        inp.right = clamp(mx * rx + mz * rz, -1, 1) * Math.min(1, len);
        if (inp.sprint && inp.fwd < 0.6) inp.sprint = false;
      } else {
        inp.fwd = 0;
        inp.right = 0;
      }
    } else {
      inp.fwd = 0;
      inp.right = 0;
    }
    if (m.time < this.jumpUntil) inp.jump = true;

    // ---------------- stuck detection
    const moved = vdist2d(p.move.pos, this.lastPos);
    this.lastPos = { ...p.move.pos };
    if (moveDir && (Math.abs(inp.fwd) + Math.abs(inp.right)) > 0.3 && moved < 0.4 * dt && !p.move.mantle && !p.move.ladder) {
      this.stuckT += dt;
      // first plan again from where we are (we may have been pushed off the path), then hop
      if (this.stuckT > 0.35 && this.stuckT - dt <= 0.35 && this.goal) this.setGoal(m, p, this.goal);
      if (this.stuckT > 0.6 && this.stuckT < 0.7) this.jumpUntil = m.time + 0.12;
      if (this.stuckT > 1.6) {
        this.stuckT = 0;
        if (this.stuckAt.length < 40) this.stuckAt.push({ ...p.move.pos });
        this.path = [];
        this.goal = null;
        this.strafe = -this.strafe;
      }
    } else this.stuckT = Math.max(0, this.stuckT - dt);
    if (m.hunt) this.test(m, p);
  }

  private perceive(m: Match, p: PlayerState, eye: Vec3): void {
    const fov = Math.cos(((this.d.fovDeg / 2) * Math.PI) / 180);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let best: PlayerState | null = null;
    let bestScore = Infinity;
    const snow = (m.weather?.snow ?? 0) > 0.5, shut = snow && indoors(m, p);
    const dust = (m.machines?.front()?.k ?? 0) > 0, roof = dust && indoors(m, p);
    for (const o of m.players.values()) {
      if (!o.alive || !m.isEnemy(p, o)) continue;
      const dx = o.move.pos.x - p.move.pos.x, dz = o.move.pos.z - p.move.pos.z;
      const d = Math.hypot(dx, dz);
      const mem = this.memory.get(o.id);
      // at night one sees far only who stands in the light, or whose muzzle flashes; whom one looks at is not lost so soon
      const reach = m.weather?.dark && m.time > o.flashUntil ? Math.max(9, this.d.viewDist * (Math.max(m.dark.at(o.move.pos), m.beams.on(o, m.players.values(), m.time)) ** 1.4 + (mem?.visible ? 0.12 : 0))) : this.d.viewDist;
      // in driving snow nobody sees farther than a player does, unless both are indoors
      const murk = snow && !(shut && indoors(m, o)) ? WHITE_OUT : Infinity;
      if (d > Math.min(reach, this.d.viewDist, murk) || (dust && m.machines!.dusty(eye, o.move.pos, roof))) {
        if (mem) mem.visible = false;
        continue;
      }
      // with nothing but a pistol one looks for something better first, as long as nobody comes close or shoots
      if (m.royale && d > 14 && p.weapons.length < 2 && p.weapons[0]!.id === 'p9' && !(p.lastFoe === o.id && m.time - p.lastDamageTime < 3) && m.royale.left() > 6) {
        if (mem) mem.visible = false;
        continue;
      }
      // (and somebody far off who has not seen one is left alone, by the careful sooner than by the bold)
      // (just down, everybody is busy with what lies about)
      if (m.royale && !mem && p.lastFoe !== o.id && m.royale.left() > 4 && d > (m.time - m.royale.of.get(p.id)!.landed < 70 ? 12 + this.d.aggression * 26 : 28 + this.d.aggression * 62 + (p.weapons[p.current]!.def.range > 200 ? 40 : 0))) continue;
      const inFov = d < 3.5 || (dx * fx + dz * fz) / Math.max(0.01, d) > fov;
      let visible = false;
      if (inFov) {
        const { head, chest } = targetPoints(o.move.pos, o.move.height, o.move.stance === Stance.Prone ? o.yaw : null);
        const chestSeen = m.sight(eye, chest);
        visible = chestSeen || m.sight(eye, head);
        if (visible && (o.id === this.target || !this.target)) this.onlyHead = !chestSeen;
      }
      // (a thing is a thing until something about it is odd)
      if (m.hunt) {
        if (!visible) m.hunt.forget(p, o, 0.16);
        else visible = m.hunt.suspects(p, o, this.d.cover, 0.16);
      }
      if (visible) {
        const wasVisible = mem?.visible;
        this.memory.set(o.id, { pos: { ...o.move.pos }, t: m.time, visible: true });
        // threat score: distance, facing me, already my target
        const facing = Math.cos(wrapAngle(o.yaw - yawTo(o.move.pos, p.move.pos)));
        const score = d - (facing > 0.9 ? 8 : 0) - (this.target === o.id ? 10 : 0) + (o.hp < 50 ? -4 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = o;
        }
        if (!wasVisible && this.target !== o.id) void 0;
      } else if (mem) mem.visible = false;
    }
    // team callouts: share sightings with teammates (teamwork)
    if (best && this.d.teamwork > 0 && this.rnd() < this.d.teamwork * 0.5) {
      for (const [bid, brain] of m.bots) {
        if (bid === p.id) continue;
        const mate = m.players.get(bid);
        if (!mate || !mate.alive || m.isEnemy(p, mate)) continue;
        if (vdist(mate.move.pos, p.move.pos) > 40) continue;
        brain.hear(best.id, best.move.pos, m.time);
      }
    }
    if (best && m.raid?.isGuard(p.id)) m.raid.alarm(best.move.pos, 60, best.id);
    if (best) {
      if (this.target !== best.id || this.state !== 'engage') {
        this.target = best.id;
        this.acquiredAt = m.time - (this.state === 'search' ? this.d.reaction * 0.4 : 0);
        const dist = vdist(best.move.pos, p.move.pos);
        const e = this.d.aimError * (0.6 + Math.min(1.2, dist / 40)) * (p.move.onGround ? 1 : 1.5);
        this.seenVel.x = this.seenVel.z = 0;
        this.headAt = 0;
        this.errYaw = (this.rnd() - 0.5) * 2 * e;
        this.errPitch = (this.rnd() - 0.5) * 1.2 * e;
      }
    }
    // one goes for the head or for the chest, and stays with it for a while
    if (m.time >= this.headAt) {
      this.headAt = m.time + 0.8 + this.rnd() * 1.2;
      this.aimHead = this.rnd() < this.d.headshot;
    }
    if (this.onlyHead) this.aimHead = true;
    // hearing
    for (const n of m.noises) {
      if (n.t <= this.lastNoiseT || n.id === p.id) continue;
      const shooter = m.players.get(n.id);
      if (!shooter || !m.isEnemy(p, shooter)) continue;
      const range = this.d.hearing * (n.sup ? 0.3 : 1);
      if (vdist(n.pos, p.move.pos) > range) continue;
      const mem = this.memory.get(n.id);
      if (mem?.visible) continue;
      const err = 5;
      this.memory.set(n.id, { pos: { x: n.pos.x + (this.rnd() - 0.5) * err, y: n.pos.y - 1.5, z: n.pos.z + (this.rnd() - 0.5) * err }, t: m.time, visible: false });
    }
    if (m.noises.length) this.lastNoiseT = m.noises[m.noises.length - 1]!.t;
  }

  /** Decides on grenades, medicine, plates and pouches (twice a second at most). */
  private useGear(m: Match, p: PlayerState, eye: Vec3, tgt: PlayerState | undefined, mem: Memory | undefined): void {
    const inp = p.input;
    inp.med = -1;
    if (this.nade || p.gear.ready || p.gear.use || m.time < this.nextGear) return;
    this.nextGear = m.time + 0.4 + this.rnd() * 0.3;
    if (p.move.ladder || p.move.zip || p.move.mantle) return;
    const seesEnemy = !!mem?.visible && this.state === 'engage';
    if (!seesEnemy) {
      if (p.hp < 70 && MED_IDS.some((id) => p.gear.count[id] > 0)) {
        inp.heal = true;
        return;
      }
      if (this.d.cover >= 0.6 && this.state === 'roam' && p.gear.armor <= 25 && p.gear.count.plate > 0) {
        inp.equip = true;
        return;
      }
    }
    const pouch = m.gear.drops.length ? nearestDrop(m.gear.drops, p) : null;
    if (pouch && canTake(p, pouch)) inp.take = true;
    // grenades: at someone who just went out of sight, or smoke to break off a lost fight
    if (m.time < this.nextNade || !tgt?.alive || !mem || m.gear.thrown.length >= 3) return;
    const d = vdist(mem.pos, p.move.pos);
    let item: ThrowId | null = null;
    let at = mem.pos;
    if (this.state === 'search' && !mem.visible && m.time - mem.t < 4 && d > 8 && d < 27 && this.rnd() < this.d.aggression * 0.4) {
      item = p.gear.count.frag > 0 && !(p.gear.count.flash > 0 && this.rnd() < 0.35) ? 'frag' : p.gear.count.flash > 0 ? 'flash' : null;
    } else if (this.state === 'retreat' && mem.visible && d > 9 && p.gear.count.smoke > 0 && this.d.cover >= 0.6) {
      item = 'smoke';
      at = { x: p.move.pos.x + (mem.pos.x - p.move.pos.x) * 0.4, y: p.move.pos.y, z: p.move.pos.z + (mem.pos.z - p.move.pos.z) * 0.4 };
    }
    if (!item) return;
    if (item === 'frag') for (const o of m.players.values()) if (o.id !== p.id && o.alive && !m.isEnemy(p, o) && vdist(o.move.pos, at) < THROWS.frag.radius) return;
    // low arc that comes down a little short of the spot (it bounces on)
    const v = THROWS[item].speed, g = 14;
    const flat = Math.max(1, Math.hypot(at.x - eye.x, at.z - eye.z) - 1.5), dy = at.y - eye.y;
    const disc = v ** 4 - g * (g * flat * flat + 2 * dy * v * v);
    if (disc < 0) return;
    const yaw = yawTo(eye, at), pitch = clamp(0.12 - Math.atan((v * v - Math.sqrt(disc)) / (g * flat)), -1.2, 1.2);
    const arc = throwArc(m.world, { ...p, yaw, pitch, move: { ...p.move, vel: { x: 0, y: 0, z: 0 } } }, item, 1.6, 1 / 20);
    const end = arc[arc.length - 1]!;
    if (vdist2d(end, at) > 6 || (item !== 'smoke' && vdist(end, p.move.pos) < 7)) {
      this.nextNade = m.time + 2.5; // something is in the way: try again from elsewhere
      return;
    }
    this.nade = { item, yaw, pitch, from: m.time, until: m.time + THROW_WINDUP + 0.1 + (item === 'frag' ? this.rnd() * this.d.cover * 1.6 : 0) };
  }

  /** Direction away from a live frag close by, or null. */
  private fleeGrenade(m: Match, p: PlayerState, eye: Vec3): Vec3 | null {
    if (this.d.cover < 0.25) return null; // recruits do not notice
    for (const g of m.gear.thrown) {
      if (g.kind !== 'frag' || g.fuse > 2.6) continue;
      const dx = p.move.pos.x - g.pos.x, dz = p.move.pos.z - g.pos.z, d = Math.hypot(dx, dz);
      if (d > 6.5 || Math.abs(g.pos.y - p.move.pos.y) > 3 || !m.los(eye, { x: g.pos.x, y: g.pos.y + 0.15, z: g.pos.z })) continue;
      return d > 0.05 ? { x: dx / d, y: 0, z: dz / d } : { x: 1, y: 0, z: 0 };
    }
    return null;
  }

  /** On the way to a lever or a desk, until when, and where one stands at it. */
  private job: { i: number; c: number; until: number; at: Vec3 } | null = null;
  private nextJob = 0;
  /** What was seen to last: there is more to do on a map than one thing. */
  private lastJob = -1;

  /** Where a fight has been fought from since when, and until when the place is being changed. */
  private readonly anchor = { x: 0, z: 0, t: 0 };
  private shiftUntil = 0;

  /** Out of the store before it is frozen; whoever is shut in goes for the lever of the nearest door. */
  private flee(m: Match, p: PlayerState): Duty | null {
    const mc = m.machines, f = mc && mc.store >= 0 && mc.inStore(p.move.pos) ? mc.frozen() : null;
    if (!mc || !f || !(f.phase === 'shut' || (f.phase === 'warn' && f.left < 7.5))) return null;
    const mid = { x: (f.def.room.min.x + f.def.room.max.x) / 2, z: (f.def.room.min.z + f.def.room.max.z) / 2 };
    let best: { d: GateDef; i: number } | null = null, far = Infinity;
    mc.defs.forEach((d, i) => {
      if (d.kind !== 'gate') return;
      // (a door on the other level is further than it looks)
      const r = Math.hypot(d.at.x - p.move.pos.x, d.at.z - p.move.pos.z) + 4 * Math.abs(d.at.y - p.move.pos.y);
      if (r < far) (far = r), (best = { d, i });
    });
    if (!best) return null;
    const { d, i } = best as { d: GateDef; i: number }, across = d.axis === 'x' ? 'z' : 'x', way = Math.sign(d.at[across] - mid[across]);
    if (mc.gateOpen(d, mc.state[i]!)) {
      const out = { ...d.at, [across]: d.at[across] + way * 1.7 };
      return { goal: out, base: out, leash: 0, firm: true, close: 0.5 };
    }
    const c = d.controls[0]!, node = m.nav.nearest({ x: c.at.x, y: d.at.y, z: c.at.z - (across === 'z' ? way * 0.7 : 0) }, 2.5), goal = node >= 0 ? m.nav.pos(node) : { ...d.at, [across]: d.at[across] - way };
    const near = mc.near(p);
    return { goal, base: goal, leash: 0, firm: true, close: 0.4, look: c.at, work: near?.i === i && mc.free(i) ? 'now' : undefined };
  }

  /** Now and then somebody who has nobody to fight sends the next train round the other side, or has the crane close another gap. */
  private errand(m: Match, p: PlayerState): Duty | null {
    const mc = m.machines!, now = m.time;
    if (this.job) {
      const { i, c, until } = this.job;
      if (now > until || !mc.free(i, c) || mc.finished(p) || this.state === 'retreat') (this.lastJob = i), (this.job = null);
    } else if (this.state === 'roam' && now > this.nextJob) {
      if (!this.nextJob) this.nextJob = now + 5 + this.rnd() * 30;
      else {
        this.nextJob = now + 18 + this.rnd() * 36;
        let best = Infinity;
        const from = m.nav.nearest(p.move.pos), near: { i: number; k: number; node: number; at: Vec3; secs: number; far: number }[] = [];
        mc.defs.forEach((d, i) => {
          if (!mc.free(i) || mc.taken(i) || (i === this.lastJob && mc.defs.length > 2)) return;
          d.controls.forEach((c, k) => {
            if (vdist(c.at, p.move.pos) > JOB_WAY || c.aboard || !mc.free(i, k)) return;
            const node = m.nav.nearest({ x: c.at.x, y: c.at.y - 1, z: c.at.z }, 2.5), at = node >= 0 ? m.nav.pos(node) : null;
            if (!at || Math.hypot(at.x - c.at.x, at.z - c.at.z) > (c.reach ?? 1.5) - 0.4 || Math.abs(c.at.y - 1 - at.y) > 0.9) return;
            near.push({ i, k, node, at: { ...at }, secs: c.secs, far: vdist(at, p.move.pos) });
          });
        });
        // (three searches at the most: more in one step are to be seen as a hitch)
        for (const { i, k, node, at, secs } of near.sort((a, b) => a.far - b.far).slice(0, 3)) {
          // as far as one walks, not as the crow flies: up into the signal box it is a good way round
          const way = m.nav.findPath(from, node, undefined, JOB_WAY * 1.5), long = way ? way.reduce((s, n, q) => (q ? s + vdist(m.nav.pos(n), m.nav.pos(way[q - 1]!)) : 0), 0) : Infinity;
          // the nearest as a rule, but not always
          const w = long * (0.6 + this.rnd() * 0.8);
          if (long > JOB_WAY || w > best) continue;
          best = w;
          this.job = { i, c: k, until: now + 8 + long / 3 + secs, at };
        }
        // (nothing near: soon again)
        if (!this.job) this.nextJob = now + 6 + this.rnd() * 6;
      }
    }
    if (!this.job) return null;
    const { i, c, at } = this.job, look = mc.defs[i]!.controls[c]!.at, near = mc.near(p), there = near?.i === i && near.c === c;
    // (within reach is near enough: what stands in front of a panel need not be walked through)
    // (shots somewhere else on the map are no reason to turn round: somebody is always shooting)
    return { goal: at, base: p.move.pos, leash: there ? 5 : 15, firm: false, close: there ? 2 : 0.45, look, work: there && mc.free(i, c) ? 'free' : undefined };
  }

  /** Teammate callout. */
  hear(enemyId: string, pos: Vec3, t: number): void {
    const mem = this.memory.get(enemyId);
    if (mem?.visible) return;
    this.memory.set(enemyId, { pos: { ...pos }, t, visible: false });
  }

  /**
   * Attack and defence: where this bot belongs right now. Everybody works it out from what all of their side know
   * (who is alive, who has the charge, where it lies), so nobody has to be told, and nobody knows what the other side does.
   */
  private duty(m: Match, p: PlayerState): Duty | null {
    const r = m.rounds!, s = r.state, now = m.time;
    if (s.phase === 'over' || !r.sites.length) return null;
    const us = [...m.players.values()].filter((o) => o.alive && o.team === p.team), mine = us.findIndex((o) => o.id === p.id);
    const left = s.until - now, hold = (of: Vec3, leash: number): Duty => {
      const g = this.standGuard(m, p, of, 3.5, this.approach(m, p, of));
      return { goal: g.at, base: of, leash, firm: false, close: 1, look: g.look };
    };
    const go = (goal: Vec3, close: number): Duty => ({ goal, base: goal, leash: 0, firm: true, close });
    const nearest = (to: Vec3, n: number): boolean => us.filter((o) => o.isBot).sort((a, b) => vdist(a.move.pos, to) - vdist(b.move.pos, to)).slice(0, n).some((o) => o.id === p.id);

    if (s.phase === 'armed') {
      const at = s.at!, doing = s.work.some((w) => w.id === p.id);
      // too late for it, or nothing more to be done: away from there
      if (left < 4 && !doing && vdist(at, p.move.pos) < 12) return go(this.standGuard(m, p, at, 15).at, 1);
      if (r.attacks(p)) return hold(at, 24);
      const other = s.work.some((w) => w.id !== p.id);
      if (doing || (!other && nearest(at, 1) && left > r.rule.disarm)) {
        const d = go(at, 1);
        if (r.may(p) === 'disarm') d.work = left < r.rule.disarm + 2.5 || (doing && r.progress(p.id) > 0.75) ? 'now' : 'free';
        return d;
      }
      return hold(at, 20);
    }

    if (r.attacks(p)) {
      if (s.at) return nearest(s.at, 2) ? go(s.at, 0.4) : hold(s.at, 26);
      const site = r.sites.find((x) => x.id === r.plan) ?? r.sites[0]!;
      // more of us than of them: no more waiting
      let them = 0;
      for (const o of m.players.values()) if (o.alive && o.team !== p.team) them++;
      const since = r.rule.time - left + (us.length > them ? 60 : 0);
      if (s.carrier === p.id) {
        // behind the others, and in once they are, unless time runs short
        if (since < r.when + 2.5 && us.length > 1) return { ...go(this.stage(m, p, site.pos, 36), 2), firm: false, leash: 14 };
        const d = go({ ...site.pos }, site.radius * 0.55);
        if (r.may(p) === 'arm' && vdist2d(p.move.pos, site.pos) < site.radius * 0.8) d.work = 'free';
        return d;
      }
      // one goes a way of their own for a while, as long as there are enough of them
      if (us.length > 3 && mine === s.n % us.length && left > r.rule.time * 0.55) return null;
      // two come a little later, and from where they waited: whoever holds the site has more than one way to watch
      if (since < r.when + (mine % 5 > 2 ? 4 : 0)) {
        const at = this.stage(m, p, site.pos, 24 + (mine % 3) * 3), g = this.standGuard(m, p, at, 1.5);
        return { goal: g.at, base: at, leash: 16, firm: false, close: 1.2, look: site.pos };
      }
      return hold(site.pos, 26);
    }

    // defenders: half of them each, until they know better. They let the others come, and look where those are heard.
    // One of theirs seen at the other site may be a trick: one goes there. Two of them, or one of one's own lost there, is no trick.
    const known = r.sites.map((x) => [...this.memory].filter(([id, k]) => m.players.get(id)?.alive && now - k.t < 6 && vdist(k.pos, x.pos) < 24).length);
    const lost = r.sites.map((x) => [...m.players.values()].some((o) => !o.alive && o.team === p.team && now - o.deathTime < 10 && vdist(o.move.pos, x.pos) < 16));
    const own = (mine + s.n) % r.sites.length, first = us.findIndex((_, i) => (i + s.n) % r.sites.length === own) === mine;
    const there = known.findIndex((n, i) => i !== own && !known[own] && (n >= 2 || lost[i] || (n === 1 && first)));
    if (there >= 0) this.alarm = { site: there, until: now + 14 };
    else if (known[own]) this.alarm = null;
    const d = hold(r.sites[this.alarm && now < this.alarm.until ? this.alarm.site : own]!.pos, 22);
    let near = 30;
    for (const [id, k] of this.memory) {
      const far = vdist(k.pos, p.move.pos);
      if (now - k.t < 4 && far < near && m.players.get(id)?.alive) (near = far), (d.look = k.pos);
    }
    return d;
  }

  /** Where one looks next for whoever hides, and what one is about to put to the test there. */
  private look: { at: Vec3; until: number; test: Vec3 | null; shots: number } | null = null;
  /** Prop Hunt: from one group of things to the next, each hunter somewhere else; now and then a shot at one that looks odd. */
  private seek(m: Match, p: PlayerState): Duty | null {
    const h = m.hunt!, all = h.places();
    if (h.state.phase !== 'hunt' || !all.length || !m.navReady) return null;
    if (!this.look || m.time > this.look.until) {
      let best = all[0]!.at, top = -Infinity;
      for (let i = 0; i < 12; i++) {
        const q = all[Math.floor(this.rnd() * all.length)]!.at;
        let k = this.rnd() * 12 - Math.abs(vdist(q, p.move.pos) - 18) * 0.35;
        for (const [id, b] of m.bots) if (id !== p.id && b.look && vdist(b.look.at, q) < 12) k -= 8;
        if (k > top) (top = k), (best = q);
      }
      const n = m.nav.randomNear(best, 3, this.rnd);
      this.look = { at: n >= 0 ? m.nav.pos(n) : best, until: m.time + 9 + vdist(best, p.move.pos) / 4, test: null, shots: 0 };
    }
    const l = this.look, here = vdist2d(p.move.pos, l.at) < 2.2;
    if (here && l.until > m.time + 5) {
      l.until = m.time + 2 + this.rnd() * 3;
      // the poorer the hunter, the more often it is only a crate
      const near = all.filter((q) => vdist(q.at, p.move.pos) < 7 && m.los(m.eyePos(p), { x: q.at.x, y: q.at.y + 0.9, z: q.at.z }));
      if (near.length && p.hp > 60 && this.rnd() < 0.42 - this.d.cover * 0.3) (l.test = near[Math.floor(this.rnd() * near.length)]!.at), (l.shots = 1 + Math.floor(this.rnd() * 3));
    }
    return { goal: l.at, base: l.at, leash: 45, firm: false, close: 1.6, ...(l.test && { look: l.test }) };
  }
  /** The finger on it, once the sights are there (after everything else is decided). */
  private test(m: Match, p: PlayerState): void {
    const l = this.look, inp = p.input;
    if (!l?.test || this.state !== 'roam') return;
    const eye = m.eyePos(p), dx = l.test.x - eye.x, dz = l.test.z - eye.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz), pitch = -Math.atan2(l.test.y + 0.35 - eye.y, d), off = wrapAngle(yaw - p.yaw);
    inp.yaw = p.yaw + clamp(off, -0.09, 0.09);
    inp.pitch = p.pitch + (pitch - p.pitch) * 0.15;
    this.aimYaw = inp.yaw;
    if (Math.abs(off) * d > 0.25 || Math.abs(pitch - p.pitch) * d > 0.25 || p.move.sprinting) return;
    const w = p.weapons[p.current]!;
    if (w.nextFire <= m.time && m.time > this.tapAt) (inp.fire = true), (this.tapAt = m.time + 0.3), --l.shots <= 0 && (l.test = null);
  }
  private tapAt = 0;

  /** King of the Hill: two of three stand in it, the others see to whoever comes; when it is about to move, some are off to the next one. */
  private onHill(m: Match, p: PlayerState): Duty {
    const h = m.hill!, left = h.state.until! - m.time, us = [...m.players.values()].filter((o) => o.team === p.team), mine = us.findIndex((o) => o.id === p.id);
    const to = left < 9 && mine % 3 === 1 && h.state.owner !== 1 - p.team ? h.next : h.place, way = this.approach(m, p, to.pos);
    if (mine % 3 === 2 && h.state.owner === p.team) {
      const g = this.standGuard(m, p, to.pos, to.radius + 1.5, way);
      return { goal: g.at, base: to.pos, leash: 22, firm: false, close: 1, look: g.look };
    }
    const at = this.placeIn(m, p, to, way);
    const inIt = to === h.place && h.inside(p);
    return { goal: at, base: at, leash: inIt ? 9 : 14, firm: false, close: 0.9, look: way[mine % Math.max(1, way.length)] };
  }

  /**
   * Domination: each takes on a point that is not theirs yet, the near ones before the far ones and not all of them the
   * same, and stays in it until it is taken; then one or two watch what they have. One of five goes where they like.
   */
  private atPoints(m: Match, p: PlayerState): Duty | null {
    const mine = [...m.players.values()].filter((o) => o.team === p.team).findIndex((o) => o.id === p.id), open = (id: string): boolean => m.points.find((q) => q.id === id)!.owner !== p.team;
    let k = this.claim;
    if (k && (m.time > k.until || (!k.keep && !open(k.id)) || (k.keep && m.points.some((q) => q.owner !== p.team)))) k = this.claim = null;
    if (!k) {
      if (mine % 5 === 4 || !m.points.length) return null;
      const all = m.points.every((q) => q.owner === p.team);
      if (all && mine % 5 > 2) return null;
      let best = Infinity, id = '';
      for (const c of m.map.capture) {
        if (!all && !open(c.id)) continue;
        let mates = 0;
        for (const [bid, b] of m.bots) if (bid !== p.id && b.claim?.id === c.id && m.players.get(bid)?.alive && m.players.get(bid)!.team === p.team) mates++;
        const w = vdist(c.pos, p.move.pos) * (0.8 + this.rnd() * 0.4) + mates * (all ? 200 : 22);
        if (w < best) (best = w), (id = c.id);
      }
      k = this.claim = { id, keep: all, until: m.time + (all ? 12 : 30) + this.rnd() * 10 };
      this.spot = null;
    }
    const c = m.map.capture.find((q) => q.id === k!.id)!;
    if (k.keep) {
      const g = this.standGuard(m, p, c.pos, c.radius + 1.5, this.approach(m, p, c.pos));
      return { goal: g.at, base: c.pos, leash: 20, firm: false, close: 1, look: g.look };
    }
    const way = this.approach(m, p, c.pos), at = this.placeIn(m, p, c, way), inIt = vdist2d(p.move.pos, c.pos) < c.radius && Math.abs(p.move.pos.y - c.pos.y) < 2.5;
    return { goal: at, base: inIt ? at : p.move.pos, leash: inIt ? 8 : 11, firm: false, close: 0.9, look: way[Math.max(0, mine) % Math.max(1, way.length)] };
  }

  /** A place of one's own within a circle that has to be held, with something to hide behind if there is one. */
  private placeIn(m: Match, p: PlayerState, to: { id: string; pos: Vec3; radius: number }, way: Vec3[]): Vec3 {
    let s = this.spot;
    if (!s || s.id !== to.id || m.time > s.until) {
      let at = to.pos, best = -1, node = -1;
      if (m.navReady) for (let i = 0; i < 10; i++) {
        const a = this.rnd() * Math.PI * 2, r = to.radius * Math.sqrt(this.rnd()) * 0.85, k = m.nav.nearest({ x: to.pos.x + Math.sin(a) * r, y: to.pos.y, z: to.pos.z + Math.cos(a) * r }, 2);
        if (k < 0) continue;
        const c = m.nav.pos(k);
        if (!within(c, to.pos, to.radius * 0.9, 1.5)) continue;
        let q = this.rnd() * 2;
        for (const o of m.players.values()) if (o.team === p.team && o.id !== p.id && o.alive && vdist(o.move.pos, c) < 2) q -= 2;
        for (const b of way) if (!m.los({ x: c.x, y: c.y + 0.9, z: c.z }, { x: b.x, y: b.y + 1.5, z: b.z })) q += 0.6;
        if (q > best) (best = q), (at = c), (node = k);
      }
      // (a shelf, or the roof of something: nobody gets up there)
      if (node >= 0 && !m.nav.findPath(m.nav.nearest(to.pos), node, 600)) at = to.pos;
      s = this.spot = { id: to.id, at: { ...at }, until: m.time + 9 + this.rnd() * 12 };
    }
    return s.at;
  }

  /**
   * Capture the Flag: two stay with their own flag, the others go for the other one; who has it runs home, the nearest
   * go with them. When their own is gone they cut its way off, or follow whoever they have seen with it.
   */
  private atFlags(m: Match, p: PlayerState): Duty {
    const f = m.flags!, now = m.time, us = [...m.players.values()].filter((o) => o.alive && o.team === p.team), mine = us.findIndex((o) => o.id === p.id);
    const own = f.state[p.team]!, theirs = f.state[1 - p.team]!, home = f.stand(p.team).pos, there = f.stand(1 - p.team).pos;
    const go = (goal: Vec3, close: number): Duty => ({ goal, base: goal, leash: 0, firm: true, close });
    const hold = (of: Vec3, leash: number, least = 3.5): Duty => {
      const g = this.standGuard(m, p, of, least, this.approach(m, p, of));
      return { goal: g.at, base: of, leash, firm: false, close: 1, look: g.look };
    };
    const nearest = (to: Vec3, n: number): boolean => us.filter((o) => o.isBot && !f.carried(o.id)).sort((a, b) => vdist(a.move.pos, to) - vdist(b.move.pos, to)).slice(0, n).some((o) => o.id === p.id);
    if (theirs.carrier === p.id) return own.home ? go(home, 0.4) : { ...hold(home, 0, 6), firm: true };
    if (!own.home && own.at && nearest(own.at, 2)) return go(own.at, 0.3);
    if (!theirs.home && theirs.at && nearest(theirs.at, 2)) return go(theirs.at, 0.3);
    if (own.carrier) {
      const seen = this.memory.get(own.carrier), sure = f.shown ? m.players.get(own.carrier)!.move.pos : seen && now - seen.t < 7 ? seen.pos : null;
      if (sure) return { ...go(sure, 1), firm: false, leash: 12 };
      if (mine % 2 === 0) return hold(there, 26, 5);
    }
    const mate = theirs.carrier ? m.players.get(theirs.carrier) : undefined;
    if (mate && (nearest(mate.move.pos, 2) || mine % 5 > 1)) {
      const k = mate.move.vel, at = { x: mate.move.pos.x - Math.sign(k.x) * 2.5, y: mate.move.pos.y, z: mate.move.pos.z - Math.sign(k.z) * 1.5 };
      return { goal: at, base: at, leash: 16, firm: false, close: 3 };
    }
    // ahead they guard it with two, and where the flags stand close to each other; otherwise with one
    if (mine % 5 < (m.teamScore[p.team]! > m.teamScore[1 - p.team]! || vdist(home, there) < 62 ? 2 : 1)) return hold(home, 20, 5);
    // one of them goes a way of their own for a while and comes when they are not looked for
    if (mine % 5 === 4 && (now + mine * 7) % 40 < 14) return { goal: this.stage(m, p, there, 30), base: there, leash: 40, firm: false, close: 2 };
    return go(there, 0.4);
  }

  /** Where one waits on the way to `to` until all are there: so many metres of the way before it. */
  private stage(m: Match, p: PlayerState, to: Vec3, short: number): Vec3 {
    const w = this.waits;
    if (w && vdist(w.of, to) < 0.5) return w.at;
    let at = p.move.pos;
    const way = m.navReady ? m.nav.findPath(m.nav.nearest(p.move.pos), m.nav.nearest(to)) : null;
    for (let i = (way?.length ?? 0) - 1, d = 0; i > 0; i--) {
      d += vdist(m.nav.pos(way![i]!), m.nav.pos(way![i - 1]!));
      at = m.nav.pos(way![i - 1]!);
      // (out of sight of the place, if there is such a spot not much farther back)
      if (d >= short + 14 || (d >= short && !m.los({ x: at.x, y: at.y + 1.5, z: at.z }, { x: to.x, y: to.y + 1.4, z: to.z }))) break;
    }
    this.waits = { of: { ...to }, at: { ...at } };
    return at;
  }

  /** Where the others will most likely come from on their way from their side to `of`: the last places of that way, the nearest first. */
  private approach(m: Match, p: PlayerState, of: Vec3): Vec3[] {
    const known = this.ways.find((w) => vdist(w.of, of) < 0.5);
    if (known) return known.by;
    const by: Vec3[] = [], side = 1 - (m.rounds?.side(p) ?? p.team), from = m.map.spawns.filter((x) => x.team === side);
    if (!m.navReady || !from.length) return by;
    const a = from[Math.floor(this.rnd() * from.length)]!, way = m.nav.findPath(m.nav.nearest(a.pos), m.nav.nearest(of)) ?? [];
    for (let i = way.length - 1, d = 0, next = 6; i > 0 && by.length < 5; i--) {
      const c = m.nav.pos(way[i - 1]!);
      d += vdist(m.nav.pos(way[i]!), c);
      if (d >= next) by.push({ ...c }), (next = d + 4);
    }
    this.ways.push({ of: { ...of }, by });
    return by;
  }

  /** A place some way off `of` from which one sees it and the way the others come, looking there. */
  private standGuard(m: Match, p: PlayerState, of: Vec3, least = 3.5, by: Vec3[] = []): { of: Vec3; at: Vec3; look: Vec3; until: number } {
    const g = this.guard;
    if (g && vdist(g.of, of) < 0.5 && m.time < g.until && vdist2d(g.at, of) >= least - 1.5) return g;
    let at = of, far = -1;
    if (m.navReady) for (let i = 0; i < 9; i++) {
      const a = this.rnd() * Math.PI * 2, r = least + this.rnd() * 7.5, k = m.nav.nearest({ x: of.x + Math.sin(a) * r, y: of.y, z: of.z + Math.cos(a) * r }, 3);
      if (k < 0) continue;
      const c = m.nav.pos(k), d = vdist2d(c, of);
      if (d < least - 1 || Math.abs(c.y - of.y) > 4) continue;
      let q = this.rnd() * 3 + (m.los({ x: c.x, y: c.y + 1.5, z: c.z }, { x: of.x, y: of.y + 0.8, z: of.z }) ? 5 : 0);
      for (const o of m.players.values()) if (o.id !== p.id && o.alive && o.team === p.team && vdist(o.move.pos, c) < 3.5) q -= 3;
      // (whoever has stood somewhere long enough goes somewhere else)
      if (g && vdist(p.move.pos, c) < 3) q -= 6;
      // the more of the way one overlooks, and from the farther off, the better
      for (const b of by) if (m.los({ x: c.x, y: c.y + 1.1, z: c.z }, { x: b.x, y: b.y + 1.2, z: b.z })) q += 1 + Math.min(1.5, vdist2d(c, b) / 12);
      if (q > far) (far = q), (at = c);
    }
    let look = of, long = 0;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, d = { x: Math.sin(a), y: 0, z: Math.cos(a) }, hit = m.world.raycast({ x: at.x, y: at.y + 1.5, z: at.z }, d, 30, BoxFlag.SHOOT_THROUGH | BoxFlag.INVISIBLE), t = (hit?.t ?? 30) * (0.7 + this.rnd() * 0.6);
      if (t > long) (long = t), (look = { x: at.x + d.x * 8, y: at.y + 1.4, z: at.z + d.z * 8 });
    }
    // (the farthest place of the way that can be seen from here: there one sees them first)
    for (const b of by) if (m.los({ x: at.x, y: at.y + 1.1, z: at.z }, { x: b.x, y: b.y + 1.2, z: b.z })) look = { x: b.x, y: b.y + 1.2, z: b.z };
    return (this.guard = { of: { ...of }, at: { ...at }, look, until: m.time + 8 + this.rnd() * 14 });
  }

  private pickRoamGoal(m: Match, p: PlayerState): Vec3 {
    // objectives first
    if (m.mode.id === 'dom' && m.points.length) {
      // whoever is on their way to a point goes there, and whoever has begun to take it stays until it is theirs
      const open = (c: { id: string } | undefined): boolean => !!c && m.points.find((q) => q.id === c.id)!.owner !== p.team;
      const on = m.map.capture.find((c) => vdist2d(p.move.pos, c.pos) < c.radius && Math.abs(p.move.pos.y - c.pos.y) < 2);
      if (on && open(on)) {
        const a = this.rnd() * Math.PI * 2, r = on.radius * 0.6 * this.rnd();
        return { x: on.pos.x + Math.sin(a) * r, y: on.pos.y, z: on.pos.z + Math.cos(a) * r };
      }
      const to = this.goal && m.map.capture.find((c) => vdist(this.goal!, c.pos) < 3);
      if (to && open(to) && this.rnd() < 0.8) return { ...this.goal! };
      const opts = m.points
        .map((cp) => ({ cp, def: m.map.capture.find((c) => c.id === cp.id)! }))
        .filter((o) => o.cp.owner !== p.team || this.rnd() < 0.15)
        .sort((a, b) => vdist(a.def.pos, p.move.pos) - vdist(b.def.pos, p.move.pos));
      const pick = opts[Math.min(opts.length - 1, this.rnd() < 0.65 ? 0 : 1)];
      if (pick) return { x: pick.def.pos.x + (this.rnd() - 0.5) * 3, y: pick.def.pos.y, z: pick.def.pos.z + (this.rnd() - 0.5) * 3 };
    }
    if (m.mode.id === 'kc' && m.tags.length) {
      let best: Vec3 | null = null;
      let bd = 30;
      for (const t of m.tags) {
        const d = vdist(t.pos, p.move.pos);
        if (d < bd) {
          bd = d;
          best = t.pos;
        }
      }
      if (best) return best;
    }
    // with a mate: whoever works together goes together, a few steps apart
    if (m.mode.teams && this.rnd() < this.d.teamwork * 0.7) {
      let with_: BotBrain | null = null, near = 45;
      for (const [bid, b] of m.bots) {
        const mate = m.players.get(bid);
        if (bid === p.id || !mate?.alive || mate.team !== p.team || !b.goal || bid > p.id) continue;
        const d = vdist(mate.move.pos, p.move.pos);
        if (d < near) { near = d; with_ = b; }
      }
      if (with_?.goal) return { x: with_.goal.x + (this.rnd() - 0.5) * 7, y: with_.goal.y, z: with_.goal.z + (this.rnd() - 0.5) * 7 };
    }
    // hunt the most recent memory if aggressive
    const hs = m.map.hotspots;
    const large = !!m.map.terrain;
    const weights = hs.map((h) => {
      const d = vdist(h, p.move.pos);
      let wgt = d < 8 ? 0.1 : d < 60 ? 1.2 : 0.6;
      // kilometres of island: stay where the fight is, the far places are for drop modes
      if (large && d > 60) wgt = 0.6 * Math.exp(-(d - 60) / 90);
      // spread bots
      for (const [bid, b] of m.bots) if (bid !== p.id && b.goal && vdist(b.goal, h) < 6) wgt *= 0.4;
      return wgt;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = this.rnd() * total;
    for (let i = 0; i < hs.length; i++) {
      r -= weights[i]!;
      if (r <= 0) return hs[i]!;
    }
    return hs[0] ?? p.move.pos;
  }

  /** Somebody of one's own team stands in the way of the bullet. */
  private mateInLine(m: Match, p: PlayerState, eye: Vec3, dist: number): boolean {
    if (!m.mode.teams) return false;
    const fx = Math.sin(this.aimYaw), fz = Math.cos(this.aimYaw);
    for (const o of m.players.values()) {
      if (!o.alive || o.id === p.id || o.team !== p.team) continue;
      const dx = o.move.pos.x - eye.x, dz = o.move.pos.z - eye.z, along = dx * fx + dz * fz;
      if (along < 0.4 || along > dist || Math.abs(dx * fz - dz * fx) > 0.45) continue;
      const y = eye.y - Math.tan(this.aimPitch) * along;
      if (y > o.move.pos.y - 0.1 && y < o.move.pos.y + o.move.height + 0.1) return true;
    }
    return false;
  }

  /** Who does what about an enemy several know of. Everybody comes to the same answer, so nobody has to be told. */
  private takePart(m: Match, p: PlayerState, enemy: string, at: Vec3): void {
    if (this.partFor === enemy && m.time < this.partUntil) return;
    this.partFor = enemy;
    this.partUntil = m.time + 7;
    this.part = 'push';
    if (this.d.teamwork <= 0.25) return;
    const us: { id: string; d: number }[] = [{ id: p.id, d: vdist(p.move.pos, at) }];
    if (m.mode.teams) for (const [bid, b] of m.bots) {
      const mate = m.players.get(bid);
      if (bid === p.id || !mate?.alive || mate.team !== p.team || b.target !== enemy || vdist(mate.move.pos, at) > 45) continue;
      us.push({ id: bid, d: vdist(mate.move.pos, at) });
    }
    if (us.length < 2) {
      if (this.rnd() < this.d.teamwork * 0.45 * NATURES[this.nature].round) this.part = this.rnd() < 0.5 ? 'left' : 'right';
      return;
    }
    us.sort((a, b) => a.d - b.d || (a.id < b.id ? -1 : 1));
    this.part = (['hold', 'left', 'right', 'push'] as const)[us.findIndex((u) => u.id === p.id) % 4]!;
  }

  /** A point beside the enemy to go through on the way there, or none. */
  private wayRound(m: Match, p: PlayerState, at: Vec3): Vec3 | undefined {
    if (this.part !== 'left' && this.part !== 'right') return undefined;
    const dx = at.x - p.move.pos.x, dz = at.z - p.move.pos.z, d = Math.hypot(dx, dz);
    if (d < 9 || d > 60 || !m.navReady) return undefined;
    const s = this.part === 'left' ? -1 : 1, out = clamp(d * 0.6, 8, 18);
    for (const f of [1, 0.7]) {
      const via = { x: at.x - (dx / d) * 2 + (dz / d) * s * out * f, y: at.y, z: at.z - (dz / d) * 2 - (dx / d) * s * out * f };
      const n = m.nav.nearest(via, 4);
      if (n >= 0 && vdist2d(m.nav.pos(n), via) < 5) return m.nav.pos(n);
    }
    return undefined;
  }

  /** Whether and how to use cover right now: where to go, whether to duck, where to look. Null: fight on in the open. */
  private fightFromCover(m: Match, p: PlayerState, eye: Vec3, dt: number): { dir: Vec3 | null; run: boolean; crouch: boolean; look: Vec3 | null } | null {
    void dt;
    if (this.d.cover < 0.25 || p.move.ladder || p.move.zip || p.move.mantle || !m.navReady) return null;
    const mem = this.target ? this.memory.get(this.target) : undefined, foe = this.target ? m.players.get(this.target) : undefined;
    const w = p.weapons[p.current]!;
    if (!mem || !foe?.alive || m.time - mem.t > 9) {
      this.post = null;
      return null;
    }
    const dist = vdist(mem.pos, p.move.pos), hurt = m.time - this.hurtAt < 0.9, busy = w.reloading || w.mag === 0 || !!p.gear.use || !!p.gear.ready;
    const weak = p.hp < 45;
    let c = this.post;
    if (c && (m.time > c.until || vdist(c.from, mem.pos) > 7 || (dist < 4.5 && mem.visible))) c = this.post = null;
    if (!c) {
      const reason = busy || weak ? 1 : hurt ? 0.75 : 0.12;
      if (m.time < this.nextPost || dist < 5 || m.time - mem.t > 4) return null;
      this.nextPost = m.time + 0.5 + this.rnd() * 0.4;
      if (this.rnd() > this.d.cover * reason) return null;
      c = this.post = this.findPost(m, p, mem.pos, weak || busy ? 9 : 6.5);
      if (!c) return null;
    }
    const ready = !busy && w.mag > w.def.magSize * 0.35 && p.hp > (p.gear.use || this.canMend(p) ? 62 : 25);
    const spot = c.out ? c.peek : c.hide, dx = spot.x - p.move.pos.x, dz = spot.z - p.move.pos.z, off = Math.hypot(dx, dz);
    const at = off < 0.35, stay = m.time - c.since;
    if (at || stay > 2.5) {
      if (!c.out) {
        if (!ready && !w.reloading && w.mag < w.def.magSize * 0.6 && w.reserve > 0) p.input.reload = true;
        if (at && ready && stay > 0.45 + (1 - this.d.aggression) * 1.6) {
          c.out = true;
          c.since = m.time;
          c.looks++;
        }
      } else if (busy || (hurt && stay > 0.5) || stay > (mem.visible ? 2.4 : 1.3)) {
        c.out = false;
        c.since = m.time;
        // nobody there any more, or they know this corner by now
        if (c.looks >= (mem.visible ? 4 : 2)) {
          this.post = null;
          this.nextPost = m.time + 3;
          return null;
        }
      }
    }
    const duck = c.low && !c.out && off < 1.6, look = { x: mem.pos.x, y: mem.pos.y + 1.3, z: mem.pos.z };
    if (at) return { dir: null, run: false, crouch: duck, look };
    // the last steps straight there, everything else by the way that is known to be clear
    if (off < 2.2 && m.nav.clearLine(p.move.pos, spot)) {
      const l = Math.max(off, 0.6);
      return { dir: { x: dx / l, y: 0, z: dz / l }, run: false, crouch: duck, look };
    }
    if (!this.goal || vdist(this.goal, spot) > 0.5) this.setGoal(m, p, spot);
    const dir = this.followPath(m, p);
    if (!dir) {
      this.post = null;
      return null;
    }
    return { dir, run: !mem.visible || busy || weak, crouch: false, look };
  }

  // ---------------------------------------------------------------- Battle Royale
  /** Where one comes down, and how one gets there. */
  private jump: { at: Vec3; s: number } | null = null;
  /** The thing one is on the way to, those one could not get to, and where one goes otherwise. */
  private fetch: { it: LootItem; until: number } | null = null;
  private readonly shunned = new Set<number>();
  private nextFetch = 0;
  private march: { step: number; at: Vec3; until: number } | null = null;
  private slotAt = 0;

  /** From the seat to the ground: a place is chosen aboard, the bold want where the best lies, the careful where nobody goes. */
  private descend(m: Match, p: PlayerState): void {
    const ro = m.royale!, r = ro.of.get(p.id)!, inp = p.input, f = ro.flight;
    inp.fwd = inp.right = 0;
    this.jump ??= this.chooseDrop(m);
    const j = this.jump, dx = j.at.x - p.move.pos.x, dz = j.at.z - p.move.pos.z, d = Math.hypot(dx, dz);
    if (r.stage === 'plane') {
      inp.yaw = f.yaw;
      if (ro.flown() >= j.s && ro.doors) inp.jump = !p.move.jumpHeld;
      return;
    }
    const high = Math.max(0, p.move.pos.y - j.at.y);
    inp.yaw = p.yaw + clamp(wrapAngle(Math.atan2(dx, dz) - p.yaw), -0.05, 0.05);
    inp.pitch = -0.1;
    if (r.stage === 'fall') {
      inp.fwd = d > 25 ? 1 : 0;
      // open it as soon as falling further would leave too little height for the way
      if (d > (high - DROP.auto) * 0.5 + DROP.auto * 1.75 && high > DROP.auto + 20) inp.jump = !p.move.jumpHeld;
    } else {
      const need = d / Math.max(6, high);
      inp.fwd = d < 18 ? -0.6 : need > 1.55 ? 0.45 : 1;
      // too high for how near it is: round and round
      if (need < 0.7 && high > 25) inp.right = p.id.length % 2 ? 1 : -1, (inp.yaw = p.yaw + 0.03 * inp.right);
    }
  }

  private chooseDrop(m: Match): { at: Vec3; s: number } {
    const ro = m.royale!, f = ro.flight, pois = m.map.pois ?? [], loot = m.map.loot ?? [], bold = this.d.aggression;
    const along = (x: number, z: number): [number, number] => [(x - f.from.x) * f.dir.x + (z - f.from.z) * f.dir.z, Math.abs((x - f.from.x) * f.dir.z - (z - f.from.z) * f.dir.x)];
    let best = -1, most = -1;
    pois.forEach((q, i) => {
      const n = loot.reduce((k, l) => k + (l.poi === i ? 1 : 0), 0), [s, off] = along(q.x, q.z);
      if (n < 3 || off > 900 || s < f.open - 200 || s > f.shut + 200) return;
      // what is far from the line is quiet
      const w = Math.sqrt(n) * (1 + q.tier * bold * 1.4) * Math.exp(-off / (420 + 500 * (1 - bold))) * (0.35 + this.rnd()) / (1 + ((ro.claimed.get(i) ?? 0) * (11 - bold * 5)) / Math.sqrt(n) / 2.6);
      if (w > most) (most = w), (best = i);
    });
    ro.claimed.set(best, (ro.claimed.get(best) ?? 0) + 1);
    // to where a gun lies that one can walk to
    const here = (best >= 0 ? loot.filter((l) => l.poi === best) : loot).map((l) => l.pos), arms = here.filter((q) => ro.near(q, 1.6, this.around).some((i) => i.what.k === 'gun') && m.world.terrainAt(q.x, q.z) > q.y - 1.6), some = arms.length ? arms : here;
    // (away from where others are going to come down)
    const alone = (q: Vec3): number => ro.spots.reduce((d, o) => Math.min(d, vdist2d(o, q)), 90) * (0.5 + this.rnd());
    const spot = Array.from({ length: 5 }, () => some[Math.floor(this.rnd() * some.length)]!).reduce((a, b) => (alone(b) > alone(a) ? b : a));
    ro.spots.push(spot);
    let at = spot;
    // beside the house, not on its roof
    for (let i = 0; i < 24; i++) {
      const a = this.rnd() * 6.283, d = 5 + i * 1.2, x = spot.x + Math.sin(a) * d, z = spot.z + Math.cos(a) * d;
      if (!ro.land(x, z)) continue;
      const g = m.world.groundHeight(x, z, 600, 700, 0.6);
      if (g !== null && g <= m.world.terrainAt(x, z) + 0.6) {
        at = { x, y: g, z };
        break;
      }
    }
    const [s, off] = along(at.x, at.z);
    return { at, s: clamp(s - 160 - off * 0.55 * this.rnd() - this.rnd() * 90, f.open + 5 + this.rnd() * 40, f.shut - 5) };
  }

  /** The gun for the distance; the other one when this one has nothing left. */
  private choose(m: Match, p: PlayerState, dist: number): number {
    if (p.weapons.length < 2) return 0;
    const now = p.current, cur = p.weapons[now]!, oth = p.weapons[1 - now]!;
    const dry = (w: WeaponState) => w.mag === 0 && w.reserve === 0;
    if (dry(cur) && !dry(oth)) return 1 - now;
    if (dry(oth) || m.time < this.slotAt || cur.reloading) return now;
    const like = (w: WeaponState): number => {
      const c = w.def.class, d = dist < 0 ? 25 : dist;
      return (c === 'SHOTGUN' ? (d < 10 ? 9 : d < 18 ? 3 : 0) : c === 'SMG' ? (d < 22 ? 7 : d < 45 ? 4 : 1) : c === 'AR' ? (d < 8 ? 6 : d < 70 ? 7 : 4) : c === 'DMR' ? (d < 15 ? 3 : 7) : c === 'SNIPER' ? (d < 30 ? 1 : 8) : 1.5) - (w.mag === 0 ? 3 : 0);
    };
    if (like(oth) <= like(cur) + 1.5) return now;
    this.slotAt = m.time + 3;
    return 1 - now;
  }

  /** On a raid: guards hold their ground, the others search until they have enough, and then go to a boat. */
  private raiding(m: Match, p: PlayerState): Duty | null {
    const ra = m.raid!;
    if (ra.isGuard(p.id)) {
      const d = ra.duty(p);
      return { goal: d.goal, base: d.base, leash: RAID.leash, firm: false, close: d.close, look: d.alarm ? d.goal : undefined };
    }
    const w = ra.leaving(p);
    if (!w) return this.survive(m, p);
    const there = vdist2d(w.at, p.move.pos) < RAID.near * 0.6;
    return { goal: w.at, base: p.move.pos, leash: there ? 40 : 28, firm: false, close: 3, look: there ? { x: w.at.x * 0.9, y: w.at.y + 1.5, z: w.at.z * 0.9 } : undefined };
  }

  /** What one does as long as nobody is in sight: into the ring in time, then find what one lacks, then wait or wander where it will close. */
  private survive(m: Match, p: PlayerState): Duty | null {
    const ro = m.royale!, z = ro.ring, now = m.time, at = p.move.pos, r = ro.of.get(p.id)!;
    const out = ro.outside(at), far = z.step >= 0 ? ro.outside(at, z.next) : 0;
    const s = z.step >= 0 && z.step < RINGS.length ? RINGS[z.step]! : null, left = s ? z.until - now + (z.closing ? 0 : s.close) : Infinity;
    const guns = p.weapons.filter((w) => w.id !== 'p9' && (w.mag > 0 || w.reserve > 0)).length, armed = guns > 0, rich = guns > 1 && p.gear.armor > 20 && this.canMend(p);
    // (the careful go early, the bold at the last moment)
    const must = out > 0 || (far > 0 && left < (far / 4.4) * (1.55 - this.d.aggression * 0.35) + 10) || (far > 0 && rich && !!s && !z.closing && z.until - now < s.wait * this.d.cover);
    if (!must) {
      if (this.fetch && (!ro.items.has(this.fetch.it.id) || now > this.fetch.until || !ro.wants(p, this.fetch.it))) {
        if (now > this.fetch.until) this.shunned.add(this.fetch.it.id);
        this.fetch = null;
        this.nextFetch = Math.min(this.nextFetch, now + 0.3);
      }
      if (!this.fetch && now >= this.nextFetch && !p.gear.use) {
        this.nextFetch = now + 1.2 + this.rnd();
        const from = m.navReady ? m.nav.nearest(at) : -1;
        let best: LootItem | null = null, least = Infinity;
        for (const i of ro.near(at, armed ? (rich ? 22 : 45) : 80, this.around)) {
          const up = Math.abs(i.pos.y - at.y);
          if (up > 14 || this.shunned.has(i.id) || !ro.wants(p, i) || ro.outside(i.pos)) continue;
          // (a floor above where the way ends is not there: they would walk about below it)
          const spot = from >= 0 ? m.nav.nearest(i.pos, 2) : -1;
          if (from >= 0 && (!m.nav.leads(from, spot) || (m.nav.pos(spot).y < i.pos.y - 1.3 && (up > 1.2 || vdist2d(i.pos, at) > 6)))) {
            this.shunned.add(i.id);
            continue;
          }
          const worth = i.what.k === 'gun' ? (armed ? 14 : 45) : i.what.k === 'vest' || i.what.k === 'pack' ? 14 : i.what.k === 'ammo' ? (armed ? 12 : 0) : 7;
          const c = Math.hypot(i.pos.x - at.x, i.pos.z - at.z) + up * 4 - worth * (1 + i.rarity * 0.35) + this.rnd() * 6;
          if (c < least) (least = c), (best = i);
        }
        if (best) this.fetch = { it: best, until: now + 7 + vdist(best.pos, at) / 2.2 };
      }
      if (this.fetch) {
        const it = this.fetch.it, d = Math.hypot(it.pos.x - at.x, it.pos.z - at.z);
        if (d < REACH * 0.85 && Math.abs(it.pos.y - at.y) < 1.3) {
          // (hands need a moment for each)
          if (now >= this.slotAt) ro.take(p, it), (this.slotAt = now + 0.45), (this.fetch = null), (this.nextFetch = now + 0.35);
          return null;
        }
        if (d < 2 && this.pathIdx >= this.path.length && !this.wish && Math.abs(it.pos.y - at.y) >= 1.3 && this.goal && vdist(this.goal, it.pos) < 0.5) this.fetch.until = Math.min(this.fetch.until, now + 0.4);
        // nothing leads there after all
        if (d > 5 && !this.path.length && !this.wish && this.goal && vdist(this.goal, it.pos) < 0.5) this.fetch.until = Math.min(this.fetch.until, now + 0.6);
        return { goal: it.pos, base: at, leash: armed ? 45 : 12, firm: false, close: 0.9, look: it.pos };
      }
    }
    // on to the next place: within the next ring when it is time, otherwise from house to house
    if (!this.march || this.march.step !== z.step || now > this.march.until || (must && ro.outside(this.march.at, z.next) > 0)) this.march = { step: z.step, at: this.whereTo(m, p, must), until: now + (must ? 90 : 40 + this.rnd() * 60) };
    const goal = this.march.at, there = vdist2d(goal, at) < 3;
    if (there && !must) this.march.until = Math.min(this.march.until, now + (rich ? 6 + this.d.cover * 16 : 1.5));
    void r;
    return { goal, base: at, leash: must ? 25 : armed ? 60 : 10, firm: out > 0 && out / 5 + 6 > p.hp / Math.max(0.5, ro.hurt), close: 2.2, look: this.outlook(m, goal) };
  }
  private readonly around: LootItem[] = [];

  private stuckFor = { x: 0, z: 0, t: 0 };
  /** The last steps to a thing beside the way, and down from a roof that no way leads from: just go, and over what stands in the way. */
  private straight(m: Match, p: PlayerState, d: Duty): Vec3 | null {
    const q = p.move.pos, dx = d.goal.x - q.x, dz = d.goal.z - q.z, r = Math.hypot(dx, dz), s = this.stuckFor;
    if (r < Math.max(0.5, d.close * 0.8)) return null;
    if (Math.hypot(q.x - s.x, q.z - s.z) > 0.8) (s.x = q.x), (s.z = q.z), (s.t = m.time);
    const held = m.time - s.t;
    if (held > 0.4 && held % 0.9 < 0.2) this.jumpUntil = m.time + 0.15;
    // when over it does not work: out to where there is most room, a different way each time
    if (m.time < this.outUntil) return this.outTo;
    if (held > 2) {
      this.outTo = this.roomiest(m, q);
      this.outUntil = m.time + 1.2 + this.rnd();
      s.t = m.time;
      return this.outTo;
    }
    return { x: dx / r, y: 0, z: dz / r };
  }

  private outUntil = 0;
  private outTo: Vec3 = { x: 0, y: 0, z: 1 };
  /** One of the directions one gets farthest in (at the height of the knees and of the chest). */
  private roomiest(m: Match, q: Vec3): Vec3 {
    let best = { x: 0, y: 0, z: 1 }, most = -1;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + this.rnd() * 0.3, d = { x: Math.sin(a), y: 0, z: Math.cos(a) };
      let free = 9;
      for (const y of [0.75, 1.3]) free = Math.min(free, m.world.raycast({ x: q.x, y: q.y + y, z: q.z }, d, 9)?.t ?? 9);
      const v = free * (0.4 + this.rnd());
      if (v > most) (most = v), (best = d);
    }
    return best;
  }

  /** Out from the middle, where the others come from. */
  private outlook(m: Match, at: Vec3): Vec3 {
    const c = m.royale!.ring.next, dx = at.x - c.x, dz = at.z - c.z, d = Math.max(1, Math.hypot(dx, dz));
    return { x: at.x + (dx / d) * 30, y: at.y + 1.5, z: at.z + (dz / d) * 30 };
  }

  private whereTo(m: Match, p: PlayerState, must: boolean): Vec3 {
    const ro = m.royale!, z = ro.ring.next, at = p.move.pos, loot = m.map.loot ?? [];
    // somewhere things may lie, on the way there
    let best: Vec3 | null = null, least = Infinity;
    for (let i = 0; i < 40; i++) {
      const l = loot[Math.floor(this.rnd() * loot.length)]!.pos, out = ro.outside(l, z);
      if (ro.ring.step >= 0 && out > (must ? -Math.min(8, z.r * 0.1) : 0)) continue;
      const n = m.navReady ? m.nav.nearest(l, 2) : -1;
      if (n >= 0 && Math.abs(m.nav.pos(n).y - l.y) > 1.3) continue;
      const c = vdist2d(l, at) * (0.5 + this.rnd()) + (vdist2d(l, at) < 15 ? 200 : 0);
      if (c < least) (least = c), (best = l);
    }
    if (best) return best;
    // a small ring has no houses: anywhere in it, on dry land
    const dx = at.x - z.x, dz = at.z - z.z, d = Math.max(1, Math.hypot(dx, dz)), a0 = Math.atan2(dx / d, dz / d);
    for (let i = 0; i < 20; i++) {
      const a = a0 + (this.rnd() - 0.5) * (0.8 + i * 0.3), q = z.r * (0.25 + this.rnd() * 0.6), x = z.x + Math.sin(a) * q, y = z.z + Math.cos(a) * q;
      if (!ro.land(x, y)) continue;
      const g = m.world.groundHeight(x, y, at.y + 60, 200, 0.4);
      if (g !== null && Math.abs(g - m.world.terrainAt(x, y)) < 1) return { x, y: g, z: y };
    }
    return { x: z.x, y: m.world.terrainAt(z.x, z.z), z: z.z };
  }

  private canMend(p: PlayerState): boolean {
    return MED_IDS.some((id) => p.gear.count[id] > 0);
  }

  /** The best place close by that an enemy at `foe` cannot see and one can look out of. */
  private findPost(m: Match, p: PlayerState, foe: Vec3, reach: number): Post | null {
    const nav = m.nav, from = { x: foe.x, y: foe.y + 1.55, z: foe.z };
    const sees = (x: number, y: number, z: number) => m.los(from, { x, y, z });
    let best: Post | null = null, bestCost = Infinity;
    for (let i = 0; i < 12; i++) {
      const n = nav.randomNear(p.move.pos, reach, this.rnd);
      if (n < 0) continue;
      const c = nav.pos(n), d = vdist(c, p.move.pos), df = vdist(c, foe);
      if (df < 5 || Math.abs(c.y - p.move.pos.y) > 1.5) continue;
      const cost = d + (df > 35 ? (df - 35) * 0.3 : 0);
      if (cost >= bestCost || sees(c.x, c.y + 0.95, c.z)) continue;
      const low = sees(c.x, c.y + 1.62, c.z);
      let peek: Vec3 | null = low ? c : null;
      if (!low) {
        const rx = (foe.z - c.z) / df, rz = -(foe.x - c.x) / df;
        for (const s of [0.9, -0.9, 1.5, -1.5]) {
          const q = { x: c.x + rx * s, y: c.y, z: c.z + rz * s };
          if (sees(q.x, q.y + 1.45, q.z) && nav.clearLine(c, q)) {
            peek = q;
            break;
          }
        }
      }
      if (!peek) continue;
      bestCost = cost;
      best = { hide: c, peek, low, from: { ...foe }, until: m.time + 14, out: false, since: m.time, looks: 0 };
    }
    return best;
  }

  private vain = 0;
  private noWay = -1;
  private setGoal(m: Match, p: PlayerState, goal: Vec3, via?: Vec3): void {
    if (!m.navReady) {
      this.goal = { ...goal };
      this.path = [];
      this.pathIdx = 0;
      this.repathAt = m.time + 0.3 + this.rnd() * 0.3;
      return;
    }
    let turn = planned.get(m);
    if (!turn) planned.set(m, (turn = { t: m.time, n: 0 }));
    if (turn.t !== m.time) Object.assign(turn, { t: m.time, n: 0 });
    if (turn.n >= PLANS) {
      // next step; until then on along the way there is
      this.wish = { goal: { ...goal }, via };
      this.goal = { ...goal };
      this.repathAt = Math.max(this.repathAt, m.time + 0.5);
      return;
    }
    // a way right across the island is dear to work out: whoever has just done so goes on along it, or waits a moment
    if (m.time < this.dearUntil && this.goal && vdist(this.goal, goal) < 3 && !via) {
      this.wish = { goal: { ...goal }, via };
      this.goal = { ...goal };
      this.repathAt = Math.max(this.repathAt, this.dearUntil);
      return;
    }
    turn.n += via ? 2 : 1;
    this.wish = null;
    const nav = m.nav;
    let s = nav.nearest(p.move.pos);
    // (caught: not once more by the way that does not go)
    if (this.stuckT > 0.35 && !p.move.ladder) {
      const free = nav.nearestFree(p.move.pos, 0.45);
      if (free >= 0) s = free;
    }
    // on a ladder: from the end of it one is climbing to, not from the room behind the wall
    const rung = p.move.ladder ? m.world.volumeAt('ladder', p.move.pos.x, p.move.pos.y, p.move.pos.z, PLAYER_RADIUS, 0.3) : null;
    if (rung?.normal) {
      const up = p.move.vel.y > 0.1, k = up ? -1.3 : 0.9, e = nav.nearest({ x: (rung.min.x + rung.max.x) / 2 + rung.normal.x * k, y: up ? rung.max.y : rung.min.y + 0.2, z: (rung.min.z + rung.max.z) / 2 + rung.normal.z * k });
      if (e >= 0) s = e;
    }
    // (or stuck here again and again: from somewhere one sees)
    const again = this.stuckAt.length > 1 && this.stuckAt.slice(-2).every((q) => vdist2d(q, p.move.pos) < 1.5);
    if (s < 0 || (again && m.royale && !rung)) {
      const o = nav.wayOut(p.move.pos, (a, b) => m.los(a, b));
      if (o >= 0) s = o;
    }
    const g = nav.nearest(goal, 4);
    this.goal = { ...goal };
    this.repathAt = m.time + 4 + this.rnd() * 3;
    // (no way there, or not quite: not asked again at every step, a search that finds nothing goes through the whole map)
    this.againAt = m.time + 0.8;
    let raw = nav.findPath(s, g);
    // The place closest by may lead nowhere: a heap of rubble that lies by itself. Then from one beside it.
    if (!raw && g >= 0 && nav.looked < WHOLE) {
      const q = p.move.pos, tried = new Set([s]);
      for (const [dx, dz] of BESIDE) {
        const o = nav.nearest({ x: q.x + dx, y: q.y, z: q.z + dz }, 1);
        if (o < 0 || tried.has(o) || tried.size > 4) continue;
        tried.add(o);
        if ((raw = nav.findPath(o, g))) break;
      }
    }
    if (via && raw) {
      const v = nav.nearest(via, 2), there = nav.findPath(s, v), on = there && nav.findPath(v, g);
      // (round the enemy, not round the map)
      if (there && on && there.length + on.length < raw.length * 2.4 + 12) {
        raw = [...there, ...on.slice(1)];
        this.repathAt += 5;
      }
    }
    if (!raw && ++this.vain > 2) {
      // where one is wanted cannot be reached just now (a flag that rides through the tunnel): something else for a while
      this.noWay = m.time + 5;
      this.vain = 0;
      this.goal = null;
    }
    if (raw) this.vain = 0;
    if (!raw) {
      this.path = [];
      this.pathIdx = 0;
      this.repathAt = m.time + 1;
      return;
    }
    this.path = nav.smooth(raw);
    if (m.royale && vdist(goal, p.move.pos) > 150) this.dearUntil = m.time + Math.min(3, vdist(goal, p.move.pos) / 250);
    // a long walk keeps its goal until it is nearly there (each new goal is another long search)
    if (m.map.terrain) this.repathAt += Math.max(0, vdist(goal, p.move.pos) - 30) / 6;
    // start at the first node: followPath skips it as soon as the leg after it is clear
    this.pathIdx = 0;
  }

  /** On the way with the train: from which stop (counted), through which door, where one stands in it, and on which side one gets off. */
  private trip: { n: number; x: number; s: 1 | -1; at: number; out: 1 | -1 } | null = null;
  private asked = -1;
  /**
   * Getting on, riding and getting off. Whoever is about where it stands with open doors sometimes takes it, most of all to somewhere
   * on the other level; inside one stands between two doors and looks at one of them.
   */
  private board(m: Match, p: PlayerState, firm: boolean): { dir: Vec3 | null; run: boolean; look: Vec3 } | null {
    const mt = m.machines!.metro();
    if (!mt) return null;
    const { def: d, at } = mt, q = p.move.pos, body = m.machines!.of[mt.i]![0]!, home = d.stops[at.stop]!.at;
    const aboard = m.machines!.aboard(q) && Math.abs(q.z - body.at.z) < d.wide;
    const to = (x: number, z: number, run = false): { dir: Vec3 | null; run: boolean; look: Vec3 } => {
      const dx = x - q.x, dz = z - q.z, r = Math.hypot(dx, dz);
      return { dir: r < 0.25 ? null : { x: dx / r, y: 0, z: dz / r }, run, look: { x, y: q.y + 1.5, z } };
    };
    const doors = d.doors, near = (x: number) => doors.reduce((a, b) => (Math.abs(b - x) < Math.abs(a - x) ? b : a));
    if (aboard) {
      const lx = q.x - body.at.x;
      const t = (this.trip ??= { n: at.n, x: near(lx), s: 1, at: lx, out: this.rnd() < 0.5 ? 1 : -1 });
      if (at.phase === 'open' && at.n !== t.n) {
        // out, all the way over the edge
        const x = body.at.x + near(lx);
        if (at.doors < 0.9) return to(x, body.at.z);
        return Math.abs(q.x - x) > 0.35 && Math.abs(q.z - body.at.z) < 0.9 ? to(x, body.at.z) : to(x, body.at.z + t.out * (d.wide + 1.6), true);
      }
      const go = to(body.at.x + t.at, body.at.z);
      const look = near(t.at), side = Math.sin(m.time * 0.6 + t.at) > 0 ? 1 : -1;
      return { dir: Math.abs(lx - t.at) > 0.5 || Math.abs(q.z - body.at.z) > 0.4 ? go.dir : null, run: false, look: { x: body.at.x + look, y: q.y + 1.4, z: body.at.z + side * 1.2 } };
    }
    if (at.phase !== 'open' || Math.abs(q.y - home.y) > 0.6 || Math.abs(q.z - home.z) > 9) {
      if (this.trip) (this.trip = null), (this.goal = null);
      return null;
    }
    if (this.trip && this.trip.n !== at.n) {
      // just got off
      this.trip = null;
      this.goal = null;
      this.asked = at.n;
    }
    if (!this.trip) {
      if (this.asked === at.n || firm || this.state !== 'roam' || this.post || at.doors < 1) return null;
      const x = near(q.x - home.x), far = Math.hypot(x + home.x - q.x, Math.abs(q.z - home.z) - d.wide);
      if (far > 16 || far / 4 + 2 > at.left) return null;
      this.asked = at.n;
      if (this.rnd() > (this.goal && Math.abs(this.goal.y - q.y) > 3 ? 0.85 : 0.3)) return null;
      const s = q.z >= home.z ? 1 : -1, k = doors.indexOf(x), other = doors[k + (k ? -1 : 1)]!;
      this.trip = { n: at.n, x, s, at: x + (other - x) * (0.3 + this.rnd() * 0.3), out: this.rnd() < 0.5 ? 1 : -1 };
    }
    const t = this.trip, x = home.x + t.x, z = home.z + t.s * (d.wide + 0.9);
    if (at.left < 1) return (this.trip = null), null;
    if (Math.abs(q.x - x) < 0.5 && Math.abs(q.z - home.z) < d.wide + 1.4) return to(x, home.z, true);
    // up to the door along the ways everybody goes
    const dest = { x, y: home.y, z };
    if (vdist2d(q, dest) < 0.6) return to(x, home.z, true);
    if (!this.goal || vdist2d(this.goal, dest) > 0.8) this.setGoal(m, p, dest);
    const dir = this.followPath(m, p);
    return { dir: dir ?? to(x, z).dir, run: true, look: dest };
  }

  /** With a lift or a gondola: which, from which of its halts (counted), and to which place. */
  private lift: { i: number; n: number; to: number } | null = null;
  private readonly passed = new Map<number, number>();
  /** Whoever has just ridden walks for a while. */
  private rodeAt = -99;
  /** Lifts and gondolas outside: whoever is near one that waits, and gets closer to where they want to be with it, often takes it. */
  private hitch(m: Match, p: PlayerState, firm: boolean): { dir: Vec3 | null; run: boolean; look: Vec3 } | null {
    const mc = m.machines!, q = p.move.pos;
    const to = (at: Vec3, run: boolean, look = at): { dir: Vec3 | null; run: boolean; look: Vec3 } => {
      const dx = at.x - q.x, dz = at.z - q.z, r = Math.hypot(dx, dz);
      return { dir: r < 0.25 ? null : { x: dx / r, y: 0, z: dz / r }, run, look: { x: look.x, y: look.y + 1.5, z: look.z } };
    };
    const on = p.move.on >= 0 ? mc.defs.findIndex((d, i) => d.kind === 'platform' && mc.of[i]![0] === m.world.movers[p.move.on]) : -1;
    if (on >= 0) {
      const { def: d, ...at } = mc.platform(on)!, t = this.lift?.i === on ? this.lift : (this.lift = { i: on, n: at.n, to: at.next });
      const home = mc.of[on]![0]!.at, end = d.stops[t.to]!;
      this.rodeAt = m.time;
      if (at.phase === 'hold' && at.n !== t.n && vdist(d.stops[at.stop]!.at, end.at) < 0.1) return at.since < 0.6 ? to(home, false, end.gate) : to(end.gate, true);
      return to(home, false, end.gate);
    }
    let t = this.lift;
    if (t && !mc.platform(t.i)) t = this.lift = null;
    if (!t) {
      if (firm || this.state !== 'roam' || this.post || m.time - this.rodeAt < 40) return null;
      for (const [i, d] of mc.defs.entries()) {
        const at = d.kind === 'platform' ? mc.platform(i) : null;
        if (d.kind !== 'platform' || !at || at.phase !== 'hold' || this.passed.get(i) === at.n) continue;
        const here = d.stops[at.stop]!, far = vdist(here.gate, q);
        if (Math.abs(here.gate.y - q.y) > 0.8 || far > 12 || far / 4 + 2 > at.left) continue;
        this.passed.set(i, at.n);
        let best = -1, gain = 1.5;
        if (this.goal) d.stops.forEach((s, k) => { const w = vdist(q, this.goal!) - vdist(s.gate, this.goal!); if (w > gain && vdist(s.at, here.at) > 1) (gain = w), (best = k); });
        // (or for the view: there are ways nobody expects anybody on)
        if (best < 0 && this.rnd() < 0.22) best = d.stops.findIndex((o, k) => vdist(o.at, here.at) > 1 && (k + at.n) % 2 === 0);
        if (best < 0 || this.rnd() > 0.65) continue;
        t = this.lift = { i, n: at.n, to: best };
        break;
      }
      if (!t) return null;
    }
    const { def: d, ...at } = mc.platform(t.i)!, here = d.stops[at.stop]!;
    // it left without them, or they have just got off
    if (at.phase !== 'hold' || at.n !== t.n || at.left < 0.9) return (this.lift = null), (this.goal = null), null;
    if (vdist2d(q, here.gate) < 0.8 || vdist2d(q, here.at) < vdist2d(here.gate, here.at)) return to(here.at, true);
    if (!this.goal || vdist2d(this.goal, here.gate) > 0.8) this.setGoal(m, p, here.gate);
    return { dir: this.followPath(m, p) ?? to(here.gate, true).dir, run: true, look: here.gate };
  }

  private followPath(m: Match, p: PlayerState): Vec3 | null {
    if (!this.path.length || this.pathIdx >= this.path.length) return null;
    const nav = m.nav;
    // a container set down in the way, a train announced: is there a better one now?
    if (nav.zoned !== this.zoned) {
      this.zoned = nav.zoned;
      if (this.goal && m.time > this.rerouteAt) {
        this.setGoal(m, p, this.goal);
        if (!this.path.length) return null;
      }
    }
    const node = this.path[this.pathIdx]!, then = this.path[this.pathIdx + 1];
    // the floor ahead broke away, or a heap of rubble lies there: look for another way
    if (!nav.alive(node) || (then !== undefined && !nav.alive(then))) {
      this.path = [];
      if (this.goal && m.time > this.rerouteAt) {
        this.rerouteAt = m.time + 0.4;
        this.setGoal(m, p, this.goal);
      }
      return null;
    }
    const np = nav.pos(node);
    const dx = np.x - p.move.pos.x, dz = np.z - p.move.pos.z;
    const d = Math.hypot(dx, dz);
    const dy = np.y - p.move.pos.y;
    // Getting on is what counts, not moving: trembling in one place or up and down a ladder is movement as well. A metre in 2.5 s, or the way is given up.
    const q = p.move.pos, k = this.mark;
    if (m.time - k.seen > 0.5 || vdist(q, k.pos) > 1) (k.pos = { ...q }), (k.t = m.time);
    k.seen = m.time;
    const above = d < 0.35 && Math.abs(dy) > 1.4 && p.move.onGround && !p.move.ladder; // on another floor than the way
    if (m.time - k.t > 2.5 || (above && m.time > this.rerouteAt)) {
      const goal = this.goal;
      this.path = [];
      k.t = m.time;
      this.rerouteAt = m.time + 1;
      if (above && goal) this.setGoal(m, p, goal);
      else {
        if (this.stuckAt.length < 40) this.stuckAt.push({ ...q });
        else if (m.royale) this.stuckAt.splice(0, 20);
        this.goal = null;
      }
      return null;
    }
    if (d < 0.7 && Math.abs(dy) < (p.move.ladder ? 0.4 : 1.4)) {
      // move on early only if the next leg is clear from where we actually are: cutting
      // toward it from beside the node clipped door frames and container corners
      const after = this.path[this.pathIdx + 1];
      if (d < 0.25 || p.move.ladder || after === undefined || nav.clearLine(p.move.pos, nav.pos(after))) {
        this.pathIdx++;
        return this.followPath(m, p);
      }
    }
    const prev = this.path[this.pathIdx - 1];
    const link = prev !== undefined ? nav.linkType(prev, node) : LinkType.Walk;
    // a ladder is climbed by walking into it: jumping would let go of it
    if (link !== LinkType.Ladder && !p.move.ladder) {
      if (link === LinkType.Jump && d < 1.6 && p.move.onGround) this.jumpUntil = m.time + 0.15;
      if (dy > 0.9 && d < 1.4 && p.move.onGround) this.jumpUntil = m.time + 0.15;
      // (in open country and in houses full of furniture: no step forward for a moment, so over it, then round it)
      if (m.royale && m.time - k.t > 0.6 && p.move.onGround) {
        if ((m.time - k.t) % 0.8 < 0.2) this.jumpUntil = m.time + 0.15;
        if (m.time - k.t > 1.4) {
          if (m.time > this.outUntil) (this.outTo = this.roomiest(m, q)), (this.outUntil = m.time + 0.7);
          return this.outTo;
        }
      }
    }
    const lp = ladderPush(m.world, p.move, dy);
    if (lp) return { x: lp.x, y: 0, z: lp.z };
    if (d < 1e-3) return null;
    // a ladder that is not on the way: past it along its wall. Whoever walks into it takes hold, lets go at the foot, and takes hold again, for ever
    const on = then !== undefined ? nav.linkType(node, then) : LinkType.Walk;
    const lad = link !== LinkType.Ladder && on !== LinkType.Ladder ? m.world.volumeAt('ladder', p.move.pos.x, p.move.pos.y, p.move.pos.z, PLAYER_RADIUS, 0.3) : null;
    // (at its top edge the way goes on over it, not past it)
    if (lad?.normal && p.move.pos.y < lad.max.y - 0.5 && dx * lad.normal.x + dz * lad.normal.z < -0.3 * d) {
      const tx = -lad.normal.z, tz = lad.normal.x, side = dx * tx + dz * tz >= 0 ? 1 : -1;
      return { x: tx * side, y: 0, z: tz * side };
    }
    return { x: dx / d, y: 0, z: dz / d };
  }

  private findCover(m: Match, p: PlayerState): Vec3 | null {
    if (!m.navReady) return null;
    const tgt = this.target ? m.players.get(this.target) : undefined;
    const nav = m.nav;
    let best: Vec3 | null = null;
    let bestD = Infinity;
    for (let i = 0; i < 14; i++) {
      const n = nav.randomNear(p.move.pos, 12, this.rnd);
      if (n < 0) continue;
      const c = nav.pos(n);
      if (tgt) {
        const tEye = { x: tgt.move.pos.x, y: tgt.move.pos.y + tgt.move.eye, z: tgt.move.pos.z };
        if (m.los(tEye, { x: c.x, y: c.y + 1.2, z: c.z })) continue;
      }
      const d = vdist(c, p.move.pos);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  /** What it is about right now (measurements and tests). */
  get doing(): 'hide' | 'peek' | Part | State {
    return this.post ? (this.post.out ? 'peek' : 'hide') : this.state === 'search' ? this.part : this.state;
  }
}
