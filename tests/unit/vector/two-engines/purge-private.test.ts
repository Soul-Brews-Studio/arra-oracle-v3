// #3458, gate B10 on both engines: `vectors purge-private --apply` removes private ids and their :entity: ids, keeps the rest.
import '@tests/_support/own-data-dir.ts';
import { afterEach, describe, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { doc, ENGINES, filesWith, freshDir, openStore } from '@tests/_support/two-engines-kit.ts';
import { privateDb, seedDoc, seedManifest } from '@tests/unit/scripts/private-kit.ts';

let undo = () => {};
afterEach(() => undo());

for (const engine of ENGINES) describe(engine, () => {
  test('a dry run changes nothing; --apply removes the private rows', async () => {
    undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic' });
    const db = privateDb(), dir = freshDir(engine);
    seedDoc(db, 'open-id', 'default'); seedDoc(db, 'secret-id', 'relic');
    seedManifest(db, 'm', 'open-id'); seedManifest(db, 'm', 'secret-id');
    for (const [collection, ids] of [['c', ['open-id', 'secret-id']], ['c_entities', ['open-id:entity:a', 'secret-id:entity:a']]] as const) {
      const store = openStore(engine, dir, collection);
      await store.addDocuments(ids.map((id) => doc(id, 'default')));
      await store.close();
    }
    const run = (apply: boolean) => runPurgePrivate({ sqlite: db, models: { m: { collection: 'c', model: 'x' } } as never, createStore: (preset) => openStore(engine, dir, preset.collection), apply });
    expect((await run(false)).models[0]).toEqual({ key: 'm', main: 1, entity: 1 });
    const report = await run(true);
    expect([report.refused, report.models[0]!.deleted]).toEqual([undefined, 2]);
    for (const [collection, left] of [['c', 'open-id'], ['c_entities', 'open-id:entity:a']] as const) {
      const store = openStore(engine, dir, collection);
      await store.connect();
      expect((await store.getAllMetadata(10)).ids).toEqual([left]);
      await store.close();
    }
    if (engine === 'lancedb') expect(filesWith(dir, 'secret-id')).toEqual([]);
  });
});
