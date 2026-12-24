// host.documents.index: a plugin asks core to store a ψ/learn file. The row's source_file is the file's path under
// the repo root: ψ/learn/... or <host>/<owner>/<repo>/ψ/learn/... A second call after the file changed updates the
// same row. A file that is not under a ψ/learn is refused by this call's own rule.
import { afterAll, expect, test } from 'bun:test';
import { rowCount, rowsOf, textOf, write } from '@tests/_support/note-writers-kit.ts';

const { setHostIndexModels } = await import('@/plugins/sdk/documents-index.ts');
const { createHostDocuments } = await import('@/plugins/sdk/documents.ts');
setHostIndexModels(() => ({ 'bge-m3': { collection: 'c_bge' } }));
afterAll(() => setHostIndexModels(null));
const index = createHostDocuments({ search: false, get: false, list: false, learn: false, supersede: false, index: true }).index!;

test.each(['ψ/learn/acme/gears/overview.md', 'github.com/acme/widgets/ψ/learn/acme/gears/overview.md'])(
  'a file at %s is stored with that path, and a second call after a change updates the same row', async (rel) => {
    const file = write(rel, '# Gears\n\n## Finding\n\nThe gear train has four stages.\n');
    const first = await index(file);
    expect(first.errors).toEqual([]);
    expect(first.ids).toHaveLength(1);
    expect(rowsOf(rel)).toMatchObject([{ id: first.ids[0], type: 'learning', source_file: rel, created_by: 'indexer' }]);

    const total = rowCount();
    write(rel, '# Gears\n\n## Finding\n\nThe gear train has five stages.\n');
    const second = await index(file);
    expect(second.errors).toEqual([]);
    expect(second.ids).toEqual(first.ids);
    expect(rowCount()).toBe(total);
    expect(textOf(first.ids[0])).toContain('five stages');
    expect(textOf(first.ids[0])).not.toContain('four stages');
  });

test('a file that is not under a ψ/learn is refused and stores nothing', async () => {
  const total = rowCount();
  const file = write('ψ/outbox/report.md', '# Report\n\nNot a learn file.\n');
  await expect(index(file)).rejects.toThrow('not a ψ/learn markdown file');
  expect(rowCount()).toBe(total);
});
