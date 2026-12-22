// The command as a person runs it (#3436): its own process, outside bun test's preload, against the server's environment.
import { afterAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { home, names, seedNotes } from '@tests/_support/private-cli-kit.ts';
import { ENV, KEYS, local, stored } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';

const IDS = names('relic', 3);
seedNotes('relic', IDS);
afterAll(async () => { await closeLanceStores(); await local.stop(); });

async function run(...argv: string[]) {
  const env = { ...process.env, ...ENV, HOME: home, ORACLE_TENANT_TOKEN: KEYS.relic, NODE_ENV: 'test' } as Record<string, string>;
  for (const [key, value] of Object.entries(ENV)) if (value === undefined) delete env[key];
  env.ORACLE_TENANT_TOKEN = KEYS.relic!;
  const child = Bun.spawn([process.execPath, 'run', 'src/cli/index.ts', 'private-store', ...argv], { cwd: join(import.meta.dir, '../../../..'), env, stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { code, all: out + err };
}

test('fill and status in their own process', async () => {
  const filled = await run('fill', '--space', 'relic', '--apply', '--confirm', 'relic');
  expect([filled.code, filled.all]).toEqual([0, expect.stringContaining('without a vector: 0')]);
  expect((await stored('relic')).map((row) => row.id)).toEqual(IDS);
  const status = await run('status', '--space', 'relic');
  expect([status.code, status.all]).toEqual([0, expect.stringContaining('vectors: 3')]);
  expect(filled.all + status.all).not.toMatch(/secretwording|secretpath|secretid|made-up-token/);
}, 60_000);
