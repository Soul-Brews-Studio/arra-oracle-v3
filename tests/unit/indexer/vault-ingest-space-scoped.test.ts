// An ingest job belongs to the space it ingests into (#3388): another space's busy 409 names no job, and a job id of another
// space reads as missing; the store admin (viewer null) sees every job.
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { getIngestJob, resetIngestForTests, runningIngest, startIngest } from '@/indexer/vault-ingest.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-ingest-scope-'));
fs.mkdirSync(path.join(tmp, 'github.com/acme/one/ψ/memory'), { recursive: true });
afterAll(() => { resetIngestForTests(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a busy 409 shows the running job to its own space only; job ids are space-scoped', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const base = { projects: ['github.com/acme/one'], roots: [tmp] };
  const first = await startIngest({ ...base, space: 'blue', tenant: 'blue' }, () => gate);
  if (!first.ok) throw new Error('first ingest should start');

  const other = await startIngest({ ...base, space: 'cedar', tenant: 'cedar' }, () => gate);
  expect(other).toMatchObject({ ok: false, status: 409 });
  expect('job' in other).toBe(false);
  const same = await startIngest({ ...base, space: 'blue', tenant: 'blue' }, () => gate);
  expect(same).toMatchObject({ ok: false, status: 409, job: { id: first.job.id } });

  expect(getIngestJob(first.job.id, 'blue')?.id).toBe(first.job.id);
  expect(getIngestJob(first.job.id, 'cedar')).toBeUndefined();
  expect(getIngestJob(first.job.id, null)?.id).toBe(first.job.id);
  release();
  for (let i = 0; i < 50 && runningIngest(); i++) await new Promise((r) => setTimeout(r, 10));
});
