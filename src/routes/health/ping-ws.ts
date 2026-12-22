import { route } from '../route.ts';

// The Studio header's live/offline chip over one WebSocket instead of a fetch every few seconds (Nat 2026-12-07:
// "ping is shitty html request"). Each poll was a full HTTP request in the devtools list and could queue behind slow
// requests on the browser's per-host connection limit; a message on an open socket does neither. Send anything, get
// "pong" back; the socket also says "pong" once when it opens. GET /api/ping stays for curl and other clients.
// The header's session counters ride the same socket (Nat: "ping + stat go ws"): send {"stats":{"since":<ms>}},
// get {"stats":{searches,learnings,since}} back, computed by the GET /api/session/stats route itself, in-process.
export const PING_SOCKET_PATH = '/api/ping/ws';
type Socket = { send(data: string): unknown };
type Handle = { handle(request: Request): Promise<Response> };
let statsRoute: Handle | null = null;

async function sessionStats(since: unknown): Promise<string> {
  statsRoute ??= (await import('../dashboard/session-stats.ts')).default as unknown as Handle;
  const qs = typeof since === 'number' && Number.isFinite(since) ? `?since=${Math.floor(since)}` : '';
  const res = await statsRoute.handle(new Request(`http://arra.local/api/session/stats${qs}`));
  return JSON.stringify(res.ok ? { stats: await res.json() } : { error: `session stats: HTTP ${res.status}` });
}

export const pingSocket = {
  open(ws: Socket) { ws.send('pong'); },
  // Elysia hands a JSON frame over already parsed; Bun.serve (the live server's edge) hands the raw text
  async message(ws: Socket, message: unknown) {
    const raw = message instanceof Uint8Array || message instanceof ArrayBuffer ? new TextDecoder().decode(message) : message;
    if (typeof raw === 'string' && !raw.startsWith('{')) { ws.send('pong'); return; }
    if (raw === null || (typeof raw !== 'string' && typeof raw !== 'object')) { ws.send('pong'); return; }
    try {
      const body = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { stats?: { since?: unknown } };
      ws.send(body.stats ? await sessionStats(body.stats.since) : JSON.stringify({ error: 'unknown request' }));
    } catch (err) {
      ws.send(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  },
};

/**
 * The live server upgrades the ping socket at its edge (src/server.ts), before the fetch chain: the chain copies the
 * Request (timeout signal, /api/v1 rewrite), and Bun upgrades only the Request it handed in. True = upgraded.
 * A request URL that does not parse (no usable Host) is not upgraded: the chain answers it 400.
 */
export function upgradePingSocket(request: Request, server?: { upgrade?(r: Request, options: { data: unknown }): boolean }): boolean {
  if (!server?.upgrade || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return false;
  let path: string;
  try { path = new URL(request.url).pathname; } catch { return false; }
  return (path === PING_SOCKET_PATH || path === '/api/v1/ping/ws') && server.upgrade(request, { data: null });
}

export default route('WS /api/ping/ws', (app, path) => app.ws(path, pingSocket));
