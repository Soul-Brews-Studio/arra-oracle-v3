// host.documents.put: a plugin's document is a row whose source_file is plugin/<name>/<id>, a path with no ψ in it,
// written by the plugin's own upsert. A second put of the same id updates that row: one row, the new text.
import { afterAll, expect, test } from 'bun:test';
import { row, rowCount, rowsOf, textOf } from '@tests/_support/note-writers-kit.ts';

const { setHostIndexModels } = await import('@/plugins/sdk/documents-index.ts');
const { createHost } = await import('@/plugins/sdk/host.ts');
setHostIndexModels(() => ({ 'gemma-ane': { collection: 'c_gemma' } }));
afterAll(() => setHostIndexModels(null));
const put = createHost({ name: 'library', version: '1', dir: '/tmp', config: {}, host: { needs: ['documents.put'] } }).documents!.put!;
const ID = 'plugin_library_tide-1';
const FILE = 'plugin/library/tide-1';

test('the first put stores the document under the plugin\'s own path', async () => {
  const out = await put([{ id: 'tide-1', type: 'learning', title: 'Tidewater', content: 'The keeper counted ninety-one gulls.', project: 'github.com/acme/books' }]);
  expect(out).toMatchObject({ ids: [ID], refused: [], errors: [] });
  expect(row(ID)).toMatchObject({ type: 'learning', source_file: FILE, created_by: 'plugin:library', project: 'github.com/acme/books' });
  expect(textOf(ID)).toContain('ninety-one gulls');
});

test('a second put of the same id updates the same row', async () => {
  const total = rowCount();
  const out = await put([{ id: 'tide-1', type: 'learning', title: 'Tidewater', content: 'The keeper counted ninety-two gulls.', project: 'github.com/acme/books' }]);
  expect(out).toMatchObject({ ids: [ID], refused: [], errors: [] });
  expect(rowCount()).toBe(total);
  expect(rowsOf(FILE).map((r) => r.id)).toEqual([ID]);
  expect(textOf(ID)).toContain('ninety-two gulls');
  expect(textOf(ID)).not.toContain('ninety-one');
});

test('a type of the plugin\'s own is stored the same way', async () => {
  const out = await put([{ id: 'tide-2', type: 'book', content: 'At noon the ferry came back empty.' }]);
  expect(out).toMatchObject({ ids: ['plugin_library_tide-2'], refused: [], errors: [] });
  expect(row('plugin_library_tide-2')).toMatchObject({ type: 'book', source_file: 'plugin/library/tide-2', created_by: 'plugin:library' });
});
