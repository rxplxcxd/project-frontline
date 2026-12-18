import { Server, WebSocketTransport } from 'colyseus';
import { createServer } from 'node:http';
import { PROTOCOL_VERSION } from '@frontline/game-core';
import { FrontlineRoom } from './room.js';

/**
 * PROJECT: FRONTLINE dedicated server.
 *   PORT (default 2567)   – WebSocket + health endpoint
 *   SERVER_NAME           – shown to players
 * Rooms are created per game mode ("frontline" room filtered by mode).
 */
const port = Number(process.env.PORT ?? 2567);
const http = createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION, name: process.env.SERVER_NAME ?? 'FRONTLINE dedicated' }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const server = new Server({ transport: new WebSocketTransport({ server: http }) });
server.define('frontline', FrontlineRoom).filterBy(['mode']);
await server.listen(port);
console.log(`FRONTLINE server listening on ws://0.0.0.0:${port} (protocol ${PROTOCOL_VERSION})`);
