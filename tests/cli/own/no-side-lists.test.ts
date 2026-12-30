/** An arra of your own keeps no list of names and pointers beside its notes; one that has them from before gives their room back at the next start-over. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { change, indexFile, look } from '@tests/_support/own-index.ts';

const rows = (own: OwnArra) => (['oracle_entity_links', 'oracle_pointer_index'] as const).map((table) => look<{ n: number }>(own, `SELECT count(*) AS n FROM ${table}`)[0]!.n);
const NOTE = '# Chiang Mai Harbour\n\nAuntie Muai met Berta Holm in Lampang on 3 March 2026.\n';

test('what is read, told and changed leaves both empty, whatever the shell says', async () => {
  const own = ownArra('side-lists');
  own.put('notes/harbour.md', NOTE);
  await own.arra(['notes'], { env: { ARRA_SIDE_LISTS: 'all' } });
  await own.arra(['remember', 'Berta Holm keeps the spare key.'], { env: { ARRA_SIDE_LISTS: 'all' } });
  await own.arra(['learn', 'Auntie Muai sails on Friday.']); // an older command
  expect(rows(own)).toEqual([0, 0]);
  expect((await own.arra(['who', 'met', 'Berta', 'Holm'])).out).toContain('Auntie Muai');
}, 30_000);

test('rows of before go at `arra again`, the file is smaller then, and the way back still has them', async () => {
  const own = ownArra('side-lists-before');
  own.put('notes/harbour.md', NOTE);
  await own.arra(['notes']);
  change(own, `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 4000)
    INSERT INTO oracle_entity_links (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at) SELECT 'x' || i, 'default', 'd' || i, hex(randomblob(200)), 'k' || i, 1, 1, 1 FROM n`);
  change(own, "INSERT INTO oracle_pointer_index (id, tenant_id, kind, key, doc_ids, updated_at) VALUES ('p', 'default', 'topic', 'p', '[]', 1)");
  change(own, 'PRAGMA wal_checkpoint(TRUNCATE)');
  const before = fs.statSync(indexFile(own)).size;
  expect((await own.arra(['again'])).code).toBe(0);
  expect(rows(own)).toEqual([0, 0]);
  expect(fs.statSync(indexFile(own)).size).toBeLessThan(before - 1_500_000);
  expect(look(own, 'PRAGMA freelist_count')).toEqual([{ freelist_count: 0 }]);
  expect((await own.arra(['who', 'met', 'Berta', 'Holm'])).out).toContain('Auntie Muai');
  expect((await own.arra(['again', '--back'])).code).toBe(0);
  expect(rows(own)[0]).toBe(4000);
}, 30_000);
