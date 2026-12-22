// An id with a quote in it is looked up as that id, not as part of the filter (#3436).
import { expect, test } from 'bun:test';
import path from 'node:path';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

test('queryById escapes the id', async () => {
  const adapter = new LanceDBAdapter('docs', path.join(tempDir('lance-quote-'), 'db'), { name: 'none', dimensions: 2, embed: async () => [] });
  await adapter.connect();
  await adapter.addDocuments([["it's", [1, 0]], ['n2', [0, 1]]].map(([id, vector]) => ({ id: id as string, document: 'made up', metadata: {}, vector: vector as number[] })));
  expect((await adapter.queryById("it's", 5)).ids).toEqual(['n2']);
  await expect(adapter.queryById("no' OR id != '", 5)).rejects.toThrow('No embedding found');
  await adapter.close();
});
