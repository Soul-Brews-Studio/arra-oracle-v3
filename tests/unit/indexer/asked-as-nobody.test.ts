/**
 * After an index run of the owner, and after an index built again from the files alone, a program without a token asks for the words of every note a
 * private space wrote: at the keyword search and the mixed one, the list, the graph, the concepts, and by path. It gets none of them, and no text of
 * hers is queued for the vector store every space shares.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, read, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { routesOf } from '@tests/_support/note-writers-kit.ts';
import { asBefore } from '@tests/_support/space-notes-kit.ts';
import { call, READERS, relOf, WRITERS } from '@tests/_support/space-files-kit.ts';
import { emptyDatabase, headers, learn, privateList, run } from '@tests/_support/rebuild-kit.ts';

const { Elysia } = await import('elysia');
const search = (await import('@/routes/search/routes.gen.ts')).default, concepts = (await import('@/routes/concepts/routes.gen.ts')).default;
const files = (await import('@/routes/files/routes.gen.ts')).default;
const asked = routesOf(new Elysia().use(search as never).use(concepts as never).use(files as never) as never);
const savedMaster = process.env.ORACLE_MCP_HTTP_TOKEN;
process.env.ORACLE_MCP_HTTP_TOKEN = 'master-for-tests';
afterAll(() => { if (savedMaster === undefined) delete process.env.ORACLE_MCP_HTTP_TOKEN; else process.env.ORACLE_MCP_HTTP_TOKEN = savedMaster; });
/** Without a token: no space named, the default one, an open one. And the owner, who asks for all spaces at once: a private one is outside of that. */
const CALLERS: Record<string, Record<string, string>> = { nobody: {}, default: { 'x-oracle-tenant': 'default' }, blue: headers('blue'), everything: { 'x-oracle-tenant': '*', authorization: 'Bearer master-for-tests' } };

/** Each of her notes: the word somebody asks for, and one that stands beside it. The answer of a search repeats the question, so the other one tells. */
const HERS = [['mossgate', 'marmalade'], ['fernhollow', 'peppercorn'], ['saltmarsh', 'cinnamon'], ['thistledown', 'gingerroot'], ['brackenford', 'cardamom']] as const;
const OPEN = ['pebble', 'nutmeg'] as const;
const text = ([ask, tell]: readonly [string, string]) => `the ${ask} plan needs ${tell}`;

/** Through the doors a private space's program uses: the tool, REST, both handoffs, a trace. Answers the files. */
async function writeAll(): Promise<string[]> {
  const [tool, rest, handoff, restHandoff, trace] = HERS;
  const made = [
    await WRITERS['oracle_learn']!('quokka', text(tool)),
    (await call('POST', '/api/learn', { pattern: text(rest), concepts: [rest[1]] }, headers('quokka'))).body as { file: string; id: string },
    await WRITERS['oracle_handoff']!('quokka', text(handoff)),
    (await call('POST', '/api/handoff', { content: text(restHandoff) }, headers('quokka'))).body as { file: string },
    await WRITERS['a trace learning']!('quokka', text(trace)),
  ];
  const paths = made.map(({ file }) => relOf(file));
  for (const [i, file] of paths.entries()) expect(read(file)).toContain(HERS[i]![1]);
  await learn('default', text(OPEN), { concepts: [OPEN[1]] });
  return paths;
}

const PLACES: Record<string, (ask: string) => string> = {
  'search, keyword': (ask) => `/api/search?q=${ask}&mode=fts&limit=100`, 'search, mixed': (ask) => `/api/search?q=${ask}&mode=hybrid&limit=100`,
  list: () => '/api/list?limit=200&group=false', graph: () => '/api/graph?limit=500', concepts: () => '/api/concepts?limit=500',
};
/** Where a caller without a token meets the second word of a note. */
async function found([ask, tell]: readonly [string, string], paths: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const [who, as] of Object.entries(CALLERS)) {
    for (const [place, route] of Object.entries(PLACES)) if (JSON.stringify((await asked('GET', route(ask), undefined, as)).body).includes(tell)) out.push(`${who}: ${place}`);
    const space = { nobody: undefined, everything: '*' }[who as string] ?? (who === 'nobody' ? undefined : who);
    for (const file of paths) for (const reader of ['oracle_read by path', 'GET /api/file'] as const) if ((await READERS[reader]!(space, file)).includes(tell)) out.push(`${who}: ${reader}`);
  }
  return out;
}
/** Jobs of the shared vector store for a text with one of these words. */
const jobs = (words: readonly string[]) => (dbMod.sqlite.query('SELECT COUNT(*) AS n FROM indexing_jobs WHERE doc_id IN (SELECT id FROM oracle_fts WHERE oracle_fts MATCH ?)').get(words.join(' OR ')) as { n: number }).n;
const jobsOf = (space: string) => (dbMod.sqlite.query('SELECT COUNT(*) AS n FROM indexing_jobs j JOIN oracle_documents d ON d.id = j.doc_id WHERE d.tenant_id = ?').get(space) as { n: number }).n;
const hers = HERS.map(([, tell]) => tell);

async function sweep(paths: string[], known = true): Promise<void> {
  for (const [i, words] of HERS.entries()) expect({ note: words[0], found: await found(words, [paths[i]!]) }).toEqual({ note: words[0], found: [] });
  expect(jobs(hers)).toBe(0);
  if (known) expect(jobsOf('quokka')).toBe(0); // her copy of an open note neither
  const open = await found(OPEN, []); // the same questions do find what everybody may read
  for (const place of ['search, keyword', 'search, mixed', 'concepts']) expect(open).toContain(`nobody: ${place}`);
  expect(jobs([OPEN[1]])).toBeGreaterThan(0);
}

beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });
afterEach(() => privateList('quokka'));

test('after the owner\'s index run over notes written through every door', async () => {
  const paths = await writeAll();
  for (const space of [undefined, 'blue', undefined]) await run(space);
  await sweep(paths);
});

test('after it, when her files lie in the shared folders, where every space wrote before', async () => {
  const paths = (await writeAll()).map(shared);
  for (const space of [undefined, 'blue', undefined]) await run(space);
  await sweep(paths);
});

for (const list of ['quokka', undefined]) for (const place of ['her folder', 'the shared folders'] as const) {
  test(`after the index is built again from the files alone, in ${place} (list: ${list ?? 'empty'})`, async () => {
    const made = await writeAll(), paths = place === 'her folder' ? made : made.map(shared);
    emptyDatabase();
    privateList(list);
    for (const space of [undefined, 'blue', 'quokka', undefined]) await run(space);
    await sweep(paths, !!list);
  });
}

/** The file goes to the shared folder of its kind, and what the database says of it goes along. */
function shared(file: string): string {
  const row = dbMod.sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ?').get(file) as { id: string } | null;
  if (!file.startsWith('ψ/tenants/')) return file; // a build that writes there itself
  const to = `${file.replace(/^ψ\/tenants\/quokka\//, 'ψ/').replace(/[^/]+$/, '')}2026-12-01_carried-${path.basename(file)}`;
  if (row) { asBefore(row.id, to); return to; }
  write(to, read(file));
  fs.unlinkSync(path.join(repoRoot, file));
  dbMod.sqlite.query('UPDATE trace_log SET found_learnings = ? WHERE found_learnings LIKE ?').run(JSON.stringify([to]), `%${path.basename(file)}%`);
  return to;
}
