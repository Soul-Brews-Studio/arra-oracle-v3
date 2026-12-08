/** #3012: the CLI logs completion once, and --append reaches the indexer (rows from another root survive). */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '../../..');

function repo(dir: string, file: string, text: string) {
  const f = path.join(dir, 'ψ', 'memory', 'learnings', file);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `# ${file}\n\n${text}\n`);
}

function run(args: string[], data: string) {
  return Bun.spawnSync(['bun', path.join(ROOT, 'src/indexer/cli.ts'), ...args], {
    cwd: ROOT,
    env: { ...process.env, ORACLE_DATA_DIR: data, ORACLE_DB_PATH: path.join(data, 'oracle.db'), ORACLE_EMBEDDER: 'none', ORACLE_FILE_WATCHER: '0', ORACLE_TENANT_ID: '' },
  });
}

test('prints "Indexing complete!" once and --append keeps rows from a previous root', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-once-'));
  const data = path.join(tmp, 'data');
  fs.mkdirSync(data);
  const a = path.join(tmp, 'a');
  const b = path.join(tmp, 'b');
  repo(a, 'a.md', 'alpha text');
  repo(b, 'b.md', 'beta text');

  const first = run(['--repo-root', a], data);
  expect(first.exitCode).toBe(0);
  expect(first.stdout.toString().match(/Indexing complete!/g)?.length).toBe(1);

  const second = run(['--repo-root', b, '--append'], data);
  expect(second.exitCode).toBe(0);
  expect(second.stdout.toString()).toContain('append mode');

  const db = new Database(path.join(data, 'oracle.db'), { readonly: true });
  const files = (db.query(`SELECT source_file f FROM oracle_documents WHERE source_file LIKE '%learnings/%'`).all() as { f: string }[]).map((r) => r.f);
  expect(files.some((f) => f.endsWith('a.md'))).toBe(true);
  expect(files.some((f) => f.endsWith('b.md'))).toBe(true);
});
