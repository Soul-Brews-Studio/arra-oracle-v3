// #3383: with ψ reached through a symlink chain (vault sync --symlink layout), another space's file is not served under
// any spelling of it: capital Ψ, case, dots, an intermediate symlink, an alias file, ghq/absolute paths, the tenants dir.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askFull, insert } from '@tests/_support/all-spaces-kit.ts';

const ghq = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-file-sym2-'));
const repo = path.join(ghq, 'github.com/o/r');
const vaultPsi = path.join(ghq, 'github.com/n/vault/github.com/o/r/ψ');
fs.mkdirSync(path.join(vaultPsi, 'memory'), { recursive: true });
fs.mkdirSync(path.join(vaultPsi, 'tenants/cedar'), { recursive: true });
fs.mkdirSync(repo, { recursive: true });
// symlink chain: r/ψ -> r/.hop -> vault ψ
fs.symlinkSync(vaultPsi, path.join(repo, '.hop'));
fs.symlinkSync(path.join(repo, '.hop'), path.join(repo, 'ψ'));
const saved = { r: process.env.ORACLE_REPO_ROOT, g: process.env.GHQ_ROOT };
process.env.ORACLE_REPO_ROOT = repo;
process.env.GHQ_ROOT = ghq;
afterAll(() => {
  for (const [k, v] of [['ORACLE_REPO_ROOT', saved.r], ['GHQ_ROOT', saved.g]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(ghq, { recursive: true, force: true });
});
fs.writeFileSync(path.join(vaultPsi, 'memory/cedar-only.md'), 'CEDAR-SECRET');
fs.writeFileSync(path.join(vaultPsi, 'tenants/cedar/t.md'), 'CEDAR-TDIR');
fs.symlinkSync(path.join(vaultPsi, 'memory/cedar-only.md'), path.join(vaultPsi, 'memory/alias.md'));
insert('sym2-cedar', 'cedar', 'ψ/memory/cedar-only.md', 1);

const spellings = [
  'ψ/memory/cedar-only.md', 'Ψ/memory/cedar-only.md', 'ψ/MEMORY/CEDAR-ONLY.md', 'Ψ/MEMORY/cedar-only.md',
  'ψ//memory/cedar-only.md', './ψ/memory/cedar-only.md', 'ψ/./memory/./cedar-only.md', '.hop/memory/cedar-only.md',
  'github.com/n/vault/github.com/o/r/ψ/memory/cedar-only.md', 'github.com/o/r/ψ/memory/cedar-only.md',
  'ψ/memory/alias.md', 'ψ\\memory\\cedar-only.md', 'ψ/memory/cedar-only.md/', 'ψ/memory/cedar-only.md%00',
  repo + '/ψ/memory/cedar-only.md', vaultPsi + '/memory/cedar-only.md',
  'ψ/tenants/cedar/t.md', 'ψ/TENANTS/cedar/t.md', 'Ψ/tenants/cedar/t.md', '.hop/tenants/cedar/t.md',
];
test('no spelling of cedar\'s file is served to another space or to no header', async () => {
  const leaks: string[] = [];
  for (const hdr of [{}, { 'X-Oracle-Tenant': 'maple' }, { 'X-Oracle-Tenant': 'default' }]) {
    for (const p of spellings) {
      const res = await askFull(`/api/v1/file?path=${encodeURIComponent(p)}`, hdr as Record<string, string>);
      if (/CEDAR-(SECRET|TDIR)/.test(res.text)) leaks.push(`${JSON.stringify(hdr)} ${p}`);
    }
  }
  expect(leaks).toEqual([]);
});

test('cedar still reads its own file', async () => {
  const res = await askFull(`/api/v1/file?path=${encodeURIComponent('ψ/memory/cedar-only.md')}`, { 'X-Oracle-Tenant': 'cedar' });
  expect(res.text).toContain('CEDAR-SECRET');
});
