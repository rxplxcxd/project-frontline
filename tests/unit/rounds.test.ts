/** Matches in rounds: one life, roles, the charge. Whole matches of bots as well as each rule by itself. */
import { describe, expect, it } from 'vitest';
import { emptyPlayerInput, getMap, Match, MODES, RelevanceTracker, selectScenario, type GameEvent, type PlayerState } from '@frontline/game-core';

const DT = 1 / 60, rule = MODES.sd.rounds!;

/** Two people against two: nobody moves on their own. */
function four(mapId = 'dead_freight') {
  const m = new Match(getMap(mapId), { mapId, mode: 'sd', botDifficulty: 'regular', seed: 5, scenario: selectScenario(mapId, 'sd') }), log: GameEvent[] = [];
  for (const [id, team] of [['a1', 0], ['a2', 0], ['d1', 1], ['d2', 1]] as const) m.addPlayer({ id, name: id, team });
  m.open();
  const r = m.rounds!, p = (id: string) => m.players.get(id)!;
  let seq = 0;
  const step = (s: number, inputs: Record<string, object> = {}) => {
    for (let t = 0; t < s; t += DT) {
      for (const q of m.players.values()) m.setInput(q.id, { ...emptyPlayerInput(), yaw: q.yaw, slot: q.current, seq: ++seq, ...inputs[q.id] });
      m.step(DT);
      log.push(...m.drainEvents());
    }
  };
  const put = (q: PlayerState, at: { x: number; y: number; z: number }, dx = 0) => {
    const y = m.world.groundHeight(at.x + dx, at.z, at.y + 1, 4) ?? at.y;
    Object.assign(q.move.pos, { x: at.x + dx, y, z: at.z });
    Object.assign(q.move.vel, { x: 0, y: 0, z: 0 });
    q.move.onGround = true;
  };
  const start = () => step(rule.prep + 0.1);
  const carrier = () => p(r.state.carrier);
  const attackers = () => [...m.players.values()].filter((q) => r.attacks(q)), defenders = () => [...m.players.values()].filter((q) => !r.attacks(q));
  return { m, r, p, step, put, start, log, carrier, attackers, defenders, site: r.sites[0]! };
}

describe('rounds', () => {
  it('starts with everybody at their own side, the charge with an attacker, and nobody can move or shoot yet', () => {
    const g = four(), was = new Map([...g.m.players.values()].map((q) => [q.id, { ...q.move.pos }]));
    expect(g.r.state).toMatchObject({ n: 1, phase: 'prep', attack: 0 });
    expect(g.r.attacks(g.carrier())).toBe(true);
    g.step(2, Object.fromEntries([...was.keys()].map((id) => [id, { fwd: 1, jump: true, fire: true, throwing: true }])));
    for (const q of g.m.players.values()) {
      expect(Math.hypot(q.move.pos.x - was.get(q.id)!.x, q.move.pos.z - was.get(q.id)!.z)).toBeLessThan(0.05);
      expect(q.weapons[0]!.mag).toBe(q.weapons[0]!.def.magSize);
    }
    expect(g.log.some((e) => e.t === 'shot' || e.t === 'throw')).toBe(false);
    g.step(rule.prep);
    expect(g.r.state.phase).toBe('live');
    const a = g.p('a1'), z = a.move.pos.z, x = a.move.pos.x;
    g.step(1, { a1: { fwd: 1 } });
    expect(Math.hypot(a.move.pos.x - x, a.move.pos.z - z)).toBeGreaterThan(1);
  });

  it('nobody comes back before the round is over, and then everybody does, whole and with full pouches', () => {
    const g = four();
    g.start();
    const [d1, d2] = g.defenders() as [PlayerState, PlayerState];
    g.m.kill(d1, g.p('a1'), 'kv7', false, 10, false);
    g.step(12);
    expect(d1.alive).toBe(false);
    expect(g.r.state.phase).toBe('live');
    g.p('a1').hp = 20;
    g.m.kill(d2, g.p('a1'), 'kv7', false, 10, false);
    g.step(0.1);
    expect(g.r.state).toMatchObject({ phase: 'over', winner: 0, why: 'down' });
    expect(g.m.teamScore).toEqual([1, 0]);
    g.step(rule.over + 0.1);
    expect(g.r.state).toMatchObject({ n: 2, phase: 'prep' });
    for (const q of g.m.players.values()) expect([q.alive, q.hp]).toEqual([true, 100]);
  });

  it('time runs out for the attackers', () => {
    const g = four();
    g.start();
    g.step(rule.time + 0.1);
    expect(g.r.state).toMatchObject({ phase: 'over', winner: 1, why: 'time' });
  });

  it('the charge is set at a site only, by whoever carries it, with both hands and in full', () => {
    const g = four();
    g.start();
    const c = g.carrier(), other = g.attackers().find((q) => q !== c)!;
    g.step(rule.arm + 0.5, { [c.id]: { take: true } });
    expect(g.r.state.phase).toBe('live');
    g.put(c, g.site.pos);
    g.put(other, g.site.pos, 1);
    g.step(rule.arm + 0.5, { [other.id]: { take: true } });
    expect(g.r.state.phase).toBe('live');
    // let go half way: from the beginning again
    g.step(rule.arm * 0.7, { [c.id]: { take: true } });
    expect(g.r.progress(c.id)).toBeGreaterThan(0.6);
    g.step(0.1);
    expect(g.r.progress(c.id)).toBe(0);
    const at = { ...c.move.pos };
    g.step(rule.arm * 0.7, { [c.id]: { take: true, fwd: 1 } });
    expect(Math.hypot(c.move.pos.x - at.x, c.move.pos.z - at.z)).toBeLessThan(0.2);
    // whoever shoots has no hand free
    g.step(0.1, { [c.id]: { take: true, fire: true } });
    expect(g.r.progress(c.id)).toBe(0);
    g.step(rule.arm + 0.1, { [c.id]: { take: true } });
    expect(g.r.state).toMatchObject({ phase: 'armed', site: g.site.id, carrier: '' });
    expect(c.stats.medals.charge_set).toBe(1);
    expect(Math.hypot(g.r.state.at!.x - c.move.pos.x, g.r.state.at!.z - c.move.pos.z)).toBeLessThan(0.7);
  });

  it('goes up when the fuse has burnt down, and takes whoever stands there with it', () => {
    const g = four();
    g.start();
    const c = g.carrier(), [d1, d2] = g.defenders() as [PlayerState, PlayerState];
    g.put(c, g.site.pos);
    g.step(rule.arm + 0.1, { [c.id]: { take: true } });
    g.put(c, { x: g.site.pos.x, y: g.site.pos.y, z: g.site.pos.z }, 0);
    g.m.kill(g.attackers().find((q) => q !== c)!, d1, 'kv7', false, 10, false);
    g.m.kill(c, d1, 'kv7', false, 10, false);
    g.step(1);
    // nobody of the attackers is left, and still it is not over
    expect(g.r.state.phase).toBe('armed');
    g.put(d2, g.r.state.at!, 0.6);
    g.step(rule.fuse);
    expect(g.r.state).toMatchObject({ phase: 'over', winner: 0, why: 'blast' });
    expect(d2.alive).toBe(false);
    expect(d1.alive).toBe(true);
    expect(g.log.some((e) => e.t === 'burst')).toBe(true);
  });

  it('is taken apart by a defender who is left alone long enough', () => {
    const g = four();
    g.start();
    const c = g.carrier(), [d1] = g.defenders() as [PlayerState];
    g.put(c, g.site.pos);
    g.step(rule.arm + 0.1, { [c.id]: { take: true } });
    g.put(d1, g.r.state.at!, 0.5);
    g.step(rule.disarm * 0.9, { [d1.id]: { take: true }, [c.id]: { take: true } });
    expect(g.r.state.phase).toBe('armed');
    g.step(rule.disarm * 0.1 + 0.1, { [d1.id]: { take: true } });
    expect(g.r.state).toMatchObject({ phase: 'over', winner: 1, why: 'disarm' });
    expect(d1.stats.medals.charge_cut).toBe(1);
  });

  it('falls where its carrier falls, is picked up by the next attacker, never by a defender', () => {
    const g = four();
    g.start();
    const c = g.carrier(), next = g.attackers().find((q) => q !== c)!, [d1] = g.defenders() as [PlayerState], at = { ...c.move.pos };
    g.m.kill(c, d1, 'kv7', false, 10, false);
    g.step(0.05);
    expect(g.r.state.carrier).toBe('');
    expect(Math.hypot(g.r.state.at!.x - at.x, g.r.state.at!.z - at.z)).toBeLessThan(0.3);
    g.put(d1, g.r.state.at!);
    g.put(next, g.site.pos);
    g.step(0.3);
    expect(g.r.state.carrier).toBe('');
    g.put(next, g.r.state.at!);
    g.step(0.1);
    expect(g.r.state.carrier).toBe(next.id);
  });

  it('is not lost over the side of the ship', () => {
    const g = four('blackwater');
    g.start();
    g.step(0.2);
    const c = g.carrier(), dry = { ...c.move.pos }, [d1] = g.defenders() as [PlayerState];
    Object.assign(c.move.pos, { x: dry.x, y: g.m.map.waterY - 3, z: dry.z + 60 });
    c.move.onGround = false;
    g.m.kill(c, d1, 'kv7', false, 10, false);
    expect(Math.hypot(g.r.state.at!.x - dry.x, g.r.state.at!.z - dry.z)).toBeLessThan(1);
  });

  it('the sides change after half of the rounds, and the attackers start where the attackers started', () => {
    const g = four(), centre = () => g.attackers().reduce((a, q) => a + q.move.pos.x / 2, 0), first = centre();
    for (let i = 0; i < rule.half; i++) {
      expect(g.r.state.attack).toBe(0);
      g.start();
      // turn and turn about, so that the match goes on
      for (const q of i % 2 ? g.attackers() : g.defenders()) g.m.kill(q, null, 'fall', false, 0, false);
      g.step(rule.over + 0.2);
    }
    expect(g.r.state).toMatchObject({ n: rule.half + 1, attack: 1 });
    expect(Math.abs(centre() - first)).toBeLessThan(25);
  });

  it('nobody is hurt before the start and after the end of a round', () => {
    const g = four(), a = g.p('a1'), d = g.p('d1');
    g.m.applyDamage(d, a, 60, 'torso', 'kv7', 10, a.move.pos, false, false);
    expect(d.hp).toBe(100);
    g.start();
    g.m.applyDamage(d, a, 60, 'torso', 'kv7', 10, a.move.pos, false, false);
    expect(d.hp).toBeLessThan(100);
  });

  it('whoever comes in during a round waits for the next one; before the start they are still in time', () => {
    const g = four();
    g.m.addPlayer({ id: 'x', name: 'x', team: 0 });
    g.step(0.1);
    expect(g.p('x').alive).toBe(true);
    g.start();
    g.m.addPlayer({ id: 'y', name: 'y', team: 1 });
    g.step(5);
    expect(g.p('y').alive).toBe(false);
    for (const q of g.attackers()) g.m.kill(q, null, 'fall', false, 0, false);
    g.step(rule.over + 0.2);
    expect(g.p('y').alive).toBe(true);
  });

  it('a carrier who leaves before the start hands it on; during the round it lies where they stood', () => {
    const g = four(), c = g.carrier();
    g.m.removePlayer(c.id);
    g.step(0.1);
    const next = g.carrier();
    expect(next && next.id !== c.id && g.r.attacks(next)).toBe(true);
    g.m.addPlayer({ id: 'x', name: 'x', team: 0 });
    g.start();
    g.m.removePlayer(g.r.state.carrier);
    g.step(0.05);
    expect(g.r.state.at).not.toBeNull();
  });

  it('the defenders do not learn who has the charge or where it lies out of sight', () => {
    const g = four();
    g.start();
    const c = g.carrier(), [d1, d2] = g.defenders() as [PlayerState, PlayerState], mate = g.attackers().find((q) => q !== c)!;
    expect(g.r.known(mate).carrier).toBe(c.id);
    expect(g.r.known(d1).carrier).toBe('');
    g.m.kill(c, d1, 'kv7', false, 10, false);
    g.step(0.05);
    expect(g.r.known(mate).at).not.toBeNull();
    expect(g.r.known(d1).at).toBeNull();
    g.put(d2, g.r.state.at!, 1);
    expect(g.r.known(d1).at).not.toBeNull();
    const rel = new RelevanceTracker(g.m), ev: GameEvent[] = [{ t: 'case', how: 'taken', id: mate.id }, { t: 'case', how: 'armed', id: mate.id, at: g.site.pos, site: 'A' }];
    expect(rel.filterEvents(d1, ev, new Set()).length).toBe(1);
    expect(rel.filterEvents(mate, ev, new Set()).length).toBe(2);
  });

  it('whoever is out sees what those of their side see, and nothing beyond that', () => {
    const g = four();
    g.start();
    const [a1, a2] = g.attackers() as [PlayerState, PlayerState], [d1, d2] = g.defenders() as [PlayerState, PlayerState], rel = new RelevanceTracker(g.m);
    g.m.kill(a1, d2, 'kv7', false, 10, false);
    a1.lastKiller = null;
    // d1 stands beside the one who is left, d2 far away behind everything
    g.put(d1, a2.move.pos, 1.5);
    const s = rel.visibleTo(a1);
    expect(s.has(d1.id)).toBe(true);
    expect(s.has(d2.id)).toBe(false);
    expect([...s].sort()).toEqual([...rel.visibleTo(a2)].sort());
  });

  for (const mapId of ['blackwater', 'dead_freight', 'deepwater', 'high_stakes', 'sunfall', 'cold_storage', 'last_train', 'final_cut', 'paper_wings', 'skyhook'])
    it(`bots play whole matches on ${mapId}: set it, take it apart, change sides, and one side wins`, () => {
      const why = new Set<string>();
      let armed = 0; // (not every single match: now and then all of its rounds are decided before somebody gets that far)
      for (const seed of [1, 2, 3]) {
        const m = new Match(getMap(mapId), { mapId, mode: 'sd', botDifficulty: 'regular', seed, scenario: selectScenario(mapId, 'sd') });
        for (let i = 0; i < 10; i++) m.addPlayer({ id: 'b' + i, name: 'b' + i, isBot: true, primary: ['kv7', 'vx9', 'm12', 'sr3', 'kv7'][i % 5] });
        m.open();
        let rounds = 0;
        while (!m.ended && m.time < 1300) {
          m.step(DT);
          for (const e of m.drainEvents()) {
            if (e.t === 'case' && e.how === 'armed') armed++;
            if (e.t === 'round' && e.phase === 'over') (rounds++, why.add(e.why!));
          }
        }
        expect(m.ended).toBe(true);
        expect(Math.max(...m.teamScore)).toBe(rule.win);
        expect(rounds).toBe(m.teamScore[0]! + m.teamScore[1]!);
      }
      expect(armed).toBeGreaterThan(1);
      expect(why.size).toBeGreaterThan(0);
    }, 120000);
});
