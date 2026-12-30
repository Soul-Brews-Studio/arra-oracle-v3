// MCP oracle_handoff: the caller's slug is sanitised like POST /api/handoff, so the file always lands in the inbox.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-handoff-slug-'));
const repo = path.join(root, 'repo');
fs.mkdirSync(repo, { recursive: true });
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
process.env.ORACLE_VAULT_ROOT = '';
fs.mkdirSync(process.env.HOME, { recursive: true });
fs.mkdirSync(process.env.ORACLE_DATA_DIR, { recursive: true });
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const { handleHandoff } = await import('@/tools/handoff.ts');
const ctx = { repoRoot: repo } as any;
const inbox = path.join(repo, 'ψ/inbox/handoff');

test('a ../ slug writes nothing outside the inbox', async () => {
  const res = await handleHandoff(ctx, { content: 'PLANTED', slug: '../../../../escaped' });
  const out = JSON.parse(res.content[0].text);
  expect(fs.existsSync(path.join(root, 'escaped.md'))).toBe(false);
  expect(fs.readdirSync(root).filter((f) => f.endsWith('.md'))).toEqual([]);
  if (out.success) expect(fs.readdirSync(inbox).some((f) => f.endsWith('escaped.md'))).toBe(true);
});

test('a plain slug still writes its handoff', async () => {
  const res = await handleHandoff(ctx, { content: 'notes', slug: 'my-handoff' });
  expect(JSON.parse(res.content[0].text).success).toBe(true);
  expect(fs.readdirSync(inbox).some((f) => f.endsWith('_my-handoff.md'))).toBe(true);
});
