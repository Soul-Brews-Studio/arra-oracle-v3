// The count worker behind /api/health: the same numbers as counting in place, on its own read-only connection
// to the database file, and an error answer (not silence) when the file is bad.
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as schema from '@/db/schema.ts';
import { countEntityCoverage } from '@/search/entity-coverage-count.ts';
import { startCountWorker } from '@/db/background-count.ts';
import { countDocumentStats } from '@/db/document-stats.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const path = join(tempDir('coverage-worker-'), 'oracle.db');
const db = new Database(path);
migrate(drizzle(db, { schema }), { migrationsFolder: join(import.meta.dir, '../../src/db/migrations') });
const now = Date.now();
for (const id of ['d1', 'd2', 'd3']) {
  db.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
    VALUES (?, 'default', 'learning', ?, '[]', ?, ?, ?)`).run(id, `ψ/${id}.md`, now, now, now);
  db.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `text ${id}`, '');
}
db.prepare(`INSERT INTO oracle_entity_links (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at)
  VALUES ('l1', 'default', 'd1', 'Bun', 'bun', 1, ?, ?)`).run(now, now);

const worker = startCountWorker();
afterAll(() => { worker.terminate(); db.close(); });
const ask = (message: object) => new Promise<any>((resolve) => { worker.onmessage = (e) => resolve(e.data); worker.postMessage(message); });

test('the worker counts the same as counting in place', async () => {
  const reply = await ask({ id: 1, kind: 'entityCoverage', path, tenantId: 'default' });
  expect(reply.id).toBe(1);
  expect(reply.value).toMatchObject({ docsIndexed: 3, docsWithEntities: 1, docsMissingEntities: 2 });
  const { checkedAt: _a, ...inPlace } = countEntityCoverage(db, 'default');
  const { checkedAt: _b, ...fromWorker } = reply.value;
  expect(fromWorker).toEqual(inPlace);
});

test('document stats from the worker match counting in place', async () => {
  const reply = await ask({ id: 3, kind: 'documentStats', path, tenantId: 'default' });
  expect(reply.value).toEqual(countDocumentStats(db, 'default'));
  expect(reply.value.docs).toBe(3);
});

test('it has the environment as it is at its start, not the one of the shell: there the data dir is another one, and nothing says that the test preload ran', () => {
  const shell = { ...process.env, NODE_ENV: 'test', ARRA_TEST_PRELOAD: '', ORACLE_DATA_DIR: '/not-a-temp-folder/data', ORACLE_REPO_ROOT: '' } as Record<string, string>;
  const run = Bun.spawnSync([process.execPath, join(import.meta.dir, '_count-worker-child.ts'), path, tempDir('coverage-worker-data-')], { env: shell, timeout: 10_000 });
  expect([JSON.parse(run.stdout.toString() || 'null'), run.exitCode]).toEqual([{ id: 1, value: expect.objectContaining({ docs: 3 }) }, 0]);
}, 15_000);

test('a database it cannot open is an error answer, so the caller can retry later', async () => {
  const reply = await ask({ id: 2, kind: 'documentStats', path: join(tmpdir(), 'no-such-dir-xyz', 'missing.db') });
  expect(reply.id).toBe(2);
  expect(reply.error).toBeTruthy();
});
