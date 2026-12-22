// A command waits a limited time for a lock of the shared store that another process holds, instead of failing at once (#3436).
import { afterAll, expect, spyOn, test } from 'bun:test';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, shared } from '@tests/_support/private-cli-kit.ts';
import { local } from '@tests/_support/private-live-kit.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 2);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const side = path.join(tempDir('private-waits-'), 'side.jsonl');
afterAll(async () => { await closeLanceStores(); await local.stop(); });

const HOLD = `const { Database } = require('bun:sqlite'); const db = new Database(process.argv[1]); db.exec('BEGIN EXCLUSIVE'); console.log('held'); await Bun.sleep(1200); db.exec('COMMIT');`;

test('move-old-rows waits for another process to let vectors.db go', async () => {
  let other: ReturnType<typeof Bun.spawn> | undefined;
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', side), {
    hooks: { checked: async () => {
      other = Bun.spawn([process.execPath, '-e', HOLD, shared.vec], { stdout: 'pipe' });
      await (other.stdout as ReadableStream).getReader().read();
    } },
  });
  await other!.exited;
  expect(out).toContain('removed from the shared store: 4');
  expect(code).toBe(0);
}, 30_000);

test('a command starts no LanceDB cleanup: it would still run when the store is closed, and that crashes', async () => {
  const gap = process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS;
  const cleanups = spyOn(LanceDBAdapter.prototype, 'cleanupVersions');
  try {
    const { code, out } = await cli(apply('undo-move', 'relic', '--side-file', side));
    expect(out).toContain('copied back: 4');
    expect([code, cleanups.mock.calls.length]).toEqual([0, 0]);
    expect(process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS).toBe(gap);
  } finally { cleanups.mockRestore(); }
});
