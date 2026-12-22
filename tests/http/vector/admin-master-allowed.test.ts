// The master token as Bearer may write to the vector store.
import { expect, test } from 'bun:test';
import { ADMIN_ENV, asMaster, write } from './admin-kit.ts';

test('a write with the master Bearer goes through', async () => {
  const res = await write(ADMIN_ENV, asMaster());
  expect(res.status).toBe(200);
});
