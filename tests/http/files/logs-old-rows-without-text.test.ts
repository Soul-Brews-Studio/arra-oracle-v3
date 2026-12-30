// Rows written before #3456 still hold the first words of the notes a search returned. GET /api/logs never shows them.
import { expect, test } from 'bun:test';
import { askFull, dbMod } from '@tests/_support/all-spaces-kit.ts';

const add = dbMod.sqlite.prepare("INSERT INTO search_log (query, tenant_id, type, mode, results_count, created_at, results) VALUES (?, 'default', 'all', 'fts', 1, ?, ?)");
const old = [{ id: 'self-0', type: 'learning', score: 0.5, snippet: 'quillwort grows here' }];

test('an old row is listed with its ids and without its text', async () => {
  add.run('old row', Date.now() + 1000, JSON.stringify(old));
  add.run('broken row', Date.now() + 2000, '[{"id":"self-1","snippet":"quillwort');
  const { status, text } = await askFull('/api/v1/logs?limit=10');
  expect(status).toBe(200);
  expect(text).not.toContain('quillwort');
  const logs = (JSON.parse(text) as { logs: Array<{ query: string; results: string | null }> }).logs;
  expect(JSON.parse(logs.find((l) => l.query === 'old row')!.results!)).toEqual([{ id: 'self-0', type: 'learning', score: 0.5 }]);
  expect(logs.find((l) => l.query === 'broken row')!.results).toBeNull();
});
