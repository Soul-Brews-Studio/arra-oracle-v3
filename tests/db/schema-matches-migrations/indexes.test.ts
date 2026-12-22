/** The schema files follow the migrations (#3480): indexes. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { both, MIGRATION_ONLY_INDEXES, part } from './_shapes.ts';

const { migrations, schema } = both(path.join(tempDir('arra-schema-indexes-'), 'oracle.db'));

test.each(Object.entries(MIGRATION_ONLY_INDEXES))('%s is made by the migrations and not declared', (key, wanted) => {
  const [table, index] = key.split('.');
  expect(migrations[table].indexes[index]).toEqual(wanted);
  expect(schema[table].indexes[index]).toBeUndefined();
});

test('every other index has the name, columns, uniqueness and WHERE the migrations gave it', () => {
  const made = structuredClone(part(migrations, 'indexes'));
  for (const key of Object.keys(MIGRATION_ONLY_INDEXES)) {
    const [table, index] = key.split('.');
    delete made[table][index];
  }
  expect(part(schema, 'indexes')).toEqual(made);
});
