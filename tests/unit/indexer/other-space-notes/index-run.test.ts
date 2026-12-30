// Every space writes its notes into the one shared ψ/memory/learnings. An index run for another space leaves them alone,
// also when it would make several documents of one, none under the note's own id. Nothing in the file says whose it is:
// the row does, so files that lay there before are covered too.
import { expect, test } from 'bun:test';
import { read, row, routesOf, write } from '@tests/_support/note-writers-kit.ts';
import { found, headersOf, asBefore, learnBefore, longText, reindex, SPACES } from '@tests/_support/space-notes-kit.ts';

const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const rest = routesOf(learnRoutes);
const post = async (space: string, body: object) => (await rest('POST', '/api/learn', body, headersOf(space))).body.id as string;
// A private space's note is put back into the shared folder: this is about the files that lie there from before.
const writers: Record<string, (space: string, word: string) => Promise<string>> = {
  oracle_learn: (space, word) => learnBefore(space, longText(word)),
  'POST /api/learn': async (space, word) => asBefore(await post(space, { pattern: longText(word) })),
};
write('ψ/memory/learnings/shared.md', '# Shared\n\nA shared note about pebbles.\n');

for (const [name, writer] of Object.entries(writers)) for (const space of SPACES) {
  test(`${name} in ${space}: an index run for the default space stores nothing of it`, async () => {
    const word = `${name.replace(/[^a-z]/gi, '').toLowerCase()}${space}`;
    const id = await writer(space, word);
    expect(row(id)?.tenant_id).toBe(space);
    await reindex();
    expect(found(word, 'default')).toEqual([]);
    expect(found(word, space)).toEqual([id]);
    expect(found('pebbles', 'default')).toHaveLength(1);
  });
}

test('a private note under an id and a file name of its own choice is left alone', async () => {
  const id = asBefore(await post('relic', { pattern: longText('chosenword'), id: 'relic-chosen' }), 'ψ/memory/learnings/elsewhere/other-name.md');
  expect(row(id)?.tenant_id).toBe('relic');
  await reindex();
  expect(found('chosenword', 'default')).toEqual([]);
});

test('a copy of a private note\'s file under another name is left alone: it carries the note\'s id', async () => {
  const id = await learnBefore('relic', longText('copiedword'));
  write('ψ/memory/learnings/a-copy.md', read(row(id)!.source_file));
  await reindex();
  expect(found('copiedword', 'default')).toEqual([]);
});

test('a file with nothing but the text of a private note is left alone; the default space keeps its own note of the same words', async () => {
  const id = await learnBefore('relic', longText('sameword'));
  write('ψ/memory/learnings/retyped.md', read(row(id)!.source_file).replace(/^---\n[\s\S]*?\n---\n/, '').replace(/\n/g, '\r\n'));
  await reindex();
  expect(found('sameword', 'default')).toEqual([]);
  await learnBefore('default', longText('sameword'));
  await reindex();
  expect(found('sameword', 'default').length).toBeGreaterThan(1);
});

test('a named space still indexes the shared folder: the shared note, never a third space\'s; the default space keeps its own', async () => {
  await learnBefore('relic', longText('theirsword'));
  await learnBefore('default', longText('openword'));
  for (const space of [...SPACES, undefined]) await reindex(space); // the private space's own run leaves out what an open space had first
  for (const space of [...SPACES, 'default']) expect({ space, n: found('pebbles', space).length }).toEqual({ space, n: space === 'relic' ? 0 : 1 });
  expect(found('theirsword', 'cedar')).toEqual([]);
  expect(found('theirsword', 'default')).toEqual([]);
  expect(found('openword', 'default').length).toBeGreaterThan(1);
  write('ψ/memory/learnings/shared.md', '# Shared\n\nA shared note about boulders.\n');
  await reindex();
  expect(found('boulders', 'default')).toHaveLength(1);
});
