import { afterAll, expect, test } from 'bun:test';
import path from 'node:path';
import { writeCollections } from '../queue/support/harness.ts';
import { noteInTwoVaults, sandbox, sql } from './harness.ts';

test('the marked copy queues no vector job; the first copy has one per enabled model', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  writeCollections({ dataDir: path.join(sb.tmp, 'data') } as never, { alpha: true, beta: true });
  await noteInTwoVaults(sb);

  const ids = sql<{ id: string; superseded_by: string | null }>(sb, "SELECT id, superseded_by FROM oracle_documents WHERE id LIKE 'retro_%' ORDER BY rowid");
  const [first, copy] = ids;
  expect(copy.superseded_by).toBe(first.id);
  const jobs = (id: string) => sql<{ model_key: string }>(sb, 'SELECT model_key FROM indexing_jobs WHERE doc_id = ? ORDER BY model_key', id).map((j) => j.model_key);
  expect(jobs(first.id)).toEqual(['alpha', 'beta']);
  expect(jobs(copy.id)).toEqual([]);
}, 60_000);
