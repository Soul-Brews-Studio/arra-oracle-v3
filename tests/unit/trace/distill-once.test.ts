// Distill once: a second call returns the first learning and writes nothing (#3369).
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'distill-once-'));
process.env.ORACLE_DATA_DIR = root;
process.env.ORACLE_REPO_ROOT = root;
process.env.ORACLE_DB_PATH = join(root, 'oracle.db');
const { db, traceLog, sqlite, resetDefaultDatabaseForTests } = await import('@/db/index.ts');
resetDefaultDatabaseForTests(process.env.ORACLE_DB_PATH);
const { distillTraceAwakening } = await import('@/trace/distill.ts');

test('the second distill returns the first learning id and adds no second learning', () => {
  const now = Date.now();
  db.insert(traceLog).values({ traceId: 'once-1', query: 'q', createdAt: now, updatedAt: now }).run();
  const first = distillTraceAwakening({ traceId: 'once-1', awakening: 'The first lesson.' });
  const count = () => (sqlite.query('SELECT count(*) AS n FROM oracle_documents').get() as { n: number }).n;
  const before = count();
  const second = distillTraceAwakening({ traceId: 'once-1', awakening: 'A different second lesson.' });
  expect(first.learningId).toBeTruthy();
  expect(first.alreadyDistilled).toBeUndefined();
  expect(second).toMatchObject({ success: true, learningId: first.learningId, alreadyDistilled: true });
  expect(count()).toBe(before);
});
