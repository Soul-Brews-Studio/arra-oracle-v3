// A vault ingest (POST /api/indexer/vaults/ingest runs this): each picked project is indexed from its own folder, so
// a note's source_file is its path inside that project, ψ/memory/learnings/<name>.md, written by the indexer's own
// upsert. A second ingest after the file changed updates the same row.
import { afterAll, expect, test } from 'bun:test';
import { repoRoot, rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { resetIngestForTests, runningIngest, startIngest } = await import('@/indexer/vault-ingest.ts');
afterAll(() => resetIngestForTests());
const PROJECT = 'github.com/acme/widgets';
const FILE = 'ψ/memory/learnings/2026-12-01_gear-train.md';
const note = (stages: string) => `# Gear train\n\nThe gear train has ${stages} stages.\n`;

async function ingest() {
  const started = await startIngest({ projects: [PROJECT], space: 'default', roots: [repoRoot], tenant: undefined });
  if (!started.ok) throw new Error(JSON.stringify(started));
  for (let i = 0; i < 500 && runningIngest(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  return started.job;
}

test('the first ingest indexes the project\'s note', async () => {
  write(`${PROJECT}/${FILE}`, note('four'));
  const job = await ingest();
  expect(job).toMatchObject({ status: 'done', results: [{ project: PROJECT, ok: true }] });
  const rows = rowsOf(FILE);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ type: 'learning', created_by: 'indexer', tenant_id: 'default' });
  expect(textOf(rows[0].id)).toContain('four stages');
});

test('a second ingest after the file changed updates the same row', async () => {
  const [before] = rowsOf(FILE);
  const total = rowCount();
  write(`${PROJECT}/${FILE}`, note('five'));
  expect(await ingest()).toMatchObject({ status: 'done', results: [{ project: PROJECT, ok: true }] });
  expect(rowsOf(FILE).map((r) => r.id)).toEqual([before.id]);
  expect(rowCount()).toBe(total);
  expect(rowsOf(FILE)[0]).toMatchObject({ created_by: 'indexer', tenant_id: before.tenant_id });
  expect(before.tenant_id).toBe('default');
  expect(textOf(before.id)).toContain('five stages');
});
