// #3458: the copy takes ids, text, metadata and vectors as they are, leaves private rows out, and never touches the source.
import '@tests/_support/own-data-dir.ts';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { copied, digest, DIMENSIONS, note, world } from '@tests/_support/copy-lance-kit.ts';
import { embedder, filesWith } from '@tests/_support/two-engines-kit.ts';

async function filled() {
  const w = world();
  w.addNotes('cedar', 'open-note');
  w.addNotes('relic', 'old-private-note');
  await w.add('main', [
    note('open-note', 'cedar'), note('memory:free'), note('relic-stamped', 'Relic', 'zebra-secret'),
    note('old-private-note', undefined, 'otter-secret'), note('old-private-note__chunk_1', undefined, 'heron-secret'),
  ]);
  await w.add('main_entities', [
    note('open-note:entity:a', 'cedar'), note('old-private-note:entity:b', undefined, 'ibis-secret'),
    note('loose', undefined, 'crane-secret', { source_doc_id: 'old-private-note' }),
  ]);
  return w;
}

test('a dry run counts and writes nothing', async () => {
  const w = await filled(), before = digest(w.from);
  const result = await w.copy({ apply: false });
  expect(result.ok).toBe(true);
  expect(result.collections.map((c) => [c.collection, c.source, c.added, c.leftOut.private])).toEqual([['main', 5, 2, 3], ['main_entities', 3, 1, 2]]);
  expect(fs.existsSync(w.to)).toBe(false);
  expect(digest(w.from)).toBe(before);
  expect(w.lines.join('\n')).toContain('Dry run');
});

test('an apply run copies rows, model, size and stamp; no private row and no private text or id is in any target file', async () => {
  const w = await filled(), before = digest(w.from);
  const result = await w.copy();
  expect(result.ok).toBe(true);
  expect(digest(w.from)).toBe(before);
  const main = await copied(w.to, 'main');
  expect([...main.keys()].sort()).toEqual(['memory:free', 'open-note']);
  expect(main.get('open-note')).toEqual({ text: 'made-up open-note', metadata: '{"tenant_id":"cedar"}', vector: [...new Float32Array((await embedder.embed(['made-up open-note']))[0]!)] });
  expect([...(await copied(w.to, 'main_entities')).keys()]).toEqual(['open-note:entity:a']);
  expect(JSON.parse(fs.readFileSync(path.join(w.to, 'main.model.json'), 'utf8'))).toEqual({ model: 'made-up-model', dimensions: DIMENSIONS });
  for (const secret of ['zebra-secret', 'otter-secret', 'heron-secret', 'ibis-secret', 'crane-secret', 'relic-stamped', 'old-private-note']) expect(filesWith(w.to, secret)).toEqual([]);
  expect(w.lines.join('\n')).toContain('3 private');
  expect(w.lines.join('\n')).not.toContain('old-private-note');
  // The copy opens as the server would open it, with the same model and no other.
  const store = new LanceDBAdapter('main', w.to, embedder);
  expect((await store.getMetadataByIds(['open-note'])).metadatas).toEqual([{ tenant_id: 'cedar' }]);
  await store.close();
  const identity = JSON.parse(fs.readFileSync(path.join(w.to, '.embedder-identity.json'), 'utf8'));
  expect(Object.values(identity.collections as Record<string, { model_name: string }>).map((entry) => entry.model_name)).toEqual(['made-up-model', 'made-up-model']);
});

test('with no private space every row is copied; unreadable metadata and half rows are handled as said', async () => {
  const w = await filled();
  const { Database } = await import('bun:sqlite');
  await w.add('main', [note('torn'), note('half')]);
  const file = new Database(w.from);
  file.run("UPDATE main_meta SET metadata = 'not json' WHERE id = 'torn'");
  file.run("DELETE FROM main_meta WHERE id = 'half'");
  file.close();
  const withPrivate = await w.copy();
  expect([withPrivate.collections[0]!.leftOut.unreadable, withPrivate.collections[0]!.incomplete]).toEqual([1, 1]);
  expect((await copied(w.to, 'main')).has('torn')).toBe(false);
  const open = await w.copy({ privateSpaces: [] });
  expect([open.ok, open.collections[0]!.expected, open.collections[0]!.incomplete]).toEqual([true, 6, 1]);
});

test('rows across several vec0 chunks, with holes, keep their own vectors', async () => {
  const w = world();
  await w.add('main', Array.from({ length: 2500 }, (_, i) => note(`n${i}`, undefined, `made-up w${i}`)));
  await w.remove('main', Array.from({ length: 200 }, (_, i) => `n${i * 7}`));
  await w.add('main', [note('n7', undefined, 'made-up again'), note('later')]);
  expect((await w.copy({ batch: 400 })).ok).toBe(true);
  const old = await w.withStore('main', (store) => store.getAllEmbeddings(5000));
  const fresh = await copied(w.to, 'main');
  expect(fresh.size).toBe(old.ids.length);
  expect(old.ids.filter((id, i) => fresh.get(id)!.vector.join() !== old.embeddings[i]!.join())).toEqual([]);
});
