// snapshot push file=: a bare *.tar.zst name that lives in the snapshots folder; no traversal, no other file, no link out.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { makeNode, SECRET } from './_confine-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>;
let snap: typeof import('@/arra/snapshot.ts');
let dest: string;
beforeAll(async () => {
  n = await makeNode();
  snap = await import('@/arra/snapshot.ts');
  n.state('mcp-http-token');
  n.state('snapshots/ok.tar.zst', 'archive-bytes');
  fs.symlinkSync(path.join(n.data, 'mcp-http-token'), path.join(n.data, 'snapshots/link.tar.zst'));
  n.state('snapshots/plain.txt');
  dest = path.join(n.root, 'shelf');
});

test.each([['a ../ traversal to the token', '../mcp-http-token'], ['an absolute path', '/etc/hosts'], ['a nested name', 'sub/ok.tar.zst'],
  ['a non-archive name in the folder', 'plain.txt'], ['a symlink named like an archive that lands outside the folder', 'link.tar.zst'], ['a missing archive', 'nope.tar.zst']])('%s is refused and nothing is copied', (_l, file) => {
  expect(() => snap.pushSnapshotToDir(dest, file)).toThrow();
  expect(fs.existsSync(dest) ? fs.readdirSync(dest) : []).toEqual([]);
});

test('hub push refuses the same names before any request', async () => {
  const { pushSnapshotToHub } = await import('@/arra/hub-client.ts');
  await expect(pushSnapshotToHub('nohub', '../mcp-http-token')).rejects.toThrow('.tar.zst');
  await expect(pushSnapshotToHub('nohub', 'link.tar.zst')).rejects.toThrow();
});

test('the named archive is copied; the secret is not', () => {
  const r = snap.pushSnapshotToDir(dest, 'ok.tar.zst');
  expect(fs.readFileSync(r.to, 'utf-8')).toBe('archive-bytes');
  expect(fs.readdirSync(dest).join()).not.toContain('token');
  expect(SECRET).toBeTruthy();
});
