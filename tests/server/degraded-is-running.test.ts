// "Is my arra running?" is asked by `arra serve start` and by every agent session. A server that says `degraded` (no program for
// the meaning of words answers, say) is running: taking it for a dead one cost 15 seconds and "failed to start server" each time.
import { afterAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ENSURE = resolve(import.meta.dir, '../../src/ensure-server.ts');
let answer: Response;
const there = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => answer.clone() });
afterAll(() => there.stop(true));

async function ensure(health: Response) {
  answer = health;
  const dir = tempDir('arra-degraded-'), data = join(dir, 'data');
  const env = { PATH: process.env.PATH, HOME: dir, ORACLE_DATA_DIR: data, ORACLE_DB_PATH: join(data, 'oracle.db'), ORACLE_PORT: String(there.port) };
  const child = Bun.spawn([process.execPath, ENSURE, '--verbose'], { cwd: dir, env, stdout: 'pipe', stderr: 'pipe' });
  const [out, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return { out, code, startedOne: existsSync(join(data, 'oracle-http.pid')) };
}

test.each(['ok', 'degraded'])('a server that says %s is running: nothing is started, nothing is waited for', async (status) => {
  const { out, code, startedOne } = await ensure(Response.json({ status, server: 'arra-oracle-v3', version: '0.0.0' }));
  expect(out).toContain('already running');
  expect(out).not.toContain('Starting');
  expect({ code, startedOne }).toEqual({ code: 0, startedOne: false });
}, 40_000);

test('another program on the port is not an arra', async () => {
  const { out, code, startedOne } = await ensure(Response.json({ hello: 'there' }));
  expect(out).toContain('in use');
  expect({ code, startedOne }).toEqual({ code: 1, startedOne: false });
}, 40_000);
