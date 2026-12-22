// #3388: an all-spaces read by id judges the project of the FILE, not only the row's project column.
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createTenantFetch } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, dbMod, root, setup, teardown } from './_read-owner-kit.ts';

const FILE = 'github.com/relic/vaultrepo/ψ/memory/notes.md';
let savedGhq: string | undefined;
beforeEach(async () => {
  await setup();
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  savedGhq = process.env.GHQ_ROOT;
  process.env.GHQ_ROOT = path.join(root, 'ghq');
  fs.mkdirSync(path.join(root, 'ghq', path.dirname(FILE)), { recursive: true });
  fs.writeFileSync(path.join(root, 'ghq', FILE), 'RELIC-SECRET');
});
afterEach(() => {
  if (savedGhq === undefined) delete process.env.GHQ_ROOT; else process.env.GHQ_ROOT = savedGhq;
  teardown();
});

const txt = (r: any) => r.content[0].text as string;
const allSpaces = (id: string) => createTenantFetch(
  async () => Response.json(await handleRead(ctx, { id })), () => null,
)(new Request('http://local/x', { headers: { 'X-Oracle-Tenant': '*' } })).then((r) => r.json() as Promise<any>);
function row(id: string, type: string, project: string | null, sourceFile = FILE) {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id, type, sourceFile, project, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'default' }).run();
}

test('a learning row whose project column names another repo does not serve a private space file', async () => {
  row('lying-learning', 'learning', 'github.com/nat/foo');
  expect(txt(await allSpaces('lying-learning'))).not.toContain('RELIC-SECRET');
});

test('a retro row whose project column names another repo does not serve a private space file', async () => {
  row('lying-retro', 'retro', 'github.com/nat/foo');
  expect(txt(await allSpaces('lying-retro'))).not.toContain('RELIC-SECRET');
});

test('a row with an empty project column does not serve a private space file', async () => {
  row('empty-project', 'learning', '');
  expect(txt(await allSpaces('empty-project'))).not.toContain('RELIC-SECRET');
});

test('the indexed text of such a row is not served either when the file is gone', async () => {
  row('gone', 'retro', 'github.com/nat/foo', 'github.com/relic/vaultrepo/ψ/memory/gone.md');
  ctx.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('gone', 'RELIC-SECRET', '[]');
  expect(txt(await allSpaces('gone'))).not.toContain('RELIC-SECRET');
});

test('a public repo file is still served by id', async () => {
  const open = 'github.com/nat/foo/ψ/memory/open.md';
  fs.mkdirSync(path.join(root, 'ghq', path.dirname(open)), { recursive: true });
  fs.writeFileSync(path.join(root, 'ghq', open), 'OPEN-OK');
  row('open', 'retro', 'github.com/nat/foo', open);
  expect(txt(await allSpaces('open'))).toContain('OPEN-OK');
});
