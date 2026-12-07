import { route } from '../route.ts';

// The Studio header's live/offline chip over one WebSocket instead of a fetch every few seconds (Nat 2026-12-07:
// "ping is shitty html request"). Each poll was a full HTTP request in the devtools list and could queue behind slow
// requests on the browser's per-host connection limit; a message on an open socket does neither. Send anything, get
// "pong" back; the socket also says "pong" once when it opens. GET /api/ping stays for curl and other clients.
export const PING_SOCKET_PATH = '/api/ping/ws';
type Socket = { send(data: string): unknown };
export const pingSocket = {
  open(ws: Socket) { ws.send('pong'); },
  message(ws: Socket) { ws.send('pong'); },
};

/**
 * The live server upgrades the ping socket at its edge (src/server.ts), before the fetch chain: the chain copies the
 * Request (timeout signal, /api/v1 rewrite), and Bun upgrades only the Request it handed in. True = upgraded.
 */
export function upgradePingSocket(request: Request, server?: { upgrade?(r: Request, options: { data: unknown }): boolean }): boolean {
  if (!server?.upgrade || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return false;
  const path = new URL(request.url).pathname;
  return (path === PING_SOCKET_PATH || path === '/api/v1/ping/ws') && server.upgrade(request, { data: null });
}

export default route('WS /api/ping/ws', (app, path) => app.ws(path, pingSocket));
