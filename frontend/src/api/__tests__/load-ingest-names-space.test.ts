// The vault ingest poll names the job's space (#3388): the page's picker may differ from the header's space, and a job is
// answered to its own space only.
import { afterEach, expect, test } from 'bun:test';
import { loadIngest } from '../vaults';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test('loadIngest sends X-Oracle-Tenant: <job space>', async () => {
  let seen: string | null = null;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    seen = new Headers(init?.headers).get('X-Oracle-Tenant');
    return Response.json({ ok: true, job: { id: 'ingest-1', status: 'done', space: 'clinic' } });
  }) as unknown as typeof fetch;
  const job = await loadIngest('ingest-1', 'clinic');
  expect(seen).toBe('clinic');
  expect(job.space).toBe('clinic');
});
