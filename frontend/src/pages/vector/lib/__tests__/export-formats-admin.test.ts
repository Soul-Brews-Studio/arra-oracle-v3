/** The Vector page asks for the export formats only as a store admin: the route answers anyone else 401 (#3433). */
import { expect, test } from 'bun:test';
import { loadExportFormats } from '../exporting';

test('a non-admin never calls the admin-only route', async () => {
  let calls = 0;
  const get = async () => { calls += 1; return { formats: [] }; };
  expect(await loadExportFormats(false, get)).toEqual([]);
  expect(calls).toBe(0);
  await loadExportFormats(true, get);
  expect(calls).toBe(1);
});
