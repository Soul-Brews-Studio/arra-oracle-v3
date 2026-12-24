// snapshot push dest=: an absolute folder that is not this node's own data, code, served frontend, home state or a system folder.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { makeNode } from './_confine-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>;
let snap: typeof import('@/arra/snapshot.ts');
let home = '';
beforeAll(async () => {
  n = await makeNode();
  home = path.join(n.root, 'home'); process.env.HOME = home; // a stand-in home: the real one is never written
  snap = await import('@/arra/snapshot.ts');
  n.state('snapshots/ok.tar.zst', 'archive-bytes');
  process.env.ORACLE_FRONTEND_DIST = path.join(n.root, 'dist');
  fs.mkdirSync(process.env.ORACLE_FRONTEND_DIST);
});

test.each([
  ['a relative folder', () => 'shelf'],
  ['the data dir', () => n.data],
  ['a new folder inside the data dir', () => path.join(n.data, 'ψ/memory/new')],
  ['a symlink to the data dir', () => { const l = path.join(n.root, 'ln'); fs.symlinkSync(n.data, l); return path.join(l, 'x'); }],
  ['the served frontend build', () => path.join(n.root, 'dist')],
  ['/etc', () => '/etc/arra-x'],
  ['/usr', () => '/usr/local/arra-x'],
  ['~/.ssh', () => path.join(home, '.ssh/arra-x')],
  ['~/.config', () => path.join(home, '.config/arra-x')],
])('%s is refused', (_l, dest) => {
  const d = dest();
  expect(() => snap.pushSnapshotToDir(d, 'ok.tar.zst')).toThrow();
  expect(fs.existsSync(path.join(d, 'ok.tar.zst'))).toBe(false);
});

test('an absolute folder elsewhere, new or existing, is fine', () => {
  expect(fs.readFileSync(snap.pushSnapshotToDir(path.join(n.root, 'shelf/new'), 'ok.tar.zst').to, 'utf-8')).toBe('archive-bytes');
});
