/**
 * Prop Hunt over the wire: the real server with two separate network clients, one that hides and one that hunts. What matters most is what
 * the hunter is NOT told.
 *
 *   npm run test:hunt
 */
import { Client, type Room } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { Btn, encodeInput, type GameEvent, type Match, type NetSnapshot, type NetWelcome, type PlayerState } from '../../packages/game-core/src/index.ts';
import { PROTOCOL_VERSION } from '../../packages/game-core/src/index.ts';

const PORT = 2607;
let bad = 0, n = 0;
const check = (name: string, ok: boolean, detail = '') => {
  n++;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms: number): Promise<boolean> => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(30)) if (f()) return true;
  return f();
};

interface Peer {
  room: Room;
  you: string;
  last: NetSnapshot | null;
  ev: GameEvent[];
  seq: number;
  buttons: number;
  yaw: number;
}
async function join(name: string): Promise<Peer> {
  const room = await new Client(`ws://127.0.0.1:${PORT}`).joinOrCreate('frontline', { mode: 'ph', map: 'dead_freight', name, primary: 'kv7', secondary: 'p9', loadouts: {}, protocol: PROTOCOL_VERSION });
  const p: Peer = { room, you: '', last: null, ev: [], seq: 0, buttons: 0, yaw: 0 };
  room.onMessage('snap', (s: NetSnapshot) => {
    p.last = s;
    p.ev.push(...s.ev);
  });
  for (const m of ['roster', 'pong', 'result']) room.onMessage(m, () => {});
  await new Promise<void>((ok) => {
    room.onMessage('welcome', (w: NetWelcome) => {
      p.you = w.you;
      ok();
    });
    room.send('ready', {});
  });
  return p;
}

process.env.PORT = String(PORT);
process.env.SERVER_NAME = 'hunt-test';
await import('../../apps/game-server/src/index.ts');
await sleep(1500);
try {
  const a = await join('Alpha'), b = await join('Bravo');
  const pump = setInterval(() => {
    for (const p of [a, b]) p.room.send('in', encodeInput(++p.seq, 0, 0, p.yaw, 0, p.buttons, 0));
  }, 1000 / 60);
  await sleep(500);
  const room = matchMaker.getLocalRoomById(a.room.roomId) as unknown as { match: Match }, m = room.match, K = m.hunt!, of = (p: Peer): PlayerState => m.players.get(p.you)!;
  check('two people are on two sides', of(a).team !== of(b).team);
  await until(() => K.state.n > 0 && !!a.last?.ph && !!b.last?.ph, 4000);
  const hider = K.hides(of(a)) ? a : b, hunter = hider === a ? b : a, H = of(hider), S = of(hunter), press = async (p: Peer, btn: number) => {
    p.buttons = btn;
    await sleep(150);
    p.buttons = 0;
    await sleep(150);
  };
  const shape = () => K.shape(hider.you)!;
  check('the one that hides has a shape and knows it', !!shape() && hider.last!.ph!.shapes.some((x) => x.id === hider.you && x.as === shape().as));
  check('the hunter is not told that there is a shape, and stands still', !hunter.last!.ph!.shapes.some((x) => x.id === hider.you) || m.los(m.eyePos(S), H.move.pos), JSON.stringify(hunter.last!.ph!.shapes.length));
  const was = shape().as, swaps = shape().swaps;
  await press(hider, Btn.RELOAD);
  check('a push of the button makes it something else', shape().as !== was && shape().swaps === swaps - 1);
  check('and the hunter hears nothing of it', !hunter.ev.some((e) => e.t === 'shape' && e.id === hider.you && Math.hypot(H.move.pos.x - S.move.pos.x, H.move.pos.z - S.move.pos.z) > 25));
  K.state.until = m.time + 0.1;
  await until(() => hunter.last!.ph!.phase === 'hunt', 2000);
  check('the hunt begins for both', hunter.last!.ph!.phase === 'hunt' && hider.last!.ph!.phase === 'hunt');
  await press(hider, Btn.THROW);
  await until(() => hunter.last!.ph!.decoys.length > 0, 1000);
  check('a copy is drawn by the hunter like furniture, without a name to it', hunter.last!.ph!.decoys.length === 1 && hunter.last!.ph!.decoys[0]!.by === '', JSON.stringify(hunter.last!.ph!.decoys));
  // face to face, a clear line, the bots out of the way
  for (const p of m.players.values()) if (p !== H && p !== S) p.hp = 1e6;
  Object.assign(S.move.pos, { x: H.move.pos.x, y: H.move.pos.y, z: H.move.pos.z - 0.0 });
  let clear = false;
  for (let i = 0; i < 16 && !clear; i++) {
    const x = H.move.pos.x + Math.sin((i * Math.PI) / 8) * 4, z = H.move.pos.z + Math.cos((i * Math.PI) / 8) * 4;
    if (m.world.overlaps(x - 0.4, H.move.pos.y + 0.1, z - 0.4, x + 0.4, H.move.pos.y + 1.8, z + 0.4) || !m.los({ x, y: H.move.pos.y + 1.6, z }, { x: H.move.pos.x, y: H.move.pos.y + 0.4, z: H.move.pos.z })) continue;
    Object.assign(S.move.pos, { x, y: H.move.pos.y + 0.02, z });
    clear = true;
  }
  await until(() => hunter.last!.ph!.shapes.some((x) => x.id === hider.you), 1500);
  const seen = hunter.last!.ph!.shapes.find((x) => x.id === hider.you);
  check('in view it is there to be drawn, without how many tricks it has left', clear && !!seen && seen.swaps === 0 && seen.tricks === 0, JSON.stringify(seen));
  hunter.ev.length = 0;
  await press(hider, Btn.MELEE);
  await until(() => hunter.ev.some((e) => e.t === 'whistle'), 1000);
  const w = hunter.ev.find((e) => e.t === 'whistle');
  check('a whistle is heard, but not whose it is', w?.t === 'whistle' && !w.id, JSON.stringify(w));
  H.hp = 1;
  S.hp = 60;
  H.protectUntil = S.protectUntil = 0;
  m.applyDamage(H, S, 50, 'chest' as never, 'kv7', 4, S.move.pos, false, true);
  await until(() => hunter.ev.some((e) => e.t === 'found'), 1500);
  check('found, it is said to all, and the finder gets health back', hunter.ev.some((e) => e.t === 'found' && e.id === hider.you) && S.hp > 60 && !H.alive, `${S.hp}`);
  for (const p of m.players.values()) if (p.alive && K.hides(p)) m.applyDamage(p, S, 1e9, 'chest' as never, 'kv7', 4, S.move.pos, false, true);
  await until(() => hunter.last!.ph!.phase === 'over', 2000);
  check('with nobody left to find, the round goes to the hunters', K.state.winner === S.team && K.state.why === 'found');
  K.state.until = m.time + 0.1;
  await until(() => hunter.last!.ph!.n === 2, 3000);
  check('then sides change, and all are back', K.hides(S) && !K.hides(H) && H.alive && S.alive && !!K.shape(hunter.you));
  clearInterval(pump);
  await Promise.all([a, b].map((p) => p.room.leave()));
} catch (e) {
  check('runs', false, String((e as Error).stack ?? e).split('\n').slice(0, 3).join(' '));
}
console.log(`\n${n - bad}/${n} hunt checks over the wire passed`);
process.exit(bad ? 1 : 0);
