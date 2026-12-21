import { expect, test } from 'bun:test';
import { getTableColumns } from 'drizzle-orm';
import * as schema from '@/db/schema.ts';
import * as traceSchema from '@/db/trace-schema.ts';

test('schema.ts re-exports the one traceLog that trace-schema.ts defines, with created_by', () => {
  expect(schema.traceLog).toBe(traceSchema.traceLog);
  expect(getTableColumns(schema.traceLog).createdBy.name).toBe('created_by');
  expect(getTableColumns(schema.traceLog).createdBy.notNull).toBe(false);
});
