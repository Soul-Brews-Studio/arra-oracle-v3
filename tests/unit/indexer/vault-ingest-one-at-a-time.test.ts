// startIngest refuses a second ingest (409) while one runs, and accepts one again once it is done.
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resetIngestForTests, runningIngest, startIngest } from '@/indexer/vault-ingest.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-ingest-409-'));
fs.mkdirSync(path.join(tmp, 'github.com/acme/one/ψ/memory'), { recursive: true });
afterAll(() => { resetIngestForTests(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('a second ingest while one runs is a 409', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const opts = { projects: ['github.com/acme/one'], space: 'default', roots: [tmp], tenant: undefined };
  const first = await startIngest(opts, () => gate);
  expect(first.ok).toBe(true);
  const second = await startIngest(opts, () => gate);
  expect(second).toMatchObject({ ok: false, status: 409 });
  release();
  for (let i = 0; i < 50 && runningIngest(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(runningIngest()).toBeNull();
  expect((await startIngest(opts, async () => {})).ok).toBe(true);
});
