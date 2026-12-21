// A named space asked for one type (the library plugin asks type=book): the store is not asked to filter by type, because
// vectors written through host.documents.put carry no type in their metadata; oracle_documents checks the type instead,
// and fills type and source_file in (live on M6, 21 Dec 2026: every vector hit was dropped and the answer was empty).
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { control, search } from './_tenant-vector-fixture.ts';

// `book` is an owner content type (the library plugin's), as on M6.
const types = path.join(process.env.ORACLE_DATA_DIR!, 'content-types');
fs.mkdirSync(types, { recursive: true });
fs.writeFileSync(path.join(types, 'book.json'), JSON.stringify({ key: 'book', label: { en: 'Book' }, extends: 'memory', fields: {} }));

test('type=book in a named space: no store-side type filter, hits typed from oracle_documents', async () => {
  control.where.length = 0;
  const { status, body } = await search('library', 'q=sea%20at%20dusk&mode=vector&type=book&limit=5');
  expect(body).not.toHaveProperty('error');
  expect(status).toBe(200);
  expect(control.where.length).toBeGreaterThan(0);
  expect(control.where.every((w) => w === undefined)).toBe(true);
  const ids = body.results.map((r) => r.id);
  expect(ids).toContain('lib-meaning');
  expect(ids.every((id) => id.startsWith('lib-'))).toBe(true);
  const hit = body.results.find((r) => r.id === 'lib-meaning') as unknown as { type: string; source_file: string };
  expect(hit.type).toBe('book');
  expect(hit.source_file).toBe('plugin/library/lib-meaning');
});
