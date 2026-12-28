/**
 * Search and Destroy over the wire: the real server with two separate network clients, one on each side.
 *
 *   npm run test:siege
 *
 * The server runs in this process, so that the test can put people where it needs them and look at the truth;
 * everything the clients know comes through their lines, as in the browser.
 */
import { Client, type Room } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { Btn, encodeInput, type GameEvent, type Match, type NetSnapshot, type NetWelcome, type PlayerState } from '../../packages/game-core/src/index.ts';
import { PROTOCOL_VERSION } from '../../packages/game-core/src/index.ts';

const PORT = 2605;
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
  const room = await new Client(`ws://127.0.0.1:${PORT}`).joinOrCreate('frontline', { mode: 'sd', map: 'blackwater', name, primary: 'kv7', secondary: 'p9', loadouts: {}, protocol: PROTOCOL_VERSION });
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
process.env.SERVER_NAME = 'siege-test';
await import('../../apps/game-server/src/index.ts');
await sleep(1500);
try {
  const a = await join('Alpha'), b = await join('Bravo');
  const pump = setInterval(() => {
    for (const p of [a, b]) p.room.send('in', encodeInput(++p.seq, 0, 0, p.yaw, 0, p.buttons, 0));
  }, 1000 / 60);
  const room = matchMaker.getLocalRoomById(a.room.roomId) as unknown as { match: Match }, m = room.match, R = m.rounds!, of = (p: Peer): PlayerState => m.players.get(p.you)!;
  const side = (p: Peer) => (R.attacks(of(p)) ? 'attack' : 'defend'), rd = (p: Peer) => p.last!.rd!;
  check('both are in one room, on different sides', a.room.roomId === b.room.roomId && of(a).team !== of(b).team, `${of(a).team} and ${of(b).team}, ${m.players.size} in all`);
  const [att, def] = side(a) === 'attack' ? [a, b] : [b, a];
  // bots stand where nobody meets anybody, and cannot be hurt
  const keep = new Map<string, { x: number; y: number; z: number }>();
  let still = true;
  const hold = setInterval(() => {
    if (still) for (const p of m.players.values()) if (p.isBot && p.alive) Object.assign(p.move.pos, keep.get(p.id) ?? (keep.set(p.id, { ...p.move.pos }), p.move.pos)), (p.hp = 1000), (p.weapons[p.current]!.mag = 0), (p.weapons[p.current]!.reserve = 0);
  }, 8);
  const teams = () => [0, 1].map((t) => [...m.players.values()].filter((p) => p.team === t).length);
  check('sides of equal strength, and not one too many', teams().every((t) => t === 4), teams().join(' : '));
  await until(() => !!att.last?.rd && !!def.last?.rd, 5000);
  check('both get the round with every snapshot', rd(att).n === 1 && rd(def).n === 1, `${rd(att).phase}, until ${rd(att).until.toFixed(1)}, now ${m.time.toFixed(1)}`);
  R.state.carrier = att.you;
  await sleep(200);
  check('the attackers know who carries the charge, the defenders do not', rd(att).carrier === att.you && rd(def).carrier === '', JSON.stringify([rd(att).carrier === att.you, rd(def).carrier]));
  await until(() => R.state.phase === 'live', 12000);
  check('it goes on by itself', R.state.phase === 'live', R.state.phase);

  // the charge is set over the line
  const site = R.sites[0]!, put = (p: Peer, x: number, z: number) => Object.assign(of(p).move.pos, { x, y: site.pos.y + 0.05, z });
  for (const p of [att, def]) of(p).hp = 1000;
  put(att, site.pos.x, site.pos.z);
  put(def, site.pos.x + 60, site.pos.z + 3);
  await sleep(300);
  att.buttons = Btn.TAKE;
  await sleep(1200);
  // (a defending bot may stand within sight of it: then the defenders do know)
  const w = R.state.work.length, know = rd(def).work.length, seen = [...m.players.values()].some((p) => p.team === of(def).team && Math.hypot(p.move.pos.x - site.pos.x, p.move.pos.z - site.pos.z) < 30 && m.los(m.eyePos(p), { ...site.pos, y: site.pos.y + 1.2 }));
  check('hands on the charge: the server says so to the own side, and to the others only if they see it', w === 1 && rd(att).work.length === 1 && know === +seen, `${w}, ${rd(att).work.length}, ${know}${seen ? ', a bot sees it' : ''}`);
  await until(() => R.state.phase === 'armed', 6000);
  att.buttons = 0;
  await sleep(200);
  check('set: both sides know it, where it is and how long it has', rd(att).phase === 'armed' && rd(def).phase === 'armed' && !!rd(def).at && rd(def).site === site.id && rd(def).until - def.last!.t > 35, JSON.stringify(rd(def)));
  check('both hear of it', [att, def].every((p) => p.ev.some((e) => e.t === 'case' && e.how === 'armed')));
  // and taken apart
  const at = R.state.at!;
  put(att, site.pos.x + 60, site.pos.z - 3);
  put(def, at.x, at.z - 0.6);
  await sleep(200);
  def.buttons = Btn.TAKE;
  await sleep(2500);
  def.buttons = 0;
  await sleep(300);
  check('letting go: from the beginning', R.state.work.length === 0 && R.state.phase === 'armed');
  def.buttons = Btn.TAKE;
  await until(() => R.state.phase === 'over', 9000);
  def.buttons = 0;
  await sleep(200);
  check('taken apart, the round goes to the defenders', rd(att).why === 'disarm' && rd(att).winner === of(def).team && def.last!.score[of(def).team as 0 | 1] === 1, JSON.stringify([rd(att).why, def.last!.score]));

  // a third person comes in while it runs, and is there with the next round
  const size = m.players.size, c = await join('Charlie');
  await sleep(200);
  const early = m.players.get(c.you)?.alive;
  await until(() => R.state.n === 2 && R.state.phase === 'prep', 9000);
  await sleep(300);
  check('who joins between two rounds plays the next one, and the sides are equal again', !early && !!m.players.get(c.you)?.alive && m.players.size === size && teams()[0] === teams()[1], `${early}, ${size} -> ${m.players.size}, ${teams().join(' : ')}`);
  check('nobody waits outside', [...m.players.values()].every((p) => p.alive));
  keep.clear();
  await until(() => R.state.phase === 'live', 10000);
  // out: no way back, and one sees with the eyes of the others
  m.applyDamage(of(att), null, 5000, 'torso', 'fall', 0, { ...of(att).move.pos }, false, false);
  await sleep(600);
  const mate = [...m.players.values()].find((p) => p.team === of(att).team && p.alive)!;
  check('out of the round one stays out', !of(att).alive && of(att).respawnAt === Infinity, String(of(att).respawnAt));
  check('and still gets to see the own side', !!att.last!.players.find((p) => p.id === mate.id)?.al, `${att.last!.players.length} players`);
  still = false;
  for (const p of m.players.values()) p.hp = 100;
  R.state.until = m.time + 0.5;
  await until(() => R.state.phase === 'over', 3000);
  check('time runs out for the attackers', R.state.why === 'time' && R.state.winner === 1 - R.state.attack, `${R.state.why}`);
  clearInterval(pump);
  clearInterval(hold);
  await Promise.all([a, b, c].map((p) => p.room.leave()));
} catch (e) {
  check('runs', false, String((e as Error).stack ?? e).split('\n').slice(0, 3).join(' '));
}
console.log(`\n${n - bad}/${n} siege checks over the wire passed`);
process.exit(bad ? 1 : 0);
