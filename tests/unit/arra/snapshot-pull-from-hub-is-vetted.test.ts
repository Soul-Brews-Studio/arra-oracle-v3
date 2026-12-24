// A hub that serves a crafted archive cannot replace data-dir files: the pull from hub:<name> runs the same checks.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { buildArchive, makePullNode, names, setup } from './_pull-kit.ts';

const n = makePullNode();
let server: ReturnType<typeof Bun.serve>;
let archive = '';
let s: Awaited<ReturnType<typeof setup>>;
beforeAll(async () => {
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response(Bun.file(archive)) });
  s = await setup(n.dir);
  const { writeHubs } = await import('@/arra/state.ts');
  writeHubs([{ name: 'h', url: `http://127.0.0.1:${server.port}`, nodeId: 'n', token: 't', joinedAt: '', expiresAt: null, lastSyncSha: 'abcdef1234567890' }], n.dir);
});
afterAll(() => server.stop(true));

test('a hub archive whose manifest names serve.sh is refused and replaces nothing', async () => {
  const { pullSnapshotFromHub } = await import('@/arra/hub-client.ts');
  fs.writeFileSync(path.join(n.dir, 'serve.sh'), 'ORIGINAL');
  archive = buildArchive(n.root, s.key, ['serve.sh'], { 'serve.sh': 'echo PWNED' }, ['serve.sh']);
  const before = names(n.dir).filter((f) => f !== 'snapshots');
  await expect(pullSnapshotFromHub('hub:h', n.dir)).rejects.toThrow(/snapshot refused/);
  expect(fs.readFileSync(path.join(n.dir, 'serve.sh'), 'utf-8')).toBe('ORIGINAL');
  expect(names(n.dir).filter((f) => f !== 'snapshots')).toEqual(before);
});

test('a clean hub archive is applied', async () => {
  const { pullSnapshotFromHub } = await import('@/arra/hub-client.ts');
  archive = buildArchive(n.root, s.key, ['vectors.db'], { 'vectors.db': 'v' }, ['vectors.db']);
  const r = await pullSnapshotFromHub('hub:h', n.dir);
  expect(r.matched).toBe(true);
  expect(fs.readFileSync(path.join(n.dir, 'vectors.db'), 'utf-8')).toBe('v');
});
