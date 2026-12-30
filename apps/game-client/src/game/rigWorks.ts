import { bridgeAt, FLARE_AT, type BridgeDef, type ControlDef, type Machines, type PlayerState, type RigDef, type ShuttleDef, type Vec3 } from '@frontline/game-core';
import { drawSpan } from '../engine/mapRenderer';
import { audio } from '../audio/audio';
import type { Hud } from '../ui/hud';
import { Drone } from './drone';
import type { Session } from './session';

/** The horn sounds so often before the bridge goes, and its bolts are blown one after the other (s, before and after the moment it falls). */
const HORNS = [12, 8.2, 4.4], BOLTS = [-1.1, -0.75, -0.45, -0.2, -0.02];
/** The two tones before a flare. */
const TONES = [-8, -7.4, -5, -4.4];

/** What a hand does at the controls of a drilling platform, what is said about it, and what one hears of flare, generator, bridge, steam and raft. */
export class RigWorks {
  private readonly diesel = new Drone('loop_diesel', 4);
  private readonly steam = new Drone('loop_steam', 4);
  private readonly fire = new Drone('loop_burn', 16);
  private readonly winch = new Drone('loop_raft', 4);
  private flare = 1e9;
  private bridge = 1e9;
  private lamps = true;
  private relays = 0;
  private warned = false;
  private told = false;

  constructor(private readonly s: Session, private readonly m: Machines, private readonly hud: Hud) {
    audio.needRig();
  }

  private index(kind: RigDef['kind']): number {
    return this.m.defs.findIndex((d) => d.kind === kind);
  }

  /** What using it would do now, or why it cannot be used. */
  offer(i: number, free: boolean): { label: string; text: string } {
    const d = this.m.defs[i] as RigDef, off = !!this.m.state[i]!.a;
    if (d.kind === 'power') return { label: off ? 'Restart' : 'Shut down', text: !free ? 'The generator is running down' : off ? 'Hold to start the generator' : 'Hold to shut the generator down: every lamp goes out' };
    if (d.kind === 'flare') return { label: 'Flare', text: free ? 'Hold to send up a flare now: the next two stay down' : this.m.weatherFlare ? off ? 'The flare has been sent up' : 'A flare is in the air' : 'No flares by day' };
    if (d.kind === 'bridge') return { label: 'Bridge', text: free ? 'Hold to blow the bridge: faster with two, one at each button' : this.m.pinned ? 'The bridge cannot be blown: it is what you are here for' : 'The bridge is gone' };
    if (d.id === 'fog' || d.id === 'snow') return { label: d.name, text: free ? `Hold to start the ${d.name.toLowerCase()}: ${d.lasts} seconds of white over this side of the hall` : 'The machine has to fill up again' };
    return d.what === 'mist' ? { label: 'Shutdown', text: free ? 'Hold for the emergency shutdown: mist fills the hall' : 'The nozzles have to fill up again' } : { label: 'Steam', text: free ? 'Hold to open the steam valve' : 'The pressure has to build up again' };
  }

  /** What the bar says while the hand is on it. */
  doing(i: number): string {
    const d = this.m.defs[i] as RigDef;
    return d.kind === 'power' ? (this.m.state[i]!.a ? 'Starting the generator' : 'Shutting down') : d.kind === 'flare' ? 'Sending up a flare' : d.kind === 'bridge' ? 'Arming the charges' : d.id === 'fog' || d.id === 'snow' ? `Starting the ${d.name.toLowerCase()}` : d.what === 'mist' ? 'Emergency shutdown' : 'Opening the valve';
  }

  /** Somebody has used it. */
  used(i: number, at: Vec3 | null, mine: boolean): void {
    const d = this.m.defs[i] as RigDef;
    if (at && d.kind !== 'power') audio.play3d(d.kind === 'vent' && d.what === 'steam' ? 'wheel' : 'stop', at, { vol: 0.9, ref: 3, maxDist: 45 });
    if (d.kind === 'bridge') this.hud.callout('The bridge will be blown', `${d.warn} seconds`, 'var(--h-warn)');
    else if (d.kind === 'flare' && mine) this.hud.callout('Flare away', 'The next two stay down');
    else if (d.kind === 'vent' && mine) this.hud.callout(d.id === 'fog' || d.id === 'snow' ? d.name : d.what === 'mist' ? 'Emergency shutdown' : 'Steam', `${d.lasts} seconds`);
  }

  update(dt: number, me: PlayerState | null): void {
    const now = this.s.time, { m } = this;
    // ---- flare: two tones, up, and the light catches
    const f = m.flare(now), since = f?.since ?? 1e9, was = this.flare, fd = m.defs[this.index('flare')];
    if (f && fd?.kind === 'flare') {
      const past = (t: number) => was < t && since >= t && since - was < 1;
      if (TONES.some(past)) for (const at of [{ x: 21, y: 9, z: 0 }, { x: -24, y: 9, z: 0 }]) audio.play3d('tone', at, { vol: 0.5, ref: 16, maxDist: 110, rate: past(TONES[1]!) || past(TONES[3]!) ? 0.84 : 1 });
      if (past(0)) audio.play3d('launch', fd.from, { vol: 1, ref: 16, maxDist: 260, weight: 2 });
      if (past(FLARE_AT.lit)) audio.play3d('catch', f.pos, { vol: 1, ref: 90, maxDist: 500, weight: 2 });
      if (since > -FLARE_AT.warn && since < 0 && !this.told && me?.alive) this.hud.callout('Flare going up', 'In a few seconds everybody can be seen on deck');
      this.told = since < 0;
    } else this.told = false;
    this.flare = f ? since : -1e9;
    // ---- generator and lamps
    const pi = this.index('power');
    if (pi >= 0) {
      const at = m.defs[pi]!.controls[0]!.at, on = m.lamps, st = m.state[pi]!;
      if (on !== this.lamps) {
        audio.play3d(on ? 'spool' : 'breaker', at, { vol: 1, ref: on ? 8 : 12, maxDist: 130, weight: 2 });
        this.hud.callout(on ? 'The light is back' : 'Blackout', on ? '' : 'The generator has been shut down', on ? undefined : 'var(--h-warn)');
        this.relays = on ? 3 : 0;
      }
      this.lamps = on;
      if (this.relays && now - st.t > [0, 0.75, 0.42, 0.12][this.relays]!) {
        // lamps strike all over the place
        if (me) audio.play3d('relay', { x: me.move.pos.x + (this.relays - 2) * 4, y: me.move.pos.y + 2.6, z: me.move.pos.z + 3 - this.relays }, { vol: 0.6, ref: 4, maxDist: 30 });
        this.relays--;
      }
      this.diesel.set(on ? 0.75 : 0, on ? { x: at.x - 3, y: at.y, z: at.z } : null, dt, 1);
    }
    // ---- bridge
    const bi = this.index('bridge');
    if (bi >= 0) this.bridgeOn(m.defs[bi] as BridgeDef, bi, now, me);
    // ---- steam and mist while they stream out
    let vent: Vec3 | null = null;
    m.defs.forEach((d, i) => {
      if (d.kind !== 'vent' || !m.state[i]!.a) return;
      const t = now - m.state[i]!.t;
      if (t < d.lasts * 0.8 && (!vent || (me && Math.hypot(me.move.pos.x - d.at[0]!.x, (me.move.pos.y - d.at[0]!.y) * 3) < 14))) vent = { x: d.at[0]!.x, y: d.at[0]!.y + 2, z: d.at[0]!.z };
    });
    this.steam.set(vent ? 0.8 : 0, vent, dt);
    // ---- gas on the boom, the raft's winch
    const flame = this.s.map.flame;
    this.fire.set(flame && !m.weatherFlare ? 0.6 : 0, flame ?? null, dt);
    const ri = m.defs.findIndex((d) => d.kind === 'shuttle' && d.what === 'raft');
    if (ri >= 0) {
      const v = m.of[ri]![0]!, r = m.state[ri]!, going = r.a !== r.b && r.h < 0, d = m.defs[ri] as ShuttleDef;
      this.winch.set(going ? 0.6 : 0, going ? { x: v.show.x, y: d.part.boxes[0]!.max.y, z: -6 } : null, dt);
    }
  }

  private onPlan = true;

  private bridgeOn(d: BridgeDef, i: number, now: number, me: PlayerState | null): void {
    const { gone } = bridgeAt(d, this.m.state[i]!, now), going = !!this.m.state[i]!.a, was = this.bridge;
    this.bridge = going ? gone : -1e9;
    const there = !going || gone < 0.4;
    if (there !== this.onPlan) {
      this.onPlan = there;
      this.hud.changeMinimap((img) => drawSpan(img, this.s.map, there));
    }
    if (!going || gone - was > 1) {
      if (!going) this.warned = false;
      // (the horn that goes with the first moment)
      if (!going || gone > -d.warn + 0.5) return;
    }
    const past = (t: number) => was < t && gone >= t;
    if (HORNS.some((h) => past(-h) || (was < -1e8 && gone >= -h && gone < -h + 0.5))) audio.play3d('horn', { x: 14, y: 10, z: 0 }, { vol: 1, ref: 45, maxDist: 320, weight: 3 });
    BOLTS.forEach((t, k) => past(t) && audio.play3d('bolts', { x: k % 2 ? 13.6 : -13.6, y: 0, z: k % 3 ? 1.8 : -1.8 }, { vol: 1, ref: 14, maxDist: 200, weight: 2, rate: 0.92 + 0.05 * k }));
    if (past(0)) audio.play3d('tear', { x: 0, y: 0, z: 0 }, { vol: 1, ref: 26, maxDist: 280, weight: 3 });
    if (past(1.35)) audio.play3d('plunge', { x: 4, y: -10, z: 0 }, { vol: 1, ref: 26, maxDist: 280, weight: 3 });
    const p = me?.alive ? me.move.pos : null;
    if (p && gone < 0 && Math.abs(p.x) < 14.2 && Math.abs(p.z) < 2.4 && Math.abs(p.y) < 1.4) {
      if (!this.warned) this.hud.callout('Get off the bridge', '', 'var(--h-enemy)');
      this.warned = true;
    } else this.warned = false;
  }

  dispose(): void {
    for (const x of [this.diesel, this.steam, this.fire, this.winch]) x.stop(0.2);
  }
}

/** Where the hand of one who has just used it is likely to have been. */
export const nearestOf = (list: readonly ControlDef[], p?: Vec3): Vec3 | null =>
  !p ? list[0]?.at ?? null : list.reduce<Vec3 | null>((a, c) => (a && Math.hypot(a.x - p.x, a.z - p.z) <= Math.hypot(c.at.x - p.x, c.at.z - p.z) ? a : c.at), null);
