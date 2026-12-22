// #3456: old search_log rows lose the note text and keep id, type and score, in every space.
import { expect, test } from 'bun:test';
import { withoutText } from '@/cli/notes/snippets.ts';
import { seedNote, world } from './_kit.ts';

const OLD = JSON.stringify([{ id: 'a', type: 'learning', score: 0.5, snippet: 'secret words' }, { id: 'b', type: 'retro', score: 0.25 }]);
const NEW = JSON.stringify([{ id: 'a', type: 'learning', score: 0.5 }, { id: 'b', type: 'retro', score: 0.25 }]);

test('rows of every space are stripped; the query and other columns stay', async () => {
  const w = world((s) => {
    seedNote(s, 'a');
    const add = s.query("INSERT INTO search_log (query, tenant_id, results_count, created_at, results) VALUES ('boats', ?, 2, 7, ?)");
    s.transaction(() => { for (let i = 0; i < 1100; i++) add.run('default', OLD); })();
    add.run('blue', OLD); add.run('blue', NEW); add.run('blue', null); add.run('blue', 'not json');
  });
  const dry = await w.run('strip-snippets');
  expect(dry.out).toMatch(/search_log +space blue +1\n/);
  expect(dry.out).toMatch(/search_log +space default +1100\n/);
  expect(dry.out).toContain('1 search_log row(s) hold something that is not a list');
  expect(dry.out).not.toContain('secret');
  expect((await w.apply('strip-snippets')).code).toBe(0);
  const rows = w.use((s) => s.query('SELECT tenant_id, query, results_count, created_at, results, COUNT(*) FROM search_log GROUP BY tenant_id, results ORDER BY tenant_id, results').values());
  expect(rows).toEqual([['blue', 'boats', 2, 7, null, 1], ['blue', 'boats', 2, 7, NEW, 2], ['blue', 'boats', 2, 7, 'not json', 1], ['default', 'boats', 2, 7, NEW, 1100]]);
});

test('what counts as text', () => {
  expect([withoutText(OLD), withoutText(NEW), withoutText('[]')]).toEqual([NEW, null, null]);
  expect(withoutText('[{"id":"a","content":"words"}]')).toBe('[{"id":"a"}]');
  for (const odd of ['{"id":"a"}', '["words"]', '[null]', 'words', '7']) expect(withoutText(odd)).toBe('unreadable');
});
