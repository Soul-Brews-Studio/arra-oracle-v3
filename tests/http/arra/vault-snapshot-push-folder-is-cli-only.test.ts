// POST /api/arra/vault (the oracle_vault door) pushes a snapshot to a joined hub only; a folder is the CLI's route.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { makeNode } from '@tests/unit/arra/_confine-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>;
let handle: (r: Request) => Promise<Response>;
beforeAll(async () => {
  n = await makeNode();
  n.state('snapshots/ok.tar.zst', 'archive-bytes');
  ({ arraRoutes: { handle } } = await import('@/routes/arra/index.ts') as any);
});
const post = async (url: string, body: unknown) => { const res = await handle(new Request(`http://arra.local${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: res.status, text: await res.text() }; };

test('a folder dest through the dispatch door is refused and writes nothing', async () => {
  const dest = path.join(n.root, 'shelf');
  const r = await post('/api/arra/vault', { action: 'snapshot_push', dest, file: 'ok.tar.zst' });
  expect(r.status).toBe(400);
  expect(fs.existsSync(dest)).toBe(false);
});

test('the CLI route still pushes to a folder', async () => {
  const dest = path.join(n.root, 'shelf2');
  const r = await post('/api/arra/snapshot/push', { dest, file: 'ok.tar.zst' });
  expect(r.status).toBe(200);
  expect(fs.readFileSync(path.join(dest, 'ok.tar.zst'), 'utf-8')).toBe('archive-bytes');
});

test('the CLI route refuses a traversing file and a dest inside the data dir', async () => {
  n.state('mcp-http-token');
  expect((await post('/api/arra/snapshot/push', { dest: path.join(n.root, 'shelf3'), file: '../mcp-http-token' })).status).toBeGreaterThanOrEqual(400);
  expect((await post('/api/arra/snapshot/push', { dest: path.join(n.data, 'psi-x'), file: 'ok.tar.zst' })).status).toBeGreaterThanOrEqual(400);
});
