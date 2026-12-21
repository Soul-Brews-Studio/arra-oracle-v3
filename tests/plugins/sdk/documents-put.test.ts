/** host.documents.put (SDK 0.2.9): a plugin stores documents of its own, with a type of its own, findable by core search. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let setModels: typeof import('@/plugins/sdk/documents-index.ts').setHostIndexModels;
let createHost: typeof import('@/plugins/sdk/host.ts').createHost;
const MODELS = { 'gemma-ane': { collection: 'c_gemma' } };
const host = (name: string, needs: string[]) => createHost({ name, version: '1', dir: '/tmp', config: {}, host: { needs } });
const row = (id: string) => env.dbMod.sqlite.query('SELECT id, type, source_file AS file, project, created_by AS by FROM oracle_documents WHERE id = ?').get(id) as Record<string, string> | null;
const count = (sql: string, ...p: string[]) => (env.dbMod.sqlite.query(sql).get(...p) as { n: number }).n;

beforeAll(async () => {
  env = await openSdkTestDb();
  ({ setHostIndexModels: setModels } = await import('@/plugins/sdk/documents-index.ts'));
  ({ createHost } = await import('@/plugins/sdk/host.ts'));
  setModels(() => MODELS);
});
afterAll(() => { setModels(null); env.close(); });

describe('host.documents.put', () => {
  test('is there for `documents.put` and `documents`, and for nothing else', () => {
    expect(typeof host('library', ['documents.put']).documents?.put).toBe('function');
    expect(typeof host('library', ['documents']).documents?.put).toBe('function');
    expect(host('library', ['documents.search']).documents?.put).toBeUndefined();
  });

  test('stores the plugin\'s documents with its type, under its own ids, full-text at once, one vector job each', async () => {
    const out = await host('library', ['documents.put']).documents!.put!([
      { id: 'tidewater#1', type: 'book', title: 'Tidewater › Chapter 1', content: 'The lighthouse keeper counted ninety-one gulls before dawn.', project: 'github.com/o/books', concepts: ['tidewater'] },
      { id: 'tidewater#2', type: 'book', content: 'At noon the ferry came back empty.' },
    ]);
    expect(out.errors).toEqual([]);
    expect(out.ids).toEqual(['plugin_library_tidewater#1', 'plugin_library_tidewater#2']);
    expect(out.jobs).toBe(2);
    expect(row('plugin_library_tidewater#1')).toMatchObject({ type: 'book', file: 'plugin/library/tidewater#1', by: 'plugin:library' });
    expect(count("SELECT COUNT(*) AS n FROM oracle_fts WHERE oracle_fts MATCH 'lighthouse'")).toBe(1);
    expect(count("SELECT COUNT(*) AS n FROM oracle_fts WHERE id = ? AND content LIKE '# Tidewater%'", 'plugin_library_tidewater#1')).toBe(1);
  });

  test('a second put updates the same rows and does not queue a job that is still pending', async () => {
    const put = host('library', ['documents.put']).documents!.put!;
    const out = await put([{ id: 'tidewater#1', type: 'book', content: 'The lighthouse keeper counted ninety-two gulls.', project: 'github.com/o/books' }]);
    expect(out.ids).toEqual(['plugin_library_tidewater#1']);
    expect(out.jobs).toBe(0);
    expect(count("SELECT COUNT(*) AS n FROM oracle_fts WHERE oracle_fts MATCH 'ninety-two'")).toBe(1);
  });

  test('a put that would move a stored row to another project is refused and reported, the row kept', async () => {
    const out = await host('library', ['documents.put']).documents!.put!([{ id: 'tidewater#1', type: 'book', content: 'moved', project: 'github.com/x/elsewhere' }]);
    expect(out.ids).toEqual([]);
    expect(out.refused).toEqual(['plugin_library_tidewater#1']);
    expect(row('plugin_library_tidewater#1')?.project).toBe('github.com/o/books');
  });

  test('another plugin cannot reach these ids: the same id is its own row', async () => {
    const out = await host('other', ['documents.put']).documents!.put!([{ id: 'tidewater#1', type: 'note', content: 'not a book' }]);
    expect(out.ids).toEqual(['plugin_other_tidewater#1']);
    expect(row('plugin_library_tidewater#1')?.type).toBe('book');
  });

  test('a bad document fails the whole call before anything is written', async () => {
    const put = host('library', ['documents.put']).documents!.put!;
    const before = count('SELECT COUNT(*) AS n FROM oracle_documents');
    await expect(put([{ id: 'ok#1', type: 'book', content: 'fine' }, { id: 'bad#1', type: 'Not A Type', content: 'x' }])).rejects.toThrow('type must match');
    await expect(put([{ id: '../escape', type: 'book', content: 'x' }])).rejects.toThrow('id must match');
    await expect(put([])).rejects.toThrow('non-empty array');
    await expect(put(Array.from({ length: 501 }, (_, i) => ({ id: `b${i}`, type: 'book', content: 'x' })))).rejects.toThrow('up to 500');
    await expect(put([{ id: 'dup', type: 'book', content: 'a' }, { id: 'dup', type: 'book', content: 'b' }])).rejects.toThrow('twice in this call');
    expect(count('SELECT COUNT(*) AS n FROM oracle_documents')).toBe(before);
  });
});
