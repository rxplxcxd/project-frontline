import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createServer } from 'node:http';
import { PROTOCOL_VERSION } from '@frontline/game-core';
import { FrontlineRoom } from './room.js';

/**
 * PROJECT: FRONTLINE dedicated server.
 *   PORT (default 2567)   – WebSocket + matchmaking + /health
 *   SERVER_NAME           – shown to players
 * Rooms are created per game mode ("frontline" room filtered by mode).
 */
const port = Number(process.env.PORT ?? 2567);
const http = createServer();
const transport = new WebSocketTransport({ server: http });
const server = new Server({ transport });
server.define('frontline', FrontlineRoom).filterBy(['mode', 'map']);
transport.getExpressApp().get('/health', (_req: unknown, res: { set(k: string, v: string): void; json(v: unknown): void }) => {
  res.set('access-control-allow-origin', '*');
  res.json({ ok: true, protocol: PROTOCOL_VERSION, name: process.env.SERVER_NAME ?? 'FRONTLINE dedicated' });
});
await server.listen(port);
console.log(`FRONTLINE server listening on ws://0.0.0.0:${port} (protocol ${PROTOCOL_VERSION})`);
