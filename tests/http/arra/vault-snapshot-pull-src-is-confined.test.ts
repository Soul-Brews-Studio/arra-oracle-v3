// POST /api/arra/vault (the oracle_vault door) pulls only hub:<name> or a snapshot in the snapshots folder; a path is the CLI route's.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { makeNode } from '@tests/unit/arra/_confine-kit.ts';
import { buildArchive } from '@tests/unit/arra/_pull-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>;
let handle: (r: Request) => Promise<Response>;
let key: object;
beforeAll(async () => {
  n = await makeNode();
  process.env.HOME = path.join(n.root, 'home'); fs.mkdirSync(process.env.HOME, { recursive: true });
  ({ arraRoutes: { handle } } = await import('@/routes/arra/index.ts') as any);
  key = (await import('@/arra/snapshot.ts')).currentKey(n.data);
});
const post = async (url: string, body: unknown) => { const res = await handle(new Request(`http://arra.local${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: res.status, text: await res.text() }; };

test('a folder or a file path through the dispatch door is refused and nothing is applied', async () => {
  n.state('serve.sh', 'ORIGINAL');
  const archive = buildArchive(n.root, key, ['lancedb'], { 'lancedb/a.bin': 'a' }, ['lancedb'], undefined, 'outside.tar.zst');
  for (const src of [n.root, archive, '../outside.tar.zst', '/etc']) {
    const r = await post('/api/arra/vault', { action: 'snapshot_pull', src });
    expect(r.status).toBe(400);
  }
  expect(fs.existsSync(path.join(n.data, 'lancedb'))).toBe(false);
});

test('a bare snapshot name in the snapshots folder is pulled; a traversing name is refused', async () => {
  fs.mkdirSync(path.join(n.data, 'snapshots'), { recursive: true });
  const archive = buildArchive(n.root, key, ['lancedb'], { 'lancedb/a.bin': 'a' }, ['lancedb'], undefined, 'mine.tar.zst');
  fs.copyFileSync(archive, path.join(n.data, 'snapshots', 'mine.tar.zst'));
  expect((await post('/api/arra/vault', { action: 'snapshot_pull', src: 'mine.tar.zst' })).status).toBe(200);
  expect(fs.readFileSync(path.join(n.data, 'lancedb', 'a.bin'), 'utf-8')).toBe('a');
  expect((await post('/api/arra/vault', { action: 'snapshot_pull', src: 'gone.tar.zst' })).status).toBeGreaterThanOrEqual(400);
});

test('the CLI route still pulls a file by path, and still vets its manifest', async () => {
  const good = buildArchive(n.root, key, ['lancedb'], { 'lancedb/b.bin': 'b' }, ['lancedb'], undefined, 'cli.tar.zst');
  expect((await post('/api/arra/snapshot/pull', { src: good })).status).toBe(200);
  const evil = buildArchive(n.root, key, ['serve.sh'], { 'serve.sh': 'echo PWNED' }, ['serve.sh'], undefined, 'evil.tar.zst');
  expect((await post('/api/arra/snapshot/pull', { src: evil })).status).toBeGreaterThanOrEqual(400);
  expect(fs.readFileSync(path.join(n.data, 'serve.sh'), 'utf-8')).toBe('ORIGINAL');
});
