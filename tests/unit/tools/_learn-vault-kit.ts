// oracle_learn and oracle_handoff in vault mode, on disk: a temp vault root with a parent that the tests list before and
// after (nothing may appear beside the vault), a temp HOME, a temp data dir and a temp database.
import { mock } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import type { ToolContext } from '@/tools/types.ts';

export const root = tempDir('arra-learn-vault-');
/** The vault's parent: only `vault` lives here. */
export const outer = path.join(root, 'outer');
export const vault = path.join(outer, 'vault');
export const repo = path.join(root, 'repo');
for (const dir of [vault, repo, path.join(root, 'home'), path.join(root, 'data')]) fs.mkdirSync(dir, { recursive: true });
process.env.HOME = path.join(root, 'home');
process.env.ORACLE_DATA_DIR = path.join(root, 'data');
process.env.ORACLE_DB_PATH = path.join(root, 'data', 'oracle.db');
process.env.ORACLE_REPO_ROOT = repo;
process.env.ORACLE_INDEXER_ENQUEUE = '1'; // no embedder in a unit test

mock.module('@/vault/handler.ts', () => ({ getVaultPsiRoot: () => ({ path: vault }) }));

export const dbMod = await import('@/db/index.ts');
dbMod.resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
export const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: repo, vectorStatus: 'unknown', version: 'test' } as unknown as ToolContext;

/** Every path under `dir`, relative, sorted; `skip` names a subtree left out. */
export function tree(dir: string, skip?: string): string[] {
  const out: string[] = [];
  const walk = (current: string) => {
    for (const name of fs.readdirSync(current).sort()) {
      const full = path.join(current, name);
      if (full === skip) continue;
      out.push(path.relative(dir, full));
      if (fs.lstatSync(full).isDirectory()) walk(full);
    }
  };
  walk(dir);
  return out;
}

/** What sits beside the vault: the vault's parent without the vault itself, and the repo root. */
export const beside = () => ({ outer: tree(outer, vault), repo: tree(repo), top: fs.readdirSync(root).sort() });
export const vaultFiles = () => tree(vault).filter((rel) => rel.endsWith('.md'));
export const rowCount = () => (dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;
export const projectOf = (id: string) => (dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(id) as { project: string | null }).project;

let n = 0;
export async function learn(input: Record<string, unknown>) {
  const { handleLearn } = await import('@/tools/learn.ts');
  const res = await handleLearn(ctx, { pattern: `vault kit note ${++n}`, ...input } as never);
  return { isError: res.isError === true, out: JSON.parse(res.content[0].text) as { success: boolean; error?: string; file?: string; id?: string } };
}
