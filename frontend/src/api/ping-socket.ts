/**
 * The header's live/offline chip over one WebSocket (WS /api/ping/ws) instead of a fetch every few seconds.
 * One socket stays open; each check sends "ping" and waits for "pong". A closed or silent socket answers false and
 * is opened again on the next check, so a server restart shows offline, then live, with no page reload.
 */
export type PingSocket = { ping: (timeoutMs?: number) => Promise<boolean>; close: () => void };

/** ws(s)://… for an API base that is relative (`/api`) or absolute (`https://host:47778/api`). */
export function pingSocketUrl(apiBase: string, origin: string): string {
  const url = new URL(`${apiBase}/ping/ws`, origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export function createPingSocket(url: string, Socket: typeof WebSocket = WebSocket): PingSocket {
  let ws: WebSocket | null = null;
  let opened: Promise<boolean> | null = null;
  const waiting = new Set<(ok: boolean) => void>();

  const open = (): Promise<boolean> => {
    if (ws && ws.readyState === Socket.OPEN) return Promise.resolve(true);
    if (opened) return opened;
    opened = new Promise((resolve) => {
      const s = new Socket(url);
      ws = s;
      s.onopen = () => resolve(true);
      s.onmessage = () => { for (const done of waiting) done(true); waiting.clear(); };
      s.onerror = () => resolve(false);
      s.onclose = () => { resolve(false); if (ws === s) ws = null; opened = null; for (const done of waiting) done(false); waiting.clear(); };
    });
    return opened;
  };

  return {
    async ping(timeoutMs = 2000) {
      const timer = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
      const answer = (async () => {
        if (!(await open()) || !ws) return false;
        const pong = new Promise<boolean>((resolve) => waiting.add(resolve));
        ws.send('ping');
        return pong;
      })();
      return Promise.race([answer, timer]);
    },
    close() { ws?.close(); ws = null; opened = null; },
  };
}
