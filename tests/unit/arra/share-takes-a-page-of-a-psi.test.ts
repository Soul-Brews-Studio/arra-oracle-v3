// arra share file=: the note is the file at the place itself, and that place lies in a ψ. A link among the notes that leads to a page of another ψ of the owner is that page; one that
// leads to a file which lies in no ψ is no note, and nothing of it reaches the vault.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { makeNode, vaultText } from './_confine-kit.ts';

let n: Awaited<ReturnType<typeof makeNode>>, share: typeof import('@/arra/vault.ts').shareToVault, sqlite: import('bun:sqlite').Database;
beforeAll(async () => {
  n = await makeNode();
  ({ sqlite } = await import('@/db/index.ts'));
  ({ shareToVault: share } = await import('@/arra/vault.ts'));
});
const put = (rel: string, text: string) => { const file = path.join(n.root, rel); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const linked = (name: string, to: string) => { const at = path.join(n.notes, 'ψ/memory', name); fs.symlinkSync(to, at); return at; };

test('a link that leads to a page of another ψ shares that page', () => {
  expect(share(sqlite, { file: linked('second.md', put('second/ψ/memory/second.md', 'marlstone belongs to a second ψ')), vault: 'org' }).created).toBe(true);
  expect(vaultText(n.vault)).toContain('marlstone belongs to a second ψ');
});

test('a link that leads to a file in no ψ is refused, itself and below a folder link', () => {
  const file = put('elsewhere/plain.txt', 'quillwort is no note');
  expect(() => share(sqlite, { file: linked('plain.md', file), vault: 'org' })).toThrow('psi folder');
  expect(() => share(sqlite, { file: path.join(linked('far', path.dirname(file)), 'plain.txt'), vault: 'org' })).toThrow('psi folder');
  expect(vaultText(n.vault)).not.toContain('quillwort');
});
