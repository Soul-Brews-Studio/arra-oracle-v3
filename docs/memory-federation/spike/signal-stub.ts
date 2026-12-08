// Local stand-in for the planned Cloudflare Worker: rooms by pairing code, relays offer/answer only.
// Same guards the Worker will have: signed code shape, 4 KB messages, 2 peers per room, 10 min room life.
const MAX_MSG = 4096, MAX_PEERS = 2, ROOM_MS = 10 * 60_000;
const rooms = new Map<string, { peers: Set<any>; born: number }>();
const port = Number(process.env.SIG_PORT ?? 47870);
Bun.serve({
  port, hostname: '127.0.0.1',
  fetch(req, server) {
    const code = new URL(req.url).pathname.split('/join/')[1] ?? '';
    if (!/^[a-z]+(-[a-z]+){5}$/.test(code)) return new Response('bad code', { status: 400 }); // reject before any room exists
    return server.upgrade(req, { data: { code } }) ? undefined : new Response('upgrade failed', { status: 400 });
  },
  websocket: {
    open(ws) {
      const { code } = ws.data as { code: string };
      const room = rooms.get(code) ?? { peers: new Set(), born: Date.now() };
      if (room.peers.size >= MAX_PEERS || Date.now() - room.born > ROOM_MS) { ws.close(4001, 'room full or expired'); return; }
      room.peers.add(ws); rooms.set(code, room);
      if (room.peers.size === 2) for (const p of room.peers) p.send(JSON.stringify({ type: 'ready', initiator: p === ws }));
    },
    message(ws, msg) {
      if (String(msg).length > MAX_MSG) { ws.close(4002, 'too big'); return; }
      const room = rooms.get((ws.data as { code: string }).code);
      for (const p of room?.peers ?? []) if (p !== ws) p.send(msg);
    },
    close(ws) {
      const code = (ws.data as { code: string }).code; const room = rooms.get(code);
      room?.peers.delete(ws); if (room && room.peers.size === 0) rooms.delete(code);
    },
  },
});
console.log(`signal stub on 127.0.0.1:${port}`);
