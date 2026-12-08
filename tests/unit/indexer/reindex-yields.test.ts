import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// #3039 / #2930: a reindex used to run as one synchronous block, so no timer or request was served
// until it finished. The test counts timer ticks that fire WHILE the reindex runs.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-reindex-yield-'));
const repo = path.join(tmp, 'repo');
const dir = path.join(repo, 'ψ', 'memory', 'learnings');
fs.mkdirSync(dir, { recursive: true });
for (let i = 0; i < 400; i++) {
  fs.writeFileSync(path.join(dir, `doc-${i}.md`), `# doc ${i}\n\n` + Array.from({ length: 30 }, (_, j) => `Paragraph ${j} of doc ${i} about indexing item${i * j}.`).join('\n\n'));
}
const saved = { d: process.env.ORACLE_DATA_DIR, p: process.env.ORACLE_DB_PATH, r: process.env.ORACLE_REPO_ROOT };
process.env.ORACLE_DATA_DIR = path.join(tmp, 'data');
process.env.ORACLE_DB_PATH = path.join(tmp, 'data', 'oracle.db');
delete process.env.ORACLE_REPO_ROOT;
const { closeDb, resetDefaultDatabaseForTests } = await import('@/db/index.ts');
resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { runOracleReindex } = await import('@/indexer/runner.ts');

afterAll(() => {
  try { closeDb(); } catch {}
  for (const [k, v] of [['ORACLE_DATA_DIR', saved.d], ['ORACLE_DB_PATH', saved.p], ['ORACLE_REPO_ROOT', saved.r]] as const) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  resetDefaultDatabaseForTests(':memory:');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('the event loop keeps turning while a reindex stores documents', async () => {
  let ticks = 0;
  const timer = setInterval(() => { ticks++; }, 1);
  const started = performance.now();
  const result = await runOracleReindex({ repoRoot: repo, append: true });
  const ms = performance.now() - started;
  clearInterval(timer);
  expect(result.ok).toBe(true);
  expect(ms).toBeGreaterThan(200); // long enough that a blocked loop would be visible
  expect(ticks).toBeGreaterThan(5); // 0 when the whole store was one sync transaction
});
