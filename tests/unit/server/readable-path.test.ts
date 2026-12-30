// The shared rule behind /api/file, /api/read and oracle_read (src/server/readable-path.ts).
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isReadablePath } from '@/server/readable-path.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('arra-readable-');
const file = (rel: string) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); return f; };

test('state file names are refused even inside a ψ folder', () => {
  for (const n of ['.env', '.env.local', 'id_ed25519', 'host.pem', 'tls.key', 'oracle.db-wal', 'serve.sh.bak', 'x-token', 'mcp-http-token'])
    expect([n, isReadablePath(file(`ψ/${n}`), { roots: [dir], requested: `ψ/${n}` })]).toEqual([n, false]);
});

test('a ψ note, a ψ-named note about tokens, and an indexed non-ψ file are readable; an unindexed non-ψ file is not', () => {
  expect(isReadablePath(file('ψ/memory/a.md'), { roots: [dir], requested: 'ψ/memory/a.md' })).toBe(true);
  expect(isReadablePath(file('ψ/memory/token-notes.md'), { roots: [dir], requested: 'ψ/memory/token-notes.md' })).toBe(true);
  expect(isReadablePath(file('docs/c.txt'), { roots: [dir], requested: 'docs/c.txt', indexed: (r) => r === 'docs/c.txt' })).toBe(true);
  expect(isReadablePath(file('docs/d.txt'), { roots: [dir], requested: 'docs/d.txt', indexed: () => false })).toBe(false);
  expect(isReadablePath(path.join(dir, 'missing.md'), { roots: [dir], requested: 'ψ/missing.md' })).toBe(false);
});

test('a path under ~/.config or ~/.ssh is refused whatever it is called', () => {
  expect(isReadablePath(path.join(os.homedir(), '.ssh', 'config'), { roots: [os.homedir()], requested: 'ψ/x', indexed: () => true })).toBe(false);
});
