// #3383: with ψ symlinked out of the repo (`vault sync --symlink`), source_file is stored in the LEXICAL repo
// spelling. GET /api/file must still refuse another space's file, and still serve its own and unindexed ones.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askFull, insert } from '@tests/_support/all-spaces-kit.ts';

const ghq = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-file-sym-'));
const repo = path.join(ghq, 'github.com/o/r');
const vaultPsi = path.join(ghq, 'github.com/n/vault/github.com/o/r/ψ');
fs.mkdirSync(path.join(vaultPsi, 'memory'), { recursive: true });
fs.mkdirSync(repo, { recursive: true });
fs.symlinkSync(vaultPsi, path.join(repo, 'ψ'));
const saved = { r: process.env.ORACLE_REPO_ROOT, g: process.env.GHQ_ROOT };
process.env.ORACLE_REPO_ROOT = repo;
process.env.GHQ_ROOT = ghq;
afterAll(() => {
  for (const [k, v] of [['ORACLE_REPO_ROOT', saved.r], ['GHQ_ROOT', saved.g]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(ghq, { recursive: true, force: true });
});
for (const [f, text] of [['cedar-only', 'CEDAR-SECRET'], ['own', 'DEFAULT-OWN'], ['free', 'UNINDEXED']]) fs.writeFileSync(path.join(vaultPsi, `memory/${f}.md`), text);
insert('sym-cedar', 'cedar', 'ψ/memory/cedar-only.md', 1);
insert('sym-own', 'default', 'ψ/memory/own.md', 1);

const get = (p: string) => askFull(`/api/v1/file?path=${encodeURIComponent(p)}`);

test('another space\'s file, indexed under the lexical repo spelling, is 404 with no header', async () => {
  for (const p of ['ψ/memory/cedar-only.md', 'ψ//memory/cedar-only.md', 'ψ/./memory/cedar-only.md']) {
    const res = await get(p);
    expect(res.status, p).toBe(404);
    expect(res.text, p).not.toContain('CEDAR-SECRET');
  }
});

test('own and unindexed files still read through the symlinked ψ', async () => {
  expect((await get('ψ/memory/own.md')).text).toBe('DEFAULT-OWN');
  expect((await get('ψ/memory/free.md')).text).toBe('UNINDEXED');
});
