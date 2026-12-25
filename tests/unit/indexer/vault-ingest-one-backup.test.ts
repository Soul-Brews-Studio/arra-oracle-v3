// An ingest of several vaults backs the database up once, at its first vault, not once per vault: on M6 one backup copies
// the whole 744 MB database, and the M5 scan lists 460 vaults.
import { afterAll, expect, test } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resetIngestForTests, runningIngest, startIngest } from '@/indexer/vault-ingest.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-ingest-backup-'));
for (const repo of ['one', 'two', 'three']) fs.mkdirSync(path.join(tmp, `github.com/acme/${repo}/ψ/memory`), { recursive: true });
afterAll(() => { resetIngestForTests(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('three vaults, one backup: only the first run is asked to back up', async () => {
  const asked: boolean[] = [];
  const started = await startIngest(
    { projects: ['github.com/acme/one', 'github.com/acme/two', 'github.com/acme/three'], space: 'default', roots: [tmp], tenant: undefined },
    async (_root, backup) => { asked.push(backup); },
  );
  expect(started.ok).toBe(true);
  for (let i = 0; i < 50 && runningIngest(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(asked).toEqual([true, false, false]);
});
