// A removal that stopped part way, by a kill or an error, is said: at once where it can, else by status and the next run (#3436).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, home, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { ENV, KEYS, local } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 4);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const dir = tempDir('private-cut-');
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const rowsLeft = async () => (await sharedRows()).reduce((sum, rows) => sum + rows.length, 0);
const CUT = 'an earlier removal stopped part way';

async function killed(...argv: string[]) {
  const env = { ...process.env, ...ENV, HOME: home, ORACLE_TENANT_TOKEN: KEYS.relic, NODE_ENV: 'test' } as Record<string, string>;
  for (const [key, value] of Object.entries(ENV)) if (value === undefined && key !== 'ORACLE_TENANT_TOKEN') delete env[key];
  const child = Bun.spawn([process.execPath, 'run', 'tests/_support/private-kill-move.ts', ...argv], { cwd: path.join(import.meta.dir, '../../../..'), env, stdout: 'ignore', stderr: 'ignore' });
  await child.exited;
  return child.signalCode;
}

test('after a kill, status and the next dry run say it', async () => {
  expect(await killed(...apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'first')))).toBe('SIGKILL');
  expect(await rowsLeft()).toBe(7);
  for (const command of ['status', 'move-old-rows']) {
    const { code, out } = await cli([command, '--space', 'relic']);
    expect(out).toContain(CUT);
    expect(code).toBe(1);
  }
}, 60_000);

test('the next run says it, takes the rest, and then nothing is left to say', async () => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'second')));
  expect(out).toContain(CUT);
  expect([code, await rowsLeft()]).toEqual([0, 0]);
  const after = await cli(['status', '--space', 'relic']);
  expect([after.code, after.out.includes(CUT)]).toEqual([0, false]);
}, 60_000);

test('an error part way says how many went, and that the side file is the only copy of them', async () => {
  await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
  let batches = 0;
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'third')), {
    hooks: { batchSize: 1, batchRemoved: () => { if (++batches === 3) throw new Error('made-up stop'); } },
  });
  expect(code).toBe(1);
  expect(out).toContain('3 of 8 rows were removed before it stopped; the side file is the only copy of them: keep it');
  const audit = fs.readFileSync(path.join(home, 'arra-exports', 'private-store-audit.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line)).at(-1);
  expect(audit.counts).toMatchObject({ found: 8, moved: 3 });
  expect((await cli(['status', '--space', 'relic'])).out).toContain(CUT);
});
