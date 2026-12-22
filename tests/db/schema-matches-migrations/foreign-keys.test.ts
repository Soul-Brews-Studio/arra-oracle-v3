/** The schema files follow the migrations (#3480): foreignKeys. */
import { expect, test } from 'bun:test';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { both, part } from './_shapes.ts';

test('every foreign key, with its ON DELETE and ON UPDATE, is the one the migrations made', () => {
  const { migrations, schema } = both(path.join(tempDir('arra-schema-foreign-keys-'), 'oracle.db'));
  expect(part(schema, 'foreignKeys')).toEqual(part(migrations, 'foreignKeys'));
});
