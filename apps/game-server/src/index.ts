import { matchMaker, Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createServer } from 'node:http';
import { PROTOCOL_VERSION } from '@frontline/game-core';
import { FrontlineRoom } from './room.js';

/**
 * PROJECT: FRONTLINE dedicated server.
 *   PORT (default 2567)   – WebSocket + matchmaking + /health (with the number of matches and players)
 *   SERVER_NAME           – shown to players
 *   MATCH_SECONDS         – length of a match, if it is to differ from what the mode says (tests, private servers)
 * Rooms are created per game mode ("frontline" room filtered by mode).
 */
const port = Number(process.env.PORT ?? 2567);
const http = createServer();
// A browser that builds the map or its shaders reads nothing for some seconds, pings included:
// a line counts as dead after 20 to 24 seconds, not after 6 to 9 (the default).
const transport = new WebSocketTransport({ server: http, pingInterval: 4000, pingMaxRetries: 5 });
const server = new Server({ transport });
server.define('frontline', FrontlineRoom).filterBy(['mode', 'map']);
transport.getExpressApp().get('/health', async (_req: unknown, res: { set(k: string, v: string): void; json(v: unknown): void }) => {
  const rooms = await matchMaker.query({}).catch(() => []);
  res.set('access-control-allow-origin', '*');
  res.json({ ok: true, protocol: PROTOCOL_VERSION, name: process.env.SERVER_NAME ?? 'FRONTLINE dedicated', matches: rooms.length, players: rooms.reduce((n, r) => n + r.clients, 0) });
});
await server.listen(port);
console.log(`FRONTLINE server listening on ws://0.0.0.0:${port} (protocol ${PROTOCOL_VERSION})`);
