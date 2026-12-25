import {
  CollisionWorld, createMoveState, emptyPlayerInput, getMap, makeBox, Match, newBody, selectScenario, type GameEvent, type Loadout, type PlayerInput, type PlayerState,
} from '@frontline/game-core';

const DT = 1 / 60;

export interface Field {
  m: Match;
  me: PlayerState;
  mate: PlayerState;
  foe: PlayerState;
  w: CollisionWorld;
  /** One step of the match for one player (left out: `me`), and what came of it. */
  step: (i?: Partial<PlayerInput>, who?: PlayerState) => GameEvent[];
}

/** Two sides on a bare floor under the open sky. */
export function field(weapon = 'kv7', more: { slips?: number; mode?: 'tdm' | 'ffa'; loadout?: Loadout } = {}): Field {
  const mode = more.mode ?? 'tdm', m = new Match(getMap('blackwater'), { mapId: 'blackwater', mode, botDifficulty: 'regular', seed: 3, scenario: selectScenario('blackwater', mode, 1), ...(more.slips === undefined ? {} : { slips: more.slips }) });
  // a sidearm is the second weapon, whoever asks for it as the first gets both slots with it in hand
  const add = (id: string, team: number): PlayerState => m.addPlayer({ id, name: id, isBot: false, team, primary: weapon, ...(more.loadout ? { loadouts: { [weapon]: more.loadout } } : {}) });
  const me = add('me', 0), mate = add('mate', 0), foe = add('foe', 1);
  m.step(DT);
  const w = new CollisionWorld();
  w.add(makeBox(-60, -1, -60, 60, 0, 60, 'concrete'));
  (m as unknown as { world: CollisionWorld }).world = w;
  [me, mate, foe].forEach((p, i) => {
    Object.assign(p, { alive: true, hp: 100, protectUntil: 0, equipEnd: 0, body: newBody() });
    p.move = createMoveState({ x: [0, 30, 0][i]!, y: 0, z: [0, -30, -30][i]! });
    p.move.onGround = true;
  });
  let seq = 0;
  const step = (i: Partial<PlayerInput> = {}, who = me): GameEvent[] => {
    (m as unknown as { time: number }).time += DT;
    m.stepPlayer(who, { ...emptyPlayerInput(), seq: ++seq, slot: who.current, ...i }, DT);
    return m.drainEvents();
  };
  step();
  return { m, me, mate, foe, w, step };
}
