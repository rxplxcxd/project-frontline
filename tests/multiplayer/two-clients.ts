/**
 * Multiplayer integration test: starts the real dedicated server and connects
 * separate network clients (Colyseus SDK, same protocol as the browser client).
 *
 *   npm run test:mp
 *
 * Checks: matchmaking into one room, welcome/roster, bot fill, authoritative movement
 * from inputs, input acks, cross-client events (shots/hits), speed-hack budget,
 * malformed input rejection, ping/pong, leave + bot refill.
 */
import { spawn } from 'node:child_process';
import { Client, type Room } from '@colyseus/sdk';
import { Btn, encodeInput, PROTOCOL_VERSION, type NetRoster, type NetSnapshot, type NetWelcome } from '../../packages/game-core/src/index.ts';

const PORT = 2599;
const URL = `ws://127.0.0.1:${PORT}`;
const results: { name: string; ok: boolean; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Peer {
  name: string;
  room: Room;
  welcome: NetWelcome;
  roster: NetRoster | null;
  snaps: NetSnapshot[];
  pong: number;
  seq: number;
}

async function join(name: string, extra: Record<string, unknown> = {}): Promise<Peer> {
  const c = new Client(URL);
  const room = await c.joinOrCreate('frontline', { mode: 'tdm', name, primary: 'kv7', secondary: 'p9', loadouts: { kv7: { optic: 'reddot', muzzle: 'not-a-real-attachment' } }, protocol: PROTOCOL_VERSION, ...extra });
  const peer = { name, room, roster: null, snaps: [], pong: 0, seq: 0 } as unknown as Peer;
  room.onMessage('snap', (s: NetSnapshot) => peer.snaps.push(s));
  room.onMessage('roster', (r: NetRoster) => (peer.roster = r));
  room.onMessage('pong', () => (peer.pong += 1));
  peer.welcome = await new Promise<NetWelcome>((res, rej) => {
    const t = setTimeout(() => rej(new Error('no welcome')), 5000);
    room.onMessage('welcome', (w: NetWelcome) => {
      clearTimeout(t);
      res(w);
    });
    room.send('ready', {});
  });
  return peer;
}

function me(p: Peer) {
  const s = p.snaps[p.snaps.length - 1];
  return s?.players.find((x) => x.id === p.welcome.you);
}

async function main(): Promise<void> {
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/game-server/src/index.ts'], { env: { ...process.env, PORT: String(PORT), SERVER_NAME: 'mp-test' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = '';
  server.stdout.on('data', (d) => (serverLog += d));
  server.stderr.on('data', (d) => (serverLog += d));
  try {
    for (let i = 0; i < 100 && !serverLog.includes('listening'); i++) await sleep(200);
    check('server starts', serverLog.includes('listening'), serverLog.split('\n').find((l) => l.includes('listening')) ?? serverLog.slice(-300));

    const a = await join('Alpha');
    const b = await join('Bravo');
    check('both clients matched into one room', a.room.roomId === b.room.roomId, a.room.roomId);
    check('welcome carries protocol + identity', a.welcome.protocol === PROTOCOL_VERSION && !!a.welcome.you && a.welcome.you !== b.welcome.you, `${a.welcome.you} / ${b.welcome.you}`);
    await sleep(600);
    const humans = a.roster?.players.filter((p) => !p.bot).length ?? 0;
    const total = a.roster?.players.length ?? 0;
    check('roster: 2 humans + bot fill to 8', humans === 2 && total === 8, `humans=${humans} total=${total}`);

    // wait until both are alive on the server
    for (let i = 0; i < 40 && !(me(a)?.al && me(b)?.al); i++) await sleep(100);
    check('both players spawned (server authority)', !!me(a)?.al && !!me(b)?.al);

    // A walks forward for 2 s, B holds fire
    const start = me(a)!;
    const yaw = start.yaw;
    const t0 = Date.now();
    let firstAck = me(a)!.ack;
    while (Date.now() - t0 < 2000) {
      a.room.send('in', [encodeInput(++a.seq, 1, 0, yaw, 0, 0, 0)]);
      b.room.send('in', [encodeInput(++b.seq, 0, 0, me(b)?.yaw ?? 0, 0, Btn.FIRE, 0)]);
      await sleep(1000 / 60);
    }
    await sleep(300);
    const end = me(a)!;
    const moved = Math.hypot(end.x - start.x, end.z - start.z);
    check('server moves player from inputs', moved > 2 && moved < 16, `moved ${moved.toFixed(2)} m in 2 s`);
    check('input sequence acknowledged', end.ack > firstAck && end.ack <= a.seq, `ack ${firstAck} → ${end.ack} (sent ${a.seq})`);
    const bShotsSeenByA = a.snaps.flatMap((s) => s.ev).filter((e) => e.t === 'shot' && e.id === b.welcome.you).length;
    check("other client's shots replicate as events", bShotsSeenByA > 0, `${bShotsSeenByA} shot events from Bravo seen by Alpha`);
    // relevance culling: over the run some snapshots must withhold players (8 in the room,
    // most of them out of sight on a 140 m ship), and own shot events are never echoed back
    const sizes = a.snaps.map((s) => s.players.length);
    const inRoom = a.roster?.players.length ?? 8;
    const withheld = sizes.filter((n) => n < inRoom).length;
    check('snapshots withhold out-of-sight players', withheld > 0 && Math.min(...sizes) >= 1, `${withheld}/${sizes.length} snapshots culled; players per snapshot ${Math.min(...sizes)}–${Math.max(...sizes)} of ${inRoom}`);
    const ownEcho = a.snaps.flatMap((s) => s.ev).filter((e) => e.t === 'shot' && e.id === a.welcome.you).length;
    check('own shots are not echoed (predicted locally)', ownEcho === 0, `${ownEcho}`);
    const snapRate = a.snaps.filter((s) => s.t > a.snaps[a.snaps.length - 1]!.t - 2).length / 2;
    check('snapshot rate ≈ 20 Hz', snapRate >= 15 && snapRate <= 25, `${snapRate.toFixed(1)} /s`);

    // speed hack: dump 600 future inputs at once – server must not fast-forward
    const s0 = me(a)!;
    const burst = [];
    for (let i = 0; i < 600; i++) burst.push(encodeInput(++a.seq, 1, 0, yaw + Math.PI, 0, Btn.SPRINT, 0));
    for (let i = 0; i < burst.length; i += 8) a.room.send('in', burst.slice(i, i + 8));
    await sleep(1000);
    const s1 = me(a)!;
    const hackMove = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    check('speed-hack burst is rate limited', hackMove < 3, `moved ${hackMove.toFixed(2)} m after 600-frame burst (≤ 12 frames accepted)`);

    // malformed input must be ignored, server keeps running
    a.room.send('in', [{ s: 'x' }, null, { s: 1e12, f: 1e9, r: -1e9, y: NaN, p: 1e9, b: 255, w: 7 }, 'garbage']);
    a.room.send('loadout', { primary: '../../etc/passwd', secondary: 42, loadouts: 'nope' });
    await sleep(500);
    const still = a.snaps[a.snaps.length - 1]!.t;
    await sleep(400);
    check('malformed messages ignored, simulation continues', a.snaps[a.snaps.length - 1]!.t > still);

    a.room.send('ping', Date.now());
    await sleep(300);
    check('ping/pong', a.pong > 0);

    // name sanitising
    const c = await join('<script>alert(1)</script>Charlie-With-A-Very-Long-Name');
    await sleep(500);
    const cName = a.roster?.players.find((p) => p.id === c.welcome.you)?.name ?? '';
    check('display names sanitised server-side', !/[<>()]/.test(cName) && cName.length <= 16, JSON.stringify(cName));

    // protocol mismatch is refused
    let refused = false;
    try {
      await new Client(URL).joinOrCreate('frontline', { mode: 'tdm', name: 'Old', protocol: 0 });
    } catch {
      refused = true;
    }
    check('outdated protocol refused', refused);

    await b.room.leave(true);
    await c.room.leave(true);
    await sleep(1300);
    const after = a.roster?.players ?? [];
    check('leave: humans removed, bots refill', after.filter((p) => !p.bot).length === 1 && after.length === 8, `humans=${after.filter((p) => !p.bot).length} total=${after.length}`);
    await a.room.leave(true);
  } catch (e) {
    check('unexpected error', false, e instanceof Error ? e.stack ?? e.message : String(e));
  } finally {
    server.kill('SIGTERM');
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} multiplayer checks passed`);
  process.exit(failed ? 1 : 0);
}

void main();
