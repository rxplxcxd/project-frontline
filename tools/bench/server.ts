/**
 * What matches with other people cost a server: processor, memory, data. Starts the real server as a process of its own and fills rooms with
 * clients that run, turn and shoot.
 *
 *   npx tsx tools/bench/server.ts [--rooms 1,4] [--people 8] [--secs 20] [--maps blackwater,dead_freight] [--mode tdm]
 *
 * Processor time is read from the kernel for the server alone, so other work on the machine hardly changes it.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Client, type Room } from '@colyseus/sdk';
import { Btn, encodeInput, PROTOCOL_VERSION, type NetWelcome } from '../../packages/game-core/src/index.ts';

const arg = (n: string, d: string) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]!; };
const PORT = 2699, people = +arg('people', '8'), secs = +arg('secs', '20'), maps = arg('maps', 'blackwater,dead_freight').split(','), mode = arg('mode', 'tdm');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
for (const rooms of arg('rooms', '1,4').split(',').map(Number)) {
  const srv = spawn(process.execPath, ['--import', 'tsx', 'apps/game-server/src/index.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  // (utime + stime in hundredths of a second)
  const cpu = () => readFileSync(`/proc/${srv.pid}/stat`, 'utf8').replace(/^.*\) /, '').split(' ').slice(11, 13).reduce((a, b) => a + Number(b), 0) / 100;
  const rss = () => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${srv.pid}/status`, 'utf8'))![1]) / 1024;
  try {
    await sleep(5000);
    let down = 0;
    const all: Room[] = [];
    for (let r = 0; r < rooms; r++) for (let i = 0; i < people; i++) {
      const c = new Client(`ws://127.0.0.1:${PORT}`), o = { mode, map: maps[r % maps.length], name: `P${r}x${i}`, primary: 'kv7', secondary: 'p9', loadouts: {}, protocol: PROTOCOL_VERSION };
      const first = all[r * people], room = first ? await c.joinById('' + first.roomId, o) : await c.create('frontline', o);
      const ws = (room.connection as unknown as { transport: { ws: { addEventListener(t: string, f: (e: { data: ArrayBuffer | string }) => void): void } } }).transport.ws;
      ws.addEventListener('message', (e) => (down += typeof e.data === 'string' ? e.data.length : e.data.byteLength));
      for (const m of ['snap', 'roster', 'pong', 'result']) room.onMessage(m, () => {});
      await new Promise<void>((ok) => { room.onMessage('welcome', (_: NetWelcome) => ok()); room.send('ready', {}); });
      all.push(room);
    }
    let seq = 0;
    const pump = setInterval(() => {
      seq++;
      all.forEach((room, i) => {
        const t = seq / 60 + i * 1.7, data = encodeInput(seq, Math.sin(t * 0.4), 1, t * 0.5, 0, (t % 3 < 0.6 ? Btn.FIRE : 0) | (t % 5 > 3 ? Btn.SPRINT : 0), 0);
        room.send('in', data);
      });
    }, 1000 / 60);
    await sleep(6000);
    const c0 = cpu(), d0 = down, t0 = performance.now();
    await sleep(secs * 1000);
    const t = (performance.now() - t0) / 1000, n = all.length;
    console.log(`${rooms} rooms of ${people} (${mode}): ${(((cpu() - c0) / t) * 100).toFixed(0)} % of one core, ${rss().toFixed(0)} MB; to each player ${((down - d0) / t / n / 1024).toFixed(1)} KB/s; sent out ${(((down - d0) / t) * 3600 / 1e9).toFixed(2)} GB an hour; players still there ${all.filter((r) => r.connection.isOpen).length} of ${n}`);
    clearInterval(pump);
    await Promise.all(all.map((r) => r.leave().catch(() => {})));
  } finally {
    srv.kill();
  }
  await sleep(1000);
}
process.exit(0);
