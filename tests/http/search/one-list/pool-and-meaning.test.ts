/**
 * #3466: the keyword pool of the default space holds the best part of each of the best files AND the best parts, so a part
 * that meaning search finds meets its keyword score there. Five big files hold the best 250 parts; `late*` come after them.
 */
import { expect, spyOn, test } from 'bun:test';
import { control, put, rawHttp, sqlite } from '@tests/_support/thai-words-kit.ts';

sqlite.transaction(() => {
  for (let f = 0; f < 5; f++) for (let p = 0; p < 50; p++) put(`big${f}-${p}`, { text: 'sorrel', file: `big${f}` });
  put('split-best', { text: 'sorrel sorrel sorrel', file: 'split' });
  put('split-other', { text: 'sorrel sorrel', file: 'split' });
  for (let f = 0; f < 3; f++) {
    put(`late${f}-a`, { text: `sorrel ${'fern '.repeat(20 + f)}`, file: `late${f}` });
    put(`late${f}-b`, { text: `sorrel ${'fern '.repeat(60)}`, file: `late${f}` });
  }
})();

type Row = { id: string; source: string; source_file: string; score: number };
async function ask(params: Record<string, string | number>, hits: string[] = [], env: Record<string, string> = {}) {
  const before = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  control.hits = hits.map((id) => [id, 0.6]);
  try { return await rawHttp('sorrel', { limit: 100, ...params }) as { results: Row[]; total: number; matched: number }; }
  finally { for (const [key, value] of Object.entries(before)) if (value === undefined) delete process.env[key]; else process.env[key] = value; }
}
const ALL_FILES = [...Array.from({ length: 5 }, (_, f) => `big${f}.md`), 'late0.md', 'late1.md', 'late2.md', 'split.md'].toSorted();
const filesOf = (body: { results: Row[] }) => body.results.map((row) => row.source_file).toSorted();
const rowOf = (body: { results: Row[] }, file: string) => body.results.find((row) => row.source_file === file)!;

test.each(['relevance', 'newest', 'tier'])('meaning finds another part than the best keyword part, sort=%s', async (sort) => {
  const body = await ask({ sort }, ['split-other']);
  expect(rowOf(body, 'split.md')).toMatchObject({ id: 'split-other', source: 'hybrid' });
  expect(body.results.filter((row) => row.source_file === 'split.md')).toHaveLength(1);
});

test('meaning finds the best part of a file past the best 200 parts: it meets its keyword score', async () => {
  const body = await ask({ sort: 'newest' }, ['late1-a']); // page 1 by relevance keeps the rows of the parts pool
  expect(rowOf(body, 'late1.md')).toMatchObject({ id: 'late1-a', source: 'hybrid' });
  for (const row of body.results) expect(row).not.toHaveProperty('place');
});

test.each([50, 100])('limit %d, more than 200 parts in few files: every file is on the pages', async (limit) => {
  const body = await ask({ mode: 'fts', limit });
  expect(filesOf(body)).toEqual(ALL_FILES);
  expect(body.total).toBe(ALL_FILES.length);
  expect(body.matched).toBe(258);
});

test('mode=vector with vectors off is a keyword search over the same files', async () => {
  const body = await ask({ mode: 'vector' }, [], { ORACLE_DISABLE_LOCAL_VECTOR: 'true' });
  expect(filesOf(body)).toEqual(ALL_FILES);
});

test('a vector search at limit 100 reads once: it has no keyword pool to widen', async () => {
  const log = spyOn(console, 'log').mockImplementation(() => {});
  log.mockClear();
  await ask({ mode: 'vector' }, ['late1-a']);
  expect(log.mock.calls.filter(([line]) => String(line).startsWith('[Vector] '))).toHaveLength(1);
});

test('ORACLE_SEARCH_ALL_CHUNKS=1 keeps the pool of parts', async () => {
  const body = await ask({ sort: 'newest' }, ['late1-a'], { ORACLE_SEARCH_ALL_CHUNKS: '1' });
  expect(body.results.find((row) => row.id === 'late1-a')?.source).toBe('vector'); // part 253 of the keywords is not in 200 parts
});
