/** startServer: the port comes from what the child says, and a child that does not start is reported with its last output. */
import { expect, test } from 'bun:test';
import { closedPort, startServer } from '@tests/_support/started-server.ts';

const child = (code: string) => ({ cmd: ['bun', '-e', code], env: {} });
const serves = (health: string) => `const s = Bun.serve({ hostname: '127.0.0.1', port: Number(process.env.ORACLE_PORT), fetch: () => ${health} });
  console.log('banner http://localhost:0'); console.log('🔮 Oracle HTTP Server listening on http://localhost:' + s.port);`;

test('two servers at once each get their own port, and stop() ends them', async () => {
  const [a, b] = await Promise.all([startServer(child(serves("new Response('ok')"))), startServer(child(serves("new Response('ok')")))]);
  expect(a.port).toBeGreaterThan(0);
  expect(a.port).not.toBe(b.port);
  expect(a.output()).toContain(`listening on http://localhost:${a.port}`);
  await Promise.all([a.stop(), b.stop(), a.stop()]);
  await expect(fetch(a.baseUrl)).rejects.toThrow();
});

test('a child that exits is reported at once, with its code and what it wrote', async () => {
  const started = Date.now();
  await expect(startServer(child("console.error('Failed to start: port in use'); process.exit(3)"))).rejects.toThrow(/exited with code 3[^]*port in use/);
  expect(Date.now() - started).toBeLessThan(10_000);
});

test('a child that never listens, or never gets healthy, is stopped and says what was missing', async () => {
  await expect(startServer({ ...child("console.log('still loading'); setInterval(() => {}, 1000)"), timeoutMs: 700 })).rejects.toThrow(/never said which port[^]*still loading/);
  await expect(startServer({ ...child(serves("new Response('no', { status: 503 })")), timeoutMs: 1500 })).rejects.toThrow(/health did not answer ok[^]*listening on/);
});

test('closedPort: nothing answers there', async () => {
  await expect(fetch(`http://127.0.0.1:${await closedPort()}`)).rejects.toThrow();
});

test('a database path of the shell does not reach the child; one the test names does', async () => {
  const before = process.env.ORACLE_DB_PATH;
  process.env.ORACLE_DB_PATH = '/made-up/of-the-shell.db';
  try {
    const says = child(`console.log('db=' + process.env.ORACLE_DB_PATH); ${serves("new Response('ok')")}`);
    const [none, named] = await Promise.all([startServer(says), startServer({ ...says, env: { ORACLE_DB_PATH: '/made-up/of-the-test.db' } })]);
    await Promise.all([none.stop(), named.stop()]);
    expect(none.output()).toContain('db=undefined');
    expect(named.output()).toContain('db=/made-up/of-the-test.db');
  } finally { if (before === undefined) delete process.env.ORACLE_DB_PATH; else process.env.ORACLE_DB_PATH = before; }
});
