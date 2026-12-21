// #3374: the relic plugin owns session traces now; the old writer would re-create adopted sessions with first-ask text in default.
import { afterAll, expect, test } from 'bun:test';
import { join } from 'node:path';

const requests: Array<{ method: string; url: string }> = [];
const server = Bun.serve({ port: 0, fetch(req) { requests.push({ method: req.method, url: req.url }); return Response.json({}); } });
afterAll(() => server.stop(true));

test('--apply without --legacy-write exits 1 with the reason, and makes no request at all', async () => {
  const proc = Bun.spawn(['bun', join(import.meta.dir, '..', '..', '..', 'tools', 'relic-to-traces', 'run.ts'), '--apply'], {
    env: { ...process.env, ARRA_URL: `http://127.0.0.1:${server.port}`, RELIC_URL: `http://127.0.0.1:${server.port}`, ARRA_TOKEN: 'x' },
    stdout: 'pipe', stderr: 'pipe',
  });
  const [code, out, err] = [await proc.exited, await new Response(proc.stdout).text(), await new Response(proc.stderr).text()];
  expect(code).toBe(1);
  expect(out + err).toContain('retired by #3374');
  expect(requests.filter((r) => r.method !== 'GET')).toEqual([]);
  expect(requests).toEqual([]);
});
