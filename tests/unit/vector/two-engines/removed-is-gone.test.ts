// #3458, gate A4: what was removed or replaced is in no file of the store, old versions included.
import '@tests/_support/own-data-dir.ts';
import { describe, expect, test } from 'bun:test';
import { doc, filesWith, freshDir, openStore } from '@tests/_support/two-engines-kit.ts';

const many = Array.from({ length: 300 }, (_, i) => doc(`made-up-${i}-id`, 'cedar', `made-up text ${i} of the pile`));

// lancedb only: sqlite-vec leaves the pages of removed rows to SQLite, and this change does not alter that engine.
describe('lancedb', () => {
  test('a removed row and a replaced text leave every file, through several writes and removals', async () => {
    const dir = freshDir('lancedb'), store = openStore('lancedb', dir);
    await store.addDocuments(many);
    await store.addDocuments([doc('gone-zebra-id', 'cedar', 'zebra-secret'), doc('kept-id', 'cedar', 'otter-before')]);
    await store.addDocuments([doc('late-id', 'cedar', 'late words')]);
    expect(filesWith(dir, 'zebra-secret').length).toBeGreaterThan(0);

    await store.deleteDocuments(['gone-zebra-id']);
    expect([filesWith(dir, 'gone-zebra-id'), filesWith(dir, 'zebra-secret')]).toEqual([[], []]);

    await store.addDocuments([doc('kept-id', 'cedar', 'heron-after')]); // a replacement is a removal of the old text
    expect(filesWith(dir, 'otter-before')).toEqual([]);

    await store.deleteDocumentsGuarded!(['made-up-9-id', 'late-id'], () => {});
    expect([filesWith(dir, 'made-up-9-id'), filesWith(dir, 'late words')]).toEqual([[], []]);
    expect((await store.getStats()).count).toBe(300);
    await store.close();
  });

  test('a replaced collection and a removed last row leave nothing', async () => {
    const dir = freshDir('lancedb'), store = openStore('lancedb', dir);
    await store.addDocuments([doc('first-id', 'cedar', 'zebra-secret')]);
    await (store as { replaceDocuments(docs: unknown[]): Promise<void> }).replaceDocuments([doc('only-id', 'cedar', 'otter-only')]);
    expect(filesWith(dir, 'zebra-secret')).toEqual([]);
    await store.deleteDocuments(['only-id']);
    expect(filesWith(dir, 'otter-only')).toEqual([]);
    expect((await store.getStats()).count).toBe(0);
    await store.close();
  });
});
