/**
 * The header's live/offline chip over one WebSocket (WS /api/ping/ws) instead of a fetch every few seconds.
 * One socket stays open; each check sends "ping" and waits for "pong". A closed or silent socket answers false and
 * is opened again on the next check, so a server restart shows offline, then live, with no page reload.
 */
export type SessionStats = { searches: number; learnings: number; since: number };
export type PingSocket = {
  ping: (timeoutMs?: number) => Promise<boolean>;
  /** The header's session counters over the same socket ({"stats":{"since"}} -> {"stats":{...}}); null = no answer. */
  stats: (since: number, timeoutMs?: number) => Promise<SessionStats | null>;
  close: () => void;
};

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
  const statsWaiting = new Set<(s: SessionStats | null) => void>();
  const settle = (data: unknown) => {
    const text = String(data);
    if (!text.startsWith('{')) { for (const done of waiting) done(true); waiting.clear(); return; }
    let stats: SessionStats | null = null;
    try { stats = (JSON.parse(text) as { stats?: SessionStats }).stats ?? null; } catch { /* a bad frame answers null */ }
    for (const done of statsWaiting) done(stats);
    statsWaiting.clear();
  };

  const open = (): Promise<boolean> => {
    if (ws && ws.readyState === Socket.OPEN) return Promise.resolve(true);
    if (opened) return opened;
    opened = new Promise((resolve) => {
      const s = new Socket(url);
      ws = s;
      s.onopen = () => resolve(true);
      s.onmessage = (e) => settle(e.data);
      s.onerror = () => resolve(false);
      s.onclose = () => {
        resolve(false); if (ws === s) ws = null; opened = null;
        for (const done of waiting) done(false); waiting.clear();
        for (const done of statsWaiting) done(null); statsWaiting.clear();
      };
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
    async stats(since, timeoutMs = 5000) {
      const timer = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
      const answer = (async () => {
        if (!(await open()) || !ws) return null;
        const reply = new Promise<SessionStats | null>((resolve) => statsWaiting.add(resolve));
        ws.send(JSON.stringify({ stats: { since } }));
        return reply;
      })();
      return Promise.race([answer, timer]);
    },
    close() { ws?.close(); ws = null; opened = null; },
  };
}
