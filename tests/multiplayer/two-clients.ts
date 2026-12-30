/**
 * Multiplayer integration test: starts the real dedicated server and connects
 * separate network clients (Colyseus SDK, same protocol as the browser client).
 *
 *   npm run test:mp
 *
 * Checks: matchmaking into one room, welcome/roster, bot fill, authoritative movement
 * from inputs, input acks, cross-client events (shots/hits), speed-hack budget,
 * malformed input rejection, ping/pong, entering only with the map loaded, a broken line
 * that is mended, one nobody hung up that is taken over by a new one, leave + bot refill, and on a second server with short matches: the account of
 * the match that everyone gets at its end, also someone whose line was dead just then.
 */
import { spawn } from 'node:child_process';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { Client, type Room } from '@colyseus/sdk';
import { applyMatch, Btn, encodeInput, newProfile, PROTOCOL_VERSION, type NetResult, type NetRoster, type NetSnapshot, type NetWelcome } from '../../packages/game-core/src/index.ts';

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

async function join(name: string, extra: Record<string, unknown> = {}, url = URL): Promise<Peer> {
  const c = new Client(url);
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

/** Starts the real server as its own process and waits until it listens. */
async function serve(port: number, env: Record<string, string> = {}): Promise<{ stop: () => void; log: () => string }> {
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/game-server/src/index.ts'], { env: { ...process.env, PORT: String(port), SERVER_NAME: 'mp-test', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 100 && !log.includes('listening'); i++) await sleep(200);
  return { stop: () => void server.kill('SIGTERM'), log: () => log };
}

/** A match of 14 seconds: what each player gets at its end, and that it can be booked once only. */
async function theEnd(): Promise<void> {
  const url = `ws://127.0.0.1:${PORT + 1}`, server = await serve(PORT + 1, { MATCH_SECONDS: '14' });
  try {
    const listen = (p: Peer) => {
      const got: { r: NetResult; at: number }[] = [], welcomes: { w: NetWelcome; at: number }[] = [];
      p.room.onMessage('result', (r: NetResult) => got.push({ r, at: Date.now() }));
      p.room.onMessage('welcome', (w: NetWelcome) => welcomes.push({ w, at: Date.now() }));
      return { got, welcomes };
    };
    const a = await join('Alpha', {}, url), b = await join('Bravo', {}, url), la = listen(a), lb = listen(b);
    for (let i = 0; i < 40 && !(me(a)?.al && me(b)?.al); i++) await sleep(100);
    // Bravo's line dies shortly before the end and comes back a while after it
    const left = () => a.roster?.timeLeft ?? 99;
    while (left() > 2.5) await sleep(50);
    let back = 0;
    Object.assign(b.room.reconnection, { minDelay: 4000, delay: 4000, maxDelay: 4000 });
    b.room.onReconnect(() => {
      back = Date.now();
      b.room.send('ready', {});
    });
    void b.room.leave(false).catch(() => {});
    for (let i = 0; i < 100 && !la.got.length; i++) await sleep(50);
    const ended = Date.now(), ra = la.got[0]?.r, deaf = lb.got.length;
    await sleep(300);
    const row = (id: string) => a.roster?.players.find((p) => p.id === id);
    const mine = row(a.welcome.you);
    const agrees = (r: NetResult | undefined, x: typeof mine): boolean => !!r && !!x && r.stats.kills === x.kills && r.stats.deaths === x.deaths && r.stats.score === x.score && Math.round(r.stats.damage) === x.dmg;
    const by = ra?.stats.xpBy, whole = by ? by.combat + by.medals + by.finish + by.win : -1;
    check("at the end everyone gets the server's account of the match", la.got.length === 1 && !!a.roster?.ended && agrees(ra, mine) && by!.finish > 0 && whole === ra!.stats.xp && ra!.duration > 5 && ra!.duration <= 15, ra ? `${ra.outcome}, place ${ra.place}, ${ra.stats.xp} XP (${JSON.stringify(by)}), ${ra.duration.toFixed(1)} s` : 'nothing came');
    const winner = a.roster?.winner ?? -9;
    check('who won is the same for both sides', !!ra && ra.outcome === (winner < 0 ? 'draw' : winner === mine?.team ? 'win' : 'loss'), `winner ${winner}, team ${mine?.team}, ${ra?.outcome}`);
    for (let i = 0; i < 160 && !(back && lb.got.length); i++) await sleep(50);
    const rb = lb.got[0]?.r;
    check('someone whose line was dead at the end gets it when it is back', deaf === 0 && back > ended && agrees(rb, row(b.welcome.you)) && rb!.id === `${b.room.roomId}.${b.welcome.seed}.${b.welcome.you}`, `back ${back ? ((back - ended) / 1000).toFixed(1) : '–'} s after the end, ${rb ? `${rb.outcome}, ${rb.stats.xp} XP` : 'nothing came'}`);

    // both ask again, as after another break: the same account, and the profile takes it once
    a.room.send('ready', {});
    await sleep(400);
    const p = newProfile('Alpha'), book = (r: NetResult) => applyMatch(p, { id: r.id, mode: 'tdm', map: a.welcome.map, operation: a.welcome.operation, faction: 'pmpd', outcome: r.outcome, stats: r.stats, duration: r.duration, place: r.place });
    const first = book(la.got[0]!.r), xp = p.totalXp, again = la.got[1] ? book(la.got[1].r) : undefined;
    check('the same match cannot be booked twice', !!first && la.got.length === 2 && la.got[1]!.r.id === la.got[0]!.r.id && again === null && p.totalXp === xp && xp === first.xpGained, `${xp} XP once`);

    // the next match on the same server is another one
    const seeds = () => la.welcomes[la.welcomes.length - 1]?.w.seed;
    // the server says it in two messages, one right after the other: the new welcome and the new list of players
    const fresh = () => seeds() !== undefined && seeds() !== a.welcome.seed && !!a.roster && !a.roster.ended;
    for (let i = 0; i < 300 && !fresh(); i++) await sleep(50);
    check('a new match follows on the same server', fresh(), `${((Date.now() - ended) / 1000).toFixed(1)} s after the end`);
    await a.room.leave(true);
    await b.room.leave(true);
  } finally {
    server.stop();
  }
}

function me(p: Peer) {
  const s = p.snaps[p.snaps.length - 1];
  return s?.players.find((x) => x.id === p.welcome.you);
}

async function main(): Promise<void> {
  const server = await serve(PORT);
  try {
    const log = server.log();
    check('server starts', log.includes('listening'), log.split('\n').find((l) => l.includes('listening')) ?? log.slice(-300));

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

    // A walks for 2 s, half a second each forward, right, back and left, so a wall next
    // to the spawn cannot pin it (spawns on the ship sit 1–3 m from bulkheads, which
    // made a straight walk stop after ~1 m on slow CI runners); B holds fire. Movement is measured as the path the server
    // reported while A was alive; a step over 2 m between snapshots is a respawn
    // teleport, not movement, and is left out.
    const start = me(a)!;
    const yaw = start.yaw;
    const t0 = Date.now();
    const firstAck = start.ack;
    const snap0 = a.snaps.length;
    while (Date.now() - t0 < 2000) {
      const phase = Math.min(3, Math.floor((Date.now() - t0) / 500));
      const [f, r] = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[phase]!;
      a.room.send('in', [encodeInput(++a.seq, f, r, yaw, 0, 0, 0)]);
      b.room.send('in', [encodeInput(++b.seq, 0, 0, me(b)?.yaw ?? 0, 0, Btn.FIRE, 0)]);
      await sleep(1000 / 60);
    }
    await sleep(300);
    const end = me(a)!;
    let moved = 0;
    let deaths = 0;
    let prev: { x: number; z: number; al: boolean } | undefined;
    for (const s of a.snaps.slice(snap0)) {
      const p = s.players.find((x) => x.id === a.welcome.you);
      if (!p) continue;
      if (prev && prev.al && !p.al) deaths++;
      if (prev && prev.al && p.al) {
        const step = Math.hypot(p.x - prev.x, p.z - prev.z);
        if (step < 2) moved += step;
      }
      prev = p;
    }
    check('server moves player from inputs', moved > 2 && moved < 16, `path ${moved.toFixed(2)} m in 2 s, straight-line ${Math.hypot(end.x - start.x, end.z - start.z).toFixed(2)} m, deaths ${deaths}`);
    check('input sequence acknowledged', end.ack > firstAck && end.ack <= a.seq, `ack ${firstAck} → ${end.ack} (sent ${a.seq})`);
    const bShotsSeenByA = a.snaps.flatMap((s) => s.ev).filter((e) => e.t === 'shot' && e.id === b.welcome.you).length;
    check("other client's shots replicate as events", bShotsSeenByA > 0, `${bShotsSeenByA} shot events from Bravo seen by Alpha`);
    // relevance culling: over the run some snapshots must withhold players (8 in the room,
    // most of them out of sight on a 140 m ship), and own shot events are never echoed back
    const sizes = a.snaps.map((s) => s.players.length);
    const inRoom = a.roster?.players.length ?? 8;
    const withheld = sizes.filter((n) => n < inRoom).length;
    check('snapshots withhold out-of-sight players', withheld > 0 && Math.min(...sizes) >= 1, `${withheld}/${sizes.length} snapshots culled; players per snapshot ${Math.min(...sizes)}–${Math.max(...sizes)} of ${inRoom}`);
    const told = a.snaps.flatMap((s) => s.players.filter((p) => p.al)), own = told.filter((p) => p.id === a.welcome.you && p.bd);
    check('how out of breath, afraid and cold somebody is, is told to that player only', own.length > 10 && own.every((p) => p.bd!.length === 3 && p.bd!.every((v) => Number.isInteger(v) && v >= 0 && v <= 200)) && !told.some((p) => p.id !== a.welcome.you && p.bd), `${own.length} times, last ${JSON.stringify(own.at(-1)?.bd)}`);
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
    check('speed-hack burst is rate limited', hackMove < 4, `moved ${hackMove.toFixed(2)} m after 600-frame burst (≤ 30 frames accepted: the half second a bad line may hold back)`);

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

    // a device that is still building the map: in the room, but not in the match
    const slow = await new Client(URL).joinOrCreate('frontline', { mode: 'tdm', name: 'Slow', protocol: PROTOCOL_VERSION });
    const got: NetSnapshot[] = [];
    slow.onMessage('snap', (m: NetSnapshot) => got.push(m));
    slow.onMessage('roster', () => {});
    slow.onMessage('welcome', () => {});
    const where = await new Promise<{ map: string }>((res) => {
      slow.onMessage('where', res);
      slow.send('where', {});
    });
    await sleep(900);
    const before = got.length;
    slow.send('ready', {});
    const alive = () => got[got.length - 1]?.players.find((p) => p.id === slow.sessionId)?.al;
    for (let i = 0; i < 30 && !alive(); i++) await sleep(100);
    check('a player enters the match only once the map is loaded', where.map === a.welcome.map && before === 0 && !!alive(), `${where.map}: ${before} snapshots before, ${got.length} after`);
    await slow.leave(true);

    // the line breaks without a goodbye (phone changing networks): same player, same place
    const backs: number[] = [];
    a.room.onReconnect(() => {
      backs.push(Date.now());
      a.room.send('ready', {});
    });
    const was = me(a)!, score = a.roster?.players.find((p) => p.id === a.welcome.you)?.score ?? 0, broke = Date.now();
    void a.room.leave(false).catch(() => {});
    for (let i = 0; i < 80 && !backs.length; i++) await sleep(100);
    const n0 = a.snaps.length;
    await sleep(800);
    a.room.send('in', [encodeInput(++a.seq, 0, 0, was.yaw, 0, 0, 0)]);
    await sleep(400);
    const now = me(a), left = b.roster?.players.filter((p) => !p.bot).length ?? 0;
    check('a broken line is mended: same player, same place', backs.length === 1 && a.snaps.length > n0 + 5 && now?.ack === a.seq && left >= 2 && (b.roster?.players.find((p) => p.id === a.welcome.you)?.score ?? -1) >= score, `back after ${backs.length ? backs[0]! - broke : '–'} ms, ${a.snaps.length - n0} snapshots since, ${left} humans in the room`);

    // nobody hung up the old line (from Wi-Fi to mobile data) when the same player knocks over a new one: in at once, not only when the server's
    // pings have run out
    const ends: Socket[] = [];
    const relay = createServer((s) => {
      const t = connect(PORT, '127.0.0.1');
      ends.push(s.on('error', () => {}), t.on('error', () => {}));
      s.pipe(t).pipe(s);
    }).listen(0, '127.0.0.1');
    await new Promise((ok) => relay.once('listening', ok));
    const d = await join('Dora', {}, `ws://127.0.0.1:${(relay.address() as AddressInfo).port}`);
    await sleep(1300);
    const people = () => a.roster?.players.filter((p) => !p.bot).length ?? 0, had = people();
    d.room.reconnection.enabled = false;
    for (const s of ends) s.unpipe().pause(); // nothing gets through any more, either way, and neither end hears of it
    // the address the library itself uses for a line of its own accord, only that this one leads past the relay
    const door = new globalThis.URL((d.room.connection.transport as unknown as { ws: WebSocket }).ws.url);
    door.port = String(PORT);
    door.search = String(new URLSearchParams({ sessionId: d.room.sessionId, reconnectionToken: d.room.reconnectionToken.split(':')[1]!, skipHandshake: 'true' }));
    const knocked = Date.now(), anew = new WebSocket(door);
    let took = -1;
    anew.onmessage = () => (took = took < 0 ? Date.now() - knocked : took);
    for (let i = 0; i < 50 && took < 0; i++) await sleep(100);
    await sleep(1300);
    check('a new line takes over from one nobody hung up, at once and in the same place', took >= 0 && took < 2000 && people() === had, `${took} ms, humans ${had} -> ${people()}`);
    anew.close(4000);
    await sleep(300);
    for (const s of ends) s.destroy();
    relay.close();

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
    await theEnd();
  } catch (e) {
    check('unexpected error', false, e instanceof Error ? e.stack ?? e.message : String(e));
  } finally {
    server.stop();
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} multiplayer checks passed`);
  process.exit(failed ? 1 : 0);
}

void main();
