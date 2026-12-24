/** What the server's room needs of the network library, without a network: see `loopback.ts`. */
type Handler = (client: unknown, msg: unknown) => void;

export class Room {
  roomId = 'loop';
  clients: { sessionId: string; send(type: string, msg: unknown): void }[] = [];
  readonly heard = new Map<string, Handler>();
  simulate: () => void = () => undefined;

  onMessage(type: string, f: Handler): void {
    this.heard.set(type, f);
  }
  setSimulationInterval(f: () => void): void {
    this.simulate = f;
  }
  setMetadata(): Promise<void> {
    return Promise.resolve();
  }
  broadcast(type: string, msg: unknown): void {
    for (const c of this.clients) c.send(type, msg);
  }
  allowReconnection(): void {}
}
