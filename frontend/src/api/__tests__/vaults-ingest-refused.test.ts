/** An ingest into the default space is an admin's: the page shows the server's own words (Vaults.tsx puts the message under the button). */
import { afterEach, expect, test } from 'bun:test';
import { startIngest } from '../vaults';

const real = globalThis.fetch;
afterEach(() => { globalThis.fetch = real; });
const answer = (status: number, body: string) => { globalThis.fetch = (async () => new Response(body, { status })) as unknown as typeof fetch; };

test('a refusal carries the readable reason; an admin gets the job', async () => {
  answer(403, JSON.stringify({ ok: false, error: 'An index run over this server\'s projects is for admins.' }));
  await expect(startIngest(['github.com/acme/one'], 'default')).rejects.toThrow('is for admins');
  answer(200, JSON.stringify({ ok: true, job: { id: 'j1', status: 'running' } }));
  expect((await startIngest(['github.com/acme/one'], 'default')).id).toBe('j1');
});
