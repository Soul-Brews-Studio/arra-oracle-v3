// Vector stores are per tenant, so an all-spaces hybrid or vector search (#3299) is answered by keyword search over every
// space, and the answer says so: mode fts, the mode that was asked, and a warning. It never quietly searches one store.
import { expect, test } from 'bun:test';
import { ask, EVERYTHING, TERM } from '@tests/_support/all-spaces-kit.ts';

for (const mode of ['hybrid', 'vector']) {
  test(`mode=${mode} over every space falls back to fts and says it did`, async () => {
    const { status, body } = await ask(`/api/search?q=${TERM}&mode=${mode}&limit=100`, EVERYTHING);
    expect(status).toBe(200);
    expect(body.mode).toBe('fts');
    expect(body.requestedMode).toBe(mode);
    expect(body.warnings.join(' ')).toContain('keyword (FTS) search across every space');
    expect(body.total).toBe(18);
  });
}

test('mode=fts has no fallback warning', async () => {
  const { body } = await ask(`/api/search?q=${TERM}&mode=fts`, EVERYTHING);
  expect(body.requestedMode).toBe('fts');
  expect(body.warnings ?? []).not.toContainEqual(expect.stringContaining('keyword (FTS) search across every space'));
});
