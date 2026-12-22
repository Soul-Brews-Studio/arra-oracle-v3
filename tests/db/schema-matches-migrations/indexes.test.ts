/** The schema files follow the migrations (#3480): indexes. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { both, part } from './_shapes.ts';

test('every index has the name, columns, uniqueness and WHERE the migrations gave it', () => {
  const { migrations, schema } = both(path.join(tempDir('arra-schema-indexes-'), 'oracle.db'));
  expect(part(schema, 'indexes')).toEqual(part(migrations, 'indexes'));
});
