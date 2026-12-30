/** The command docs/private-spaces.md gives: notes of a space whose jobs ended with no vector get one from POST /api/indexer/start; a plain run and the queue leave them out. */
import type { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import * as schema from '@/db/schema.ts';
import { claimJobs, PRIVATE_NOTE_JOB } from '@/indexer/jobs-claim.ts';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { runStart, seedDoc, tenantIndexerDb } from './start-kit.ts';

let undo = () => {};
afterEach(() => undo());
const MODELS = { nomic: { collection: 'test', model: 'nomic-embed-text' } };

function noteWithJob(status: string, attempts: number, error: string | null): Database {
  const sqlite = tenantIndexerDb();
  sqlite.exec('CREATE TABLE indexing_jobs (id TEXT PRIMARY KEY, doc_id TEXT, model_key TEXT, collection TEXT, status TEXT, attempts INTEGER, error TEXT, claimed_at INTEGER, finished_at INTEGER, created_at INTEGER)');
  seedDoc(sqlite, 'c1', 'cedar', 'words of a made-up note in cedar', 1);
  seedDoc(sqlite, 'm1', 'maple', 'words of a made-up note in maple', 1);
  sqlite.prepare("INSERT INTO indexing_jobs VALUES ('j1', 'c1', 'nomic', 'test', ?, ?, ?, 1, 1, 1)").run(status, attempts, error);
  return sqlite;
}
const vectorsOf = (stores: { main: Array<{ id: string; metadata: Record<string, unknown> }> }) => stores.main.map((d) => [d.id, d.metadata.tenant_id]);

test('a job completed with no vector: a run queues nothing for the unchanged note, the command gives it its vector', async () => {
  undo = setEnv({ ORACLE_DATA_DIR: tempDir('heals-') });
  const sqlite = noteWithJob('done', 1, null);
  expect(startVectorQueue(drizzle(sqlite, { schema }) as never, () => MODELS).enqueue([{ id: 'c1' }] as never, new Set())).toEqual({ queued: 0, skipped: 1, failed: 0 });
  const { stores, error } = await runStart(sqlite, { tenant: 'cedar', models: MODELS });
  expect(error).toBeNull();
  expect(vectorsOf(stores)).toEqual([['c1', 'cedar']]);
  sqlite.close();
});

test('a private space that is opened again: its ended job does not run by itself, the command does the work', async () => {
  undo = setEnv({ ORACLE_DATA_DIR: tempDir('heals-'), ORACLE_PRIVATE_SPACES: undefined });
  const sqlite = noteWithJob('error', 5, PRIVATE_NOTE_JOB);
  expect(claimJobs(sqlite, 'nomic', 5, Date.now() + 365 * 24 * 60 * 60_000)).toEqual([]);
  expect(vectorsOf((await runStart(sqlite, { tenant: 'cedar', models: MODELS })).stores)).toEqual([['c1', 'cedar']]);
  sqlite.close();
});
