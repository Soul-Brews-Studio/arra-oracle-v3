/** The schema files follow the migrations (#3480): columns. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { both, part } from './_shapes.ts';

test('every column has the name, type, NOT NULL, default and primary key the migrations give it', () => {
  const { migrations, schema } = both(path.join(tempDir('arra-schema-columns-'), 'oracle.db'));
  expect(part(schema, 'columns')).toEqual(part(migrations, 'columns'));
});
