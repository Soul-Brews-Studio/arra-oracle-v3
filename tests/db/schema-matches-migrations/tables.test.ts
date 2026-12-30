/** The schema files follow the migrations (#3480): the set of tables. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { both } from './_shapes.ts';

test('the drizzle barrel declares exactly the managed tables the migrations make', () => {
  const { migrations, schema } = both(path.join(tempDir('arra-schema-tables-'), 'oracle.db'));
  expect(Object.keys(schema).sort()).toEqual(Object.keys(migrations).sort());
});
