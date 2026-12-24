import { clamp, dampAngle, pitchTo, rng, vdist, vdist2d, wrapAngle, yawTo, type Vec3 } from './math.js';
import { ladderPush, Stance } from './movement.js';
import { LinkType } from './nav.js';
import type { Match, PlayerState } from './match.js';
import { targetPoints } from './combat.js';
import { strainOf } from './body.js';
import { canTake, MED_IDS, nearestDrop, THROW_IDS, THROW_WINDUP, throwArc, THROWS, type ThrowId } from './gear.js';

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

interface Memory {
  pos: Vec3;
  t: number;
  visible: boolean;
}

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

export class BotBrain {
  readonly d: Difficulty;
  private rnd: () => number;
  state: State = 'roam';
  target: string | null = null;
  private acquiredAt = 0;
  private memory = new Map<string, Memory>();
  private path: number[] = [];
  private pathIdx = 0;
  goal: Vec3 | null = null;
  private repathAt = 0;
  private rerouteAt = 0;
  private nextPerceive = 0;
  private lastNoiseT = 0;
  private aimYaw = 0;
  private aimPitch = 0;
  private errYaw = 0;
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
  private aimHead = false;
  /** Grenade being thrown: view angles to reach, and the earliest release. */
  private nade: { item: ThrowId; yaw: number; pitch: number; from: number; until: number } | null = null;
  private nextNade = 0;
  private nextGear = 0;
  private lookAround = 0;

  constructor(readonly id: string, diff: DifficultyId, seed: number) {
    this.d = DIFFICULTIES[diff];
    this.rnd = rng(seed);
  }

  onSpawn(m: Match, p: PlayerState): void {
    this.state = 'roam';
    this.target = null;
    this.memory.clear();
    this.path = [];
    this.goal = null;
    this.aimYaw = p.yaw;
    this.aimPitch = 0;
    this.repathAt = m.time;
    this.nade = null;
    this.nextNade = m.time + 4 + this.rnd() * 8;
    this.nextGear = m.time + 1;
  }

  onDamaged(m: Match, p: PlayerState, attacker: PlayerState): void {
    // Being hit reveals the rough direction of the attacker (no wall knowledge beyond that).
    const err = 4 * (1 - this.d.cover * 0.5);
    this.memory.set(attacker.id, { pos: { x: attacker.move.pos.x + (this.rnd() - 0.5) * err, y: attacker.move.pos.y, z: attacker.move.pos.z + (this.rnd() - 0.5) * err }, t: m.time, visible: false });
    if (!this.target || this.state !== 'engage') this.lookAround = m.time + 1.2;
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
    const eye = m.eyePos(p);
    // blinded by a flash: sees nothing new and forgets who stood where in view
    const blind = m.time < p.gear.flashUntil - 0.25;
    if (blind) for (const mem of this.memory.values()) mem.visible = false;

    // ---------------- perception
    if (!blind && m.time >= this.nextPerceive) {
      this.nextPerceive = m.time + 0.12 + this.rnd() * 0.08;
      this.perceive(m, p, eye);
    }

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
        if (m.time - mem.t < 5 && (!newest || mem.t > newest.t)) {
          newest = mem;
          newestId = id;
        }
      }
      if (newest && this.d.aggression > 0.3) {
        this.state = 'search';
        this.target = newestId;
        if (!this.goal || vdist(this.goal, newest.pos) > 3) this.setGoal(m, p, newest.pos);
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
      const aimPt = { x: base.x + tgt.move.vel.x * 0.05, y: base.y, z: base.z + tgt.move.vel.z * 0.05 };
      desiredYaw = yawTo(eye, aimPt);
      desiredPitch = pitchTo(eye, aimPt);
      // errors decay while tracking
      const decay = Math.exp(-this.d.errorDecay * dt);
      this.errYaw *= decay;
      this.errPitch *= decay;
      // moving targets are harder
      const lateral = Math.abs(tgt.move.vel.x * Math.cos(desiredYaw) - tgt.move.vel.z * Math.sin(desiredYaw));
      this.errYaw += (this.rnd() - 0.5) * lateral * 0.004 * (1.6 - this.d.aimSpeed / 7.2);
      // and so it is for somebody who is out of breath, shot at or cold: the same hands as a player's
      const s = strainOf(p.body), shaky = (s.hand - 1) * 0.0045 + s.tremor * 2;
      this.errYaw += (this.rnd() - 0.5) * shaky;
      this.errPitch += (this.rnd() - 0.5) * shaky * 0.7;
      const reacted = m.time - this.acquiredAt > this.d.reaction;
      // preferred range by weapon class
      const cls = w.def.class;
      const [prefMin, prefMax] = cls === 'SHOTGUN' ? [0, 8] : cls === 'SMG' ? [4, 16] : cls === 'SNIPER' ? [25, 80] : cls === 'DMR' ? [15, 55] : cls === 'PISTOL' ? [3, 15] : [8, 30];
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
      const ms = this.rnd() < this.d.strafe ? this.strafe * this.d.strafe : 0;
      if (dist > prefMax + 6) {
        // close the distance via nav
        if (!this.goal || vdist(this.goal, tgt.move.pos) > 6 || m.time > this.repathAt) this.setGoal(m, p, tgt.move.pos);
        moveDir = this.followPath(m, p);
      } else {
        moveDir = { x: fx * mf + rx * ms, y: 0, z: fz * mf + rz * ms };
      }
      inp.ads = dist > 9 && cls !== 'SHOTGUN' ? true : cls === 'SNIPER';
      if (m.time < this.crouchUntil) inp.crouch = true;
      // firing
      const angErr = Math.abs(wrapAngle(this.aimYaw - desiredYaw)) + Math.abs(this.aimPitch - desiredPitch);
      const tol = Math.max(0.02, Math.atan2(0.45, dist)) * this.d.tolerance;
      if (reacted && angErr < tol && dist < w.def.range) {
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
      if (!this.goal || m.time > this.repathAt) {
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
      if (!this.goal || m.time > this.repathAt || (this.path.length && this.pathIdx >= this.path.length)) {
        if (this.state === 'roam') this.setGoal(m, p, this.pickRoamGoal(m, p));
      }
      moveDir = this.followPath(m, p);
      inp.sprint = this.state === 'roam' && !!moveDir;
      if (moveDir) desiredYaw = Math.atan2(moveDir.x, moveDir.z);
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

    // ---------------- aim smoothing
    const speed = n ? 9 : this.state === 'engage' ? this.d.aimSpeed : 4.5;
    this.aimYaw = dampAngle(this.aimYaw, desiredYaw + (this.state === 'engage' && !n ? this.errYaw : 0), speed, dt);
    this.aimPitch = this.aimPitch + (desiredPitch + (this.state === 'engage' && !n ? this.errPitch : 0) - this.aimPitch) * (1 - Math.exp(-speed * dt));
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
  }

  private perceive(m: Match, p: PlayerState, eye: Vec3): void {
    const fov = Math.cos(((this.d.fovDeg / 2) * Math.PI) / 180);
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    let best: PlayerState | null = null;
    let bestScore = Infinity;
    for (const o of m.players.values()) {
      if (!o.alive || !m.isEnemy(p, o)) continue;
      const dx = o.move.pos.x - p.move.pos.x, dz = o.move.pos.z - p.move.pos.z;
      const d = Math.hypot(dx, dz);
      const mem = this.memory.get(o.id);
      if (d > this.d.viewDist) {
        if (mem) mem.visible = false;
        continue;
      }
      const inFov = d < 3.5 || (dx * fx + dz * fz) / Math.max(0.01, d) > fov;
      let visible = false;
      if (inFov) {
        const { head, chest } = targetPoints(o.move.pos, o.move.height, o.move.stance === Stance.Prone ? o.yaw : null);
        const chestSeen = m.sight(eye, chest);
        visible = chestSeen || m.sight(eye, head);
        if (visible) this.aimHead = !chestSeen || this.rnd() < this.d.headshot;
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
    if (best) {
      if (this.target !== best.id || this.state !== 'engage') {
        this.target = best.id;
        this.acquiredAt = m.time - (this.state === 'search' ? this.d.reaction * 0.4 : 0);
        const dist = vdist(best.move.pos, p.move.pos);
        const e = this.d.aimError * (0.6 + Math.min(1.2, dist / 40)) * (p.move.onGround ? 1 : 1.5);
        this.errYaw = (this.rnd() - 0.5) * 2 * e;
        this.errPitch = (this.rnd() - 0.5) * 1.2 * e;
      }
    }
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

  /** Teammate callout. */
  hear(enemyId: string, pos: Vec3, t: number): void {
    const mem = this.memory.get(enemyId);
    if (mem?.visible) return;
    this.memory.set(enemyId, { pos: { ...pos }, t, visible: false });
  }

  private pickRoamGoal(m: Match, p: PlayerState): Vec3 {
    // objectives first
    if (m.mode.id === 'dom' && m.points.length) {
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

  private setGoal(m: Match, p: PlayerState, goal: Vec3): void {
    if (!m.navReady) {
      this.goal = { ...goal };
      this.path = [];
      this.pathIdx = 0;
      this.repathAt = m.time + 0.3 + this.rnd() * 0.3;
      return;
    }
    const nav = m.nav;
    const s = nav.nearest(p.move.pos);
    const g = nav.nearest(goal, 4);
    this.goal = { ...goal };
    this.repathAt = m.time + 4 + this.rnd() * 3;
    const raw = nav.findPath(s, g);
    if (!raw) {
      this.path = [];
      this.pathIdx = 0;
      this.repathAt = m.time + 1;
      return;
    }
    this.path = nav.smooth(raw);
    // a long walk keeps its goal until it is nearly there (each new goal is another long search)
    if (m.map.terrain) this.repathAt += Math.max(0, vdist(goal, p.move.pos) - 30) / 6;
    // start at the first node: followPath skips it as soon as the leg after it is clear
    this.pathIdx = 0;
  }

  private followPath(m: Match, p: PlayerState): Vec3 | null {
    if (!this.path.length || this.pathIdx >= this.path.length) return null;
    const nav = m.nav;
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
    }
    const lp = ladderPush(m.world, p.move, dy);
    if (lp) return { x: lp.x, y: 0, z: lp.z };
    if (d < 1e-3) return null;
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

  get stanceHint(): Stance {
    return Stance.Stand;
  }
}
