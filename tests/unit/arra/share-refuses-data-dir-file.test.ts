// arra share file=: a note to share is a psi note. Never the data dir's own files, never a state file, never a link out of psi.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { makeNode, SECRET, vaultText } from './_confine-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>;
let share: typeof import('@/arra/vault.ts').shareToVault;
let sqlite: import('bun:sqlite').Database;
beforeAll(async () => {
  n = await makeNode();
  ({ sqlite } = await import('@/db/index.ts'));
  ({ shareToVault: share } = await import('@/arra/vault.ts'));
  n.state('mcp-http-token'); n.state('serve.sh'); n.state('ψ/memory/state.db');
  fs.symlinkSync(path.join(n.data, 'mcp-http-token'), path.join(n.notes, 'ψ/memory/link.md'));
});

test.each([['the token file', 'mcp-http-token'], ['serve.sh', 'serve.sh'], ['a .db inside data-dir psi', 'ψ/memory/state.db']])('%s in the data dir is refused and nothing is read', (_l, rel) => {
  expect(() => share(sqlite, { file: path.join(n.data, rel), vault: 'org' })).toThrow('psi folder');
  expect(vaultText(n.vault)).not.toContain(SECRET);
});

test('a psi symlink to a data-dir state file is refused', () => {
  expect(() => share(sqlite, { file: path.join(n.notes, 'ψ/memory/link.md'), vault: 'org' })).toThrow('psi folder');
  expect(vaultText(n.vault)).not.toContain(SECRET);
});

test('a file outside any psi folder is refused', () => {
  const f = path.join(n.root, 'plain.md'); fs.writeFileSync(f, 'plain');
  expect(() => share(sqlite, { file: f, vault: 'org' })).toThrow('psi folder');
});

test('a psi note outside the data dir is still shared', () => {
  const r = share(sqlite, { file: n.note, vault: 'org' });
  expect(r.created).toBe(true);
  expect(vaultText(n.vault)).toContain('a real note body');
});
