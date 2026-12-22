// The guard against over-blocking: notes under <dataDir>/ψ still read, indexed or not, with and without a project.
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { askFull, insert } from '@tests/_support/all-spaces-kit.ts';

const data = process.env.ORACLE_DATA_DIR!;
beforeAll(() => {
  process.env.ORACLE_REPO_ROOT = data;
  process.env.GHQ_ROOT = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'arra-ghq-')), 'ghq');
  fs.mkdirSync(path.join(data, 'ψ/memory'), { recursive: true });
  fs.writeFileSync(path.join(data, 'ψ/memory/self-0.md'), 'INDEXED NOTE');
  fs.writeFileSync(path.join(data, 'ψ/memory/loose.md'), 'UNINDEXED NOTE');
  fs.mkdirSync(path.join(process.env.GHQ_ROOT, 'github.com/o/r/ψ/memory'), { recursive: true });
  fs.writeFileSync(path.join(process.env.GHQ_ROOT, 'github.com/o/r/ψ/memory/vault.md'), 'VAULT NOTE');
  fs.writeFileSync(path.join(data, 'ψ/memory/a-token.md'), 'A NOTE ABOUT TOKENS');
  insert('corpus-1', 'default', 'docs/corpus.txt', Date.now(), 'security-corpus');
});

const get = (p: string, project?: string, h: Record<string, string> = {}) => askFull(`/api/v1/file?path=${encodeURIComponent(p)}${project ? `&project=${encodeURIComponent(project)}` : ''}`, h);

test('an indexed note and an unindexed ψ note both read', async () => {
  expect(await get('ψ/memory/self-0.md')).toMatchObject({ status: 200, text: 'INDEXED NOTE' });
  expect(await get('ψ/memory/loose.md')).toMatchObject({ status: 200, text: 'UNINDEXED NOTE' });
  expect((await get('ψ/memory/a-token.md')).status).toBe(200);
});

test('a vault note under the ghq root reads with its project', async () => {
  expect(await get('ψ/memory/vault.md', 'github.com/o/r')).toMatchObject({ status: 200, text: 'VAULT NOTE' });
  expect((await get('github.com/o/r/ψ/memory/vault.md')).status).toBeGreaterThanOrEqual(400);
});

test('a non-ψ file outside the data dir reads only when a document row names it; inside the data dir never', async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-repo-'));
  fs.mkdirSync(path.join(repo, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs/corpus.txt'), 'INDEXED NON-PSI');
  fs.writeFileSync(path.join(repo, 'docs/other.txt'), 'UNINDEXED NON-PSI');
  fs.mkdirSync(path.join(data, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(data, 'docs/corpus.txt'), 'IN DATA DIR');
  expect((await get('docs/corpus.txt')).status).toBe(404);
  process.env.ORACLE_REPO_ROOT = repo;
  expect(await get('docs/corpus.txt')).toMatchObject({ status: 200, text: 'INDEXED NON-PSI' });
  expect((await get('docs/other.txt')).status).toBe(404);
});
