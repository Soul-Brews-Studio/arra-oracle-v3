// POST /api/traces/:id/distill: the note it makes, its search text and every row made from it are the caller's space's.
import { expect, test } from 'bun:test';
import { dbMod, routesOf, textOf } from '@tests/_support/note-writers-kit.ts';
import { activeTenantId, allIn, found, headersOf, longText, reindex, seedTrace, SPACES, spacesOf } from '@tests/_support/space-notes-kit.ts';

const { default: traces } = await import('@/routes/traces/routes.gen.ts');
const { default: files } = await import('@/routes/files/routes.gen.ts');
const { createHostEvents, dropPluginSubscriptions } = await import('@/plugins/sdk/events.ts');
const call = routesOf(traces);
const readFile = routesOf(files);

for (const space of SPACES) {
  test(`a distill in ${space} makes a note of ${space}`, async () => {
    seedTrace(`http-${space}`, space);
    const heard: Array<{ id: string; space: string }> = [];
    createHostEvents('watch').on('core:document-learned', (p) => { heard.push({ id: (p as { id: string }).id, space: activeTenantId() }); });
    const made = await call('POST', `/api/traces/http-${space}/distill`, { awakening: `The ${space} harbour bell rings in src/bell.ts twice.` }, headersOf(space));
    dropPluginSubscriptions('watch');
    expect(made).toMatchObject({ status: 200, body: { success: true, status: 'distilled' } });
    const id = made.body.learningId as string;
    expect(spacesOf(id)).toEqual(allIn(space));
    expect(textOf(id)).toContain(`The ${space} harbour bell`);
    expect(found(`${space} harbour`, space)).toEqual([id]);
    expect(found(`${space} harbour`, 'default')).toEqual([]);
    expect(heard).toEqual([{ id, space }]);
    expect(dbMod.sqlite.prepare('SELECT tenant_id, distilled_to_id FROM trace_log WHERE trace_id = ?').get(`http-${space}`)).toEqual({ tenant_id: space, distilled_to_id: id });
    expect(dbMod.sqlite.prepare('SELECT COUNT(*) AS n FROM indexing_jobs WHERE doc_id = ?').get(id)).toEqual({ n: 0 });
  });

  test(`the file of a note distilled in ${space} is not served to the default space`, async () => {
    const { source_file: file } = dbMod.sqlite.prepare("SELECT source_file FROM oracle_documents WHERE id = (SELECT distilled_to_id FROM trace_log WHERE trace_id = ?)").get(`http-${space}`) as { source_file: string };
    expect((await readFile('GET', `/api/file?path=${file}`, undefined, headersOf(space))).status).toBe(200);
    const other = await readFile('GET', `/api/file?path=${file}`);
    expect(other.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(other.body)).not.toContain('harbour bell');
  });
}

test.each([...SPACES])('an index run for the default space stores nothing of a long note distilled in %s', async (space) => {
  seedTrace(`long-${space}`, space);
  const made = await call('POST', `/api/traces/long-${space}/distill`, { awakening: longText(`distilled${space}`) }, headersOf(space));
  await reindex();
  expect(found(`distilled${space}`, 'default')).toEqual([]);
  expect(found(`distilled${space}`, space)).toEqual([made.body.learningId]);
});

test('a distill with no space header makes a note of the default space', async () => {
  seedTrace('http-default', 'default');
  const made = await call('POST', '/api/traces/http-default/distill', { awakening: 'The shared harbour bell rings in src/bell.ts once.' });
  expect(spacesOf(made.body.learningId)).toEqual(allIn('default'));
});
