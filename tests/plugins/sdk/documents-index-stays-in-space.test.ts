// host.documents.index stores a ψ/learn file for the space the call runs in: the row, its pointers and its jobs. The same
// file indexed by two spaces is two notes, and a row another space holds is never written over.
import { afterAll, expect, test } from 'bun:test';
import { dbMod, read, row, textOf, write } from '@tests/_support/note-writers-kit.ts';
import { found, reindex, learnIn, runWithTenant, spacesOf } from '@tests/_support/space-notes-kit.ts';

const { setHostIndexModels } = await import('@/plugins/sdk/documents-index.ts');
const { createHostDocuments } = await import('@/plugins/sdk/documents.ts');
setHostIndexModels(() => ({ 'bge-m3': { collection: 'c_bge' } }));
afterAll(() => setHostIndexModels(null));
const index = createHostDocuments({ search: false, get: false, list: false, learn: false, supersede: false, index: true }).index!;
const body = (word: string) => `# Gears\n\n## Finding\n\nThe ${word} gear in src/gear.ts has four teeth.\n`;

test('a private space indexes no file of a shared folder: its row there would close the file to everybody else', async () => {
  const file = write('ψ/learn/acme/relic/one.md', body('reliconly'));
  expect((await runWithTenant('relic', () => index(file))).ids).toEqual([]);
  expect((await index(file)).ids).toHaveLength(1);
});

for (const space of ['cedar'] as const) {
  test(`a file indexed in ${space} is a note of ${space}`, async () => {
    const result = await runWithTenant(space, () => index(write(`ψ/learn/acme/${space}/one.md`, body(`${space}only`))));
    expect(result.errors).toEqual([]);
    expect(result.ids).toHaveLength(1);
    expect(spacesOf(result.ids[0])).toMatchObject({ row: space, pointers: [space] });
    expect(found(`${space}only`, 'default')).toEqual([]);
    expect(result.jobs).toBe(1);
  });
}

test('the same file indexed in two spaces is a note in each, and a full run of the space finds the same row', async () => {
  const file = write('ψ/learn/acme/both/two.md', body('twice'));
  const shared = await index(file);
  const cedar = await runWithTenant('cedar', () => index(file));
  expect(row(shared.ids[0])?.tenant_id).toBe('default');
  expect(row(cedar.ids[0])?.tenant_id).toBe('cedar');
  await reindex('cedar');
  expect(found('twice', 'cedar')).toEqual(cedar.ids);
  expect(found('twice', 'default')).toEqual(shared.ids);
});

test('a row another space holds under the id is left as it is', async () => {
  const file = write('ψ/learn/acme/held/three.md', body('first'));
  const { ids } = await index(file);
  dbMod.sqlite.prepare("UPDATE oracle_documents SET tenant_id = 'cedar' WHERE id = ?").run(ids[0]);
  write('ψ/learn/acme/held/three.md', body('second'));
  expect((await index(file)).ids).toEqual([]);
  expect(row(ids[0])?.tenant_id).toBe('cedar');
  expect(textOf(ids[0])).toContain('first');
});

test('a file with the text of a private note is not indexed for another space', async () => {
  const id = await learnIn('relic', 'The hidden gear has nine teeth.');
  expect((await index(write('ψ/learn/acme/copy/four.md', read(row(id)!.source_file)))).ids).toEqual([]);
  expect(found('hidden', 'default')).toEqual([]);
});
