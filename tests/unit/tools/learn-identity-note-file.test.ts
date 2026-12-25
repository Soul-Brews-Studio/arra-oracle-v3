// The plugin SDK's learn identity (host.documents.learn): the `sourceFile` it names follows the rule of POST /api/learn.
// It is a note, a `.md` file under ψ/memory/, judged where it would really be on disk. Anything else throws and writes
// nothing: no file, no folder, no row.
import { expect, mock, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import type { ToolContext } from '@/tools/types.ts';

const root = tempDir('arra-learn-identity-');
const repo = path.join(root, 'repo');
const elsewhere = path.join(root, 'elsewhere');
for (const dir of [path.join(repo, 'ψ', 'memory'), path.join(repo, 'ψ', 'tenants', 'cedar', 'inbox'), path.join(repo, 'src'), elsewhere, path.join(root, 'home'), path.join(root, 'data')]) fs.mkdirSync(dir, { recursive: true });
fs.symlinkSync(elsewhere, path.join(repo, 'ψ', 'memory', 'link'));
fs.symlinkSync(path.join(repo, 'ψ', 'tenants', 'cedar', 'inbox'), path.join(repo, 'ψ', 'memory', 'alias'));
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.ORACLE_REPO_ROOT = repo;
process.env.ORACLE_INDEXER_ENQUEUE = '1'; // no embedder in a unit test
mock.module('@/vault/handler.ts', () => ({ getVaultPsiRoot: () => ({ needsInit: true, hint: 'no vault in this test' }) }));

const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { handleLearn } = await import('@/tools/learn.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: repo, vectorStatus: 'unknown', version: 'test' } as unknown as ToolContext;

function tree(): string[] {
  const out: string[] = [];
  const walk = (current: string) => {
    for (const name of fs.readdirSync(current).sort()) {
      const full = path.join(current, name);
      if (full === path.join(root, 'data')) continue;
      out.push(path.relative(root, full));
      if (fs.lstatSync(full).isDirectory()) walk(full);
    }
  };
  walk(root);
  return out;
}
const rows = () => (dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;
let n = 0;
const learn = (sourceFile: string) => runWithTenant('maple', () => handleLearn(ctx, { pattern: `an identity note ${++n}` } as never, { id: `maple-${n}`, sourceFile }));

test.each(['.gitattributes', 'src/planted.ts', 'planted.md', 'ψ/inbox/planted.md', 'ψ/memory/planted.txt', 'ψ/memory/.hidden/planted.md', 'ψ/memory/link/through.md'])(
  'an identity sourceFile that is not a note under ψ/memory (case %#) throws and writes nothing', async (sourceFile) => {
    const before = { tree: tree(), rows: rows() };
    await expect(learn(sourceFile)).rejects.toThrow('Invalid learning sourceFile');
    expect({ tree: tree(), rows: rows() }).toEqual(before);
  });

test('an identity sourceFile that is really in another space\'s folder is taken', async () => {
  const before = { tree: tree(), rows: rows() };
  await expect(learn('ψ/memory/alias/c.md')).rejects.toThrow(/already exists|Invalid learning sourceFile/);
  expect({ tree: tree(), rows: rows() }).toEqual(before);
});

test('a note under ψ/memory is written where the identity says', async () => {
  const res = await learn('ψ/memory/session-summaries/maple/kept.md');
  expect(res.isError).not.toBe(true);
  expect(fs.existsSync(path.join(repo, 'ψ', 'memory', 'session-summaries', 'maple', 'kept.md'))).toBe(true);
});
