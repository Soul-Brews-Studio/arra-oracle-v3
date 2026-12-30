// A note of the default space that a tool stored and that was corrected since, in Studio or over the API, before any index run read its file. The correction is in the row only:
// the file keeps the first words and tags. The first run over the notes folder must not put those over it. When a person changes the file after that, the file counts again.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { found, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, read, sourceOf, write } from '@tests/_support/move-notes-kit.ts';

const { sqlite } = dbMod, FIRST = 'firstwillow', NOW = 'latermaple', HAND = 'handwritten', OWNER = { authorization: 'Bearer a-master-token' };
const TEXT = `The ${FIRST} stands by the river\n\nIt was planted there long ago.`, OTHER = `The ${NOW} stands by the river\n\nNobody knows who planted it.`;
afterAll(setEnv({ ORACLE_MCP_HTTP_TOKEN: 'a-master-token' }));
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });

const row = (id: string) => sqlite.query('SELECT concepts, project, superseded_at AS marked, (SELECT content FROM oracle_fts f WHERE f.id = d.id) AS text FROM oracle_documents d WHERE id = ?').get(id) as { concepts: string; marked: number | null; text: string | null };
const rowsOn = (id: string) => (sqlite.query('SELECT count(*) AS n FROM oracle_documents WHERE source_file = ?').get(sourceOf(id)!) as { n: number }).n;
const STORED: Record<string, () => Promise<string>> = {
  'New note in Studio': async () => (await call('POST', '/api/learn', { pattern: TEXT, concepts: ['tree'] })).body.id as string,
  'oracle_learn': () => learnIn('default', TEXT),
};
const CHANGES: Record<string, (id: string) => Promise<{ status: number }>> = {
  'other words and tags with PUT /api/learn': (id) => call('PUT', `/api/learn/${id}`, { pattern: OTHER, concepts: ['tree', 'river'] }),
  'other words with PATCH /api/doc': (id) => call('PATCH', `/api/doc/${id}`, { content: OTHER }, OWNER),
  'other tags only': (id) => call('PUT', `/api/learn/${id}`, { concepts: ['tree', 'river'] }),
  'DELETE /api/learn': (id) => call('DELETE', `/api/learn/${id}`),
};

for (const [who, store] of Object.entries(STORED)) for (const [what, change] of Object.entries(CHANGES)) test(`${who}, then ${what}: after two index runs the row is as it was, and the only one of its file`, async () => {
  const id = await store(), first = row(id);
  expect((await change(id)).status).toBe(200);
  const before = row(id);
  expect(before).not.toEqual(first);
  await reindex(); await reindex();
  expect([row(id), rowsOn(id)]).toEqual([before, 1]);
  if (before.text?.includes(NOW)) expect([found(NOW, 'default'), found(FIRST, 'default')]).toEqual([[id], []]);
});

for (const [who, store] of Object.entries(STORED)) test(`${who}: the words a person types into the file are found after a run, also when a tool corrected the note before`, async () => {
  const [plain, corrected] = [await store(), await store()], type = (id: string) => write(sourceOf(id)!, read(sourceOf(id)!).replace(/It was planted there long ago\.(?![\s\S]*It was planted)/, `$& ${HAND}`));
  type(plain); // no tool has touched this one: its first run takes the file
  expect((await CHANGES['other words with PATCH /api/doc']!(corrected)).status).toBe(200);
  await reindex();
  expect(found(HAND, 'default')).toEqual([plain]);
  type(corrected); await reindex();
  expect(found(HAND, 'default')).toEqual([plain, corrected].sort());
});

test('a row somebody stored under the id a page will get, and changed: the page is indexed with its own words all the same', async () => {
  const file = 'ψ/memory/learnings/2026-12-21_page.md';
  write(file, `# The page\n\nThe ${FIRST} stands by the river.\n`); await reindex();
  const id = (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').get(file) as { id: string }).id;
  clear(); write(file, `# The page\n\nThe ${FIRST} stands by the river.\n`);
  expect((await call('POST', '/api/doc', { id, type: 'learning', content: 'something else', source_file: file })).status).toBe(200);
  expect((await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { pattern: OTHER })).status).toBe(200);
  await reindex();
  expect([found(FIRST, 'default'), found(NOW, 'default')]).toEqual([[id], []]);
});
