// #3383: GET /api/file read any path under the repo with no owner check, so a file only another space indexed
// came back. Owner is judged on the canonical file; own and unindexed files still read.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askFull, insert } from '@tests/_support/all-spaces-kit.ts';

const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-file-owner-'));
const saved = { r: process.env.ORACLE_REPO_ROOT, g: process.env.GHQ_ROOT };
process.env.ORACLE_REPO_ROOT = repo;
process.env.GHQ_ROOT = repo;
afterAll(() => {
  for (const [k, v] of [['ORACLE_REPO_ROOT', saved.r], ['GHQ_ROOT', saved.g]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(repo, { recursive: true, force: true });
});
fs.mkdirSync(path.join(repo, 'ψ/memory'), { recursive: true });
fs.writeFileSync(path.join(repo, 'ψ/memory/vault-cedar.md'), 'CEDAR-SECRET');
fs.writeFileSync(path.join(repo, 'ψ/memory/vault-self.md'), 'SELF-OWN');
fs.writeFileSync(path.join(repo, 'ψ/memory/vault-free.md'), 'UNINDEXED');
insert('v-cedar', 'cedar', 'ψ/memory/vault-cedar.md', 1);
insert('v-self', 'default', 'ψ/memory/vault-self.md', 1);

const get = (p: string, h: Record<string, string> = {}) => askFull(`/api/v1/file?path=${encodeURIComponent(p)}`, h);

test('another space\'s file is 404, in any spelling, with no header', async () => {
  for (const p of ['ψ/memory/vault-cedar.md', 'ψ//memory/vault-cedar.md', 'ψ/./memory/vault-cedar.md', 'ψ/memory/VAULT-CEDAR.md']) {
    const res = await get(p);
    expect(res.status, p).toBe(404);
    expect(res.text, p).not.toContain('CEDAR-SECRET');
  }
});

test('own and unindexed files still read', async () => {
  expect((await get('ψ/memory/vault-self.md')).text).toBe('SELF-OWN');
  expect((await get('ψ/memory/vault-free.md')).text).toBe('UNINDEXED');
});
