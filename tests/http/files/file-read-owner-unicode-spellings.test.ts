// #3383: a non-ASCII file name is not served to another space through a case or Unicode-normalisation variant
// (SQLite NOCASE folds ASCII only; macOS APFS treats these as the same file).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askFull, insert } from '@tests/_support/all-spaces-kit.ts';

const ghq = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-file-uni-'));
const repo = path.join(ghq, 'github.com/o/r');
fs.mkdirSync(path.join(repo, 'ψ/memory'), { recursive: true });
const saved = { r: process.env.ORACLE_REPO_ROOT, g: process.env.GHQ_ROOT };
process.env.ORACLE_REPO_ROOT = repo;
process.env.GHQ_ROOT = ghq;
afterAll(() => {
  for (const [k, v] of [['ORACLE_REPO_ROOT', saved.r], ['GHQ_ROOT', saved.g]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  fs.rmSync(ghq, { recursive: true, force: true });
});
const nfc = 'ψ/memory/Éclair-café.md';
fs.writeFileSync(path.join(repo, nfc), 'CEDAR-SECRET');
insert('uni-cedar', 'cedar', nfc, 1);
test('no case or normalisation variant of cedar\'s file is served to maple or to no header', async () => {
  const leaks: string[] = [];
  for (const p of [nfc, 'ψ/memory/éclair-café.md', nfc.normalize('NFD'), 'ψ/memory/ÉCLAIR-CAFÉ.md']) {
    for (const hdr of [{}, { 'X-Oracle-Tenant': 'maple' }]) {
      const res = await askFull(`/api/v1/file?path=${encodeURIComponent(p)}`, hdr as Record<string, string>);
      if (res.text.includes('CEDAR-SECRET')) leaks.push(`${JSON.stringify(hdr)} ${JSON.stringify(p)}`);
    }
  }
  expect(leaks).toEqual([]);
});
