// POST /api/indexer/vaults/ingest indexes a picked vault's own notes only: its clone stays out, and an unpicked vault is untouched.
import { afterAll, expect, test } from 'bun:test';
import { ingestKit } from './vaults-ingest-kit.ts';

const kit = await ingestKit();
afterAll(kit.cleanup);

test('own notes land in the default space, the clone and the unpicked vault do not', async () => {
  const res = await kit.post({ projects: ['github.com/acme/one-oracle'] });
  expect(res.status).toBe(200);
  const { job } = await res.json() as { job: { id: string; space: string } };
  expect(job.space).toBe('default');
  expect((await kit.finished(job.id)).status).toBe('done');
  const files = kit.files('default');
  expect(files.some((f) => f.endsWith('own-note.md'))).toBe(true);
  expect(files.some((f) => f.includes('CLONED'))).toBe(false);
  expect(files.some((f) => f.endsWith('other.md'))).toBe(false);
});
